// Insights: how well the AI sorts for this user, what it costs and how fast it is.
//
// Accuracy comes from what the user did with each item the AI filed, grouped by the
// week it was saved (so you can see it improve as it learns from corrections):
//   moved out of the AI's category        = wrong
//   "Right category? Yes"                  = right (confirmed)
//   left where it was for 2+ days          = right (kept; an estimate, people don't
//                                            always fix mistakes)
import { Item } from '../models/Item.js';
import { Correction, EvalRun } from '../models/misc.js';

const WEEK = 7 * 24 * 3600e3;
const WEEKS = 12;

const weekStart = (d) => {
  // Monday 00:00 India time, as a UTC timestamp.
  const ist = new Date(new Date(d).getTime() + 5.5 * 3600e3);
  const day = (ist.getUTCDay() + 6) % 7;
  ist.setUTCHours(0, 0, 0, 0);
  return ist.getTime() - day * 24 * 3600e3 - 5.5 * 3600e3;
};

export async function insights(userId, now = new Date()) {
  const from = new Date(weekStart(now) - (WEEKS - 1) * WEEK);

  const [movedIds, picked, aiItems, totals, runs] = await Promise.all([
    Correction.distinct('itemId', { userId, fromCategoryId: { $ne: null } }),
    Correction.distinct('itemId', { userId, fromCategoryId: null }),
    Item.find({ userId, 'ai.model': { $exists: true, $ne: null } })
      .sort({ createdAt: -1 })
      .limit(2000)
      .select('ai.model ai.cost ai.ms source createdAt checkedAt categoryId pipeline')
      .lean(),
    Item.aggregate([
      { $match: { userId } },
      { $group: { _id: '$pipeline', n: { $sum: 1 } } },
    ]),
    EvalRun.find({ userId }).sort({ createdAt: -1 }).limit(30).lean(),
  ]);

  // ---- Accuracy per week saved ----
  const movedSet = new Set(movedIds.map(String));
  // Picked by the user in Needs review: the AI asked, so it is neither right nor wrong.
  const pickedSet = new Set(picked.map(String));
  const weeks = Array.from({ length: WEEKS }, (_, i) => ({ start: new Date(from.getTime() + i * WEEK), confirmed: 0, kept: 0, wrong: 0 }));
  const bucket = (d) => weeks[Math.floor((weekStart(d) - from.getTime()) / WEEK)];
  const settled = now.getTime() - 2 * 24 * 3600e3;
  for (const it of aiItems) {
    const id = String(it._id);
    const w = it.createdAt >= from ? bucket(it.createdAt) : null;
    if (!w || pickedSet.has(id)) continue;
    if (movedSet.has(id)) w.wrong++;
    else if (it.checkedAt && it.categoryId) w.confirmed++;
    else if (it.categoryId && it.pipeline === 'ready' && it.createdAt.getTime() < settled) w.kept++;
  }
  const sum = (k) => weeks.reduce((n, w) => n + w[k], 0);
  const confirmed = sum('confirmed');
  const kept = sum('kept');
  const wrong = sum('wrong');
  const right = confirmed + kept;

  // ---- Cost and speed ----
  const withCost = aiItems.filter((i) => typeof i.ai?.cost === 'number');
  const totalCost = withCost.reduce((n, i) => n + i.ai.cost, 0);
  const times = aiItems
    .map((i) => i.ai?.ms)
    .filter((ms) => typeof ms === 'number' && ms > 0)
    .sort((a, b) => a - b);
  const byModel = new Map();
  for (const i of aiItems) {
    const m = byModel.get(i.ai.model) || { model: i.ai.model, items: 0, cost: 0, costed: 0 };
    m.items++;
    if (typeof i.ai.cost === 'number') {
      m.cost += i.ai.cost;
      m.costed++;
    }
    byModel.set(i.ai.model, m);
  }
  const pipeline = Object.fromEntries(totals.map((t) => [t._id, t.n]));

  // ---- Model comparison: newest run per model ----
  const latest = new Map();
  for (const r of runs) if (!latest.has(r.model)) latest.set(r.model, r);

  return {
    accuracy: {
      confirmed,
      kept,
      wrong,
      rate: right + wrong ? right / (right + wrong) : null,
      // Only what the user confirmed or moved: strict, but small.
      strictRate: confirmed + wrong ? confirmed / (confirmed + wrong) : null,
      weeks,
    },
    sorting: {
      total: Object.values(pipeline).reduce((a, b) => a + b, 0),
      ready: pipeline.ready || 0,
      needsReview: pipeline.needs_review || 0,
      failed: pipeline.failed || 0,
    },
    cost: {
      total: totalCost,
      perItem: withCost.length ? totalCost / withCost.length : null,
      per1000: withCost.length ? (totalCost / withCost.length) * 1000 : null,
      costedItems: withCost.length,
      byModel: [...byModel.values()].sort((a, b) => b.items - a.items).map((m) => ({ ...m, perItem: m.costed ? m.cost / m.costed : null })),
    },
    speed: {
      medianMs: times.length ? times[Math.floor((times.length - 1) / 2)] : null,
      p90Ms: times.length ? times[Math.floor((times.length - 1) * 0.9)] : null,
      measured: times.length,
    },
    models: [...latest.values()].map((r) => ({
      model: r.model,
      mode: r.mode,
      cases: r.cases,
      accuracy: r.accuracy,
      guessAccuracy: r.guessAccuracy,
      needsReviewRate: r.needsReviewRate,
      medianMs: r.medianMs,
      costPerItem: r.costPerItem,
      at: r.createdAt,
    })),
  };
}
