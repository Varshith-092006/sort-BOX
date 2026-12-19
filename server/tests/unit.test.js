import { describe, expect, it } from 'vitest';
import { normalizeUrl, extractFirstUrl } from '../src/lib/normalizeUrl.js';
import { detectSource } from '../src/lib/detectSource.js';
import { isPrivateIp, assertPublicUrl } from '../src/lib/safeFetch.js';
import { resolveCategory } from '../src/ai/resolveCategory.js';
import { classificationSchema, parseModelJson } from '../src/ai/schema.js';
import { heuristicClassify, guessOrigin } from '../src/ai/heuristic.js';
import { findDeadline, parseDate } from '../src/lib/dates.js';
import { reciprocalRankFusion } from '../src/api/routes/search.js';
import { trimForAi } from '../src/lib/text.js';

describe('normalizeUrl', () => {
  it('removes tracking params and the www', () => {
    expect(normalizeUrl('https://www.example.com/post?utm_source=x&utm_medium=y&id=5#top')).toBe('https://example.com/post?id=5');
  });
  it('makes youtube links one standard form', () => {
    const want = 'https://youtube.com/watch?v=dQw4w9WgXcQ';
    expect(normalizeUrl('https://youtu.be/dQw4w9WgXcQ?si=abc')).toBe(want);
    expect(normalizeUrl('https://www.youtube.com/shorts/dQw4w9WgXcQ')).toBe(want);
    expect(normalizeUrl('https://m.youtube.com/watch?v=dQw4w9WgXcQ&feature=share')).toBe(want);
  });
  it('cleans instagram reels', () => {
    expect(normalizeUrl('https://www.instagram.com/reel/C9xAbC/?igsh=abc123')).toBe('https://instagram.com/reel/C9xAbC/');
    expect(normalizeUrl('https://instagram.com/reels/C9xAbC')).toBe('https://instagram.com/reel/C9xAbC/');
  });
  it('rejects non-http links', () => {
    expect(normalizeUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeUrl('not a url')).toBeNull();
  });
  it('finds a link inside text', () => {
    expect(extractFirstUrl('look at this https://x.com/a/status/1. so cool')).toBe('https://x.com/a/status/1');
  });
});

describe('detectSource', () => {
  it.each([
    ['https://instagram.com/reel/x/', 'instagram'],
    ['https://youtube.com/watch?v=1', 'youtube'],
    ['https://someone.substack.com/p/hi', 'substack'],
    ['https://github.com/a/b', 'github'],
    ['https://unstop.com/hackathons/x', 'unstop'],
    ['https://twitter.com/a', 'x'],
    ['https://chatgpt.com/share/abc', 'chatgpt'],
    ['https://claude.ai/share/abc', 'claude'],
    ['https://blog.example.com/a', 'web'],
    [null, 'note'],
  ])('%s -> %s', (url, source) => expect(detectSource(url)).toBe(source));
});

describe('SSRF guard', () => {
  it('blocks private, loopback and link-local addresses', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '0.0.0.0', '::1', 'fd00::1', '::ffff:127.0.0.1']) {
      expect(isPrivateIp(ip), ip).toBe(true);
    }
  });
  it('allows public addresses', () => {
    expect(isPrivateIp('8.8.8.8')).toBe(false);
    expect(isPrivateIp('2606:4700:4700::1111')).toBe(false);
  });
  it('rejects localhost and other protocols', async () => {
    await expect(assertPublicUrl('http://localhost:4000/x')).rejects.toThrow();
    await expect(assertPublicUrl('http://127.0.0.1/')).rejects.toThrow();
    await expect(assertPublicUrl('file:///etc/passwd')).rejects.toThrow();
  });
});

describe('resolveCategory (Section 3.6 rules)', () => {
  const cats = [
    { _id: 'a', name: 'DevOps', area: 'learning', embedding: [1, 0, 0] },
    { _id: 'b', name: 'Jobs', area: 'career', embedding: [0, 1, 0] },
  ];
  const t = { same: 0.85, maybe: 0.72 };

  it('uses an exact name match ignoring case and spaces', () => {
    const r = resolveCategory({ name: ' devops ' }, null, cats, t);
    expect(r.action).toBe('use');
    expect(r.category._id).toBe('a');
  });
  it('uses the closest category when similarity >= 0.85', () => {
    const r = resolveCategory({ name: 'Job Openings' }, [0.05, 0.99, 0], cats, t);
    expect(r).toMatchObject({ action: 'use', category: { _id: 'b' } });
  });
  it('gives a hint between 0.72 and 0.85', () => {
    const v = [0.8, 0, 0.6]; // cosine with DevOps = 0.8
    expect(resolveCategory({ name: 'Docker' }, v, cats, t)).toMatchObject({ action: 'hint', category: { _id: 'a' } });
  });
  it('creates a new category below 0.72', () => {
    expect(resolveCategory({ name: 'Cooking' }, [0, 0, 1], cats, t).action).toBe('create');
  });
});

describe('AI output schema', () => {
  const good = {
    area: 'learning',
    category: 'System Design',
    isNewCategory: false,
    newCategoryDescription: null,
    type: 'tutorial',
    summary: 'Explains Kafka partitions.',
    tags: ['kafka', 'Partitions'],
    job: null,
    confidence: 0.91,
  };
  it('accepts a valid reply and lowercases tags', () => {
    expect(classificationSchema.parse(good).tags).toEqual(['kafka', 'partitions']);
  });
  it('understands area labels and falls back for unknown areas and types', () => {
    const parse = (o) => classificationSchema.parse({ ...good, ...o });
    expect(parse({ area: 'fun' }).area).toBe('fun');
    expect(parse({ area: 'Home & Family' }).area).toBe('home');
    expect(parse({ area: 'Entertainment' }).area).toBe('fun');
    expect(parse({ area: 'work' }).area).toBe('career');
    expect(parse({ area: 'spaceships' }).area).toBe('other');
    expect(parse({ type: 'reel' }).type).toBe('other');
    expect(parse({ type: 'recipe' }).type).toBe('recipe');
  });
  it('rejects a guessed, non-ISO deadline', () => {
    expect(classificationSchema.safeParse({ ...good, job: { deadline: 'next friday' } }).success).toBe(false);
  });
  it('strips an "area / " prefix the model copied from the prompt', () => {
    expect(classificationSchema.parse({ ...good, category: 'learning / DevOps' }).category).toBe('DevOps');
    expect(classificationSchema.parse({ ...good, category: 'research / Papers - academic' }).category).toBe('Papers');
    expect(classificationSchema.parse({ ...good, category: 'CI/CD' }).category).toBe('CI/CD');
  });
  it('keeps a clean title and a known source app, and ignores unknown apps', () => {
    const r = classificationSchema.parse({ ...good, title: '  Acme internship shortlisted ', cameFrom: 'Email' });
    expect(r).toMatchObject({ title: 'Acme internship shortlisted', cameFrom: 'email' });
    expect(classificationSchema.parse({ ...good, cameFrom: 'myspace' }).cameFrom).toBeNull();
    expect(classificationSchema.parse(good).cameFrom).toBeUndefined();
  });
  it('reads JSON wrapped in code fences', () => {
    expect(parseModelJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
  });
});

describe('deadlines', () => {
  it('parses common date formats', () => {
    expect(parseDate('2026-12-20')).toBe('2026-12-20');
    expect(parseDate('20/12/2026')).toBe('2026-12-20');
    expect(parseDate('20th December 2026')).toBe('2026-12-20');
    expect(parseDate('Dec 20, 2026')).toBe('2026-12-20');
  });
  it('only finds dates next to deadline words', () => {
    expect(findDeadline('Posted on 01/12/2026. Apply by 15 Dec 2026.')).toBe('2026-12-15');
    expect(findDeadline('Posted on 01/12/2026.')).toBeNull();
  });
});

describe('offline sorter', () => {
  it('sorts an internship post into Internships with a deadline', () => {
    const r = heuristicClassify({
      categories: [{ name: 'Internships', area: 'career' }],
      source: 'web',
      title: 'SDE Intern at Acme',
      userNote: '',
      text: 'We are hiring interns. Stipend 30k. Last date: 2026-12-10',
    });
    expect(r).toMatchObject({ category: 'Internships', area: 'career', type: 'internship' });
    expect(r.job.deadline).toBe('2026-12-10');
  });
  it('guesses that a mail screenshot came from email', () => {
    expect(guessOrigin('Inbox - Gmail\nFrom: hr@acme.com\nSubject: Shortlisted')).toBe('email');
    expect(guessOrigin('Two pointers explained')).toBeNull();
  });
  it('is unsure about empty content', () => {
    expect(heuristicClassify({ categories: [], source: 'instagram', title: '', userNote: '', text: '' }).confidence).toBeLessThan(0.6);
  });
});

describe('search helpers', () => {
  it('reciprocal rank fusion ranks items found by both lists first', () => {
    expect(reciprocalRankFusion([['a', 'b', 'c'], ['c', 'a']])[0]).toBe('a');
    expect(reciprocalRankFusion([['a', 'b', 'c'], ['c', 'a']])).toEqual(['a', 'c', 'b']);
  });
  it('trims long text to head + tail', () => {
    const t = trimForAi('x'.repeat(10000));
    expect(t.length).toBeLessThan(5100);
  });
});
