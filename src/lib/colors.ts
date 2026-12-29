import type { PlaceholderSlotId, Region } from '../../shared/types';

export interface RegionPalette {
  /** Primary vibrant pigment (borders, bars, washes, stripes) */
  tint: string;
  /** Deeper saturated ink for readable text on cream/white */
  accent: string;
  /** Soft bright background tint for pills & headers */
  soft: string;
}

const CORE_PALETTES: Record<string, RegionPalette> = {
  hearth: { tint: '#f97316', accent: '#c2410c', soft: '#fff3e8' },
  haven: { tint: '#e11d48', accent: '#be123c', soft: '#fff0f4' },
  woods: { tint: '#16a34a', accent: '#15803d', soft: '#ecfdf3' },
  frontier: { tint: '#2563eb', accent: '#1d4ed8', soft: '#eff6ff' },
  keep: { tint: '#7c3aed', accent: '#6d28d9', soft: '#f5f3ff' },
};

const SLOT_PALETTES: Record<PlaceholderSlotId, RegionPalette> = {
  'slot-1': { tint: '#0d9488', accent: '#0f766e', soft: '#f0fdfa' },
  'slot-2': { tint: '#d97706', accent: '#b45309', soft: '#fffbeb' },
  'slot-3': { tint: '#db2777', accent: '#be185d', soft: '#fdf2f8' },
  'slot-4': { tint: '#0284c7', accent: '#0369a1', soft: '#f0f9ff' },
  'slot-5': { tint: '#65a30d', accent: '#4d7c0f', soft: '#f7fee7' },
};

/** Legacy muted colors from earlier builds, automatically upgraded in UI */
const LEGACY_MUTED_TINTS = new Set([
  '#d99b52',
  '#c97b84',
  '#6e9a67',
  '#6c8ea8',
  '#9c78a8',
  '#b5925b',
  '#759c96',
  '#a87d6c',
  '#8d926c',
  '#9e8470',
]);

/**
 * Returns the vibrant Illuminated Atlas pigment palette for any Region.
 * Automatically upgrades legacy muted hexes from older saved files or OmniFocus sidecars.
 */
export function getRegionPalette(region: Pick<Region, 'theme' | 'slotId' | 'tint' | 'accent'>): RegionPalette {
  const core = CORE_PALETTES[region.theme];
  if (core && (!region.tint || LEGACY_MUTED_TINTS.has(region.tint.toLowerCase()))) {
    return core;
  }
  if (region.slotId && SLOT_PALETTES[region.slotId]) {
    if (!region.tint || LEGACY_MUTED_TINTS.has(region.tint.toLowerCase())) {
      return SLOT_PALETTES[region.slotId];
    }
  }
  if (core) return core;
  const tint = region.tint && !LEGACY_MUTED_TINTS.has(region.tint.toLowerCase()) ? region.tint : '#0d9488';
  const accent = region.accent && !LEGACY_MUTED_TINTS.has(region.tint?.toLowerCase() ?? '') ? region.accent : '#0f766e';
  return { tint, accent, soft: `${tint}16` };
}

/** Semantic tag tinting for GTD tags so lists scan effortlessly */
export function getTagColorClass(tag: string): string {
  const lower = tag.toLowerCase();
  if (lower.includes('waiting')) return 'waiting';
  if (lower.includes('quick')) return 'quick-win';
  if (lower.includes('deep') || lower.includes('high')) return 'deep-focus';
  if (lower.includes('low energy')) return 'low-energy';
  if (lower.includes('agenda')) return 'agenda';
  if (lower.startsWith('@')) return 'context';
  return '';
}
