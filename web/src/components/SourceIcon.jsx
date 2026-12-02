// One icon set (Lucide), one stroke width. No emoji, no brand logos.
import { Briefcase, Camera, FileText, GitBranch, Globe, Image, Mail, MessageSquare, Newspaper, Play, StickyNote, Trophy } from 'lucide-react';

const ICONS = {
  instagram: Camera,
  youtube: Play,
  substack: Newspaper,
  linkedin: Briefcase,
  github: GitBranch,
  unstop: Trophy,
  x: MessageSquare,
  chatgpt: MessageSquare,
  claude: MessageSquare,
  email: Mail,
  telegram: MessageSquare,
  whatsapp: MessageSquare,
  web: Globe,
  note: StickyNote,
};

export function SourceIcon({ item, size = 18 }) {
  let Icon = ICONS[item.source] || Globe;
  if (item.input?.kind === 'pdf') Icon = FileText;
  if (item.input?.kind === 'image') Icon = Image;
  return <Icon size={size} strokeWidth={1.75} aria-hidden="true" />;
}
