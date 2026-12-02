// Ctrl+K command menu: jump to any category or run an action.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCategories } from '../features/hooks.js';
import { areaShort } from '../lib/constants.js';

export function CommandMenu({ onClose, onNewSave, onShortcuts }) {
  const navigate = useNavigate();
  const { data } = useCategories();
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef(null);
  useEffect(() => inputRef.current?.focus(), []);

  const commands = useMemo(() => {
    const go = (path) => () => navigate(path);
    const base = [
      { label: 'New save', hint: 'N', run: onNewSave },
      { label: 'Go to Home', run: go('/') },
      { label: 'Go to Needs review', run: go('/review') },
      { label: 'Go to Upcoming', run: go('/upcoming') },
      { label: 'Go to All items', run: go('/all') },
      { label: 'Manage categories', run: go('/categories') },
      { label: 'Settings', run: go('/settings') },
      { label: 'Keyboard shortcuts', hint: '?', run: onShortcuts },
    ];
    const cats = (data?.categories || []).map((c) => ({
      label: `${areaShort(c.area)} → ${c.name}`,
      hint: String(c.itemCount),
      run: go(`/c/${c.id}`),
    }));
    const needle = q.trim().toLowerCase();
    return [...base, ...cats].filter((c) => !needle || c.label.toLowerCase().includes(needle));
  }, [data, q, navigate, onNewSave, onShortcuts]);

  const run = (cmd) => {
    onClose();
    cmd?.run();
  };

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Command menu"
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose();
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActive((a) => Math.min(commands.length - 1, a + 1));
          }
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((a) => Math.max(0, a - 1));
          }
          if (e.key === 'Enter') run(commands[active]);
        }}
      >
        <input
          ref={inputRef}
          className="input"
          placeholder="Type a command or category…"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setActive(0);
          }}
        />
        <div className="cmd-list" role="listbox">
          {commands.map((c, i) => (
            <button key={c.label} className="menu-item" role="option" aria-selected={i === active} onMouseEnter={() => setActive(i)} onClick={() => run(c)}>
              <span style={{ flex: 1 }}>{c.label}</span>
              {c.hint && <span className="meta">{c.hint}</span>}
            </button>
          ))}
          {!commands.length && <p className="meta" style={{ padding: 8 }}>Nothing found.</p>}
        </div>
      </div>
    </div>
  );
}

export function ShortcutsHelp({ onClose }) {
  const rows = [
    ['/', 'Search'],
    ['N', 'New save'],
    ['Ctrl + V', 'Paste a link anywhere to save it'],
    ['J / K', 'Next / previous item'],
    ['E', 'Mark selected item done'],
    ['M', 'Move selected item'],
    ['Shift + click', 'Select many items'],
    ['Ctrl + K', 'Command menu'],
    ['1 / 2 / 3', 'Pick a category in Needs review'],
    ['Esc', 'Close panel'],
  ];
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts">
        <div className="dialog-head">
          <h2>Keyboard shortcuts</h2>
          <button className="btn btn-sm" onClick={onClose} autoFocus>
            Close
          </button>
        </div>
        <div style={{ display: 'grid', gap: 8 }}>
          {rows.map(([k, l]) => (
            <div key={k} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}>
              <span>{l}</span>
              <kbd>{k}</kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
