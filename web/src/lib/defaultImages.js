// Default pictures for items that have no picture of their own (notes, emails, PDFs, ...).
// The photos are openly licensed (see public/defaults/CREDITS.md) and stored in public/defaults.
// A category's name decides the picture, so new categories made by the AI get a fitting one too.
// Rules are checked in order: put more specific words first ("AI Tools" before "AI").

const RULES = [
  [/interview/i, 'interview'],
  [/intern/i, 'internship'],
  [/hackathon|contest|competition/i, 'hackathon'],
  [/govt|government|psu|public sector|upsc|ssc\b/i, 'government'],
  [/portal|job search|referral/i, 'jobsearch'],
  [/\bjobs?\b|career|hiring|placement|freelanc/i, 'jobs'],
  [/english|soft skill|spoken|language|vocab/i, 'language'],
  [/ai tools?|\btools?\b|\bapps?\b|productivity|extension/i, 'tools'],
  [/\bai\b|\bml\b|machine learning|deep learning|agents?|llm|data science|nlp|gen ?ai/i, 'ai'],
  [/hacking|security|cyber|ctf|pentest|bug bounty/i, 'security'],
  [/database|\bsql\b|mongo|data engineering/i, 'database'],
  [/system design|distributed|scalab|architecture|backend|\bapi\b/i, 'server'],
  [/devops|docker|kubernetes|cloud|aws|azure|ci\/?cd|linux/i, 'cloud'],
  [/autocad|revit|civil|structur|survey|construction/i, 'civil'],
  [/\bcad\b|solidworks|catia|mechanical|thermal|manufactur|robot/i, 'mechanical'],
  [/frontend|front-end|web dev|react|\bui\b|\bux\b|design/i, 'web'],
  [/dsa|algorithm|leetcode|competitive|coding|programming|java|python|c\+\+/i, 'code'],
  [/vlsi|embedded|electronic|iot|arduino|circuit|semiconductor/i, 'electronics'],
  [/signal|communication|telecom|network/i, 'signals'],
  [/power|electrical|energy/i, 'power'],
  [/automobile|vehicle|\bev\b|\bcars?\b/i, 'automobile'],
  [/gate|\bcat\b|gre|gmat|exam|prep/i, 'exam'],
  [/repo|github|open source/i, 'repo'],
  [/website|resources?/i, 'website'],
  [/course|tutorial|playlist|certific|bootcamp/i, 'course'],
  [/research|gap/i, 'research'],
  [/paper|journal|thesis/i, 'papers'],
  [/project|idea/i, 'idea'],
];

const AREA_FALLBACK = {
  career: 'career',
  learning: 'learning',
  resources: 'tools',
  research: 'research',
  other: 'other',
};

export function defaultImageKey(category) {
  if (!category) return null;
  const name = category.name || '';
  for (const [re, key] of RULES) if (re.test(name)) return key;
  return AREA_FALLBACK[category.area] || 'other';
}

/** URL of the default picture for an item's category, or null while it has no category. */
export function defaultImage(item) {
  const key = defaultImageKey(item?.category);
  return key ? `/defaults/${key}.webp` : null;
}
