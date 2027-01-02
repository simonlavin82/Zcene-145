/**
 * Single-source-of-truth Tailwind typography tokens.
 * Stored in a zero-dependency leaf module and re-exported by Primitives.tsx and DesignSystem.tsx
 * so Dialog.tsx, DocsSidebarNav.tsx, and page components stay cycle-free.
 */
export const TypographyTokens = {
  /** Primary destination page H1 headings (/crates, /trash, /analytics, /help, /design, /engine, /terms). */
  destinationTitle: 'text-xl sm:text-2xl font-medium tracking-tight text-white',
  /** Major section H2 headings on docs & legal pages (/help, /design, /engine, /terms). */
  docsSectionTitle: 'text-lg sm:text-xl font-medium tracking-tight text-white',
  /** Accent bottom rule & spacing paired with docsSectionTitle on /help, /design, /engine. */
  docsSectionRule: 'border-b-2 border-primary/50 pb-2 mb-6 sm:mb-8',
  /** Subsection H3 headings inside docs, design system, and analytics (H1 > H2 > H3). */
  docsSubsectionTitle: 'text-base sm:text-lg font-medium',
  /** All-caps workspace panel header H2s (ROOTS, CONNECTIONS, DEEP CUTS). */
  panelTitle: 'text-base text-white font-medium uppercase tracking-widest whitespace-nowrap',
  /** Standardized modal header H3 title (re-exported as MODAL_TITLE_CLASS in Dialog.tsx). */
  modalTitle: 'text-base sm:text-lg font-medium text-white truncate',
  /** Landing page Hero H1 (aligned to live HomePage.tsx Medium weight). */
  landingHero: 'text-4xl sm:text-5xl md:text-7xl font-medium tracking-tighter text-white',
  /** Landing page major section H2 (aligned to live HomePage.tsx Medium weight). */
  landingSection: 'text-3xl sm:text-5xl font-medium tracking-tight',
  /** Landing page lead / subtitle copy. */
  landingLead: 'text-xl md:text-2xl text-zinc-400',
  /** Tactile handwritten Post-it Deep Cut curator note copy (Kalam). */
  stickyNote: 'font-handwriting text-[15px] leading-snug font-normal',
} as const;
