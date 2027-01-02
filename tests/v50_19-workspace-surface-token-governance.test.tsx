import React from 'react';
import fs from 'fs';
import path from 'path';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { ZineViewMenu } from '../components/ui/ZineViewMenu';
import { PersonalNoteComposer } from '../components/ui/PersonalNoteComposer';
import { AccountModal } from '../components/AccountModal';
import { DetailsPanel } from '../components/DetailsPanel';
import { SurfaceBorderTokens } from '../components/ui/surfaceTokens';
import { SurfaceBorderTokens as PrimitivesSurfaceBorderTokens } from '../components/ui/Primitives';
import { SurfaceBorderTokens as DsSurfaceBorderTokens } from '../components/DesignSystem';

vi.mock('firebase/functions', () => ({
  httpsCallable: vi.fn(),
}));

vi.mock('../services/firebase', () => ({
  db: {},
  auth: {},
  functions: {},
  appCheck: null,
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn((_db, ...segments) => ({ path: segments.join('/') })),
  doc: vi.fn((_db, ...segments) => ({ path: segments.join('/') })),
  getDocs: vi.fn().mockResolvedValue({ docs: [], forEach: () => {} }),
  getDoc: vi.fn().mockResolvedValue({ exists: () => false, data: () => ({}) }),
  setDoc: vi.fn().mockResolvedValue(undefined),
  updateDoc: vi.fn().mockResolvedValue(undefined),
  serverTimestamp: vi.fn(() => ({ _methodName: 'serverTimestamp' })),
  query: vi.fn((ref) => ref),
  orderBy: vi.fn(),
  limit: vi.fn(),
  where: vi.fn(),
}));

const readRepo = (rel: string) =>
  fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

describe('Phase B workspace, modals, and panel SurfaceBorderTokens governance', () => {
  it('exports Phase 1 + Phase 2 SurfaceBorderTokens identically across leaf, Primitives, and DesignSystem', () => {
    expect(SurfaceBorderTokens.cardActionIdle).toBe(
      'border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700 hover:bg-zinc-800'
    );
    expect(SurfaceBorderTokens.cardActionSelected).toBe(
      'border-zinc-700 text-primary bg-zinc-900 hover:border-zinc-500 hover:bg-zinc-800'
    );
    expect(SurfaceBorderTokens.panelHeaderDivider).toBe('border-b border-zinc-800');
    expect(SurfaceBorderTokens.dropdownPanel).toBe(
      'rounded-xl border border-white/10 bg-brand-black shadow-2xl shadow-black'
    );
    expect(SurfaceBorderTokens.dropdownOptionSelected).toBe(
      'bg-zinc-800/70 text-white focus:bg-zinc-800'
    );
    expect(SurfaceBorderTokens.dropdownOptionIdle).toBe(
      'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 focus:bg-zinc-800 focus:text-zinc-200'
    );
    expect(SurfaceBorderTokens.interactiveChromeSelected).toBe(
      'bg-zinc-900 border border-zinc-700 hover:bg-zinc-800 hover:border-zinc-600 text-white'
    );
    expect(SurfaceBorderTokens.quietResetAction).toBe(
      'text-[10px] font-semibold uppercase tracking-widest text-zinc-400 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1'
    );

    expect(PrimitivesSurfaceBorderTokens).toBe(SurfaceBorderTokens);
    expect(DsSurfaceBorderTokens).toBe(SurfaceBorderTokens);

    expect(readRepo('components/ui/surfaceTokens.ts')).not.toContain('\u2014');
    expect(readRepo('tests/v50_19-workspace-surface-token-governance.test.tsx')).not.toContain(
      '\u2014'
    );
  });

  it('wires SurfaceBorderTokens across all Phase B files while preserving intentional v44 hollow ROOTS cards', () => {
    const governedFiles = [
      'components/DetailsPanel.tsx',
      'components/GraphPage.tsx',
      'components/ui/ZineViewMenu.tsx',
      'components/SharedModals.tsx',
      'components/ui/PersonalNoteComposer.tsx',
      'components/AccountModal.tsx',
      'components/ui/Dialog.tsx',
      'components/Dashboard.tsx',
    ];

    for (const rel of governedFiles) {
      const src = readRepo(rel);
      expect(src, `${rel} must reference SurfaceBorderTokens`).toContain('SurfaceBorderTokens');
    }

    const detailsSrc = readRepo('components/DetailsPanel.tsx');
    expect(detailsSrc).toContain('SurfaceBorderTokens.cardActionIdle');
    expect(detailsSrc).toContain('SurfaceBorderTokens.cardActionSelected');
    expect(detailsSrc).toContain('SurfaceBorderTokens.panelHeaderDivider');
    expect(detailsSrc).toContain('SurfaceBorderTokens.recessedInput');
    expect(detailsSrc).not.toContain('border-zinc-700/50 text-primary bg-zinc-900');
    expect(detailsSrc).not.toContain('border-b border-zinc-700/50');

    const zeroTranslucentFiles = [
      'components/ui/ZineViewMenu.tsx',
      'components/ui/PersonalNoteComposer.tsx',
      'components/AccountModal.tsx',
      'components/ui/Dialog.tsx',
    ];
    for (const rel of zeroTranslucentFiles) {
      const src = readRepo(rel);
      expect(src, `${rel} must not hardcode border-zinc-800/80`).not.toContain(
        'border-zinc-800/80'
      );
      expect(src, `${rel} must not hardcode border-zinc-700/80`).not.toContain(
        'border-zinc-700/80'
      );
    }

    const graphSrc = readRepo('components/GraphPage.tsx');
    expect(graphSrc).toContain('bg-transparent border-zinc-700/80');
    expect(graphSrc).toContain('border-dashed border-zinc-700/80');

    const dsSrc = readRepo('components/DesignSystem.tsx');
    expect(dsSrc).toContain('SurfaceBorderTokens.cardActionSelected');
    expect(dsSrc).toContain('SurfaceBorderTokens.cardActionIdle');
    expect(dsSrc).toContain('SurfaceBorderTokens.dropdownOptionSelected');
    expect(dsSrc).not.toContain('border-zinc-700/50 text-primary bg-zinc-900');

    const sharedModalsSrc = readRepo('components/SharedModals.tsx');
    expect(sharedModalsSrc).not.toContain('"absolute z-30 mt-1 w-full max-h-56 overflow-y-auto ${SurfaceBorderTokens');
    expect(sharedModalsSrc).not.toContain("'${SurfaceBorderTokens");
    expect(sharedModalsSrc).toContain('SurfaceBorderTokens.dropdownOptionSelected');
    expect(sharedModalsSrc).not.toContain("'bg-primary/10 text-primary font-semibold'");

    const dashboardSrc = readRepo('components/Dashboard.tsx');
    expect(dashboardSrc).toContain('SurfaceBorderTokens.dropdownPanel');
    expect(dashboardSrc).toContain('SurfaceBorderTokens.dropdownOptionSelected');
    expect(dashboardSrc).toContain('SurfaceBorderTokens.dropdownOptionIdle');

    const docsNavSrc = readRepo('components/ui/DocsSidebarNav.tsx');
    expect(docsNavSrc).toContain('SurfaceBorderTokens.dropdownOptionSelected');
    expect(docsNavSrc).not.toContain('bg-primary/10 text-primary border-primary/25');

    const graphGenreStart = graphSrc.indexOf('Filter by Genre');
    const graphGenreSlice = graphSrc.slice(graphGenreStart, graphGenreStart + 1600);
    expect(graphGenreSlice).toContain('SurfaceBorderTokens.dropdownOptionSelected');
    expect(graphGenreSlice).not.toContain("bg-primary/10'");

    const dsDropdownStart = dsSrc.indexOf('Multi-Select Filter Dropdown');
    const dsDropdownEnd = dsSrc.indexOf('Route / Stops Scene Cards', dsDropdownStart);
    const dsDropdownSlice = dsSrc.slice(dsDropdownStart, dsDropdownEnd);
    expect(dsDropdownSlice).toContain('SurfaceBorderTokens.dropdownOptionSelected');
    expect(dsDropdownSlice).toContain('SurfaceBorderTokens.dropdownOptionIdle');
    expect(dsDropdownSlice).toContain('SurfaceBorderTokens.quietResetAction');
    expect(dsDropdownSlice).not.toContain('bg-primary/10');

    // Surgical Yellow & quiet Reset / Clear governance checks
    const artworkSrc = readRepo('components/ArtworkSwitcherPopover.tsx');
    expect(artworkSrc).toContain('SurfaceBorderTokens.quietResetAction');
    expect(artworkSrc).not.toContain('border-zinc-700/70');

    expect(sharedModalsSrc).toContain('SurfaceBorderTokens.quietResetAction');
    expect(graphSrc).toContain('SurfaceBorderTokens.interactiveChromeSelected');
    expect(graphSrc).toContain('SurfaceBorderTokens.quietResetAction');
    expect(graphSrc).not.toContain('restart_alt');
    expect(graphSrc).not.toContain('text-primary/60');

    expect(detailsSrc).toContain('SurfaceBorderTokens.interactiveChromeSelected');
    expect(detailsSrc).not.toContain('hover:text-amber-400');

    expect(dsSrc).toContain('SurfaceBorderTokens.interactiveChromeSelected');
    expect(dsSrc).toContain('design-system-quiet-reset-spec');
    expect(dsSrc).not.toContain('1-tap or https://');
    expect(dsSrc).not.toContain('Quick search:');
  });

  it('enforces ZineViewMenu 3-state trigger and neutral selected rows/pills on desktop and mobile', () => {
    const baseMenuProps = {
      scenes: [
        { sceneKey: 'scene-1', label: 'NYCHC', count: 2 },
        { sceneKey: 'scene-2', label: 'Brit Indie', count: 2 },
      ],
      overlaps: [],
      totalCount: 4,
      bridgesCount: 0,
      selectedScope: 'all',
      onSelectScope: vi.fn(),
      typeFilter: 'all' as const,
      onSelectTypeFilter: vi.fn(),
      typeCounts: { all: 4, artists: 4, labels: 0 },
      showTypeFilter: false,
      sortBy: 'default' as const,
      onSelectSort: vi.fn(),
      onReset: vi.fn(),
      onOpenChange: vi.fn(),
    };

    const { rerender, unmount } = render(
      <ZineViewMenu {...baseMenuProps} isMobile={false} isOpen={false} />
    );
    const closedTrigger = screen.getByTestId('zine-view-menu-trigger');
    expect(closedTrigger.className).toContain('bg-zinc-950');
    expect(closedTrigger.className).toContain('border-zinc-700');
    expect(closedTrigger.className).toContain('focus-visible:ring-1');
    expect(closedTrigger.className).not.toContain('focus:ring-1');

    // Open with default filter/sort stays neutral interactiveChromeOpen
    rerender(<ZineViewMenu {...baseMenuProps} isMobile={false} isOpen={true} />);
    const openIdleTrigger = screen.getByTestId('zine-view-menu-trigger');
    expect(openIdleTrigger.className).toContain('bg-zinc-800');
    expect(openIdleTrigger.className).toContain('border-zinc-600');
    expect(openIdleTrigger.className).toContain('text-white');
    expect(openIdleTrigger.className).not.toContain('bg-primary/10');

    const selectedSortDesktop = screen.getByTestId('zine-sort-option-default');
    expect(selectedSortDesktop.className).toContain('bg-zinc-800/70');
    expect(selectedSortDesktop.className).toContain('text-white');
    expect(selectedSortDesktop.className).not.toContain('bg-primary/10');
    const selectedSceneDesktop = screen.getByTestId('zine-scene-filter-option-all');
    expect(selectedSceneDesktop.className).toContain('bg-zinc-800/70');
    expect(selectedSceneDesktop.className).not.toContain('bg-primary/10');
    const countPill = within(selectedSceneDesktop).getByText('4');
    expect(countPill.className).toContain('bg-zinc-900');
    expect(countPill.className).toContain('border-zinc-700');
    expect(countPill.className).not.toContain('bg-primary/15');

    // 0 active filters hides badge
    expect(screen.queryByTestId('zine-view-menu-active-badge')).not.toBeInTheDocument();

    // 1 active filter on multi-section Filter menu displays badge "1"
    rerender(
      <ZineViewMenu
        {...baseMenuProps}
        isMobile={false}
        isOpen={false}
        selectedScope="scene-1"
      />
    );
    expect(screen.getByTestId('zine-view-menu-active-badge')).toHaveTextContent('1');

    // Sort-only single-scene menu omits count badge even when sorted
    rerender(
      <ZineViewMenu
        {...baseMenuProps}
        scenes={[]}
        showTypeFilter={false}
        isMobile={false}
        isOpen={false}
        selectedScope="all"
        sortBy="az"
      />
    );
    expect(screen.queryByTestId('zine-view-menu-active-badge')).not.toBeInTheDocument();

    // Active filter/sort (open): neutral interactiveChromeOpen + surgical yellow leading icon + neutral Reset & count badge "2"
    rerender(
      <ZineViewMenu
        {...baseMenuProps}
        isMobile={false}
        isOpen={true}
        selectedScope="scene-1"
        sortBy="az"
      />
    );
    const activeOpenTrigger = screen.getByTestId('zine-view-menu-trigger');
    expect(activeOpenTrigger.className).toContain('bg-zinc-800');
    expect(activeOpenTrigger.className).toContain('border-zinc-600');
    expect(activeOpenTrigger.className).toContain('text-white');
    expect(activeOpenTrigger.className).not.toContain('bg-primary/10');
    expect(activeOpenTrigger.className).not.toContain('border-primary/60');
    expect(activeOpenTrigger.querySelector('.text-primary')).not.toBeNull();
    const activeBadge = screen.getByTestId('zine-view-menu-active-badge');
    expect(activeBadge).toHaveTextContent('2');
    expect(activeBadge.className).toContain('bg-zinc-800');
    expect(activeBadge.className).toContain('border-zinc-700');
    expect(activeBadge.className).toContain('text-zinc-200');
    expect(activeBadge.className).not.toContain('bg-primary/15');
    const resetBtn = screen.getByTestId('zine-view-menu-reset');
    expect(resetBtn.className).toContain('text-zinc-400');
    expect(resetBtn.className).toContain('hover:text-white');
    expect(resetBtn.className).not.toContain('text-primary');

    // Active filter/sort (closed): Surgical Yellow interactiveChromeSelected
    rerender(
      <ZineViewMenu
        {...baseMenuProps}
        isMobile={false}
        isOpen={false}
        selectedScope="scene-1"
        sortBy="az"
      />
    );
    const activeClosedTrigger = screen.getByTestId('zine-view-menu-trigger');
    expect(activeClosedTrigger.className).toContain('bg-zinc-900');
    expect(activeClosedTrigger.className).toContain('border-zinc-700');
    expect(activeClosedTrigger.className).toContain('text-white');
    expect(activeClosedTrigger.className).not.toContain('bg-primary/10');
    expect(activeClosedTrigger.className).not.toContain('border-primary/60');

    // Mobile sheet selected row drops yellow wash and border-primary/25 while preserving min-h-[44px]
    rerender(<ZineViewMenu {...baseMenuProps} isMobile={true} isOpen={true} sortBy="default" />);
    const selectedSortMobile = screen.getByTestId('zine-sort-option-default');
    expect(selectedSortMobile.className).toContain('min-h-[44px]');
    expect(selectedSortMobile.className).toContain('bg-zinc-800/70');
    expect(selectedSortMobile.className).toContain('text-white');
    expect(selectedSortMobile.className).not.toContain('bg-primary/10');
    expect(selectedSortMobile.className).not.toContain('border-primary/25');
    unmount();
  });

  it('renders opaque border-zinc-700 / border-zinc-800 parity on ZineViewMenu, PersonalNoteComposer, AccountModal, and Deep Cuts action buttons', () => {
    const menu = render(
      <ZineViewMenu
        scenes={[]}
        overlaps={[]}
        totalCount={4}
        bridgesCount={0}
        selectedScope="all"
        onSelectScope={vi.fn()}
        typeFilter="all"
        onSelectTypeFilter={vi.fn()}
        typeCounts={{ all: 4, artists: 4, labels: 0 }}
        showTypeFilter={false}
        sortBy="default"
        onSelectSort={vi.fn()}
        onReset={vi.fn()}
        isMobile={false}
        isOpen={false}
        onOpenChange={vi.fn()}
      />
    );
    const trigger = screen.getByTestId('zine-view-menu-trigger');
    expect(trigger.className).toContain('bg-zinc-950');
    expect(trigger.className).toContain('border-zinc-700');
    expect(trigger.className).not.toContain('border-zinc-700/50');
    expect(trigger.className).not.toContain('border-zinc-700/80');
    menu.unmount();

    const composer = render(
      <PersonalNoteComposer value="" onChange={vi.fn()} placeholder="Add note" />
    );
    const textarea = composer.container.querySelector('textarea') as HTMLElement;
    expect(textarea.className).toContain('bg-zinc-950');
    expect(textarea.className).toContain('border-zinc-700');
    composer.unmount();

    const modal = render(
      <AccountModal
        isOpen={true}
        onClose={vi.fn()}
        user={{ uid: 'u-1', email: 'fan@zcene.online', displayName: 'Alex Rivera' } as any}
        tokenBalance={10}
        activeZcenesCount={2}
        trashedZcenesCount={0}
        onNavigate={vi.fn()}
        onOpenTopUp={vi.fn()}
        onOpenCookieSettings={vi.fn()}
        onOpenDeleteAccount={vi.fn()}
        onLogout={vi.fn()}
      />
    );
    const avatar = within(screen.getByTestId('account-profile-card')).getByText('AR');
    expect(avatar.className).toContain('bg-zinc-900');
    expect(avatar.className).toContain('border-zinc-700');
    expect(avatar.className).not.toContain('border-zinc-700/80');
    modal.unmount();

    const node: any = {
      id: 'fugazi-us',
      label: 'Fugazi',
      type: 'artist',
      isSeed: true,
      genre: 'Post-Hardcore',
    };
    const graphData: any = { nodes: [node], links: [] };
    const detailsCache = new Map<string, any>([
      [
        'fugazi-us',
        {
          summary: 'Essential post-hardcore band.',
          details: {
            artist: 'Fugazi',
            genre: 'Post-Hardcore',
            style: 'Raw',
            origin: 'Washington, D.C., United States',
            founded: '1987',
            labels: ['Dischord Records'],
            members: [],
            discography: [],
            notableArtists: [],
          },
          links: [],
          recommendationReason: 'Essential post-hardcore band.',
        },
      ],
    ]);
    const panel = render(
      <DetailsPanel
        selectedNode={node}
        activeNodes={[node]}
        detailsCache={detailsCache}
        onUpdateDetailsCache={vi.fn()}
        loadingNodeIds={new Set<string>()}
        onTogglePinNode={vi.fn()}
        onReorderPinNode={vi.fn()}
        pinnedNodes={new Set<string>(['fugazi-us'])}
        onRefreshNode={vi.fn()}
        error={null}
        systemError={null}
        graphData={graphData}
        libraryArtists={[]}
        seedArtists="Fugazi"
        onAddArtist={vi.fn()}
        isCollapsed={false}
        onToggleCollapse={vi.fn()}
        isSmallScreen={false}
        onNodeClick={vi.fn()}
        onNavigate={vi.fn()}
        isGlobalLoading={false}
        unreadCount={0}
        isMagazineViewOpen={false}
        onMagazineViewToggle={vi.fn()}
        chatHistories={new Map()}
        onUpdateChatHistories={vi.fn()}
        onAddToStack={vi.fn()}
        isGuest={false}
        user={{ uid: 'u-1', email: 'fan@zcene.online' } as any}
        onAuthRequest={vi.fn()}
        userTaste={[]}
        isAdmin={false}
        tokenBalance={10}
        projectId="proj-gov-b"
        projectName="Fugazi"
        scenes={[
          {
            sceneId: 'scene-1',
            sceneIndex: 0,
            title: 'Fugazi',
            seedArtists: 'Fugazi',
            seedIds: ['fugazi-us'],
            discoveryFilters: {},
            graphData,
            synthesisRationale: 'D.C. post-hardcore cornerstone.',
            centerOffset: { x: 1000, y: 1000 },
            status: 'completed',
            updatedAt: 1,
          },
        ]}
        activeSceneId="scene-1"
        entityNotes={{ 'fugazi-us': 'Essential live record.' }}
        onSaveEntityNote={vi.fn()}
      />
    );
    const stickyBtn = screen.getByTestId('card-sticky-note-btn');
    const pinBtn = screen.getByTestId('card-pin-btn');
    for (const btn of [stickyBtn, pinBtn]) {
      expect(btn.className).toContain('border-zinc-700');
      expect(btn.className).toContain('bg-zinc-900');
      expect(btn.className).toContain('text-primary');
      expect(btn.className).not.toContain('border-zinc-700/50');
    }
    const stackBtn = screen.getByTitle('Save to My Stack');
    const markerBtn = screen.getByTitle('Add to Markers');
    for (const btn of [stackBtn, markerBtn]) {
      expect(btn.className).toContain('border-zinc-800');
      expect(btn.className).not.toContain('border-zinc-800/80');
    }
    panel.unmount();
  });
});
