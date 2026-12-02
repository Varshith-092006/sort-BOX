import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useMe } from './features/hooks.js';
import { Layout } from './components/Layout.jsx';
import { Landing } from './pages/Landing.jsx';
import { Onboarding } from './pages/Onboarding.jsx';
import { Home } from './pages/Home.jsx';
import { ListPage } from './pages/ListPage.jsx';
import { SearchPage } from './pages/SearchPage.jsx';
import { Review } from './pages/Review.jsx';
import { Upcoming } from './pages/Upcoming.jsx';
import { ManageCategories } from './pages/ManageCategories.jsx';
import { Settings } from './pages/Settings.jsx';
import { Browse } from './pages/Browse.jsx';
import { Shared } from './pages/Shared.jsx';

// Light by default; follows the system when the setting is "system".
function useTheme(theme = 'system') {
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && media.matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#1C1917' : '#0F766E');
    };
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme]);
}

function RequireUser({ children }) {
  const { data: user } = useMe();
  const location = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  if (!user.onboarded && location.pathname !== '/onboarding') return <Navigate to="/onboarding" replace />;
  return children;
}

export function App() {
  const { data: user, isLoading } = useMe();
  useTheme(user?.settings?.theme);

  if (isLoading) return null;

  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/" replace /> : <Landing />} />
      <Route path="/signup" element={user ? <Navigate to="/" replace /> : <Landing initialMode="signup" />} />
      <Route
        path="/onboarding"
        element={
          <RequireUser>
            <Onboarding />
          </RequireUser>
        }
      />
      <Route path="/shared" element={<Shared />} />
      <Route
        element={
          <RequireUser>
            <Layout />
          </RequireUser>
        }
      >
        <Route index element={<Home />} />
        <Route path="all" element={<ListPage mode="all" />} />
        <Route path="area/:area" element={<ListPage mode="area" />} />
        <Route path="c/:categoryId" element={<ListPage mode="category" />} />
        <Route path="search" element={<SearchPage />} />
        <Route path="review" element={<Review />} />
        <Route path="upcoming" element={<Upcoming />} />
        <Route path="categories" element={<ManageCategories />} />
        <Route path="settings" element={<Settings />} />
        <Route path="browse" element={<Browse />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
