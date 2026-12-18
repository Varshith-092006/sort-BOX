// Manage categories: rename inline, change area, reorder, merge (drag one onto another),
// delete. Categories the AI created ("New") are listed at the top.
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Check, GitMerge, GripVertical, Pencil, Plus, Trash2 } from 'lucide-react';
import { useCategories, useCategoryMutations, useMergeSuggestions } from '../features/hooks.js';
import { api } from '../lib/api.js';
import { AREAS } from '../lib/constants.js';
import { useToast } from '../components/Toasts.jsx';
import { useConfirm } from '../components/ConfirmDialog.jsx';

function CategoryRow({ c, areaList, allCategories, onDropCategory, m, toast }) {
  const confirm = useConfirm();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(c.name);
  const [over, setOver] = useState(false);
  const index = areaList.findIndex((x) => x.id === c.id);

  const save = () => {
    setEditing(false);
    if (name.trim() && name.trim() !== c.name) {
      m.update.mutate({ id: c.id, name: name.trim() }, { onError: (e) => (toast.show(e.message), setName(c.name)) });
    }
  };
  const move = (dir) => {
    const list = [...areaList];
    const [x] = list.splice(index, 1);
    list.splice(index + dir, 0, x);
    m.reorder.mutate(list.map((it) => ({ id: it.id, area: it.area })));
  };

  return (
    <div
      className={`manage-cat${over ? ' drop-target' : ''}`}
      draggable={!editing}
      onDragStart={(e) => e.dataTransfer.setData('text/sortbox-category', c.id)}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('text/sortbox-category')) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const fromId = e.dataTransfer.getData('text/sortbox-category');
        if (fromId && fromId !== c.id) onDropCategory(fromId, c);
      }}
    >
      <div className="manage-main">
      <GripVertical size={16} className="grip" aria-hidden="true" />
      {editing ? (
        <input
          className="input"
          autoFocus
          value={name}
          maxLength={40}
          onChange={(e) => setName(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === 'Enter') save();
            if (e.key === 'Escape') {
              setName(c.name);
              setEditing(false);
            }
          }}
          aria-label="Category name"
        />
      ) : (
        <span style={{ flex: 1, fontSize: 14 }} onDoubleClick={() => setEditing(true)}>
          {c.name} {c.isNew && <span className="new-badge">New</span>}
        </span>
      )}
      <span className="meta" style={{ minWidth: 28, textAlign: 'right' }}>
        {c.itemCount}
      </span>
      </div>
      <div className="manage-actions">
      {c.isNew && (
        <button className="icon-btn" title="Keep this category" aria-label={`Keep ${c.name}`} onClick={() => m.update.mutate({ id: c.id, confirm: true })}>
          <Check size={15} />
        </button>
      )}
      <button className="icon-btn" title="Rename" aria-label={`Rename ${c.name}`} onClick={() => setEditing(true)}>
        <Pencil size={15} />
      </button>
      <button className="icon-btn" title="Move up" aria-label="Move up" disabled={index <= 0} onClick={() => move(-1)}>
        <ArrowUp size={15} />
      </button>
      <button className="icon-btn" title="Move down" aria-label="Move down" disabled={index >= areaList.length - 1} onClick={() => move(1)}>
        <ArrowDown size={15} />
      </button>
      <select
        className="select select-sm"
        value={c.area}
        onChange={(e) => m.update.mutate({ id: c.id, area: e.target.value })}
        aria-label={`Area for ${c.name}`}
      >
        {AREAS.map((a) => (
          <option key={a.id} value={a.id}>
            {a.label}
          </option>
        ))}
      </select>
      {/* Merge without dragging (dragging doesn't work on phones) */}
      <select
        className="select select-sm"
        value=""
        onChange={(e) => e.target.value && onDropCategory(c.id, allCategories.find((x) => x.id === e.target.value))}
        aria-label={`Merge ${c.name} into another category`}
      >
        <option value="">Merge into…</option>
        {allCategories
          .filter((x) => x.id !== c.id)
          .map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
      </select>
      <button
        className="icon-btn"
        title="Delete"
        aria-label={`Delete ${c.name}`}
        onClick={async () => {
          const ok = await confirm({
            tone: 'danger',
            title: `Delete “${c.name}”?`,
            message: c.itemCount
              ? `Nothing you saved is lost: its ${c.itemCount} item${c.itemCount > 1 ? 's' : ''} will move to Needs review so you can sort them again.`
              : 'This category is empty, so nothing else changes.',
            confirmLabel: 'Delete category',
          });
          if (ok) m.remove.mutate(c.id, { onSuccess: () => toast.show(`Deleted ${c.name}`) });
        }}
      >
        <Trash2 size={15} />
      </button>
      </div>
    </div>
  );
}

// "Jobs and Job Portals look like the same thing. Merge?" Overlapping categories
// confuse the AI as much as they confuse you.
function MergeSuggestions({ onMerge, toast }) {
  const { data } = useMergeSuggestions();
  const qc = useQueryClient();
  const list = data?.suggestions || [];
  if (!list.length) return null;
  const keepBoth = async (s) => {
    await api.post(`/categories/${s.from.id}/keep-apart`, { otherId: s.into.id });
    qc.invalidateQueries({ queryKey: ['merge-suggestions'] });
    toast.show(`OK, keeping ${s.from.name} and ${s.into.name} apart.`);
  };
  return (
    <section style={{ display: 'grid', gap: 6 }}>
      <div className="section-label">These look like the same thing</div>
      {list.map((s) => (
        <div key={s.from.id + s.into.id} className="hint-box merge-suggestion">
          <span>
            <GitMerge size={14} aria-hidden="true" /> Merge <b>{s.from.name}</b> ({s.from.itemCount}) into <b>{s.into.name}</b> ({s.into.itemCount})?
            <span className="muted" style={{ display: 'block', fontSize: 13 }}>
              {s.reason}
            </span>
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-sm" onClick={() => onMerge(s.from.id, s.into)}>
              Merge
            </button>
            <button className="btn btn-sm btn-ghost" onClick={() => keepBoth(s)}>
              Keep both
            </button>
          </div>
        </div>
      ))}
    </section>
  );
}

export function ManageCategories() {
  const { data } = useCategories();
  const m = useCategoryMutations();
  const toast = useToast();
  const confirm = useConfirm();
  const [adding, setAdding] = useState(null); // area id
  const [newName, setNewName] = useState('');

  const all = data?.categories || [];
  const fresh = all.filter((c) => c.isNew);

  const onDropCategory = (fromId, into) => {
    const from = all.find((c) => c.id === fromId);
    if (!from) return;
    confirm({
      tone: 'merge',
      title: `Merge “${from.name}” into “${into.name}”?`,
      message: `Everything in ${from.name} moves into ${into.name}, then ${from.name} is removed.`,
      details: [`${from.itemCount} item${from.itemCount === 1 ? '' : 's'} will move`, `${into.name} will have ${from.itemCount + into.itemCount}`],
      confirmLabel: 'Merge',
    }).then((ok) => {
      if (ok) m.merge.mutate({ id: from.id, intoId: into.id }, { onSuccess: (r) => toast.show(`Merged. ${r.moved} item(s) moved to ${into.name}.`) });
    });
  };

  const addCategory = (area) => {
    if (!newName.trim()) return setAdding(null);
    m.create.mutate(
      { name: newName.trim(), area },
      {
        onSuccess: () => {
          setNewName('');
          setAdding(null);
        },
        onError: (e) => toast.show(e.message),
      },
    );
  };

  return (
    <>
      <h1 className="page-title">Manage categories</h1>
      <p className="muted" style={{ fontSize: 14 }}>
        Use “Merge into…” (or drag one category onto another) to merge them. Tap the pencil to rename.
      </p>

      <MergeSuggestions onMerge={onDropCategory} toast={toast} />

      {fresh.length > 0 && (
        <section style={{ display: 'grid', gap: 6 }}>
          <div className="section-label">New categories made by the app</div>
          {fresh.map((c) => (
            <CategoryRow key={c.id} c={c} allCategories={all} areaList={all.filter((x) => x.area === c.area)} onDropCategory={onDropCategory} m={m} toast={toast} />
          ))}
        </section>
      )}

      {(data?.areas || []).map(({ area, categories }) => (
        <section key={area} style={{ display: 'grid', gap: 6 }}>
          <div className="section-label" style={{ display: 'flex', alignItems: 'center' }}>
            <span style={{ flex: 1 }}>{AREAS.find((a) => a.id === area)?.label}</span>
            <button className="btn btn-ghost btn-sm" onClick={() => setAdding(area)}>
              <Plus size={14} /> Add
            </button>
          </div>
          {categories.map((c) => (
            <CategoryRow key={c.id} c={c} allCategories={all} areaList={categories} onDropCategory={onDropCategory} m={m} toast={toast} />
          ))}
          {!categories.length && adding !== area && <p className="meta">No categories here yet.</p>}
          {adding === area && (
            <form
              className="copy-row"
              onSubmit={(e) => {
                e.preventDefault();
                addCategory(area);
              }}
            >
              <input className="input" autoFocus placeholder="Category name" value={newName} maxLength={40} onChange={(e) => setNewName(e.target.value)} />
              <button className="btn btn-primary">Add</button>
              <button type="button" className="btn" onClick={() => setAdding(null)}>
                Cancel
              </button>
            </form>
          )}
        </section>
      ))}
    </>
  );
}
