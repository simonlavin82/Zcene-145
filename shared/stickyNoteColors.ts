/**
 * Pure leaf registry of matte archival Post-it paper tokens for Deep Cut notes.
 * Mapped from Zcene's Crate/Marker hue families into low-glare solid paper fills
 * with high-contrast dark ink (#18181b) for both dark web spreads and white PDF exports.
 */

export type StickyNoteColorKey =
  | 'yellow'
  | 'pink'
  | 'orange'
  | 'teal'
  | 'sky'
  | 'purple'
  | 'white';

export const DEFAULT_STICKY_NOTE_COLOR: StickyNoteColorKey = 'yellow';

export const STICKY_NOTE_COLOR_ORDER: readonly StickyNoteColorKey[] = [
  'yellow',
  'pink',
  'orange',
  'teal',
  'sky',
  'purple',
  'white',
] as const;

export interface StickyNoteColorToken {
  key: StickyNoteColorKey;
  label: string;
  paperHex: string;
  foldHex: string;
  printBorderHex: string;
  inkHex: string;
}

export const STICKY_NOTE_COLORS: Record<StickyNoteColorKey, StickyNoteColorToken> = {
  yellow: {
    key: 'yellow',
    label: 'Archival Yellow',
    paperHex: '#EFE3A1',
    foldHex: '#D4C36A',
    printBorderHex: '#C7B65E',
    inkHex: '#18181b',
  },
  pink: {
    key: 'pink',
    label: 'Dusty Rose',
    paperHex: '#F5C6D6',
    foldHex: '#DC9FB4',
    printBorderHex: '#CF8FA5',
    inkHex: '#18181b',
  },
  orange: {
    key: 'orange',
    label: 'Warm Apricot',
    paperHex: '#F6D0B1',
    foldHex: '#DDAB82',
    printBorderHex: '#CE9A70',
    inkHex: '#18181b',
  },
  teal: {
    key: 'teal',
    label: 'Matte Mint',
    paperHex: '#BCE8DF',
    foldHex: '#8ECEC1',
    printBorderHex: '#7DBFB1',
    inkHex: '#18181b',
  },
  sky: {
    key: 'sky',
    label: 'Powder Blue',
    paperHex: '#C3E2F7',
    foldHex: '#94C4E6',
    printBorderHex: '#82B5DA',
    inkHex: '#18181b',
  },
  purple: {
    key: 'purple',
    label: 'Soft Lilac',
    paperHex: '#DDD0F8',
    foldHex: '#BBA6EC',
    printBorderHex: '#AA94DF',
    inkHex: '#18181b',
  },
  white: {
    key: 'white',
    label: 'Archival Cream',
    paperHex: '#F4F1E8',
    foldHex: '#DAD3C1',
    printBorderHex: '#CCC4B0',
    inkHex: '#18181b',
  },
};

export const STICKY_NOTE_COLOR_LIST: readonly StickyNoteColorToken[] =
  STICKY_NOTE_COLOR_ORDER.map((key) => STICKY_NOTE_COLORS[key]);

export function normalizeStickyNoteColor(raw: unknown): StickyNoteColorKey {
  const normalized = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (normalized && normalized in STICKY_NOTE_COLORS) {
    return normalized as StickyNoteColorKey;
  }
  return DEFAULT_STICKY_NOTE_COLOR;
}

export function resolveStickyNoteColor(color?: unknown): StickyNoteColorToken {
  return STICKY_NOTE_COLORS[normalizeStickyNoteColor(color)];
}
