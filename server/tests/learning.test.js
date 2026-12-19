// Similar items as a second opinion, cover text for thin captions, merge suggestions.
import { describe, expect, it } from 'vitest';
import { checkAgreement, neighbourVote } from '../src/ai/neighbours.js';
import { findMergePairs, namesOverlap, sameNameShortened } from '../src/services/mergeSuggestions.js';
import { cleanOcrText } from '../src/extractors/image.js';
import { captionIsThin } from '../src/extractors/instagram.js';
import { localEmbed } from '../src/ai/embed.js';

const n = (categoryId, score) => ({ categoryId, score });

describe('similar items as a second opinion', () => {
  it('votes for the category most similar items are in', () => {
    const vote = neighbourVote([n('dsa', 0.6), n('dsa', 0.5), n('web', 0.4)]);
    expect(vote).toMatchObject({ categoryId: 'dsa', count: 2 });
    expect(vote.share).toBeCloseTo(1.1 / 1.5);
  });

  it('counts closer items more', () => {
    expect(neighbourVote([n('a', 0.3), n('b', 0.7)]).categoryId).toBe('b');
  });

  it('flags a clear disagreement', () => {
    const r = checkAgreement('jobs', [n('dsa', 0.6), n('dsa', 0.55), n('dsa', 0.5)]);
    expect(r).toEqual({ agree: false, suggestedId: 'dsa' });
    expect(checkAgreement('new', [n('dsa', 0.6), n('dsa', 0.55), n('dsa', 0.5)]).agree).toBe(false);
  });

  it('trusts the AI when the evidence is weak or includes its pick', () => {
    expect(checkAgreement('jobs', [n('dsa', 0.6), n('dsa', 0.55)]).agree).toBe(true); // only 2
    expect(checkAgreement('jobs', [n('dsa', 0.6), n('dsa', 0.55), n('dsa', 0.5), n('jobs', 0.4)]).agree).toBe(true);
    expect(checkAgreement('jobs', [n('dsa', 0.5), n('dsa', 0.5), n('dsa', 0.5), n('web', 0.5), n('ai', 0.5), n('go', 0.5)]).agree).toBe(true); // only 50%
    expect(checkAgreement('jobs', []).agree).toBe(true);
  });
});

describe('Instagram cover text', () => {
  it('spots captions that say nothing about the topic', () => {
    expect(captionIsThin('Comment “PROMPT” and I’ll send you the full guide 🔥 #ai #prompts')).toBe(true);
    expect(captionIsThin('Just a two step process.')).toBe(true);
    const real = 'Binary search on answers explained: when the answer space is monotonic you can binary search over it. ' +
      'We solve koko eating bananas, aggressive cows, book allocation and painters partition step by step with the template, ' +
      'the edge cases and the complexity analysis for each problem so you can use it in interviews.';
    expect(captionIsThin(real)).toBe(false);
  });

  it('keeps real words from OCR and drops photo noise', () => {
    const text = cleanOcrText('el LAK\n: ye:\n5 UNDERRATED\nCOMPANIES\nFresher packages of 12+ LPA\nWis fr Ae BX L\\\n| ft | vl');
    expect(text).toBe('5 UNDERRATED\nCOMPANIES\nFresher packages of 12+ LPA');
  });
});

describe('merge suggestions', () => {
  it('matches shared words and abbreviations, not lookalikes', () => {
    expect(namesOverlap('Jobs', 'Job Portals')).toBe(true);
    expect(namesOverlap('Sys Design', 'System Design')).toBe(true);
    expect(namesOverlap('UI/UX', 'UIUX')).toBe(true);
    expect(namesOverlap('Hackathons', 'Ethical Hacking')).toBe(false);
    expect(namesOverlap('DSA', 'Databases')).toBe(false);
  });

  const cat = (id, name, itemCount, extra = {}) => ({ _id: id, name, itemCount, embedding: localEmbed(name), ...extra });

  it('suggests merging the smaller category into the bigger one', () => {
    const same = localEmbed('job openings hiring apply');
    const pairs = findMergePairs(
      [cat('a', 'Jobs', 3), cat('b', 'Job Portals', 7), cat('c', 'DSA', 9)],
      new Map([['a', same], ['b', same], ['c', localEmbed('arrays graphs dynamic programming')]]),
    );
    expect(pairs).toHaveLength(1);
    expect(pairs[0]).toMatchObject({ from: { name: 'Jobs' }, into: { name: 'Job Portals' }, reason: 'Similar names and similar items' });
  });

  it('suggests a pair the user keeps moving items between', () => {
    const pairs = findMergePairs([cat('a', 'Courses', 2), cat('b', 'Databases', 3)], new Map(), new Map([['a|b', 3]]));
    expect(pairs[0].reason).toBe('You moved 3 items between them');
  });

  it('leaves empty starter categories alone unless one name is short for the other', () => {
    const pairs = findMergePairs([cat('a', 'Jobs', 0), cat('b', 'Job Portals', 0), cat('c', 'Sys Design', 0), cat('d', 'System Design', 0)]);
    expect(pairs.map((p) => `${p.from.name} -> ${p.into.name}`)).toEqual(['Sys Design -> System Design']);
    expect(sameNameShortened('Sys Design', 'System Design')).toBe(true);
    expect(sameNameShortened('Jobs', 'Job Portals')).toBe(false);
    expect(sameNameShortened('Job', 'Jobs')).toBe(true);
  });

  it('never suggests a pair the user chose to keep apart', () => {
    const pairs = findMergePairs([cat('a', 'Jobs', 3, { keepApart: ['b'] }), cat('b', 'Job', 7)]);
    expect(pairs).toEqual([]);
  });
});

describe('Sortbox for everyone', async () => {
  const { PACKS, PROFILES, describeUser, expandPacks, profilePacks } = await import('../src/starterPacks.js');
  const { AREAS } = await import('../src/models/Category.js');

  it('every starter category uses a real area', () => {
    for (const pack of Object.values(PACKS)) for (const [area] of pack.categories) expect(AREAS).toContain(area);
    for (const p of Object.values(PROFILES)) for (const id of [...p.packs, ...Object.values(p.tracks || {}).flat()]) expect(PACKS[id]).toBeTruthy();
  });

  it('gives each profile its own starter packs', () => {
    expect(expandPacks(profilePacks('homemaker'))).toEqual(['common', 'homemaker']);
    expect(expandPacks(profilePacks('inter', 'BiPC'))).toEqual(['common', 'inter_bipc']);
    expect(expandPacks(profilePacks('engineering', 'CSE'))).toEqual(['common', 'student', 'exams', 'cse']);
    expect(expandPacks(['cse'])).toEqual(['common', 'student', 'cse']); // old accounts
    expect(expandPacks(['nope'])).toEqual(['common']);
  });

  it('tells the AI who the user is', () => {
    expect(describeUser({ profile: 'homemaker', packs: ['homemaker', 'movies', 'cooking'] })).toBe(
      'Homemaker. Interests: Movies & shows, Cooking',
    );
    expect(describeUser({ profile: 'inter', track: 'MPC', packs: [] })).toBe('Inter / +2 student (MPC)');
    expect(describeUser({ branch: 'CSE', packs: ['cse'] })).toBe('Engineering student (CSE)');
    expect(describeUser(null)).toBe('');
  });
});
