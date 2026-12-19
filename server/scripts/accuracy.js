// Accuracy test: how often does Sortbox put an item in the right category?
//
// There is no model to train here, so this is a test, not training: you say what the
// right category is for ~100 of your saved items, and this script sorts each of them
// again (without saving anything) and counts how many it gets right.
//
// 1. Make the label file (100 of your items, spread over your categories):
//      npm run accuracy -- export [--email you@example.com] [--count 100]
//    -> server/eval/labels.csv. Open it in Excel/Sheets and check the "correct"
//       column for every row: it starts as the item's current category; change it
//       where that is wrong (use "Area / Name" or just the category name).
//       Delete a row to leave an item out.
// 2. Run the test:
//      npm run accuracy [-- --modes none,recent,similar,items]
//      npm run accuracy -- --models google/gemini-2.5-flash-lite,openai/gpt-4o-mini
//        compares AI models (mode "items" unless --modes is given) and saves the
//        numbers for the Insights page (Model comparison).
//    -> prints the scores and writes server/eval/accuracy-report.md
//
// Each item is sorted four ways, to show what each kind of learning adds:
//   none     no corrections, no examples
//   recent   the 8 newest corrections (how the app first worked)
//   similar  the corrections most similar in meaning
//   items    similar corrections + your similar sorted items as examples + the
//            "do similar items agree?" check (how the app works now; only
//            items you confirmed count, so with none it matches "similar")
// An item's own correction, and the item itself, are never used when re-sorting it.
//
// Labels and the report contain your item titles, so server/eval/ is not committed.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { connectDb, disconnectDb } from '../src/lib/db.js';
import { User } from '../src/models/User.js';
import { Item } from '../src/models/Item.js';
import { Category } from '../src/models/Category.js';
import { extractContent } from '../src/extractors/index.js';
import { classify } from '../src/ai/classify.js';
import { describeUser } from '../src/starterPacks.js';
import { trimForAi } from '../src/lib/text.js';
import { decideCategory, sortingContext } from '../src/workers/processItem.js';
import { findCategory, parseCsv, score, toCsv } from '../src/lib/evaluate.js';
import { aiEnabled } from '../src/ai/openrouter.js';
import { EvalRun } from '../src/models/misc.js';

const EVAL_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'eval');
const LABELS = path.join(EVAL_DIR, 'labels.csv');
const REPORT = path.join(EVAL_DIR, 'accuracy-report.md');
const COLUMNS = ['id', 'title', 'source', 'ai_put_it_in', 'correct'];

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const catLabel = (c) => (c ? `${c.area} / ${c.name}` : '');
const pct = (x) => `${(x * 100).toFixed(1)}%`;

async function findUser() {
  const email = flag('email');
  if (email) return User.findOne({ email: email.toLowerCase() });
  const users = await User.find().limit(2);
  if (users.length > 1) throw new Error('More than one account: pass --email you@example.com');
  return users[0];
}

// ---------- 1. export ----------
async function exportLabels(user) {
  const count = Number(flag('count', 100));
  const categories = await Category.find({ userId: user._id }).lean();
  const byId = new Map(categories.map((c) => [String(c._id), c]));
  const items = await Item.find({ userId: user._id, categoryId: { $ne: null }, pipeline: 'ready' })
    .sort({ createdAt: -1 })
    .select('content.title source categoryId')
    .lean();

  // Take items round-robin across categories, so small categories are tested too.
  const groups = new Map();
  for (const it of items) {
    const key = String(it.categoryId);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(it);
  }
  const picked = [];
  const queues = [...groups.values()];
  while (picked.length < count && queues.some((q) => q.length)) {
    for (const q of queues) if (q.length && picked.length < count) picked.push(q.shift());
  }

  const rows = picked.map((it) => {
    const label = catLabel(byId.get(String(it.categoryId)));
    return { id: String(it._id), title: it.content?.title || '', source: it.source, ai_put_it_in: label, correct: label };
  });
  fs.mkdirSync(EVAL_DIR, { recursive: true });
  if (fs.existsSync(LABELS) && !args.includes('--force')) {
    throw new Error(`${LABELS} already exists (your checked labels). Add --force to overwrite it.`);
  }
  fs.writeFileSync(LABELS, '﻿' + toCsv(rows, COLUMNS)); // BOM so Excel shows emoji/Telugu correctly
  console.log(`Wrote ${rows.length} items from ${groups.size} categories to ${LABELS}`);
  console.log('Now check the "correct" column for every row, then run: npm run accuracy');
}

// ---------- 2. run ----------
async function sortOnce(item, text, categories, mode, aboutUser, model) {
  const started = Date.now();
  const useItems = mode === 'items';
  const { corrections, neighbours, similar } = await sortingContext(item, text, categories, {
    mode: useItems ? 'similar' : mode,
    excludeItemId: item._id,
    useItems,
  });
  const result = await classify({
    categories,
    corrections,
    similar,
    aboutUser,
    source: item.source,
    kind: item.input.kind,
    title: item.content.title,
    userNote: item.input.userNote,
    text,
    model,
  });
  if (!result) return { autoId: null, guessId: null, needsReview: true, ms: Date.now() - started, said: '(no valid answer)' };
  const { confident, decision, disagreement } = await decideCategory({ result, item, text, categories, neighbours });
  const existing = decision.action === 'create' ? disagreement : decision.category;
  return {
    autoId: confident && existing ? existing._id : null,
    guessId: existing?._id || null,
    // A confident answer for a category that does not exist yet would create a new one.
    needsReview: !confident,
    createsNew: confident && !existing,
    ms: Date.now() - started,
    cost: result.cost || 0,
    said: `${result.area} / ${result.category} (${Math.round(result.confidence * 100)}%)${disagreement ? `; similar items: ${disagreement.name}` : ''}`,
  };
}

async function runTest(user) {
  if (!fs.existsSync(LABELS)) throw new Error(`No ${LABELS} yet. Run: npm run accuracy -- export`);
  if (!aiEnabled()) console.warn('No OPENROUTER_API_KEY: testing the offline keyword sorter instead of the AI.');
  const models = flag('models', '')
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean);
  const modes = flag('modes', models.length ? 'items' : 'none,recent,similar,items').split(',').map((m) => m.trim());
  const categories = await Category.find({ userId: user._id }).select('+embedding').lean();
  const labels = parseCsv(fs.readFileSync(LABELS, 'utf8'));

  const cases = [];
  for (const row of labels) {
    const expected = findCategory(row.correct, categories);
    if (!expected) {
      console.warn(`skip: no category "${row.correct}" (${row.title.slice(0, 50)})`);
      continue;
    }
    const item = await Item.findOne({ _id: row.id, userId: user._id });
    if (!item) {
      console.warn(`skip: item ${row.id} was deleted`);
      continue;
    }
    cases.push({ row, item, expected });
  }
  console.log(`${cases.length} labelled items, modes: ${modes.join(', ')}\n`);

  // Read each item once (same text for every mode).
  const readMs = [];
  for (const [i, c] of cases.entries()) {
    const t = Date.now();
    try {
      c.text = trimForAi((await extractContent(c.item)).text);
    } catch {
      c.text = trimForAi(c.item.content?.textPreview || '');
    }
    readMs.push(Date.now() - t);
    process.stdout.write(`\rreading ${i + 1}/${cases.length}`);
  }
  console.log('\n');

  if (models.length) {
    // Model comparison: same items, same mode, one model at a time.
    const mode = modes[0];
    console.log(`Comparing ${models.length} models (mode ${mode})\n`);
    for (const model of models) {
      const results = [];
      for (const [i, c] of cases.entries()) {
        let r;
        try {
          r = await sortOnce(c.item, c.text, categories, mode, describeUser(user), model);
        } catch (err) {
          r = { autoId: null, guessId: null, needsReview: true, ms: 0, cost: 0, said: `error: ${err.message}` };
        }
        results.push({ ...r, expectedId: c.expected._id, case: c });
        process.stdout.write(`\r${model.slice(0, 40).padEnd(40)} ${i + 1}/${cases.length}`);
      }
      const s = score(results);
      const costPerItem = results.reduce((n, r) => n + (r.cost || 0), 0) / Math.max(1, results.length);
      await EvalRun.create({ userId: user._id, model, mode, cases: cases.length, ...s, costPerItem });
      console.log(
        `\r${model.slice(0, 40).padEnd(40)} accuracy ${pct(s.accuracy).padStart(6)} | best guess ${pct(s.guessAccuracy).padStart(6)} | asks ${pct(s.needsReviewRate).padStart(6)} | ${(s.medianMs / 1000).toFixed(1)}s | ${(costPerItem * 1000).toFixed(3)} per 1000`,
      );
    }
    console.log('\nSaved. See Insights → Model comparison.');
    return;
  }

  const summary = {};
  for (const mode of modes) {
    const results = [];
    for (const [i, c] of cases.entries()) {
      let r;
      try {
        r = await sortOnce(c.item, c.text, categories, mode, describeUser(user));
      } catch (err) {
        r = { autoId: null, guessId: null, needsReview: true, ms: 0, said: `error: ${err.message}` };
      }
      results.push({ ...r, expectedId: c.expected._id, case: c });
      process.stdout.write(`\r${mode.padEnd(8)} ${i + 1}/${cases.length}`);
    }
    summary[mode] = { ...score(results), results };
    const s = summary[mode];
    console.log(
      `\r${mode.padEnd(8)} accuracy ${pct(s.accuracy).padStart(6)} | best guess ${pct(s.guessAccuracy).padStart(6)} | asks you ${pct(s.needsReviewRate).padStart(6)} | ${(s.medianMs / 1000).toFixed(1)}s median`,
    );
  }

  writeReport({ summary, modes, cases, readMs });
  console.log(`\nReport: ${REPORT}`);
}

function writeReport({ summary, modes, cases, readMs }) {
  const sortedRead = [...readMs].sort((a, b) => a - b);
  const medianRead = sortedRead[Math.floor((sortedRead.length - 1) / 2)] || 0;
  const best = modes[modes.length - 1];
  const lines = [
    '# Sortbox accuracy test',
    '',
    `${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC · ${cases.length} hand-checked items`,
    '',
    '| Corrections in prompt | Accuracy (filed right, no help) | Best guess right | Asked you to check | When sure, right | Median sort time |',
    '|---|---|---|---|---|---|',
    ...modes.map((m) => {
      const s = summary[m];
      return `| ${m} | ${pct(s.accuracy)} | ${pct(s.guessAccuracy)} | ${pct(s.needsReviewRate)} | ${pct(s.autoPrecision)} | ${(s.medianMs / 1000).toFixed(1)}s |`;
    }),
    '',
    `Reading the content (fetch page / OCR) took ${(medianRead / 1000).toFixed(1)}s median per item, on top of the sort time.`,
    '',
    '- **Accuracy**: put straight into the category you marked correct.',
    '- **Best guess right**: also counts items it asked you to check, where its pre-selected answer was right.',
    '- **When sure, right**: of the items it filed without asking, how many were right.',
    '',
    `## Mistakes (${best})`,
    '',
    '| Item | Correct | AI said |',
    '|---|---|---|',
    ...summary[best].results
      .filter((r) => !(r.autoId && String(r.autoId) === String(r.expectedId)))
      .map((r) => {
        const title = (r.case.row.title || '').replace(/\|/g, '/').slice(0, 70);
        const said = r.needsReview ? `${r.said} — asked you` : r.createsNew ? `${r.said} — new category` : r.said;
        return `| ${title} | ${catLabel(r.case.expected)} | ${said.replace(/\|/g, '/')} |`;
      }),
    '',
  ];
  fs.mkdirSync(EVAL_DIR, { recursive: true });
  fs.writeFileSync(REPORT, lines.join('\n'));
}

await connectDb();
try {
  const user = await findUser();
  if (!user) throw new Error('No account found');
  if (args[0] === 'export') await exportLabels(user);
  else await runTest(user);
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await disconnectDb();
}
