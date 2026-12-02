// Finds where an item came from using only the link's domain (Section 3.4). No AI needed.

export const SOURCES = [
  'instagram', 'youtube', 'substack', 'linkedin', 'github', 'unstop', 'x',
  'chatgpt', 'claude', 'email', 'telegram', 'whatsapp', 'web', 'note',
];

export function detectSource(url) {
  if (!url) return 'note';
  let u;
  try {
    u = new URL(url);
  } catch {
    return 'note';
  }
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  const is = (d) => host === d || host.endsWith('.' + d);

  if (is('instagram.com')) return 'instagram';
  if (is('youtube.com') || is('youtu.be')) return 'youtube';
  if (is('substack.com')) return 'substack';
  if (is('linkedin.com') || is('lnkd.in')) return 'linkedin';
  if (is('github.com')) return 'github';
  if (is('unstop.com')) return 'unstop';
  if (is('x.com') || is('twitter.com')) return 'x';
  if (is('chatgpt.com') || is('chat.openai.com')) return 'chatgpt';
  if (is('claude.ai')) return 'claude';
  if (is('t.me') || is('telegram.me')) return 'telegram';
  if (is('wa.me') || is('whatsapp.com')) return 'whatsapp';
  return 'web';
}
