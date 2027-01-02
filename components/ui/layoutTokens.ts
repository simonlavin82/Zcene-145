/**
 * Single-source-of-truth Two-Tier Spatial Contract & page breathing-room tokens.
 * Stored in a zero-dependency leaf module and re-exported by Primitives.tsx and DesignSystem.tsx
 * so DocsSidebarNav.tsx and page shells stay cycle-free.
 */
export const LayoutSizes = {
  topHeader: 'h-16', // Restored roomier height for the main project header
  headerBar: 'h-12', // Universal strict standard for all structural panel/control bars
  controlBar: 'h-9', // Exact token alignment for toolbar toggles and dropdown buttons
  panelRadius: 'rounded-2xl', // Standardized radius for primary layout panels
  modalRadius: 'rounded-2xl', // Standardized radius for modal containers
  shellRailX: 'px-4', // Tier 1: Fluid App Shell chrome rail (16px)
  workspaceFrame: 'px-4 pb-4 gap-4', // Tier 1: Desktop workspace bento frame (16px outer, bottom, and gutters)
  subpageContainer: 'container mx-auto px-4 sm:px-6 lg:px-8', // Tier 2: Centered subpages and docs shells
  zineCanvasPadding: 'px-4 md:px-6 lg:px-8', // Tier 2: Editorial Zine spread outer margin
  zineEditorialMax: 'max-w-[1400px] mx-auto', // Tier 2: Editorial Zine spread max width
  cratesMainPadding: 'pt-7 sm:pt-8 pb-24 sm:pb-32', // Tier 1: /crates main top/bottom breathing rhythm (28px / 32px top)
  cratesHeadingStack: 'space-y-4 sm:space-y-5', // Tier 1: /crates heading row to content stack gap
  cratesGridTopClearance: 'pt-6', // Tier 1: /crates Grid View top clearance for -top-[24.5px] crate folder tabs
  subpageMainPadding: 'py-7 sm:py-8', // Tier 2: Unified subpage & docs main vertical breathing rhythm (28px / 32px)
  subpageHeaderShell: 'shrink-0 relative z-[100] bg-background-dark md:border-b md:border-zinc-800', // Tier 2: Single non-duplicated desktop subpage rule (mobile Header owns border-b)
} as const;
