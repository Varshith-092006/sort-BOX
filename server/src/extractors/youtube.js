// YouTube: title/channel/thumbnail from oEmbed (no key needed), description from the
// YouTube Data API (if YOUTUBE_API_KEY is set), and the transcript (best accuracy).
import { fetchTranscript } from 'youtube-transcript';
import { config } from '../config.js';
import { safeFetch } from '../lib/safeFetch.js';

export function youtubeId(url) {
  try {
    return new URL(url).searchParams.get('v');
  } catch {
    return null;
  }
}

export async function extractYoutube(url) {
  const id = youtubeId(url);
  const out = { title: '', text: '', author: '', thumbnailUrl: '', publishedAt: null, extra: { videoId: id } };

  const oembed = await safeFetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`);
  if (oembed.ok) {
    const data = oembed.json();
    out.title = data.title || '';
    out.author = data.author_name || '';
    out.thumbnailUrl = data.thumbnail_url || '';
  } else if (oembed.status === 404 || oembed.status === 401) {
    throw new Error('Video is private or does not exist');
  }

  const parts = [];
  if (id && config.youtubeApiKey) {
    try {
      const api = await safeFetch(
        `https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${id}&key=${config.youtubeApiKey}`,
      );
      const snippet = api.ok ? api.json().items?.[0]?.snippet : null;
      if (snippet) {
        parts.push(snippet.description || '');
        out.publishedAt = snippet.publishedAt || null;
        if (snippet.tags?.length) parts.push('Tags: ' + snippet.tags.slice(0, 15).join(', '));
      }
    } catch (err) {
      console.warn('[youtube] data api failed:', err.message);
    }
  }

  if (id) {
    try {
      const lines = await fetchTranscript(id);
      const transcript = lines.map((l) => l.text).join(' ').replace(/&amp;#39;/g, "'").replace(/&amp;/g, '&');
      if (transcript) parts.push('Transcript: ' + transcript);
    } catch {
      /* many videos have no transcript; that is fine */
    }
  }

  out.text = parts.filter(Boolean).join('\n\n');
  return out;
}
