// Light / dark theme. The choice is kept in localStorage (so the login page remembers it)
// and in the user's settings when logged in. "system" follows the phone or computer setting.
import { useEffect } from 'react';

const KEY = 'sortbox-theme';
const COLORS = { light: '#FAFAFA', dark: '#0A0A0A' };

export function storedTheme() {
  return localStorage.getItem(KEY) || 'system';
}

function isDark(pref) {
  return pref === 'dark' || (pref === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
}

export function applyTheme(pref, { animate = false } = {}) {
  const root = document.documentElement;
  if (animate) {
    root.classList.add('theme-switching');
    setTimeout(() => root.classList.remove('theme-switching'), 300);
  }
  const dark = isDark(pref);
  root.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? COLORS.dark : COLORS.light);
}

export function saveTheme(pref) {
  localStorage.setItem(KEY, pref);
  applyTheme(pref, { animate: true });
}

export function currentlyDark() {
  return document.documentElement.dataset.theme === 'dark';
}

// Applies the theme and follows system changes when the preference is "system".
export function useTheme(pref) {
  useEffect(() => {
    const value = pref || storedTheme();
    if (pref) localStorage.setItem(KEY, pref);
    applyTheme(value);
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyTheme(value, { animate: true });
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [pref]);
}
