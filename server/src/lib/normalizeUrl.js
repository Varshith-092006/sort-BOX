// Cleans a URL so the same link always looks the same (Section 5.2).

const TRACKING_PARAMS = new Set([
  'igsh', 'igshid', 'si', 'fbclid', 'gclid', 'mc_cid', 'mc_eid', 'ref', 'ref_src',
  'ref_url', 'feature', 'trk', 'trackingid', 'lipi', 'rcm',
]);

export function normalizeUrl(input) {
  let url;
  try {
    url = new URL(String(input).trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;

  url.hash = '';
  url.hostname = url.hostname.toLowerCase().replace(/^(www\.|m\.|mobile\.)/, '');
  url.protocol = 'https:';

  // Remove tracking parameters.
  for (const key of [...url.searchParams.keys()]) {
    const lower = key.toLowerCase();
    if (lower.startsWith('utm_') || TRACKING_PARAMS.has(lower)) url.searchParams.delete(key);
  }

  // YouTube: youtu.be/ID, /shorts/ID, /embed/ID, /live/ID  ->  youtube.com/watch?v=ID
  if (url.hostname === 'youtu.be') {
    const id = url.pathname.slice(1).split('/')[0];
    if (id) return `https://youtube.com/watch?v=${id}`;
  }
  if (url.hostname === 'youtube.com' || url.hostname === 'music.youtube.com') {
    const m = url.pathname.match(/^\/(shorts|embed|live|v)\/([\w-]{6,})/);
    if (m) return `https://youtube.com/watch?v=${m[2]}`;
    if (url.pathname === '/watch' && url.searchParams.get('v')) {
      const v = url.searchParams.get('v');
      const list = url.searchParams.get('list');
      return `https://youtube.com/watch?v=${v}${list ? `&list=${list}` : ''}`;
    }
  }

  // Instagram: keep only /reel/ID/ or /p/ID/
  if (url.hostname === 'instagram.com') {
    const m = url.pathname.match(/^\/(?:[\w.]+\/)?(reel|reels|p|tv)\/([\w-]+)/);
    if (m) return `https://instagram.com/${m[1] === 'reels' ? 'reel' : m[1]}/${m[2]}/`;
  }

  if (url.hostname === 'twitter.com') url.hostname = 'x.com';

  url.searchParams.sort();
  let out = url.toString();
  // Drop a trailing slash on non-root paths so "a/b" and "a/b/" are the same.
  if (url.pathname.length > 1 && url.pathname.endsWith('/') && !url.search) out = out.slice(0, -1);
  return out;
}

// Finds the first http(s) link inside a block of text.
export function extractFirstUrl(text) {
  const m = String(text || '').match(/https?:\/\/[^\s<>"']+/i);
  if (!m) return null;
  return m[0].replace(/[.,;:!?)\]]+$/, '');
}
