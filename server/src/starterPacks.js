// Starter categories for each pack (Section 3.3).
// Each entry: [area, name, one-line description]. The description helps the AI and the embedding.

export const PACKS = {
  common: {
    label: 'Common (everyone)',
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
      ['resources', 'Websites', 'useful websites and online utilities'],
      ['resources', 'Courses', 'online courses, playlists and certifications'],
      ['research', 'Research Gaps', 'open problems and research gap ideas'],
      ['research', 'Project Ideas', 'ideas for college and personal projects'],
      ['research', 'Papers', 'research papers and academic articles'],
      ['other', 'Other', 'anything not about study or career: food, travel, fun'],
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
    label: 'Exams',
    categories: [
      ['learning', 'GATE', 'GATE exam preparation and notes'],
      ['learning', 'CAT', 'CAT and MBA entrance preparation'],
      ['learning', 'GRE', 'GRE and study abroad preparation'],
      ['learning', 'Govt Exam Prep', 'SSC, UPSC, bank and state exam preparation'],
    ],
  },
};

export const BRANCH_DEFAULT_PACKS = {
  CSE: ['common', 'cse'],
  ECE: ['common', 'ece'],
  EEE: ['common', 'ece'],
  MECH: ['common', 'mech'],
  CIVIL: ['common', 'civil'],
  OTHER: ['common'],
};
