// Recipes → one shopping list, grouped like a shop, with tick boxes and Copy / Send.
import { useMemo, useState } from 'react';
import { Check, Copy, Send, ShoppingCart, X } from 'lucide-react';
import { api } from '../lib/api.js';
import { useToast } from './Toasts.jsx';

const MAX = 12;
const TICKS_KEY = 'sortbox-shopping-ticks';

export const isRecipe = (item) => item?.ai?.type === 'recipe';

/** A button that opens the dialog for these recipes. */
export function ShoppingListButton({ recipes, label = 'Shopping list', className = 'btn btn-sm' }) {
  const [open, setOpen] = useState(false);
  if (!recipes?.length) return null;
  return (
    <>
      <button className={className} onClick={() => setOpen(true)} title="Make one shopping list from these recipes">
        <ShoppingCart size={14} /> {label}
      </button>
      {open && <ShoppingListDialog recipes={recipes} onClose={() => setOpen(false)} />}
    </>
  );
}

function ShoppingListDialog({ recipes, onClose }) {
  const toast = useToast();
  const [picked, setPicked] = useState(() => new Set(recipes.slice(0, MAX).map((r) => r.id)));
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [hidePantry, setHidePantry] = useState(true);
  const [ticks, setTicks] = useState(() => new Set());

  const make = async () => {
    setBusy(true);
    setError('');
    try {
      const r = await api.post('/tools/shopping-list', { itemIds: [...picked] });
      setList(r);
      setTicks(new Set(JSON.parse(localStorage.getItem(TICKS_KEY) || '[]')));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const toggleTick = (key) => {
    const next = new Set(ticks);
    next.has(key) ? next.delete(key) : next.add(key);
    setTicks(next);
    localStorage.setItem(TICKS_KEY, JSON.stringify([...next].slice(-300)));
  };

  const groups = useMemo(
    () => (list?.groups || []).map((g) => ({ ...g, items: g.items.filter((x) => !(hidePantry && x.pantry)) })).filter((g) => g.items.length),
    [list, hidePantry],
  );
  const pantryCount = (list?.groups || []).reduce((n, g) => n + g.items.filter((x) => x.pantry).length, 0);

  const asText = () =>
    [
      `Shopping list (${list.recipes.map((r) => r.title).join(', ')})`,
      ...groups.flatMap((g) => [``, `*${g.name}*`, ...g.items.map((x) => `${ticks.has(x.name.toLowerCase()) ? '✓' : '☐'} ${x.name}${x.qty ? ` – ${x.qty}` : ''}`)]),
    ].join('\n');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(asText());
      toast.show('List copied');
    } catch {
      toast.show('Could not copy');
    }
  };
  const send = () => {
    const text = asText();
    if (navigator.share) navigator.share({ title: 'Shopping list', text }).catch(() => {});
    else window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  };

  return (
    <div className="overlay sheet-on-mobile" onMouseDown={(e) => e.target === e.currentTarget && onClose()} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="dialog shopping" role="dialog" aria-modal="true" aria-label="Shopping list">
        <div className="sheet-handle" aria-hidden="true" />
        <div className="dialog-head">
          <h2>
            <ShoppingCart size={16} style={{ verticalAlign: '-2px' }} /> Shopping list
          </h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        {!list && (
          <>
            <p className="muted" style={{ fontSize: 13 }}>
              Pick the recipes you want to cook. Sortbox reads each one (caption, page or video text) and makes one list, with each
              recipe's amount.
            </p>
            <div className="pick-list">
              {recipes.map((r) => (
                <label key={r.id} className="pick-row">
                  <input
                    type="checkbox"
                    checked={picked.has(r.id)}
                    disabled={!picked.has(r.id) && picked.size >= MAX}
                    onChange={() => {
                      const next = new Set(picked);
                      next.has(r.id) ? next.delete(r.id) : next.add(r.id);
                      setPicked(next);
                    }}
                  />
                  <span>{r.content?.title || r.ai?.summary || 'Recipe'}</span>
                </label>
              ))}
            </div>
            {error && <p className="error-text">{error}</p>}
            <div className="dialog-actions">
              <button className="btn btn-ghost" onClick={onClose}>
                Cancel
              </button>
              <button className="btn btn-primary" disabled={busy || !picked.size} onClick={make}>
                {busy ? 'Reading the recipes…' : `Make the list (${picked.size})`}
              </button>
            </div>
          </>
        )}

        {list && (
          <>
            {list.missing.length > 0 && (
              <p className="muted" style={{ fontSize: 12 }}>
                No ingredients found in: {list.missing.map((id) => list.recipes.find((r) => r.id === id)?.title).filter(Boolean).join(', ')}
              </p>
            )}
            {pantryCount > 0 && (
              <label className="pick-row" style={{ fontSize: 13 }}>
                <input type="checkbox" checked={hidePantry} onChange={(e) => setHidePantry(e.target.checked)} />
                Hide things you usually have (salt, oil, sugar… {pantryCount})
              </label>
            )}
            <div className="shop-groups">
              {groups.map((g) => (
                <section key={g.name}>
                  <div className="section-label">{g.name}</div>
                  {g.items.map((x) => {
                    const key = x.name.toLowerCase();
                    const done = ticks.has(key);
                    return (
                      <button key={x.name} className={`shop-row${done ? ' done' : ''}`} onClick={() => toggleTick(key)}>
                        <span className="shop-tick">{done && <Check size={12} />}</span>
                        <span className="shop-name">{x.name}</span>
                        <span className="muted">{x.qty}</span>
                      </button>
                    );
                  })}
                </section>
              ))}
              {!groups.length && <p className="muted">No ingredients found in these recipes.</p>}
            </div>
            <div className="dialog-actions">
              <button className="btn btn-ghost" onClick={() => setList(null)}>
                Change recipes
              </button>
              <button className="btn" onClick={copy}>
                <Copy size={14} /> Copy
              </button>
              <button className="btn btn-primary" onClick={send}>
                <Send size={14} /> Send
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
