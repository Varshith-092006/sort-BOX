// Create or edit a smart folder: a name, and (optionally) what belongs in it.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { api } from '../lib/api.js';
import { useToast } from './Toasts.jsx';

const EXAMPLES = [
  ['Goa trip', 'hotels, beaches, things to pack, cheap flights'],
  ['Placement prep', 'DSA, interview questions, resume tips, company info'],
  ['Wedding planning', 'venues, outfits, decor, caterers, gift ideas'],
  ['New house', 'furniture, home loans, interior ideas, appliances'],
];

export function FolderDialog({ folder, onClose }) {
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const [name, setName] = useState(folder?.name || '');
  const [about, setAbout] = useState(folder?.about || '');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (folder) {
        await api.patch(`/folders/${folder.id}`, { name, about });
        toast.show('Folder updated. Sortbox is looking through your items again.');
      } else {
        const r = await api.post('/folders', { name, about });
        navigate(`/f/${r.folder.id}`);
        toast.show(`Made ${r.folder.name}. It fills up with matching items on its own.`);
      }
      await qc.invalidateQueries({ queryKey: ['folders'] });
      qc.invalidateQueries({ queryKey: ['items', 'folder'] });
      onClose();
    } catch (err) {
      toast.show(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="overlay sheet-on-mobile" onMouseDown={(e) => e.target === e.currentTarget && onClose()} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <form className="dialog" role="dialog" aria-modal="true" aria-label={folder ? 'Edit smart folder' : 'New smart folder'} onSubmit={submit}>
        <div className="sheet-handle" aria-hidden="true" />
        <div className="dialog-head">
          <h2>{folder ? 'Edit smart folder' : 'New smart folder'}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        {!folder && (
          <p className="muted" style={{ fontSize: 13 }}>
            Name a topic or plan. Sortbox gathers everything you saved about it from all your categories, and adds new things as you save
            them.
          </p>
        )}
        <label className="field">
          <span>Name</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="e.g. Goa trip" autoFocus required />
        </label>
        <label className="field">
          <span>
            What goes in it? <span className="muted">(optional, makes it more accurate)</span>
          </span>
          <textarea className="textarea" rows={2} value={about} onChange={(e) => setAbout(e.target.value)} maxLength={300} placeholder="e.g. hotels, beaches, things to pack" />
        </label>
        {!folder && (
          <div className="card-row">
            {EXAMPLES.map(([n, a]) => (
              <button
                type="button"
                key={n}
                className="filter-chip"
                onClick={() => {
                  setName(n);
                  setAbout(a);
                }}
              >
                {n}
              </button>
            ))}
          </div>
        )}
        <div className="dialog-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" disabled={busy || !name.trim()}>
            {folder ? 'Save' : 'Make folder'}
          </button>
        </div>
      </form>
    </div>
  );
}
