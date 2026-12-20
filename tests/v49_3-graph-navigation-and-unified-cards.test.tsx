import React from 'react';
import fs from 'fs';
import path from 'path';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom';
import GraphPage from '../components/GraphPage';
import MusicGraph, {
  computeCameraFraming,
  computeSceneJumpDuration,
  interpolateWorldCenterZoom,
  buildVisibleNavigableDeck,
  computeDesktopTooltipPosition,
  DESKTOP_TOOLTIP_NODE_GAP,
} from '../components/MusicGraph';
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

      // Collapsed left rail present without Library / Import Library buttons, top-aligned at pt-3
      const leftRail = screen.getByTestId('roots-collapsed-rail');
      expect(leftRail).toBeInTheDocument();
      expect(leftRail.className).toContain('pt-3');
      expect(leftRail.className).toContain('pb-6');
      expect(leftRail.firstElementChild?.className).toContain('justify-start');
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

      // Clicking jumps camera & selects scene WITHOUT expanding ROOTS, flat borderless selected toggle (no bg-primary/15)
      fireEvent.click(btn2);
      expect(onSelectScene).toHaveBeenCalledWith('scene-2');
      expect(btn2.getAttribute('data-focused')).toBe('true');
      expect(btn2.className).toContain('bg-transparent');
      expect(btn2.className).toContain('text-primary');
      expect(btn2.className).not.toContain('bg-primary/15');
      expect(btn2.className).not.toContain('border-primary');
      expect(btn2.className).not.toContain('text-zinc-400');
      expect(btn2.className).not.toContain('hover:text-white');
      expect(btn2.className).not.toContain('hover:text-primary');
      expect(screen.getByTestId('roots-collapsed-rail')).toBeInTheDocument();
    });
  });

  describe('World-center camera glide interpolation & duration scaling', () => {
    it('interpolates (cx, cy) linearly with constant scale on horizontal scene pans and zero drift on zoom-ins', () => {
      // Horizontal pan with identical scale (k0 === k1 -> w0 === w1)
      const pan = interpolateWorldCenterZoom([1000, 1000, 800], [3100, 1000, 800]);
      const midPan = pan(0.5);
      expect(midPan[0]).toBeCloseTo(2050, 5);
      expect(midPan[1]).toBeCloseTo(1000, 5);
      expect(midPan[2]).toBeCloseTo(800, 5);

      // Large scale change (Fit -> Scene 1) zooms geometrically with exact linear center
      const zoomIn = interpolateWorldCenterZoom([2050, 1000, 3200], [1000, 1000, 800]);
      const midZoom = zoomIn(0.5);
      expect(midZoom[0]).toBeCloseTo(1525, 5);
      expect(midZoom[1]).toBeCloseTo(1000, 5);
      expect(midZoom[2]).toBeCloseTo(1600, 5); // sqrt(3200 * 800) = 1600
    });

    it('scales scene jump duration from 700ms (adjacent) up to 900ms (multi-hop)', () => {
      expect(computeSceneJumpDuration(0)).toBe(700);
      expect(computeSceneJumpDuration(1050)).toBe(700);
      expect(computeSceneJumpDuration(2100)).toBe(800);
      expect(computeSceneJumpDuration(3150)).toBe(900);
      expect(computeSceneJumpDuration(5000)).toBe(900);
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

      // Collapse right panel manually first (since selectedNode opened it on mount), top-aligned at pt-3
      fireEvent.click(screen.getByTitle('Collapse Deep Cuts'));
      const rightRail = screen.getByTestId('deep-cuts-collapsed-rail');
      expect(rightRail).toBeInTheDocument();
      expect(rightRail.className).toContain('pt-3');
      expect(rightRail.className).toContain('pb-6');
      expect(rightRail.firstElementChild?.className).toContain('justify-start');

      const prevBtn = screen.getByTestId('deep-cuts-collapsed-prev');
      const nextBtn = screen.getByTestId('deep-cuts-collapsed-next');
      expect(prevBtn).toBeDisabled();
      expect(nextBtn).not.toBeDisabled();
      expect(nextBtn.getAttribute('aria-label')).toContain('Madball');

      // First > click in passive rest state activates index 0 (Madball), keeps rail collapsed, and suppresses Deep Cuts Opened analytics
      fireEvent.click(nextBtn);
      expect(onNodeClick).toHaveBeenCalledWith(expect.objectContaining({ canonicalId: 'madball-us' }), true, { trackDeepCutOpen: false });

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

      // Next > advances to Sick Of It All without firing Deep Cuts Opened analytics
      fireEvent.click(screen.getByTestId('deep-cuts-collapsed-next'));
      expect(onNodeClick).toHaveBeenLastCalledWith(expect.objectContaining({ canonicalId: 'sick-of-it-all-us' }), true, { trackDeepCutOpen: false });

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

    it('keeps strict mid-deck parity when collapsing after a passive scene jump and disables next at the tail', () => {
      const { scenes, data, activeNodes, n2, n5 } = buildMultiSceneFixture();
      const onNodeClick = vi.fn();

      // Deck order (buildVisibleNavigableDeck): artists first (n1 Madball, n2 Sick Of It All, n4 Radiohead, n5 Blur), then label (n3 Roadrunner Records)
      const { rerender } = render(
        <GraphPage
          {...baseGraphPageProps}
          data={data}
          activeNodes={activeNodes}
          scenes={scenes}
          activeSceneId="scene-1"
          selectedNode={n2}
          isPassiveSelection={true}
          onNodeClick={onNodeClick}
        />
      );

      // Collapse DEEP CUTS while mid-deck passive selection is active
      fireEvent.click(screen.getByTitle('Collapse Deep Cuts'));
      const prevBtn = screen.getByTestId('deep-cuts-collapsed-prev');
      const nextBtn = screen.getByTestId('deep-cuts-collapsed-next');

      expect(prevBtn).not.toBeDisabled();
      expect(nextBtn).not.toBeDisabled();
      expect(prevBtn.getAttribute('aria-label')).toContain('Madball');
      expect(nextBtn.getAttribute('aria-label')).toContain('Radiohead');

      fireEvent.click(prevBtn);
      expect(onNodeClick).toHaveBeenLastCalledWith(expect.objectContaining({ canonicalId: 'madball-us' }), true, { trackDeepCutOpen: false });

      fireEvent.click(nextBtn);
      expect(onNodeClick).toHaveBeenLastCalledWith(expect.objectContaining({ canonicalId: 'radiohead-gb' }), true, { trackDeepCutOpen: false });

      // Last navigable node (label n3 Roadrunner Records) with passive selection keeps < enabled and disables >
      const { n3 } = buildMultiSceneFixture();
      rerender(
        <GraphPage
          {...baseGraphPageProps}
          data={data}
          activeNodes={activeNodes}
          scenes={scenes}
          activeSceneId="scene-3"
          selectedNode={n3}
          isPassiveSelection={true}
          onNodeClick={onNodeClick}
        />
      );
      expect(screen.getByTestId('deep-cuts-collapsed-prev')).not.toBeDisabled();
      expect(screen.getByTestId('deep-cuts-collapsed-next')).toBeDisabled();
      expect(screen.getByTestId('deep-cuts-collapsed-prev').getAttribute('aria-label')).toContain('Blur');
      expect(n5.canonicalId).toBe('blur-gb');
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
      expect(stack.className).toContain('gap-2');
      expect(stack.className).toContain('mb-2');
      expect(stack.className).not.toContain('gap-1.5');
      expect(stack.className).not.toContain('mb-4');
      const mobileZoomControls = screen.getByTestId('musicgraph-zoom-controls');
      expect(mobileZoomControls.className).toContain('gap-2');
      expect(mobileZoomControls.className).not.toContain('gap-3');

      const jump1 = screen.getByTestId('mobile-scene-jump-scene-1');
      const jump2 = screen.getByTestId('mobile-scene-jump-scene-2');
      const jump3 = screen.getByTestId('mobile-scene-jump-scene-3');
      expect(jump2.getAttribute('data-focused')).toBe('true');
      expect(jump2.className).toContain('bg-zinc-900/95');
      expect(jump2.className).toContain('border-zinc-700');
      expect(jump2.className).toContain('text-primary');
      expect(jump2.className).not.toContain('bg-zinc-800');
      expect(jump2.className).not.toContain('border-zinc-600');
      expect(jump2.className).not.toContain('text-zinc-400');
      expect(jump2.className).not.toContain('hover:text-white');
      expect(jump2.className).not.toContain('hover:text-primary');
      expect(jump2.className).not.toContain('border-dashed');
      expect(jump1.className).toContain('bg-zinc-900/95');
      expect(jump1.className).toContain('border-zinc-700');
      expect(jump1.className).toContain('text-zinc-400');
      expect(jump1.className).toContain('hover:text-white');
      expect(jump1.className).not.toContain('text-primary');

      // Clicking triggers onJumpToScene
      fireEvent.click(jump3);
      expect(onJumpToScene).toHaveBeenCalledWith('scene-3');

      // Opening Filter drawer switches Filter button to exclusive active token and fades stack out
      const filterBtn = screen.getByTestId('legend-compact-filter-button');
      fireEvent.click(filterBtn);
      expect(filterBtn.className).toContain('bg-zinc-800');
      expect(filterBtn.className).toContain('border-zinc-600');
      expect(filterBtn.className).toContain('text-white');
      expect(filterBtn.className).not.toContain('bg-zinc-900/95');
      expect(filterBtn.className).not.toContain('text-zinc-400');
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

    it('updates mobile scene-jump highlight across custom Bridge Scene IDs and Core Scenes when stepping via snippet > and persists after dismiss', async () => {
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 375 });
      Object.defineProperty(window, 'innerHeight', { writable: true, configurable: true, value: 667 });

      const s1Node = makeNode('madball-us', 'Madball', 'scene-1', 'artist', true, 1000, 1000);
      const s2Node = {
        ...makeNode('radiohead-gb', 'Radiohead', 'crossover-bridge-1', 'artist', true, 2000, 1000),
        sceneIndex: 1,
      };
      const s3Node = makeNode('blur-gb', 'Blur', 'scene-3', 'artist', false, 3000, 1000);
      const scenes: ProjectScene[] = [
        {
          ...createEmptyProjectScene(0),
          id: 'scene-1',
          sceneId: 'scene-1',
          customName: 'NYCHC',
          seedArtists: 'Madball',
          curatedSeedArtists: 'Madball',
          status: 'completed',
          graphData: { nodes: [s1Node], links: [] },
        },
        {
          ...createEmptyProjectScene(1),
          id: 'crossover-bridge-1',
          sceneId: 'crossover-bridge-1',
          customName: 'Bridge Scene 1',
          seedArtists: 'Madball::Radiohead',
          curatedSeedArtists: 'Madball::Radiohead',
          status: 'completed',
          graphData: { nodes: [s2Node], links: [] },
        },
        {
          ...createEmptyProjectScene(2),
          id: 'scene-3',
          sceneId: 'scene-3',
          customName: 'Brit Indie',
          seedArtists: 'Radiohead',
          curatedSeedArtists: 'Radiohead',
          status: 'completed',
          graphData: { nodes: [s3Node], links: [] },
        },
      ];
      const data: GraphData = { nodes: [s1Node, s2Node, s3Node], links: [] };
      const detailsCache = new Map<string, any>([
        ['madball-us', { details: { artist: 'Madball' }, recommendationReason: 'NYCHC roots.' }],
        ['radiohead-gb', { details: { artist: 'Radiohead' }, recommendationReason: 'Bridge anchor.' }],
        ['blur-gb', { details: { artist: 'Blur' }, recommendationReason: 'Scene 3 icon.' }],
      ]);
      const onCameraSceneFocusChange = vi.fn();

      const seedArtists = ['Madball', 'Radiohead'];
      const activeNodes = [s1Node, s2Node, s3Node];
      const legendOrder: Array<'seed' | 'recommended' | 'label' | 'genre' | 'country' | 'founded'> = ['seed', 'recommended', 'label', 'genre', 'country', 'founded'];
      const emptyPinned = new Set<string>();
      const noop = vi.fn();
      const sceneStopNumbers = { 'scene-1': 1, 'crossover-bridge-1': 2, 'scene-3': 3 };

      const Wrapper = () => {
        const [focusedScene, setFocusedScene] = React.useState<string | null>('scene-1');
        const [selected, setSelected] = React.useState<Node | null>(null);
        const [passive, setPassive] = React.useState<boolean>(true);
        return (
          <MusicGraph
            data={data}
            libraryArtists={[]}
            seedArtists={seedArtists}
            activeNodes={activeNodes}
            pinnedNodes={emptyPinned}
            onNodeClick={(node) => {
              if (!node) {
                setSelected(null);
                setPassive(true);
              }
            }}
            onMobileBannerStep={(node) => {
              setSelected(node);
              setPassive(false);
            }}
            selectedNode={selected}
            isPassiveSelection={passive}
            isSmallScreen={true}
            activeFilters={allTrueFilters}
            searchQuery=""
            setSearchQuery={noop}
            toggleFilter={noop}
            legendConfig={legendConfig}
            legendOrder={legendOrder}
            scenes={scenes}
            activeSceneId="scene-1"
            cameraFocusedSceneId={focusedScene}
            onCameraSceneFocusChange={(next) => {
              onCameraSceneFocusChange(next);
              setFocusedScene(next);
            }}
            sceneStopNumbers={sceneStopNumbers}
            detailsCache={detailsCache}
          />
        );
      };

      const { container } = render(<Wrapper />);
      await waitFor(() => expect(container.querySelectorAll('g.node-element').length).toBeGreaterThanOrEqual(3));

      // Tap Scene 1 node to open mobile snippet drawer (button 1 starts focused)
      const madballEl = Array.from(container.querySelectorAll('g.node-element')).find(el => el.textContent?.includes('Madball'))!;
      fireEvent.click(madballEl);
      expect(screen.getByTestId('mobile-scene-jump-scene-1').getAttribute('data-focused')).toBe('true');

      // Step > into Bridge Scene (custom ID: crossover-bridge-1)
      const nextBtn = await screen.findByLabelText('Next entity');
      fireEvent.click(nextBtn);
      await waitFor(() => {
        expect(onCameraSceneFocusChange).toHaveBeenCalledWith('crossover-bridge-1');
        expect(screen.getByTestId('mobile-scene-jump-crossover-bridge-1').getAttribute('data-focused')).toBe('true');
        expect(screen.getByTestId('mobile-scene-jump-crossover-bridge-1').className).toContain('text-primary');
        expect(screen.getByTestId('mobile-scene-jump-scene-1').getAttribute('data-focused')).toBe('false');
      });

      // Step > into Scene 3 (scene-3)
      fireEvent.click(screen.getByLabelText('Next entity'));
      await waitFor(() => {
        expect(onCameraSceneFocusChange).toHaveBeenCalledWith('scene-3');
        expect(screen.getByTestId('mobile-scene-jump-scene-3').getAttribute('data-focused')).toBe('true');
        expect(screen.getByTestId('mobile-scene-jump-scene-3').className).toContain('text-primary');
        expect(screen.getByTestId('mobile-scene-jump-crossover-bridge-1').getAttribute('data-focused')).toBe('false');
      });

      // Dismiss snippet by tapping empty SVG canvas; button 3 stays highlighted and button 1 stays idle
      const svgEl = container.querySelector('svg')!;
      fireEvent.click(svgEl);
      await waitFor(() => {
        expect(screen.queryByLabelText('Next entity')).toBeNull();
      });
      expect(screen.getByTestId('mobile-scene-jump-scene-3').getAttribute('data-focused')).toBe('true');
      expect(screen.getByTestId('mobile-scene-jump-scene-3').className).toContain('text-primary');
      expect(screen.getByTestId('mobile-scene-jump-scene-1').getAttribute('data-focused')).toBe('false');
      expect(screen.getByTestId('mobile-scene-jump-scene-1').className).not.toContain('text-primary');
    });
  });

  describe('Desktop Intentional Snippet Lock & Non-Occluding Placement', () => {
    it('persists locked entity snippet across < / > stepping and unlocks on Escape, Fit, empty canvas, and scene jump', async () => {
      const { scenes, data, activeNodes, n1, n4, n5 } = buildMultiSceneFixture();
      const detailsCache = new Map<string, any>([
        ['madball-us', { details: { artist: 'Madball', genre: 'Hardcore', origin: 'NY', founded: '1988' }, recommendationReason: 'Madball are NYCHC standard bearers.' }],
        ['radiohead-gb', { details: { artist: 'Radiohead', genre: 'Alt Rock', origin: 'UK', founded: '1985' }, recommendationReason: 'Radiohead are Oxford art-rock architects.' }],
        ['blur-gb', { details: { artist: 'Blur', genre: 'Britpop', origin: 'UK', founded: '1988' }, recommendationReason: 'Blur are London britpop icons.' }],
      ]);

      const { container, rerender } = render(
        <MusicGraph
          data={data}
          libraryArtists={[]}
          seedArtists={['Madball', 'Radiohead']}
          activeNodes={activeNodes}
          pinnedNodes={new Set()}
          onNodeClick={vi.fn()}
          selectedNode={n1}
          isPassiveSelection={false}
          isSmallScreen={false}
          activeFilters={allTrueFilters}
          searchQuery=""
          setSearchQuery={vi.fn()}
          toggleFilter={vi.fn()}
          legendConfig={legendConfig}
          legendOrder={['seed', 'recommended', 'label', 'genre', 'country', 'founded']}
          scenes={scenes}
          activeSceneId="scene-1"
          detailsCache={detailsCache}
        />
      );

      // Click Madball to intentionally lock the desktop snippet
      await waitFor(() => expect(container.querySelectorAll('g.node-element').length).toBeGreaterThanOrEqual(5));
      const madballEl = Array.from(container.querySelectorAll('g.node-element')).find(el => el.textContent?.includes('Madball'))!;
      fireEvent.click(madballEl);

      const locked1 = await screen.findByTestId('musicgraph-desktop-hover-tooltip');
      expect(locked1.textContent).toContain('Madball are NYCHC standard bearers.');

      // Step to Radiohead (non-passive selectedNode update simulating < / > in open DEEP CUTS or collapsed right rail)
      rerender(
        <MusicGraph
          data={data}
          libraryArtists={[]}
          seedArtists={['Madball', 'Radiohead']}
          activeNodes={activeNodes}
          pinnedNodes={new Set()}
          onNodeClick={vi.fn()}
          selectedNode={n4}
          isPassiveSelection={false}
          isSmallScreen={false}
          activeFilters={allTrueFilters}
          searchQuery=""
          setSearchQuery={vi.fn()}
          toggleFilter={vi.fn()}
          legendConfig={legendConfig}
          legendOrder={['seed', 'recommended', 'label', 'genre', 'country', 'founded']}
          scenes={scenes}
          activeSceneId="scene-1"
          detailsCache={detailsCache}
        />
      );
      await waitFor(() => {
        expect(screen.getByTestId('musicgraph-desktop-hover-tooltip').textContent).toContain('Radiohead are Oxford art-rock architects.');
      });

      // Fit button unlocks and dismisses the snippet
      const fitBtn = screen.getByTestId('musicgraph-zoom-controls').querySelectorAll('button')[0];
      fireEvent.click(fitBtn);
      await waitFor(() => {
        expect(screen.queryByTestId('musicgraph-desktop-hover-tooltip')).toBeNull();
      });

      // Subsequent step to Blur while unlocked must NOT reopen snippet
      rerender(
        <MusicGraph
          data={data}
          libraryArtists={[]}
          seedArtists={['Madball', 'Radiohead']}
          activeNodes={activeNodes}
          pinnedNodes={new Set()}
          onNodeClick={vi.fn()}
          selectedNode={n5}
          isPassiveSelection={false}
          isSmallScreen={false}
          activeFilters={allTrueFilters}
          searchQuery=""
          setSearchQuery={vi.fn()}
          toggleFilter={vi.fn()}
          legendConfig={legendConfig}
          legendOrder={['seed', 'recommended', 'label', 'genre', 'country', 'founded']}
          scenes={scenes}
          activeSceneId="scene-1"
          detailsCache={detailsCache}
        />
      );
      await waitFor(() => {
        expect(screen.queryByTestId('musicgraph-desktop-hover-tooltip')).toBeNull();
      });

      // Re-lock on Blur, verify same-node passive scene jump clears lock
      const blurEl = Array.from(container.querySelectorAll('g.node-element')).find(el => el.textContent?.includes('Blur'))!;
      fireEvent.click(blurEl);
      await waitFor(() => {
        expect(screen.getByTestId('musicgraph-desktop-hover-tooltip').textContent).toContain('Blur are London britpop icons.');
      });

      rerender(
        <MusicGraph
          data={data}
          libraryArtists={[]}
          seedArtists={['Madball', 'Radiohead']}
          activeNodes={activeNodes}
          pinnedNodes={new Set()}
          onNodeClick={vi.fn()}
          selectedNode={n5}
          isPassiveSelection={true}
          isSmallScreen={false}
          activeFilters={allTrueFilters}
          searchQuery=""
          setSearchQuery={vi.fn()}
          toggleFilter={vi.fn()}
          legendConfig={legendConfig}
          legendOrder={['seed', 'recommended', 'label', 'genre', 'country', 'founded']}
          scenes={scenes}
          activeSceneId="scene-3"
          detailsCache={detailsCache}
        />
      );
      await waitFor(() => {
        expect(screen.queryByTestId('musicgraph-desktop-hover-tooltip')).toBeNull();
      });
    });

    it('uses vertical above/below fallback in extreme narrow viewports so snippet never occludes the target node', () => {
      const pos = computeDesktopTooltipPosition({
        nodeScreenX: 220,
        nodeScreenY: 360,
        tooltipHeight: 260,
        tooltipWidth: 320,
        nodeRadius: 35,
        nodeGap: DESKTOP_TOOLTIP_NODE_GAP,
        margin: 16,
        viewportWidth: 440,
        viewportHeight: 900,
        minTop: 72,
      });

      const nodeTop = 360 - 35;
      const nodeBottom = 360 + 35;
      const clearsVertically = pos.top >= nodeBottom || pos.top + 260 <= nodeTop;
      expect(clearsVertically).toBe(true);
    });

    it('anchors clicked right-edge node snippet beside canvas center (width/2) without occluding the centered node', async () => {
      const { scenes, data, activeNodes, n5 } = buildMultiSceneFixture();
      const detailsCache = new Map<string, any>([
        ['blur-gb', { details: { artist: 'Blur', genre: 'Britpop', origin: 'UK', founded: '1988' }, recommendationReason: 'Blur are London britpop icons.' }],
      ]);

      const { container } = render(
        <MusicGraph
          data={data}
          libraryArtists={[]}
          seedArtists={['Madball', 'Radiohead']}
          activeNodes={activeNodes}
          pinnedNodes={new Set()}
          onNodeClick={vi.fn()}
          selectedNode={n5}
          isPassiveSelection={true}
          isSmallScreen={false}
          activeFilters={allTrueFilters}
          searchQuery=""
          setSearchQuery={vi.fn()}
          toggleFilter={vi.fn()}
          legendConfig={legendConfig}
          legendOrder={['seed', 'recommended', 'label', 'genre', 'country', 'founded']}
          scenes={scenes}
          activeSceneId="scene-3"
          detailsCache={detailsCache}
        />
      );

      await waitFor(() => expect(container.querySelectorAll('g.node-element').length).toBeGreaterThanOrEqual(5));
      const blurEl = Array.from(container.querySelectorAll('g.node-element')).find(el => el.textContent?.includes('Blur'))!;
      fireEvent.click(blurEl);

      const tooltip = await screen.findByTestId('musicgraph-desktop-hover-tooltip');
      const leftPx = parseFloat(tooltip.style.left);
      const centerX = window.innerWidth / 2;
      const nodeRadius = 35;
      const overlapsCenterNode = leftPx < centerX + nodeRadius && leftPx + 320 > centerX - nodeRadius;
      expect(overlapsCenterNode).toBe(false);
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

  describe('Analytics guard & explicit seed signature parity', () => {
    it('guards Deep Cuts Opened tracking behind trackDeepCutOpen !== false and passes false from rail & mobile banner steps', () => {
      const appSrc = fs.readFileSync(path.resolve(__dirname, '../App.tsx'), 'utf8');
      const graphPageSrc = fs.readFileSync(path.resolve(__dirname, '../components/GraphPage.tsx'), 'utf8');
      const musicGraphSrc = fs.readFileSync(path.resolve(__dirname, '../components/MusicGraph.tsx'), 'utf8');

      expect(appSrc).toContain('options?: { trackDeepCutOpen?: boolean }');
      expect((appSrc.match(/if \(options\?\.trackDeepCutOpen !== false\)/g) || []).length).toBeGreaterThanOrEqual(2);
      expect(graphPageSrc).toContain('onNodeClick(node, true, { trackDeepCutOpen: false });');
      expect((graphPageSrc.match(/\{ trackDeepCutOpen: false \}/g) || []).length).toBeGreaterThanOrEqual(2);
      expect(musicGraphSrc).toContain('allArtistsHaveExplicitSeedFlag');
    });
  });
});
