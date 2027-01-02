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
  /** Tier 1 active/selected toolbar & filter button chrome (pair with surgical text-primary icon; zero yellow fill wash). */
  interactiveChromeSelected:
    'bg-zinc-900 border border-zinc-700 hover:bg-zinc-800 hover:border-zinc-600 text-white',
  /** Quiet inline Reset / Clear utility action (menu headers, slider rails, anchor footers). */
  quietResetAction:
    'text-[10px] font-semibold uppercase tracking-widest text-zinc-400 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1',
  /** Tier 2: Recessed inputs, selects, and segmented toggle wells ("The Void"). */
  recessedInput:
    'bg-zinc-950 border border-zinc-700 focus:ring-1 focus:ring-primary focus:outline-none',
  recessedWell:
    'bg-zinc-950 border border-zinc-700',
  /** Tier 3: Structural opaque dividers & print-safe inline metadata hairlines. */
  structuralDivider: 'border-zinc-800',
  menuDivider: 'border-t border-zinc-800',
  inlineHairline: 'border-zinc-700/80',
  /** Deep Cuts card utility w-8 h-8 action button (idle state). */
  cardActionIdle:
    'border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700 hover:bg-zinc-800',
  /** Deep Cuts card utility w-8 h-8 action button (active/populated toggle: Sticky Note, Pin). */
  cardActionSelected:
    'border-zinc-700 text-primary bg-zinc-900 hover:border-zinc-500 hover:bg-zinc-800',
  /** Panel & Zine sticky toolbar structural bottom divider. */
  panelHeaderDivider: 'border-b border-zinc-800',
  /** Floating dark dropdown menu shell. */
  dropdownPanel: 'rounded-xl border border-white/10 bg-brand-black shadow-2xl shadow-black',
  /** Selected row inside dropdown menus & selectable sheets (neutral dark fill + crisp white text; pair with text-primary check icon). */
  dropdownOptionSelected: 'bg-zinc-800/70 text-white focus:bg-zinc-800',
  /** Idle row inside dropdown menus & selectable sheets. */
  dropdownOptionIdle: 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 focus:bg-zinc-800 focus:text-zinc-200',
} as const;
