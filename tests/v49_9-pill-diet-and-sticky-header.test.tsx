import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import { HairlineDivider, HairlineRow } from '../components/ui/HairlineRow';
import { Callout, LegendPillTokens } from '../components/ui/Primitives';
import { ArtistVerificationCard, DisambiguationRadio } from '../components/SharedModals';
import {
  ProjectCardMetricRows,
  ProjectStatusBadge,
  ProjectMobileListCard,
  ProjectTimestampDisplay,
} from '../components/ui/ProjectMetrics';
import { DashboardProjectCard } from '../components/DashboardProjectCard';
import { DetailsPanel, NodeDetailsCard } from '../components/DetailsPanel';
import CollectionIntelligenceVisual from '../components/CollectionIntelligenceVisual';
import { GraphData, Node, NodeDetails, Project, ProjectScene } from '../types';

vi.mock('../services/geminiService', () => ({
  streamNodeChat: vi.fn(),
  streamLocalHeuristicChat: vi.fn(),
  fetchNodeDetails: vi.fn(),
}));

vi.mock('../services/firebase', () => ({
  db: {},
  auth: { currentUser: null },
  functions: {},
}));

vi.mock('../services/analyticsService', () => ({
  analyticsService: { track: vi.fn() },
}));

vi.mock('../hooks/useDominantColor', () => ({
  useDominantColor: () => 'transparent',
}));

vi.mock('../hooks/useSeedImages', () => ({
  useSeedImages: () => [],
}));

const readRepoFile = (relPath: string): string =>
  fs.readFileSync(path.resolve(__dirname, '..', relPath), 'utf8');

const makeProject = (overrides: Partial<Project> = {}): Project => ({
  id: 'proj-v499',
  name: 'Beatdown Hardcore',
  status: 'completed',
  seedArtists: 'Madball',
  updatedAt: new Date('2026-06-27T08:09:00Z').getTime(),
  graphData: JSON.stringify({
    nodes: [
      { id: 'scene-1::madball-us', canonicalId: 'madball-us', label: 'Madball', type: 'artist', isSeed: true, group: 1 },
      { id: 'scene-1::turnstile-us', canonicalId: 'turnstile-us', label: 'Turnstile', type: 'artist', group: 2 },
      { id: 'scene-1::roadrunner', canonicalId: 'roadrunner', label: 'Roadrunner', type: 'label', group: 3 },
    ],
    links: [],
  }),
  detailsCache: JSON.stringify({}),
  activeNodes: [],
  scenes: [
    {
      sceneId: 'scene-1',
      sceneIndex: 0,
      title: 'Beatdown Hardcore',
      curatedSceneName: 'Beatdown Hardcore',
      seedArtists: 'Madball',
      seedIds: ['madball-us'],
      discoveryFilters: {},
      centerOffset: { x: 1000, y: 1000 },
      status: 'completed',
      updatedAt: new Date('2026-06-27T08:09:00Z').getTime(),
      synthesisRationale: 'Beatdown hardcore roots.',
      graphData: {
        nodes: [
          { id: 'scene-1::madball-us', canonicalId: 'madball-us', label: 'Madball', type: 'artist', isSeed: true, group: 1 },
          { id: 'scene-1::turnstile-us', canonicalId: 'turnstile-us', label: 'Turnstile', type: 'artist', group: 2 },
          { id: 'scene-1::roadrunner', canonicalId: 'roadrunner', label: 'Roadrunner', type: 'label', group: 3 },
        ],
        links: [],
      },
    },
  ],
  ...overrides,
});

describe('V49.9: Pill-Diet, Print-Safe Hairline Metadata, Unified Sticky Deep Cuts Header & Zine Subgrid', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders print-safe border-l HairlineDivider and anti-orphan wrap HairlineRow', () => {
    const { container, rerender } = render(
      <HairlineRow
        data-testid="row-nowrap"
        items={[<span key="a">3 SCENES</span>, <span key="b">2 ROOTS</span>]}
      />
    );
    const divider = container.querySelector('[data-hairline="true"]') as HTMLElement;
    expect(divider).not.toBeNull();
    expect(divider.getAttribute('aria-hidden')).toBe('true');
    expect(divider.className).toContain('border-l');
    expect(divider.className).not.toContain('bg-');

    rerender(
      <HairlineRow
        wrap
        data-testid="row-wrap"
        items={[
          <span key="a">OVERARCHING ZINE</span>,
          <span key="b">3 SCENES</span>,
          <span key="c">3 ROOTS</span>,
        ]}
      />
    );
    const wrapRow = screen.getByTestId('row-wrap');
    expect(wrapRow.className).toContain('overflow-x-clip');
    expect(wrapRow.innerHTML).toContain('-ml-[11px]');
    expect(wrapRow.querySelectorAll('[data-hairline="true"]').length).toBe(3);

    const { container: divOnly } = render(<HairlineDivider className="border-white/35" />);
    expect(divOnly.querySelector('[data-hairline="true"]')?.className).toContain('border-white/35');
  });

  it('renders Dashboard grid cards with 2-row hairline metrics, untouched flat bg-zinc-950/55 overlay, and hairline timestamps', () => {
    const { container } = render(
      <DashboardProjectCard
        project={makeProject()}
        onSelectProject={vi.fn()}
        activeMenuId={null}
        setActiveMenuId={vi.fn()}
        handleRenameClick={vi.fn()}
        setProjectToDelete={vi.fn()}
      />
    );

    // Preserves uniform flat 55% dark tint with zero gradient scrims or frosted metric footer
    const flatOverlay = container.querySelector('.bg-zinc-950\\/55');
    expect(flatOverlay).not.toBeNull();

    const metricRows = screen.getByTestId('project-card-metric-rows');
    expect(metricRows.textContent).toMatch(/1\s*SCENE/);
    expect(metricRows.textContent).toMatch(/1\s*ROOT/);
    expect(metricRows.textContent).toMatch(/1\s*ARTIST/);
    expect(metricRows.textContent).toMatch(/1\s*LABEL/);
    expect(metricRows.textContent).toMatch(/\d+\s*DEEP CUT/);
    expect(metricRows.querySelectorAll('.rounded-full').length).toBe(0);
    expect(metricRows.innerHTML).not.toContain('bg-gradient');
    expect(metricRows.innerHTML).not.toContain('backdrop-blur');
    expect(metricRows.querySelectorAll('[data-hairline="true"]').length).toBe(3);

    // Non-completed state hides Row 2 (results) while keeping Row 1 (scope)
    const { unmount } = render(
      <ProjectCardMetricRows
        sceneCount={3}
        rootArtistsCount={2}
        recommendedCount={30}
        labelCount={19}
        deepCutsCount={51}
        showResults={false}
      />
    );
    const allBlocks = screen.getAllByTestId('project-card-metric-rows');
    const pendingBlock = allBlocks[allBlocks.length - 1];
    expect(pendingBlock.textContent).toMatch(/3\s*SCENES/);
    expect(pendingBlock.textContent).toMatch(/2\s*ROOTS/);
    expect(pendingBlock.textContent).not.toContain('ARTISTS');
    unmount();

    // Hairline date | time timestamp display splits legacy bullet format
    const { container: tsBox } = render(
      <ProjectTimestampDisplay formattedDate="27/06/2026 • 8:09 am" dividerClassName="border-white/35" />
    );
    expect(tsBox.textContent).toContain('27/06/2026');
    expect(tsBox.textContent).toContain('8:09 am');
    expect(tsBox.textContent).not.toContain('•');
    expect(tsBox.querySelectorAll('[data-hairline="true"]').length).toBe(1);
  });

  it('uses plain Mapped text on completed desktop/mobile list rows while keeping exception and Trash countdown pills', () => {
    const { rerender, container } = render(<ProjectStatusBadge status="completed" variant="table" />);
    const mappedText = screen.getByText('Mapped');
    expect(mappedText.className).not.toContain('rounded-full');

    for (const status of ['draft', 'curating', 'failed', 'trashed'] as const) {
      rerender(<ProjectStatusBadge status={status} daysLeft={12} variant="table" />);
      const badge = container.querySelector('span')!;
      expect(badge.className).toContain('rounded-full');
    }

    const { container: mobileBox } = render(
      <ProjectMobileListCard
        data-testid="mobile-mapped-card"
        title="Beatdown Hardcore"
        formattedDate="27/06/2026 • 8:09 am"
        sceneCount={2}
        rootArtistsCount={1}
        recommendedCount={24}
        labelCount={6}
        deepCutsCount={5}
        status="completed"
      />
    );
    const mobileCard = screen.getByTestId('mobile-mapped-card');
    expect(mobileCard.textContent).toContain('Mapped');
    expect(mobileCard.querySelectorAll('.rounded-full').length).toBe(0);
    expect(mobileBox.innerHTML).toContain('divide-x');
    expect(mobileCard.querySelectorAll('[data-hairline="true"]').length).toBe(2);
  });

  it('renders unified sticky Deep Cuts header at scrollTop=0 with hysteresis collapse, single-scene kicker parity, and divider above Gravity', () => {
    const artistNode: Node = {
      id: 'scene-1::brmc-us',
      canonicalId: 'brmc-us',
      label: 'Black Rebel Motorcycle Club',
      type: 'artist',
      isSceneSeed: true,
      group: 1,
    };
    const peerNode: Node = {
      id: 'scene-1::dandy-us',
      canonicalId: 'dandy-us',
      label: 'The Dandy Warhols',
      type: 'artist',
      group: 2,
    };
    const labelNode: Node = {
      id: 'scene-1::virgin',
      canonicalId: 'virgin',
      label: 'Virgin Records',
      type: 'label',
      group: 3,
    };
    const graphData: GraphData = {
      nodes: [artistNode, peerNode, labelNode],
      links: [{ source: artistNode.id, target: peerNode.id, weight: 0.9, value: 1 }],
    };
    const details: NodeDetails = {
      summary: 'San Francisco garage rock trio.',
      recommendationReason: 'Essential fuzz-soaked revivalists.',
      details: { artist: 'Black Rebel Motorcycle Club', genre: 'Garage Rock', origin: 'San Francisco, USA', founded: '1998' },
      sonicDna: { aggression: 7, atmosphere: 6, melody: 7, experimentation: 5, electronic: 2, drive: 8 },
      links: [],
      discography: [{ albumName: 'B.R.M.C.', releaseYear: '2001' }],
    };
    const singleScene: ProjectScene[] = [
      {
        sceneId: 'scene-1',
        sceneIndex: 0,
        title: 'Beatdown Hardcore',
        curatedSceneName: 'Beatdown Hardcore',
        seedArtists: 'Black Rebel Motorcycle Club',
        seedIds: ['brmc-us'],
        discoveryFilters: {},
        centerOffset: { x: 1000, y: 1000 },
        status: 'completed',
        updatedAt: Date.now(),
        synthesisRationale: 'Single-scene garage rock essay.',
        graphData,
      },
    ];
    const detailsCache = new Map<string, NodeDetails>([
      [artistNode.id, details],
      ['brmc-us', details],
      [labelNode.id, { summary: 'Historic label.', details: { genre: 'Rock', origin: 'London, UK', founded: '1972' }, links: [] }],
    ]);

    const { rerender } = render(
      <NodeDetailsCard
        node={artistNode}
        details={details}
        isLoading={false}
        isGlobalLoading={false}
        graphData={graphData}
        detailsCache={detailsCache}
        scenes={singleScene}
        activeSceneId="scene-1"
        libraryArtists={['Black Rebel Motorcycle Club']}
        seedArtists={['Black Rebel Motorcycle Club']}
        onAddArtist={vi.fn()}
        isSmallScreen={false}
        onTogglePin={vi.fn()}
        isPinned={false}
        onNodeClick={vi.fn()}
        onNavigate={vi.fn()}
        chatHistory={[]}
        onSendMessage={vi.fn()}
        isChatLoading={false}
        chatMode="instant"
        onChatModeChange={vi.fn()}
        liveMessageCount={0}
        onAddToStack={vi.fn()}
        isFullScreenMode={false}
      />
    );

    const stickyHeader = screen.getByTestId('deep-cuts-sticky-header');
    const heading = screen.getByRole('heading', { level: 3, name: 'Black Rebel Motorcycle Club' });
    expect(stickyHeader.getAttribute('data-scrolled')).toBe('false');
    expect(heading.className).toContain('break-words');
    expect(heading.className).not.toContain('truncate');
    expect(stickyHeader.firstElementChild?.className).toContain('items-start');

    // Single-scene kicker parity: renders BEATDOWN HARDCORE + xs outlined ROOT & LIBRARY micro-pills, drops ARTIST
    const metaLine = screen.getByTestId('deep-cuts-meta-line');
    expect(metaLine.textContent).toContain('BEATDOWN HARDCORE');
    expect(metaLine.textContent).toContain('ROOT');
    expect(metaLine.textContent).toContain('LIBRARY');
    expect(metaLine.textContent).not.toContain('ARTIST');
    expect(metaLine.className).toContain('pb-3.5');

    // Inset divider sits directly below kicker above Gravity
    const divider = screen.getByTestId('deep-cuts-header-divider');
    expect(divider.className).toContain('border-t');
    expect(divider.className).toContain('border-zinc-800/60');

    // Scroll hysteresis + lost-height marginBottom reservation
    const scrollEl = stickyHeader.closest('.overflow-y-auto') as HTMLElement;
    const origOffsetH = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight');
    let measuredH = 92;
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
      configurable: true,
      get() {
        return (this as HTMLElement).dataset?.testid === 'deep-cuts-sticky-header' ? measuredH : 0;
      },
    });
    try {
      rerender(
        <NodeDetailsCard
          node={peerNode}
          details={details}
          isLoading={false}
          isGlobalLoading={false}
          graphData={graphData}
          detailsCache={detailsCache}
          scenes={singleScene}
          activeSceneId="scene-1"
          libraryArtists={[]}
          seedArtists={['Black Rebel Motorcycle Club']}
          onAddArtist={vi.fn()}
          isSmallScreen={false}
          onTogglePin={vi.fn()}
          isPinned={false}
          onNodeClick={vi.fn()}
          onNavigate={vi.fn()}
          chatHistory={[]}
          onSendMessage={vi.fn()}
          isChatLoading={false}
          chatMode="instant"
          onChatModeChange={vi.fn()}
          liveMessageCount={0}
          onAddToStack={vi.fn()}
          isFullScreenMode={false}
        />
      );
      measuredH = 49;
      Object.defineProperty(scrollEl, 'scrollTop', { writable: true, configurable: true, value: 20 });
      fireEvent.scroll(scrollEl);
      expect(stickyHeader.getAttribute('data-scrolled')).toBe('true');
      expect(stickyHeader.style.marginBottom).toBe('43px');
      expect(stickyHeader.firstElementChild?.className).toContain('items-center');

      // Holds collapsed inside hysteresis band (scrollTop = 6)
      Object.defineProperty(scrollEl, 'scrollTop', { writable: true, configurable: true, value: 6 });
      fireEvent.scroll(scrollEl);
      expect(stickyHeader.getAttribute('data-scrolled')).toBe('true');

      // Restores at scrollTop <= 2
      Object.defineProperty(scrollEl, 'scrollTop', { writable: true, configurable: true, value: 2 });
      fireEvent.scroll(scrollEl);
      expect(stickyHeader.getAttribute('data-scrolled')).toBe('false');
      expect(stickyHeader.style.marginBottom).toBe('');
    } finally {
      if (origOffsetH) {
        Object.defineProperty(HTMLElement.prototype, 'offsetHeight', origOffsetH);
      } else {
        delete (HTMLElement.prototype as { offsetHeight?: number }).offsetHeight;
      }
    }

    // Label card keeps LABEL alongside single-scene kicker
    rerender(
      <NodeDetailsCard
        node={labelNode}
        details={detailsCache.get(labelNode.id)!}
        isLoading={false}
        isGlobalLoading={false}
        graphData={graphData}
        detailsCache={detailsCache}
        scenes={singleScene}
        activeSceneId="scene-1"
        libraryArtists={[]}
        seedArtists={['Black Rebel Motorcycle Club']}
        onAddArtist={vi.fn()}
        isSmallScreen={false}
        onTogglePin={vi.fn()}
        isPinned={false}
        onNodeClick={vi.fn()}
        onNavigate={vi.fn()}
        chatHistory={[]}
        onSendMessage={vi.fn()}
        isChatLoading={false}
        chatMode="instant"
        onChatModeChange={vi.fn()}
        liveMessageCount={0}
        onAddToStack={vi.fn()}
        isFullScreenMode={false}
      />
    );
    const labelMeta = screen.getByTestId('deep-cuts-meta-line');
    expect(labelMeta.textContent).toContain('BEATDOWN HARDCORE');
    expect(labelMeta.textContent).toContain('LABEL');
    // HairlineRow wrap renders one border-l per item (leading item clipped off-left by overflow-x-clip)
    expect(labelMeta.querySelectorAll('[data-hairline="true"]').length).toBe(2);
    expect(labelMeta.innerHTML).toContain('overflow-x-clip');
  });

  it('renders pill-free Zine mastheads and natural items-start card flow without 4-track subgrid wrappers', () => {
    const artist: Node = { id: 'scene-1::madball-us', canonicalId: 'madball-us', label: 'Madball', type: 'artist', isSeed: true, group: 1 };
    const label: Node = { id: 'scene-1::roadrunner', canonicalId: 'roadrunner', label: 'Roadrunner', type: 'label', group: 3 };
    const artist2: Node = { id: 'scene-2::radiohead-gb', canonicalId: 'radiohead-gb', label: 'Radiohead', type: 'artist', isSeed: true, group: 1 };
    const scenes: ProjectScene[] = [
      {
        sceneId: 'scene-1',
        sceneIndex: 0,
        title: 'Madball',
        seedArtists: 'Madball',
        seedIds: ['madball-us'],
        discoveryFilters: {},
        centerOffset: { x: 1000, y: 1000 },
        status: 'completed',
        updatedAt: Date.now(),
        synthesisRationale: 'NYHC chapter essay.',
        graphData: { nodes: [artist, label], links: [] },
      },
      {
        sceneId: 'scene-2',
        sceneIndex: 1,
        title: 'Radiohead',
        seedArtists: 'Radiohead',
        seedIds: ['radiohead-gb'],
        discoveryFilters: {},
        centerOffset: { x: 2050, y: 1000 },
        status: 'completed',
        updatedAt: Date.now(),
        synthesisRationale: 'Oxford chapter essay.',
        graphData: { nodes: [artist2], links: [] },
      },
    ];
    const detailsCache = new Map<string, NodeDetails>([
      [artist.id, { summary: 'NYHC pioneers.', details: { artist: 'Madball', genre: 'Hardcore' }, sonicDna: { aggression: 10, atmosphere: 3, melody: 4, experimentation: 2, electronic: 1, drive: 9 }, links: [] }],
      [label.id, { summary: 'Metal label.', details: { genre: 'Metal' }, links: [] }],
      [artist2.id, { summary: 'Oxford art rock.', details: { artist: 'Radiohead', genre: 'Alt Rock' }, sonicDna: { aggression: 3, atmosphere: 9, melody: 8, experimentation: 9, electronic: 6, drive: 5 }, links: [] }],
    ]);

    render(
      <DetailsPanel
        selectedNode={artist}
        activeNodes={[artist, label, artist2]}
        detailsCache={detailsCache}
        onUpdateDetailsCache={vi.fn()}
        loadingNodeIds={new Set()}
        onTogglePinNode={vi.fn()}
        pinnedNodes={new Set()}
        onRefreshNode={vi.fn()}
        error={null}
        systemError={null}
        graphData={{ nodes: [artist, label, artist2], links: [] }}
        libraryArtists={[]}
        seedArtists={['Madball', 'Radiohead']}
        onAddArtist={vi.fn()}
        isCollapsed={false}
        onToggleCollapse={vi.fn()}
        isSmallScreen={false}
        onNodeClick={vi.fn()}
        onNavigate={vi.fn()}
        isGlobalLoading={false}
        onCancelGlobalLoading={vi.fn()}
        unreadCount={0}
        isActive={true}
        isMagazineViewOpen={true}
        onMagazineViewToggle={vi.fn()}
        chatHistories={new Map()}
        onUpdateChatHistories={vi.fn()}
        onAddToStack={vi.fn()}
        scenes={scenes}
        overarchingRationale="Two-scene overarching essay."
      />
    );

    const overarching = screen.getByTestId('overarching-zine-section');
    const overarchingDateline = overarching.querySelector('.zine-print-masthead-dateline') as HTMLElement;
    expect(overarchingDateline.querySelectorAll('.rounded-full').length).toBe(0);
    expect(overarchingDateline.querySelectorAll('[data-hairline="true"]').length).toBeGreaterThanOrEqual(4);

    const chapter1 = screen.getByTestId('zine-scene-section-scene-1');
    expect(chapter1.querySelector('.zine-print-masthead-dateline')?.querySelectorAll('.rounded-full').length).toBe(0);

    const cardsContainer = screen.getByTestId('deep-cut-cards-container');
    expect(cardsContainer.className).toContain('items-start');
    expect(cardsContainer.className).not.toContain('zine-cards-subgrid-container');
    const artistCard = document.getElementById(`magazine-card-${artist.id}`)!;
    const labelCard = document.getElementById(`magazine-card-${label.id}`)!;
    expect(artistCard.className).not.toContain('zine-subgrid-card');
    expect(labelCard.className).not.toContain('zine-subgrid-card');
    expect(artistCard.querySelector('[class*="zine-subgrid-track-"]')).toBeNull();
    expect(labelCard.querySelector('[class*="zine-subgrid-track-"]')).toBeNull();
  });

  it('renders CollectionIntelligenceVisual landing mockup cleanly with the unified header', () => {
    render(<CollectionIntelligenceVisual />);
    expect(screen.getAllByTestId('deep-cuts-sticky-header').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('heading', { level: 3, name: 'The Get Up Kids' })).toBeInTheDocument();
    expect(screen.getAllByTestId('deep-cuts-header-divider').length).toBeGreaterThanOrEqual(1);
  });

  it('locks print CSS rules, retired ProjectMetricPill, DesignSystem sections, and zero em-dashes in new primitives', () => {
    const cssSrc = readRepoFile('index.css');
    expect(cssSrc).not.toContain('zine-cards-subgrid-container');
    expect(cssSrc).not.toContain('grid-template-rows: subgrid');
    expect(cssSrc).toContain('.zine-print-root [data-hairline="true"]');
    expect(cssSrc).toContain('.zine-print-root .zine-print-pill-root');
    expect(cssSrc).toContain('.zine-print-root .zine-print-pill-library');
    expect(cssSrc).toContain('overflow-x: clip !important;');

    const metricsSrc = readRepoFile('components/ui/ProjectMetrics.tsx');
    const hairlineSrc = readRepoFile('components/ui/HairlineRow.tsx');
    const dsSrc = readRepoFile('components/DesignSystem.tsx');
    expect(metricsSrc).not.toContain('export const ProjectMetricPill');
    expect(dsSrc).not.toContain('ProjectMetricPill');
    expect(dsSrc).toContain('Earn-a-Pill');
    expect(dsSrc).toContain('ProjectCardMetricRows');
    expect(hairlineSrc).not.toContain('\u2014');
    expect(metricsSrc).not.toContain('\u2014');
  });

  it('enforces concentric LegendPillTokens geometry and shared Callout semantic tones, density, and slots', () => {
    expect(LegendPillTokens.container).toContain('p-2');
    expect(LegendPillTokens.container).toContain('rounded-[20px]');
    expect(LegendPillTokens.compactDrawer).toContain('p-2');
    expect(LegendPillTokens.compactDrawer).toContain('rounded-[20px]');

    const onDismiss = vi.fn();
    const { rerender } = render(
      <Callout tone="info" title="Info title" data-testid="callout-specimen">
        Body copy
      </Callout>
    );
    const infoEl = screen.getByTestId('callout-specimen');
    expect(infoEl.getAttribute('role')).toBe('status');
    expect(infoEl.className).toContain('bg-sky-500/10');
    expect(infoEl.className).toContain('border-sky-500/30');
    expect(infoEl.className).toContain('rounded-xl');

    rerender(
      <Callout tone="positive" title="Refunded" data-testid="callout-specimen">
        Tokens returned
      </Callout>
    );
    expect(screen.getByTestId('callout-specimen').className).toContain('bg-emerald-500/10');

    rerender(
      <Callout tone="warning" density="compact" data-testid="callout-specimen">
        Warning copy
      </Callout>
    );
    const warnEl = screen.getByTestId('callout-specimen');
    expect(warnEl.className).toContain('bg-amber-500/10');
    expect(warnEl.className).toContain('rounded-lg');

    rerender(
      <Callout tone="warning" flush density="compact" data-testid="callout-specimen">
        Flush warning strip
      </Callout>
    );
    const flushWarnEl = screen.getByTestId('callout-specimen');
    expect(flushWarnEl.className).toContain('rounded-none');
    expect(flushWarnEl.className).toContain('border-x-0');
    expect(flushWarnEl.className).toContain('border-t');
    expect(flushWarnEl.className).toContain('bg-amber-500/10');
    expect(flushWarnEl.className).toContain('text-zinc-200');

    rerender(
      <Callout
        tone="error"
        title="Failure"
        action={<button type="button">Retry</button>}
        onDismiss={onDismiss}
        data-testid="callout-specimen"
      >
        Error copy
      </Callout>
    );
    const errEl = screen.getByTestId('callout-specimen');
    expect(errEl.getAttribute('role')).toBe('alert');
    expect(errEl.className).toContain('bg-red-500/10');
    expect(errEl.className).toContain('border-red-500/30');
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss notice' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('keeps modal provenance on HairlineRow and DisambiguationRadio origin/genre as plain text', () => {
    const { container: radioContainer, rerender: rerenderRadio } = render(
      <DisambiguationRadio
        candidate={{
          id: 'cand-1',
          name: 'Spaced',
          origin: 'Buffalo, USA',
          genre: 'Hardcore Punk',
          disambiguationSnippet: 'Formed in 2020.',
        }}
        parentArtistName="Spaced"
        isSelected={true}
        onSelect={vi.fn()}
      />
    );
    const homonymCard = radioContainer.firstElementChild as HTMLElement;
    expect(homonymCard.className).toContain('rounded-lg');
    expect(homonymCard.className).toContain('border-primary/70');
    expect(homonymCard.className).toContain('bg-zinc-800/80');
    expect(homonymCard.className).not.toContain('border-amber-500');
    expect(homonymCard.querySelectorAll('span.rounded-full').length).toBe(0);
    // Exact-name homonym suppresses repeated candidate name and promotes origin/genre to 14px primary line
    expect(homonymCard.textContent).not.toContain('Spaced');
    const primaryLine = within(homonymCard).getByText('Buffalo, USA • Hardcore Punk');
    expect(primaryLine.className).toContain('text-sm');

    // Variant spelling keeps both candidate name (14px) and origin/genre (12px)
    rerenderRadio(
      <DisambiguationRadio
        candidate={{
          id: 'cand-2',
          name: 'The Times',
          origin: 'London, UK',
          genre: 'Post-Punk',
          disambiguationSnippet: 'Formed in 1979.',
        }}
        parentArtistName="Times"
        isSelected={false}
        onSelect={vi.fn()}
      />
    );
    const variantCard = radioContainer.firstElementChild as HTMLElement;
    expect(variantCard.className).toContain('border-zinc-800');
    expect(within(variantCard).getByText('The Times').className).toContain('text-sm');
    expect(within(variantCard).getByText('London, UK • Post-Punk').className).toContain('text-xs');

    render(
      <ArtistVerificationCard
        name="Spaced"
        origin="Buffalo, USA"
        genre="Hardcore Punk"
        sceneLabels={['Scene 1', 'Bridge Scene']}
        showCacheHit={true}
        onNotThisArtist={vi.fn()}
      />
    );
    const sceneTags = screen.getByTestId('validation-scene-tags');
    expect(sceneTags.className).toContain('text-[10px]');
    expect(sceneTags.className).toContain('font-mono');
    expect(sceneTags.className).toContain('uppercase');
    expect(sceneTags.querySelectorAll('[data-hairline="true"]').length).toBeGreaterThanOrEqual(1);
    expect(sceneTags.querySelectorAll('.rounded-full').length).toBe(0);
    // Eyebrow sits above the 16px artist name row
    const artistTitle = screen.getByText('Spaced');
    expect(sceneTags.compareDocumentPosition(artistTitle) & 4).toBe(4);
    expect(screen.getByText('CACHE HIT').className).toContain('rounded-full');
    const escapeBtn = screen.getByRole('button', { name: /Not this artist\?/i });
    expect(escapeBtn.className).not.toContain('underline');
    expect(escapeBtn.querySelector('.material-symbols-outlined')?.className).toContain('no-underline');
    const escapeLabel = within(escapeBtn).getByText('Not this artist?');
    expect(escapeLabel.className).toContain('underline');
    expect(escapeLabel.className).toContain('underline-offset-4');
    expect(escapeLabel.className).not.toContain('group-hover:underline');
  });
});
