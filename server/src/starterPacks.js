// Starter categories, chosen at sign-up from "Who are you?" and "What else do you like?".
// Sortbox is for everyone: students, workers, homemakers, shop owners, farmers...
// These are only a start. When nothing fits, the AI creates a new category itself.
//
// Each entry: [area, name, one-line description]. The description helps the AI and the embedding.
// Areas: career, learning, home, health, money, fun, resources, research, other.

const school = (subjects) => subjects.map(([name, d]) => ['learning', name, d]);

export const PACKS = {
  // Added for everyone.
  common: {
    label: 'Everyone',
    categories: [
      ['resources', 'Websites & Apps', 'useful websites, apps and online tools'],
      ['other', 'Other', 'anything that does not fit another category'],
    ],
  },

  // ---- Students ----
  student: {
    label: 'College & career',
    categories: [
      ['career', 'Jobs', 'full-time job openings, hiring posts, referrals'],
      ['career', 'Internships', 'internship openings and stipends for students'],
      ['career', 'Govt Jobs', 'government and PSU job notifications and forms'],
      ['career', 'Job Portals', 'websites and apps for finding jobs'],
      ['career', 'Hackathons', 'hackathons, coding contests and competitions'],
      ['career', 'Interview Prep', 'interview questions, resume tips, HR rounds'],
      ['learning', 'English & Communication', 'spoken English, vocabulary, soft skills'],
      ['resources', 'AI Tools', 'AI apps, chatbots and productivity tools'],
      ['resources', 'Repos', 'GitHub repositories and open source projects'],
      ['resources', 'Courses', 'online courses, playlists and certifications'],
      ['research', 'Project Ideas', 'ideas for college and personal projects'],
      ['research', 'Papers', 'research papers and academic articles'],
    ],
  },
  cse: {
    label: 'CSE / IT',
    categories: [
      ['learning', 'DSA', 'data structures, algorithms, leetcode problems'],
      ['learning', 'System Design', 'scaling, distributed systems, design interviews'],
      ['learning', 'Backend', 'APIs, servers, Node, Java, Python backend development'],
      ['learning', 'Frontend', 'HTML, CSS, JavaScript, React and UI development'],
      ['learning', 'DevOps', 'Docker, Kubernetes, CI/CD, cloud and Linux'],
      ['learning', 'AI & Agents', 'machine learning, LLMs, AI agents, RAG'],
      ['learning', 'Ethical Hacking', 'cybersecurity, pentesting, CTFs'],
      ['learning', 'Databases', 'SQL, NoSQL, MongoDB, indexing, queries'],
    ],
  },
  ece: {
    label: 'ECE / EEE',
    categories: [
      ['learning', 'VLSI', 'chip design, Verilog, digital circuits'],
      ['learning', 'Embedded Systems', 'microcontrollers, Arduino, IoT, firmware'],
      ['learning', 'Signals & Systems', 'signal processing, DSP, transforms'],
      ['learning', 'Communication', 'analog and digital communication, networks'],
      ['learning', 'Power Systems', 'power electronics, machines, grids'],
    ],
  },
  mech: {
    label: 'Mech',
    categories: [
      ['learning', 'CAD & Design', 'SolidWorks, CATIA, machine design'],
      ['learning', 'Thermal', 'thermodynamics, heat transfer, IC engines'],
      ['learning', 'Manufacturing', 'production, CNC, materials, processes'],
      ['learning', 'Automobile', 'vehicles, EVs, automotive engineering'],
    ],
  },
  civil: {
    label: 'Civil',
    categories: [
      ['learning', 'Structural', 'structural analysis and design, concrete, steel'],
      ['learning', 'Surveying', 'surveying, levelling, GIS'],
      ['learning', 'AutoCAD & Revit', 'drafting and BIM software'],
      ['learning', 'Construction Management', 'project planning, estimation, site work'],
    ],
  },
  exams: {
    label: 'Exams after college',
    categories: [
      ['learning', 'GATE', 'GATE exam preparation and notes'],
      ['learning', 'CAT', 'CAT and MBA entrance preparation'],
      ['learning', 'GRE', 'GRE and study abroad preparation'],
      ['learning', 'Govt Exam Prep', 'SSC, UPSC, bank and state exam preparation'],
    ],
  },
  school: {
    label: 'School (class 6-10)',
    categories: [
      ...school([
        ['Maths', 'school maths: algebra, geometry, arithmetic, practice problems'],
        ['Science', 'physics, chemistry and biology for school'],
        ['Social Studies', 'history, geography, civics and economics'],
        ['English', 'English grammar, essays, letters and reading'],
        ['Languages', 'Telugu, Hindi and other language lessons'],
        ['Exam Tips', 'study tips, board exam preparation, time tables'],
      ]),
      ['research', 'Science Projects', 'school projects, models and experiments'],
      ['fun', 'Drawing & Crafts', 'drawing, painting, craft ideas'],
    ],
  },
  inter_mpc: {
    label: 'MPC',
    categories: school([
      ['Maths', 'intermediate maths: calculus, algebra, vectors, trigonometry'],
      ['Physics', 'intermediate physics concepts and problems'],
      ['Chemistry', 'physical, organic and inorganic chemistry'],
      ['JEE & EAMCET', 'JEE, EAMCET and engineering entrance preparation'],
    ]),
  },
  inter_bipc: {
    label: 'BiPC',
    categories: school([
      ['Biology', 'botany and zoology for intermediate'],
      ['Physics', 'intermediate physics concepts and problems'],
      ['Chemistry', 'physical, organic and inorganic chemistry'],
      ['NEET', 'NEET and medical entrance preparation'],
    ]),
  },
  inter_commerce: {
    label: 'CEC / MEC',
    categories: school([
      ['Accounts', 'accountancy, journal entries, balance sheets'],
      ['Economics', 'micro and macro economics'],
      ['Commerce', 'business studies and commerce'],
      ['CA Foundation', 'CA foundation and CMA preparation'],
    ]),
  },
  inter_arts: {
    label: 'HEC / Arts',
    categories: school([
      ['History', 'Indian and world history'],
      ['Economics', 'micro and macro economics'],
      ['Civics', 'political science and the constitution'],
      ['Govt Exam Prep', 'SSC, UPSC, group exams and state exam preparation'],
    ]),
  },
  degree_commerce: {
    label: 'BCom',
    categories: school([
      ['Accounts', 'financial accounting, tally, GST'],
      ['Business Studies', 'management, marketing and business law'],
      ['Finance', 'banking, investments and financial markets'],
    ]),
  },
  degree_science: {
    label: 'BSc',
    categories: school([
      ['Science Notes', 'physics, chemistry, biology or maths notes'],
      ['Lab Work', 'practicals, lab records and experiments'],
      ['Higher Studies', 'MSc, entrance exams and study abroad'],
    ]),
  },
  degree_arts: {
    label: 'BA',
    categories: school([
      ['Subject Notes', 'history, political science, literature and economics notes'],
      ['Govt Exam Prep', 'SSC, UPSC, group exams and state exam preparation'],
      ['Higher Studies', 'MA, entrance exams and study abroad'],
    ]),
  },

  // ---- Work and life ----
  work: {
    label: 'Working professional',
    categories: [
      ['career', 'Jobs', 'job openings, hiring posts and referrals'],
      ['career', 'Career Growth', 'promotions, salary, switching jobs, workplace tips'],
      ['career', 'Interview Prep', 'interview questions, resume tips, HR rounds'],
      ['learning', 'Skills', 'new skills and certifications for work'],
      ['resources', 'AI Tools', 'AI apps, chatbots and productivity tools'],
    ],
  },
  trades: {
    label: 'Construction & skilled trades',
    categories: [
      ['career', 'Site Work', 'construction site work, masonry, plumbing, electrical and carpentry tips'],
      ['career', 'Jobs & Contracts', 'construction jobs, daily wage work and contracts'],
      ['career', 'Safety', 'safety at work sites, helmets, first aid'],
      ['learning', 'Building Tips', 'house construction, materials, cement, steel and costs'],
      ['resources', 'Tools & Machines', 'tools, machines and where to buy them'],
      ['money', 'Labour Schemes', 'labour cards, insurance and government schemes for workers'],
    ],
  },
  homemaker: {
    label: 'Homemaker',
    categories: [
      ['home', 'Recipes', 'cooking recipes, snacks, meals and sweets'],
      ['home', 'Home Tips', 'cleaning, organising, kitchen and household hacks'],
      ['home', 'Kids', 'children, school, homework help and parenting'],
      ['health', 'Health & Remedies', 'home remedies, family health and diet'],
      ['money', 'Savings', 'saving money, budgets, offers and discounts'],
      ['home', 'Shopping', 'things to buy, deals and product reviews'],
    ],
  },
  business: {
    label: 'Business / shop owner',
    categories: [
      ['career', 'Business Ideas', 'small business ideas and side income'],
      ['career', 'Marketing', 'selling, customers, social media and ads'],
      ['money', 'Accounts & GST', 'billing, GST, taxes and bookkeeping'],
      ['money', 'Loans & Schemes', 'business loans, Mudra and government schemes'],
      ['resources', 'Suppliers', 'wholesale suppliers, stock and products'],
    ],
  },
  farmer: {
    label: 'Farmer',
    categories: [
      ['career', 'Farming Tips', 'crops, seeds, fertilisers and pest control'],
      ['career', 'Market Prices', 'mandi rates and crop prices'],
      ['career', 'Weather', 'weather, rain and season updates'],
      ['money', 'Farmer Schemes', 'PM-Kisan, crop insurance, subsidies and loans'],
      ['resources', 'Equipment', 'tractors, tools and farm machines'],
    ],
  },

  // ---- Interests (anyone can add) ----
  movies: {
    label: 'Movies & shows',
    interest: true,
    categories: [
      ['fun', 'Movies', 'films and movie trailers, scenes and reviews (not other videos)'],
      ['fun', 'Web Series', 'web series and TV shows, episodes and reviews (not other videos)'],
    ],
  },
  cooking: {
    label: 'Cooking',
    interest: true,
    categories: [['home', 'Recipes', 'cooking recipes, snacks, meals and sweets']],
  },
  fitness: {
    label: 'Health & fitness',
    interest: true,
    categories: [
      ['health', 'Workouts', 'exercise, gym, yoga and home workouts'],
      ['health', 'Diet', 'healthy food, diet plans and nutrition'],
    ],
  },
  travel: {
    label: 'Travel',
    interest: true,
    categories: [['fun', 'Travel', 'places to visit, trips and travel tips']],
  },
  music: {
    label: 'Music',
    interest: true,
    categories: [['fun', 'Music', 'songs, playlists and music videos']],
  },
  sports: {
    label: 'Sports',
    interest: true,
    categories: [['fun', 'Sports', 'cricket, football and other sports news and highlights']],
  },
  fashion: {
    label: 'Fashion & beauty',
    interest: true,
    categories: [['home', 'Fashion & Beauty', 'clothes, styling, skincare and makeup']],
  },
  parenting: {
    label: 'Parenting',
    interest: true,
    categories: [['home', 'Kids', 'children, school, homework help and parenting']],
  },
  money: {
    label: 'Money & savings',
    interest: true,
    categories: [
      ['money', 'Savings', 'saving money, budgets, offers and discounts'],
      ['money', 'Investing', 'mutual funds, stocks, gold and fixed deposits'],
    ],
  },
  schemes: {
    label: 'Govt schemes',
    interest: true,
    categories: [['money', 'Govt Schemes', 'government schemes, pensions, subsidies and how to apply']],
  },
  tech: {
    label: 'Tech & AI',
    interest: true,
    categories: [['resources', 'AI Tools', 'AI apps, chatbots and productivity tools']],
  },
};

// "Who are you?" Each profile gives its packs; some ask one more question (track).
export const PROFILES = {
  school: { label: 'School student', hint: 'Class 6-10', packs: ['school'] },
  inter: {
    label: 'Inter / +2 student',
    hint: 'MPC, BiPC, CEC...',
    trackLabel: 'Your group',
    tracks: { MPC: ['inter_mpc'], BiPC: ['inter_bipc'], CEC: ['inter_commerce'], MEC: ['inter_commerce'], HEC: ['inter_arts'] },
    packs: [],
  },
  degree: {
    label: 'Degree student',
    hint: 'BCom, BSc, BA',
    trackLabel: 'Your course',
    tracks: { BCom: ['degree_commerce'], BSc: ['degree_science'], BA: ['degree_arts'] },
    packs: ['student'],
  },
  engineering: {
    label: 'Engineering student',
    hint: 'BTech / BE',
    trackLabel: 'Your branch',
    tracks: { CSE: ['cse'], ECE: ['ece'], EEE: ['ece'], MECH: ['mech'], CIVIL: ['civil'], OTHER: [] },
    packs: ['student', 'exams'],
  },
  professional: { label: 'Working professional', hint: 'Office or IT job', packs: ['work'] },
  trades: { label: 'Construction & trades', hint: 'Mason, electrician, plumber...', packs: ['trades'] },
  homemaker: { label: 'Homemaker', hint: 'Home, kids, cooking', packs: ['homemaker'] },
  business: { label: 'Business / shop owner', hint: 'Shop, small business', packs: ['business'] },
  farmer: { label: 'Farmer', hint: 'Crops, schemes, prices', packs: ['farmer'] },
  other: { label: 'Something else', hint: 'Pick your interests next', packs: [] },
};

// The packs a profile (and its track) starts with.
export function profilePacks(profile, track) {
  const p = PROFILES[profile];
  if (!p) return [];
  return [...p.packs, ...(p.tracks?.[track] || [])];
}

// Branch packs only make sense with the college & career basics.
const REQUIRES = { cse: ['student'], ece: ['student'], mech: ['student'], civil: ['student'] };

export function expandPacks(packs) {
  const out = new Set(['common']);
  for (const id of packs) {
    if (!PACKS[id]) continue;
    for (const r of REQUIRES[id] || []) out.add(r);
    out.add(id);
  }
  return [...out];
}

// A short line about the user for the AI, e.g. "Homemaker. Interests: Cooking, Movies & shows."
export function describeUser(user) {
  if (!user) return '';
  const p = PROFILES[user.profile];
  let who = p ? p.label : '';
  if (p && user.track) who += ` (${user.track})`;
  if (!p && user.branch && user.branch !== 'OTHER') who = `Engineering student (${user.branch})`;
  const interests = (user.packs || []).filter((id) => PACKS[id]?.interest).map((id) => PACKS[id].label);
  return [who, interests.length ? `Interests: ${interests.join(', ')}` : ''].filter(Boolean).join('. ');
}
