import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom';
import GraphPage from '../components/GraphPage';
import MusicGraph, { computeCameraFraming, buildVisibleNavigableDeck } from '../components/MusicGraph';
import { DetailsPanel } from '../components/DetailsPanel';
import { createEmptyProjectScene } from '../shared/multiSceneUtils';
import type { Node, GraphData, ProjectScene } from '../types';

vi.mock('firebase/firestore', async (importOriginal) => {
  const actual: any = await importOriginal();
  return {
    ...actual,
    collection: vi.fn((_db, ...segments) => ({ path: segments.join('/') })),
    doc: vi.fn((_db, ...segments) => ({ path: segments.join('/') })),
    getDocs: vi.fn(async () => ({ docs: [] })),
    getDoc: vi.fn(async () => ({ exists: () => false, data: () => ({}) })),
    setDoc: vi.fn(),
    updateDoc: vi.fn(),
    serverTimestamp: vi.fn(),
    increment: vi.fn(),
    query: vi.fn((ref) => ref),
    where: vi.fn(),
    limit: vi.fn(),
    documentId: vi.fn(() => '__name__'),
  };
});

vi.mock('firebase/functions', () => ({
  getFunctions: vi.fn(),
  httpsCallable: vi.fn(),
}));

vi.mock('../services/firebaseConfig', () => ({
  functions: {},
  db: {},
  auth: {},
}));

const makeNode = (id: string, label: string, sceneId: string, type: Node['type'] = 'artist', isSeed = false, x = 1000, y = 1000): Node => ({
  id: `${sceneId}::${id}`,
  canonicalId: id,
  sceneId,
  sceneIndex: sceneId === 'scene-1' ? 0 : sceneId === 'scene-2' ? 1 : 2,
  label,
  type,
  isSeed,
  isSceneSeed: isSeed,
  group: isSeed ? 1 : 2,
  x,
  y,
});

const allTrueFilters = {
  seed: true,
  recommended: true,
  label: true,
  genre: true,
  country: true,
  founded: true,
};

const legendConfig = {
  seed: { label: 'Root', shape: <span /> },
  recommended: { label: 'Artist', shape: <span /> },
  label: { label: 'Label', shape: <span /> },
  genre: { label: 'Genre', shape: <span /> },
  country: { label: 'Origin', shape: <span /> },
  founded: { label: 'Founded', shape: <span /> },
};

const buildMultiSceneFixture = () => {
  const n1 = makeNode('madball-us', 'Madball', 'scene-1', 'artist', true, 1000, 1000);
  const n2 = makeNode('sick-of-it-all-us', 'Sick Of It All', 'scene-1', 'artist', false, 1120, 1040);
  const n3 = makeNode('roadrunner-records', 'Roadrunner Records', 'scene-1', 'label', false, 960, 1100);
  const n4 = makeNode('radiohead-gb', 'Radiohead', 'scene-2', 'artist', true, 2050, 1000);
  const n5 = makeNode('blur-gb', 'Blur', 'scene-2', 'artist', false, 2150, 1050);

  const scenes: ProjectScene[] = [
    {
      ...createEmptyProjectScene(0),
      id: 'scene-1',
      sceneId: 'scene-1',
      customName: 'NYCHC',
      seedArtists: 'Madball',
      curatedSeedArtists: 'Madball',
      status: 'completed',
      graphData: { nodes: [n1, n2, n3], links: [] },
    },
    {
      ...createEmptyProjectScene(1),
      id: 'scene-2',
      sceneId: 'scene-2',
      customName: 'Bridge Scene 1',
      seedArtists: 'Madball::Radiohead',
      curatedSeedArtists: 'Madball::Radiohead',
      status: 'completed',
      graphData: { nodes: [makeNode('madball-us', 'Madball', 'scene-2', 'artist', true, 2000, 1000), n4], links: [] },
    },
    {
      ...createEmptyProjectScene(2),
      id: 'scene-3',
      sceneId: 'scene-3',
      customName: 'Brit Indie',
      seedArtists: 'Radiohead',
      curatedSeedArtists: 'Radiohead',
      status: 'completed',
      graphData: { nodes: [n5], links: [] },
    },
  ];

  const data: GraphData = { nodes: [n1, n2, n3, n4, n5], links: [] };
  return { scenes, data, activeNodes: [n1, n2, n3, n4, n5], n1, n2, n3, n4, n5 };
};

const baseGraphPageProps: any = {
  data: { nodes: [], links: [] },
  baseGraph: null,
  libraryArtists: [{ name: 'Madball', playCount: 10, dateAdded: new Date() }],
  seedArtists: 'Madball',
  onRegenerate: vi.fn(),
  isLoading: false,
  onCancelGeneration: vi.fn(),
  onFileUpload: vi.fn(),
  onNodeClick: vi.fn(),
  selectedNode: null,
  peekedNode: null,
  activeNodes: [],
  detailsCache: new Map(),
  onUpdateDetailsCache: vi.fn(),
  loadingNodeIds: new Set(),
  onTogglePinNode: vi.fn(),
  pinnedNodes: new Set(),
  onRefreshNode: vi.fn(),
  detailsError: null,
  systemError: null,
  onLogoClick: vi.fn(),
  onNavigate: vi.fn(),
  onClearLibrary: vi.fn(),
  onClearZcene: vi.fn(),
  isActive: true,
  chatHistories: new Map(),
  onUpdateChatHistories: vi.fn(),
  onShowToast: vi.fn(),
  onRefreshUI: vi.fn(),
  onAddToStack: vi.fn(),
  stackCount: 0,
  lastViewedStackCount: 0,
  onUpdateLastViewedStackCount: vi.fn(),
  discoveryFilters: {
    minYear: 1965,
    maxYear: 2026,
    originCountries: [],
    originMode: 'include',
    genres: [],
    labels: [],
  },
  onUpdateDiscoveryFilters: vi.fn(),
  isMagazineViewOpen: false,
  onUpdateIsMagazineViewOpen: vi.fn(),
  user: { uid: 'test-user' },
  profile: { tokenBalance: 50 },
  onUpdateProfile: vi.fn(),
  isAuthInitialized: true,
  onLogin: vi.fn(),
  onLogout: vi.fn(),
  isProfileOpen: false,
  setIsProfileOpen: vi.fn(),
  isDeleteAccountModalOpen: false,
  setIsDeleteAccountModalOpen: vi.fn(),
  isStackDialogOpen: false,
  setIsStackDialogOpen: vi.fn(),
  isMenuOpen: false,
  setIsMenuOpen: vi.fn(),
  isPassiveSelection: true,
  projectStatus: 'completed',
  projectId: 'proj-v49-3',
};

describe('V49.3 Multi-Scene Navigation, Collapsed Rails & Unified Scene Cards', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1280 });
    Object.defineProperty(window, 'innerHeight', { writable: true, configurable: true, value: 800 });
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: query.includes('min-width: 768px'),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });

    global.ResizeObserver = class {
      private cb: ResizeObserverCallback;
      constructor(cb: ResizeObserverCallback) {
        this.cb = cb;
      }
      observe(target: Element) {
        this.cb(
          [
            {
              target,
              contentRect: {
                width: window.innerWidth,
                height: window.innerHeight,
                top: 0,
                left: 0,
                bottom: window.innerHeight,
                right: window.innerWidth,
                x: 0,
                y: 0,
                toJSON: () => ({}),
              },
            } as ResizeObserverEntry,
          ],
          this as any
        );
      }
      unobserve() {}
      disconnect() {}
    } as any;
  });

  describe('computeCameraFraming mobile symmetry', () => {
    it('widens paddingLeft to 56 when hasLeftMobileRail is true on mobile', () => {
      const base = computeCameraFraming({
        viewportWidth: 375,
        viewportHeight: 600,
        minX: 800,
        maxX: 1200,
        minY: 800,
        maxY: 1200,
        isSmallScreen: true,
        isCompactMode: true,
        mode: 'focus',
      });
      const withLeftRail = computeCameraFraming({
        viewportWidth: 375,
        viewportHeight: 600,
        minX: 800,
        maxX: 1200,
        minY: 800,
        maxY: 1200,
        isSmallScreen: true,
        isCompactMode: true,
        hasLeftMobileRail: true,
        mode: 'focus',
      });
      expect(withLeftRail.tx).not.toBe(base.tx);
      // Center shifts right when left padding rises from 28 to 56
      const centerXWithout = 1000 * base.k + base.tx;
      const centerXWith = 1000 * withLeftRail.k + withLeftRail.tx;
      expect(centerXWith).toBeGreaterThan(centerXWithout);
    });
  });

  describe('buildVisibleNavigableDeck helper', () => {
    it('orders pinned first, then artists before labels, and skips dimmed/filtered nodes', () => {
      const { n1, n2, n3, n4, n5 } = buildMultiSceneFixture();
      const deck = buildVisibleNavigableDeck({
        activeNodes: [n3, n2, n1, n4, n5],
        visibleNodes: [n1, n2, n3, n4, n5],
        pinnedNodes: new Set([n2.id]),
        activeSceneId: 'scene-1',
        dimmedSceneIdsSet: new Set(['scene-2']),
        dimmedDuplicateNodeIdsSet: new Set(),
        activeFilters: { ...allTrueFilters, label: false },
        seedArtists: ['Madball', 'Radiohead'],
      });
      expect(deck.map((n) => n.canonicalId)).toEqual(['sick-of-it-all-us', 'madball-us']);
    });
  });

  describe('Desktop Collapsed Left Rail (ROOTS)', () => {
    it('removes Library button and gates numbered scene triggers on >= 2 curated scenes', () => {
      const { scenes, data, activeNodes, n1 } = buildMultiSceneFixture();
      const { rerender } = render(
        <GraphPage
          {...baseGraphPageProps}
          data={{ nodes: [n1], links: [] }}
          activeNodes={[n1]}
          scenes={[scenes[0]]}
          activeSceneId="scene-1"
          selectedNode={n1}
        />
      );

      // Collapsed left rail present without Library / Import Library buttons
      const leftRail = screen.getByTestId('roots-collapsed-rail');
      expect(leftRail).toBeInTheDocument();
      expect(screen.queryByTitle('Library')).not.toBeInTheDocument();
      expect(screen.queryByTitle('Import Library')).not.toBeInTheDocument();
      expect(screen.queryByTestId('roots-collapsed-scene-scene-1')).not.toBeInTheDocument();

      // Multi-scene curated project shows uniform numbered scene triggers 1, 2, 3
      const onSelectScene = vi.fn();
      rerender(
        <GraphPage
          {...baseGraphPageProps}
          data={data}
          activeNodes={activeNodes}
          scenes={scenes}
          activeSceneId="scene-1"
          onSelectScene={onSelectScene}
          selectedNode={n1}
        />
      );

      const btn1 = screen.getByTestId('roots-collapsed-scene-scene-1');
      const btn2 = screen.getByTestId('roots-collapsed-scene-scene-2');
      const btn3 = screen.getByTestId('roots-collapsed-scene-scene-3');
      expect(btn1).toHaveTextContent('1');
      expect(btn2).toHaveTextContent('2');
      expect(btn3).toHaveTextContent('3');
      expect(btn2.className).not.toContain('border-dashed');

      // Portaled tooltip shows scene name on hover
      fireEvent.mouseEnter(btn2.parentElement!);
      expect(screen.getByRole('tooltip')).toHaveTextContent('Bridge Scene 1');
      fireEvent.mouseLeave(btn2.parentElement!);

      // Clicking jumps camera & selects scene WITHOUT expanding ROOTS
      fireEvent.click(btn2);
      expect(onSelectScene).toHaveBeenCalledWith('scene-2');
      expect(btn2.getAttribute('data-focused')).toBe('true');
      expect(screen.getByTestId('roots-collapsed-rail')).toBeInTheDocument();
    });
  });

  describe('Desktop Collapsed Right Rail (DEEP CUTS)', () => {
    it('supports Option A passive rest (first > activates index 0) and keeps DEEP CUTS collapsed', () => {
      const { scenes, data, activeNodes, n1, n2 } = buildMultiSceneFixture();
      const onNodeClick = vi.fn();

      const { rerender } = render(
        <GraphPage
          {...baseGraphPageProps}
          data={data}
          activeNodes={activeNodes}
          scenes={scenes}
          activeSceneId="scene-1"
          selectedNode={n1}
          isPassiveSelection={true}
          onNodeClick={onNodeClick}
        />
      );

      // Collapse right panel manually first (since selectedNode opened it on mount)
      fireEvent.click(screen.getByTitle('Collapse Deep Cuts'));
      expect(screen.getByTestId('deep-cuts-collapsed-rail')).toBeInTheDocument();

      const prevBtn = screen.getByTestId('deep-cuts-collapsed-prev');
      const nextBtn = screen.getByTestId('deep-cuts-collapsed-next');
      expect(prevBtn).toBeDisabled();
      expect(nextBtn).not.toBeDisabled();
      expect(nextBtn.getAttribute('aria-label')).toContain('Madball');

      // First > click in passive rest state activates index 0 (Madball) and keeps rail collapsed
      fireEvent.click(nextBtn);
      expect(onNodeClick).toHaveBeenCalledWith(expect.objectContaining({ canonicalId: 'madball-us' }), true);

      // Simulate App.tsx updating selectedNode & isPassiveSelection=false
      rerender(
        <GraphPage
          {...baseGraphPageProps}
          data={data}
          activeNodes={activeNodes}
          scenes={scenes}
          activeSceneId="scene-1"
          selectedNode={n1}
          isPassiveSelection={false}
          onNodeClick={onNodeClick}
        />
      );
      expect(screen.getByTestId('deep-cuts-collapsed-rail')).toBeInTheDocument();

      // Next > advances to Sick Of It All
      fireEvent.click(screen.getByTestId('deep-cuts-collapsed-next'));
      expect(onNodeClick).toHaveBeenLastCalledWith(expect.objectContaining({ canonicalId: 'sick-of-it-all-us' }), true);

      rerender(
        <GraphPage
          {...baseGraphPageProps}
          data={data}
          activeNodes={activeNodes}
          scenes={scenes}
          activeSceneId="scene-1"
          selectedNode={n2}
          isPassiveSelection={false}
          onNodeClick={onNodeClick}
        />
      );
      expect(screen.getByTestId('deep-cuts-collapsed-prev')).not.toBeDisabled();
      expect(screen.getByTestId('deep-cuts-collapsed-rail')).toBeInTheDocument();
    });

    it('hides right-rail stepping arrows when loading or errored', () => {
      const { data, activeNodes, n1 } = buildMultiSceneFixture();
      const { rerender } = render(
        <DetailsPanel
          selectedNode={n1}
          activeNodes={activeNodes}
          detailsCache={new Map()}
          loadingNodeIds={new Set()}
          onTogglePinNode={vi.fn()}
          pinnedNodes={new Set()}
          onRefreshNode={vi.fn()}
          error={null}
          systemError="Boom"
          graphData={data}
          libraryArtists={[]}
          seedArtists={['Madball']}
          onAddArtist={vi.fn()}
          isCollapsed={true}
          onToggleCollapse={vi.fn()}
          isSmallScreen={false}
          onNodeClick={vi.fn()}
          onNavigate={vi.fn() as any}
          isGlobalLoading={false}
          onCancelGlobalLoading={vi.fn()}
          unreadCount={0}
          isActive={true}
          isMagazineViewOpen={false}
          onMagazineViewToggle={vi.fn()}
          chatHistories={new Map()}
          onUpdateChatHistories={vi.fn()}
          onAddToStack={vi.fn()}
        />
      );
      expect(screen.queryByTestId('deep-cuts-collapsed-prev')).not.toBeInTheDocument();
      expect(screen.queryByTestId('deep-cuts-collapsed-next')).not.toBeInTheDocument();

      rerender(
        <DetailsPanel
          selectedNode={n1}
          activeNodes={activeNodes}
          detailsCache={new Map()}
          loadingNodeIds={new Set()}
          onTogglePinNode={vi.fn()}
          pinnedNodes={new Set()}
          onRefreshNode={vi.fn()}
          error={null}
          systemError={null}
          graphData={data}
          libraryArtists={[]}
          seedArtists={['Madball']}
          onAddArtist={vi.fn()}
          isCollapsed={true}
          onToggleCollapse={vi.fn()}
          isSmallScreen={false}
          onNodeClick={vi.fn()}
          onNavigate={vi.fn() as any}
          isGlobalLoading={true}
          onCancelGlobalLoading={vi.fn()}
          unreadCount={0}
          isActive={true}
          isMagazineViewOpen={false}
          onMagazineViewToggle={vi.fn()}
          chatHistories={new Map()}
          onUpdateChatHistories={vi.fn()}
          onAddToStack={vi.fn()}
        />
      );
      expect(screen.queryByTestId('deep-cuts-collapsed-prev')).not.toBeInTheDocument();
      expect(screen.queryByTestId('deep-cuts-collapsed-next')).not.toBeInTheDocument();
    });
  });

  describe('Mobile Canvas Scene-Jump Stack & Desktop Compact Exclusion', () => {
    it('renders uniform scene-jump stack above Filter on multi-scene mobile, hides when Filter opens, and never renders on desktop', () => {
      const { scenes, data, activeNodes } = buildMultiSceneFixture();
      const onJumpToScene = vi.fn();

      const { rerender } = render(
        <MusicGraph
          data={data}
          libraryArtists={[]}
          seedArtists={['Madball', 'Radiohead']}
          activeNodes={activeNodes}
          pinnedNodes={new Set()}
          onNodeClick={vi.fn()}
          selectedNode={null}
          isSmallScreen={false}
          activeFilters={allTrueFilters}
          searchQuery=""
          setSearchQuery={vi.fn()}
          toggleFilter={vi.fn()}
          legendConfig={legendConfig}
          legendOrder={['seed', 'recommended', 'label', 'genre', 'country', 'founded']}
          scenes={scenes}
          activeSceneId="scene-1"
          cameraFocusedSceneId="scene-1"
          onJumpToScene={onJumpToScene}
        />
      );

      // Never rendered on desktop
      expect(screen.queryByTestId('mobile-scene-jump-stack')).not.toBeInTheDocument();

      // Switch to mobile multi-scene
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 375 });
      Object.defineProperty(window, 'innerHeight', { writable: true, configurable: true, value: 667 });
      rerender(
        <MusicGraph
          key="mobile-multi"
          data={data}
          libraryArtists={[]}
          seedArtists={['Madball', 'Radiohead']}
          activeNodes={activeNodes}
          pinnedNodes={new Set()}
          onNodeClick={vi.fn()}
          selectedNode={null}
          isSmallScreen={true}
          activeFilters={allTrueFilters}
          searchQuery=""
          setSearchQuery={vi.fn()}
          toggleFilter={vi.fn()}
          legendConfig={legendConfig}
          legendOrder={['seed', 'recommended', 'label', 'genre', 'country', 'founded']}
          scenes={scenes}
          activeSceneId="scene-1"
          cameraFocusedSceneId="scene-2"
          onJumpToScene={onJumpToScene}
          sceneStopNumbers={{ 'scene-1': 1, 'scene-2': 2, 'scene-3': 3 }}
        />
      );

      const stack = screen.getByTestId('mobile-scene-jump-stack');
      expect(stack).toBeInTheDocument();
      expect(stack.className).toContain('mb-4');

      const jump1 = screen.getByTestId('mobile-scene-jump-scene-1');
      const jump2 = screen.getByTestId('mobile-scene-jump-scene-2');
      const jump3 = screen.getByTestId('mobile-scene-jump-scene-3');
      expect(jump2.getAttribute('data-focused')).toBe('true');
      expect(jump2.className).toContain('bg-zinc-800');
      expect(jump2.className).toContain('border-zinc-600');
      expect(jump2.className).toContain('text-primary');
      expect(jump2.className).not.toContain('border-dashed');
      expect(jump1.className).not.toContain('text-primary');

      // Clicking triggers onJumpToScene
      fireEvent.click(jump3);
      expect(onJumpToScene).toHaveBeenCalledWith('scene-3');

      // Opening Filter drawer fades stack out and makes it non-interactive
      fireEvent.click(screen.getByTestId('legend-compact-filter-button'));
      expect(stack.className).toContain('opacity-0');
      expect(stack.className).toContain('pointer-events-none');

      // Single-scene mobile hides stack completely
      rerender(
        <MusicGraph
          data={{ nodes: [activeNodes[0]], links: [] }}
          libraryArtists={[]}
          seedArtists={['Madball']}
          activeNodes={[activeNodes[0]]}
          pinnedNodes={new Set()}
          onNodeClick={vi.fn()}
          selectedNode={null}
          isSmallScreen={true}
          activeFilters={allTrueFilters}
          searchQuery=""
          setSearchQuery={vi.fn()}
          toggleFilter={vi.fn()}
          legendConfig={legendConfig}
          legendOrder={['seed', 'recommended', 'label', 'genre', 'country', 'founded']}
          scenes={[scenes[0]]}
          activeSceneId="scene-1"
          cameraFocusedSceneId="scene-1"
          onJumpToScene={onJumpToScene}
        />
      );
      expect(screen.queryByTestId('mobile-scene-jump-stack')).not.toBeInTheDocument();
    });
  });

  describe('Truthful Camera Focus on Single-Scene & Fit Reset', () => {
    it('never highlights a single-scene ROOTS card and clears multi-scene focus on Fit', async () => {
      const { scenes, data, activeNodes, n1 } = buildMultiSceneFixture();
      const { rerender } = render(
        <GraphPage
          {...baseGraphPageProps}
          data={{ nodes: [n1], links: [] }}
          activeNodes={[n1]}
          scenes={[scenes[0]]}
          activeSceneId="scene-1"
        />
      );

      // Expand left panel
      fireEvent.click(screen.getByLabelText('Expand Roots'));
      const singleCard = screen.getByTestId('scene-pill-scene-1');
      fireEvent.click(singleCard);
      expect(singleCard.getAttribute('data-camera-focused')).toBe('false');
      expect(singleCard.className).not.toContain('border-primary');
      expect(screen.getByTestId('scene-stop-badge-scene-1').className).not.toContain('text-primary');

      // Multi-scene: focus Scene 2, verify stop badge lights up without border-primary on card, then click Fit
      rerender(
        <GraphPage
          {...baseGraphPageProps}
          data={data}
          activeNodes={activeNodes}
          scenes={scenes}
          activeSceneId="scene-1"
        />
      );
      const card2 = screen.getByTestId('scene-pill-scene-2');
      fireEvent.click(card2);
      expect(card2.getAttribute('data-camera-focused')).toBe('true');
      expect(card2.className).not.toContain('border-primary');
      expect(screen.getByTestId('scene-stop-badge-scene-2').className).toContain('text-primary');

      const zoomControls = screen.getByTestId('musicgraph-zoom-controls');
      const fitBtn = zoomControls.querySelectorAll('button')[0];
      fireEvent.click(fitBtn);

      await waitFor(() => {
        expect(screen.getByTestId('scene-pill-scene-2').getAttribute('data-camera-focused')).toBe('false');
      });
      expect(screen.getByTestId('scene-stop-badge-scene-2').className).not.toContain('text-primary');
    });
  });
});
