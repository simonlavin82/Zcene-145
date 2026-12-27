import React from 'react';
import fs from 'fs';
import path from 'path';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom';
import GraphPage from '../components/GraphPage';
import { DetailsPanel } from '../components/DetailsPanel';
import {
  buildCompositeCanvasGraph,
  createEmptyProjectScene,
  getSceneCenterOffset,
  normalizeProjectScene,
} from '../shared/multiSceneUtils';
import { computeLineageProximity } from '../shared/gravity';
import { computeSteppingStonePath } from '../services/qaContextBuilder';
import type { CrossSceneLink, ProjectScene } from '../types';

vi.mock('firebase/firestore', async (importOriginal) => {
  const actual: any = await importOriginal();
  return {
    ...actual,
    collection: vi.fn((_db, ...segments) => ({ path: segments.join('/') })),
    doc: vi.fn((_db, ...segments) => ({ path: segments.join('/') })),
    getDocs: vi.fn().mockResolvedValue({ docs: [] }),
    getDoc: vi.fn().mockResolvedValue({ exists: () => false }),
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

const makeCuratedScene = (
  index: number,
  seedName: string,
  canonicalId: string,
  overrides: Partial<ProjectScene> = {}
): ProjectScene =>
  normalizeProjectScene(
    {
      ...createEmptyProjectScene(index, seedName),
      seedIds: [canonicalId],
      seedArtistIds: [canonicalId],
      curatedSeedArtists: seedName,
      status: 'completed',
      centerOffset: getSceneCenterOffset(index),
      graphData: {
        nodes: [
          {
            id: `scene-${index + 1}::${canonicalId}`,
            canonicalId,
            label: seedName,
            type: 'artist',
            group: 0,
            isSeed: true,
            x: 1000 + index * 1050,
            y: 1000,
          },
        ],
        links: [],
      },
      ...overrides,
    },
    index
  );

describe('V50.7 Elastic Bridge Phase B: Gravity/Q&A Traversal, Menu Divider, Subtitle & Living Docs Parity', () => {
  const baseGraphProps: any = {
    data: { nodes: [], links: [] },
    allNodes: [],
    activeNodes: [],
    activeNodeIds: [],
    libraryArtists: [],
    detailsCache: new Map(),
    loadingNodeIds: new Set(),
    pinnedNodes: new Set(),
    projectName: 'Radiohead + Madball',
    projectId: 'proj-phase-b',
    overarchingRationale: '',
    crossSceneLinks: [],
    generationType: 'Root Generation',
    userProfile: null,
    isMagazineViewOpen: false,
    savedNodes: [],
    savedNodeIds: new Set(),
    chatHistories: new Map(),
    graphSettings: { linkDistance: 3, nodeSize: 3 },
    selectedNode: null,
    onSelectNode: vi.fn(),
    onBack: vi.fn(),
    onRegenerate: vi.fn(),
    onUpdateSeedArtists: vi.fn(),
    onUpdateDiscoveryFilters: vi.fn(),
    onSelectScene: vi.fn(),
    onAddScene: vi.fn(),
    onRemoveScene: vi.fn(),
    onRenameScene: vi.fn(),
    onUpdateLibrary: vi.fn(),
    onSaveNode: vi.fn(),
    onRemoveSavedNode: vi.fn(),
    onUpdateGraphSettings: vi.fn(),
    onUpdateActiveNodes: vi.fn(),
    onUpdateChatHistory: vi.fn(),
    isLoading: false,
    isHydrating: false,
    seedArtists: 'Radiohead',
    discoveryFilters: {},
    activeSceneId: 'scene-1',
    user: { uid: 'owner-1', email: 'owner@zcene.online' },
    userTaste: null,
    stack: [],
    onToggleStack: vi.fn(),
    onUpdateStack: vi.fn(),
    onNavigate: vi.fn(),
    onboardingProgress: { step1: true, step2: true, step3: true, step5: true, step6: true },
    onUpdateOnboardingProgress: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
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
  });

  it('traverses S1 -> B1 net-new artist -> S3 in Gravity and Q&A stepping-stone pathing', () => {
    const bridgeLinks: CrossSceneLink[] = [
      {
        id: 'scene-2::quicksand-us--scene-1::radiohead-gb',
        sourceSceneId: 'scene-2',
        targetSceneId: 'scene-1',
        sourceNodeId: 'scene-2::quicksand-us',
        targetNodeId: 'scene-1::radiohead-gb',
        sourceCanonicalId: 'quicksand-us',
        targetCanonicalId: 'radiohead-gb',
        bridgeType: 'sonic_lineage',
        forwardContext: 'shared 90s alt-rock radio era with',
        inverseContext: 'influenced atmospheric shifts in',
        weight: 0.85,
      },
      {
        id: 'scene-2::quicksand-us--scene-3::madball-us',
        sourceSceneId: 'scene-2',
        targetSceneId: 'scene-3',
        sourceNodeId: 'scene-2::quicksand-us',
        targetNodeId: 'scene-3::madball-us',
        sourceCanonicalId: 'quicksand-us',
        targetCanonicalId: 'madball-us',
        bridgeType: 'sonic_lineage',
        forwardContext: 'grew out of NYHC circuits alongside',
        inverseContext: 'shared hardcore roots with',
        weight: 0.9,
      },
    ];

    const s1 = makeCuratedScene(0, 'Radiohead', 'radiohead-gb', { curatedSceneName: 'Oxford Art Rock' });
    const b1 = makeCuratedScene(1, 'Radiohead::Madball', 'quicksand-us', {
      customName: 'Bridge Scene',
      isAutoBridge: true,
      bridgeSourceSceneIds: ['scene-1', 'scene-3'],
      bridgeOutcome: 'populated',
      bridgeCrossSceneLinks: bridgeLinks,
      graphData: {
        nodes: [
          {
            id: 'scene-2::quicksand-us',
            canonicalId: 'quicksand-us',
            label: 'Quicksand',
            type: 'artist',
            group: 1,
            x: 2050,
            y: 1000,
          },
        ],
        links: [],
      },
    });
    const s3 = makeCuratedScene(2, 'Madball', 'madball-us', { curatedSceneName: '90s NYHC' });

    const composite = buildCompositeCanvasGraph([s1, b1, s3], [], []);
    expect(composite.links.filter((l) => l.isCrossSceneBridge)).toHaveLength(2);

    const lineage = computeLineageProximity({
      artistId: 'scene-3::madball-us',
      targetRootId: 'scene-1::radiohead-gb',
      nodes: composite.nodes,
      links: composite.links,
      crossSceneLinks: bridgeLinks,
    });
    expect(lineage.dots).toBeGreaterThan(0);

    const pathResult = computeSteppingStonePath(
      'scene-1::radiohead-gb',
      'scene-3::madball-us',
      composite,
      bridgeLinks,
      [s1, b1, s3]
    );
    expect(pathResult.dots).toBeGreaterThan(0);
    expect(pathResult.steps.some((st) => st.toName.toLowerCase().includes('quicksand') || st.fromName.toLowerCase().includes('quicksand'))).toBe(true);
    expect(pathResult.bridgeSceneNames.length).toBeGreaterThan(0);
  });

  it('hides orphaned Remove divider on draft Bridge menu, shows it on curated Bridge menu, and renders Bridges subtitle', () => {
    const draftS1 = normalizeProjectScene({ ...createEmptyProjectScene(0, 'Radiohead'), seedIds: ['radiohead-gb'], status: 'idle' }, 0);
    const draftB1 = normalizeProjectScene({
      ...createEmptyProjectScene(1, 'Radiohead::Madball'),
      seedIds: ['radiohead-gb', 'madball-us'],
      customName: 'Bridge Scene',
      isAutoBridge: true,
      bridgeSourceSceneIds: ['scene-1', 'scene-3'],
      status: 'idle',
    }, 1);
    const draftS3 = normalizeProjectScene({ ...createEmptyProjectScene(2, 'Madball'), seedIds: ['madball-us'], status: 'idle' }, 2);

    const { rerender } = render(
      <GraphPage
        {...baseGraphProps}
        scenes={[draftS1, draftB1, draftS3]}
        activeSceneId="scene-1"
      />
    );

    expect(screen.getByTestId('scene-roots-subtitle-scene-2')).toHaveTextContent('Bridges Scene 1 & Scene 3');
    fireEvent.click(screen.getByTestId('scene-menu-trigger-scene-2'));
    expect(screen.queryByTestId('scene-menu-remove-divider')).not.toBeInTheDocument();
    expect(screen.getByTestId('remove-scene-scene-2')).toBeInTheDocument();

    // Close menu and rerender curated 0-node Bridge Scene (Rename + Remove -> divider renders)
    fireEvent.click(screen.getByTestId('scene-menu-trigger-scene-2'));
    const curS1 = makeCuratedScene(0, 'Radiohead', 'radiohead-gb', { curatedSceneName: 'Oxford Art Rock' });
    const curB1 = normalizeProjectScene({
      ...draftB1,
      status: 'completed',
      bridgeOutcome: 'direct_connection',
      graphData: { nodes: [], links: [] },
    }, 1);
    const curS3 = makeCuratedScene(2, 'Madball', 'madball-us', { curatedSceneName: '90s NYHC' });
    rerender(
      <GraphPage
        {...baseGraphProps}
        scenes={[curS1, curB1, curS3]}
        activeSceneId="scene-1"
        data={curS1.graphData}
      />
    );

    expect(screen.getByTestId('scene-roots-subtitle-scene-2')).toHaveTextContent('Bridges Oxford Art Rock & 90s NYHC');
    fireEvent.click(screen.getByTestId('scene-menu-trigger-scene-2'));
    expect(screen.getByTestId('scene-menu-remove-divider')).toBeInTheDocument();
    expect(screen.getByText('Rename')).toBeInTheDocument();
    expect(screen.getByTestId('remove-scene-scene-2')).toBeInTheDocument();
  });

  it('keeps living docs synced with zero stale 15T/25T drift and intact V49.0 / 50 Laws', () => {
    const truth = fs.readFileSync(path.resolve(__dirname, '../architecture_truth.md'), 'utf8');
    expect(truth).toContain('V49.0, 50 Laws');
    expect(truth).toContain('2 Roots + 1 Bridge = 10T');
    expect(truth).toContain('3 Roots + 2 Bridges = 15T');
    expect(truth).not.toContain('2 Roots + 1 Bridge = 15T');
    expect(truth).not.toContain('3 Roots + 2 Bridges = 25T');
    expect(truth).toContain('generateElasticBridgeGraphBackend');
    expect(truth).toContain('remapAndPruneBridgeAfterStep2');

    const rootMulti = fs.readFileSync(path.resolve(__dirname, '../shared/multiSceneUtils.ts'), 'utf8');
    const fnMulti = fs.readFileSync(path.resolve(__dirname, '../functions/src/shared/multiSceneUtils.ts'), 'utf8');
    expect(rootMulti).toBe(fnMulti);
    const rootTypes = fs.readFileSync(path.resolve(__dirname, '../types.ts'), 'utf8');
    const fnTypes = fs.readFileSync(path.resolve(__dirname, '../functions/src/types.ts'), 'utf8');
    expect(rootTypes).toBe(fnTypes);
  });

  it('hides Dim Duplicate Artists on zero-duplicate curated Bridges, hides Move Up/Down on curated Bridges, and renders BRIDGES subheader in Zine View', () => {
    const curS1 = makeCuratedScene(0, 'Radiohead', 'radiohead-gb', {
      curatedSceneName: 'Oxford Art Rock',
      synthesisRationale: 'Scene 1 editorial.',
    });
    const curS3 = makeCuratedScene(2, 'Madball', 'madball-us', {
      curatedSceneName: '90s NYHC',
      synthesisRationale: 'Scene 3 editorial.',
    });
    const zeroDupBridge = makeCuratedScene(1, 'Radiohead::Madball', 'quicksand-us', {
      customName: 'Bridge Scene',
      isAutoBridge: true,
      bridgeSourceSceneIds: ['scene-1', 'scene-3'],
      bridgeOutcome: 'populated',
      synthesisRationale: 'Connective bridge editorial.',
      graphData: {
        nodes: [
          {
            id: 'scene-2::quicksand-us',
            canonicalId: 'quicksand-us',
            label: 'Quicksand',
            type: 'artist',
            group: 1,
            x: 2050,
            y: 1000,
          },
        ],
        links: [],
      },
    });
    const onReorderScene = vi.fn(() => true);

    const zeroDupComposite = buildCompositeCanvasGraph([curS1, zeroDupBridge, curS3], [], []);
    const { rerender, unmount } = render(
      <GraphPage
        {...baseGraphProps}
        scenes={[curS1, zeroDupBridge, curS3]}
        activeSceneId="scene-1"
        data={zeroDupComposite}
        onReorderScene={onReorderScene}
      />
    );

    const expandRootsBtn = screen.queryByRole('button', { name: 'Expand Roots' });
    if (expandRootsBtn) {
      fireEvent.click(expandRootsBtn);
    }

    // 1. Populated zero-duplicate curated Bridge: Rename, Dim Scene, divider, Remove only
    fireEvent.click(screen.getByTestId('scene-menu-trigger-scene-2'));
    expect(screen.getByText('Rename')).toBeInTheDocument();
    expect(screen.getByTestId('toggle-dim-scene-scene-2')).toBeInTheDocument();
    expect(screen.getByTestId('scene-menu-remove-divider')).toBeInTheDocument();
    expect(screen.getByTestId('remove-scene-scene-2')).toBeInTheDocument();
    expect(screen.queryByTestId('toggle-dim-duplicates-scene-2')).not.toBeInTheDocument();
    expect(screen.queryByTestId('move-scene-left-scene-2')).not.toBeInTheDocument();
    expect(screen.queryByTestId('move-scene-right-scene-2')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('scene-menu-trigger-scene-2'));

    // 3. Curated intentional Scene 1 still shows Move Up / Move Down and Dim Duplicate Artists
    fireEvent.click(screen.getByTestId('scene-menu-trigger-scene-1'));
    expect(screen.getByTestId('move-scene-left-scene-1')).toBeInTheDocument();
    expect(screen.getByTestId('move-scene-right-scene-1')).toBeInTheDocument();
    expect(screen.getByTestId('toggle-dim-duplicates-scene-1')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('scene-menu-trigger-scene-1'));

    // 2. Legacy curated Bridge with an actual duplicate artist keeps Dim Duplicate Artists, hides Move Up / Down
    const legacyDupBridge = makeCuratedScene(1, 'Radiohead::Madball', 'radiohead-gb', {
      customName: 'Bridge Scene',
      isAutoBridge: true,
      bridgeSourceSceneIds: ['scene-1', 'scene-3'],
      bridgeOutcome: 'populated',
      graphData: {
        nodes: [
          {
            id: 'scene-2::radiohead-gb',
            canonicalId: 'radiohead-gb',
            label: 'Radiohead',
            type: 'artist',
            group: 1,
            x: 2050,
            y: 1000,
          },
        ],
        links: [],
      },
    });
    const legacyDupComposite = buildCompositeCanvasGraph([curS1, legacyDupBridge, curS3], [], []);
    rerender(
      <GraphPage
        {...baseGraphProps}
        scenes={[curS1, legacyDupBridge, curS3]}
        activeSceneId="scene-1"
        data={legacyDupComposite}
        onReorderScene={onReorderScene}
      />
    );
    fireEvent.click(screen.getByTestId('scene-menu-trigger-scene-2'));
    expect(screen.getByTestId('toggle-dim-duplicates-scene-2')).toBeInTheDocument();
    expect(screen.queryByTestId('move-scene-left-scene-2')).not.toBeInTheDocument();
    expect(screen.queryByTestId('move-scene-right-scene-2')).not.toBeInTheDocument();
    unmount();

    // 4. Zine View & Print/PDF Bridge chapter renders BRIDGES flanking labels instead of ROOTS
    render(
      <DetailsPanel
        projectId="proj-phase-b"
        projectName="Radiohead + Madball"
        selectedNode={null}
        activeNodes={curS1.graphData.nodes}
        detailsCache={new Map()}
        onUpdateDetailsCache={vi.fn()}
        loadingNodeIds={new Set()}
        onTogglePinNode={vi.fn()}
        pinnedNodes={new Set()}
        error={null}
        graphData={curS1.graphData}
        libraryArtists={[]}
        seedArtists={['Radiohead']}
        onAddArtist={vi.fn()}
        isCollapsed={false}
        onToggleCollapse={vi.fn()}
        isSmallScreen={false}
        onNodeClick={vi.fn()}
        isGlobalLoading={false}
        unreadCount={0}
        isMagazineViewOpen={true}
        onMagazineViewToggle={vi.fn()}
        chatHistories={new Map()}
        onUpdateChatHistories={vi.fn()}
        onAddToStack={vi.fn()}
        isGuest={false}
        user={{ uid: 'owner-1', email: 'owner@zcene.online' } as any}
        scenes={[curS1, zeroDupBridge, curS3]}
        activeSceneId="scene-1"
      />
    );

    const bridgeSection = screen.getByTestId('zine-scene-section-scene-2');
    const bridgeSubheader = within(bridgeSection).getByTestId('zine-scene-bridges-subheader-scene-2');
    expect(bridgeSubheader).toHaveTextContent('BRIDGES');
    expect(bridgeSubheader).toHaveTextContent('Oxford Art Rock & 90s NYHC');
    expect(within(bridgeSection).queryByText('ROOTS')).not.toBeInTheDocument();

    const scene1Section = screen.getByTestId('zine-scene-section-scene-1');
    expect(within(scene1Section).getByText('ROOTS')).toBeInTheDocument();
    expect(within(scene1Section).getByText('Radiohead')).toBeInTheDocument();
  });
});
