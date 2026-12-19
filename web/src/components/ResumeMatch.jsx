// "How well do I match?" for a saved job, internship or hackathon.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Target } from 'lucide-react';
import { api } from '../lib/api.js';
import { useMe } from '../features/hooks.js';
import { useToast } from './Toasts.jsx';

export const matchLabel = (score) => (score >= 85 ? 'Strong fit' : score >= 65 ? 'Good fit' : score >= 40 ? 'Partial fit' : 'Weak fit');

export function MatchBadge({ match }) {
  if (!match) return null;
  return (
    <span className="chip match-chip" title={matchLabel(match.score)}>
      <Target size={11} /> {match.score}% match
    </span>
  );
}

export function ResumeMatch({ item }) {
  const { data: user } = useMe();
  const qc = useQueryClient();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const m = item.match;

  const run = async () => {
    setBusy(true);
    try {
      const r = await api.post(`/items/${item.id}/match`);
      qc.setQueryData(['item', item.id], (old) => (old ? { ...old, item: r.item } : old));
      qc.invalidateQueries({ queryKey: ['items'] });
    } catch (e) {
      toast.show(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (!user?.resume)
    return (
      <div className="hint-box">
        <span>
          <Target size={13} style={{ verticalAlign: '-2px' }} /> See how well you match this. <Link to="/settings">Add your resume</Link> first.
        </span>
      </div>
    );
  if (!m)
    return (
      <button className="btn" onClick={run} disabled={busy} style={{ justifySelf: 'start' }}>
        <Target size={14} /> {busy ? 'Checking your resume…' : 'How well do I match?'}
      </button>
    );
  return (
    <div className="hint-box match-box">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div className="match-ring" style={{ '--p': m.score }}>
          <span>{m.score}</span>
        </div>
        <div style={{ display: 'grid' }}>
          <b>{matchLabel(m.score)}</b>
          <span className="muted" style={{ fontSize: 12 }}>
            from your resume · {new Date(m.at).toLocaleDateString()}
          </span>
        </div>
        <button className="btn btn-sm btn-ghost" style={{ marginLeft: 'auto' }} onClick={run} disabled={busy}>
          {busy ? '…' : 'Check again'}
        </button>
      </div>
      {m.have?.length > 0 && (
        <div>
          <div className="section-label">You have</div>
          <ul className="match-list">
            {m.have.map((x) => (
              <li key={x}>✓ {x}</li>
            ))}
          </ul>
        </div>
      )}
      {m.missing?.length > 0 && (
        <div>
          <div className="section-label">Missing</div>
          <ul className="match-list">
            {m.missing.map((x) => (
              <li key={x}>– {x}</li>
            ))}
          </ul>
        </div>
      )}
      {m.tip && (
        <p style={{ margin: 0 }}>
          <b>Tip:</b> {m.tip}
        </p>
      )}
    </div>
  );
}
