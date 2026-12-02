export const AREAS = [
  { id: 'career', label: 'Career' },
  { id: 'learning', label: 'Learning' },
  { id: 'resources', label: 'Resources' },
  { id: 'research', label: 'Research & Projects' },
  { id: 'other', label: 'Other' },
];
export const AREA_LABEL = Object.fromEntries(AREAS.map((a) => [a.id, a.label]));
export const areaShort = (id) => (id === 'research' ? 'Research' : AREA_LABEL[id] || id);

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
  other: 'Other',
};
export const JOB_TYPES = ['job_opening', 'internship', 'hackathon'];

export const STATUSES = {
  to_watch: 'To watch',
  done: 'Done',
  applied: 'Applied',
  archived: 'Archived',
};

export const BRANCHES = [
  { id: 'CSE', label: 'CSE / IT' },
  { id: 'ECE', label: 'ECE' },
  { id: 'EEE', label: 'EEE' },
  { id: 'MECH', label: 'Mechanical' },
  { id: 'CIVIL', label: 'Civil' },
  { id: 'OTHER', label: 'Other' },
];
export const BRANCH_PACKS = {
  CSE: ['common', 'cse'],
  ECE: ['common', 'ece'],
  EEE: ['common', 'ece'],
  MECH: ['common', 'mech'],
  CIVIL: ['common', 'civil'],
  OTHER: ['common'],
};
