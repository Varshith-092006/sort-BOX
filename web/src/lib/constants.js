export const AREAS = [
  { id: 'career', label: 'Work & Career' },
  { id: 'learning', label: 'Learning' },
  { id: 'home', label: 'Home & Family' },
  { id: 'health', label: 'Health & Fitness' },
  { id: 'money', label: 'Money' },
  { id: 'fun', label: 'Fun & Entertainment' },
  { id: 'resources', label: 'Resources' },
  { id: 'research', label: 'Research & Projects' },
  { id: 'other', label: 'Other' },
];
export const AREA_LABEL = Object.fromEntries(AREAS.map((a) => [a.id, a.label]));
const SHORT = { career: 'Work', research: 'Research', home: 'Home', health: 'Health', fun: 'Fun' };
export const areaShort = (id) => SHORT[id] || AREA_LABEL[id] || id;

export const SOURCES = {
  instagram: 'Instagram',
  youtube: 'YouTube',
  substack: 'Substack',
  linkedin: 'LinkedIn',
  github: 'GitHub',
  unstop: 'Unstop',
  x: 'X',
  chatgpt: 'ChatGPT',
  claude: 'Claude',
  email: 'Email',
  telegram: 'Telegram',
  whatsapp: 'WhatsApp',
  web: 'Web',
  note: 'Note',
};
// The filter chips shown on lists (most common sources).
export const SOURCE_FILTERS = ['instagram', 'youtube', 'substack', 'github', 'linkedin', 'web', 'email', 'note'];

export const TYPES = {
  tutorial: 'Tutorial',
  article: 'Article',
  job_opening: 'Job opening',
  internship: 'Internship',
  hackathon: 'Hackathon',
  tool: 'Tool',
  repo: 'Repo',
  course: 'Course',
  news: 'News',
  idea: 'Idea',
  paper: 'Paper',
  recipe: 'Recipe',
  entertainment: 'Movie / show',
  product: 'Product',
  tip: 'Tip',
  other: 'Other',
};
export const JOB_TYPES = ['job_opening', 'internship', 'hackathon'];

export const STATUSES = {
  to_watch: 'To watch',
  done: 'Done',
  applied: 'Applied',
  archived: 'Archived',
};

