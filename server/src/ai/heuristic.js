// Offline sorter used when there is no OPENROUTER_API_KEY.
// It uses keyword rules, so it is much less smart than the AI, but it lets you
// run and try the whole app for free. Low-confidence results go to Needs review.
import { tokenize } from './embed.js';
import { nameKey } from '../lib/text.js';
import { findDeadline } from '../lib/dates.js';

// [regex, category name, area]
const RULES = [
  [/\b(internship|intern|stipend)\b/i, 'Internships', 'career'],
  [/\b(hackathon|hack fest|devfolio|unstop|coding contest|codeathon)\b/i, 'Hackathons', 'career'],
  [/\b(govt|government|psu|ssc|upsc|rrb|tspsc|appsc|notification for recruitment)\b/i, 'Govt Jobs', 'career'],
  [/\b(hiring|job opening|we are hiring|apply now|vacancy|full[- ]time|fresher|sde ?[12i]?|walk-?in)\b/i, 'Jobs', 'career'],
  [/\b(interview (questions|tips|prep)|resume|hr round|mock interview)\b/i, 'Interview Prep', 'career'],
  [/\b(leetcode|dsa|data structures?|algorithms?|two pointers?|binary search|dynamic programming|graph|linked list|recursion)\b/i, 'DSA', 'learning'],
  [/\b(system design|scalab|load balanc|sharding|kafka|microservices?|distributed|cap theorem|caching)\b/i, 'System Design', 'learning'],
  [/\b(docker|kubernetes|k8s|devops|ci\/cd|github actions|terraform|jenkins|aws|azure|gcp|linux)\b/i, 'DevOps', 'learning'],
  [/\b(llm|ai agents?|agentic|rag|langchain|machine learning|deep learning|neural|gpt|prompt engineering|transformer)\b/i, 'AI & Agents', 'learning'],
  [/\b(react|frontend|css|html|tailwind|next\.?js|javascript|vue|angular)\b/i, 'Frontend', 'learning'],
  [/\b(backend|node\.?js|express|spring boot|django|fastapi|rest api|graphql)\b/i, 'Backend', 'learning'],
  [/\b(sql|mongodb|postgres|mysql|database|indexing|nosql|redis)\b/i, 'Databases', 'learning'],
  [/\b(ethical hacking|pentest|cyber ?security|ctf|bug bounty|owasp|xss)\b/i, 'Ethical Hacking', 'learning'],
  [/\b(vlsi|verilog|vhdl|fpga|asic)\b/i, 'VLSI', 'learning'],
  [/\b(embedded|arduino|raspberry pi|microcontroller|esp32|iot|stm32)\b/i, 'Embedded Systems', 'learning'],
  [/\b(gate exam|gate 20\d\d|gate preparation)\b/i, 'GATE', 'learning'],
  [/\b(solidworks|catia|autocad|cad)\b/i, 'CAD & Design', 'learning'],
  [/\b(english|vocabulary|communication skills|spoken)\b/i, 'English & Communication', 'learning'],
  [/\b(ai tool|chatbot|productivity tool|chrome extension)\b/i, 'AI Tools', 'resources'],
  [/\b(course|playlist|certification|bootcamp|nptel|coursera|udemy)\b/i, 'Courses', 'resources'],
  [/\b(research gap|open problem)\b/i, 'Research Gaps', 'research'],
  [/\b(project ideas?|final year project|mini project)\b/i, 'Project Ideas', 'research'],
  [/\b(arxiv|paper|journal|ieee|springer)\b/i, 'Papers', 'research'],
  [/\b(recipes?|cook(ing)?|biryani|curry|masala|dal|snacks?|bake|ingredients?)\b/i, 'Recipes', 'home'],
  [/\b(cleaning|kitchen hacks?|home hacks?|household|organi[sz]ing)\b/i, 'Home Tips', 'home'],
  [/\b(parenting|toddler|kids|children|baby)\b/i, 'Kids', 'home'],
  [/\b(workout|gym|yoga|exercise|fitness|weight loss)\b/i, 'Workouts', 'health'],
  [/\b(home remed(y|ies)|diet|nutrition|doctor|health tips?)\b/i, 'Health & Remedies', 'health'],
  [/\b(mutual funds?|sip|stocks?|investing|fixed deposit|gold rate)\b/i, 'Investing', 'money'],
  [/\b(scheme|subsid(y|ies)|pension|pm[- ]kisan|ration card|aadhaar)\b/i, 'Govt Schemes', 'money'],
  [/\b(savings?|budget|discount|offers?|cashback)\b/i, 'Savings', 'money'],
  [/\b(movies?|film|trailer|box office|ott|netflix|prime video)\b/i, 'Movies', 'fun'],
  [/\b(web series|tv show|season \d|episode)\b/i, 'Web Series', 'fun'],
  [/\b(songs?|music|playlist|album|lyrics)\b/i, 'Music', 'fun'],
  [/\b(cricket|football|ipl|match highlights|kabaddi)\b/i, 'Sports', 'fun'],
  [/\b(travel|trip|tour|places to visit|itinerary)\b/i, 'Travel', 'fun'],
  [/\b(masonry|plaster|cement|bricks?|plumbing|wiring|carpentry|construction site|shuttering)\b/i, 'Site Work', 'career'],
  [/\b(crops?|farming|fertili[sz]er|pesticide|harvest|mandi)\b/i, 'Farming Tips', 'career'],
  [/\b(meme|funny)\b/i, 'Other', 'other'],
];

function detectType(text, source, categoryName) {
  if (categoryName === 'Internships') return 'internship';
  if (categoryName === 'Hackathons') return 'hackathon';
  if (categoryName === 'Jobs' || categoryName === 'Govt Jobs') return 'job_opening';
  if (source === 'github') return 'repo';
  if (/\b(paper|arxiv)\b/i.test(text)) return 'paper';
  if (/\b(course|playlist)\b/i.test(text)) return 'course';
  if (/\b(tool|app|extension)\b/i.test(text)) return 'tool';
  if (/\b(news|launch|announced|released)\b/i.test(text)) return 'news';
  if (/\b(idea)\b/i.test(text)) return 'idea';
  if (source === 'youtube' || source === 'instagram' || /\b(how to|tutorial|explained|guide|learn)\b/i.test(text)) return 'tutorial';
  return 'article';
}

function topTags(text, max = 5) {
  const counts = new Map();
  for (const w of tokenize(text, { stem: false })) {
    if (w.length < 3 || /^\d+$/.test(w)) continue;
    counts.set(w, (counts.get(w) || 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, max)
    .map(([w]) => w);
}

function oneLine(title, text) {
  const base = (text || title || '').replace(/\s+/g, ' ').trim();
  const sentence = base.split(/(?<=[.!?])\s/)[0] || base;
  const words = sentence.split(' ').slice(0, 20).join(' ');
  return words || 'Saved item';
}

export function heuristicClassify({ categories, source, title, userNote, text }) {
  const haystack = `${title || ''}\n${userNote || ''}\n${text || ''}`;
  let match = null;
  let hits = 0;
  for (const [re, name, area] of RULES) {
    const found = haystack.match(new RegExp(re.source, 'gi'));
    if (found && found.length > hits) {
      hits = found.length;
      match = { name, area };
    }
  }

  let confidence = 0.3;
  let category = 'Other';
  let area = 'other';
  if (match) {
    const existing = categories.find((c) => nameKey(c.name) === nameKey(match.name));
    category = existing ? existing.name : match.name;
    area = existing ? existing.area : match.area;
    confidence = Math.min(0.9, 0.6 + hits * 0.08);
  }
  if (haystack.trim().length < 20) confidence = Math.min(confidence, 0.3);

  const type = detectType(haystack, source, category);
  const isJobLike = ['job_opening', 'internship', 'hackathon'].includes(type);
  const deadline = isJobLike ? findDeadline(haystack) : null;

  return {
    area,
    category,
    isNewCategory: false,
    newCategoryDescription: null,
    type,
    summary: oneLine(title, text || userNote),
    tags: topTags(haystack),
    job: isJobLike ? { company: null, role: null, location: null, deadline } : null,
    confidence,
    reason: match ? `Matched keywords for ${category} (offline sorter)` : 'No strong keywords found (offline sorter)',
    title: null,
    cameFrom: guessOrigin(haystack),
  };
}

// Rough guess of which app a screenshot or pasted text came from.
export function guessOrigin(text) {
  const t = String(text || '');
  if (/\b(gmail|outlook|inbox|compose|unsubscribe)\b/i.test(t) || /^\s*(from|to|subject)\s*:/im.test(t)) return 'email';
  if (/\b(linkedin|connections?|endorse)\b/i.test(t)) return 'linkedin';
  if (/\binstagram\b|\breels?\b/i.test(t)) return 'instagram';
  if (/\bwhatsapp\b/i.test(t)) return 'whatsapp';
  if (/\btelegram\b/i.test(t)) return 'telegram';
  if (/\bchatgpt\b/i.test(t)) return 'chatgpt';
  return null;
}
