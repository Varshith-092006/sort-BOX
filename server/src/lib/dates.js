// Finds a clearly written deadline in text (used by the offline sorter).
// Never guesses: it only returns a date that appears near words like "apply by".

const MONTHS = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11,
};
const CUE = /(apply by|last date|deadline|closes? on|registration ends?|apply before|ends on|due date)/i;

function iso(y, m, d) {
  const date = new Date(Date.UTC(y, m, d));
  if (date.getUTCMonth() !== m || date.getUTCDate() !== d) return null;
  return date.toISOString().slice(0, 10);
}

export function parseDate(s) {
  s = s.trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return iso(+m[1], +m[2] - 1, +m[3]);
  // 12/12/2026 or 12-12-2026 -> day first (India)
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
  if (m) return iso(+m[3], +m[2] - 1, +m[1]);
  // 12 December 2026, 12th Dec, 2026
  m = s.match(/^(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3,9})\.?,?\s+(\d{4})/i);
  if (m && MONTHS[m[2].slice(0, 4).toLowerCase()] !== undefined) return iso(+m[3], MONTHS[m[2].slice(0, 4).toLowerCase()], +m[1]);
  if (m && MONTHS[m[2].slice(0, 3).toLowerCase()] !== undefined) return iso(+m[3], MONTHS[m[2].slice(0, 3).toLowerCase()], +m[1]);
  // December 12, 2026
  m = s.match(/^([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/i);
  if (m && MONTHS[m[1].slice(0, 3).toLowerCase()] !== undefined) return iso(+m[3], MONTHS[m[1].slice(0, 3).toLowerCase()], +m[2]);
  return null;
}

export function findDeadline(text) {
  const t = String(text || '');
  const re = new RegExp(CUE.source, 'gi');
  let cue;
  while ((cue = re.exec(t))) {
    const after = t.slice(cue.index + cue[0].length, cue.index + cue[0].length + 40).replace(/^[\s:–-]*(is|on)?\s*/i, '');
    const date = parseDate(after);
    if (date) return date;
  }
  return null;
}
