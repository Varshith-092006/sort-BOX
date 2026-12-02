// Sun / moon button that switches between light and dark.
import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { useMe, useUpdateMe } from '../features/hooks.js';
import { currentlyDark, saveTheme } from '../features/theme.js';

export function ThemeToggle({ className = '' }) {
  const { data: user } = useMe();
  const update = useUpdateMe();
  const [dark, setDark] = useState(currentlyDark);

  // Stay in sync if the theme changes somewhere else (Settings page, system setting).
  useEffect(() => {
    const sync = () => setDark(currentlyDark());
    const obs = new MutationObserver(sync);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    sync();
    // The account's saved theme is applied right after the first paint; check once more then.
    const t = setTimeout(sync, 0);
    return () => {
      obs.disconnect();
      clearTimeout(t);
    };
  }, []);

  // Also re-check whenever the logged-in user's theme setting changes.
  useEffect(() => {
    const t = setTimeout(() => setDark(currentlyDark()), 0);
    return () => clearTimeout(t);
  }, [user?.settings?.theme]);

  const toggle = () => {
    const next = currentlyDark() ? 'light' : 'dark';
    saveTheme(next);
    if (user) update.mutate({ settings: { theme: next } });
  };

  const label = dark ? 'Switch to light mode' : 'Switch to dark mode';
  return (
    <button className={`icon-btn theme-toggle ${className}`} onClick={toggle} aria-label={label} title={label}>
      {dark ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  );
}
