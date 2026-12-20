// Application tracker: saved jobs, internships and hackathons on a board
// (Saved → Applied → Interview → Offer / Rejected), with deadlines and resume match.
import { useState } from 'react';
import { Briefcase } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api.js';
import { useApplications } from '../features/hooks.js';
import { DeadlineChip } from '../components/CategoryChip.jsx';
import { MatchBadge } from '../components/ResumeMatch.jsx';
import { useUi } from '../components/UiContext.jsx';
import { useToast } from '../components/Toasts.jsx';
import { TYPES } from '../lib/constants.js';

export const STAGES = [
  ['saved', 'Saved'],
  ['applied', 'Applied'],
  ['interview', 'Interview'],
  ['offer', 'Offer'],
  ['rejected', 'Rejected'],
];

// Items without a stage: "Applied" status counts as applied, everything else as saved.
// "Various – Various Government…" is worse than the post's own title.
const VAGUE = /^(various|multiple|many|n\/?a|unknown|-)\b/i;
const cardTitle = (i) =>
  i.job?.role && i.job?.company && !VAGUE.test(i.job.role) && !VAGUE.test(i.job.company)
    ? `${i.job.role} · ${i.job.company}`
    : i.content.title || i.job?.role || 'Saved post';

const stageOf = (i) => i.application?.stage || (i.status === 'applied' ? 'applied' : 'saved');

export function Applications() {
  const ui = useUi();
  const qc = useQueryClient();
  const toast = useToast();
  const { data, isLoading } = useApplications();
  const [hidePassed, setHidePassed] = useState(true);
  const [dragging, setDragging] = useState(null);
  const today = new Date().toISOString().slice(0, 10);

  const items = (data?.items || []).filter(
    (i) => !(hidePassed && stageOf(i) === 'saved' && i.job?.deadline && i.job.deadline.slice(0, 10) < today),
  );
  const hiddenCount = (data?.items?.length || 0) - items.length;

  const move = async (item, stage) => {
    if (stageOf(item) === stage) return;
    // Show it in the new column straight away.
    qc.setQueryData(['items', 'applications'], (old) =>
      old
        ? {
            ...old,
            items: old.items.map((i) => (i.id === item.id ? { ...i, application: { stage } } : i)),
          }
        : old,
    );
    try {
      await api.patch(`/items/${item.id}`, { stage });
      if (stage === 'offer') toast.show('Congratulations! 🎉');
    } catch (e) {
      toast.show(e.message);
    }
    qc.invalidateQueries({ queryKey: ['items'] });
  };

  return (
    <div className="apps-page">
      <div className="list-head">
        <h1 className="page-title" style={{ flex: 1 }}>
          Applications
        </h1>
        {hiddenCount > 0 && (
          <button className="filter-chip" onClick={() => setHidePassed(!hidePassed)} aria-pressed={!hidePassed}>
            {hidePassed ? `Show ${hiddenCount} with passed deadlines` : 'Hide passed deadlines'}
          </button>
        )}
      </div>
      {isLoading && <div className="sk" style={{ height: 200 }} />}
      {!isLoading && !data?.items?.length && (
        <div className="empty">
          <b>
            <Briefcase size={16} style={{ verticalAlign: '-3px' }} /> No jobs, internships or hackathons saved yet.
          </b>
          <p className="muted">Save a job post, an internship link or a hackathon email and it shows up here, ready to track.</p>
        </div>
      )}
      {!!data?.items?.length && (
        <div className="board">
          {STAGES.map(([stage, label]) => {
            const col = items.filter((i) => stageOf(i) === stage);
            return (
              <section
                key={stage}
                className={`board-col${dragging ? ' drop-ok' : ''}`}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const item = items.find((i) => i.id === e.dataTransfer.getData('text/plain'));
                  if (item) move(item, stage);
                  setDragging(null);
                }}
              >
                <div className="board-head">
                  <span>{label}</span>
                  <span className="board-count">{col.length}</span>
                </div>
                <div className="board-cards">
                  {!col.length && <div className="board-empty">{dragging ? 'Drop here' : 'Drag a card here'}</div>}
                  {col.map((i) => (
                    <div
                      key={i.id}
                      className="board-card"
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('text/plain', i.id);
                        setDragging(i.id);
                      }}
                      onDragEnd={() => setDragging(null)}
                      onClick={() => ui.selectItem(i.id)}
                      tabIndex={0}
                      data-item-id={i.id}
                    >
                      <div className="board-title">{cardTitle(i)}</div>
                      <div className="card-row">
                        {TYPES[i.ai.type] && <span className="chip">{TYPES[i.ai.type]}</span>}
                        {stage === 'saved' && <DeadlineChip deadline={i.job?.deadline} />}
                        <MatchBadge match={i.match} />
                      </div>
                      {/* Phones can't drag: a small menu moves the card instead. */}
                      <select
                        className="select board-move"
                        value={stage}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => move(i, e.target.value)}
                        aria-label="Move to"
                      >
                        {STAGES.map(([s, l]) => (
                          <option key={s} value={s}>
                            {l}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
