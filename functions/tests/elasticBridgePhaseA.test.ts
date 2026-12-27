import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  createEmptyProjectScene,
  normalizeProjectScene,
  isAutoBridgeSceneForPricing,
  computeBatchScenesTokenCost,
  isSceneCuratedOrCompleted,
  isCompletedEditorialBridge,
} from '../src/shared/multiSceneUtils';
import { computeBaseProjectTokenCost } from '../src/shared/tokenEconomy';
import { computeUncompletedScenesRefundCost } from '../src/tokenWallet';
import { resolvePipelineWorkerRouting } from '../src/executeCurationPipeline';
import {
  isStructuralBridgeSceneOnBoard,
  resolveBundledBridgeDegradationPlan,
  pickNextUncuratedScene,
} from '../src/processCurationJob';
import type { ProjectScene } from '../src/types';

const makePopulatedScene = (
  index: number,
  seedArtists: string,
  seedIds: string[],
  overrides: Partial<ProjectScene> = {}
): ProjectScene =>
  normalizeProjectScene(
    {
      ...createEmptyProjectScene(index, seedArtists),
      seedIds,
      seedArtistIds: seedIds,
      curatedSeedArtists: seedArtists,
      status: 'completed',
      graphData: {
        nodes: [
          {
            id: `scene-${index + 1}::${seedIds[0]}`,
            canonicalId: seedIds[0],
            label: seedArtists.split('::')[0],
            type: 'artist',
            group: 0,
            isSeed: true,
          },
        ],
        links: [],
      },
      ...overrides,
    },
    index
  );

describe('Phase A: Elastic Bridge Schema, Anti-Spoof Pricing, Worker Routing & Graceful 0T Degradation', () => {
  describe('Anti-spoof pricing guard in isAutoBridgeSceneForPricing', () => {
    const s1 = makePopulatedScene(0, 'Radiohead', ['radiohead-gb']);
    const s3 = makePopulatedScene(2, 'Madball', ['madball-us']);

    it('bills 10T when a crafted isAutoBridge: true payload includes an extra non-neighbor seed', () => {
      const spoofed = normalizeProjectScene(
        {
          ...createEmptyProjectScene(1, 'Radiohead::Madball::Deftones'),
          seedIds: ['radiohead-gb', 'madball-us', 'deftones-us'],
          customName: 'Bridge Scene',
          isAutoBridge: true,
        },
        1
      );
      const board = [s1, spoofed, s3];
      expect(isAutoBridgeSceneForPricing(spoofed, board)).toBe(false);
      expect(computeBaseProjectTokenCost(3, false, false, true)).toBe(10);
      expect(
        computeBatchScenesTokenCost({ batchScenes: [spoofed], allBoardScenes: board }).totalCost
      ).toBe(10);
    });

    it('bills 10T when a crafted isAutoBridge: true payload sits at a non-flanked index (first or last)', () => {
      const firstBridge = normalizeProjectScene(
        {
          ...createEmptyProjectScene(0, 'Radiohead::Madball'),
          seedIds: ['radiohead-gb', 'madball-us'],
          isAutoBridge: true,
        },
        0
      );
      const boardFirst = [firstBridge, s1, s3];
      expect(isAutoBridgeSceneForPricing(firstBridge, boardFirst)).toBe(false);
      expect(
        computeBatchScenesTokenCost({ batchScenes: [firstBridge], allBoardScenes: boardFirst }).totalCost
      ).toBe(10);

      const lastBridge = normalizeProjectScene(
        {
          ...createEmptyProjectScene(2, 'Radiohead::Madball'),
          seedIds: ['radiohead-gb', 'madball-us'],
          isAutoBridge: true,
        },
        2
      );
      const boardLast = [s1, s3, lastBridge];
      expect(isAutoBridgeSceneForPricing(lastBridge, boardLast)).toBe(false);
      expect(
        computeBatchScenesTokenCost({ batchScenes: [lastBridge], allBoardScenes: boardLast }).totalCost
      ).toBe(10);
    });

    it('bills 10T when a crafted isAutoBridge: true payload has overlapping neighbors or active discovery filters', () => {
      const sOverlap = makePopulatedScene(2, 'Radiohead::Madball', ['radiohead-gb', 'madball-us']);
      const midOverlap = normalizeProjectScene(
        {
          ...createEmptyProjectScene(1, 'Radiohead::Madball'),
          seedIds: ['radiohead-gb', 'madball-us'],
          isAutoBridge: true,
        },
        1
      );
      expect(isAutoBridgeSceneForPricing(midOverlap, [s1, midOverlap, sOverlap])).toBe(false);

      const filteredBridge = normalizeProjectScene(
        {
          ...createEmptyProjectScene(1, 'Radiohead::Madball'),
          seedIds: ['radiohead-gb', 'madball-us'],
          isAutoBridge: true,
          discoveryFilters: { includeGenres: ['Shoegaze'] },
        },
        1
      );
      expect(isAutoBridgeSceneForPricing(filteredBridge, [s1, filteredBridge, s3])).toBe(false);
      expect(
        computeBatchScenesTokenCost({
          batchScenes: [filteredBridge],
          allBoardScenes: [s1, filteredBridge, s3],
        }).totalCost
      ).toBe(10);
    });

    it('keeps a legitimate flanked isAutoBridge: true scene at 0T bundled / 5T solo after a post-curation Zine rename', () => {
      const renamedBridge = normalizeProjectScene(
        {
          ...createEmptyProjectScene(1, 'Radiohead::Madball'),
          seedIds: ['radiohead-gb', 'madball-us'],
          customName: 'Oxford Meets NYCHC',
          title: 'Oxford Meets NYCHC',
          name: 'Oxford Meets NYCHC',
          isAutoBridge: true,
          bridgeSourceSceneIds: ['scene-1', 'scene-3'],
        },
        1
      );
      const board = [s1, renamedBridge, s3];
      expect(isAutoBridgeSceneForPricing(renamedBridge, board)).toBe(true);
      expect(
        computeBatchScenesTokenCost({
          batchScenes: [
            { ...s1, graphData: { nodes: [], links: [] } },
            renamedBridge,
            { ...s3, graphData: { nodes: [], links: [] } },
          ],
          allBoardScenes: board,
        }).totalCost
      ).toBe(10);
      expect(
        computeBatchScenesTokenCost({
          batchScenes: [renamedBridge],
          allBoardScenes: board,
        }).totalCost
      ).toBe(5);
    });
  });

  describe('Completion predicate and refund math for 0-node editorial bridges', () => {
    it('treats 0-node completed isAutoBridge scenes as completed in refund math and Baton Handoff ordering', () => {
      const s1 = makePopulatedScene(0, 'Radiohead', ['radiohead-gb']);
      const directBridge = normalizeProjectScene(
        {
          ...createEmptyProjectScene(1, 'Radiohead::Madball'),
          seedIds: ['radiohead-gb', 'madball-us'],
          isAutoBridge: true,
          bridgeSourceSceneIds: ['scene-1', 'scene-3'],
          bridgeOutcome: 'direct_connection',
          status: 'completed',
          synthesisRationale: 'Both scenes interlock directly through shared late-90s production circles.',
          graphData: { nodes: [], links: [] },
        },
        1
      );
      const s3Unmapped = normalizeProjectScene(
        {
          ...createEmptyProjectScene(2, 'Madball'),
          seedIds: ['madball-us'],
          status: 'idle',
          graphData: { nodes: [], links: [] },
        },
        2
      );

      expect(isCompletedEditorialBridge(directBridge)).toBe(true);
      expect(isSceneCuratedOrCompleted(directBridge)).toBe(true);
      expect(isSceneCuratedOrCompleted(s3Unmapped)).toBe(false);

      const remaining = [s1, directBridge, s3Unmapped].filter((s) => !isSceneCuratedOrCompleted(s));
      expect(remaining.map((s) => s.sceneId)).toEqual(['scene-3']);

      const refund = computeUncompletedScenesRefundCost({
        scenes: [s1, directBridge, s3Unmapped],
        targetSceneId: 'scene-3',
        batchHasPaidNonBridgeScene: true,
      });
      expect(refund).toBe(5);
    });
  });

  describe('Column 3 worker unification and cache guard', () => {
    it('defers standalone Bridge Scenes to Column 3 worker (shouldDeferToWorker: true)', () => {
      const s1 = makePopulatedScene(0, 'Radiohead', ['radiohead-gb']);
      const standaloneBridge = normalizeProjectScene(
        {
          ...createEmptyProjectScene(1, 'Radiohead::Madball'),
          seedIds: ['radiohead-gb', 'madball-us'],
          isAutoBridge: true,
          bridgeSourceSceneIds: ['scene-1', 'scene-3'],
          customName: 'Bridge Scene',
          status: 'idle',
        },
        1
      );
      const s3 = makePopulatedScene(2, 'Madball', ['madball-us']);

      const routing = resolvePipelineWorkerRouting({
        updatedScenes: [s1, standaloneBridge, s3],
        targetSceneId: 'scene-2',
        isUpfrontBatch: false,
      });
      expect(routing.hasOtherUncuratedScenes).toBe(false);
      expect(routing.shouldDeferToWorker).toBe(true);
      expect(routing.jobMode).toBe('standard');
    });

    it('guards canonical caches by OR-ing isBridgeScene into isComplexGeneration and skipping Step 0 Direct Hit', () => {
      const execSrc = fs.readFileSync(
        path.resolve(__dirname, '../src/executeCurationPipeline.ts'),
        'utf8'
      );
      const workerSrc = fs.readFileSync(
        path.resolve(__dirname, '../src/processCurationJob.ts'),
        'utf8'
      );

      expect(execSrc).toContain('artistList.length > 1 || hasActiveFilters || isBridgeScene');
      expect(workerSrc).toContain('s.isAutoBridge !== true');
      expect(workerSrc).toContain('isCurrentTargetBridge');
      expect(workerSrc).toContain('skipCooldown: true');
    });
  });

  describe('Graceful non-blocking 0T Bridge degradation on 5-scene boards', () => {
    it('degrades B1 without aborting B2, then completes board after B2 degrades', () => {
      const s1 = makePopulatedScene(0, 'Radiohead', ['radiohead-gb']);
      const b1 = normalizeProjectScene(
        {
          ...createEmptyProjectScene(1, 'Radiohead::Madball'),
          seedIds: ['radiohead-gb', 'madball-us'],
          isAutoBridge: true,
          bridgeSourceSceneIds: ['scene-1', 'scene-3'],
          customName: 'Bridge Scene 1',
          status: 'idle',
        },
        1
      );
      const s3 = makePopulatedScene(2, 'Madball', ['madball-us']);
      const b2 = normalizeProjectScene(
        {
          ...createEmptyProjectScene(3, 'Madball::Mogwai'),
          seedIds: ['madball-us', 'mogwai-gb'],
          isAutoBridge: true,
          bridgeSourceSceneIds: ['scene-3', 'scene-5'],
          customName: 'Bridge Scene 2',
          status: 'idle',
        },
        3
      );
      const s5 = makePopulatedScene(4, 'Mogwai', ['mogwai-gb']);

      const board = [s1, b1, s3, b2, s5];
      expect(isStructuralBridgeSceneOnBoard(b1, board)).toBe(true);
      expect(pickNextUncuratedScene([b1, b2], board)?.sceneId).toBe('scene-2');

      // Step 1: B1 fails in bundled 0T batch -> degrades and chains to B2
      const planB1 = resolveBundledBridgeDegradationPlan({
        scenes: board,
        targetSceneId: 'scene-2',
        targetSceneIndex: 1,
        artistList: ['radiohead-gb', 'madball-us'],
        batchHasPaidNonBridgeScene: true,
      });
      expect(planB1.shouldDegrade).toBe(true);
      expect(planB1.degradedScene?.status).toBe('completed');
      expect(planB1.degradedScene?.bridgeOutcome).toBe('degraded');
      expect(planB1.degradedScene?.isAutoBridge).toBe(true);
      expect(planB1.degradedScene?.graphData.nodes).toEqual([]);
      expect(planB1.remainingUncuratedScenes.map((s) => s.sceneId)).toEqual(['scene-4']);
      expect(planB1.nextScene?.sceneId).toBe('scene-4');

      // Step 2: B2 fails in bundled 0T batch -> degrades with 0 remaining so Step 3B runs
      const planB2 = resolveBundledBridgeDegradationPlan({
        scenes: planB1.updatedScenes,
        targetSceneId: 'scene-4',
        targetSceneIndex: 3,
        artistList: ['madball-us', 'mogwai-gb'],
        batchHasPaidNonBridgeScene: true,
      });
      expect(planB2.shouldDegrade).toBe(true);
      expect(planB2.degradedScene?.status).toBe('completed');
      expect(planB2.degradedScene?.bridgeOutcome).toBe('degraded');
      expect(planB2.remainingUncuratedScenes).toEqual([]);
      expect(planB2.nextScene).toBeUndefined();
    });

    it('does NOT silently degrade a standalone 5T Bridge Scene failure', () => {
      const s1 = makePopulatedScene(0, 'Radiohead', ['radiohead-gb']);
      const b1 = normalizeProjectScene(
        {
          ...createEmptyProjectScene(1, 'Radiohead::Madball'),
          seedIds: ['radiohead-gb', 'madball-us'],
          isAutoBridge: true,
          bridgeSourceSceneIds: ['scene-1', 'scene-3'],
          customName: 'Bridge Scene',
          status: 'idle',
        },
        1
      );
      const s3 = makePopulatedScene(2, 'Madball', ['madball-us']);

      const standalonePlan = resolveBundledBridgeDegradationPlan({
        scenes: [s1, b1, s3],
        targetSceneId: 'scene-2',
        targetSceneIndex: 1,
        artistList: ['radiohead-gb', 'madball-us'],
        batchHasPaidNonBridgeScene: false,
      });
      expect(standalonePlan.shouldDegrade).toBe(false);
    });
  });
});
