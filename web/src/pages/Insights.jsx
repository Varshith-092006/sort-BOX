// Insights: how well Sortbox sorts for you, what the AI costs and how fast it is,
// and a comparison of AI models from the accuracy test (scripts/accuracy.js --models).
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api.js';

const pct = (x) => (x == null ? '–' : `${Math.round(x * 100)}%`);
const usd = (x, digits = 4) => (x == null || Number.isNaN(x) ? '–' : `$${x.toFixed(digits)}`);
const secs = (ms) => (ms == null ? '–' : `${(ms / 1000).toFixed(1)}s`);
const weekLabel = (d) => new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const SERIES = [
  ['confirmed', 'Confirmed right'],
  ['kept', 'Kept where it was'],
  ['wrong', 'Moved (wrong)'],
];

function Stat({ label, value, sub }) {
  return (
    <div className="stat insight-stat">
      <span className="meta">{label}</span>
      <b>{value}</b>
      {sub && <span className="meta">{sub}</span>}
    </div>
  );
}

function WeeklyChart({ weeks }) {
  const first = weeks.findIndex((w) => w.confirmed + w.kept + w.wrong > 0);
  if (first < 0) return <p className="muted">No sorted items yet.</p>;
  const shown = weeks.slice(first);
  const max = Math.max(...shown.map((w) => w.confirmed + w.kept + w.wrong), 1);
  return (
    <>
      <div className="chart-legend">
        {SERIES.map(([k, l]) => (
          <span key={k}>
            <i className={`swatch s-${k}`} /> {l}
          </span>
        ))}
      </div>
      <div className="week-chart" role="img" aria-label="Items sorted per week: confirmed, kept and moved">
        {shown.map((w) => {
          const total = w.confirmed + w.kept + w.wrong;
          const rate = total ? (w.confirmed + w.kept) / total : null;
          return (
            <div
              key={w.start}
              className="week-col"
              title={`Week of ${weekLabel(w.start)}: ${w.confirmed} confirmed, ${w.kept} kept, ${w.wrong} moved${rate != null ? ` · ${pct(rate)} right` : ''}`}
            >
              <span className="meta week-rate">{rate != null ? pct(rate) : ''}</span>
              <div className="week-bar" style={{ height: `${(total / max) * 100}%` }}>
                {[...SERIES].reverse().map(([k]) => (w[k] ? <div key={k} className={`seg-part s-${k}`} style={{ flexGrow: w[k] }} /> : null))}
              </div>
              <span className="meta">{weekLabel(w.start)}</span>
            </div>
          );
        })}
      </div>
      <details className="table-view">
        <summary className="meta">Show as a table</summary>
        <table>
          <thead>
            <tr>
              <th>Week of</th>
              <th>Confirmed</th>
              <th>Kept</th>
              <th>Moved</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((w) => (
              <tr key={w.start}>
                <td>{weekLabel(w.start)}</td>
                <td>{w.confirmed}</td>
                <td>{w.kept}</td>
                <td>{w.wrong}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
}

export function Insights() {
  const { data, isLoading } = useQuery({ queryKey: ['insights'], queryFn: () => api.get('/me/insights') });
  if (isLoading || !data) return <div className="sk" style={{ height: 240 }} />;
  const { accuracy: a, cost, speed, sorting, models } = data;

  return (
    <>
      <h1 className="page-title">Insights</h1>

      <div className="stats">
        <Stat label="Sorted right" value={pct(a.rate)} sub={`${a.confirmed + a.kept} of ${a.confirmed + a.kept + a.wrong} items`} />
        <Stat label="Moved by you" value={a.wrong} sub="Sortbox learns from each one" />
        <Stat
          label="AI cost per item"
          value={usd(cost.perItem, 5)}
          sub={cost.per1000 != null ? `${usd(cost.per1000, 2)} per 1,000 items` : 'measured on new saves'}
        />
        <Stat label="Sorting time" value={secs(speed.medianMs)} sub={speed.p90Ms ? `9 in 10 under ${secs(speed.p90Ms)}` : 'measured on new saves'} />
      </div>

      <section className="panel" style={{ display: 'grid', gap: 12 }}>
        <b>Accuracy by week saved</b>
        <p className="muted" style={{ fontSize: 13 }}>
          Moved out of Sortbox's category = wrong. Confirmed with "Right category? Yes", or left where it was for 2+ days = right. Counting
          only confirmed vs moved: {pct(a.strictRate)}.
        </p>
        <WeeklyChart weeks={a.weeks} />
      </section>

      <section className="panel" style={{ display: 'grid', gap: 10 }}>
        <b>AI models used</b>
        <table className="insight-table">
          <thead>
            <tr>
              <th>Model</th>
              <th>Items</th>
              <th>Cost per item</th>
            </tr>
          </thead>
          <tbody>
            {cost.byModel.map((m) => (
              <tr key={m.model}>
                <td>{m.model}</td>
                <td>{m.items}</td>
                <td>{usd(m.perItem, 5)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="meta">
          {sorting.total} items saved · {sorting.needsReview} waiting for you · {sorting.failed} couldn't be read · AI spend measured so far{' '}
          {usd(cost.total, 4)}
        </p>
      </section>

      <section className="panel" style={{ display: 'grid', gap: 10 }}>
        <b>Model comparison</b>
        {models.length ? (
          <table className="insight-table">
            <thead>
              <tr>
                <th>Model</th>
                <th>Accuracy</th>
                <th>Best guess</th>
                <th>Asks you</th>
                <th>Time</th>
                <th>Per 1,000</th>
              </tr>
            </thead>
            <tbody>
              {models.map((m) => (
                <tr key={m.model}>
                  <td>{m.model}</td>
                  <td>{pct(m.accuracy)}</td>
                  <td>{pct(m.guessAccuracy)}</td>
                  <td>{pct(m.needsReviewRate)}</td>
                  <td>{secs(m.medianMs)}</td>
                  <td>{usd(m.costPerItem * 1000, 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="muted" style={{ fontSize: 13 }}>
            No comparison yet. In the server folder, run <code>npm run accuracy -- --models google/gemini-2.5-flash-lite,openai/gpt-4o-mini</code>{' '}
            to sort your hand-checked items with each model. The results show up here.
          </p>
        )}
      </section>
    </>
  );
}
