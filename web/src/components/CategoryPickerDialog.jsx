// Pick a category (or create a new one). Opens as a dialog on desktop and a
// bottom sheet on mobile, so it is always within thumb reach.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { useCategories } from '../features/hooks.js';
import { AREAS, areaShort } from '../lib/constants.js';

export function CategoryPickerDialog({ title = 'Move to…', currentId, defaultArea = 'learning', onPick, onClose }) {
  const { data } = useCategories();
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const [newArea, setNewArea] = useState(defaultArea);
  const inputRef = useRef(null);

  useEffect(() => inputRef.current?.focus(), []);

  const options = useMemo(() => {
    const all = data?.categories || [];
    const needle = q.trim().toLowerCase();
    return all.filter((c) => !needle || c.name.toLowerCase().includes(needle) || c.area.includes(needle));
  }, [data, q]);

  const exact = options.some((c) => c.name.toLowerCase() === q.trim().toLowerCase());
  const canCreate = q.trim().length > 0 && !exact;
  const total = options.length + (canCreate ? 1 : 0);

  const choose = (index) => {
    if (index < options.length) onPick({ categoryId: options[index].id, name: options[index].name, area: options[index].area });
    else if (canCreate) onPick({ newCategory: { name: q.trim(), area: newArea }, name: q.trim(), area: newArea });
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(total - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(active);
    } else if (e.key === 'Escape') {
      onClose();
    }
  };

  return (
    <div className="overlay sheet-on-mobile" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label={title} onKeyDown={onKeyDown}>
        <div className="sheet-handle" aria-hidden="true" />
        <div className="dialog-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <input
          ref={inputRef}
          className="input"
          placeholder="Find or create a category…"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setActive(0);
          }}
        />
        <div className="cmd-list" role="listbox">
          {AREAS.map((area) => {
            const inArea = options.filter((c) => c.area === area.id);
            if (!inArea.length) return null;
            return (
              <div key={area.id}>
                <div className="section-label menu-label">{area.label}</div>
                {inArea.map((c) => {
                  const index = options.indexOf(c);
                  return (
                    <button
                      key={c.id}
                      className="menu-item"
                      role="option"
                      aria-selected={index === active}
                      onMouseEnter={() => setActive(index)}
                      onClick={() => choose(index)}
                    >
                      <span className="chip" data-area={c.area}>
                        {areaShort(c.area)}
                      </span>
                      <span style={{ flex: 1 }}>{c.name}</span>
                      {c.id === currentId && <span className="meta">current</span>}
                    </button>
                  );
                })}
              </div>
            );
          })}
          {canCreate && (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', paddingTop: 6 }}>
              <button
                className="menu-item"
                role="option"
                aria-selected={active === options.length}
                onClick={() => choose(options.length)}
                style={{ flex: 1 }}
              >
                <Plus size={16} /> Create “{q.trim()}”
              </button>
              <select className="select" style={{ width: 150 }} value={newArea} onChange={(e) => setNewArea(e.target.value)} aria-label="Area for new category">
                {AREAS.map((a) => (
                  <option key={a.id} value={a.id}>
                    in {a.label}
                  </option>
                ))}
              </select>
            </div>
          )}
          {!total && <p className="meta" style={{ padding: 8 }}>Type a name to create a category.</p>}
        </div>
      </div>
    </div>
  );
}
