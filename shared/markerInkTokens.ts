/**
 * Governed paired Marker ink token registry (Phase 1, Design-System-First).
 *
 * Pure and dependency-free so both browser components and tests share the exact
 * same dark-mode stroke, white-paper print ink, and deterministic FNV-1a seeding.
 * Keeps all 6 existing saved color keys backward-compatible with `users/{uid}.taste`.
 */

export type MarkerColorKey = 'purple' | 'teal' | 'sky' | 'indigo' | 'pink' | 'orange';

export interface MarkerInkToken {
  key: MarkerColorKey;
  label: string;
  swatchHex: string;
  darkInkHex: string;
  printInkHex: string;
}

export const MARKER_COLOR_KEYS: readonly MarkerColorKey[] = [
  'purple',
  'teal',
  'sky',
  'indigo',
  'pink',
  'orange',
] as const;

export const MARKER_INK_TOKENS: Record<MarkerColorKey, MarkerInkToken> = {
  purple: {
    key: 'purple',
    label: 'Purple',
    swatchHex: '#a855f7',
    darkInkHex: '#c084fc',
    printInkHex: '#6d28d9',
  },
  teal: {
    key: 'teal',
    label: 'Teal',
    swatchHex: '#2dd4bf',
    darkInkHex: '#2dd4bf',
    printInkHex: '#0f766e',
  },
  sky: {
    key: 'sky',
    label: 'Electric Sky',
    swatchHex: '#38bdf8',
    darkInkHex: '#38bdf8',
    printInkHex: '#0369a1',
  },
  indigo: {
    key: 'indigo',
    label: 'Vivid Indigo',
    swatchHex: '#6366f1',
    darkInkHex: '#818cf8',
    printInkHex: '#4338ca',
  },
  pink: {
    key: 'pink',
    label: 'Pink',
    swatchHex: '#ec4899',
    darkInkHex: '#f472b6',
    printInkHex: '#be185d',
  },
  orange: {
    key: 'orange',
    label: 'Electric Orange',
    swatchHex: '#f97316',
    darkInkHex: '#fb923c',
    printInkHex: '#c2410c',
  },
};

export const MARKER_INK_TOKEN_LIST: readonly MarkerInkToken[] = MARKER_COLOR_KEYS.map(
  (key) => MARKER_INK_TOKENS[key]
);

/**
 * Resolves a stored Marker color name to its governed paired ink token.
 * Falls back cleanly to Purple when unset or unrecognized.
 */
export function resolveMarkerInkToken(color?: string | null): MarkerInkToken {
  const normalized = typeof color === 'string' ? color.trim().toLowerCase() : '';
  if (normalized && normalized in MARKER_INK_TOKENS) {
    return MARKER_INK_TOKENS[normalized as MarkerColorKey];
  }
  return MARKER_INK_TOKENS.purple;
}

/**
 * Deterministic 32-bit FNV-1a hash used to seed hand-drawn SVG path variants
 * consistently across renders and PDF exports.
 */
export function hashMarkerSeed(input: string): number {
  const normalized = String(input ?? '').trim().toLowerCase();
  let hash = 0x811c9dc5;
  for (let i = 0; i < normalized.length; i += 1) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Selects a deterministic path variant index in `[0, variantCount - 1]`.
 */
export function selectMarkerPathVariant(
  text: string,
  variantCount = 3,
  offset = 0
): number {
  const safeCount = Math.max(1, Math.floor(variantCount));
  const safeOffset = Math.max(0, Math.floor(offset));
  return (hashMarkerSeed(text) + safeOffset) % safeCount;
}

function parseHexToRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, '');
  const expanded =
    clean.length === 3
      ? `${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`
      : clean;
  const value = parseInt(expanded, 16);
  if (!Number.isFinite(value) || expanded.length !== 6) {
    return [0, 0, 0];
  }
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const toLinear = (channel: number): number => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

/**
 * Computes WCAG 2.1 contrast ratio between two hex colors, rounded to 2 decimals.
 */
export function computeHexContrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(parseHexToRgb(hexA));
  const lumB = relativeLuminance(parseHexToRgb(hexB));
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100;
}
