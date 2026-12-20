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

/**
 * The transcript with start times, in English when the video has English captions
 * (otherwise the first language it has).
 * @returns {Promise<{ at: number, text: string }[]>} at = seconds from the start
 */
export async function timedTranscript(videoId) {
  let lines = null;
  for (const opts of [{ lang: 'en' }, undefined]) {
    try {
      lines = await fetchTranscript(videoId, opts);
      if (lines?.length) break;
    } catch {
      lines = null;
    }
  }
  if (!lines?.length) return [];
  // Depending on the caption format, times come in milliseconds or seconds.
  const durations = lines.map((l) => Number(l.duration) || 0).sort((a, b) => a - b);
  const inMs = durations[Math.floor(durations.length / 2)] > 100;
  return lines
    .map((l) => ({
      at: Math.max(0, Math.round((Number(l.offset) || 0) / (inMs ? 1000 : 1))),
      text: decodeEntities(String(l.text || '')).replace(/\s+/g, ' ').trim(),
    }))
    .filter((l) => l.text);
}

function decodeEntities(text) {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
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
    // Many videos have no transcript; that is fine.
    const transcript = (await timedTranscript(id)).map((l) => l.text).join(' ');
    if (transcript) parts.push('Transcript: ' + transcript);
  }

  out.text = parts.filter(Boolean).join('\n\n');
  return out;
}
