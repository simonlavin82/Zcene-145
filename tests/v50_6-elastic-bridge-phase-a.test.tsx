import React from 'react';
import fs from 'fs';
import path from 'path';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom';
import GraphPage from '../components/GraphPage';
import { buildPublicSharedZcenePayload } from '../App';
import {
  buildCompositeCanvasGraph,
  computeCompactCanvasSlotMap,
  createEmptyProjectScene,
  getSceneCenterOffset,
  isAutoBridgeSceneForPricing,
  isSceneCuratedOrCompleted,
  normalizeProjectScene,
  reorderProjectScenes,
  resolveCuratedSceneReorderOrder,
} from '../shared/multiSceneUtils';
import {
  extractAllowedZineNarrationTextsFromDoc,
  prepareZineNarrationText,
  sanitizeZineEditorialMarkdown,
} from '../shared/zineAudioText';
import {
  applyUnifiedSceneRename,
  reconcileDraftBridgeScenes,
} from '../utils/sceneUiUtils';
import type { ProjectScene } from '../types';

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

describe('V50.6 Elastic Bridge Phase A: 0-Node Safety, Compact Slots & Non-Editable UX', () => {
  const baseGraphProps: any = {
    data: { nodes: [], links: [] },
    allNodes: [],
    activeNodes: [],
    activeNodeIds: [],
    libraryArtists: [],
    detailsCache: new Map(),
    loadingNodeIds: new Set(),
    pinnedNodes: [],
    projectName: 'Miles + Willie',
    projectId: 'proj-phase-a',
    overarchingRationale: '',
    crossSceneLinks: [],
    generationType: 'Root Generation',
    userProfile: null,
    isMagazineViewOpen: false,
    onUpdateIsMagazineViewOpen: vi.fn(),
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
    seedArtists: 'Miles Davis',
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

  describe('Compact horizontal canvas slot math', () => {
    it('places S1 at x=1000 and S3 at x=2200 when B1 has 0 nodes while keeping S3.sceneIndex=2', () => {
      const s1 = makeCuratedScene(0, 'Miles Davis', 'miles-davis-us');
      const b1 = normalizeProjectScene(
        {
          ...createEmptyProjectScene(1, 'Miles Davis::Willie Nelson'),
          seedIds: ['miles-davis-us', 'willie-nelson-us'],
          isAutoBridge: true,
          bridgeSourceSceneIds: ['scene-1', 'scene-3'],
          bridgeOutcome: 'direct_connection',
          status: 'completed',
          synthesisRationale: 'Direct acoustic and session overlap links these two ecosystems without extra bridge acts.',
          graphData: { nodes: [], links: [] },
        },
        1
      );
      const s3 = makeCuratedScene(2, 'Willie Nelson', 'willie-nelson-us');

      const slotMap = computeCompactCanvasSlotMap([s1, b1, s3]);
      expect(slotMap.get('scene-1')).toBe(0);
      expect(slotMap.has('scene-2')).toBe(false);
      expect(slotMap.get('scene-3')).toBe(1);

      const composite = buildCompositeCanvasGraph(
        [s1, b1, s3],
        [],
        [
          { nodeId: 'scene-1::miles-davis-us', x: 1000, y: 1000 },
          { nodeId: 'scene-3::willie-nelson-us', x: 3400, y: 1000 },
        ]
      );
      const n1 = composite.nodes.find((n) => n.id === 'scene-1::miles-davis-us');
      const n3 = composite.nodes.find((n) => n.id === 'scene-3::willie-nelson-us');
      expect(n1?.x).toBe(1000);
      expect(n3?.x).toBe(2200);
      expect(s3.sceneIndex).toBe(2);
    });

    it('keeps populated 3-scene boards unchanged at 1000 / 2200 / 3400', () => {
      const s1 = makeCuratedScene(0, 'Miles Davis', 'miles-davis-us');
      const b1 = makeCuratedScene(1, 'Miles Davis::Willie Nelson', 'miles-davis-us', {
        isAutoBridge: true,
        bridgeSourceSceneIds: ['scene-1', 'scene-3'],
      });
      const s3 = makeCuratedScene(2, 'Willie Nelson', 'willie-nelson-us');

      const composite = buildCompositeCanvasGraph([s1, b1, s3], [], []);
      expect(composite.nodes.find((n) => n.sceneId === 'scene-1')?.x).toBe(1000);
      expect(composite.nodes.find((n) => n.sceneId === 'scene-2')?.x).toBe(2200);
      expect(composite.nodes.find((n) => n.sceneId === 'scene-3')?.x).toBe(3400);
    });

    it('allows reorderProjectScenes across a 0-node completed Bridge Scene and remaps bridgeSourceSceneIds', () => {
      const s1 = makeCuratedScene(0, 'Miles Davis', 'miles-davis-us');
      const b1 = normalizeProjectScene(
        {
          ...createEmptyProjectScene(1, 'Miles Davis::Willie Nelson'),
          seedIds: ['miles-davis-us', 'willie-nelson-us'],
          isAutoBridge: true,
          bridgeSourceSceneIds: ['scene-1', 'scene-3'],
          bridgeOutcome: 'direct_connection',
          status: 'completed',
          graphData: { nodes: [], links: [] },
        },
        1
      );
      const s3 = makeCuratedScene(2, 'Willie Nelson', 'willie-nelson-us');

      const plan = resolveCuratedSceneReorderOrder([s1, b1, s3], 2, 'left');
      expect(plan.canReorder).toBe(true);
      expect(plan.orderedOldIndices).toEqual([2, 1, 0]);
      expect(plan.movedToIndex).toBe(0);

      const result = reorderProjectScenes({
        scenes: [s1, b1, s3],
        fromIndex: 2,
        toIndex: plan.movedToIndex,
        targetOrder: plan.orderedOldIndices,
        canvasLayout: [
          { nodeId: 'scene-1::miles-davis-us', x: 1000, y: 1000 },
          { nodeId: 'scene-3::willie-nelson-us', x: 2200, y: 1000 },
        ],
      });
      expect(result.didReorder).toBe(true);
      expect(result.reorderedScenes[0].seedArtists).toBe('Willie Nelson');
      expect(result.reorderedScenes[0].sceneId).toBe('scene-1');
      expect(result.reorderedCanvasLayout.find((c) => c.nodeId === 'scene-1::willie-nelson-us')?.x).toBe(1000);
      expect(result.reorderedScenes[1].isAutoBridge).toBe(true);
      expect(result.reorderedScenes[1].sceneId).toBe('scene-2');
      expect(result.reorderedScenes[1].bridgeSourceSceneIds).toEqual(['scene-1', 'scene-3']);
      expect(result.reorderedScenes[2].seedArtists).toBe('Miles Davis');
      expect(result.reorderedScenes[2].sceneId).toBe('scene-3');
      expect(result.reorderedCanvasLayout.find((c) => c.nodeId === 'scene-3::miles-davis-us')?.x).toBe(2200);
    });
  });

  describe('0-node persistence, TTS verification, and share payload parity', () => {
    it('preserves a 0-node direct_connection Bridge Scene in TTS extraction and public share payload', () => {
      const bridgeEditorial =
        'Miles Davis and Willie Nelson already share direct session lineage through late-60s crossover engineering, requiring no intermediate bridge roster to link their two ecosystems.';
      const s1 = makeCuratedScene(0, 'Miles Davis', 'miles-davis-us');
      const b1 = normalizeProjectScene(
        {
          ...createEmptyProjectScene(1, 'Miles Davis::Willie Nelson'),
          isAutoBridge: true,
          bridgeSourceSceneIds: ['scene-1', 'scene-3'],
          bridgeOutcome: 'direct_connection',
          status: 'completed',
          synthesisRationale: bridgeEditorial,
          graphData: { nodes: [], links: [] },
        },
        1
      );
      const s3 = makeCuratedScene(2, 'Willie Nelson', 'willie-nelson-us');

      expect(isSceneCuratedOrCompleted(b1)).toBe(true);

      const allowed = extractAllowedZineNarrationTextsFromDoc({
        scenes: JSON.stringify([s1, b1, s3]),
      });
      const clientExpected = prepareZineNarrationText(
        sanitizeZineEditorialMarkdown(bridgeEditorial, 0)
      );
      expect(allowed.has(clientExpected)).toBe(true);

      const sharedPayload = buildPublicSharedZcenePayload(
        {
          name: 'Miles + Willie',
          scenes: JSON.stringify([s1, b1, s3]),
          seedArtists: 'Miles Davis::Willie Nelson',
        },
        'owner-1'
      );
      const parsedShared = JSON.parse(String(sharedPayload.scenes));
      expect(parsedShared).toHaveLength(3);
      expect(parsedShared[1].isAutoBridge).toBe(true);
      expect(parsedShared[1].bridgeOutcome).toBe('direct_connection');
      expect(parsedShared[1].synthesisRationale).toBe(bridgeEditorial);

      const appSrc = fs.readFileSync(path.resolve(__dirname, '../App.tsx'), 'utf8');
      expect(appSrc).toContain('const curatedScenes = (scenesRef.current || []).filter(isSceneCuratedOrCompleted);');
    });
  });

  describe('Non-editable Bridge Scene UX & metadata stamping', () => {
    it('stamps isAutoBridge and bridgeSourceSceneIds on reconcileDraftBridgeScenes and keeps curated rename safe', () => {
      const s1 = normalizeProjectScene(
        { ...createEmptyProjectScene(0, 'Miles Davis'), seedIds: ['miles-davis-us'] },
        0
      );
      const s2 = normalizeProjectScene(
        { ...createEmptyProjectScene(1, 'Willie Nelson'), seedIds: ['willie-nelson-us'] },
        1
      );
      const reconciled = reconcileDraftBridgeScenes({
        scenes: [s1, s2],
        activeSceneId: 'scene-2',
        editedSceneId: 'scene-2',
        autoManagedBridgeIds: new Set(),
        dismissedBridgeGaps: new Set(),
      });
      expect(reconciled.scenes).toHaveLength(3);
      expect(reconciled.scenes[1].isAutoBridge).toBe(true);
      expect(reconciled.scenes[1].bridgeSourceSceneIds).toEqual(['scene-1', 'scene-3']);

      const renamed = applyUnifiedSceneRename(reconciled.scenes, 'scene-2', 'Acoustic Crossroads');
      expect(renamed.scenes[1].isAutoBridge).toBe(true);
      expect(isAutoBridgeSceneForPricing(renamed.scenes[1], renamed.scenes)).toBe(true);
    });

    it('keeps draft Bridge card collapsed with 0T Bundled badge and Remove-only menu', () => {
      const s1 = normalizeProjectScene(
        { ...createEmptyProjectScene(0, 'Miles Davis'), seedIds: ['miles-davis-us'], status: 'idle' },
        0
      );
      const b1 = normalizeProjectScene(
        {
          ...createEmptyProjectScene(1, 'Miles Davis::Willie Nelson'),
          seedIds: ['miles-davis-us', 'willie-nelson-us'],
          customName: 'Bridge Scene',
          title: 'Bridge Scene',
          name: 'Bridge Scene',
          isAutoBridge: true,
          bridgeSourceSceneIds: ['scene-1', 'scene-3'],
          status: 'idle',
        },
        1
      );
      const s3 = normalizeProjectScene(
        { ...createEmptyProjectScene(2, 'Willie Nelson'), seedIds: ['willie-nelson-us'], status: 'idle' },
        2
      );

      render(
        <GraphPage
          {...baseGraphProps}
          scenes={[s1, b1, s3]}
          activeSceneId="scene-2"
          seedArtists="Miles Davis::Willie Nelson"
        />
      );

      const bridgeCard = screen.getByTestId('scene-pill-scene-2');
      expect(bridgeCard.getAttribute('data-expanded')).toBe('false');
      expect(screen.getByTestId('scene-bridge-pricing-badge-scene-2')).toHaveTextContent('0T Bundled');
      fireEvent.click(bridgeCard);
      expect(bridgeCard.getAttribute('data-expanded')).toBe('false');
      expect(screen.queryByTestId('seed-input')).not.toBeInTheDocument();

      fireEvent.click(screen.getByTestId('scene-menu-trigger-scene-2'));
      expect(screen.queryByTestId('edit-roots-scene-scene-2')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Rename$/i })).not.toBeInTheDocument();
      expect(screen.getByTestId('remove-scene-scene-2')).toBeInTheDocument();
    });

    it('renders Direct Connection and Bridge Skipped badges on curated 0-node Bridge cards and keeps Rename available', () => {
      const s1 = makeCuratedScene(0, 'Miles Davis', 'miles-davis-us');
      const directB1 = normalizeProjectScene(
        {
          ...createEmptyProjectScene(1, 'Miles Davis::Willie Nelson'),
          seedIds: ['miles-davis-us', 'willie-nelson-us'],
          customName: 'Bridge Scene',
          isAutoBridge: true,
          bridgeSourceSceneIds: ['scene-1', 'scene-3'],
          bridgeOutcome: 'direct_connection',
          status: 'completed',
          graphData: { nodes: [], links: [] },
        },
        1
      );
      const s3 = makeCuratedScene(2, 'Willie Nelson', 'willie-nelson-us');

      const { rerender } = render(
        <GraphPage
          {...baseGraphProps}
          scenes={[s1, directB1, s3]}
          activeSceneId="scene-1"
          data={s1.graphData}
        />
      );

      expect(screen.getByTestId('scene-bridge-outcome-scene-2')).toHaveTextContent('Direct Connection');
      fireEvent.click(screen.getByTestId('scene-pill-scene-2'));
      expect(screen.getByTestId('scene-pill-scene-2').getAttribute('data-expanded')).toBe('false');
      expect(screen.queryByTestId('seed-input')).not.toBeInTheDocument();

      fireEvent.click(screen.getByTestId('scene-menu-trigger-scene-2'));
      expect(screen.queryByTestId('edit-roots-scene-scene-2')).not.toBeInTheDocument();
      expect(screen.getByText('Rename')).toBeInTheDocument();

      rerender(
        <GraphPage
          {...baseGraphProps}
          scenes={[s1, { ...directB1, bridgeOutcome: 'degraded' }, s3]}
          activeSceneId="scene-1"
          data={s1.graphData}
        />
      );
      expect(screen.getByTestId('scene-bridge-outcome-scene-2')).toHaveTextContent('Bridge Skipped');
    });
  });

  describe('Phase A shared file parity check', () => {
    it('keeps shared/multiSceneUtils.ts and types.ts byte-identical with functions/src copies', () => {
      const rootMulti = fs.readFileSync(path.resolve(__dirname, '../shared/multiSceneUtils.ts'), 'utf8');
      const fnMulti = fs.readFileSync(
        path.resolve(__dirname, '../functions/src/shared/multiSceneUtils.ts'),
        'utf8'
      );
      expect(rootMulti).toBe(fnMulti);

      const rootTypes = fs.readFileSync(path.resolve(__dirname, '../types.ts'), 'utf8');
      const fnTypes = fs.readFileSync(path.resolve(__dirname, '../functions/src/types.ts'), 'utf8');
      expect(rootTypes).toBe(fnTypes);
    });
  });
});
