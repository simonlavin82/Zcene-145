import { DiscoveryFilters, ERA_MAX_BOUND, ERA_MIN_BOUND, GraphData, Node, ProjectScene } from '../types';
import { CacheVerdict, RoutingDecision, deriveRoutingDecision, hasActiveDiscoveryFilters } from '../services/cacheQualification';
import {
  MAX_SCENES_PER_PROJECT,
  ProjectCardMetrics,
  canonicalizeProjectScenes,
  computeBatchScenesTokenCost,
  createEmptyProjectScene,
  getAllProjectSeedArtistsList,
  getSceneCenterOffset,
  isCanonicalSeedMatch,
  isCrossoverSceneOnBoard,
  isSceneCuratedOrCompleted,
  normalizeCanonicalEntityId,
  normalizeCanonicalLabelId,
  normalizeCuratedSceneName,
  normalizeProjectScene,
  normalizeZineTitle,
  parseProjectScenes,
  resolveFallbackCuratedSceneNameFromGenre,
  resolveSceneSeedList,
  stripSceneNamespace,
  toSeedArtistsArray,
} from '../shared/multiSceneUtils';
import { INPUT_LIMITS, clampText } from '../shared/inputLimits';
import {
  cleanArtistDisplayName,
  isArtistIdMatch,
  normalizeArtistId,
  normalizeArtistMatchKey,
} from '../services/artistCacheService';

const DEFAULT_BRIDGE_SCENE_NAME_RE = /^bridge\s+scene(?:\s+\d+)?$/i;
const LEGACY_CROSSOVER_SCENE_NAME_RE = /^crossover(?:\s+\d+)?$/i;
const DEFAULT_STANDALONE_SCENE_NAME_RE = /^scene\s+\d+$/i;

export function isDefaultBridgeSceneName(name?: string | null): boolean {
  if (!name || typeof name !== 'string') return false;
  return DEFAULT_BRIDGE_SCENE_NAME_RE.test(name.trim());
}

export function isLegacyCrossoverSceneName(name?: string | null): boolean {
  if (!name || typeof name !== 'string') return false;
  return LEGACY_CROSSOVER_SCENE_NAME_RE.test(name.trim());
}

/**
 * Smart default numbering for default-named Bridge Scenes:
 * - 1 default Bridge Scene -> "Bridge Scene"
 * - 2+ default Bridge Scenes -> "Bridge Scene 1", "Bridge Scene 2", ...
 * Never overwrites custom-renamed Bridge Scenes or legacy "Crossover" scenes.
 */
export function renumberDefaultBridgeScenes(scenes: ProjectScene[]): ProjectScene[] {
  if (!Array.isArray(scenes) || scenes.length === 0) return scenes;

  const defaultBridgeIndices: number[] = [];
  scenes.forEach((scene, idx) => {
    const candidateName = (scene?.customName || '').trim();
    if (isDefaultBridgeSceneName(candidateName)) {
      defaultBridgeIndices.push(idx);
    }
  });

  if (defaultBridgeIndices.length === 0) return scenes;

  const useNumberedLabels = defaultBridgeIndices.length > 1;
  let bridgeOrdinal = 0;
  let didUpdate = false;

  const nextScenes = scenes.map((scene, idx) => {
    if (!defaultBridgeIndices.includes(idx)) return scene;
    bridgeOrdinal += 1;
    const targetLabel = useNumberedLabels ? `Bridge Scene ${bridgeOrdinal}` : 'Bridge Scene';
    const currentCustom = (scene.customName || '').trim();
    const currentTitle = (scene.title || '').trim();
    const currentName = (scene.name || '').trim();

    const nextTitle = !currentTitle || isDefaultBridgeSceneName(currentTitle) ? targetLabel : scene.title;
    const nextName = !currentName || isDefaultBridgeSceneName(currentName) ? targetLabel : scene.name;

    if (currentCustom === targetLabel && nextTitle === scene.title && nextName === scene.name) {
      return scene;
    }

    didUpdate = true;
    return normalizeProjectScene(
      {
        ...scene,
        customName: targetLabel,
        title: nextTitle,
        name: nextName,
      },
      scene.sceneIndex ?? idx
    );
  });

  return didUpdate ? nextScenes : scenes;
}

function getNormalizedSeedSlug(raw: string): string {
  return normalizeArtistMatchKey(raw);
}

export function combineBridgeSeeds(
  seedsA: string[],
  seedsB: string[]
): { seedArtists: string; seedIds: string[] } {
  const seenSlugs = new Set<string>();
  const combinedUnique: string[] = [];

  for (const raw of [...seedsA, ...seedsB]) {
    const trimmed = typeof raw === 'string' ? raw.trim() : '';
    if (!trimmed) continue;
    const slug = getNormalizedSeedSlug(trimmed);
    if (!slug || seenSlugs.has(slug)) continue;
    seenSlugs.add(slug);
    combinedUnique.push(trimmed);
  }

  const chosen =
    combinedUnique.length <= 5
      ? combinedUnique
      : Array.from(new Set([seedsA[0]?.trim(), seedsB[0]?.trim()].filter(Boolean) as string[]));

  return {
    seedArtists: chosen.join('::'),
    seedIds: chosen.map((s) => normalizeArtistId(s)).filter(Boolean),
  };
}

export function areAdjacentSeedListsDisjoint(seedsA: string[], seedsB: string[]): boolean {
  if (seedsA.length === 0 || seedsB.length === 0) return false;
  const slugsA = new Set(seedsA.map(getNormalizedSeedSlug).filter(Boolean));
  if (slugsA.size === 0) return false;
  for (const seed of seedsB) {
    const slug = getNormalizedSeedSlug(seed);
    if (!slug) continue;
    if (slugsA.has(slug)) return false;
  }
  return true;
}

export function isSceneStructuralOrNamedBridge(
  scene: ProjectScene | null | undefined,
  allScenes: ProjectScene[],
  autoManagedBridgeIds?: Set<string>
): boolean {
  if (!scene) return false;
  if (scene.isAutoBridge === true) return true;
  const sceneKey = scene.sceneId || scene.id || '';
  if (sceneKey && autoManagedBridgeIds?.has(sceneKey)) return true;
  if (isDefaultBridgeSceneName(scene.customName)) return true;
  if (isLegacyCrossoverSceneName(scene.customName)) return true;
  return isCrossoverSceneOnBoard(scene, allScenes);
}

export function formatDismissedBridgePairKey(seedsA: string[], seedsB: string[]): string {
  if (!areAdjacentSeedListsDisjoint(seedsA, seedsB)) return '';
  const normalizeSide = (seeds: string[]): string =>
    Array.from(new Set(seeds.map(getNormalizedSeedSlug).filter(Boolean)))
      .sort()
      .join(',');
  const sideA = normalizeSide(seedsA);
  const sideB = normalizeSide(seedsB);
  if (!sideA || !sideB) return '';
  return sideA <= sideB ? `${sideA}||${sideB}` : `${sideB}||${sideA}`;
}

export function isDraftUntouchedBridgeAtIndex(
  scenes: ProjectScene[],
  index: number
): boolean {
  if (!Array.isArray(scenes) || index <= 0 || index >= scenes.length - 1) {
    return false;
  }
  const target = scenes[index];
  if (!target || isSceneCuratedOrCompleted(target)) {
    return false;
  }
  if (target.isAutoBridge === true) {
    return true;
  }
  return isUntouchedBridgeScene({
    scene: target,
    sceneSeeds: toSeedArtistsArray(target.seedArtists),
    leftSeeds: toSeedArtistsArray(scenes[index - 1]?.seedArtists),
    rightSeeds: toSeedArtistsArray(scenes[index + 1]?.seedArtists),
    activeAnchorCount: countActiveDiscoveryAnchors(target.discoveryFilters),
  });
}

export function findDraftReorderTargetIndex(
  scenes: ProjectScene[],
  fromIndex: number,
  direction: 'left' | 'right'
): number {
  if (!Array.isArray(scenes) || fromIndex < 0 || fromIndex >= scenes.length) {
    return -1;
  }
  if ((scenes[fromIndex]?.graphData?.nodes?.length ?? 0) > 0) {
    return -1;
  }
  if (isDraftUntouchedBridgeAtIndex(scenes, fromIndex)) {
    return -1;
  }
  const delta = direction === 'left' ? -1 : 1;
  for (let cursor = fromIndex + delta; cursor >= 0 && cursor < scenes.length; cursor += delta) {
    // Law 44 curated boundary: draft reordering must never cross or swap with curated scenes
    if ((scenes[cursor]?.graphData?.nodes?.length ?? 0) > 0) {
      return -1;
    }
    if (isDraftUntouchedBridgeAtIndex(scenes, cursor)) {
      continue;
    }
    return cursor;
  }
  return -1;
}

export function pruneStaleDismissedBridgePairs(
  dismissedPairs: Set<string>,
  scenes: ProjectScene[],
  autoManagedBridgeIds?: Set<string>
): Set<string> {
  if (!dismissedPairs || dismissedPairs.size === 0 || !Array.isArray(scenes) || scenes.length < 2) {
    return new Set();
  }
  const activeAdjacentPairs = new Set<string>();
  for (let i = 0; i < scenes.length - 1; i++) {
    const left = scenes[i];
    const right = scenes[i + 1];
    if (
      isSceneStructuralOrNamedBridge(left, scenes, autoManagedBridgeIds) ||
      isSceneStructuralOrNamedBridge(right, scenes, autoManagedBridgeIds)
    ) {
      continue;
    }
    const pairKey = formatDismissedBridgePairKey(
      toSeedArtistsArray(left?.seedArtists),
      toSeedArtistsArray(right?.seedArtists)
    );
    if (pairKey) {
      activeAdjacentPairs.add(pairKey);
    }
  }
  const next = new Set<string>();
  dismissedPairs.forEach((pairKey) => {
    if (activeAdjacentPairs.has(pairKey)) {
      next.add(pairKey);
    }
  });
  return next;
}

export function pruneDanglingAutoBridgesAfterRemoval(params: {
  scenes: ProjectScene[];
  activeSceneId: string;
  autoManagedBridgeIds: Set<string>;
  dismissedBridgeGaps: Set<string>;
  preRemovalScenes?: ProjectScene[];
  removedSceneId?: string;
}): {
  scenes: ProjectScene[];
  activeSceneId: string;
  autoManagedBridgeIds: Set<string>;
  dismissedBridgeGaps: Set<string>;
} {
  const {
    scenes,
    activeSceneId,
    autoManagedBridgeIds,
    dismissedBridgeGaps,
    preRemovalScenes,
    removedSceneId,
  } = params;

  const survivingPreIndices: number[] = [];
  if (Array.isArray(preRemovalScenes) && preRemovalScenes.length > 0) {
    preRemovalScenes.forEach((sc, preIdx) => {
      const preKey = sc?.sceneId || sc?.id || `scene-${preIdx + 1}`;
      if (removedSceneId && preKey === removedSceneId) return;
      survivingPreIndices.push(preIdx);
    });
  }

  const tracked = scenes.map((scene, idx) => {
    const key = scene.sceneId || scene.id || `scene-${idx + 1}`;
    return {
      scene,
      beforeId: key,
      isAutoManaged: autoManagedBridgeIds.has(key),
      isActive: key === activeSceneId,
      preIndex: survivingPreIndices.length === scenes.length ? survivingPreIndices[idx] : -1,
    };
  });

  // Drop any untouched uncurated draft Bridge Scene that lost either adjacent standalone neighbor
  const filtered = tracked.filter((entry, idx) => {
    const isMapped = (entry.scene.graphData?.nodes?.length ?? 0) > 0;
    const hasCuratedSeeds = Boolean(
      typeof entry.scene.curatedSeedArtists === 'string' &&
        entry.scene.curatedSeedArtists.trim().length > 0
    );
    const activeAnchors = countActiveDiscoveryAnchors(entry.scene.discoveryFilters);
    const hasDefaultBridgeLabel =
      isDefaultBridgeSceneName(entry.scene.customName) ||
      isLegacyCrossoverSceneName(entry.scene.customName);

    if (isMapped || hasCuratedSeeds || activeAnchors > 0 || !hasDefaultBridgeLabel) {
      return true;
    }

    let isCandidateUntouchedBridge = true;
    if (Array.isArray(preRemovalScenes) && entry.preIndex >= 0) {
      const preScene = preRemovalScenes[entry.preIndex];
      const wasUntouchedBeforeRemoval = isUntouchedBridgeScene({
        scene: preScene,
        sceneSeeds: toSeedArtistsArray(preScene?.seedArtists),
        leftSeeds:
          entry.preIndex > 0 ? toSeedArtistsArray(preRemovalScenes[entry.preIndex - 1]?.seedArtists) : [],
        rightSeeds:
          entry.preIndex < preRemovalScenes.length - 1
            ? toSeedArtistsArray(preRemovalScenes[entry.preIndex + 1]?.seedArtists)
            : [],
        activeAnchorCount: countActiveDiscoveryAnchors(preScene?.discoveryFilters),
      });
      isCandidateUntouchedBridge = entry.isAutoManaged || wasUntouchedBeforeRemoval;
    }

    if (!isCandidateUntouchedBridge) return true;
    if (idx === 0 || idx === tracked.length - 1) return false;
    const left = tracked[idx - 1];
    const right = tracked[idx + 1];
    const leftSeeds = toSeedArtistsArray(left.scene.seedArtists);
    const rightSeeds = toSeedArtistsArray(right.scene.seedArtists);
    if (leftSeeds.length === 0 || rightSeeds.length === 0) return false;
    if (
      left.isAutoManaged ||
      right.isAutoManaged ||
      isDefaultBridgeSceneName(left.scene.customName) ||
      isDefaultBridgeSceneName(right.scene.customName) ||
      isLegacyCrossoverSceneName(left.scene.customName) ||
      isLegacyCrossoverSceneName(right.scene.customName)
    ) {
      return false;
    }
    return areAdjacentSeedListsDisjoint(leftSeeds, rightSeeds);
  });

  const safeList = filtered.length > 0 ? filtered : tracked.slice(0, 1);
  const oldToNew = new Map<string, string>();
  const reindexed = safeList.map((entry, idx) => {
    const newId = `scene-${idx + 1}`;
    oldToNew.set(entry.beforeId, newId);
    return normalizeProjectScene(
      {
        ...entry.scene,
        id: newId,
        sceneId: newId,
        sceneIndex: idx,
        centerOffset: getSceneCenterOffset(idx),
      },
      idx
    );
  });

  const renumbered = renumberDefaultBridgeScenes(reindexed);
  const nextAutoManaged = new Set<string>();
  safeList.forEach((entry, idx) => {
    if (entry.isAutoManaged) {
      nextAutoManaged.add(`scene-${idx + 1}`);
    }
  });

  const nextDismissed =
    renumbered.length <= 1
      ? new Set<string>()
      : pruneStaleDismissedBridgePairs(dismissedBridgeGaps, renumbered, nextAutoManaged);

  const activeEntryIdx = safeList.findIndex((e) => e.isActive);
  const nextActiveSceneId =
    activeEntryIdx !== -1 ? `scene-${activeEntryIdx + 1}` : renumbered[0]?.sceneId || 'scene-1';

  return {
    scenes: renumbered,
    activeSceneId: nextActiveSceneId,
    autoManagedBridgeIds: renumbered.length <= 1 ? new Set<string>() : nextAutoManaged,
    dismissedBridgeGaps: nextDismissed,
  };
}

export interface ReconcileDraftBridgeScenesParams {
  scenes: ProjectScene[];
  activeSceneId: string;
  editedSceneId?: string | null;
  reconcileAllPairs?: boolean;
  autoManagedBridgeIds: Set<string>;
  dismissedBridgeGaps: Set<string>;
  hasPendingMiddleInsert?: boolean;
}

export interface ReconcileDraftBridgeScenesResult {
  scenes: ProjectScene[];
  activeSceneId: string;
  autoManagedBridgeIds: Set<string>;
  dismissedBridgeGaps: Set<string>;
  didChange: boolean;
}

/**
 * Pure pre-curation Bridge Scene reconciliation:
 * 1. Syncs or prunes untouched auto-managed uncurated Bridge Scenes when neighbors change.
 * 2. Auto-inserts a collapsed Bridge Scene between disjoint adjacent standalone scenes
 *    (respecting MAX_SCENES_PER_PROJECT, dismissed gaps, and Law 44 curated boundaries).
 * 3. Preserves focus on the user's edited scene and applies smart Bridge Scene numbering.
 */
export function reconcileDraftBridgeScenes(
  params: ReconcileDraftBridgeScenesParams
): ReconcileDraftBridgeScenesResult {
  const {
    scenes,
    activeSceneId,
    editedSceneId = null,
    reconcileAllPairs = false,
    autoManagedBridgeIds,
    dismissedBridgeGaps,
    hasPendingMiddleInsert = false,
  } = params;

  const noop = {
    scenes,
    activeSceneId,
    autoManagedBridgeIds: new Set(autoManagedBridgeIds),
    dismissedBridgeGaps: new Set(dismissedBridgeGaps),
    didChange: false,
  };

  if (!Array.isArray(scenes) || scenes.length === 0) return noop;
  if (editedSceneId) {
    const editedInitialIdx = scenes.findIndex((s) => (s.sceneId || s.id) === editedSceneId);
    if (editedInitialIdx === -1) return noop;
    if ((scenes[editedInitialIdx]?.graphData?.nodes?.length ?? 0) > 0) return noop;
  } else if (!reconcileAllPairs) {
    return noop;
  }

  interface TrackedScene {
    scene: ProjectScene;
    beforeId: string | null;
    isAutoManaged: boolean;
    isActive: boolean;
    isEdited: boolean;
  }

  let working: TrackedScene[] = scenes.map((scene, idx) => {
    const key = scene.sceneId || scene.id || `scene-${idx + 1}`;
    return {
      scene,
      beforeId: key,
      isAutoManaged: autoManagedBridgeIds.has(key) || (reconcileAllPairs && isDraftUntouchedBridgeAtIndex(scenes, idx)),
      isActive: key === activeSceneId,
      isEdited: Boolean(editedSceneId && key === editedSceneId),
    };
  });

  let didMutateStructureOrBridge = false;

  // A. Sync or prune existing untouched auto-managed uncurated Bridge Scenes
  const nextWorking: TrackedScene[] = [];
  for (let i = 0; i < working.length; i++) {
    const item = working[i];
    const isMapped = (item.scene.graphData?.nodes?.length ?? 0) > 0;
    if (!item.isAutoManaged || isMapped) {
      nextWorking.push(item);
      continue;
    }

    const left = i > 0 ? working[i - 1] : null;
    const right = i < working.length - 1 ? working[i + 1] : null;
    const leftSeeds = left ? toSeedArtistsArray(left.scene.seedArtists) : [];
    const rightSeeds = right ? toSeedArtistsArray(right.scene.seedArtists) : [];

    const validNeighbors =
      Boolean(left && right) &&
      !left!.isAutoManaged &&
      !right!.isAutoManaged &&
      !isDefaultBridgeSceneName(left!.scene.customName) &&
      !isDefaultBridgeSceneName(right!.scene.customName) &&
      !isLegacyCrossoverSceneName(left!.scene.customName) &&
      !isLegacyCrossoverSceneName(right!.scene.customName) &&
      areAdjacentSeedListsDisjoint(leftSeeds, rightSeeds);

    if (!validNeighbors) {
      didMutateStructureOrBridge = true;
      continue;
    }

    const combined = combineBridgeSeeds(leftSeeds, rightSeeds);
    if (combined.seedArtists !== (item.scene.seedArtists || '')) {
      didMutateStructureOrBridge = true;
      nextWorking.push({
        ...item,
        scene: normalizeProjectScene(
          {
            ...item.scene,
            seedArtists: combined.seedArtists,
            seedIds: combined.seedIds,
            seedArtistIds: combined.seedIds,
          },
          item.scene.sceneIndex ?? i
        ),
      });
    } else {
      nextWorking.push(item);
    }
  }
  working = nextWorking;

  const workingAutoIds = new Set<string>();
  working.forEach((item, idx) => {
    if (item.isAutoManaged) {
      workingAutoIds.add(item.scene.sceneId || item.scene.id || item.beforeId || `scene-${idx + 1}`);
    }
  });
  const workingPlainScenes = working.map((w) => w.scene);
  const activeDismissed =
    working.length <= 1
      ? new Set<string>()
      : pruneStaleDismissedBridgePairs(dismissedBridgeGaps, workingPlainScenes, workingAutoIds);

  // B. Auto-insert collapsed Bridge Scene between disjoint adjacent standalone draft scenes
  if (!hasPendingMiddleInsert && working.length < MAX_SCENES_PER_PROJECT) {
    const tryInsertBetween = (leftIndex: number, rightIndex: number) => {
      if (working.length >= MAX_SCENES_PER_PROJECT) return false;
      const leftItem = working[leftIndex];
      const rightItem = working[rightIndex];
      if (!leftItem || !rightItem) return false;

      const currentPlain = working.map((w) => w.scene);
      const currentAutoIds = new Set<string>();
      working.forEach((w, idx) => {
        if (w.isAutoManaged) {
          currentAutoIds.add(w.scene.sceneId || w.scene.id || w.beforeId || `scene-${idx + 1}`);
        }
      });
      if (
        leftItem.isAutoManaged ||
        rightItem.isAutoManaged ||
        isSceneStructuralOrNamedBridge(leftItem.scene, currentPlain, currentAutoIds) ||
        isSceneStructuralOrNamedBridge(rightItem.scene, currentPlain, currentAutoIds)
      ) {
        return false;
      }

      const leftSeeds = toSeedArtistsArray(leftItem.scene.seedArtists);
      const rightSeeds = toSeedArtistsArray(rightItem.scene.seedArtists);
      if (!areAdjacentSeedListsDisjoint(leftSeeds, rightSeeds)) {
        return false;
      }

      const pairKey = formatDismissedBridgePairKey(leftSeeds, rightSeeds);
      if (pairKey && activeDismissed.has(pairKey)) {
        return false;
      }

      // Law 44 guard: never splice ahead of any curated or completed scene
      const insertIdx = leftIndex + 1;
      const hasCuratedAtOrAfterInsert = working
        .slice(insertIdx)
        .some((w) => isSceneCuratedOrCompleted(w.scene));
      if (hasCuratedAtOrAfterInsert) {
        return false;
      }

      const combined = combineBridgeSeeds(leftSeeds, rightSeeds);
      if (!combined.seedArtists) return false;

      const leftSourceId = leftItem.scene.sceneId || leftItem.scene.id || leftItem.beforeId || `scene-${leftIndex + 1}`;
      const rightSourceId = rightItem.scene.sceneId || rightItem.scene.id || rightItem.beforeId || `scene-${rightIndex + 1}`;
      const draftBridge = normalizeProjectScene(
        {
          ...createEmptyProjectScene(insertIdx),
          customName: 'Bridge Scene',
          title: 'Bridge Scene',
          name: 'Bridge Scene',
          seedArtists: combined.seedArtists,
          seedIds: combined.seedIds,
          seedArtistIds: combined.seedIds,
          discoveryFilters: {},
          isAutoBridge: true,
          bridgeSourceSceneIds: [leftSourceId, rightSourceId],
          status: 'idle',
        },
        insertIdx
      );

      working.splice(insertIdx, 0, {
        scene: draftBridge,
        beforeId: null,
        isAutoManaged: true,
        isActive: false,
        isEdited: false,
      });
      didMutateStructureOrBridge = true;
      return true;
    };

    if (reconcileAllPairs) {
      let i = 0;
      while (i < working.length - 1 && working.length < MAX_SCENES_PER_PROJECT) {
        const inserted = tryInsertBetween(i, i + 1);
        i += inserted ? 2 : 1;
      }
    } else {
      const editedIdx = working.findIndex((item) => item.isEdited);
      const editedItem = editedIdx !== -1 ? working[editedIdx] : null;
      if (
        editedItem &&
        !isSceneStructuralOrNamedBridge(editedItem.scene, workingPlainScenes, workingAutoIds) &&
        toSeedArtistsArray(editedItem.scene.seedArtists).length > 0
      ) {
        const curEditedIdxLeft = working.findIndex((w) => w.isEdited);
        if (curEditedIdxLeft > 0) {
          tryInsertBetween(curEditedIdxLeft - 1, curEditedIdxLeft);
        }
        const curEditedIdxRight = working.findIndex((w) => w.isEdited);
        if (curEditedIdxRight !== -1 && curEditedIdxRight < working.length - 1) {
          tryInsertBetween(curEditedIdxRight, curEditedIdxRight + 1);
        }
      }
    }
  }

  // C. Re-index scene-1..scene-k and apply smart Bridge Scene numbering
  const reindexed = working.map((entry, idx) => {
    const newId = `scene-${idx + 1}`;
    const isBridgeEntry = Boolean(entry.isAutoManaged || entry.scene.isAutoBridge === true);
    const nextBridgeSourceIds: [string, string] | undefined =
      isBridgeEntry && idx > 0 && idx < working.length - 1
        ? [`scene-${idx}`, `scene-${idx + 2}`]
        : entry.scene.bridgeSourceSceneIds;
    return normalizeProjectScene(
      {
        ...entry.scene,
        id: newId,
        sceneId: newId,
        sceneIndex: idx,
        centerOffset: getSceneCenterOffset(idx),
        ...(isBridgeEntry && nextBridgeSourceIds ? { bridgeSourceSceneIds: nextBridgeSourceIds } : {}),
      },
      idx
    );
  });

  const renumbered = renumberDefaultBridgeScenes(reindexed);

  const nextAutoManaged = new Set<string>();
  if (renumbered.length > 1) {
    working.forEach((entry, idx) => {
      if (entry.isAutoManaged) {
        nextAutoManaged.add(`scene-${idx + 1}`);
      }
    });
  }

  const nextDismissed =
    renumbered.length <= 1
      ? new Set<string>()
      : pruneStaleDismissedBridgePairs(activeDismissed, renumbered, nextAutoManaged);

  const activeIdx = working.findIndex((w) => w.isActive);
  const nextActiveSceneId =
    activeIdx !== -1 ? `scene-${activeIdx + 1}` : activeSceneId;

  const didRenumberChange = renumbered !== reindexed;
  return {
    scenes: renumbered,
    activeSceneId: nextActiveSceneId,
    autoManagedBridgeIds: nextAutoManaged,
    dismissedBridgeGaps: nextDismissed,
    didChange: didMutateStructureOrBridge || didRenumberChange,
  };
}

export interface ReorderDraftScenesResult {
  didReorder: boolean;
  scenes: ProjectScene[];
  activeSceneId: string;
  movedTargetIndex: number;
  autoManagedBridgeIds: Set<string>;
  dismissedBridgeGaps: Set<string>;
}

/**
 * Reorders standalone draft scenes across intervening untouched Bridge Scenes
 * (preserving Law 44 curated boundaries), reconciles Bridge Scenes cleanly,
 * and updates activeSceneId to follow the moved scene to its new canonical slot.
 */
export function reorderDraftScenesWithBridgeReconcile(params: {
  scenes: ProjectScene[];
  sceneIdToMove: string;
  direction: 'left' | 'right';
  autoManagedBridgeIds: Set<string>;
  dismissedBridgeGaps: Set<string>;
  hasPendingMiddleInsert?: boolean;
}): ReorderDraftScenesResult {
  const {
    scenes,
    sceneIdToMove,
    direction,
    autoManagedBridgeIds,
    dismissedBridgeGaps,
    hasPendingMiddleInsert = false,
  } = params;

  const noop: ReorderDraftScenesResult = {
    didReorder: false,
    scenes,
    activeSceneId: sceneIdToMove,
    movedTargetIndex: -1,
    autoManagedBridgeIds: new Set(autoManagedBridgeIds),
    dismissedBridgeGaps: new Set(dismissedBridgeGaps),
  };

  if (hasPendingMiddleInsert || !Array.isArray(scenes) || scenes.length < 2) {
    return noop;
  }

  const fromIndex = scenes.findIndex((s, i) => (s.sceneId || s.id || `scene-${i + 1}`) === sceneIdToMove);
  if (fromIndex === -1) return noop;

  const targetIndex = findDraftReorderTargetIndex(scenes, fromIndex, direction);
  if (targetIndex === -1) return noop;

  const tracked = scenes.map((scene, idx) => {
    const key = scene.sceneId || scene.id || `scene-${idx + 1}`;
    return {
      scene,
      isAutoManaged: autoManagedBridgeIds.has(key) || isDraftUntouchedBridgeAtIndex(scenes, idx),
      isMovedScene: idx === fromIndex,
    };
  });

  const temp = tracked[fromIndex];
  tracked[fromIndex] = tracked[targetIndex];
  tracked[targetIndex] = temp;

  const swappedAutoManaged = new Set<string>();
  let movedSlotIdBeforeReconcile = `scene-${targetIndex + 1}`;
  const reindexedSwapped = tracked.map((entry, idx) => {
    const newId = `scene-${idx + 1}`;
    if (entry.isAutoManaged) {
      swappedAutoManaged.add(newId);
    }
    if (entry.isMovedScene) {
      movedSlotIdBeforeReconcile = newId;
    }
    return normalizeProjectScene(
      {
        ...entry.scene,
        id: newId,
        sceneId: newId,
        sceneIndex: idx,
        centerOffset: getSceneCenterOffset(idx),
      },
      idx
    );
  });

  const reconciled = reconcileDraftBridgeScenes({
    scenes: reindexedSwapped,
    activeSceneId: movedSlotIdBeforeReconcile,
    editedSceneId: null,
    reconcileAllPairs: true,
    autoManagedBridgeIds: swappedAutoManaged,
    dismissedBridgeGaps,
    hasPendingMiddleInsert,
  });

  const movedTargetIndex = reconciled.scenes.findIndex(
    (s, i) => (s.sceneId || s.id || `scene-${i + 1}`) === reconciled.activeSceneId
  );

  return {
    didReorder: true,
    scenes: reconciled.scenes,
    activeSceneId: reconciled.activeSceneId,
    movedTargetIndex: movedTargetIndex !== -1 ? movedTargetIndex : targetIndex,
    autoManagedBridgeIds: reconciled.autoManagedBridgeIds,
    dismissedBridgeGaps: reconciled.dismissedBridgeGaps,
  };
}

function isPureStructuralBridgeScene(
  scenes: ProjectScene[],
  targetIndex: number
): boolean {
  if (!Array.isArray(scenes) || targetIndex <= 0 || targetIndex >= scenes.length - 1) {
    return false;
  }
  const target = scenes[targetIndex];
  if (!target) return false;
  const activeAnchorCount = Math.max(
    countActiveDiscoveryAnchors(target.discoveryFilters),
    countActiveDiscoveryAnchors(target.curatedDiscoveryFilters)
  );
  if (activeAnchorCount > 0) return false;

  const getSeeds = (s?: ProjectScene): string[] => {
    if (!s) return [];
    const draft = toSeedArtistsArray(s.seedArtists);
    return draft.length > 0 ? draft : resolveSceneSeedList(s);
  };

  return isUntouchedBridgeScene({
    scene: { ...target, customName: 'Bridge Scene' },
    sceneSeeds: getSeeds(target),
    leftSeeds: getSeeds(scenes[targetIndex - 1]),
    rightSeeds: getSeeds(scenes[targetIndex + 1]),
    activeAnchorCount,
  });
}

/**
 * Resolves the un-renamed baseline Zine Chapter headline (H1/H2) without altering `shared/multiSceneUtils.ts`:
 * - Bridge Scenes ("Bridge Scene", "Bridge Scene 1", legacy "Crossover", or pure structural bridges)
 *   default to their default Bridge Scene label (never duplicating the ROOTS pill).
 * - Standalone or graduated scenes default to curatedSceneName, then root artist name(s),
 *   then clean title/Scene N fallback when empty.
 */
export function resolveZineChapterDefaultTitle(
  scene: Partial<ProjectScene> | null | undefined,
  idx: number,
  allScenes: ProjectScene[],
  sceneSeeds: string[]
): string {
  const trimmedCustom = typeof scene?.customName === 'string' ? scene.customName.trim() : '';
  if (isDefaultBridgeSceneName(trimmedCustom) || isLegacyCrossoverSceneName(trimmedCustom)) {
    return trimmedCustom;
  }

  const matchIdx =
    scene && Array.isArray(allScenes)
      ? allScenes.findIndex(
          s =>
            s === scene ||
            Boolean((s.sceneId || s.id) && (s.sceneId || s.id) === (scene.sceneId || scene.id))
        )
      : -1;
  const effectiveIdx = matchIdx !== -1 ? matchIdx : idx;
  if (scene && isPureStructuralBridgeScene(allScenes, effectiveIdx)) {
    return 'Bridge Scene';
  }
  if (
    scene &&
    Array.isArray(allScenes) &&
    allScenes.length === 2 &&
    countActiveDiscoveryAnchors(scene.discoveryFilters) === 0 &&
    countActiveDiscoveryAnchors(scene.curatedDiscoveryFilters) === 0 &&
    isCrossoverSceneOnBoard(scene as ProjectScene, allScenes)
  ) {
    return 'Bridge Scene';
  }

  const trimmedCuratedName =
    typeof scene?.curatedSceneName === 'string' ? scene.curatedSceneName.trim() : '';
  if (trimmedCuratedName) {
    return trimmedCuratedName;
  }

  if (sceneSeeds.length > 0) {
    return sceneSeeds.join(', ');
  }
  return (
    cleanArtistDisplayName(scene?.title || scene?.name, scene?.graphData?.nodes) ||
    `Scene ${idx + 1}`
  );
}

/**
 * Resolves the active owner-customized Zine Chapter headline override for a scene:
 * 1. Legacy Firestore `scene.zineTitle` override if present (backward compatibility).
 * 2. Non-default `scene.customName` (ignoring auto-generated `Scene N`, `Bridge Scene [N]`, `Crossover`).
 * 3. `undefined` when un-renamed so Zine displays `resolveZineChapterDefaultTitle` with zero Reset noise.
 */
export function resolveZineChapterCustomTitle(
  scene: Partial<ProjectScene> | null | undefined
): string | undefined {
  const legacyZineTitle = normalizeZineTitle(scene?.zineTitle);
  if (legacyZineTitle) {
    return legacyZineTitle;
  }
  const trimmedCustom = typeof scene?.customName === 'string' ? scene.customName.trim() : '';
  if (
    !trimmedCustom ||
    DEFAULT_STANDALONE_SCENE_NAME_RE.test(trimmedCustom) ||
    isDefaultBridgeSceneName(trimmedCustom) ||
    isLegacyCrossoverSceneName(trimmedCustom)
  ) {
    return undefined;
  }
  return trimmedCustom;
}

/**
 * Applies a unified two-way scene rename across ROOTS Rename and Zine Edit chapter headlines:
 * - Normalizes whitespace and clamps custom names to `INPUT_LIMITS.SCENE_NAME` (40 chars).
 * - Clears any stale legacy `scene.zineTitle` so ROOTS and Zine never diverge again.
 * - Reverts to clean un-renamed default (`customName: undefined`) when empty/null on standalone
 *   or previously graduated scenes, typing `Scene N`, or matching `curatedSceneName`.
 * - Guardrail: restores `customName: 'Bridge Scene'` on empty/null reset ONLY when the scene
 *   is still a pure structural bridge (bridged neighbor roots + 0 discovery anchors).
 */
export function applyUnifiedSceneRename(
  scenes: ProjectScene[],
  targetSceneId: string,
  rawTitle: string | null | undefined
): { scenes: ProjectScene[]; didMatch: boolean; shouldRemoveAutoManagedBridge: boolean } {
  if (!Array.isArray(scenes) || !targetSceneId) {
    return { scenes, didMatch: false, shouldRemoveAutoManagedBridge: false };
  }
  const targetIdx = scenes.findIndex(s => (s.sceneId || s.id) === targetSceneId);
  if (targetIdx === -1) {
    return { scenes, didMatch: false, shouldRemoveAutoManagedBridge: false };
  }

  const collapsed =
    typeof rawTitle === 'string'
      ? rawTitle.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim()
      : '';
  const clamped = clampText(collapsed, INPUT_LIMITS.SCENE_NAME).trim();
  const isExplicitDefaultStandalone = DEFAULT_STANDALONE_SCENE_NAME_RE.test(clamped);
  const target = scenes[targetIdx];

  let resolvedCustomName: string | undefined;
  if (!clamped) {
    resolvedCustomName =
      target.isAutoBridge === true || isPureStructuralBridgeScene(scenes, targetIdx)
        ? 'Bridge Scene'
        : undefined;
  } else if (isExplicitDefaultStandalone) {
    resolvedCustomName = undefined;
  } else if (target.curatedSceneName && clamped === target.curatedSceneName.trim()) {
    resolvedCustomName = undefined;
  } else {
    resolvedCustomName = clamped;
  }

  const shouldRemoveAutoManagedBridge = Boolean(
    target.isAutoBridge !== true &&
      resolvedCustomName &&
      !isDefaultBridgeSceneName(resolvedCustomName)
  );

  const mappedScenes = scenes.map((s, idx) => {
    if (idx !== targetIdx) return s;
    const rawTitleField = typeof s.title === 'string' ? s.title.trim() : '';
    const rawNameField = typeof s.name === 'string' ? s.name.trim() : '';
    const shouldClearBridgeFallbackTitle =
      resolvedCustomName === undefined &&
      (isDefaultBridgeSceneName(rawTitleField) || isLegacyCrossoverSceneName(rawTitleField));
    const shouldClearBridgeFallbackName =
      resolvedCustomName === undefined &&
      (isDefaultBridgeSceneName(rawNameField) || isLegacyCrossoverSceneName(rawNameField));

    return normalizeProjectScene(
      {
        ...s,
        customName: resolvedCustomName,
        zineTitle: undefined,
        ...(shouldClearBridgeFallbackTitle ? { title: '' } : {}),
        ...(shouldClearBridgeFallbackName ? { name: '' } : {}),
      },
      s.sceneIndex ?? idx
    );
  });

  return {
    scenes: renumberDefaultBridgeScenes(mappedScenes),
    didMatch: true,
    shouldRemoveAutoManagedBridge,
  };
}

/**
 * Resolves `curatedSceneName` on client-side Zero Cost Direct Hits with 1:1 parity
 * to backend Step 0: prefers normalized `cacheDocData.curatedSceneName`, falling
 * back to `resolveFallbackCuratedSceneNameFromGenre` for pre-Pass-3 cached docs,
 * while avoiding duplicates against sibling scenes on the same board.
 */
export function resolveClientDirectHitCuratedSceneName({
  cacheDocData,
  unwrappedDetails,
  primaryNodeGenre,
  seedNames,
  siblingScenes,
  targetSceneId,
}: {
  cacheDocData?: any;
  unwrappedDetails?: any;
  primaryNodeGenre?: unknown;
  seedNames?: string[];
  siblingScenes?: ProjectScene[];
  targetSceneId?: string;
}): string | undefined {
  const existingNames = new Set(
    (Array.isArray(siblingScenes) ? siblingScenes : [])
      .filter((other) => !targetSceneId || (other?.sceneId || other?.id) !== targetSceneId)
      .flatMap((other) => [other?.customName, other?.curatedSceneName])
      .filter((n): n is string => typeof n === 'string' && n.trim().length > 0)
      .map((n) => n.trim().toLowerCase())
  );

  const rawGenre =
    unwrappedDetails?.details?.genre ||
    unwrappedDetails?.genre ||
    unwrappedDetails?.genres ||
    primaryNodeGenre ||
    cacheDocData?.details?.genre;

  const candidate =
    normalizeCuratedSceneName(cacheDocData?.curatedSceneName, seedNames) ||
    resolveFallbackCuratedSceneNameFromGenre(rawGenre, seedNames);

  if (!candidate || existingNames.has(candidate.toLowerCase())) {
    return undefined;
  }
  return candidate;
}

function getGraphSurvivingNodes(
  graph: { nodes?: any[]; links?: any[] } | null | undefined,
  seedNorms: string[]
): any[] {
  const nodes = Array.isArray(graph?.nodes) ? graph!.nodes : [];
  if (nodes.length === 0) return [];
  const links = Array.isArray(graph?.links) ? graph!.links : [];
  if (links.length === 0) return nodes;

  const connectedExact = new Set<string>();
  const connectedCanon = new Set<string>();
  for (const link of links) {
    if (!link) continue;
    const rawS = typeof link.source === 'object' ? link.source?.id : link.source;
    const rawT = typeof link.target === 'object' ? link.target?.id : link.target;
    for (const raw of [rawS, rawT]) {
      if (typeof raw !== 'string' || !raw.trim()) continue;
      connectedExact.add(raw.trim().toLowerCase());
      const stripped = stripSceneNamespace(raw.trim());
      connectedExact.add(stripped.toLowerCase());
      const norm = normalizeCanonicalEntityId(stripped);
      if (norm) connectedCanon.add(norm);
    }
  }

  return nodes.filter((n) => {
    if (!n || !n.id) return false;
    const rawId = String(n.id).trim().toLowerCase();
    const stripped = stripSceneNamespace(n.canonicalId || n.id).trim();
    const canon = normalizeCanonicalEntityId(stripped);
    if (
      connectedExact.has(rawId) ||
      connectedExact.has(stripped.toLowerCase()) ||
      (canon && connectedCanon.has(canon))
    ) {
      return true;
    }
    if (n.type === 'artist' || !n.type) {
      return (
        Boolean(n.isSeed) ||
        Boolean(n.isSceneSeed) ||
        (canon ? isCanonicalSeedMatch(canon, seedNorms) : false) ||
        (n.label ? isCanonicalSeedMatch(n.label, seedNorms) : false)
      );
    }
    return false;
  });
}

/**
 * Frontend display parity wrapper for project card metrics (Dashboard Grid, List/Table, Trash).
 * Matches Deep Cuts & Overarching Zine counts by:
 * 1. Pruning Degree-0 orphaned nodes whenever a scene graph has links (preserving `links: []` fixtures).
 * 2. Canonicalizing labels via `normalizeCanonicalLabelId` (collapsing `-records`/`-music` suffix variants).
 * 3. Deduplicating `activeNodes` against surviving canonical artist and label keys.
 */
export function computeDisplayProjectCardMetrics(
  project:
    | {
        scenes?: string | ProjectScene[] | null;
        graphData?: string | GraphData | null;
        seedArtists?: unknown;
        activeNodes?: string[] | null;
        sceneCount?: number;
      }
    | null
    | undefined
): ProjectCardMetrics {
  const empty: ProjectCardMetrics = {
    sceneCount: 0,
    seedList: [],
    rootArtistsCount: 0,
    recommendedCount: 0,
    labelCount: 0,
    deepCutsCount: 0,
  };
  if (!project) return empty;

  const scenes = parseProjectScenes(project.scenes as any);
  const mappedScenes = scenes.filter((s) => (s.graphData?.nodes?.length || 0) > 0);
  const configuredScenes = scenes.filter((s) =>
    Boolean(
      (typeof s.seedArtists === 'string' && s.seedArtists.trim().length > 0) ||
        (Array.isArray(s.seedArtistIds) && s.seedArtistIds.length > 0) ||
        (s.graphData?.nodes && s.graphData.nodes.length > 0)
    )
  );
  const seedList = getAllProjectSeedArtistsList(scenes, project.seedArtists);
  const seedNorms = seedList.map((s) => normalizeCanonicalEntityId(s));

  let nodes: any[] = mappedScenes.flatMap((s) => getGraphSurvivingNodes(s.graphData, seedNorms));
  if (nodes.length === 0 && project.graphData) {
    try {
      const pg =
        typeof project.graphData === 'string' ? JSON.parse(project.graphData) : project.graphData;
      nodes = getGraphSurvivingNodes(pg, seedNorms);
    } catch {
      nodes = [];
    }
  }

  const artistCanon = new Map<string, any>();
  const labelCanon = new Set<string>();
  const rawLabelToCanon = new Map<string, string>();

  for (const n of nodes) {
    if (!n || !n.id) continue;
    const strippedId = stripSceneNamespace(n.canonicalId || n.id);
    const entityCanon = normalizeCanonicalEntityId(strippedId);
    if (!entityCanon) continue;

    if (n.type === 'label') {
      const labelKey = normalizeCanonicalLabelId(n.label || strippedId) || entityCanon;
      labelCanon.add(labelKey);
      rawLabelToCanon.set(entityCanon, labelKey);
      const idLabelKey = normalizeCanonicalLabelId(strippedId);
      if (idLabelKey) rawLabelToCanon.set(idLabelKey, labelKey);
      rawLabelToCanon.set(labelKey, labelKey);
    } else if (n.type === 'artist' || !n.type) {
      if (!artistCanon.has(entityCanon)) artistCanon.set(entityCanon, n);
    }
  }

  let rootArtistsInGraph = 0;
  let recommendedCount = 0;
  artistCanon.forEach((n, canon) => {
    const isRoot =
      isCanonicalSeedMatch(canon, seedNorms) ||
      (n.label ? isCanonicalSeedMatch(n.label, seedNorms) : false);
    if (isRoot) rootArtistsInGraph++;
    else recommendedCount++;
  });

  const rawActive = Array.isArray(project.activeNodes) ? project.activeNodes : [];
  const activeStripped = rawActive
    .map((id) => stripSceneNamespace(String(id)))
    .filter(Boolean);

  let deepCutsCount: number;
  if (activeStripped.length > 0 && artistCanon.size + labelCanon.size > 0) {
    const matchedKeys = new Set<string>();
    for (const rawId of activeStripped) {
      const entityCanon = normalizeCanonicalEntityId(rawId);
      if (entityCanon && artistCanon.has(entityCanon)) {
        matchedKeys.add(`artist:${entityCanon}`);
        continue;
      }
      const labelCandidate =
        (entityCanon && rawLabelToCanon.get(entityCanon)) ||
        normalizeCanonicalLabelId(rawId);
      if (labelCandidate && labelCanon.has(labelCandidate)) {
        matchedKeys.add(`label:${labelCandidate}`);
        continue;
      }
      if (entityCanon) {
        for (const artistKey of artistCanon.keys()) {
          if (isArtistIdMatch(artistKey, entityCanon)) {
            matchedKeys.add(`artist:${artistKey}`);
            break;
          }
        }
      }
    }
    deepCutsCount = matchedKeys.size;
  } else if (artistCanon.size + labelCanon.size > 0) {
    deepCutsCount = artistCanon.size + labelCanon.size;
  } else {
    const activeCanon = new Set(
      activeStripped.map((id) => normalizeCanonicalEntityId(id)).filter(Boolean)
    );
    deepCutsCount = activeCanon.size;
  }

  return {
    sceneCount: Math.max(
      configuredScenes.length,
      mappedScenes.length,
      Number((project as any)?.sceneCount) || 0,
      scenes.length > 0 ? 1 : 0
    ),
    seedList,
    rootArtistsCount: seedList.length > 0 ? seedList.length : rootArtistsInGraph,
    recommendedCount,
    labelCount: labelCanon.size,
    deepCutsCount,
  };
}

/**
 * 2-pass exact-first, type-safe entity lookup inside a graph node array:
 * 1) Exact match across all artist/label nodes (prevents shorter prefixes like
 *    `rca` from shadowing `rca-red-seal`).
 * 2) Artist-only `isArtistIdMatch` fallback for ISO country-suffixed artists
 *    (e.g. `madball` <-> `madball-us`).
 */
export function findEntityNodeById(nodes: Node[], rawId: string): Node | undefined {
  if (!Array.isArray(nodes) || nodes.length === 0 || !rawId) return undefined;
  const trimmedRaw = rawId.trim();
  const id = stripSceneNamespace(trimmedRaw);
  if (!id) return undefined;
  const idLower = id.toLowerCase();
  const idNorm = normalizeArtistId(id);
  const idLabelNorm = normalizeCanonicalLabelId(id);

  const entityNodes = nodes.filter((n) => n && (n.type === 'artist' || n.type === 'label'));

  const exactMatch = entityNodes.find((n) => {
    if (n.id === trimmedRaw) return true;
    const nCanon = stripSceneNamespace(n.canonicalId || n.id);
    if (nCanon.toLowerCase() === idLower) return true;
    if (normalizeArtistId(nCanon) === idNorm) return true;
    if (n.type === 'label' && idLabelNorm && normalizeCanonicalLabelId(n.label || nCanon) === idLabelNorm) {
      return true;
    }
    return false;
  });
  if (exactMatch) return exactMatch;

  return entityNodes.find((n) => {
    if (n.type !== 'artist') return false;
    const nCanon = stripSceneNamespace(n.canonicalId || n.id);
    return isArtistIdMatch(nCanon, id);
  });
}

/**
 * Resolves deduplicated canonical `activeNodes` from `activeNodeIds` + `graphData.nodes`
 * using exact-first matching and artist-only prefix fallback so labels like `rca` and
 * `rca-red-seal` never collide, keeping Deep Cuts & Zine in 1:1 parity with Dashboard.
 */
export function resolveActiveNodesFromGraph(
  activeNodeIds: string[],
  graphData: GraphData | null | undefined,
  scenes: ProjectScene[],
  seedArtists: string
): Node[] {
  if (!graphData || !graphData.nodes || !Array.isArray(activeNodeIds)) return [];

  const seenCanonical = new Set<string>();
  const allScenesSeedLower = new Set<string>(
    (scenes.length > 0
      ? scenes.flatMap((s) => (s.seedArtists || '').split('::'))
      : (seedArtists || '').split('::')
    )
      .map((s) => normalizeArtistId(s.trim()).toLowerCase())
      .filter(Boolean)
  );

  const resolved = activeNodeIds
    .map((rawId) => {
      const match = findEntityNodeById(graphData.nodes, rawId);
      if (!match || (match.type !== 'artist' && match.type !== 'label')) return null;
      const canonId = stripSceneNamespace(match.canonicalId || match.id);
      const dedupKey =
        match.type === 'label'
          ? `label:${normalizeCanonicalLabelId(match.label || canonId)}`
          : `artist:${normalizeArtistId(canonId)}`;
      if (seenCanonical.has(dedupKey)) return null;
      seenCanonical.add(dedupKey);
      const isRootInAnyScene =
        match.type === 'artist' &&
        (allScenesSeedLower.has(normalizeArtistId(canonId).toLowerCase()) ||
          Array.from(allScenesSeedLower).some((seed) => isArtistIdMatch(canonId, seed)));
      return {
        ...match,
        id: canonId,
        canonicalId: canonId,
        ...(isRootInAnyScene ? { isSeed: true } : {}),
      } as Node;
    })
    .filter((n): n is Node => Boolean(n));

  return [...resolved].sort((a, b) => {
    const isLabelA = a.type === 'label';
    const isLabelB = b.type === 'label';
    if (!isLabelA && isLabelB) return -1;
    if (isLabelA && !isLabelB) return 1;
    return 0;
  });
}

export function countActiveDiscoveryAnchors(f?: DiscoveryFilters): number {
  if (!f) return 0;
  const eraActive =
    (f.foundedAfter !== undefined && Number(f.foundedAfter) > ERA_MIN_BOUND) ||
    (f.foundedBefore !== undefined && Number(f.foundedBefore) < ERA_MAX_BOUND);
  const originCount =
    Array.isArray(f.includeOrigins) && f.includeOrigins.length > 0
      ? f.includeOrigins.length
      : Array.isArray(f.excludeOrigins)
        ? f.excludeOrigins.length
        : 0;
  const genreCount = Array.isArray(f.includeGenres) ? f.includeGenres.length : 0;
  const labelCount = Array.isArray(f.anchorLabels) ? f.anchorLabels.length : 0;
  return (eraActive ? 1 : 0) + originCount + genreCount + labelCount;
}

export interface UntouchedBridgeCheckParams {
  scene: Partial<ProjectScene> | null | undefined;
  sceneSeeds: string[];
  leftSeeds: string[];
  rightSeeds: string[];
  activeAnchorCount: number;
}

/**
 * Pure, reload-persistent check for whether a scene card should render in the
 * knocked-back monochrome dashed connector aesthetic. Any user customization
 * (custom title, discovery anchors, altered roots, or edge position) graduates
 * the card permanently to the standard solid scene aesthetic.
 */
export function isUntouchedBridgeScene({
  scene,
  sceneSeeds,
  leftSeeds,
  rightSeeds,
  activeAnchorCount,
}: UntouchedBridgeCheckParams): boolean {
  if (!scene) return false;
  const custom = typeof scene.customName === 'string' ? scene.customName.trim() : '';
  if (!isDefaultBridgeSceneName(custom) && !isLegacyCrossoverSceneName(custom)) {
    return false;
  }
  if (activeAnchorCount > 0) return false;
  if (!areAdjacentSeedListsDisjoint(leftSeeds, rightSeeds)) return false;

  const expectedCombined = toSeedArtistsArray(combineBridgeSeeds(leftSeeds, rightSeeds).seedArtists);
  const expectedSlugs = new Set(expectedCombined.map(getNormalizedSeedSlug).filter(Boolean));
  const actualSlugs = new Set(sceneSeeds.map(getNormalizedSeedSlug).filter(Boolean));
  if (expectedSlugs.size === 0 || actualSlugs.size !== expectedSlugs.size) return false;

  for (const slug of actualSlugs) {
    if (!expectedSlugs.has(slug)) return false;
  }
  return true;
}

/**
 * Reverts a default-named Bridge Scene (or legacy Crossover) back to automatic
 * 'Scene N' numbering when the user customizes its roots or discovery anchors
 * away from its pure untouched bridge state. User-typed custom titles are
 * never overwritten. Re-runs smart bridge numbering on the remaining bridges.
 */
export function graduateCustomizedBridgeSceneTitle({
  scenes,
  editedSceneId,
  activeFilters,
}: {
  scenes: ProjectScene[];
  editedSceneId: string;
  activeFilters?: DiscoveryFilters;
}): ProjectScene[] {
  const idx = scenes.findIndex(s => (s.sceneId || s.id) === editedSceneId);
  if (idx === -1) return scenes;

  const target = scenes[idx];
  if (target?.isAutoBridge === true) {
    return scenes;
  }
  const candidateCustom = typeof target.customName === 'string' ? target.customName.trim() : '';
  const hasDefaultBridgeCustom =
    isDefaultBridgeSceneName(candidateCustom) || isLegacyCrossoverSceneName(candidateCustom);
  if (!hasDefaultBridgeCustom) {
    return scenes;
  }

  const getEditedSeedList = (s?: ProjectScene): string[] => {
    if (!s) return [];
    const draftSeeds = toSeedArtistsArray(s.seedArtists);
    return draftSeeds.length > 0 ? draftSeeds : resolveSceneSeedList(s);
  };

  const sceneSeeds = getEditedSeedList(target);
  const leftSeeds = idx > 0 ? getEditedSeedList(scenes[idx - 1]) : [];
  const rightSeeds = idx < scenes.length - 1 ? getEditedSeedList(scenes[idx + 1]) : [];
  const effectiveFilters = activeFilters !== undefined ? activeFilters : target.discoveryFilters;
  const activeAnchorCount = countActiveDiscoveryAnchors(effectiveFilters);

  if (
    isUntouchedBridgeScene({
      scene: target,
      sceneSeeds,
      leftSeeds,
      rightSeeds,
      activeAnchorCount,
    })
  ) {
    return scenes;
  }

  const next = [...scenes];
  const rawTitle = typeof target.title === 'string' ? target.title.trim() : '';
  const rawName = typeof target.name === 'string' ? target.name.trim() : '';
  const shouldClearTitle = isDefaultBridgeSceneName(rawTitle) || isLegacyCrossoverSceneName(rawTitle);
  const shouldClearName = isDefaultBridgeSceneName(rawName) || isLegacyCrossoverSceneName(rawName);

  next[idx] = normalizeProjectScene(
    {
      ...target,
      customName: undefined,
      curatedSceneName: undefined,
      title: shouldClearTitle ? '' : target.title,
      name: shouldClearName ? '' : target.name,
    },
    target.sceneIndex ?? idx
  );

  return renumberDefaultBridgeScenes(next);
}

/**
 * Drops any uncurated draft scene with zero root artists and canonically re-indexes
 * the remaining scenes (`scene-1..scene-k`) with smart Bridge Scene numbering.
 * Used when initiating curation or forking so ignored empty drafts (such as an
 * untouched optional Scene 2 or trailing Scene 4) never block or pollute a Zcene.
 */
export function pruneEmptyDraftScenes(scenes: ProjectScene[]): {
  scenes: ProjectScene[];
  didPrune: boolean;
  sceneIdMap: Record<string, string>;
} {
  if (!Array.isArray(scenes) || scenes.length === 0) {
    return { scenes: [], didPrune: false, sceneIdMap: {} };
  }

  const retained = scenes.filter((s) => {
    const hasNodes = (s?.graphData?.nodes?.length ?? 0) > 0;
    const hasSeeds = toSeedArtistsArray(s?.seedArtists).length > 0;
    return hasNodes || hasSeeds || isSceneCuratedOrCompleted(s);
  });

  if (retained.length === scenes.length) {
    const identityMap: Record<string, string> = {};
    scenes.forEach((s, idx) => {
      const sid = (s?.sceneId || s?.id || `scene-${idx + 1}`).trim();
      identityMap[sid] = sid;
    });
    return { scenes, didPrune: false, sceneIdMap: identityMap };
  }

  if (retained.length === 0) {
    return { scenes: [], didPrune: true, sceneIdMap: {} };
  }

  const { canonicalScenes } = canonicalizeProjectScenes(retained);
  const sceneIdMap: Record<string, string> = {};
  retained.forEach((s, idx) => {
    const oldId = (s?.sceneId || s?.id || `scene-${idx + 1}`).trim();
    const newId = canonicalScenes[idx]?.sceneId || canonicalScenes[idx]?.id || `scene-${idx + 1}`;
    if (oldId) {
      sceneIdMap[oldId] = newId;
    }
  });

  return {
    scenes: renumberDefaultBridgeScenes(canonicalScenes),
    didPrune: true,
    sceneIdMap,
  };
}

/**
 * Extracts disambiguation/cache-hit card metadata (`label`, `origin`, `genre`,
 * `hasTopology`) for an `/artists` document, strictly prioritizing the artist's
 * own `detailsCache` origin and genre over scene-wide `graphData` metadata nodes.
 */
export function extractDisambiguationCandidateMetadata(
  data: any,
  docId: string,
  parseDetails: (raw: any) => any
): {
  label: string;
  origin: string;
  genre: string;
  hasTopology: boolean;
} {
  let hasTopology = false;
  let graphLabelFallback = '';
  let graphOriginFallback = '';
  let graphGenreFallback = '';

  if (data?.graphData) {
    try {
      const parsed = typeof data.graphData === 'string' ? JSON.parse(data.graphData) : data.graphData;
      const nodes = Array.isArray(parsed?.nodes) ? parsed.nodes : [];
      if (nodes.length > 0) {
        hasTopology = true;
        const primaryNode =
          nodes.find((n: any) => n?.type === 'artist' && String(n.id || '').toLowerCase() === docId.toLowerCase()) ||
          nodes[0];
        if (primaryNode) {
          graphLabelFallback = String(primaryNode.label || primaryNode.id || '');
        }
        const countries = nodes
          .filter((n: any) => n?.type === 'country')
          .map((n: any) => n.label || n.id)
          .filter(Boolean);
        graphOriginFallback = countries.join(', ');
        const genres = nodes
          .filter((n: any) => n?.type === 'genre')
          .map((n: any) => n.label || n.id)
          .filter(Boolean);
        graphGenreFallback = genres.join(', ');
      }
    } catch {
      // Ignore malformed graphData
    }
  }

  let ownLabel = '';
  let ownOrigin = '';
  let ownGenre = '';

  if (data?.detailsCache) {
    const parsedDetails = parseDetails(data.detailsCache);
    if (parsedDetails && typeof parsedDetails === 'object') {
      ownLabel = String(parsedDetails?.details?.artist || parsedDetails?.artist || parsedDetails?.name || '').trim();
      ownOrigin = String(
        parsedDetails?.details?.origin ||
          parsedDetails?.origin ||
          parsedDetails?.location ||
          parsedDetails?.country ||
          data?.details?.origin ||
          ''
      ).trim();
      ownGenre = String(
        parsedDetails?.details?.genre ||
          parsedDetails?.genre ||
          parsedDetails?.genres ||
          data?.details?.genre ||
          ''
      ).trim();
    }
  } else {
    ownOrigin = String(data?.details?.origin || '').trim();
    ownGenre = String(data?.details?.genre || '').trim();
  }

  return {
    label: ownLabel || graphLabelFallback || docId,
    origin: ownOrigin || graphOriginFallback || '',
    genre: ownGenre || graphGenreFallback || '',
    hasTopology,
  };
}

export interface UncachedSceneSeedSlot {
  sceneId?: string;
  originalSceneId?: string;
  id: string;
  candidateId?: string;
  originalQuery?: string;
  correctedQuery?: string;
  isTopologyHit?: boolean;
}

/**
 * Counts how many queued scenes require live AI curation (multi-root/Bridge scenes,
 * filtered scenes, or single-root scenes whose matching pre-flight slot is not a
 * verified `isTopologyHit`).
 */
export function computeUncachedScenesCount(
  targetScenes: ProjectScene[],
  seedSlots: UncachedSceneSeedSlot[]
): number {
  if (!Array.isArray(targetScenes) || targetScenes.length === 0) return 0;

  let count = 0;
  for (const sc of targetScenes) {
    const scSeeds = toSeedArtistsArray(sc?.seedArtists);
    const scHasFilters = hasActiveDiscoveryFilters(sc?.discoveryFilters);
    if (scSeeds.length > 1 || scHasFilters) {
      count++;
    } else if (scSeeds.length === 1) {
      const sId = normalizeArtistId(scSeeds[0]);
      const scId = sc.sceneId || sc.id;
      const cand = seedSlots.find((c) => {
        const sceneMatches = c.sceneId === scId || (!c.sceneId && targetScenes.length === 1);
        if (!sceneMatches) return false;
        return (
          c.id === sId ||
          c.candidateId === sId ||
          (c.originalQuery ? normalizeArtistId(c.originalQuery) === sId : false) ||
          (c.correctedQuery ? normalizeArtistId(c.correctedQuery) === sId : false)
        );
      });
      if (!cand || !cand.isTopologyHit) {
        count++;
      }
    }
  }
  return count;
}

export interface PreFlightRemovalSeedLike extends UncachedSceneSeedSlot {
  query: string;
  sceneLabel?: string;
}

export interface RecomputePreFlightRemovalParams<TSeed extends PreFlightRemovalSeedLike> {
  allTargetScenes: ProjectScene[];
  uncuratedSceneIds: string[];
  removedSeedKeys: Iterable<string>;
  autoManagedBridgeIds?: Iterable<string>;
  preFlightSeeds: TSeed[];
}

export interface RecomputePreFlightRemovalResult<TSeed extends PreFlightRemovalSeedLike> {
  scenes: ProjectScene[];
  uncuratedScenes: ProjectScene[];
  survivingSeeds: TSeed[];
  sceneIdMap: Record<string, string>;
  nextAutoManagedBridgeIds: Set<string>;
  totalTokenCost: number;
  uncachedScenesCount: number;
  droppedBridgeCount: number;
  droppedSceneCount: number;
  initialUncuratedSceneCount: number;
  didChange: boolean;
}

/**
 * Pure Box 4 pre-flight draft reconciliation helper invoked both inside
 * ConsolidatedValidationModal (live preview) and App.tsx on Confirm.
 * Prune-only for untouched auto-managed Bridge Scenes: never auto-inserts new
 * Bridge Scenes inside Box 4, while re-syncing surviving Bridge Scenes whose
 * flanking neighbors both remain non-empty.
 */
export function recomputePreFlightDraftAfterSeedRemoval<TSeed extends PreFlightRemovalSeedLike>(
  params: RecomputePreFlightRemovalParams<TSeed>
): RecomputePreFlightRemovalResult<TSeed> {
  const {
    allTargetScenes,
    uncuratedSceneIds,
    removedSeedKeys,
    autoManagedBridgeIds = [],
    preFlightSeeds,
  } = params;

  const removedKeySet = new Set<string>();
  for (const rawKey of removedSeedKeys) {
    const clean = String(rawKey || '').trim().toLowerCase();
    if (clean) removedKeySet.add(clean);
  }

  const uncuratedIdSet = new Set<string>(
    (Array.isArray(uncuratedSceneIds) ? uncuratedSceneIds : [])
      .map((id) => String(id || '').trim())
      .filter(Boolean)
  );
  const autoBridgeIdSet = new Set<string>(
    Array.from(autoManagedBridgeIds)
      .map((id) => String(id || '').trim())
      .filter(Boolean)
  );

  const safeScenes = Array.isArray(allTargetScenes) ? allTargetScenes : [];
  const safeSeeds = Array.isArray(preFlightSeeds) ? preFlightSeeds : [];
  const initialUncuratedSceneCount = safeScenes.filter((sc, idx) => {
    const key = (sc?.sceneId || sc?.id || `scene-${idx + 1}`).trim();
    return uncuratedIdSet.has(key);
  }).length;

  const getSeedKey = (s: PreFlightRemovalSeedLike): string =>
    (s.id || s.query || '').trim().toLowerCase();

  if (removedKeySet.size === 0 || safeScenes.length === 0) {
    const identityMap: Record<string, string> = {};
    safeScenes.forEach((sc, idx) => {
      const sid = (sc?.sceneId || sc?.id || `scene-${idx + 1}`).trim();
      identityMap[sid] = sid;
    });
    const uncuratedScenes = safeScenes.filter((sc, idx) => {
      const sid = (sc?.sceneId || sc?.id || `scene-${idx + 1}`).trim();
      return uncuratedIdSet.has(sid);
    });
    const totalTokenCost = computeBatchScenesTokenCost({
      batchScenes: uncuratedScenes,
      allBoardScenes: safeScenes,
      hasActiveFilters: (sc) => hasActiveDiscoveryFilters(sc?.discoveryFilters),
    }).totalCost;
    return {
      scenes: safeScenes,
      uncuratedScenes,
      survivingSeeds: safeSeeds,
      sceneIdMap: identityMap,
      nextAutoManagedBridgeIds: new Set(autoBridgeIdSet),
      totalTokenCost,
      uncachedScenesCount: computeUncachedScenesCount(uncuratedScenes, safeSeeds),
      droppedBridgeCount: 0,
      droppedSceneCount: 0,
      initialUncuratedSceneCount,
      didChange: false,
    };
  }

  // Expand match keys from removed PreFlightSeeds so raw display names in seedArtists match cleanly
  const removedMatchKeys = new Set<string>();
  const removedCanonicalIds: string[] = [];
  for (const key of removedKeySet) {
    const normMatch = normalizeArtistMatchKey(key);
    const normId = normalizeArtistId(key);
    if (normMatch) removedMatchKeys.add(normMatch);
    if (normId) removedCanonicalIds.push(normId);
  }
  for (const seed of safeSeeds) {
    if (!removedKeySet.has(getSeedKey(seed))) continue;
    for (const candidate of [seed.id, seed.query, seed.correctedQuery, seed.originalQuery, seed.candidateId]) {
      if (!candidate) continue;
      const normMatch = normalizeArtistMatchKey(candidate);
      const normId = normalizeArtistId(candidate);
      if (normMatch) removedMatchKeys.add(normMatch);
      if (normId) removedCanonicalIds.push(normId);
    }
  }

  const isRemovedSeedName = (rawName: string): boolean => {
    const trimmed = String(rawName || '').trim();
    if (!trimmed) return false;
    const lower = trimmed.toLowerCase();
    if (removedKeySet.has(lower)) return true;
    const matchKey = normalizeArtistMatchKey(trimmed);
    if (matchKey && removedMatchKeys.has(matchKey)) return true;
    const normId = normalizeArtistId(trimmed);
    if (normId && removedCanonicalIds.length > 0 && isCanonicalSeedMatch(normId, removedCanonicalIds)) {
      return true;
    }
    return false;
  };

  // Identify untouched auto-managed uncurated Bridge Scenes upfront
  const isAutoBridgeFlags: boolean[] = safeScenes.map((sc, idx) => {
    const scKey = (sc?.sceneId || sc?.id || `scene-${idx + 1}`).trim();
    const isMapped = (sc?.graphData?.nodes?.length ?? 0) > 0;
    if (isMapped) return false;
    return autoBridgeIdSet.has(scKey) || isDraftUntouchedBridgeAtIndex(safeScenes, idx);
  });

  // Pass 1: Strip removed seeds from uncurated/dirty non-auto-bridge scenes
  const pass1Scenes: ProjectScene[] = safeScenes.map((sc, idx) => {
    const scKey = (sc?.sceneId || sc?.id || `scene-${idx + 1}`).trim();
    const isMapped = (sc?.graphData?.nodes?.length ?? 0) > 0;
    if (isMapped && !uncuratedIdSet.has(scKey)) {
      return sc;
    }
    if (isAutoBridgeFlags[idx]) {
      return sc;
    }

    const existingSeeds = toSeedArtistsArray(sc?.seedArtists);
    const filteredSeeds = existingSeeds.filter((name) => !isRemovedSeedName(name));
    if (filteredSeeds.length === existingSeeds.length) {
      return sc;
    }

    const derivedIds = filteredSeeds.map((s) => normalizeArtistId(s)).filter(Boolean);
    const existingSeedIds = Array.isArray(sc?.seedIds) ? sc.seedIds : [];
    const nextSeedIds = derivedIds.map((derivedId, slotIdx) => {
      const slotExisting = existingSeedIds[slotIdx];
      if (slotExisting && isCanonicalSeedMatch(slotExisting, [derivedId])) {
        return slotExisting;
      }
      const match = existingSeedIds.find((id) => isCanonicalSeedMatch(id, [derivedId]));
      return match || derivedId;
    });
    const nextTitle =
      sc.customName && sc.customName.trim()
        ? sc.customName.trim()
        : filteredSeeds.join(', ');

    return normalizeProjectScene(
      {
        ...sc,
        title: nextTitle,
        name: nextTitle,
        seedArtists: filteredSeeds.join('::'),
        curatedSeedArtists: filteredSeeds.length > 0 ? filteredSeeds.join('::') : '',
        seedIds: nextSeedIds,
        seedArtistIds: nextSeedIds,
      },
      idx
    );
  });

  // Pass 2: Prune-only check for untouched auto-managed Bridge Scenes
  let droppedBridgeCount = 0;
  const survivingPass2: ProjectScene[] = [];
  const survivingPass2OrigKeys: string[] = [];
  const survivingPass2IsAutoBridge: boolean[] = [];

  for (let i = 0; i < pass1Scenes.length; i++) {
    const sc = pass1Scenes[i];
    const origKey = (sc?.sceneId || sc?.id || `scene-${i + 1}`).trim();
    if (!isAutoBridgeFlags[i]) {
      survivingPass2.push(sc);
      survivingPass2OrigKeys.push(origKey);
      survivingPass2IsAutoBridge.push(false);
      continue;
    }

    const left = i > 0 ? pass1Scenes[i - 1] : null;
    const right = i < pass1Scenes.length - 1 ? pass1Scenes[i + 1] : null;
    const leftSeeds = left ? toSeedArtistsArray(left.seedArtists) : [];
    const rightSeeds = right ? toSeedArtistsArray(right.seedArtists) : [];

    if (!left || !right || leftSeeds.length === 0 || rightSeeds.length === 0) {
      droppedBridgeCount++;
      continue;
    }

    const combined = combineBridgeSeeds(leftSeeds, rightSeeds);
    if (!combined.seedArtists) {
      droppedBridgeCount++;
      continue;
    }

    survivingPass2.push(
      normalizeProjectScene(
        {
          ...sc,
          seedArtists: combined.seedArtists,
          curatedSeedArtists: combined.seedArtists,
          seedIds: combined.seedIds,
          seedArtistIds: combined.seedIds,
        },
        i
      )
    );
    survivingPass2OrigKeys.push(origKey);
    survivingPass2IsAutoBridge.push(true);
  }

  // Pass 3: Prune newly emptied draft scenes and canonicalize scene IDs / Bridge numbers
  const prunedResult = pruneEmptyDraftScenes(survivingPass2);
  const finalScenes = prunedResult.scenes;
  const sceneIdMap: Record<string, string> = {};
  const nextAutoManagedBridgeIds = new Set<string>();

  for (let i = 0; i < survivingPass2.length; i++) {
    const oldId = survivingPass2OrigKeys[i];
    const pass2Id = (survivingPass2[i]?.sceneId || survivingPass2[i]?.id || `scene-${i + 1}`).trim();
    const mappedId = prunedResult.sceneIdMap[pass2Id];
    if (oldId && mappedId) {
      sceneIdMap[oldId] = mappedId;
      if (survivingPass2IsAutoBridge[i]) {
        nextAutoManagedBridgeIds.add(mappedId);
      }
    }
  }

  // Remap uncurated scenes that survived
  const survivingUncuratedIdSet = new Set<string>();
  for (const origUncuratedId of uncuratedIdSet) {
    const mappedId = sceneIdMap[origUncuratedId];
    if (mappedId) survivingUncuratedIdSet.add(mappedId);
  }
  const uncuratedScenes = finalScenes.filter((sc, idx) => {
    const sid = (sc?.sceneId || sc?.id || `scene-${idx + 1}`).trim();
    return survivingUncuratedIdSet.has(sid);
  });

  // Remap surviving PreFlightSeeds (drop removed keys AND seeds from pruned scenes like orphaned Bridges)
  const sceneByFinalId = new Map<string, { scene: ProjectScene; idx: number }>();
  finalScenes.forEach((sc, idx) => {
    const sid = (sc?.sceneId || sc?.id || `scene-${idx + 1}`).trim();
    sceneByFinalId.set(sid, { scene: sc, idx });
  });

  const survivingSeeds: TSeed[] = [];
  for (const seed of safeSeeds) {
    if (removedKeySet.has(getSeedKey(seed))) continue;
    const lookupSceneId = (seed.originalSceneId || seed.sceneId || '').trim();
    if (lookupSceneId) {
      let mappedSceneId = sceneIdMap[lookupSceneId];
      // Idempotency safety net: if a caller passes already-remapped seeds without originalSceneId,
      // preserve the seed when lookupSceneId already points to a surviving final scene containing it.
      if (!mappedSceneId) {
        const finalEntry = sceneByFinalId.get(lookupSceneId);
        if (finalEntry) {
          const finalSceneSeedIds = toSeedArtistsArray(finalEntry.scene?.seedArtists)
            .map((name) => normalizeArtistId(name))
            .filter(Boolean);
          const seedCandidates = [
            seed.id,
            seed.query,
            seed.correctedQuery,
            seed.originalQuery,
            seed.candidateId,
          ]
            .filter(Boolean)
            .map((val) => normalizeArtistId(String(val)));
          if (
            seedCandidates.some(
              (cand) => cand && finalSceneSeedIds.length > 0 && isCanonicalSeedMatch(cand, finalSceneSeedIds)
            )
          ) {
            mappedSceneId = lookupSceneId;
          }
        }
      }
      if (!mappedSceneId) continue;
      const meta = sceneByFinalId.get(mappedSceneId);
      const customOrCurated =
        meta?.scene?.customName?.trim() || meta?.scene?.curatedSceneName?.trim();
      const nextSceneLabel = meta
        ? customOrCurated
          ? `Scene ${meta.idx + 1} • ${customOrCurated}`
          : `Scene ${meta.idx + 1}`
        : seed.sceneLabel;
      survivingSeeds.push({
        ...seed,
        originalSceneId: lookupSceneId,
        sceneId: mappedSceneId,
        sceneLabel: nextSceneLabel,
      });
    } else {
      survivingSeeds.push(seed);
    }
  }

  const totalTokenCost = computeBatchScenesTokenCost({
    batchScenes: uncuratedScenes,
    allBoardScenes: finalScenes,
    hasActiveFilters: (sc) => hasActiveDiscoveryFilters(sc?.discoveryFilters),
  }).totalCost;

  const uncachedScenesCount = computeUncachedScenesCount(uncuratedScenes, survivingSeeds);
  const droppedSceneCount = Math.max(0, initialUncuratedSceneCount - uncuratedScenes.length);

  return {
    scenes: finalScenes,
    uncuratedScenes,
    survivingSeeds,
    sceneIdMap,
    nextAutoManagedBridgeIds,
    totalTokenCost,
    uncachedScenesCount,
    droppedBridgeCount,
    droppedSceneCount,
    initialUncuratedSceneCount,
    didChange: true,
  };
}

/**
 * Recomputes batch/routing flags after Box 4 `Remove` reconciles the draft so
 * collapsing a multi-scene live batch to 1 cached Direct Hit routes through
 * `authorizeDirectHitCallable` settlement instead of falling into `[HARD GUARD]`.
 */
export function resolvePostRemovalRoutingState<
  TSeed extends UncachedSceneSeedSlot & { isKnownCacheHit?: boolean }
>(params: {
  survivingUncuratedScenes: ProjectScene[];
  targetSceneId: string;
  survivingSeeds: TSeed[];
  activeDiscoveryFilters?: DiscoveryFilters;
}): {
  isBatchMultiScene: boolean;
  isLiveSynthesis: boolean;
  routingDecision: RoutingDecision;
  targetSceneSeeds: TSeed[];
} {
  const {
    survivingUncuratedScenes,
    targetSceneId,
    survivingSeeds,
    activeDiscoveryFilters,
  } = params;
  const isBatchMultiScene = survivingUncuratedScenes.length > 1;
  const targetScene =
    survivingUncuratedScenes.find((sc) => (sc.sceneId || sc.id) === targetSceneId) ||
    survivingUncuratedScenes[0];
  const resolvedTargetId = targetScene?.sceneId || targetScene?.id || targetSceneId;
  const targetSeedNames = toSeedArtistsArray(targetScene?.seedArtists);
  const targetSceneSeeds = survivingSeeds.filter(
    (s) => !s.sceneId || s.sceneId === resolvedTargetId
  );
  const hasActiveFilters = hasActiveDiscoveryFilters(activeDiscoveryFilters);
  const isLiveSynthesis = hasActiveFilters || targetSeedNames.length > 1 || isBatchMultiScene;
  const verdicts: CacheVerdict[] =
    targetSceneSeeds.length > 0
      ? targetSceneSeeds.map((s) =>
          s.isTopologyHit ? 'TOPOLOGY_HIT' : s.isKnownCacheHit ? 'STUB' : 'MISS'
        )
      : ['MISS'];
  const routingDecision = deriveRoutingDecision(verdicts, isLiveSynthesis);

  return {
    isBatchMultiScene,
    isLiveSynthesis,
    routingDecision,
    targetSceneSeeds,
  };
}

/**
 * Resolves the authoritative scenes array for Step Zero minting, pre-job persistence,
 * and executeCurationPipeline payloads so an in-flight stale snapshot cannot clobber
 * a confirmed multi-scene draft back to [scene-1].
 */
export function resolveConfirmedBatchScenesForJob(params: {
  confirmedBatchScenes: ProjectScene[];
  liveScenesRef: ProjectScene[];
  fallbackScene?: ProjectScene;
}): ProjectScene[] {
  const { confirmedBatchScenes, liveScenesRef, fallbackScene } = params;
  if (Array.isArray(confirmedBatchScenes) && confirmedBatchScenes.length > 0) {
    return [...confirmedBatchScenes];
  }
  if (Array.isArray(liveScenesRef) && liveScenesRef.length > 0) {
    return [...liveScenesRef];
  }
  return [fallbackScene || createEmptyProjectScene(0)];
}

/**
 * Blocks stale pre-curation Firestore snapshots (null, 'idle', or 'completed' without
 * an activeJobId) while curation setup is in flight so they never overwrite local multi-scene drafts.
 */
export function shouldBypassStaleProjectSnapshotDuringSetup(params: {
  isInFlightSetupLock: boolean;
  incomingStatus: string | null | undefined;
  incomingJobId: string | null | undefined;
}): boolean {
  const { isInFlightSetupLock, incomingStatus, incomingJobId } = params;
  if (!isInFlightSetupLock || Boolean(incomingJobId)) {
    return false;
  }
  return !incomingStatus || incomingStatus === 'idle' || incomingStatus === 'completed';
}

/**
 * Synchronizes any auto-managed Bridge Scene whose adjacent flanking scenes changed
 * seeds, discovery filters, or curation status ahead of `Update Zcene`. Clears stale
 * 0-node/populated bridge outputs and resets `status: 'idle'` so the Bridge Scene
 * cleanly re-curates behind its flanking scenes at 0T bundled.
 */
export function syncBridgeScenesForFlankingEdits(scenes: ProjectScene[]): {
  scenes: ProjectScene[];
  syncedBridgeIds: string[];
} {
  if (!Array.isArray(scenes) || scenes.length < 3) {
    return { scenes: Array.isArray(scenes) ? [...scenes] : [], syncedBridgeIds: [] };
  }

  const normalizeSeedKey = (raw: string): string =>
    toSeedArtistsArray(raw).map(getNormalizedSeedSlug).filter(Boolean).sort().join('::');

  const isFlankDirtyOrUncurated = (sc: ProjectScene | undefined): boolean => {
    if (!sc) return false;
    const liveSeeds = normalizeSeedKey(sc.seedArtists);
    if (!liveSeeds) return false;
    if (!isSceneCuratedOrCompleted(sc)) return true;
    const baseSeeds = normalizeSeedKey(sc.curatedSeedArtists || '');
    if (liveSeeds !== baseSeeds) return true;
    const liveFilters = JSON.stringify(sc.discoveryFilters || {});
    const baseFilters = JSON.stringify(sc.curatedDiscoveryFilters || {});
    return liveFilters !== baseFilters;
  };

  const nextScenes = [...scenes];
  const syncedBridgeIds: string[] = [];

  for (let idx = 1; idx < nextScenes.length - 1; idx++) {
    const bridge = nextScenes[idx];
    if (!bridge || bridge.isAutoBridge !== true) continue;
    const left = nextScenes[idx - 1];
    const right = nextScenes[idx + 1];
    const leftSeeds = toSeedArtistsArray(left?.seedArtists);
    const rightSeeds = toSeedArtistsArray(right?.seedArtists);
    if (leftSeeds.length === 0 || rightSeeds.length === 0) continue;

    const combined = combineBridgeSeeds(leftSeeds, rightSeeds);
    if (!combined.seedArtists) continue;

    const expectedKey = normalizeSeedKey(combined.seedArtists);
    const existingKey = normalizeSeedKey(bridge.curatedSeedArtists || bridge.seedArtists || '');
    const flankingChanged =
      expectedKey !== existingKey ||
      isFlankDirtyOrUncurated(left) ||
      isFlankDirtyOrUncurated(right);

    if (!flankingChanged) continue;

    const bridgeId = String(bridge.sceneId || bridge.id || `scene-${idx + 1}`).trim();
    nextScenes[idx] = normalizeProjectScene(
      {
        ...bridge,
        seedArtists: combined.seedArtists,
        seedIds: combined.seedIds,
        seedArtistIds: combined.seedIds,
        graphData: { nodes: [], links: [] },
        synthesisRationale: '',
        artistSnippets: {},
        bridgeOutcome: undefined,
        bridgeCorridorRationale: undefined,
        bridgeCrossSceneLinks: undefined,
        status: 'idle',
      },
      idx
    );
    syncedBridgeIds.push(bridgeId);
  }

  return { scenes: nextScenes, syncedBridgeIds };
}
