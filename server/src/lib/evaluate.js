// Small helpers for the accuracy test (scripts/accuracy.js): CSV in/out and scoring.
import { nameKey } from './text.js';

/** Parses CSV text (quoted fields, "" escapes, commas/newlines inside quotes). */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const src = String(text).replace(/^﻿/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') field += src[i++];
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (field || row.length) rows.push([...row, field]);
  const [header = [], ...body] = rows.filter((r) => r.some((c) => c.trim()));
  return body.map((r) => Object.fromEntries(header.map((h, i) => [h.trim(), (r[i] ?? '').trim()])));
}

export function toCsv(rows, columns) {
  const cell = (v) => {
    const s = String(v ?? '');
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [columns.join(','), ...rows.map((r) => columns.map((c) => cell(r[c])).join(','))].join('\n') + '\n';
}

/** "Learning / DSA" or just "DSA" -> the matching category, or null. */
export function findCategory(label, categories) {
  const name = String(label || '').split('/').pop();
  const key = nameKey(name);
  if (!key) return null;
  const area = label.includes('/') ? label.split('/')[0].trim().toLowerCase() : null;
  const matches = categories.filter((c) => nameKey(c.name) === key);
  return matches.find((c) => !area || c.area.toLowerCase() === area) || matches[0] || null;
}

/**
 * Scores one run. Each result: { expectedId, autoId, guessId, needsReview, ms }
 *  - autoId:  the category the app would file it in without asking (null if it asks)
 *  - guessId: its best guess, even when it asks you to check ("Needs review")
 */
export function score(results) {
  const n = results.length || 1;
  const same = (a, b) => a && b && String(a) === String(b);
  const auto = results.filter((r) => !r.needsReview);
  const autoRight = auto.filter((r) => same(r.autoId, r.expectedId)).length;
  const times = results.map((r) => r.ms).sort((a, b) => a - b);
  return {
    total: results.length,
    // Right without any help: filed straight into the correct category.
    accuracy: results.filter((r) => same(r.autoId, r.expectedId)).length / n,
    // Best guess right (counting the pre-selected answer in Needs review).
    guessAccuracy: results.filter((r) => same(r.guessId, r.expectedId)).length / n,
    // When it did not ask, how often it was right.
    autoPrecision: auto.length ? autoRight / auto.length : 0,
    needsReviewRate: (results.length - auto.length) / n,
    medianMs: times.length ? times[Math.floor((times.length - 1) / 2)] : 0,
    p90Ms: times.length ? times[Math.min(times.length - 1, Math.ceil(times.length * 0.9) - 1)] : 0,
  };
}
