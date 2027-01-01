/**
 * Single-source-of-truth Tailwind surface and border contract (3-tier opaque hierarchy).
 * Stored in a zero-dependency leaf module and re-exported by Primitives.tsx and DesignSystem.tsx
 * so leaf primitives (ToolbarSearch, HairlineRow, Icons) stay cycle-free.
 */
export const SurfaceBorderTokens = {
  /** Tier 1: Opaque interactive control chrome (header buttons, Button secondary, mobile triggers, avatar). */
  interactiveChrome:
    'bg-zinc-900 border border-zinc-700 hover:bg-zinc-800 hover:border-zinc-600 active:bg-zinc-800',
  interactiveChromeOpen:
    'bg-zinc-800 border border-zinc-600',
  /** Tier 2: Recessed inputs, selects, and segmented toggle wells ("The Void"). */
  recessedInput:
    'bg-zinc-950 border border-zinc-700 focus:ring-1 focus:ring-primary focus:outline-none',
  recessedWell:
    'bg-zinc-950 border border-zinc-700',
  /** Tier 3: Structural opaque dividers & print-safe inline metadata hairlines. */
  structuralDivider: 'border-zinc-800',
  menuDivider: 'border-t border-zinc-800',
  inlineHairline: 'border-zinc-700/80',
} as const;
