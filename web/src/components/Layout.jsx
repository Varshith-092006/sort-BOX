// App shell: top bar with search and "+ Save", sidebar, main content, detail panel,
// and a bottom tab bar on mobile (Section 12.5).
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { CalendarClock, FolderOpen, Home, Plus, Search, User, MessageCircleQuestion } from 'lucide-react';
import { Sidebar } from './Sidebar.jsx';
import { ItemDetail } from './ItemDetail.jsx';
import { UiProvider, useUi } from './UiContext.jsx';
import { ThemeToggle } from './ThemeToggle.jsx';

function SearchBar() {
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const onSearchPage = location.pathname === '/search';
  const [q, setQ] = useState(onSearchPage ? params.get('q') || '' : '');

  useEffect(() => {
    if (!onSearchPage) setQ('');
  }, [onSearchPage]);

  // Debounced by 200 ms (Section 10).
  useEffect(() => {
    const t = setTimeout(() => {
      const trimmed = q.trim();
      if (trimmed && trimmed !== params.get('q')) navigate(`/search?q=${encodeURIComponent(trimmed)}`, { replace: onSearchPage });
      if (!trimmed && onSearchPage) navigate('/', { replace: true });
    }, 200);
    return () => clearTimeout(t);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="search-wrap" role="search">
      <Search size={16} />
      <input
        id="global-search"
        className="input"
        type="search"
        placeholder="Search everything…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        aria-label="Search"
        autoComplete="off"
      />
      <kbd>/</kbd>
    </div>
  );
}

function Shell() {
  const ui = useUi();
  return (
    <div className="shell">
      <header className="topbar">
        <Link to="/" className="brand" aria-label="Sortbox home">
          <img src="/icon.svg" alt="" />
          <span>Sortbox</span>
        </Link>
        <SearchBar />
        <div className="topbar-right">
          <button className="btn btn-ghost hide-mobile" onClick={ui.openCommand} title="Command menu">
            <kbd>Ctrl K</kbd>
          </button>
          <ThemeToggle />
          <button className="btn btn-primary hide-mobile" onClick={() => ui.openSave()}>
            <Plus size={16} /> Save
          </button>
          <Link to="/settings" className="icon-btn hide-mobile" aria-label="Settings">
            <User size={18} />
          </Link>
        </div>
      </header>

      <Sidebar />

      <div className={`main${ui.selectedId ? ' with-detail' : ''}`}>
        <main className="content" id="main">
          <div className="content-inner">
            <Outlet />
          </div>
        </main>
        {ui.selectedId && <ItemDetail id={ui.selectedId} key={ui.selectedId} />}
      </div>

      <nav className="tabbar" aria-label="Main">
        <NavLink to="/" end>
          <Home size={20} />
          Home
        </NavLink>
        <NavLink to="/browse">
          <FolderOpen size={20} />
          Browse
        </NavLink>
        <button onClick={() => ui.openSave()} aria-label="Save something">
          <span className="save-fab">
            <Plus size={22} />
          </span>
        </button>
        <NavLink to="/ask">
          <MessageCircleQuestion size={20} />
          Ask
        </NavLink>
        <NavLink to="/settings">
          <User size={20} />
          Me
        </NavLink>
      </nav>
    </div>
  );
}

export function Layout() {
  return (
    <UiProvider>
      <Shell />
    </UiProvider>
  );
}
