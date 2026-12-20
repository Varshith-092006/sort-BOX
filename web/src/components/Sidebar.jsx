// Left sidebar: Home, Needs review, Upcoming, then areas with their categories.
// Drag a card onto a category to move it there.
import { useState } from 'react';
import { NavLink, Link } from 'react-router-dom';
import { CalendarClock, FolderCog, Home, Inbox, Layers, MessageCircleQuestion, Plus, Popcorn, Briefcase, Sparkles } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useCategories, useFolders } from '../features/hooks.js';
import { FolderDialog } from './FolderDialog.jsx';
import { AREAS } from '../lib/constants.js';
import { api } from '../lib/api.js';
import { useToast } from './Toasts.jsx';
import { refreshSidebar } from '../features/cache.js';

function DropCategory({ category }) {
  const [over, setOver] = useState(false);
  const qc = useQueryClient();
  const toast = useToast();
  return (
    <NavLink
      to={`/c/${category.id}`}
      className={({ isActive }) => `nav-link${isActive ? ' active' : ''}${over ? ' drop-target' : ''}`}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('text/sortbox-item')) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={async (e) => {
        e.preventDefault();
        setOver(false);
        const id = e.dataTransfer.getData('text/sortbox-item');
        if (!id) return;
        try {
          await api.patch(`/items/${id}`, { categoryId: category.id });
          toast.show(`Moved to ${category.name}`);
          refreshSidebar(qc);
          qc.invalidateQueries({ queryKey: ['items'] });
          qc.invalidateQueries({ queryKey: ['review'] });
        } catch (err) {
          toast.show(err.message);
        }
      }}
    >
      <span>{category.name}</span>
      {category.isNew && <span className="new-badge">New</span>}
      <span className="count">{category.itemCount || ''}</span>
    </NavLink>
  );
}

function SmartFolders() {
  const { data } = useFolders();
  const [creating, setCreating] = useState(false);
  const folders = data?.folders || [];
  return (
    <div className="nav-group">
      <div className="section-label nav-label-row">
        <span>Smart folders</span>
        <button className="icon-btn icon-btn-xs" onClick={() => setCreating(true)} aria-label="New smart folder" title="New smart folder">
          <Plus size={14} />
        </button>
      </div>
      {folders.map((f) => (
        <NavLink key={f.id} to={`/f/${f.id}`} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
          <Sparkles size={14} /> <span>{f.name}</span>
        </NavLink>
      ))}
      {!folders.length && (
        <button className="nav-link nav-hint" onClick={() => setCreating(true)}>
          <Plus size={14} /> Make one, e.g. “Goa trip”
        </button>
      )}
      {creating && <FolderDialog onClose={() => setCreating(false)} />}
    </div>
  );
}

export function Sidebar() {
  const { data } = useCategories();
  const needsReview = data?.needsReview || 0;

  return (
    <nav className="sidebar" aria-label="Categories">
      <NavLink to="/" end className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
        <Home size={16} /> Home
      </NavLink>
      {needsReview > 0 && (
        <NavLink to="/review" className={({ isActive }) => `nav-link nav-review${isActive ? ' active' : ''}`}>
          <Inbox size={16} /> Needs review <span className="count" style={{ color: 'inherit' }}>{needsReview}</span>
        </NavLink>
      )}
      <NavLink to="/ask" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
        <MessageCircleQuestion size={16} /> Ask Sortbox
      </NavLink>
      <NavLink to="/upcoming" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
        <CalendarClock size={16} /> Upcoming
      </NavLink>
      <NavLink to="/watchlist" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
        <Popcorn size={16} /> Watchlist
      </NavLink>
      <NavLink to="/applications" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
        <Briefcase size={16} /> Applications
      </NavLink>
      <NavLink to="/all" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
        <Layers size={16} /> All items
      </NavLink>

      <SmartFolders />

      {(data?.areas || []).map(({ area, categories }) => {
        if (!categories.length) return null;
        const label = AREAS.find((a) => a.id === area)?.label || area;
        return (
          <div className="nav-group" key={area}>
            <div className="section-label">
              <Link to={`/area/${area}`}>{label}</Link>
            </div>
            {categories.map((c) => (
              <DropCategory key={c.id} category={c} />
            ))}
          </div>
        );
      })}

      <div className="nav-group">
        <NavLink to="/categories" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
          <FolderCog size={16} /> Manage categories
        </NavLink>
      </div>
    </nav>
  );
}
