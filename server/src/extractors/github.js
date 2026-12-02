// GitHub: repo description, topics, language, stars and the README via the REST API.
import { config } from '../config.js';
import { safeFetch } from '../lib/safeFetch.js';
import { extractWeb } from './web.js';

export async function extractGithub(url) {
  const [owner, repo] = new URL(url).pathname.split('/').filter(Boolean);
  if (!owner || !repo) return extractWeb(url); // profile pages, gists, etc.

  const headers = { accept: 'application/vnd.github+json' };
  if (config.githubToken) headers.authorization = `Bearer ${config.githubToken}`;

  const res = await safeFetch(`https://api.github.com/repos/${owner}/${repo}`, { headers });
  if (!res.ok) return extractWeb(url);
  const data = res.json();

  let readme = '';
  try {
    const r = await safeFetch(`https://api.github.com/repos/${owner}/${repo}/readme`, {
      headers: { ...headers, accept: 'application/vnd.github.raw' },
    });
    if (r.ok) readme = r.text();
  } catch {
    /* no readme */
  }

  const text = [
    data.description,
    data.topics?.length ? `Topics: ${data.topics.join(', ')}` : '',
    data.language ? `Language: ${data.language}` : '',
    `Stars: ${data.stargazers_count}`,
    readme,
  ]
    .filter(Boolean)
    .join('\n');

  return {
    title: data.full_name,
    text,
    author: data.owner?.login || owner,
    thumbnailUrl: `https://opengraph.githubassets.com/1/${owner}/${repo}`,
    publishedAt: data.created_at,
    extra: { stars: data.stargazers_count, language: data.language },
  };
}
