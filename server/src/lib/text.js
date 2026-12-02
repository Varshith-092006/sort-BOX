// Small text helpers used in many places.

// Keeps the first 4000 and the last 1000 characters (Section 5.3: trimming).
export function trimForAi(text, head = 4000, tail = 1000) {
  const clean = String(text || '').replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  if (clean.length <= head + tail) return clean;
  return `${clean.slice(0, head)}\n...\n${clean.slice(-tail)}`;
}

export function slugify(name) {
  return (
    String(name)
      .toLowerCase()
      .replace(/&/g, ' and ')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'category'
  );
}

// "  system   DESIGN " -> "systemdesign". Compares names ignoring case and spaces.
export function nameKey(name) {
  return String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function titleCase(s) {
  return String(s || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => (w === w.toUpperCase() ? w : w[0].toUpperCase() + w.slice(1)))
    .join(' ');
}

export function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
