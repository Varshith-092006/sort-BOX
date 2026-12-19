// Mobile "Browse" tab: the sidebar as a list of areas you can expand.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronRight, Inbox, Layers, CalendarClock, Popcorn, Briefcase, BarChart3 } from 'lucide-react';
import { useCategories } from '../features/hooks.js';
import { AREAS } from '../lib/constants.js';

export function Browse() {
  const { data } = useCategories();
  // Until the user opens or closes one, the first two areas they use are open
  // (Learning and Work for a student, Home and Health for a homemaker...).
  const [picked, setOpen] = useState(null);
  const firstAreas = (data?.areas || []).filter((a) => a.categories.length).slice(0, 2).map((a) => a.area);
  const open = picked || new Set(firstAreas);
  const toggle = (a) =>
    setOpen(() => {
      const n = new Set(open);
      n.has(a) ? n.delete(a) : n.add(a);
      return n;
    });

  return (
    <>
      <h1 className="page-title">Browse</h1>
      <div className="panel" style={{ padding: 6 }}>
        {data?.needsReview > 0 && (
          <Link to="/review" className="nav-link nav-review">
            <Inbox size={16} /> Needs review <span className="count">{data.needsReview}</span>
          </Link>
        )}
        <Link to="/upcoming" className="nav-link">
          <CalendarClock size={16} /> Upcoming
        </Link>
        <Link to="/watchlist" className="nav-link">
          <Popcorn size={16} /> Watchlist
        </Link>
        <Link to="/applications" className="nav-link">
          <Briefcase size={16} /> Applications
        </Link>
        <Link to="/insights" className="nav-link">
          <BarChart3 size={16} /> Insights
        </Link>
        <Link to="/all" className="nav-link">
          <Layers size={16} /> All items
        </Link>
      </div>
      {(data?.areas || []).map(({ area, categories }) => {
        if (!categories.length) return null;
        const total = categories.reduce((s, c) => s + (c.itemCount || 0), 0);
        const isOpen = open.has(area);
        return (
          <div key={area} className="panel" style={{ padding: 6 }}>
            <button className="nav-link" onClick={() => toggle(area)} aria-expanded={isOpen} style={{ fontWeight: 600 }}>
              {isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
              {AREAS.find((a) => a.id === area)?.label}
              <span className="count">{total}</span>
            </button>
            {isOpen &&
              categories.map((c) => (
                <Link key={c.id} to={`/c/${c.id}`} className="nav-link" style={{ paddingLeft: 32 }}>
                  {c.name} {c.isNew && <span className="new-badge">New</span>}
                  <span className="count">{c.itemCount || ''}</span>
                </Link>
              ))}
          </div>
        );
      })}
      <Link to="/categories" className="btn">
        Manage categories
      </Link>
    </>
  );
}
