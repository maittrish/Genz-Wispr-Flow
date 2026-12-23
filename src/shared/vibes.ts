import { VibeModeId } from './types';

export interface VibeModeMeta {
  id: VibeModeId;
  label: string;
  shortLabel: string;
  tagline: string;
  description: string;
  accentHex: string;
  glowRgba: string;
  softBgRgba: string;
  borderRgba: string;
  badgeClass: string;
  defaultTags: string[];
}

export const VIBE_MODES: VibeModeMeta[] = [
  {
    id: 'yapping',
    label: 'yapping',
    shortLabel: 'yap',
    tagline: 'casual lowercase flow',
    description:
      'Kills ums, uhs, and false starts while keeping your raw casual lowercase energy. Zero corporate stiffness.',
    accentHex: '#b4ff39',
    glowRgba: 'rgba(180, 255, 57, 0.28)',
    softBgRgba: 'rgba(180, 255, 57, 0.11)',
    borderRgba: 'rgba(180, 255, 57, 0.38)',
    badgeClass: 'text-lime-300 bg-lime-400/10 border-lime-400/30',
    defaultTags: ['clean yap', 'no filler', 'lowkey crisp'],
  },
  {
    id: 'lock_in',
    label: 'lock in',
    shortLabel: 'lock in',
    tagline: 'punchy bullets & clarity',
    description:
      'Turns messy rambling into crisp, punchy sentences or scannable bullet points ready to ship.',
    accentHex: '#22d3ee',
    glowRgba: 'rgba(34, 211, 238, 0.28)',
    softBgRgba: 'rgba(34, 211, 238, 0.11)',
    borderRgba: 'rgba(34, 211, 238, 0.38)',
    badgeClass: 'text-cyan-300 bg-cyan-400/10 border-cyan-400/30',
    defaultTags: ['locked in', 'sharp', 'ship it'],
  },
  {
    id: 'hinglish',
    label: 'hinglish',
    shortLabel: 'hinglish',
    tagline: 'natural code-switching',
    description:
      'Smooth English + Hindi/regional code-switching in clean Roman script without mangling spellings.',
    accentHex: '#c084fc',
    glowRgba: 'rgba(192, 132, 252, 0.30)',
    softBgRgba: 'rgba(192, 132, 252, 0.12)',
    borderRgba: 'rgba(192, 132, 252, 0.38)',
    badgeClass: 'text-purple-300 bg-purple-400/10 border-purple-400/30',
    defaultTags: ['ekdum clean', 'desi flow', 'proper scene'],
  },
  {
    id: 'prompt',
    label: 'prompt',
    shortLabel: 'prompt',
    tagline: 'structured llm & code specs',
    description:
      'Converts spoken brain-dumps into tight, high-signal prompts for coding agents and LLMs.',
    accentHex: '#fb7185',
    glowRgba: 'rgba(251, 113, 133, 0.30)',
    softBgRgba: 'rgba(251, 113, 133, 0.12)',
    borderRgba: 'rgba(251, 113, 133, 0.38)',
    badgeClass: 'text-rose-300 bg-rose-400/10 border-rose-400/30',
    defaultTags: ['prompt ready', 'high signal', 'spec locked'],
  },
  {
    id: 'roast_rewrite',
    label: 'roast/rewrite',
    shortLabel: 'rewrite',
    tagline: 'magic edit highlighted text',
    description:
      'Rewrites highlighted text based on your spoken command ("shorter", "less robotic", "add subtle rizz").',
    accentHex: '#fb923c',
    glowRgba: 'rgba(251, 146, 60, 0.30)',
    softBgRgba: 'rgba(251, 146, 60, 0.12)',
    borderRgba: 'rgba(251, 146, 60, 0.38)',
    badgeClass: 'text-orange-300 bg-orange-400/10 border-orange-400/30',
    defaultTags: ['glow up', 'de-roboted', 'cooked'],
  },
];

export const VIBE_MODE_MAP: Record<VibeModeId, VibeModeMeta> = VIBE_MODES.reduce(
  (acc, mode) => {
    acc[mode.id] = mode;
    return acc;
  },
  {} as Record<VibeModeId, VibeModeMeta>
);

export function getNextVibeMode(current: VibeModeId): VibeModeId {
  const idx = VIBE_MODES.findIndex((m) => m.id === current);
  return VIBE_MODES[(idx + 1) % VIBE_MODES.length].id;
}
