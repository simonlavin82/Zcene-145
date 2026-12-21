import React, { useState } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import { computeAutosaveDocSnapshot } from '../utils/projectHydrationFingerprint';
import { PinSlotPopover } from '../components/ui/PinSlotPopover';
import { ZineViewMenu } from '../components/ui/ZineViewMenu';
import { DashboardProjectCard } from '../components/DashboardProjectCard';
import { CreateProjectCard } from '../components/CreateProjectCard';
import { ProjectCardMetricRows } from '../components/ui/ProjectMetrics';
import TrashPage from '../components/TrashPage';
import { DetailsPanel } from '../components/DetailsPanel';
import { GraphData, type Node, NodeDetails, Project, SonicDna } from '../types';

vi.mock('../services/geminiService', () => ({
  streamNodeChat: vi.fn(),
  streamLocalHeuristicChat: vi.fn(),
  fetchNodeDetails: vi.fn(),
}));

vi.mock('../services/firebase', () => ({
  db: {},
  auth: { currentUser: null },
  functions: {},
  googleProvider: {},
}));

vi.mock('../services/analyticsService', () => ({
  analyticsService: { trackEvent: vi.fn() },
}));

vi.mock('../services/analyticsEvents', () => ({
  trackZinePdfExported: vi.fn(),
}));

vi.mock('../hooks/useDominantColor', () => ({
  useDominantColor: () => '#f6e468',
}));

vi.mock('../hooks/useSeedImages', () => ({
  useSeedImages: () => [],
}));

const makeSonicDna = (v: Partial<SonicDna> = {}): SonicDna => ({
  aggression: 5,
  atmosphere: 5,
  melody: 5,
  experimentation: 5,
  electronic: 5,
  drive: 5,
  ...v,
});

const makeArtistDetails = (artist: string, sonicDna?: SonicDna): NodeDetails => ({
  details: {
    artist,
    genre: 'Post-Hardcore',
    origin: 'US',
    founded: '1999',
  },
  summary: `${artist} summary with enough content to stay hydrated cleanly.`,
  discography: [],
  links: [],
  sonicDna,
  imageUrl: '',
  itunesScrapeVersion: 4,
});

const makeLabelDetails = (label: string): NodeDetails => ({
  details: {
    artist: label,
    genre: 'Label',
    origin: 'US',
    founded: '1987',
  },
  summary: `${label} independent record label details.`,
  discography: [],
  links: [],
  imageUrl: '',
});

const makeProject = (overrides: Partial<Project> = {}): Project => ({
  id: 'proj-1',
  name: 'Test Zcene',
  seedArtists: 'Root Alpha',
  status: 'completed',
  activeNodes: ['root-alpha'],
  createdAt: Date.now(),
  updatedAt: Date.now(),
  ...overrides,
});

describe('V49.5 UX & Layout Sprint', () => {
  let stopAudioSpy: ReturnType<typeof vi.fn<() => void>>;
  let stopAudioListener: EventListener;

  beforeEach(() => {
    stopAudioSpy = vi.fn<() => void>();
    stopAudioListener = () => {
      stopAudioSpy();
    };
    window.addEventListener('zcene:stop-audio', stopAudioListener);
  });

  afterEach(() => {
    window.removeEventListener('zcene:stop-audio', stopAudioListener);
    vi.restoreAllMocks();
  });

  describe('Track 1: Pin-Order Persistence & PinSlotPopover', () => {
    it('preserves pin order in computeAutosaveDocSnapshot (reordering produces distinct snapshots)', () => {
      const base = {
        name: 'Board',
        seedArtists: 'Root',
        activeNodes: ['a', 'b', 'c'],
      };
      const snapAB = computeAutosaveDocSnapshot({ ...base, pinnedNodes: ['a', 'b'] });
      const snapBA = computeAutosaveDocSnapshot({ ...base, pinnedNodes: ['b', 'a'] });
      expect(snapAB).not.toEqual(snapBA);
    });

    it('hydrates pinnedNodes order-sensitively in App.tsx and updates pinnedNodesRef synchronously', () => {
      const appSrc = fs.readFileSync(path.resolve(__dirname, '../App.tsx'), 'utf-8');
      expect(appSrc).toContain('incomingPinnedArr.every((id, idx) => prevArr[idx] === id)');
      expect(appSrc).toContain('const handleReorderPinNode = useCallback(');
      expect(appSrc).toContain('onReorderPinNode={handleReorderPinNode}');
    });

    it('uses adaptive 4-column grid (2-8 pins) and 5-column grid (9+ pins) with audio-safe dismissals', () => {
      const onClose = vi.fn();
      const onSelectSlot = vi.fn();
      const onUnpin = vi.fn();
      const anchor = document.createElement('button');
      document.body.appendChild(anchor);
      const anchorRef = { current: anchor };

      const { rerender, unmount } = render(
        <PinSlotPopover
          anchorRef={anchorRef}
          isOpen={true}
          onClose={onClose}
          currentSlot={6}
          totalSlots={8}
          onSelectSlot={onSelectSlot}
          onUnpin={onUnpin}
        />
      );

      const popover = screen.getByTestId('pin-slot-popover');
      expect(popover.parentElement).toBe(document.body);
      expect(popover.style.zIndex).toBe('10050');
      expect(popover.className).toContain('w-[156px]');
      expect(screen.getByTestId('pin-slot-grid').className).toContain('grid-cols-4');
      expect(screen.getByTestId('pin-slot-option-6')).toHaveAttribute('aria-current', 'true');

      // Clicking current slot is a no-op reorder and closes
      fireEvent.click(screen.getByTestId('pin-slot-option-6'));
      expect(onSelectSlot).not.toHaveBeenCalled();
      expect(onClose).toHaveBeenCalledTimes(1);

      // Clicking slot 8 passes 0-based index 7
      fireEvent.click(screen.getByTestId('pin-slot-option-8'));
      expect(onSelectSlot).toHaveBeenCalledWith(7);

      // Clicking Unpin fires onUnpin and closes
      fireEvent.click(screen.getByTestId('pin-slot-unpin-btn'));
      expect(onUnpin).toHaveBeenCalledTimes(1);

      // 9+ pins switches to 5 columns (w-[192px])
      rerender(
        <PinSlotPopover
          anchorRef={anchorRef}
          isOpen={true}
          onClose={onClose}
          currentSlot={2}
          totalSlots={10}
          onSelectSlot={onSelectSlot}
          onUnpin={onUnpin}
        />
      );
      expect(screen.getByTestId('pin-slot-popover').className).toContain('w-[192px]');
      expect(screen.getByTestId('pin-slot-grid').className).toContain('grid-cols-5');

      // Escape stops propagation so parent overlays (Zine / Map tooltips) stay open
      const windowEscSpy = vi.fn();
      window.addEventListener('keydown', windowEscSpy);
      try {
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(windowEscSpy).not.toHaveBeenCalled();
      } finally {
        window.removeEventListener('keydown', windowEscSpy);
      }

      // Outside pointerdown closes
      onClose.mockClear();
      fireEvent.pointerDown(document.body);
      expect(onClose).toHaveBeenCalledTimes(1);

      // Window scroll closes
      onClose.mockClear();
      fireEvent.scroll(window);
      expect(onClose).toHaveBeenCalledTimes(1);

      expect(stopAudioSpy).not.toHaveBeenCalled();
      unmount();
      document.body.removeChild(anchor);
    });

    it('supports 1-click pin (0 pins), 1-click unpin (1 pin), and deterministic slot reorder (#6->#8, #2->#1) in both Deep Cuts and Zine View', () => {
      const ids = Array.from({ length: 8 }, (_, i) => `artist-${i + 1}`);
      const nodes: Node[] = ids.map((id, i) => ({
        id,
        label: `Artist ${i + 1}`,
        type: 'artist',
        group: 1,
      }));
      const detailsCache = new Map<string, NodeDetails>(
        nodes.map((n) => [n.id, makeArtistDetails(n.label || n.id)])
      );
      const graphData: GraphData = { nodes, links: [] };

      const Harness: React.FC<{ isMagazine: boolean; initialPins: string[] }> = ({
        isMagazine,
        initialPins,
      }) => {
        const [pins, setPins] = useState<string[]>(initialPins);
        const togglePin = (id: string) => {
          setPins((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
        };
        const reorderPin = (id: string, targetIdx: number) => {
          setPins((prev) => {
            const arr = [...prev];
            const cur = arr.indexOf(id);
            if (cur === -1) return prev;
            const [moved] = arr.splice(cur, 1);
            arr.splice(Math.max(0, Math.min(arr.length, targetIdx)), 0, moved);
            return arr;
          });
        };
        return (
          <>
            <div data-testid="pin-order">{pins.join(',')}</div>
            <DetailsPanel
              selectedNode={nodes[0]}
              activeNodes={nodes}
              detailsCache={detailsCache}
              loadingNodeIds={new Set()}
              onTogglePinNode={togglePin}
              onReorderPinNode={reorderPin}
              pinnedNodes={new Set(pins)}
              onRefreshNode={vi.fn()}
              error={null}
              systemError={null}
              graphData={graphData}
              libraryArtists={[]}
              seedArtists={[]}
              onAddArtist={vi.fn()}
              isCollapsed={false}
              onToggleCollapse={vi.fn()}
              isSmallScreen={false}
              onNodeClick={vi.fn()}
              onNavigate={vi.fn()}
              isGlobalLoading={false}
              unreadCount={0}
              isActive={true}
              isMagazineViewOpen={isMagazine}
              chatHistories={new Map()}
              onUpdateChatHistories={vi.fn()}
              onAddToStack={vi.fn()}
            />
          </>
        );
      };

      // (a) Deep Cuts panel mode: 0 -> 1 click pin -> 1 click unpin (no popover)
      const { unmount: unmountPanel } = render(<Harness isMagazine={false} initialPins={[]} />);
      const panelPinBtn = screen.getAllByTestId('card-pin-btn')[0];
      expect(panelPinBtn).toHaveAttribute('title', 'Pin Card');
      fireEvent.click(panelPinBtn);
      expect(screen.getByTestId('pin-order')).toHaveTextContent('artist-1');
      expect(screen.queryByTestId('pin-slot-popover')).not.toBeInTheDocument();
      expect(panelPinBtn).toHaveAttribute('title', 'Unpin Card');
      fireEvent.click(panelPinBtn);
      expect(screen.getByTestId('pin-order')).toHaveTextContent('');
      expect(screen.queryByTestId('pin-slot-popover')).not.toBeInTheDocument();
      unmountPanel();

      // (b) Zine View: 8 pins -> move #6 to #8, then #2 to #1 with zero duplicates
      const { unmount: unmountZine } = render(<Harness isMagazine={true} initialPins={ids} />);
      const card6PinBtn = within(document.querySelector('[data-node-id="artist-6"]') as HTMLElement).getByTestId('card-pin-btn');
      fireEvent.click(card6PinBtn);
      expect(screen.getByTestId('pin-slot-popover')).toBeInTheDocument();
      fireEvent.click(screen.getByTestId('pin-slot-option-8'));
      expect(screen.getByTestId('pin-order')).toHaveTextContent(
        'artist-1,artist-2,artist-3,artist-4,artist-5,artist-7,artist-8,artist-6'
      );

      // Move #2 (artist-2) to #1
      const card2PinBtn = within(document.querySelector('[data-node-id="artist-2"]') as HTMLElement).getByTestId('card-pin-btn');
      fireEvent.click(card2PinBtn);
      fireEvent.click(screen.getByTestId('pin-slot-option-1'));
      const resultOrder = screen.getByTestId('pin-order').textContent!.split(',');
      expect(resultOrder).toEqual([
        'artist-2',
        'artist-1',
        'artist-3',
        'artist-4',
        'artist-5',
        'artist-7',
        'artist-8',
        'artist-6',
      ]);
      expect(new Set(resultOrder).size).toBe(8);
      expect(stopAudioSpy).not.toHaveBeenCalled();
      unmountZine();
    });
  });

  describe('Track 2: Zine Gravity Sort (Lineage & Sound)', () => {
    it('renders SORT ORDER at the very top above SCENES with Lineage & Sound directly after Default in desktop popover and mobile sheet', () => {
      const baseProps = {
        scenes: [
          { sceneKey: 'scene-1', label: 'Scene 1', count: 3 },
          { sceneKey: 'scene-2', label: 'Scene 2', count: 2 },
        ],
        overlaps: [],
        totalCount: 5,
        bridgesCount: 0,
        selectedScope: 'all',
        onSelectScope: vi.fn(),
        typeFilter: 'all' as const,
        onSelectTypeFilter: vi.fn(),
        typeCounts: { all: 5, artists: 4, labels: 1 },
        showTypeFilter: true,
        sortBy: 'lineage' as const,
        onSelectSort: vi.fn(),
        showLineageSort: true,
        showSoundSort: true,
        onReset: vi.fn(),
        isOpen: true,
        onOpenChange: vi.fn(),
      };

      const { rerender } = render(<ZineViewMenu {...baseProps} isMobile={false} />);
      expect(screen.getByTestId('zine-view-menu-trigger')).toHaveTextContent('Lineage');
      const desktopPopover = screen.getByTestId('zine-view-menu-popover');
      const sortHeading = within(desktopPopover).getByText('Sort Order');
      const scenesHeading = within(desktopPopover).getByText('Scenes');
      expect(
        Boolean(sortHeading.compareDocumentPosition(scenesHeading) & globalThis.Node.DOCUMENT_POSITION_FOLLOWING)
      ).toBe(true);
      const desktopSortLabels = Array.from(
        desktopPopover.querySelectorAll('[data-testid^="zine-sort-option-"]')
      ).map((el) => el.textContent?.replace('check', '').trim());
      expect(desktopSortLabels).toEqual([
        'Default',
        'Lineage (Closest)',
        'Sound (Closest)',
        'A–Z',
        'Z–A',
      ]);

      rerender(<ZineViewMenu {...baseProps} isMobile={true} sortBy="sound" />);
      expect(screen.getByTestId('zine-view-menu-trigger-mobile')).toHaveTextContent('Sound');
      const mobileSheet = screen.getByTestId('zine-view-menu-sheet');
      const mobileSortHeading = within(mobileSheet).getByText('Sort Order');
      const mobileScenesHeading = within(mobileSheet).getByText('Scenes');
      expect(
        Boolean(mobileSortHeading.compareDocumentPosition(mobileScenesHeading) & globalThis.Node.DOCUMENT_POSITION_FOLLOWING)
      ).toBe(true);
      const mobileLineage = screen.getByTestId('zine-sort-option-lineage');
      expect(mobileLineage.className).toContain('min-h-[44px]');
      expect(screen.getByTestId('zine-sort-option-sound').className).toContain('min-h-[44px]');

      rerender(
        <ZineViewMenu
          {...baseProps}
          isMobile={false}
          sortBy="default"
          showLineageSort={false}
          showSoundSort={false}
        />
      );
      expect(screen.queryByTestId('zine-sort-option-lineage')).not.toBeInTheDocument();
      expect(screen.queryByTestId('zine-sort-option-sound')).not.toBeInTheDocument();
    });

    it('sorts Zine cards descending by displayed Lineage & Sound (honoring overrides, pinned-first order, A-Z tie-breaker, bottom buckets, and Labels auto-reset)', () => {
      const rootA: Node = { id: 'root-a', canonicalId: 'root-a', label: 'Root A', type: 'artist', group: 1, isSeed: true };
      const rootB: Node = { id: 'root-b', canonicalId: 'root-b', label: 'Root B', type: 'artist', group: 1, isSeed: true };
      const alphaNearA: Node = { id: 'alpha-near-a', canonicalId: 'alpha-near-a', label: 'Alpha', type: 'artist', group: 1 };
      const zetaNearB: Node = { id: 'zeta-near-b', canonicalId: 'zeta-near-b', label: 'Zeta', type: 'artist', group: 1 };
      const midA: Node = { id: 'mid-a', canonicalId: 'mid-a', label: 'Mid A', type: 'artist', group: 1 };
      const midB: Node = { id: 'mid-b', canonicalId: 'mid-b', label: 'Mid B', type: 'artist', group: 1 };
      const unscoredArtist: Node = { id: 'no-sound', canonicalId: 'no-sound', label: 'No Sound', type: 'artist', group: 1 };
      const labelNode: Node = { id: 'dischord', canonicalId: 'dischord', label: 'Dischord', type: 'label', group: 2 };

      const activeNodes: Node[] = [
        labelNode,
        unscoredArtist,
        midB,
        midA,
        zetaNearB,
        alphaNearA,
        rootB,
        rootA,
      ];

      // Multi-root graph so every artist has a displayed root; override zetaNearB to compare against rootB (direct 0.95) vs rootA (far 0.30)
      const graphData: GraphData = {
        nodes: activeNodes,
        links: [
          { source: 'root-a', target: 'alpha-near-a', value: 1, weight: 0.92 },
          { source: 'root-a', target: 'mid-a', value: 1, weight: 0.65 },
          { source: 'root-a', target: 'mid-b', value: 1, weight: 0.65 },
          { source: 'root-a', target: 'no-sound', value: 1, weight: 0.5 },
          { source: 'root-b', target: 'zeta-near-b', value: 1, weight: 0.95 },
          { source: 'root-a', target: 'zeta-near-b', value: 1, weight: 0.3 },
        ],
      };

      const detailsCache = new Map<string, NodeDetails>([
        ['root-a', makeArtistDetails('Root A', makeSonicDna({ aggression: 8, drive: 8, melody: 5, atmosphere: 3, experimentation: 4, electronic: 1 }))],
        ['root-b', makeArtistDetails('Root B', makeSonicDna({ aggression: 2, drive: 2, melody: 9, atmosphere: 9, experimentation: 6, electronic: 8 }))],
        // Alpha matches Root A tightly
        ['alpha-near-a', makeArtistDetails('Alpha', makeSonicDna({ aggression: 8, drive: 8, melody: 5, atmosphere: 3, experimentation: 4, electronic: 1 }))],
        // Zeta matches Root B tightly (far from Root A)
        ['zeta-near-b', makeArtistDetails('Zeta', makeSonicDna({ aggression: 2, drive: 2, melody: 9, atmosphere: 9, experimentation: 6, electronic: 8 }))],
        // Mid A & Mid B have IDENTICAL lineage & sound to test A-Z tie-breaker
        ['mid-a', makeArtistDetails('Mid A', makeSonicDna({ aggression: 6, drive: 6, melody: 5, atmosphere: 5, experimentation: 4, electronic: 2 }))],
        ['mid-b', makeArtistDetails('Mid B', makeSonicDna({ aggression: 6, drive: 6, melody: 5, atmosphere: 5, experimentation: 4, electronic: 2 }))],
        // No Sound lacks sonicDna
        ['no-sound', makeArtistDetails('No Sound', undefined)],
        ['dischord', makeLabelDetails('Dischord')],
      ]);

      // Pin mid-b as #1 and no-sound as #2 to verify exact pin order stays locked on top!
      const pinnedNodes = new Set<string>(['mid-b', 'no-sound']);

      const getCardOrder = () =>
        Array.from(screen.getByTestId('deep-cut-cards-container').querySelectorAll('[data-node-id]'))
          .map((el) => el.getAttribute('data-node-id'));

      render(
        <DetailsPanel
          selectedNode={rootA}
          activeNodes={activeNodes}
          detailsCache={detailsCache}
          loadingNodeIds={new Set()}
          onTogglePinNode={vi.fn()}
          pinnedNodes={pinnedNodes}
          onRefreshNode={vi.fn()}
          error={null}
          systemError={null}
          graphData={graphData}
          libraryArtists={[]}
          seedArtists={['Root A', 'Root B']}
          onAddArtist={vi.fn()}
          isCollapsed={false}
          onToggleCollapse={vi.fn()}
          isSmallScreen={false}
          onNodeClick={vi.fn()}
          onNavigate={vi.fn()}
          isGlobalLoading={false}
          unreadCount={0}
          isActive={true}
          isMagazineViewOpen={true}
          chatHistories={new Map()}
          onUpdateChatHistories={vi.fn()}
          onAddToStack={vi.fn()}
          gravityRootOverrides={{ 'zeta-near-b': 'root-b' }}
          onSelectGravityRootOverride={vi.fn()}
        />
      );

      // Sort by Lineage (Closest)
      fireEvent.click(screen.getByTestId('zine-view-menu-trigger'));
      fireEvent.click(screen.getByTestId('zine-sort-option-lineage'));
      const lineageOrder = getCardOrder();
      // Pinned #1 (mid-b), #2 (no-sound) locked on top
      expect(lineageOrder.slice(0, 2)).toEqual(['mid-b', 'no-sound']);
      // zeta-near-b uses override root-b (0.95) so it beats alpha-near-a (0.92), which beats mid-a (0.65)
      expect(lineageOrder.indexOf('zeta-near-b')).toBeLessThan(lineageOrder.indexOf('alpha-near-a'));
      expect(lineageOrder.indexOf('alpha-near-a')).toBeLessThan(lineageOrder.indexOf('mid-a'));
      // Label always at bottom
      expect(lineageOrder[lineageOrder.length - 1]).toBe('dischord');

      // Sort by Sound (Closest)
      fireEvent.click(screen.getByTestId('zine-view-menu-trigger'));
      fireEvent.click(screen.getByTestId('zine-sort-option-sound'));
      const soundOrder = getCardOrder();
      expect(soundOrder.slice(0, 2)).toEqual(['mid-b', 'no-sound']);
      // Zeta & Alpha both have Sound 5/5 (rmsDiff 0), Zeta wins secondary Lineage tie-breaker (0.95 vs 0.92), both precede mid-a
      expect(soundOrder.indexOf('zeta-near-b')).toBeLessThan(soundOrder.indexOf('alpha-near-a'));
      expect(soundOrder.indexOf('alpha-near-a')).toBeLessThan(soundOrder.indexOf('mid-a'));
      expect(soundOrder[soundOrder.length - 1]).toBe('dischord');

      // Selecting Type: Labels auto-resets sort back to Default and hides Gravity sort options
      fireEvent.click(screen.getByTestId('zine-view-menu-trigger'));
      fireEvent.click(screen.getByTestId('zine-type-filter-option-label'));
      expect(getCardOrder()).toEqual(['dischord']);
      fireEvent.click(screen.getByTestId('zine-view-menu-trigger'));
      expect(screen.queryByTestId('zine-sort-option-lineage')).not.toBeInTheDocument();
      expect(screen.queryByTestId('zine-sort-option-sound')).not.toBeInTheDocument();
      expect(screen.getByTestId('zine-sort-option-default')).toHaveAttribute('aria-selected', 'true');
      expect(stopAudioSpy).not.toHaveBeenCalled();
    });

    it('settles single-root Root Artist below unscored artists and above Labels during Gravity sort', () => {
      const root: Node = { id: 'sole-root', canonicalId: 'sole-root', label: 'Sole Root', type: 'artist', group: 1, isSeed: true };
      const linked: Node = { id: 'linked-artist', canonicalId: 'linked-artist', label: 'Linked Artist', type: 'artist', group: 1 };
      const unlinked: Node = { id: 'unlinked-artist', canonicalId: 'unlinked-artist', label: 'Unlinked Artist', type: 'artist', group: 1 };
      const labelNode: Node = { id: 'touch-and-go', canonicalId: 'touch-and-go', label: 'Touch and Go', type: 'label', group: 2 };
      const activeNodes = [labelNode, root, unlinked, linked];
      const graphData: GraphData = {
        nodes: activeNodes,
        links: [{ source: 'sole-root', target: 'linked-artist', value: 1, weight: 0.9 }],
      };
      const detailsCache = new Map<string, NodeDetails>([
        ['sole-root', makeArtistDetails('Sole Root', makeSonicDna())],
        ['linked-artist', makeArtistDetails('Linked Artist', makeSonicDna())],
        ['unlinked-artist', makeArtistDetails('Unlinked Artist', undefined)],
        ['touch-and-go', makeLabelDetails('Touch and Go')],
      ]);

      render(
        <DetailsPanel
          selectedNode={root}
          activeNodes={activeNodes}
          detailsCache={detailsCache}
          loadingNodeIds={new Set()}
          onTogglePinNode={vi.fn()}
          pinnedNodes={new Set()}
          onRefreshNode={vi.fn()}
          error={null}
          systemError={null}
          graphData={graphData}
          libraryArtists={[]}
          seedArtists={['Sole Root']}
          onAddArtist={vi.fn()}
          isCollapsed={false}
          onToggleCollapse={vi.fn()}
          isSmallScreen={false}
          onNodeClick={vi.fn()}
          onNavigate={vi.fn()}
          isGlobalLoading={false}
          unreadCount={0}
          isActive={true}
          isMagazineViewOpen={true}
          chatHistories={new Map()}
          onUpdateChatHistories={vi.fn()}
          onAddToStack={vi.fn()}
        />
      );

      fireEvent.click(screen.getByTestId('zine-view-menu-trigger'));
      fireEvent.click(screen.getByTestId('zine-sort-option-lineage'));
      const order = Array.from(
        screen.getByTestId('deep-cut-cards-container').querySelectorAll('[data-node-id]')
      ).map((el) => el.getAttribute('data-node-id'));
      expect(order).toEqual(['linked-artist', 'unlinked-artist', 'sole-root', 'touch-and-go']);
    });
  });

  describe('Track 3: Balanced Dashboard Card Proportions & /design Zero Em-Dash Check', () => {
    it('applies Option A balanced card proportions, !px-1.5 metric pills, CreateProjectCard parity, and TrashPage xl:grid-cols-4', () => {
      const project = makeProject({ name: 'Balanced Vinyl Card' });
      const { container } = render(
        <>
          <DashboardProjectCard
            project={project}
            onSelectProject={vi.fn()}
            activeMenuId={null}
            setActiveMenuId={vi.fn()}
            handleRenameClick={vi.fn()}
            setProjectToDelete={vi.fn()}
          />
          <CreateProjectCard onCreateProject={vi.fn()} />
          <ProjectCardMetricRows
            sceneCount={2}
            rootArtistsCount={1}
            recommendedCount={12}
            labelCount={3}
            deepCutsCount={4}
            showResults={true}
          />
        </>
      );

      const cardRoot = screen.getByRole('heading', { name: 'Balanced Vinyl Card' }).closest('.group.relative.border');
      expect(cardRoot!.className).toContain('md:w-[276px]');
      expect(cardRoot!.className).toContain('md:h-[220px]');
      expect(cardRoot!.className).toContain('h-[212px]');
      expect(cardRoot!.className).toContain('p-4');

      const createBtn = screen.getByTestId('create-project-card');
      expect(createBtn.className).toContain('h-[236px]');
      expect(createBtn.className).toContain('md:h-[244px]');
      expect(createBtn.className).toContain('md:w-[300px]');

      const metricBlocks = screen.getAllByTestId('project-card-metric-rows');
      expect(metricBlocks.length).toBeGreaterThanOrEqual(2);
      const standaloneMetric = metricBlocks[metricBlocks.length - 1];
      expect(standaloneMetric.textContent).toMatch(/2\s*SCENES/);
      expect(standaloneMetric.textContent).toMatch(/1\s*ROOT/);
      expect(standaloneMetric.textContent).toMatch(/12\s*ARTISTS/);
      expect(standaloneMetric.textContent).toMatch(/3\s*LABELS/);
      expect(standaloneMetric.textContent).toMatch(/4\s*DEEP CUTS/);
      expect(standaloneMetric.querySelectorAll('.rounded-full').length).toBe(0);
      expect(container).toBeTruthy();

      const trashed = makeProject({ id: 'trashed-1', name: 'Trashed Card', status: 'trashed' });
      render(
        <TrashPage
          user={null}
          projects={[trashed]}
          onNavigate={vi.fn()}
          isActive={true}
          onLogout={vi.fn()}
          onDeleteAccount={vi.fn()}
          isProfileOpen={false}
          setIsProfileOpen={vi.fn()}
          isDeleteAccountModalOpen={false}
          setIsDeleteAccountModalOpen={vi.fn()}
          isMenuOpen={false}
          setIsMenuOpen={vi.fn()}
        />
      );
      const trashGrid = screen.getByRole('heading', { name: 'Trashed Card' }).closest('.group.relative.border')!.parentElement;
      expect(trashGrid!.className).toContain('xl:grid-cols-4');
      expect(trashGrid!.className).toContain('gap-4');
      expect(trashGrid!.className).toContain('w-full md:w-fit');
    });

    it('keeps Dashboard crates capped at xl:grid-cols-3 and zero em-dashes in DesignSystem.tsx', () => {
      const dashSrc = fs.readFileSync(path.resolve(__dirname, '../components/Dashboard.tsx'), 'utf-8');
      expect(dashSrc).toContain('grid-cols-1 md:grid-cols-2 xl:grid-cols-3');
      expect(dashSrc).not.toContain('2xl:grid-cols-4');

      const dsSrc = fs.readFileSync(path.resolve(__dirname, '../components/DesignSystem.tsx'), 'utf-8');
      const cardsStart = dsSrc.indexOf('<section id="cards-crates">');
      const cardsEnd = dsSrc.indexOf('<section id="contextual-indicators">');
      const cardsSlice = dsSrc.slice(cardsStart, cardsEnd);
      expect(cardsSlice).not.toContain('\u2014');

      const zineMenuStart = dsSrc.indexOf('Sectioned Toolbar Popover &amp; Audio-Safe Sheet');
      const zineMenuEnd = dsSrc.indexOf('<section id="form-controls">');
      const zineMenuSlice = dsSrc.slice(zineMenuStart, zineMenuEnd);
      expect(zineMenuSlice).not.toContain('\u2014');

      const gravityStart = dsSrc.indexOf('<section id="taste-compatibility">');
      const gravityEnd = dsSrc.indexOf('<section id="telemetry-blocks">');
      const gravitySlice = dsSrc.slice(gravityStart, gravityEnd);
      expect(gravitySlice).not.toContain('\u2014');

      expect(dsSrc).toContain('PinSlotPopover');
      expect(dsSrc).toContain('Lineage (Closest)');
      expect(dsSrc).toContain('Sound (Closest)');
      expect(dsSrc).toContain('md:w-[276px]');
    });
  });
});
