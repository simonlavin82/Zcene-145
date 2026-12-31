import React from 'react';
import fs from 'fs';
import path from 'path';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom';
import GraphPage from '../components/GraphPage';
import { DetailsPanel } from '../components/DetailsPanel';
import {
  buildCompositeCanvasGraph,
  computeVisualSceneNumberMap,
  createEmptyProjectScene,
  formatZineSceneBadgeLabel,
  getSceneCenterOffset,
  isZeroNodeEditorialBridge,
  normalizeProjectScene,
} from '../shared/multiSceneUtils';
import {
  pruneEmptyDraftScenes,
  syncBridgeScenesForFlankingEdits,
} from '../utils/sceneUiUtils';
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
            x: 1000 + index * 1200,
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
    onUpdateProfile: vi.fn(),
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

  it('keeps living docs synced with zero stale 15T/25T drift and intact V50.0 / 50 Laws', () => {
    const truth = fs.readFileSync(path.resolve(__dirname, '../architecture_truth.md'), 'utf8');
    expect(truth).toContain('V50.0, 50 Laws');
    expect(truth).toContain('2 Roots + 1 Bridge = 10T');
    expect(truth).toContain('3 Roots + 2 Bridges = 15T');
    expect(truth).not.toContain('2 Roots + 1 Bridge = 15T');
    expect(truth).not.toContain('3 Roots + 2 Bridges = 25T');
    expect(truth).toContain('generateElasticBridgeGraphBackend');
    expect(truth).toContain('remapAndPruneBridgeAfterStep2');
    for (const token of [
      'resolveStep4BGenreTarget',
      'detectSeveredBridgeFlanks',
      'findCorroboratedSoundtrackCollections',
      'detectEditorialEchoOverlap',
      'findUnanchoredPopulatedBridgeFlanks',
      'isZeroNodeEditorialBridge',
      'syncBridgeScenesForFlankingEdits',
      '24576',
      'no_bridge',
    ]) {
      expect(truth, `architecture_truth.md missing ${token}`).toContain(token);
    }
    const elasticSummaryLine =
      truth.split('\n').find((line) => line.includes('Context-Aware Elastic Bridge Scenes')) || '';
    expect(elasticSummaryLine.length).toBeGreaterThan(50);
    expect(elasticSummaryLine).not.toContain('\u2014');

    const engine = fs.readFileSync(path.resolve(__dirname, '../components/EnginePage.tsx'), 'utf8');
    expect(engine).not.toContain('directConnection: true');
    for (const token of [
      'bridgeMode',
      '24576',
      'detectSeveredBridgeFlanks',
      'resolveStep4BGenreTarget',
      'findCorroboratedSoundtrackCollections',
      'isZeroNodeEditorialBridge',
    ]) {
      expect(engine, `EnginePage.tsx missing ${token}`).toContain(token);
    }

    const designSystem = fs.readFileSync(path.resolve(__dirname, '../components/DesignSystem.tsx'), 'utf8');
    expect(designSystem).not.toContain('leaving Bridge Scenes blank');
    expect(designSystem).toContain('DIRECT CONNECTION · Read in Zine');
    expect(designSystem).toContain('No Direct Bridge');
    expect(designSystem).toContain('computeVisualSceneNumberMap');

    const runbook = fs.readFileSync(path.resolve(__dirname, '../docs/backend-regression-runbook.ts'), 'utf8');
    expect(runbook).not.toContain('Bridge blank');
    expect(runbook).toContain('detectSeveredBridgeFlanks');
    expect(runbook).toContain('findCorroboratedSoundtrackCollections');

    const unifiedCanvas = fs.readFileSync(path.resolve(__dirname, '../docs/UnifiedCanvasArchitecture.md'), 'utf8');
    expect(unifiedCanvas).toContain('computeCompactCanvasSlotMap');
    expect(unifiedCanvas).toContain('computeVisualSceneNumberMap');
    expect(unifiedCanvas).toContain('no_bridge');

    const help = fs.readFileSync(path.resolve(__dirname, '../components/HelpPage.tsx'), 'utf8');
    const helpBridgeLine =
      help.split('\n').find((line) => line.includes('Read in Zine')) || '';
    expect(helpBridgeLine).toContain('Read in Zine');
    expect(helpBridgeLine).not.toContain('\u2014');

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

  it('renders No Direct Bridge badge distinctly from Direct Connection and Bridge Skipped across Roots and Zine masthead', () => {
    const s1 = makeCuratedScene(0, 'Alpha', 'alpha-gb', { curatedSceneName: 'Scene A' });
    const s3 = makeCuratedScene(2, 'Omega', 'omega-us', { curatedSceneName: 'Scene B' });
    const noBridge = normalizeProjectScene(
      {
        ...createEmptyProjectScene(1, 'Alpha::Omega'),
        seedIds: ['alpha-gb', 'omega-us'],
        customName: 'Bridge Scene',
        isAutoBridge: true,
        bridgeSourceSceneIds: ['scene-1', 'scene-3'],
        bridgeOutcome: 'no_bridge',
        status: 'completed',
        synthesisRationale: 'Two distant crates sit side by side without shared bills.',
        graphData: { nodes: [], links: [] },
      },
      1
    );
    const composite = buildCompositeCanvasGraph([s1, noBridge, s3], [], []);

    const { unmount } = render(
      <GraphPage
        {...baseGraphProps}
        scenes={[s1, noBridge, s3]}
        activeSceneId="scene-1"
        data={composite}
      />
    );
    const expandRootsBtn = screen.queryByRole('button', { name: 'Expand Roots' });
    if (expandRootsBtn) {
      fireEvent.click(expandRootsBtn);
    }
    expect(screen.getByTestId('scene-bridge-outcome-scene-2')).toHaveTextContent('No Direct Bridge');
    unmount();

    const { unmount: unmountZine } = render(
      <DetailsPanel
        projectId="proj-no-bridge"
        projectName="Alpha + Omega"
        selectedNode={null}
        activeNodes={s1.graphData.nodes}
        detailsCache={new Map()}
        onUpdateDetailsCache={vi.fn()}
        loadingNodeIds={new Set()}
        onTogglePinNode={vi.fn()}
        pinnedNodes={new Set()}
        error={null}
        graphData={s1.graphData}
        libraryArtists={[]}
        seedArtists={['Alpha']}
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
        scenes={[s1, noBridge, s3]}
        activeSceneId="scene-1"
      />
    );
    expect(screen.getByTestId('zine-scene-bridge-outcome-scene-2')).toHaveTextContent('NO DIRECT BRIDGE');
    unmountZine();

    // Direct connection still displays DIRECT CONNECTION
    const directBridge = normalizeProjectScene(
      { ...noBridge, bridgeOutcome: 'direct_connection' },
      1
    );
    render(
      <DetailsPanel
        projectId="proj-direct-bridge"
        projectName="Alpha + Omega"
        selectedNode={null}
        activeNodes={s1.graphData.nodes}
        detailsCache={new Map()}
        onUpdateDetailsCache={vi.fn()}
        loadingNodeIds={new Set()}
        onTogglePinNode={vi.fn()}
        pinnedNodes={new Set()}
        error={null}
        graphData={s1.graphData}
        libraryArtists={[]}
        seedArtists={['Alpha']}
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
        scenes={[s1, directBridge, s3]}
        activeSceneId="scene-1"
      />
    );
    expect(screen.getByTestId('zine-scene-bridge-outcome-scene-2')).toHaveTextContent('DIRECT CONNECTION');
  });

  it('auto-seeds Wikimedia Pass 3 hero for newly curated populated Bridge Scenes using unique non-flanking artists and skips 0-node or already-seeded bridges', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
      const url = String(input);
      if (url.includes('haswbstatement%3AP2850%3D')) {
        const m = url.match(/P2850%3D(\d+)/);
        const num = m ? m[1] : '2001';
        return { ok: true, json: async () => ({ query: { search: [{ title: `Q${num}` }] } }) } as any;
      }
      if (url.includes('wbgetentities')) {
        const idMatch = url.match(/ids=(Q\d+)/);
        const qid = idMatch ? idMatch[1] : 'Q2001';
        const num = qid.replace('Q', '');
        return {
          ok: true,
          json: async () => ({
            entities: {
              [qid]: {
                claims: {
                  P2850: [{ rank: 'normal', mainsnak: { datavalue: { value: num } } }],
                  P18: [{ rank: 'preferred', mainsnak: { datavalue: { value: `Act_${num}.jpg` } } }],
                },
              },
            },
          }),
        } as any;
      }
      const fileMatch = url.match(/Act_(\d+)\.jpg/);
      const num = fileMatch ? fileMatch[1] : '2001';
      return {
        ok: true,
        json: async () => ({
          query: {
            pages: {
              1: {
                title: `File:Act_${num}.jpg`,
                imageinfo: [
                  {
                    mime: 'image/jpeg',
                    width: 1200,
                    height: 800,
                    thumburl: `https://upload.wikimedia.org/wikipedia/commons/thumb/a/800px-Act_${num}.jpg`,
                    extmetadata: {
                      Artist: { value: 'Photographer' },
                      LicenseShortName: { value: 'CC BY 2.0' },
                    },
                  },
                ],
              },
            },
          },
        }),
      } as any;
    });

    const s1 = makeCuratedScene(0, 'Left Root', 'left-root-gb', {
      curatedSceneName: 'Left Scene',
      synthesisRationale: 'Chapter one.',
      graphData: {
        nodes: [
          { id: 'scene-1::left-root-gb', canonicalId: 'left-root-gb', label: 'Left Root', type: 'artist', group: 0, isSeed: true },
          { id: 'scene-1::left-peer-gb', canonicalId: 'left-peer-gb', label: 'Left Peer', type: 'artist', group: 1 },
        ],
        links: [],
      },
    });
    const bridgePop = makeCuratedScene(1, 'Left Root::Right Root', 'bridge-act-us', {
      customName: 'Bridge Scene',
      isAutoBridge: true,
      bridgeSourceSceneIds: ['scene-1', 'scene-3'],
      bridgeOutcome: 'populated',
      synthesisRationale: '**Left Root** meets **Bridge Act** on the way across.',
      graphData: {
        nodes: [
          { id: 'scene-2::left-root-gb', canonicalId: 'left-root-gb', label: 'Left Root', type: 'artist', group: 1 },
          { id: 'scene-2::bridge-act-us', canonicalId: 'bridge-act-us', label: 'Bridge Act', type: 'artist', group: 1 },
        ],
        links: [],
      },
    });
    const s3 = makeCuratedScene(2, 'Right Root', 'right-root-us', {
      curatedSceneName: 'Right Scene',
      synthesisRationale: 'Chapter three.',
      graphData: {
        nodes: [
          { id: 'scene-3::right-root-us', canonicalId: 'right-root-us', label: 'Right Root', type: 'artist', group: 0, isSeed: true },
          { id: 'scene-3::right-peer-us', canonicalId: 'right-peer-us', label: 'Right Peer', type: 'artist', group: 1 },
        ],
        links: [],
      },
    });

    const detailsCache = new Map<string, any>([
      ['left-root-gb', { itunesArtistId: 2001, details: { artist: 'Left Root' } }],
      ['left-peer-gb', { itunesArtistId: 2002, details: { artist: 'Left Peer' } }],
      ['right-root-us', { itunesArtistId: 2003, details: { artist: 'Right Root' } }],
      ['right-peer-us', { itunesArtistId: 2004, details: { artist: 'Right Peer' } }],
      ['bridge-act-us', { itunesArtistId: 2005, details: { artist: 'Bridge Act' } }],
    ]);

    const onApplyAutoSeededZineImages = vi.fn();
    const { unmount } = render(
      <DetailsPanel
        projectId="proj-pass3-bridge"
        projectName="Left Root + Right Root"
        selectedNode={null}
        activeNodes={[...s1.graphData.nodes, ...bridgePop.graphData.nodes, ...s3.graphData.nodes]}
        detailsCache={detailsCache}
        onUpdateDetailsCache={vi.fn()}
        loadingNodeIds={new Set()}
        onTogglePinNode={vi.fn()}
        pinnedNodes={new Set()}
        error={null}
        graphData={s1.graphData}
        libraryArtists={[]}
        seedArtists={['Left Root', 'Right Root']}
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
        scenes={[s1, bridgePop, s3]}
        activeSceneId="scene-1"
        overarchingRationale="Overarching spread connecting both flanking crates."
        onUpdateZineImages={vi.fn()}
        onApplyAutoSeededZineImages={onApplyAutoSeededZineImages}
      />
    );

    await waitFor(() => {
      expect(onApplyAutoSeededZineImages).toHaveBeenCalledTimes(1);
    });
    const [updates] = onApplyAutoSeededZineImages.mock.calls[0];
    const bridgeUpdate = updates.find((u: any) => u.target === 'scene-2');
    expect(bridgeUpdate).toBeDefined();
    expect(bridgeUpdate.entry.caption).toBe('Bridge Act');
    expect(bridgeUpdate.entry.url).toContain('Act_2005.jpg');
    const urls = updates.map((u: any) => u.entry.url);
    expect(new Set(urls).size).toBe(urls.length);
    unmount();

    // 0-node no_bridge & already-seeded bridge produce zero scene-2 update
    const onApplySecond = vi.fn();
    const zeroBridge = normalizeProjectScene(
      { ...bridgePop, bridgeOutcome: 'no_bridge', graphData: { nodes: [], links: [] } },
      1
    );
    const { unmount: unmount2 } = render(
      <DetailsPanel
        projectId="proj-pass3-zero"
        projectName="Left Root + Right Root"
        selectedNode={null}
        activeNodes={[...s1.graphData.nodes, ...s3.graphData.nodes]}
        detailsCache={detailsCache}
        onUpdateDetailsCache={vi.fn()}
        loadingNodeIds={new Set()}
        onTogglePinNode={vi.fn()}
        pinnedNodes={new Set()}
        error={null}
        graphData={s1.graphData}
        libraryArtists={[]}
        seedArtists={['Left Root', 'Right Root']}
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
        scenes={[s1, zeroBridge, s3]}
        activeSceneId="scene-1"
        overarchingRationale="Overarching spread connecting both flanking crates."
        onUpdateZineImages={vi.fn()}
        onApplyAutoSeededZineImages={onApplySecond}
      />
    );
    await waitFor(() => {
      expect(onApplySecond).toHaveBeenCalledTimes(1);
    });
    expect(onApplySecond.mock.calls[0][0].find((u: any) => u.target === 'scene-2')).toBeUndefined();
    unmount2();

    fetchSpy.mockRestore();
  });

  describe('0-Node Editorial Bridge: Reload Parity, Compaction, Unnumbered Roots Card -> Zine Anchor & Update Zcene Sync', () => {
    it('1. protects 0-node completed editorial Bridges in handleSelectScene and pruneEmptyDraftScenes', () => {
      const s1 = makeCuratedScene(0, 'Radiohead', 'radiohead-gb');
      const directB1 = normalizeProjectScene(
        {
          ...createEmptyProjectScene(1, 'Radiohead::The Smile'),
          seedIds: ['radiohead-gb', 'the-smile-gb'],
          customName: 'Bridge Scene',
          isAutoBridge: true,
          bridgeSourceSceneIds: ['scene-1', 'scene-3'],
          bridgeOutcome: 'direct_connection',
          synthesisRationale: 'Direct overlap across both crates.',
          status: 'completed',
          graphData: { nodes: [], links: [] },
        },
        1
      );
      const s3 = makeCuratedScene(2, 'The Smile', 'the-smile-gb');

      expect(isZeroNodeEditorialBridge(directB1)).toBe(true);
      expect(isZeroNodeEditorialBridge(s1)).toBe(false);

      const pruned = pruneEmptyDraftScenes([s1, directB1, s3]);
      expect(pruned.didPrune).toBe(false);
      expect(pruned.scenes).toHaveLength(3);
      expect(pruned.scenes[1].bridgeOutcome).toBe('direct_connection');
      expect(pruned.scenes[1].status).toBe('completed');

      const appSrc = fs.readFileSync(path.resolve(__dirname, '../App.tsx'), 'utf8');
      expect(appSrc).toContain('if (activeScene.isAutoBridge !== true)');
      expect(appSrc).toContain('const bridgeFlankSync = syncBridgeScenesForFlankingEdits(prunedDraftResult.scenes);');
      expect(appSrc).toContain('buildCompositeCanvasGraph(scenesRef.current, crossSceneLinksRef.current || [], savedPositions)');
    });

    it('2. compacts Scene 3 immediately to x=2200 when full scenes array includes a 0-node completed editorial Bridge', () => {
      const s1 = makeCuratedScene(0, 'Radiohead', 'radiohead-gb');
      const directB1 = normalizeProjectScene(
        {
          ...createEmptyProjectScene(1, 'Radiohead::The Smile'),
          seedIds: ['radiohead-gb', 'the-smile-gb'],
          customName: 'Bridge Scene',
          isAutoBridge: true,
          bridgeSourceSceneIds: ['scene-1', 'scene-3'],
          bridgeOutcome: 'direct_connection',
          status: 'completed',
          graphData: { nodes: [], links: [] },
        },
        1
      );
      const s3 = makeCuratedScene(2, 'The Smile', 'the-smile-gb');

      const initialComposite = buildCompositeCanvasGraph([s1, directB1, s3], [], []);
      const s1Node = initialComposite.nodes.find((n) => n.id === 'scene-1::radiohead-gb')!;
      const s3Node = initialComposite.nodes.find((n) => n.id === 'scene-3::the-smile-gb')!;
      expect(Math.round(s1Node.x ?? 0)).toBe(1000);
      expect(Math.round(s3Node.x ?? 0)).toBe(2200);

      const savedLayout = [
        { nodeId: s1Node.id, x: s1Node.x, y: s1Node.y, fx: s1Node.fx ?? null, fy: s1Node.fy ?? null },
        { nodeId: s3Node.id, x: s3Node.x, y: s3Node.y, fx: s3Node.fx ?? null, fy: s3Node.fy ?? null },
      ];
      const reloadComposite = buildCompositeCanvasGraph([s1, directB1, s3], [], savedLayout);
      expect(reloadComposite.wasLayoutHealed).toBe(false);
    });

    it('3. numbers visual scenes 1, 2 with unnumbered link-icon muted Bridge card that opens Zine without calling onSelectScene', () => {
      const s1 = makeCuratedScene(0, 'Radiohead', 'radiohead-gb');
      const directB1 = normalizeProjectScene(
        {
          ...createEmptyProjectScene(1, 'Radiohead::The Smile'),
          seedIds: ['radiohead-gb', 'the-smile-gb'],
          customName: 'Bridge Scene',
          isAutoBridge: true,
          bridgeSourceSceneIds: ['scene-1', 'scene-3'],
          bridgeOutcome: 'direct_connection',
          synthesisRationale: 'Direct overlap across both crates.',
          status: 'completed',
          graphData: { nodes: [], links: [] },
        },
        1
      );
      const s3 = makeCuratedScene(2, 'The Smile', 'the-smile-gb');
      const scenes = [s1, directB1, s3];

      const numMap = computeVisualSceneNumberMap(scenes);
      expect(numMap.get('scene-1')).toBe(1);
      expect(numMap.get('scene-2')).toBeNull();
      expect(numMap.get('scene-3')).toBe(2);

      expect(formatZineSceneBadgeLabel(s1, 0, scenes)).toBe('SCENE 1');
      expect(formatZineSceneBadgeLabel(directB1, 1, scenes)).toBe('DIRECT CONNECTION');
      expect(formatZineSceneBadgeLabel({ ...directB1, bridgeOutcome: 'no_bridge' }, 1, scenes)).toBe('NO DIRECT BRIDGE');
      expect(formatZineSceneBadgeLabel({ ...directB1, bridgeOutcome: 'degraded' }, 1, scenes)).toBe('BRIDGE SKIPPED');
      expect(formatZineSceneBadgeLabel(s3, 2, scenes)).toBe('SCENE 2');

      const onSelectScene = vi.fn();
      const onUpdateIsMagazineViewOpen = vi.fn();
      const composite = buildCompositeCanvasGraph(scenes, [], []);

      const { rerender, unmount } = render(
        <GraphPage
          {...baseGraphProps}
          scenes={scenes}
          activeSceneId="scene-1"
          data={composite}
          onSelectScene={onSelectScene}
          isMagazineViewOpen={false}
          onUpdateIsMagazineViewOpen={onUpdateIsMagazineViewOpen}
        />
      );

      // Collapsed rail initializes collapsed on multi-scene completed graphs -> shows 1 and 2 (NOT 1 and 3)
      expect(screen.getByTestId('roots-collapsed-scene-scene-1')).toHaveTextContent('1');
      expect(screen.getByTestId('roots-collapsed-scene-scene-3')).toHaveTextContent('2');
      expect(screen.queryByTestId('roots-collapsed-scene-scene-2')).not.toBeInTheDocument();

      // Expand Roots panel to inspect numbered & muted unnumbered Bridge cards
      fireEvent.click(screen.getByRole('button', { name: 'Expand Roots' }));

      expect(screen.getByTestId('scene-stop-badge-scene-1')).toHaveTextContent('1');
      expect(screen.getByTestId('scene-stop-badge-scene-2')).toHaveTextContent('link');
      expect(screen.getByTestId('scene-stop-badge-scene-3')).toHaveTextContent('2');
      expect(screen.getByTestId('scene-bridge-outcome-scene-2')).toHaveTextContent('Direct Connection');
      expect(screen.getByTestId('scene-bridge-outcome-scene-2')).toHaveTextContent('Read in Zine');

      // Clicking muted Bridge card opens Zine and MUST NOT call onSelectScene
      fireEvent.click(screen.getByTestId('scene-pill-scene-2'));
      expect(onUpdateIsMagazineViewOpen).toHaveBeenCalledWith(true);
      expect(onSelectScene).not.toHaveBeenCalled();

      // Clicking muted Bridge card when Zine is already open does NOT toggle it closed or select scene-2
      onUpdateIsMagazineViewOpen.mockClear();
      rerender(
        <GraphPage
          {...baseGraphProps}
          scenes={scenes}
          activeSceneId="scene-1"
          data={composite}
          onSelectScene={onSelectScene}
          isMagazineViewOpen={true}
          onUpdateIsMagazineViewOpen={onUpdateIsMagazineViewOpen}
        />
      );
      fireEvent.click(screen.getByTestId('scene-pill-scene-2'));
      expect(onUpdateIsMagazineViewOpen).not.toHaveBeenCalled();
      expect(onSelectScene).not.toHaveBeenCalled();
      unmount();
    });

    it('4. renders truthful 2 SCENES masthead, unnumbered DIRECT CONNECTION interlude, excludes 0-node bridge from menu, and scrolls to section anchor (closed->open & already-open)', async () => {
      const s1 = makeCuratedScene(0, 'Radiohead', 'radiohead-gb', {
        curatedSceneName: 'Modern Art Rock',
        synthesisRationale: 'Chapter one editorial.',
      });
      const directB1 = normalizeProjectScene(
        {
          ...createEmptyProjectScene(1, 'Radiohead::The Smile'),
          seedIds: ['radiohead-gb', 'the-smile-gb'],
          customName: 'Bridge Scene',
          isAutoBridge: true,
          bridgeSourceSceneIds: ['scene-1', 'scene-3'],
          bridgeOutcome: 'direct_connection',
          synthesisRationale: 'Direct lineage binds both records.',
          status: 'completed',
          graphData: { nodes: [], links: [] },
        },
        1
      );
      const s3 = makeCuratedScene(2, 'The Smile', 'the-smile-gb', {
        curatedSceneName: 'Motorik Art Punk',
        synthesisRationale: 'Chapter two editorial.',
      });
      const scenes = [s1, directB1, s3];
      const onClearAnchor = vi.fn();

      const originalScrollIntoView = Element.prototype.scrollIntoView;
      const scrollIntoViewMock = vi.fn();
      Element.prototype.scrollIntoView = scrollIntoViewMock;

      try {
        const panelBaseProps: any = {
          projectId: 'proj-direct-1',
          projectName: 'Radiohead + The Smile',
          selectedNode: null,
          activeNodes: [...s1.graphData.nodes, ...s3.graphData.nodes],
          detailsCache: new Map(),
          onUpdateDetailsCache: vi.fn(),
          loadingNodeIds: new Set(),
          onTogglePinNode: vi.fn(),
          pinnedNodes: new Set(),
          error: null,
          graphData: s1.graphData,
          libraryArtists: [],
          seedArtists: ['Radiohead', 'The Smile'],
          onAddArtist: vi.fn(),
          isCollapsed: false,
          onToggleCollapse: vi.fn(),
          isSmallScreen: false,
          onNodeClick: vi.fn(),
          isGlobalLoading: false,
          unreadCount: 0,
          onMagazineViewToggle: vi.fn(),
          chatHistories: new Map(),
          onUpdateChatHistories: vi.fn(),
          onAddToStack: vi.fn(),
          isGuest: false,
          user: { uid: 'owner-1', email: 'owner@zcene.online' },
          scenes,
          activeSceneId: 'scene-1',
          overarchingRationale: 'Shared lineage unites both movements.',
          onClearPendingZineSectionAnchor: onClearAnchor,
        };

        const { rerender } = render(
          <DetailsPanel
            {...panelBaseProps}
            isMagazineViewOpen={false}
            pendingZineSectionAnchor={null}
          />
        );

        // Transition closed -> open with anchor pointing to Bridge section
        rerender(
          <DetailsPanel
            {...panelBaseProps}
            isMagazineViewOpen={true}
            pendingZineSectionAnchor={{ sceneKey: 'scene-2', timestamp: 100 }}
          />
        );

        const overarching = screen.getByTestId('overarching-zine-section');
        expect(overarching).toHaveTextContent('2 SCENES');
        expect(overarching).not.toHaveTextContent('3 SCENES');

        expect(screen.getByTestId('zine-scene-section-scene-1')).toHaveTextContent('SCENE 1');
        expect(screen.getByTestId('zine-scene-section-scene-2')).toHaveTextContent('DIRECT CONNECTION');
        expect(screen.getByTestId('zine-scene-section-scene-2').textContent?.match(/DIRECT CONNECTION/g)?.length).toBe(1);
        expect(screen.getByTestId('zine-scene-section-scene-3')).toHaveTextContent('SCENE 2');

        await waitFor(() => {
          expect(onClearAnchor).toHaveBeenCalledTimes(1);
        });
        expect(scrollIntoViewMock).toHaveBeenCalled();

        // Filter to Scene 1 inside Zine View Menu -> verify Bridge is excluded from filter menu options
        fireEvent.click(screen.getByTestId('zine-view-menu-trigger'));
        const menu = screen.getByTestId('zine-view-menu-popover');
        expect(within(menu).queryByText('Bridge Scene')).not.toBeInTheDocument();
        fireEvent.click(within(menu).getByText('Modern Art Rock'));
        expect(screen.queryByTestId('zine-scene-section-scene-2')).not.toBeInTheDocument();

        // Re-trigger anchor while Zine is ALREADY OPEN with active Scene 1 filter -> clears filter & scrolls to Bridge section
        onClearAnchor.mockClear();
        scrollIntoViewMock.mockClear();
        rerender(
          <DetailsPanel
            {...panelBaseProps}
            isMagazineViewOpen={true}
            pendingZineSectionAnchor={{ sceneKey: 'scene-2', timestamp: 200 }}
          />
        );

        await waitFor(() => {
          expect(screen.getByTestId('zine-scene-section-scene-2')).toBeInTheDocument();
          expect(onClearAnchor).toHaveBeenCalledTimes(1);
        });
        expect(scrollIntoViewMock).toHaveBeenCalled();
      } finally {
        Element.prototype.scrollIntoView = originalScrollIntoView;
      }
    });

    it('5. syncBridgeScenesForFlankingEdits updates and dirties a preserved 0-node Bridge Scene when a flanking root changes', () => {
      const s1 = makeCuratedScene(0, 'Radiohead', 'radiohead-gb');
      const directB1 = normalizeProjectScene(
        {
          ...createEmptyProjectScene(1, 'Radiohead::The Smile'),
          seedIds: ['radiohead-gb', 'the-smile-gb'],
          customName: 'Bridge Scene',
          isAutoBridge: true,
          bridgeSourceSceneIds: ['scene-1', 'scene-3'],
          bridgeOutcome: 'direct_connection',
          synthesisRationale: 'Direct overlap across both crates.',
          status: 'completed',
          graphData: { nodes: [], links: [] },
        },
        1
      );
      const s3Edited = normalizeProjectScene(
        {
          ...makeCuratedScene(2, 'The Smile', 'the-smile-gb'),
          seedArtists: 'Madball',
          seedIds: ['madball-us'],
          seedArtistIds: ['madball-us'],
        },
        2
      );

      const synced = syncBridgeScenesForFlankingEdits([s1, directB1, s3Edited]);
      expect(synced.syncedBridgeIds).toEqual(['scene-2']);
      expect(synced.scenes[1].seedArtists).toBe('Radiohead::Madball');
      expect(synced.scenes[1].status).toBe('idle');
      expect(synced.scenes[1].bridgeOutcome).toBeUndefined();
      expect(synced.scenes[1].synthesisRationale).toBe('');
      expect(synced.scenes[1].isAutoBridge).toBe(true);
    });
  });
});
