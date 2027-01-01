import {
  Node,
  Link,
  GraphData,
  ProjectScene,
  CrossSceneLink,
  CanvasNodeRef,
  SceneCenterOffset,
  DiscoveryFilters,
  ZineImageSlot,
  ZineEditorialImageEntry,
  OverarchingHistoryEntry,
} from '../types';
import { stripCountrySlug, extractTrailingCountryIso, areCountryIsosCompatible, stripLeadingTheFromSlug, extractCountrySlug, normalizeIsoCode } from './isoCountries';
import {
  buildCityOriginNodeId,
  formatCityCanvasLabel,
  isCityOriginNode,
  parseCanonicalOrigin,
} from './originNormalization';
import {
  CANONICAL_LABEL_SLUG_ALIASES,
  normalizeCanonicalLabelId,
} from './labelNormalization';
import { computeBaseProjectTokenCost } from './tokenEconomy';
export { CANONICAL_LABEL_SLUG_ALIASES, normalizeCanonicalLabelId };

export const SCENE_BASE_CENTER_X = 1000;
export const SCENE_BASE_CENTER_Y = 1000;
export const MAX_SCENES_PER_PROJECT = 5;
export const SCENE_HORIZONTAL_STRIDE = 1200;
/** Previous V43.0 stride. Retained to detect and migrate Coordinate Memory from 950px to 1200px. */
export const PREV_SCENE_HORIZONTAL_STRIDE = 950;
/** Pre-V43.1 stride. Retained only to detect and migrate legacy Coordinate Memory. */
export const LEGACY_SCENE_HORIZONTAL_STRIDE = 1600;
/** Territory & Seed Integrity bounds around each Scene's deterministic center. */
export const SCENE_TERRITORY_MAX_DX = 520;
export const SCENE_TERRITORY_MAX_DY = 750;
export const SCENE_SEED_MAX_DX = 280;
export const SCENE_SEED_MAX_DY = 280;
/** Multi-root scenes allow individual co-roots up to ±360px while requiring their centroid within ±220px. */
export const SCENE_MULTI_SEED_MAX_DX = 360;
export const SCENE_MULTI_SEED_MAX_DY = 360;
export const SCENE_MULTI_SEED_CENTROID_MAX_D = 220;

export function isBridgeSceneMetadata(scene: Partial<ProjectScene> | null | undefined): boolean {
  return Boolean(scene && scene.isAutoBridge === true);
}

export function isCompletedEditorialBridge(scene: Partial<ProjectScene> | null | undefined): boolean {
  return Boolean(
    scene &&
      scene.isAutoBridge === true &&
      (scene.status === 'completed' || scene.status === 'ready')
  );
}

export function isZeroNodeEditorialBridge(scene: Partial<ProjectScene> | null | undefined): boolean {
  if (!isCompletedEditorialBridge(scene)) return false;
  if (!scene?.graphData) return true;
  if (Array.isArray((scene.graphData as any).nodes)) {
    return (scene.graphData as any).nodes.length === 0;
  }
  if (typeof (scene.graphData as any) === 'string') {
    try {
      const parsed = JSON.parse(scene.graphData as any);
      return !Array.isArray(parsed?.nodes) || parsed.nodes.length === 0;
    } catch {
      return true;
    }
  }
  return true;
}

/**
 * Assigns dense 1-based visual stop numbers (1, 2, ...) to all scenes EXCEPT 0-node
 * completed editorial Bridge Scenes (which map to `null` / unnumbered).
 */
export function computeVisualSceneNumberMap(
  scenes: Array<Partial<ProjectScene>> | null | undefined
): Map<string, number | null> {
  const map = new Map<string, number | null>();
  if (!Array.isArray(scenes) || scenes.length === 0) return map;
  let nextNum = 1;
  scenes.forEach((scene, idx) => {
    const sceneKey = String(scene?.sceneId || scene?.id || `scene-${idx + 1}`).trim();
    if (isZeroNodeEditorialBridge(scene)) {
      map.set(sceneKey, null);
    } else {
      map.set(sceneKey, nextNum);
      nextNum += 1;
    }
  });
  return map;
}

export function isSceneCuratedOrCompleted(scene: Partial<ProjectScene> | null | undefined): boolean {
  if (!scene) return false;
  if (scene.graphData) {
    if (Array.isArray(scene.graphData.nodes) && scene.graphData.nodes.length > 0) {
      return true;
    }
    if (typeof (scene.graphData as any) === 'string') {
      try {
        const parsed = JSON.parse(scene.graphData as any);
        if (Array.isArray(parsed?.nodes) && parsed.nodes.length > 0) {
          return true;
        }
      } catch {
        // ignore invalid json
      }
    }
  }
  return isCompletedEditorialBridge(scene);
}

/**
 * Assigns dense horizontal canvas slots (0, 1, 2, ...) strictly to scenes that own
 * graph nodes (`graphData.nodes.length > 0`), eliminating empty horizontal voids when
 * a 0-node completed Bridge Scene sits between populated scenes.
 */
export function computeCompactCanvasSlotMap(
  scenes: Array<Partial<ProjectScene>> | null | undefined
): Map<string, number> {
  const slotMap = new Map<string, number>();
  if (!Array.isArray(scenes) || scenes.length === 0) return slotMap;

  const sorted = scenes
    .map((scene, idx) => ({
      scene,
      idx,
      logicalIndex: typeof scene?.sceneIndex === 'number' && Number.isFinite(scene.sceneIndex) ? scene.sceneIndex : idx,
    }))
    .sort((a, b) => a.logicalIndex - b.logicalIndex || a.idx - b.idx);

  const getNodeCount = (scene: Partial<ProjectScene> | null | undefined): number => {
    if (!scene?.graphData) return 0;
    if (Array.isArray((scene.graphData as any).nodes)) {
      return (scene.graphData as any).nodes.length;
    }
    if (typeof (scene.graphData as any) === 'string') {
      try {
        const parsed = JSON.parse(scene.graphData as any);
        return Array.isArray(parsed?.nodes) ? parsed.nodes.length : 0;
      } catch {
        return 0;
      }
    }
    return 0;
  };

  // Only compact logical indices when an actual 0-node completed editorial Bridge Scene is present,
  // preserving explicit logical sceneIndex positions for sparse legacy test arrays (e.g. [scene-1, scene-3]).
  const hasZeroNodeEditorialBridge = sorted.some(
    ({ scene }) => isCompletedEditorialBridge(scene) && getNodeCount(scene) === 0
  );

  let slot = 0;
  for (const { scene, idx, logicalIndex } of sorted) {
    if (getNodeCount(scene) > 0) {
      const sceneId = String(scene?.sceneId || scene?.id || `scene-${logicalIndex + 1 || idx + 1}`).trim();
      slotMap.set(sceneId, hasZeroNodeEditorialBridge ? slot : logicalIndex);
      slot += 1;
    }
  }
  return slotMap;
}

export function getSceneCenterOffset(sceneIndex: number): SceneCenterOffset {
  const safeIndex = Number.isFinite(sceneIndex) && sceneIndex >= 0 ? Math.floor(sceneIndex) : 0;
  return {
    x: SCENE_BASE_CENTER_X + safeIndex * SCENE_HORIZONTAL_STRIDE,
    y: SCENE_BASE_CENTER_Y,
  };
}

/**
 * Coordinate Memory Migration (1600px / 950px → 1200px stride).
 * Given a scene index and a sample of saved X coordinates belonging to that scene, returns the
 * horizontal delta required to move the cluster from its previous center to the current center
 * (1000 + k*1200). Returns 0 when the coordinates already sit closest to the current center (idempotent).
 */
export function detectLegacyStrideShiftX(sceneIndex: number, sampleXs: Array<number | null | undefined>): number {
  const k = Number.isFinite(sceneIndex) ? Math.floor(sceneIndex) : 0;
  if (k < 1) return 0;
  const xs = (sampleXs || []).filter((x): x is number => typeof x === 'number' && Number.isFinite(x));
  if (xs.length === 0) return 0;
  const meanX = xs.reduce((sum, x) => sum + x, 0) / xs.length;
  const currentCenterX = SCENE_BASE_CENTER_X + k * SCENE_HORIZONTAL_STRIDE;

  // Base-Center Detection: If topology sits unshifted around the base center (X ≈ 1000),
  // e.g. from single-artist cache in Firestore, it must be shifted to Scene k center (k * 1200px).
  const distToBase = Math.abs(meanX - SCENE_BASE_CENTER_X);
  if (distToBase < 350) {
    return currentCenterX - SCENE_BASE_CENTER_X;
  }

  const legacy1600CenterX = SCENE_BASE_CENTER_X + k * LEGACY_SCENE_HORIZONTAL_STRIDE;
  const prev950CenterX = SCENE_BASE_CENTER_X + k * PREV_SCENE_HORIZONTAL_STRIDE;

  const distTo1600 = Math.abs(meanX - legacy1600CenterX);
  const distTo950 = Math.abs(meanX - prev950CenterX);
  const distToCurrent = Math.abs(meanX - currentCenterX);

  if (distTo1600 < distToCurrent && distTo1600 <= distTo950) {
    return currentCenterX - legacy1600CenterX;
  }
  if (distTo950 < distToCurrent && distTo950 < distTo1600) {
    return currentCenterX - prev950CenterX;
  }
  return 0;
}

function isLegacyCenterOffset(centerOffset: any, sceneIndex: number): boolean {
  if (!centerOffset || typeof centerOffset.x !== 'number' || sceneIndex < 1) return false;
  const is1600 = Math.abs(centerOffset.x - (SCENE_BASE_CENTER_X + sceneIndex * LEGACY_SCENE_HORIZONTAL_STRIDE)) < 0.5;
  const is950 = Math.abs(centerOffset.x - (SCENE_BASE_CENTER_X + sceneIndex * PREV_SCENE_HORIZONTAL_STRIDE)) < 0.5;
  const is1050 = Math.abs(centerOffset.x - (SCENE_BASE_CENTER_X + sceneIndex * 1050)) < 0.5;
  return is1600 || is950 || is1050;
}

function shiftNodeX<T extends Record<string, any>>(node: T, dx: number): T {
  if (!dx || !node) return node;
  const next: Record<string, any> = { ...node };
  if (typeof next.x === 'number') next.x = next.x + dx;
  if (typeof next.fx === 'number') next.fx = next.fx + dx;
  return next as T;
}

function resolveSceneIndexForNodeId(
  nodeId: string,
  sceneIndexById: Map<string, number>,
  explicitIndex?: unknown
): number {
  if (typeof explicitIndex === 'number' && Number.isFinite(explicitIndex)) return Math.floor(explicitIndex);
  const sceneId = extractSceneIdFromNodeId(nodeId);
  if (!sceneId) return 0;
  if (sceneIndexById.has(sceneId)) return sceneIndexById.get(sceneId)!;
  const match = sceneId.match(/^scene-(\d+)$/i);
  return match ? Math.max(0, parseInt(match[1], 10) - 1) : 0;
}

function buildSceneIndexMap(scenes?: Array<Partial<ProjectScene>> | null): Map<string, number> {
  const map = new Map<string, number>();
  (scenes || []).forEach((s, idx) => {
    const id = String(s?.sceneId || s?.id || '').toLowerCase();
    if (id) map.set(id, typeof s?.sceneIndex === 'number' ? s.sceneIndex : idx);
  });
  return map;
}

/**
 * Migrates a saved `canvasLayout` (CanvasNodeRef[]) written under the legacy 1600px stride.
 * Each scene's refs are shifted as a group (x and fx) only when their mean X sits nearer the
 * legacy center — idempotent and safe to call on every load.
 */
export function migrateLegacyCanvasLayout<T extends { id?: string; nodeId?: string; x?: number; fx?: number | null }>(
  layout: T[] | null | undefined,
  scenes?: Array<Partial<ProjectScene>> | null
): T[] {
  if (!Array.isArray(layout) || layout.length === 0) return Array.isArray(layout) ? layout : [];
  const sceneIndexById = buildSceneIndexMap(scenes);
  const groups = new Map<number, number[]>();
  const refIndex: number[] = layout.map((ref) => {
    const idx = resolveSceneIndexForNodeId(String(ref?.id || ref?.nodeId || ''), sceneIndexById);
    if (!groups.has(idx)) groups.set(idx, []);
    if (typeof ref?.x === 'number') groups.get(idx)!.push(ref.x);
    return idx;
  });
  const shifts = new Map<number, number>();
  groups.forEach((xs, idx) => shifts.set(idx, detectLegacyStrideShiftX(idx, xs)));
  if (Array.from(shifts.values()).every((dx) => dx === 0)) return layout;
  return layout.map((ref, i) => shiftNodeX(ref as any, shifts.get(refIndex[i]) || 0) as T);
}

/**
 * Migrates a composite/project `GraphData` whose scene-namespaced nodes were settled under the
 * legacy 1600px stride. Links are left untouched.
 */
export function migrateLegacyGraphDataCoords<G extends { nodes?: any[]; links?: any[] }>(
  graph: G | null | undefined,
  scenes?: Array<Partial<ProjectScene>> | null
): G | null | undefined {
  if (!graph || !Array.isArray(graph.nodes) || graph.nodes.length === 0) return graph;
  const sceneIndexById = buildSceneIndexMap(scenes);
  const groups = new Map<number, number[]>();
  const nodeIdx = graph.nodes.map((n: any) => {
    const idx = resolveSceneIndexForNodeId(String(n?.id || ''), sceneIndexById, n?.sceneIndex);
    if (!groups.has(idx)) groups.set(idx, []);
    if (typeof n?.x === 'number') groups.get(idx)!.push(n.x);
    return idx;
  });
  const shifts = new Map<number, number>();
  groups.forEach((xs, idx) => shifts.set(idx, detectLegacyStrideShiftX(idx, xs)));
  if (Array.from(shifts.values()).every((dx) => dx === 0)) return graph;
  return {
    ...graph,
    nodes: graph.nodes.map((n: any, i: number) => shiftNodeX(n, shifts.get(nodeIdx[i]) || 0)),
  };
}

/**
 * Strips D3-mutated object references and `undefined` properties from a GraphData so it is
 * safe to serialize across HTTPS Callable boundaries (links carry plain string IDs).
 */
export function sanitizeGraphDataForTransport(graph: any): GraphData {
  const nodes = Array.isArray(graph?.nodes) ? graph.nodes : [];
  const links = Array.isArray(graph?.links) ? graph.links : [];
  const stripUndefined = (obj: Record<string, any>) => {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(obj || {})) {
      if (v !== undefined && typeof v !== 'function') out[k] = v;
    }
    return out;
  };
  const cleanNodes = nodes
    .filter((n: any) => n && n.id)
    .map((n: any) => {
      const { vx, vy, index, ...rest } = n;
      return stripUndefined(rest);
    });
  const cleanLinks = links
    .map((l: any) => {
      if (!l) return null;
      const source = typeof l.source === 'object' && l.source !== null ? l.source.id : l.source;
      const target = typeof l.target === 'object' && l.target !== null ? l.target.id : l.target;
      if (typeof source !== 'string' || typeof target !== 'string' || !source || !target) return null;
      const { index, ...rest } = l;
      return stripUndefined({ ...rest, source, target });
    })
    .filter(Boolean);
  const out: GraphData = { nodes: cleanNodes as Node[], links: cleanLinks as Link[] };
  if (graph?.synthesisRationale) out.synthesisRationale = graph.synthesisRationale;
  return out;
}

/** Applies `sanitizeGraphDataForTransport` to every scene's graphData and strips undefined fields. */
export function sanitizeScenesForTransport(scenes: ProjectScene[]): ProjectScene[] {
  if (!Array.isArray(scenes)) return [];
  return scenes.map((s) => {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(s || {})) {
      if (v !== undefined && typeof v !== 'function') out[k] = v;
    }
    out.graphData = sanitizeGraphDataForTransport(s?.graphData);
    return out as ProjectScene;
  });
}

export function namespaceSceneNodeId(sceneId: string, canonicalId: string): string {
  const cleanSceneId = (sceneId || 'scene-1').trim();
  const cleanCanonical = stripSceneNamespace(canonicalId);
  return `${cleanSceneId}::${cleanCanonical}`;
}

export function stripSceneNamespace(nodeId: string): string {
  if (!nodeId || typeof nodeId !== 'string') return '';
  return nodeId.replace(/^(?:scene-\d+(?:::|-))+/i, '').trim();
}

export function extractSceneIdFromNodeId(nodeId: string): string | null {
  if (!nodeId || typeof nodeId !== 'string') return null;
  const match = nodeId.match(/^(scene-\d+)(?:::|-)/i);
  return match ? match[1].toLowerCase() : null;
}

export function normalizeCanonicalEntityId(id: string): string {
  const stripped = stripSceneNamespace(id);
  return stripped
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * Defensive universal normalizer that converts any `seedArtists` representation
 * (`string[]`, `'::'`-delimited `string`, `null`, `undefined`, etc.) into a clean `string[]`.
 * Guarantees `.filter()`, `.map()`, `.forEach()`, and `.join()` never throw.
 */
export function toSeedArtistsArray(raw: unknown): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    const out: string[] = [];
    for (const item of raw) {
      if (typeof item === 'string') {
        for (const part of item.split('::')) {
          const trimmed = part.trim();
          if (trimmed) out.push(trimmed);
        }
      }
    }
    return out;
  }
  if (typeof raw === 'string') {
    return raw
      .split('::')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

/**
 * Defensive universal normalizer that converts any `seedArtists` representation
 * (`string[]` or `'::'`-delimited `string`) into the canonical `'::'`-delimited `string`.
 */
export function toSeedArtistsString(raw: unknown): string {
  return toSeedArtistsArray(raw).join('::');
}

export function isCanonicalSeedMatch(nodeIdOrLabel: string, seedList: string[]): boolean {
  if (!nodeIdOrLabel || !Array.isArray(seedList) || seedList.length === 0) return false;
  const cleanTarget = stripSceneNamespace(nodeIdOrLabel).trim();
  const targetNorm = normalizeCanonicalEntityId(cleanTarget);
  const targetBare = normalizeCanonicalEntityId(stripCountrySlug(cleanTarget));
  const targetNormNoThe = stripLeadingTheFromSlug(targetNorm);
  const targetBareNoThe = stripLeadingTheFromSlug(targetBare);
  const targetIso = extractTrailingCountryIso(cleanTarget);
  if (!targetNorm) return false;

  return seedList.some((seed) => {
    if (!seed) return false;
    const cleanSeed = stripSceneNamespace(seed).trim();
    const seedNorm = normalizeCanonicalEntityId(cleanSeed);
    const seedBare = normalizeCanonicalEntityId(stripCountrySlug(cleanSeed));
    const seedNormNoThe = stripLeadingTheFromSlug(seedNorm);
    const seedBareNoThe = stripLeadingTheFromSlug(seedBare);
    const seedIso = extractTrailingCountryIso(cleanSeed);
    if (!seedNorm) return false;
    if (targetNorm === seedNorm) return true;
    if (
      (targetBare && targetBare === seedNorm && targetNorm.length > seedNorm.length) ||
      (seedBare && seedBare === targetNorm && seedNorm.length > targetNorm.length) ||
      (targetBareNoThe && targetBareNoThe === seedNormNoThe && targetNormNoThe.length > seedNormNoThe.length) ||
      (seedBareNoThe && seedBareNoThe === targetNormNoThe && seedNormNoThe.length > targetNormNoThe.length)
    ) {
      return true;
    }
    if (targetIso && seedIso && !areCountryIsosCompatible(targetIso, seedIso)) {
      return false;
    }
    if (Boolean(targetBare) && Boolean(seedBare) && targetBare === seedBare) {
      return true;
    }
    return Boolean(targetBareNoThe) && Boolean(seedBareNoThe) && targetBareNoThe === seedBareNoThe;
  });
}

/**
 * Resolves the effective seed list for a scene, preserving canonical disambiguated
 * IDs (e.g. ["korn-us"]) when healthy, but safely falling back to curatedSeedArtists
 * if seedIds is missing, empty, or contradictory (e.g. corrupted ["green-day"]).
 */
export function resolveSceneSeedList(scene: {
  curatedSeedArtists?: string;
  seedArtists?: string;
  seedIds?: string[];
  seedArtistIds?: string[];
}): string[] {
  const curatedSeeds = scene.curatedSeedArtists ? toSeedArtistsArray(scene.curatedSeedArtists) : [];
  const candidateSeedIds = scene.seedIds?.length
    ? scene.seedIds
    : scene.seedArtistIds?.length
      ? scene.seedArtistIds
      : [];
  const isCandidateConsistent =
    curatedSeeds.length > 0 &&
    candidateSeedIds.length > 0 &&
    candidateSeedIds.every((id) => isCanonicalSeedMatch(id, curatedSeeds)) &&
    curatedSeeds.every((seed) => isCanonicalSeedMatch(seed, candidateSeedIds));

  if (isCandidateConsistent) {
    return candidateSeedIds;
  }
  if (curatedSeeds.length > 0) {
    return curatedSeeds;
  }
  if (candidateSeedIds.length > 0) {
    return candidateSeedIds;
  }
  return toSeedArtistsArray(scene.seedArtists);
}

/**
 * Validates that a Zine editorial image URL is a valid, non-empty https:// URL.
 */
export function validateZineImageUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' || !parsed.hostname) return null;
    return trimmed;
  } catch {
    return null;
  }
}

export const MAX_ZINE_IMAGE_SLOTS = 8;
export const MAX_CURATED_SCENE_NAME_LENGTH = 20;

const GENERIC_SCENE_NAME_SINGLETONS = new Set([
  'rock',
  'pop',
  'jazz',
  'country',
  'metal',
  'punk',
  'folk',
  'blues',
  'soul',
  'funk',
  'rap',
  'hip hop',
  'hip-hop',
  'electronic',
  'dance',
  'indie',
  'alternative',
  'classical',
  'music',
  'sound',
  'sounds',
  'scene',
  'various',
  'unknown',
]);

/**
 * Normalizes and validates a concise AI-generated micro-scene name (1-3 words, max 20 chars).
 * Rejects generic single-word parent genres, "Scene N" / "Bridge Scene" labels, slash-joined
 * strings, and exact seed-artist echoes.
 */
export function normalizeCuratedSceneName(
  raw: unknown,
  seedNames?: string[]
): string | undefined {
  if (typeof raw !== 'string') return undefined;
  if (raw.includes('/')) return undefined;

  const cleaned = raw
    .replace(/[\u2013\u2014]+/g, ' ')
    .replace(/^[\s"'“”‘’]+|[\s"'“”‘’]+$/g, '')
    .replace(/^scene\s*:\s*/i, '')
    .replace(/[.,;:!?-]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return undefined;
  if (/^scene(?:\s+\d+)?$/i.test(cleaned)) return undefined;
  if (/^bridge\s+scene(?:\s+\d+)?$/i.test(cleaned)) return undefined;
  if (/^crossover(?:\s+\d+)?$/i.test(cleaned)) return undefined;
  if (GENERIC_SCENE_NAME_SINGLETONS.has(cleaned.toLowerCase())) return undefined;

  if (Array.isArray(seedNames) && seedNames.length > 0) {
    const cleanedNorm = normalizeCanonicalEntityId(cleaned);
    if (cleanedNorm) {
      const matchesSeed = seedNames.some((seed) => {
        if (!seed || typeof seed !== 'string') return false;
        const bareSeedNorm = normalizeCanonicalEntityId(stripCountrySlug(seed));
        const rawSeedNorm = normalizeCanonicalEntityId(seed);
        return cleanedNorm === bareSeedNorm || cleanedNorm === rawSeedNorm;
      });
      if (matchesSeed) return undefined;
    }
  }

  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length < 1 || words.length > 3) return undefined;
  if (cleaned.length > MAX_CURATED_SCENE_NAME_LENGTH) return undefined;

  return cleaned;
}

/**
 * Zero-cost Step 0 Direct Hit fallback for legacy cached artist docs lacking `curatedSceneName`.
 * Splits slash/comma-separated genres (e.g. "Jazz / Jazz Fusion", "Hard Bop / Soul Jazz")
 * and returns the first segment passing `normalizeCuratedSceneName`.
 */
export function resolveFallbackCuratedSceneNameFromGenre(
  rawGenre: unknown,
  seedNames?: string[]
): string | undefined {
  if (typeof rawGenre !== 'string' || !rawGenre.trim()) return undefined;
  const segments = rawGenre
    .split(/[\/,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  for (const seg of segments) {
    const valid = normalizeCuratedSceneName(seg, seedNames);
    if (valid) return valid;
  }
  return undefined;
}

/**
 * Resolves either a plain https:// string or a { url, caption, credit } object
 * into a normalized ZineImageSlot, or null if invalid (stripping deprecated blockOffset).
 */
export function resolveZineImageSlot(raw: unknown): ZineImageSlot | null {
  if (typeof raw === 'string') {
    const validUrl = validateZineImageUrl(raw);
    return validUrl ? { url: validUrl } : null;
  }
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Record<string, unknown>;
  const validUrl = validateZineImageUrl(candidate.url);
  if (!validUrl) return null;

  const caption =
    typeof candidate.caption === 'string'
      ? candidate.caption.replace(/\s+/g, ' ').trim().slice(0, 140)
      : '';
  const credit =
    typeof candidate.credit === 'string'
      ? candidate.credit.replace(/\u2014/g, '-').replace(/\s+/g, ' ').trim().slice(0, 120)
      : '';

  return {
    url: validUrl,
    ...(caption ? { caption } : {}),
    ...(credit ? { credit } : {}),
  };
}

/**
 * Serializes a ZineImageSlot back into plain URL string (when no caption or credit)
 * or compact { url, caption?, credit? } object for backward-compatible Firestore persistence.
 */
export function serializeZineImageEntry(
  slot: ZineImageSlot | null | undefined
): ZineEditorialImageEntry {
  if (!slot || !slot.url) return null;
  const caption =
    typeof slot.caption === 'string'
      ? slot.caption.replace(/\s+/g, ' ').trim().slice(0, 140)
      : '';
  const credit =
    typeof slot.credit === 'string'
      ? slot.credit.replace(/\u2014/g, '-').replace(/\s+/g, ' ').trim().slice(0, 120)
      : '';
  if (!caption && !credit) return slot.url;
  return {
    url: slot.url,
    ...(caption ? { caption } : {}),
    ...(credit ? { credit } : {}),
  };
}

/**
 * Normalizes up to MAX_ZINE_IMAGE_SLOTS (8) per-block Zine editorial image entries.
 * Transparently migrates any legacy entry with blockOffset === 1 at index i to i + 1
 * when slot i + 1 is empty, trims trailing nulls, and returns undefined when all slots are null.
 */
export function normalizeZineImages(
  raw: unknown
): ZineEditorialImageEntry[] | undefined {
  let arr: unknown = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed.startsWith('[')) return undefined;
    try {
      arr = JSON.parse(trimmed);
    } catch {
      return undefined;
    }
  }
  if (!Array.isArray(arr)) return undefined;

  const limit = Math.min(arr.length, MAX_ZINE_IMAGE_SLOTS);
  const slots: (ZineImageSlot | null)[] = Array.from({ length: MAX_ZINE_IMAGE_SLOTS }, () => null);

  for (let i = 0; i < limit; i++) {
    const resolved = resolveZineImageSlot(arr[i]);
    if (!resolved) continue;
    const hasLegacyOffset = Boolean(
      arr[i] && typeof arr[i] === 'object' && (arr[i] as Record<string, unknown>).blockOffset === 1
    );
    if (
      hasLegacyOffset &&
      i + 1 < MAX_ZINE_IMAGE_SLOTS &&
      !resolveZineImageSlot(arr[i + 1]) &&
      slots[i + 1] === null
    ) {
      slots[i + 1] = resolved;
    } else if (slots[i] === null) {
      slots[i] = resolved;
    }
  }

  const serialized: ZineEditorialImageEntry[] = slots.map((slot) => serializeZineImageEntry(slot));
  while (serialized.length > 0 && serialized[serialized.length - 1] === null) {
    serialized.pop();
  }
  return serialized.length > 0 ? serialized : undefined;
}

/**
 * Normalizes an optional custom Zine editorial headline.
 * Collapses whitespace/newlines, trims, limits to 120 characters,
 * and returns undefined when empty so unedited Zines incur zero storage overhead.
 */
export function normalizeZineTitle(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, 120);
  return cleaned.length > 0 ? cleaned : undefined;
}

/**
 * Normalizes an optional Zine Curator's Note / Intro dedication paragraph.
 * Returns undefined when empty so unedited Zines incur zero overhead.
 */
export function normalizeZineIntro(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 600);
  return cleaned.length > 0 ? cleaned : undefined;
}

/**
 * Canonicalizes a `ProjectScene` object so that `sceneId` & `id`, `title` & `name`,
 * `seedArtists` (string), and `seedIds` & `seedArtistIds` (string[]) are always
 * present and synchronized across frontend and backend boundaries.
 */
export function normalizeProjectScene(
  raw: Partial<ProjectScene> | Record<string, any> | null | undefined,
  fallbackIndex: number = 0
): ProjectScene {
  const s = raw || {};
  const sceneIndex =
    typeof s.sceneIndex === 'number' && Number.isFinite(s.sceneIndex) && s.sceneIndex >= 0
      ? Math.floor(s.sceneIndex)
      : Math.max(0, Math.floor(fallbackIndex));
  const sceneId = String(s.sceneId || s.id || `scene-${sceneIndex + 1}`).trim();

  let graphData: GraphData = { nodes: [], links: [] };
  if (s.graphData) {
    try {
      const parsedGraph =
        typeof s.graphData === 'string' ? JSON.parse(s.graphData) : s.graphData;
      if (parsedGraph && typeof parsedGraph === 'object') {
        graphData = {
          nodes: Array.isArray(parsedGraph.nodes) ? parsedGraph.nodes : [],
          links: Array.isArray(parsedGraph.links) ? parsedGraph.links : [],
          ...(parsedGraph.synthesisRationale
            ? { synthesisRationale: parsedGraph.synthesisRationale }
            : {}),
        };
      }
    } catch {
      graphData = { nodes: [], links: [] };
    }
  }

  let discoveryFilters: DiscoveryFilters = {};
  if (s.discoveryFilters) {
    try {
      const parsedFilters =
        typeof s.discoveryFilters === 'string'
          ? JSON.parse(s.discoveryFilters)
          : s.discoveryFilters;
      if (parsedFilters && typeof parsedFilters === 'object') {
        discoveryFilters = parsedFilters;
      }
    } catch {
      discoveryFilters = {};
    }
  }

  const seedsArray = toSeedArtistsArray(s.seedArtists);
  const seedArtists = seedsArray.join('::');
  const rawSeedIds =
    Array.isArray(s.seedIds) && s.seedIds.length > 0
      ? s.seedIds
      : Array.isArray(s.seedArtistIds) && s.seedArtistIds.length > 0
        ? s.seedArtistIds
        : [];
  let seedIds =
    rawSeedIds.length > 0
      ? rawSeedIds.map((id: any) => String(id).trim()).filter(Boolean)
      : seedsArray.map((seed) => normalizeCanonicalEntityId(seed)).filter(Boolean);

  const hasGraphNodes = Boolean(graphData.nodes && graphData.nodes.length > 0);
  const isCurated = hasGraphNodes || isCompletedEditorialBridge(s);

  // V47.19: Self-heal bare seedIds / seedArtistIds on curated scenes back to their canonical -iso root node IDs
  // (preferring isSeed || isSceneSeed || group === 0 root artist nodes first before falling back to general artist nodes).
  if (isCurated && graphData.nodes.length > 0 && seedIds.length > 0) {
    const artistNodes = graphData.nodes.filter((n: any) => n && n.type === 'artist');
    const rootArtistNodes = artistNodes.filter(
      (n: any) => Boolean(n.isSceneSeed || n.isSeed) || n.group === 0
    );
    seedIds = seedIds.map((id) => {
      if (extractTrailingCountryIso(id)) return id;
      const matchesSlot = (n: any) => {
        const nodeCleanId = stripSceneNamespace(String(n.canonicalId || n.id || '')).trim();
        return (
          isCanonicalSeedMatch(nodeCleanId, [id]) ||
          (typeof n.label === 'string' && isCanonicalSeedMatch(n.label, [id]))
        );
      };
      const matchedNode = rootArtistNodes.find(matchesSlot) || artistNodes.find(matchesSlot);
      if (!matchedNode) return id;
      const candidateCanonicalId = normalizeCanonicalEntityId(
        stripSceneNamespace(String(matchedNode.canonicalId || matchedNode.id || ''))
      );
      return extractTrailingCountryIso(candidateCanonicalId) ? candidateCanonicalId : id;
    });
  }

  let curatedSeedArtists: string;
  if (typeof s.curatedSeedArtists === 'string' && s.curatedSeedArtists.trim().length > 0) {
    curatedSeedArtists = s.curatedSeedArtists.trim();
  } else if (isCurated) {
    // Guardrail 1: derive curatedSeedArtists from the scene's actual root/seed artist node labels in graphData.nodes first (if present) before falling back to raw.seedArtists.
    const rootArtistNodes = graphData.nodes.filter(
      (n: any) => n && n.type === 'artist' && (Boolean(n.isSceneSeed || n.isSeed) || n.group === 0 || rawSeedIds.some((id: any) => String(id) === n.id || String(id) === stripSceneNamespace(n.canonicalId || n.id)))
    );
    if (rootArtistNodes.length > 0) {
      const seenRoots = new Set<string>();
      const rootNames: string[] = [];
      for (const n of rootArtistNodes) {
        const name = String(n.label || stripSceneNamespace(n.canonicalId || n.id) || '').trim();
        const norm = normalizeCanonicalEntityId(name);
        if (norm && !seenRoots.has(norm)) {
          seenRoots.add(norm);
          rootNames.push(name);
        }
      }
      curatedSeedArtists = rootNames.length > 0 ? rootNames.join('::') : seedArtists;
    } else {
      curatedSeedArtists = seedArtists;
    }
  } else {
    curatedSeedArtists = '';
  }

  // Heal slug names in curatedSeedArtists and seedArtists if graphData.nodes has human .label (e.g. harms-way-us -> Harm's Way)
  let resolvedSeedArtists = seedArtists;
  if (isCurated && graphData.nodes && graphData.nodes.length > 0) {
    const cleanSeedString = (str: string) => {
      if (!str) return str;
      const list = toSeedArtistsArray(str);
      const cleaned = list.map(seed => {
        const matchingNode = graphData.nodes.find((n: any) =>
          n && n.type === 'artist' &&
          (n.id === seed ||
           n.id === normalizeCanonicalEntityId(seed) ||
           stripSceneNamespace(n.canonicalId || n.id) === stripSceneNamespace(seed))
        );
        if (matchingNode && matchingNode.label && matchingNode.label.trim()) {
          return matchingNode.label.trim();
        }
        return seed;
      });
      return cleaned.join('::');
    };
    curatedSeedArtists = cleanSeedString(curatedSeedArtists);
    resolvedSeedArtists = cleanSeedString(resolvedSeedArtists);
  }

  let curatedDiscoveryFilters: DiscoveryFilters;
  if (s.curatedDiscoveryFilters && typeof s.curatedDiscoveryFilters === 'object') {
    try {
      curatedDiscoveryFilters = typeof s.curatedDiscoveryFilters === 'string'
        ? JSON.parse(s.curatedDiscoveryFilters)
        : s.curatedDiscoveryFilters;
    } catch {
      curatedDiscoveryFilters = isCurated ? discoveryFilters : {};
    }
  } else {
    curatedDiscoveryFilters = isCurated ? discoveryFilters : {};
  }

  const rawTitle = String(s.title || s.name || '').trim();
  const isGenericDefaultTitle = /^Scene\s+\d+$/i.test(rawTitle);
  const hasExplicitCustomName = typeof s.customName === 'string' && s.customName.trim().length > 0;
  let title =
    !isCurated && seedsArray.length === 0 && !hasExplicitCustomName
      ? `Scene ${sceneIndex + 1}`
      : rawTitle && (!isGenericDefaultTitle || seedsArray.length === 0)
        ? rawTitle
        : seedsArray.length > 0
          ? seedsArray.join(', ')
          : `Scene ${sceneIndex + 1}`;

  // Heal slug title if graphData.nodes has matching human label
  if (isCurated && graphData.nodes && graphData.nodes.length > 0) {
    const matchingNode = graphData.nodes.find((n: any) =>
      n && n.type === 'artist' &&
      (n.id === title ||
       n.id === normalizeCanonicalEntityId(title) ||
       stripSceneNamespace(n.canonicalId || n.id) === stripSceneNamespace(title))
    );
    if (matchingNode && matchingNode.label && matchingNode.label.trim()) {
      title = matchingNode.label.trim();
    } else if (curatedSeedArtists && (!rawTitle || isGenericDefaultTitle || /^[a-z0-9_-]+$/.test(title))) {
      title = toSeedArtistsArray(curatedSeedArtists).join(', ');
    }
  }

  const status =
    s.status ||
    (graphData.nodes && graphData.nodes.length > 0 ? 'ready' : 'unmapped');

  // Coordinate Memory Migration (1600px → 950px stride): rebase legacy centers and any
  // settled node coordinates stored inside this scene's graphData.
  let centerOffset: SceneCenterOffset = s.centerOffset || getSceneCenterOffset(sceneIndex);
  if (isLegacyCenterOffset(centerOffset, sceneIndex)) {
    centerOffset = { ...centerOffset, x: getSceneCenterOffset(sceneIndex).x };
  }
  if (sceneIndex >= 1 && graphData.nodes.length > 0) {
    const nodeShift = detectLegacyStrideShiftX(
      sceneIndex,
      graphData.nodes.map((n: any) => n?.x)
    );
    if (nodeShift !== 0) {
      graphData = { ...graphData, nodes: graphData.nodes.map((n: any) => shiftNodeX(n, nodeShift)) };
    }
  }

  const normalizedZineTitle = normalizeZineTitle((s as any).zineTitle);
  const normalizedZineIntro = normalizeZineIntro((s as any).zineIntro);
  const normalizedZineImages = normalizeZineImages((s as any).zineImages);
  const normalizedCuratedSceneName = normalizeCuratedSceneName((s as any).curatedSceneName);
  const normalizedIsAutoBridge = s.isAutoBridge === true;
  const rawBridgeSources = (s as any).bridgeSourceSceneIds;
  const normalizedBridgeSourceSceneIds: [string, string] | undefined =
    Array.isArray(rawBridgeSources) &&
    rawBridgeSources.length === 2 &&
    typeof rawBridgeSources[0] === 'string' &&
    rawBridgeSources[0].trim().length > 0 &&
    typeof rawBridgeSources[1] === 'string' &&
    rawBridgeSources[1].trim().length > 0
      ? [rawBridgeSources[0].trim(), rawBridgeSources[1].trim()]
      : undefined;
  const rawBridgeOutcome = (s as any).bridgeOutcome;
  const normalizedBridgeOutcome: ProjectScene['bridgeOutcome'] | undefined =
    rawBridgeOutcome === 'populated' ||
    rawBridgeOutcome === 'direct_connection' ||
    rawBridgeOutcome === 'no_bridge' ||
    rawBridgeOutcome === 'degraded'
      ? rawBridgeOutcome
      : undefined;
  const rawBridgeCorridorRationale = (s as any).bridgeCorridorRationale;
  const normalizedBridgeCorridorRationale =
    typeof rawBridgeCorridorRationale === 'string' && rawBridgeCorridorRationale.trim().length > 0
      ? rawBridgeCorridorRationale.trim().slice(0, 500)
      : undefined;
  const normalizedBridgeCrossSceneLinks = parseCrossSceneLinks((s as any).bridgeCrossSceneLinks);

  return {
    id: sceneId,
    sceneId,
    sceneIndex,
    title,
    name: title,
    ...(s.customName && typeof s.customName === 'string' && s.customName.trim()
      ? { customName: s.customName.trim() }
      : {}),
    ...(normalizedCuratedSceneName ? { curatedSceneName: normalizedCuratedSceneName } : {}),
    seedArtists: resolvedSeedArtists,
    curatedSeedArtists,
    seedIds,
    seedArtistIds: seedIds,
    ...(Array.isArray(s.activeNodes) ? { activeNodes: s.activeNodes } : {}),
    discoveryFilters,
    curatedDiscoveryFilters,
    graphData,
    synthesisRationale: s.synthesisRationale || graphData.synthesisRationale || '',
    ...(normalizedZineTitle ? { zineTitle: normalizedZineTitle } : {}),
    ...(normalizedZineIntro ? { zineIntro: normalizedZineIntro } : {}),
    ...(normalizedZineImages ? { zineImages: normalizedZineImages } : {}),
    ...(s.zineAutoImagesSeeded === true ? { zineAutoImagesSeeded: true } : {}),
    artistSnippets: s.artistSnippets && typeof s.artistSnippets === 'object' ? s.artistSnippets : {},
    centerOffset,
    status,
    ...(s.pathway ? { pathway: s.pathway } : {}),
    ...(s.generationType ? { generationType: s.generationType } : {}),
    ...(normalizedIsAutoBridge ? { isAutoBridge: true } : {}),
    ...(normalizedBridgeSourceSceneIds ? { bridgeSourceSceneIds: normalizedBridgeSourceSceneIds } : {}),
    ...(normalizedBridgeOutcome ? { bridgeOutcome: normalizedBridgeOutcome } : {}),
    ...(normalizedBridgeCorridorRationale
      ? { bridgeCorridorRationale: normalizedBridgeCorridorRationale }
      : {}),
    ...(normalizedBridgeCrossSceneLinks.length > 0
      ? { bridgeCrossSceneLinks: normalizedBridgeCrossSceneLinks }
      : {}),
    updatedAt: typeof s.updatedAt === 'number' ? s.updatedAt : Date.now(),
  };
}

export function createEmptyProjectScene(
  sceneIndex: number,
  seedArtists: string | string[] = '',
  discoveryFilters: DiscoveryFilters = {}
): ProjectScene {
  return normalizeProjectScene(
    {
      sceneIndex,
      seedArtists: toSeedArtistsString(seedArtists),
      discoveryFilters: discoveryFilters || {},
      graphData: { nodes: [], links: [] },
      synthesisRationale: '',
      artistSnippets: {},
      centerOffset: getSceneCenterOffset(sceneIndex),
      status: 'unmapped',
      updatedAt: Date.now(),
    },
    sceneIndex
  );
}

export const createEmptyScene = createEmptyProjectScene;

/**
 * Returns the resolved display name for a Scene.
 * Precedence: `scene.customName` > `scene.curatedSceneName` (when curated) > `Scene ${index + 1}`.
 */
export function getSceneDisplayName(
  scene: Partial<ProjectScene> | null | undefined,
  fallbackIndex?: number
): string {
  if (!scene) {
    return typeof fallbackIndex === 'number' ? `Scene ${fallbackIndex + 1}` : 'Scene';
  }
  if (scene.customName && typeof scene.customName === 'string' && scene.customName.trim()) {
    return scene.customName.trim();
  }
  const curated = typeof scene.curatedSceneName === 'string' ? scene.curatedSceneName.trim() : '';
  const hasExplicitEmptyDraftGraph = Boolean(
    scene.graphData &&
    Array.isArray(scene.graphData.nodes) &&
    scene.graphData.nodes.length === 0 &&
    scene.status !== 'ready' &&
    scene.status !== 'completed'
  );
  if (curated && !hasExplicitEmptyDraftGraph) {
    return curated;
  }
  const idx = typeof scene.sceneIndex === 'number'
    ? scene.sceneIndex
    : typeof fallbackIndex === 'number'
    ? fallbackIndex
    : 0;
  return `Scene ${idx + 1}`;
}

/**
 * Formats the uppercase positional Scene badge pill for per-scene Zine editorial headers.
 * Always returns strictly positional labels (`"SCENE 1"`, `"SCENE 2"`, `"SCENE 3"`, etc.)
 * regardless of customName or curatedSceneName, mapping back to ROOTS stop circles while
 * the chapter H1/H2 headline directly below displays the unified scene name.
 */
export function formatZineSceneBadgeLabel(
  scene: Partial<ProjectScene> | null | undefined,
  fallbackIndex: number = 0,
  allScenes?: Array<Partial<ProjectScene>> | null
): string {
  if (isZeroNodeEditorialBridge(scene)) {
    if (scene?.bridgeOutcome === 'degraded') return 'BRIDGE SKIPPED';
    if (scene?.bridgeOutcome === 'no_bridge') return 'NO DIRECT BRIDGE';
    return 'DIRECT CONNECTION';
  }
  if (Array.isArray(allScenes) && allScenes.length > 0 && scene) {
    const sceneKey = String(scene.sceneId || scene.id || `scene-${fallbackIndex + 1}`).trim();
    const visualMap = computeVisualSceneNumberMap(allScenes);
    const visualNum = visualMap.get(sceneKey);
    if (typeof visualNum === 'number' && visualNum >= 1) {
      return `SCENE ${visualNum}`;
    }
  }
  const idx =
    typeof scene?.sceneIndex === 'number' && Number.isFinite(scene.sceneIndex) && scene.sceneIndex >= 0
      ? Math.floor(scene.sceneIndex)
      : Math.max(0, Math.floor(fallbackIndex));
  return `SCENE ${idx + 1}`;
}

/**
 * Resolves the display name for a cross-scene target node with its scene label suffix.
 * Uses `customName` if set (e.g. "Rainer Maria (American Football)"),
 * falling back to `Scene N` (e.g. "Rainer Maria (Scene 3)") if no custom title is defined.
 */
export function resolveCrossSceneTargetName(
  node: { id: string; sceneId?: string; sceneIndex?: number; label?: string; canonicalId?: string },
  scenes: ProjectScene[] = [],
  baseDisplayLabel?: string
): string {
  const baseLabel =
    (baseDisplayLabel && baseDisplayLabel.trim()) ||
    (node.label && node.label.trim()) ||
    stripSceneNamespace(node.canonicalId || node.id);

  const targetSceneId =
    node.sceneId ||
    extractSceneIdFromNodeId(node.id) ||
    (typeof node.sceneIndex === 'number' ? `scene-${node.sceneIndex + 1}` : undefined);

  const targetScene =
    (scenes || []).find(s => (s.sceneId || s.id) === targetSceneId) ||
    (typeof node.sceneIndex === 'number' ? (scenes || [])[node.sceneIndex] : undefined);

  const fallbackIdx =
    typeof node.sceneIndex === 'number'
      ? node.sceneIndex
      : targetSceneId
      ? parseInt(targetSceneId.replace(/^scene-/i, ''), 10) - 1
      : 0;

  const sceneName = getSceneDisplayName(targetScene, fallbackIdx);
  return `${baseLabel} (${sceneName})`;
}

/**
 * Computes container-clamped horizontal positioning for dropdown menus
 * anchored to flex-wrapping pills (e.g. Scene pills in the ROOTS drawer).
 *
 * Ensures 0px left cropping (left >= 0 in container) and 0px right cropping
 * (left + menuWidth <= containerWidth) regardless of which row a pill wraps onto.
 */
export function computeClampedDropdownLeft(
  pillOffsetLeft: number,
  containerClientWidth: number,
  menuWidth = 192
): { idealLeftInContainer: number; offsetLeftRelativeToPill: number } {
  const idealLeftInContainer = Math.max(
    0,
    Math.min(pillOffsetLeft, containerClientWidth - menuWidth)
  );
  const offsetLeftRelativeToPill = idealLeftInContainer - pillOffsetLeft;
  return { idealLeftInContainer, offsetLeftRelativeToPill };
}

/**
 * Normalizes a `CrossSceneLink` so both `sourceSceneId`/`targetSceneId` and
 * `fromSceneId`/`toSceneId` (plus `sourceCanonicalId`/`targetCanonicalId` and
 * `fromNodeId`/`toNodeId`) are always populated and consistent.
 */
export function normalizeCrossSceneLink(
  raw: Partial<CrossSceneLink> | Record<string, any> | null | undefined
): CrossSceneLink | null {
  if (!raw || typeof raw !== 'object') return null;
  const sourceSceneId = String(raw.sourceSceneId || raw.fromSceneId || '').trim();
  const targetSceneId = String(raw.targetSceneId || raw.toSceneId || '').trim();
  if (!sourceSceneId || !targetSceneId || sourceSceneId === targetSceneId) return null;

  const sourceCanonicalId = stripSceneNamespace(
    String(raw.sourceCanonicalId || raw.fromNodeId || raw.sourceNodeId || '').trim()
  );
  const targetCanonicalId = stripSceneNamespace(
    String(raw.targetCanonicalId || raw.toNodeId || raw.targetNodeId || '').trim()
  );
  if (!sourceCanonicalId || !targetCanonicalId) return null;

  const sourceNodeId =
    raw.sourceNodeId && String(raw.sourceNodeId).includes('::')
      ? String(raw.sourceNodeId).trim()
      : namespaceSceneNodeId(sourceSceneId, sourceCanonicalId);
  const targetNodeId =
    raw.targetNodeId && String(raw.targetNodeId).includes('::')
      ? String(raw.targetNodeId).trim()
      : namespaceSceneNodeId(targetSceneId, targetCanonicalId);
  const id = String(raw.id || `${sourceNodeId}--${targetNodeId}`).trim();
  const bridgeType = raw.bridgeType === 'sonic_lineage' ? 'sonic_lineage' : 'identity';
  const forwardContext = String(
    raw.forwardContext || 'bridges both constellations as a shared anchor with'
  ).trim();
  const inverseContext = String(raw.inverseContext || forwardContext).trim();
  const weight =
    typeof raw.weight === 'number' && Number.isFinite(raw.weight)
      ? raw.weight
      : bridgeType === 'identity'
        ? 1.0
        : 0.85;

  return {
    id,
    sourceSceneId,
    targetSceneId,
    fromSceneId: sourceSceneId,
    toSceneId: targetSceneId,
    sourceNodeId,
    targetNodeId,
    fromNodeId: sourceCanonicalId,
    toNodeId: targetCanonicalId,
    sourceCanonicalId,
    targetCanonicalId,
    bridgeType,
    forwardContext,
    inverseContext,
    weight,
  };
}

/**
 * Deterministically identifies shared canonical Artist or Label entities across Scene pairs
 * and generates `bridgeType: 'identity'` CrossSceneLinks ([Rule 26], [Rule 44]).
 */
export function computeDeterministicIdentityBridges(scenes: ProjectScene[]): CrossSceneLink[] {
  if (!Array.isArray(scenes) || scenes.length < 2) return [];

  const bridges: CrossSceneLink[] = [];
  const seenBridgeKeys = new Set<string>();

  for (let i = 0; i < scenes.length; i++) {
    const sceneA = scenes[i];
    const nodesA = sceneA?.graphData?.nodes || [];
    if (nodesA.length === 0) continue;

    const seedsA = sceneA.seedIds?.length
      ? sceneA.seedIds
      : sceneA.seedArtistIds?.length
        ? sceneA.seedArtistIds
        : toSeedArtistsArray(sceneA.seedArtists);

    for (let j = i + 1; j < scenes.length; j++) {
      const sceneB = scenes[j];
      const nodesB = sceneB?.graphData?.nodes || [];
      if (nodesB.length === 0) continue;

      const seedsB = sceneB.seedIds?.length
        ? sceneB.seedIds
        : sceneB.seedArtistIds?.length
          ? sceneB.seedArtistIds
          : toSeedArtistsArray(sceneB.seedArtists);

      for (const nodeA of nodesA) {
        if (nodeA.type !== 'artist' && nodeA.type !== 'label') continue;
        const canonA = stripSceneNamespace(nodeA.canonicalId || nodeA.id);
        const normA = nodeA.type === 'label'
          ? normalizeCanonicalLabelId(nodeA.label || canonA)
          : normalizeCanonicalEntityId(canonA);
        const bareA = stripCountrySlug(normA);

        const matchingNodeB = nodesB.find((nodeB) => {
          if (nodeB.type !== nodeA.type) return false;
          const canonB = stripSceneNamespace(nodeB.canonicalId || nodeB.id);
          const normB = nodeB.type === 'label'
            ? normalizeCanonicalLabelId(nodeB.label || canonB)
            : normalizeCanonicalEntityId(canonB);
          if (normA === normB) return true;
          const bareB = stripCountrySlug(normB);
          return Boolean(bareA && bareB && bareA === bareB && normA === normB);
        });

        if (!matchingNodeB) continue;

        const sceneAId = sceneA.sceneId || sceneA.id || `scene-${i + 1}`;
        const sceneBId = sceneB.sceneId || sceneB.id || `scene-${j + 1}`;
        const canonB = stripSceneNamespace(matchingNodeB.canonicalId || matchingNodeB.id);
        const sourceNodeId = namespaceSceneNodeId(sceneAId, canonA);
        const targetNodeId = namespaceSceneNodeId(sceneBId, canonB);
        const bridgeId = `${sourceNodeId}--${targetNodeId}`;

        if (seenBridgeKeys.has(bridgeId)) continue;
        seenBridgeKeys.add(bridgeId);

        const isSeedInA =
          nodeA.type === 'artist' &&
          (Boolean(nodeA.isSceneSeed) || Boolean(nodeA.isSeed) || isCanonicalSeedMatch(canonA, seedsA));
        const isSeedInB =
          matchingNodeB.type === 'artist' &&
          (Boolean(matchingNodeB.isSceneSeed) || Boolean(matchingNodeB.isSeed) || isCanonicalSeedMatch(canonB, seedsB));

        let forwardContext = 'bridges both constellations as a shared anchor with';
        let inverseContext = 'bridges both constellations as a shared anchor with';

        if (!isSeedInA && isSeedInB) {
          forwardContext = 'appears as a foundational Root Artist in';
          inverseContext = 'emerged as a recommended peer within';
        } else if (isSeedInA && !isSeedInB) {
          forwardContext = 'emerged as a recommended peer within';
          inverseContext = 'appears as a foundational Root Artist in';
        } else if (nodeA.type === 'label') {
          forwardContext = 'anchors both scenes through shared label roster with';
          inverseContext = 'anchors both scenes through shared label roster with';
        }

        const normalizedBridge = normalizeCrossSceneLink({
          id: bridgeId,
          sourceSceneId: sceneAId,
          targetSceneId: sceneBId,
          sourceNodeId,
          targetNodeId,
          sourceCanonicalId: canonA,
          targetCanonicalId: canonB,
          bridgeType: 'identity',
          forwardContext,
          inverseContext,
          weight: 1.0,
        });
        if (normalizedBridge) bridges.push(normalizedBridge);
      }
    }
  }

  return bridges;
}

/**
 * Merges deterministic `identity` bridges with AI-synthesized `sonic_lineage` bridges,
 * ensuring deterministic identity bridges take precedence on identical endpoint pairs.
 */
export function mergeCrossSceneLinks(
  deterministicBridges: CrossSceneLink[],
  aiBridges: CrossSceneLink[] = []
): CrossSceneLink[] {
  const merged = new Map<string, CrossSceneLink>();

  const makePairKey = (link: CrossSceneLink): string => {
    const srcScene = link.sourceSceneId || link.fromSceneId || '';
    const tgtScene = link.targetSceneId || link.toSceneId || '';
    const srcCanon = link.sourceCanonicalId || link.fromNodeId || stripSceneNamespace(link.sourceNodeId || '');
    const tgtCanon = link.targetCanonicalId || link.toNodeId || stripSceneNamespace(link.targetNodeId || '');
    const a = `${srcScene}::${normalizeCanonicalEntityId(srcCanon)}`;
    const b = `${tgtScene}::${normalizeCanonicalEntityId(tgtCanon)}`;
    return [a, b].sort().join('--');
  };

  for (const rawD of deterministicBridges || []) {
    const d = normalizeCrossSceneLink(rawD);
    if (d) merged.set(makePairKey(d), d);
  }

  for (const rawAi of aiBridges || []) {
    const ai = normalizeCrossSceneLink(rawAi);
    if (!ai) continue;
    const key = makePairKey(ai);
    if (!merged.has(key)) {
      merged.set(key, ai);
    }
  }

  return Array.from(merged.values());
}

export interface ResolveOverlapsOptions {
  maxIterations?: number;
  paddingX?: number;
  paddingY?: number;
  clusterExpansionFactor?: number;
}

export function getNodeDisplayLabel(node: Node): string {
  if (node.label && typeof node.label === 'string' && node.label.trim()) {
    return node.label.trim();
  }
  const canonRaw = stripSceneNamespace(String(node.canonicalId || node.id || ''));
  return canonRaw
    .split('-')
    .filter(Boolean)
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

/**
 * Resolves node and text-label collisions across scene clusters while strictly preserving
 * Box 5 (3.6 Flash) semantic radial hierarchy and artist-satellite orbital pairing ([Rule 21]).
 *
 * Guarantees:
 * 1. Root Artist Seeds (isSeed === true) stay permanently anchored at scene centers (mass = infinity).
 * 2. Artist Peers (type === 'artist') hold high inertia (mass = 6.7), adjusting minimally along their radial axis.
 * 3. 1-Degree Metadata Satellites (founded, genre, country, 1-degree label) are tethered within an orbit
 *    of r in [62px, 85px] around their parent artist, resolving clashes via tangential arc rotation.
 * 4. Wide labels ("Alternative Rock", "Emo / Post Hardcore") and vertical stacks (Tooth & Nail / 1991)
 *    achieve zero AABB overlap.
 */
export function resolveSceneNodeOverlaps(
  nodes: Node[],
  links: Link[] = [],
  options?: ResolveOverlapsOptions
): Node[] {
  if (!Array.isArray(nodes) || nodes.length <= 1) return nodes;

  const maxIterations = options?.maxIterations ?? 160;
  const padX = options?.paddingX ?? 16;
  const padY = options?.paddingY ?? 14;
  const expansionFactor = options?.clusterExpansionFactor ?? 1.0;

  // Helper to extract scene index from namespaced ID if sceneIndex is not set
  const extractSceneIndexFromId = (id: string): number | null => {
    const match = id?.match(/^scene-(\d+)/i);
    return match ? parseInt(match[1], 10) - 1 : null;
  };

  // Group nodes by sceneIndex
  const sceneGroups = new Map<number, Node[]>();
  nodes.forEach(n => {
    const sIdx = typeof n.sceneIndex === 'number' ? n.sceneIndex : (extractSceneIndexFromId(n.id) ?? 0);
    if (!sceneGroups.has(sIdx)) sceneGroups.set(sIdx, []);
    sceneGroups.get(sIdx)!.push(n);
  });

  // Build parent artist tether map from links
  // A metadata node with type !== 'artist' is tethered to parent A if it connects to an artist in the scene
  const parentMap = new Map<string, Node>();
  const artistById = new Map<string, Node>();
  nodes.forEach(n => {
    if (n.type === 'artist') artistById.set(n.id, n);
  });

  const metadataArtistNeighbors = new Map<string, Set<string>>();
  links.forEach(l => {
    if (l.isCrossSceneBridge) return;
    const sId = typeof l.source === 'object' ? l.source.id : l.source;
    const tId = typeof l.target === 'object' ? l.target.id : l.target;
    if (!sId || !tId) return;

    const sNode = nodes.find(n => n.id === sId);
    const tNode = nodes.find(n => n.id === tId);
    if (!sNode || !tNode) return;

    if (sNode.type !== 'artist' && tNode.type === 'artist') {
      if (!metadataArtistNeighbors.has(sId)) metadataArtistNeighbors.set(sId, new Set());
      metadataArtistNeighbors.get(sId)!.add(tId);
    } else if (tNode.type !== 'artist' && sNode.type === 'artist') {
      if (!metadataArtistNeighbors.has(tId)) metadataArtistNeighbors.set(tId, new Set());
      metadataArtistNeighbors.get(tId)!.add(sId);
    }
  });

  metadataArtistNeighbors.forEach((artistSet, metaId) => {
    if (artistSet.size === 1) {
      const parentId = Array.from(artistSet)[0];
      const parentNode = artistById.get(parentId);
      if (parentNode) {
        parentMap.set(metaId, parentNode);
      }
    }
  });

  // Process each scene cluster independently
  sceneGroups.forEach((sceneNodes, sIdx) => {
    const center = getSceneCenterOffset(sIdx);

    // Optional cluster expansion (e.g. 18% breathing room)
    if (expansionFactor > 1.0) {
      sceneNodes.forEach(n => {
        const isSeed = Boolean(n.isSeed || n.isSceneSeed);
        if (!isSeed && typeof n.x === 'number' && typeof n.y === 'number') {
          const dx = n.x - center.x;
          const dy = n.y - center.y;
          n.x = center.x + dx * expansionFactor;
          n.y = center.y + dy * expansionFactor;
          if (typeof n.fx === 'number') n.fx = n.x;
          if (typeof n.fy === 'number') n.fy = n.y;
        }
      });
    }

    // Group 1-degree petals by parent artist for balanced radial fanning
    const parentToPetals = new Map<string, Node[]>();
    sceneNodes.forEach(n => {
      const parent = parentMap.get(n.id);
      if (parent) {
        if (!parentToPetals.has(parent.id)) parentToPetals.set(parent.id, []);
        parentToPetals.get(parent.id)!.push(n);
      }
    });

    // Initialize unplaced or zero-distance metadata petals to outward arc
    sceneNodes.forEach(n => {
      if (parentMap.has(n.id)) {
        const parent = parentMap.get(n.id)!;
        const isParentRoot = Boolean(parent.isSeed || parent.isSceneSeed);
        const parentDistToCenter = Math.hypot((parent.x ?? center.x) - center.x, (parent.y ?? center.y) - center.y);
        const isParentNearCenter = isParentRoot || parentDistToCenter < 15;
        const targetR = isParentRoot ? 90 : 78;

        const distToParent = Math.hypot((n.x ?? 0) - (parent.x ?? 0), (n.y ?? 0) - (parent.y ?? 0));
        // If petal sits right on parent (< 45px), spawn it on outward arc relative to scene center or fanned out
        if (distToParent < 45 || isNaN(n.x ?? NaN) || isNaN(n.y ?? NaN)) {
          let outAngle: number;
          if (isParentNearCenter) {
            // Fix 1: When parent is near center (Root), do NOT collapse onto angle 0.
            // Preserve petal's existing angle around parent if distinct offset (hypot > 5),
            // or evenly fan out petals across 360 degrees using their index among that parent's petals.
            if (distToParent > 5 && !isNaN(n.x ?? NaN) && !isNaN(n.y ?? NaN)) {
              outAngle = Math.atan2((n.y ?? 0) - (parent.y ?? 0), (n.x ?? 0) - (parent.x ?? 0));
            } else {
              const siblings = parentToPetals.get(parent.id) || [n];
              const petalIdx = siblings.findIndex(s => s.id === n.id);
              const parentPetalCount = Math.max(1, siblings.length);
              outAngle = ((petalIdx * 2 * Math.PI) / parentPetalCount) - (Math.PI / 4);
            }
          } else {
            outAngle = Math.atan2((parent.y ?? center.y) - center.y, (parent.x ?? center.x) - center.x);
          }

          n.x = (parent.x ?? center.x) + targetR * Math.cos(outAngle);
          n.y = (parent.y ?? center.y) + targetR * Math.sin(outAngle);
          if (n.fx != null) n.fx = n.x;
          if (n.fy != null) n.fy = n.y;
        }
      }
    });

    // Helper for AABB half-extents
    const getHalfExtents = (n: Node) => {
      const label = getNodeDisplayLabel(n);
      const textWidth = Math.max(30, label.length * 7.5);
      const isSeed = Boolean(n.isSeed || n.isSceneSeed);
      const r = isSeed ? 18 : (n.type === 'artist' ? 16 : 14);
      // Fix 2: Give Root Artist nodes (+8px to hx, +12px to hy) for 32px icon, r=22 halo, and y=27 label clearance
      const seedClearance = isSeed ? 8 : 0;
      const hx = Math.max(r, textWidth / 2) + padX + seedClearance;
      const hy = 22 + padY + (isSeed ? 12 : 0); // 84px min vertical root-to-neighbor clearance (vs 72px peer-to-peer)
      return { hx, hy };
    };

    // Relaxation loop
    for (let iter = 0; iter < maxIterations; iter++) {
      const damping = Math.pow(0.94, iter);
      let overlapCount = 0;

      for (let i = 0; i < sceneNodes.length; i++) {
        for (let j = i + 1; j < sceneNodes.length; j++) {
          const A = sceneNodes[i];
          const B = sceneNodes[j];
          if (A.x === undefined || A.y === undefined || B.x === undefined || B.y === undefined) continue;

          const boxA = getHalfExtents(A);
          const boxB = getHalfExtents(B);

          const dx = B.x - A.x;
          const dy = B.y - A.y;
          const overlapX = (boxA.hx + boxB.hx) - Math.abs(dx);
          const overlapY = (boxA.hy + boxB.hy) - Math.abs(dy);

          if (overlapX > 0.01 && overlapY > 0.01) {
            const isSeedA = Boolean(A.isSeed || A.isSceneSeed);
            const isSeedB = Boolean(B.isSeed || B.isSceneSeed);
            if (isSeedA && isSeedB) continue; // Both are seeds: anchor coordinates are immutable!

            overlapCount++;

            let nx = dx !== 0 ? Math.sign(dx) : 1;
            let ny = dy !== 0 ? Math.sign(dy) : 0;
            const dist = Math.hypot(dx, dy);
            if (dist > 0.001) {
              nx = dx / dist;
              ny = dy / dist;
            }

            const parentA = parentMap.get(A.id);
            const parentB = parentMap.get(B.id);

            // Late-stage pure MTV convergence phase (iter >= 40):
            // Only reached by ultra-dense wide-label scenes where orbital rotation alone couldn't clear every box.
            // Pure damped MTV separation (<= 0.5) is oscillation-free and guarantees 0 AABB overlaps.
            if (iter >= 40) {
              if (isSeedA && !isSeedB) {
                if (overlapX <= overlapY) B.x += (dx !== 0 ? Math.sign(dx) : 1) * (overlapX + 0.5);
                else B.y += (dy !== 0 ? Math.sign(dy) : 1) * (overlapY + 0.5);
                if (B.fx != null) B.fx = B.x;
                if (B.fy != null) B.fy = B.y;
              } else if (isSeedB && !isSeedA) {
                if (overlapX <= overlapY) A.x -= (dx !== 0 ? Math.sign(dx) : 1) * (overlapX + 0.5);
                else A.y -= (dy !== 0 ? Math.sign(dy) : 1) * (overlapY + 0.5);
                if (A.fx != null) A.fx = A.x;
                if (A.fy != null) A.fy = A.y;
              } else {
                if (overlapX <= overlapY) {
                  const pushX = (dx !== 0 ? Math.sign(dx) : 1) * (overlapX * 0.48 + 0.25);
                  A.x -= pushX;
                  B.x += pushX;
                } else {
                  const pushY = (dy !== 0 ? Math.sign(dy) : 1) * (overlapY * 0.48 + 0.25);
                  A.y -= pushY;
                  B.y += pushY;
                }
                if (A.fx != null) A.fx = A.x;
                if (A.fy != null) A.fy = A.y;
                if (B.fx != null) B.fx = B.x;
                if (B.fy != null) B.fy = B.y;
              }
            }
            // Case 1: A is a 1-degree petal of parentA
            else if (parentA && !parentB) {
              const isOwnParent = B.id === parentA.id;
              if (isOwnParent && iter >= 30) {
                if (overlapX <= overlapY) {
                  A.x -= (dx !== 0 ? Math.sign(dx) : 1) * (overlapX + 0.5);
                } else {
                  A.y -= (dy !== 0 ? Math.sign(dy) : 1) * (overlapY + 0.5);
                }
                if (A.fx != null) A.fx = A.x;
                if (A.fy != null) A.fy = A.y;
              } else {
                const petalPushX = isOwnParent ? 0 : -nx;
                const petalPushY = isOwnParent ? (dy >= 0 ? -1 : 1) : -ny;
                const petalPushDist = isOwnParent ? Math.max(overlapY, 18) : Math.min(overlapX, overlapY) * damping;
                rotatePetalAlongArc(A, parentA, petalPushX, petalPushY, petalPushDist, iter >= 8);
              }
              if (!isSeedB && !isOwnParent) {
                const neighborPush = iter >= 16 ? 0.65 : 0.35;
                if (overlapX <= overlapY) {
                  B.x += (dx !== 0 ? Math.sign(dx) : 1) * overlapX * neighborPush * Math.max(0.4, damping);
                } else {
                  B.y += (dy !== 0 ? Math.sign(dy) : 1) * overlapY * neighborPush * Math.max(0.4, damping);
                }
                if (B.fx != null) B.fx = B.x;
                if (B.fy != null) B.fy = B.y;
              } else if (isSeedB && iter >= 16 && !(parentA.isSeed || parentA.isSceneSeed)) {
                // Late-iteration relief: peer artist's 1-degree petal colliding with an immutable Root Seed
                const pdx = (parentA.x ?? center.x) - B.x;
                const pdy = (parentA.y ?? center.y) - B.y;
                const pDist = Math.hypot(pdx, pdy) || 1;
                parentA.x = (parentA.x ?? center.x) + (pdx / pDist) * Math.min(overlapX, overlapY) * 0.35 * Math.max(0.4, damping);
                parentA.y = (parentA.y ?? center.y) + (pdy / pDist) * Math.min(overlapX, overlapY) * 0.35 * Math.max(0.4, damping);
                if (parentA.fx != null) parentA.fx = parentA.x;
                if (parentA.fy != null) parentA.fy = parentA.y;
                if (overlapX <= overlapY) {
                  A.x -= (dx !== 0 ? Math.sign(dx) : 1) * overlapX * 0.65 * Math.max(0.4, damping);
                } else {
                  A.y -= (dy !== 0 ? Math.sign(dy) : 1) * overlapY * 0.65 * Math.max(0.4, damping);
                }
                if (A.fx != null) A.fx = A.x;
                if (A.fy != null) A.fy = A.y;
              }
            }
            // Case 2: B is a 1-degree petal of parentB
            else if (parentB && !parentA) {
              const isOwnParent = A.id === parentB.id;
              if (isOwnParent && iter >= 30) {
                if (overlapX <= overlapY) {
                  B.x += (dx !== 0 ? Math.sign(dx) : 1) * (overlapX + 0.5);
                } else {
                  B.y += (dy !== 0 ? Math.sign(dy) : 1) * (overlapY + 0.5);
                }
                if (B.fx != null) B.fx = B.x;
                if (B.fy != null) B.fy = B.y;
              } else {
                const petalPushX = isOwnParent ? 0 : nx;
                const petalPushY = isOwnParent ? (dy >= 0 ? 1 : -1) : ny;
                const petalPushDist = isOwnParent ? Math.max(overlapY, 18) : Math.min(overlapX, overlapY) * damping;
                rotatePetalAlongArc(B, parentB, petalPushX, petalPushY, petalPushDist, iter >= 8);
              }
              if (!isSeedA && !isOwnParent) {
                const neighborPush = iter >= 16 ? 0.65 : 0.35;
                if (overlapX <= overlapY) {
                  A.x -= (dx !== 0 ? Math.sign(dx) : 1) * overlapX * neighborPush * Math.max(0.4, damping);
                } else {
                  A.y -= (dy !== 0 ? Math.sign(dy) : 1) * overlapY * neighborPush * Math.max(0.4, damping);
                }
                if (A.fx != null) A.fx = A.x;
                if (A.fy != null) A.fy = A.y;
              } else if (isSeedA && iter >= 16 && !(parentB.isSeed || parentB.isSceneSeed)) {
                // Late-iteration relief: peer artist's 1-degree petal colliding with an immutable Root Seed
                const pdx = (parentB.x ?? center.x) - A.x;
                const pdy = (parentB.y ?? center.y) - A.y;
                const pDist = Math.hypot(pdx, pdy) || 1;
                parentB.x = (parentB.x ?? center.x) + (pdx / pDist) * Math.min(overlapX, overlapY) * 0.35 * Math.max(0.4, damping);
                parentB.y = (parentB.y ?? center.y) + (pdy / pDist) * Math.min(overlapX, overlapY) * 0.35 * Math.max(0.4, damping);
                if (parentB.fx != null) parentB.fx = parentB.x;
                if (parentB.fy != null) parentB.fy = parentB.y;
                if (overlapX <= overlapY) {
                  B.x += (dx !== 0 ? Math.sign(dx) : 1) * overlapX * 0.65 * Math.max(0.4, damping);
                } else {
                  B.y += (dy !== 0 ? Math.sign(dy) : 1) * overlapY * 0.65 * Math.max(0.4, damping);
                }
                if (B.fx != null) B.fx = B.x;
                if (B.fy != null) B.fy = B.y;
              }
            }
            // Case 3: Both are 1-degree petals
            else if (parentA && parentB) {
              const effDamping = Math.max(0.25, damping);
              if (iter >= 30) {
                const factor = iter >= 50 ? 0.55 : 0.52 * effDamping;
                if (overlapX <= overlapY) {
                  const pushX = (dx !== 0 ? Math.sign(dx) : 1) * overlapX * factor;
                  A.x -= pushX;
                  B.x += pushX;
                } else {
                  const pushY = (dy !== 0 ? Math.sign(dy) : 1) * overlapY * factor;
                  A.y -= pushY;
                  B.y += pushY;
                }
                if (A.fx != null) A.fx = A.x;
                if (A.fy != null) A.fy = A.y;
                if (B.fx != null) B.fx = B.x;
                if (B.fy != null) B.fy = B.y;
              } else if (parentA.id === parentB.id) {
                // Sibling petals on same parent: rotate in opposite directions
                rotatePetalAlongArc(A, parentA, -nx, -ny, (overlapX + overlapY) * 0.5 * effDamping, iter >= 8);
                rotatePetalAlongArc(B, parentB, nx, ny, (overlapX + overlapY) * 0.5 * effDamping, iter >= 8);
              } else {
                rotatePetalAlongArc(A, parentA, -nx, -ny, Math.min(overlapX, overlapY) * 0.5 * effDamping, iter >= 8);
                rotatePetalAlongArc(B, parentB, nx, ny, Math.min(overlapX, overlapY) * 0.5 * effDamping, iter >= 8);
              }
            }
            // Case 4: One is an immutable seed
            else if (isSeedA && !isSeedB) {
              const seedPush = iter >= 20 ? 1.02 : Math.max(0.65, damping);
              if (overlapX <= overlapY) {
                B.x += (dx !== 0 ? Math.sign(dx) : 1) * overlapX * seedPush;
              } else {
                B.y += (dy !== 0 ? Math.sign(dy) : 1) * overlapY * seedPush;
              }
              if (B.fx != null) B.fx = B.x;
              if (B.fy != null) B.fy = B.y;
            } else if (isSeedB && !isSeedA) {
              const seedPush = iter >= 20 ? 1.02 : Math.max(0.65, damping);
              if (overlapX <= overlapY) {
                A.x -= (dx !== 0 ? Math.sign(dx) : 1) * overlapX * seedPush;
              } else {
                A.y -= (dy !== 0 ? Math.sign(dy) : 1) * overlapY * seedPush;
              }
              if (A.fx != null) A.fx = A.x;
              if (A.fy != null) A.fy = A.y;
            }
            // Case 5: Two non-seed nodes (two artists or labels)
            else {
              const effDamping = Math.max(0.25, damping);
              const factor = iter >= 50 ? 0.55 : 0.52 * effDamping;
              // Vertical stack guard: if horizontal delta is very small, add a slight lateral nudge
              if (Math.abs(dx) < 16) {
                const lateral = (i % 2 === 0 ? 1 : -1) * 16 * effDamping;
                A.x -= lateral;
                B.x += lateral;
              }
              if (overlapX <= overlapY) {
                const pushX = (dx !== 0 ? Math.sign(dx) : 1) * overlapX * factor;
                A.x -= pushX;
                B.x += pushX;
              } else {
                const pushY = (dy !== 0 ? Math.sign(dy) : 1) * overlapY * factor;
                A.y -= pushY;
                B.y += pushY;
              }
              if (A.fx != null) A.fx = A.x;
              if (A.fy != null) A.fy = A.y;
              if (B.fx != null) B.fx = B.x;
              if (B.fy != null) B.fy = B.y;
            }
          }
        }
      }

      // Hard clearance sweep against immutable Root Seeds during orbital phase (iter 20..39)
      const seedNodes = sceneNodes.filter(n => Boolean(n.isSeed || n.isSceneSeed));
      if (seedNodes.length > 0 && iter >= 20 && iter < 40) {
        for (const seed of seedNodes) {
          if (seed.x === undefined || seed.y === undefined) continue;
          const seedBox = getHalfExtents(seed);
          for (const n of sceneNodes) {
            if (n.id === seed.id || Boolean(n.isSeed || n.isSceneSeed)) continue;
            if (n.x === undefined || n.y === undefined) continue;
            const nBox = getHalfExtents(n);
            const sdx = n.x - seed.x;
            const sdy = n.y - seed.y;
            const sox = (seedBox.hx + nBox.hx) - Math.abs(sdx);
            const soy = (seedBox.hy + nBox.hy) - Math.abs(sdy);
            if (sox > 0.01 && soy > 0.01) {
              if (sox <= soy) {
                n.x += (sdx !== 0 ? Math.sign(sdx) : 1) * (sox + 0.5);
              } else {
                n.y += (sdy !== 0 ? Math.sign(sdy) : 1) * (soy + 0.5);
              }
              if (n.fx != null) n.fx = n.x;
              if (n.fy != null) n.fy = n.y;
            }
          }
        }
        // Also guarantee no 1-degree petal ends an iteration overlapping its own parent
        for (const n of sceneNodes) {
          const parent = parentMap.get(n.id);
          if (!parent || n.x === undefined || n.y === undefined || parent.x === undefined || parent.y === undefined) continue;
          const nBox = getHalfExtents(n);
          const pBox = getHalfExtents(parent);
          const pdx = n.x - parent.x;
          const pdy = n.y - parent.y;
          const pox = (nBox.hx + pBox.hx) - Math.abs(pdx);
          const poy = (nBox.hy + pBox.hy) - Math.abs(pdy);
          if (pox > 0.01 && poy > 0.01) {
            n.y += (pdy >= 0 ? 1 : -1) * (poy + 0.5);
            if (n.fx != null) n.fx = n.x;
            if (n.fy != null) n.fy = n.y;
          }
        }
      }

      // Fix 3: Keep nodes clamped safely inside territory bounds:
      sceneNodes.forEach(n => {
        if (!Boolean(n.isSeed || n.isSceneSeed) && typeof n.x === 'number' && typeof n.y === 'number') {
          const clampedX = center.x + Math.max(-SCENE_TERRITORY_MAX_DX, Math.min(SCENE_TERRITORY_MAX_DX, n.x - center.x));
          const clampedY = center.y + Math.max(-SCENE_TERRITORY_MAX_DY, Math.min(SCENE_TERRITORY_MAX_DY, n.y - center.y));
          n.x = clampedX;
          n.y = clampedY;
          if (n.fx != null) n.fx = n.x;
          if (n.fy != null) n.fy = n.y;
        }
      });

      if (overlapCount === 0) break;
    }
  });

  return nodes;
}

function rotatePetalAlongArc(
  petal: Node,
  parent: Node,
  pushX: number,
  pushY: number,
  pushDist: number,
  allowRadialRelief = false
) {
  const px = parent.x ?? 0;
  const py = parent.y ?? 0;
  const rx = (petal.x ?? px) - px;
  const ry = (petal.y ?? py) - py;
  const currentR = Math.hypot(rx, ry);
  const isParentRoot = Boolean(parent.isSeed || parent.isSceneSeed);
  const isLabelPetal = petal.type === 'label';
  const minR = isParentRoot ? (isLabelPetal ? 92 : 84) : 68;
  const baseMaxR = isParentRoot ? (isLabelPetal ? 126 : 104) : 92;
  const maxR = allowRadialRelief ? baseMaxR + 35 : baseMaxR;
  const defaultR = isParentRoot ? (isLabelPetal ? 106 : 90) : 78;
  let tetherR = Math.max(minR, Math.min(maxR, currentR || defaultR));
  if (allowRadialRelief) {
    tetherR = Math.min(maxR, tetherR + Math.min(18, pushDist * 0.5));
  }
  const currentTheta = Math.atan2(ry === 0 && rx === 0 ? 1 : ry, rx);

  // Tangent vector along orbit: (-sin(theta), cos(theta))
  const tx = -Math.sin(currentTheta);
  const ty = Math.cos(currentTheta);

  const dot = pushX * tx + pushY * ty;
  const dir = Math.abs(dot) > 0.05 ? Math.sign(dot) : 1;
  const angularDelta = dir * Math.max(0.12, Math.min(0.5, pushDist / tetherR));

  const newTheta = currentTheta + angularDelta;
  petal.x = px + tetherR * Math.cos(newTheta);
  petal.y = py + tetherR * Math.sin(newTheta);
  if (petal.fx != null) petal.fx = petal.x;
  if (petal.fy != null) petal.fy = petal.y;
}

/**
 * Conditional 2+ Shared-City Origin Promotion (v50.12, Option 1 topology).
 *
 * Non-destructive pure pass over populated scenes:
 * - Pass 1 counts distinct canonical `artist` identities per `cityKey` across ALL populated scenes
 *   (so the exact same artist appearing in Scene 1 and Scene 2 counts as 1, never inflating counts).
 * - Pass 2 rewrites promoted artists (cityKey count >= 2) to connect strictly to their promoted
 *   City Origin node (`origin-city-{iso}-{citySlug}`, `type: 'country'`, canvas `label: "City, CC"`
 *   with `gb` mapped to `UK`, full `origin: "City, Country"`), removing their Country spoke and
 *   pruning any Country node left at degree 0 in that scene.
 * - Unique-city, multi-origin, and country-only artists stay connected to their canonical Country node.
 */
export function applyConditionalCityOriginPromotion(scenes: ProjectScene[]): ProjectScene[] {
  if (!Array.isArray(scenes) || scenes.length === 0) return scenes;

  const cityArtists = new Map<string, Set<string>>();
  const cityMeta = new Map<string, { city: string; citySlug: string; countryIso: string; countryName: string }>();

  for (const scene of scenes) {
    const rawNodes = scene?.graphData?.nodes;
    if (!Array.isArray(rawNodes) || rawNodes.length === 0) continue;

    for (const node of rawNodes) {
      if (!node || node.type !== 'artist' || !node.id) continue;
      const canonId = stripSceneNamespace(node.canonicalId || node.id);
      const artistIdentityKey = normalizeCanonicalEntityId(canonId);
      if (!artistIdentityKey) continue;

      const parsed = parseCanonicalOrigin(node.origin, extractTrailingCountryIso(canonId));
      if (
        parsed.isMultiOrigin ||
        !parsed.city ||
        !parsed.citySlug ||
        !parsed.cityKey ||
        !parsed.countryIso ||
        !parsed.countryName
      ) {
        continue;
      }

      let artistSet = cityArtists.get(parsed.cityKey);
      if (!artistSet) {
        artistSet = new Set<string>();
        cityArtists.set(parsed.cityKey, artistSet);
      }
      artistSet.add(artistIdentityKey);
      if (!cityMeta.has(parsed.cityKey)) {
        cityMeta.set(parsed.cityKey, {
          city: parsed.city,
          citySlug: parsed.citySlug,
          countryIso: parsed.countryIso,
          countryName: parsed.countryName,
        });
      }
    }
  }

  const promotedCityKeys = new Set<string>();
  cityArtists.forEach((artists, cityKey) => {
    if (artists.size >= 2) {
      promotedCityKeys.add(cityKey);
    }
  });

  if (promotedCityKeys.size === 0) {
    return scenes;
  }

  return scenes.map((scene) => {
    const rawNodes = scene?.graphData?.nodes;
    const rawLinks = scene?.graphData?.links;
    if (!Array.isArray(rawNodes) || rawNodes.length === 0) {
      return scene;
    }

    const promotedByArtistLowerId = new Map<
      string,
      { artistNode: Node; cityKey: string; meta: { city: string; citySlug: string; countryIso: string; countryName: string } }
    >();

    for (const node of rawNodes) {
      if (!node || node.type !== 'artist' || !node.id) continue;
      const canonId = stripSceneNamespace(node.canonicalId || node.id);
      const parsed = parseCanonicalOrigin(node.origin, extractTrailingCountryIso(canonId));
      if (!parsed.cityKey || !promotedCityKeys.has(parsed.cityKey)) continue;
      const meta = cityMeta.get(parsed.cityKey);
      if (!meta) continue;
      promotedByArtistLowerId.set(String(node.id).toLowerCase(), {
        artistNode: node,
        cityKey: parsed.cityKey,
        meta,
      });
    }

    if (promotedByArtistLowerId.size === 0) {
      return scene;
    }

    const clonedNodes: Node[] = rawNodes.map((n) => (n ? { ...n } : n));
    const existingNodeLowerSet = new Set<string>();
    const countryNodeLowerSet = new Set<string>();

    for (const n of clonedNodes) {
      if (!n || !n.id) continue;
      const lower = String(n.id).toLowerCase();
      existingNodeLowerSet.add(lower);
      if (n.type === 'country') {
        countryNodeLowerSet.add(lower);
      }
    }

    const promotedCityIdByArtistLower = new Map<string, string>();
    const addedCityLinks: Link[] = [];

    promotedByArtistLowerId.forEach(({ artistNode, cityKey, meta }, artistLowerId) => {
      const cityNodeId = buildCityOriginNodeId(meta.countryIso, meta.citySlug);
      const cityNodeLower = cityNodeId.toLowerCase();
      promotedCityIdByArtistLower.set(artistLowerId, cityNodeId);

      if (!existingNodeLowerSet.has(cityNodeLower)) {
        const cityNode: Node = {
          id: cityNodeId,
          canonicalId: cityNodeId,
          type: 'country',
          label: formatCityCanvasLabel(meta.city, meta.countryIso),
          origin: `${meta.city}, ${meta.countryName}`,
          originGranularity: 'city',
          countryIso: meta.countryIso,
          countryName: meta.countryName,
          cityKey,
          group: 6,
        };
        clonedNodes.push(cityNode);
        existingNodeLowerSet.add(cityNodeLower);
        countryNodeLowerSet.add(cityNodeLower);
      }

      const artistLabel = artistNode.label || stripSceneNamespace(artistNode.canonicalId || artistNode.id);
      addedCityLinks.push({
        source: artistNode.id,
        target: cityNodeId,
        value: 1,
        weight: 0.2,
        forwardContext: `Formed in ${meta.city}`,
        inverseContext: `Home city of ${artistLabel}`,
      });
    });

    const getEndpointRawId = (ep: string | Node | undefined): string => {
      if (!ep) return '';
      return typeof ep === 'object' ? String(ep.id || '') : String(ep);
    };

    const filteredLinks: Link[] = (Array.isArray(rawLinks) ? rawLinks : [])
      .filter((l) => {
        if (!l) return false;
        const sLower = getEndpointRawId(l.source).toLowerCase();
        const tLower = getEndpointRawId(l.target).toLowerCase();
        if (!sLower || !tLower) return false;

        // Option 1: remove Country edge(s) for promoted artists; keep promoted city edge(s) clean for re-insertion.
        if (promotedCityIdByArtistLower.has(sLower) && countryNodeLowerSet.has(tLower)) {
          return false;
        }
        if (promotedCityIdByArtistLower.has(tLower) && countryNodeLowerSet.has(sLower)) {
          return false;
        }
        return true;
      })
      .map((l) => ({ ...l }));

    const nextLinks: Link[] = [...filteredLinks];
    const seenLinkPairs = new Set<string>(
      filteredLinks.map((l) =>
        [getEndpointRawId(l.source).toLowerCase(), getEndpointRawId(l.target).toLowerCase()].sort().join('--')
      )
    );
    for (const cityLink of addedCityLinks) {
      const pairKey = [
        getEndpointRawId(cityLink.source).toLowerCase(),
        getEndpointRawId(cityLink.target).toLowerCase(),
      ]
        .sort()
        .join('--');
      if (!seenLinkPairs.has(pairKey)) {
        seenLinkPairs.add(pairKey);
        nextLinks.push(cityLink);
      }
    }

    // Prune any Country node (non-city or city) left with degree 0 in this scene after rewrite.
    const connectedLowerIds = new Set<string>();
    for (const l of nextLinks) {
      connectedLowerIds.add(getEndpointRawId(l.source).toLowerCase());
      connectedLowerIds.add(getEndpointRawId(l.target).toLowerCase());
    }

    const nextNodes = clonedNodes.filter((n) => {
      if (!n || !n.id) return false;
      if (n.type === 'country' && !connectedLowerIds.has(String(n.id).toLowerCase())) {
        return false;
      }
      // Ensure existing country nodes preserve explicit granularity metadata when unpromoted.
      if (n.type === 'country' && !isCityOriginNode(n) && !n.originGranularity) {
        n.originGranularity = 'country';
      }
      return true;
    });

    return {
      ...scene,
      graphData: {
        ...(scene.graphData || { nodes: [], links: [] }),
        nodes: nextNodes,
        links: nextLinks,
      },
    };
  });
}

/**
 * Assembles the composite namespaced `GraphData` for `<MusicGraph>` across all `ProjectScene`s ([Rule 21], [Rule 44]).
 */
export function buildCompositeCanvasGraph(
  scenes: ProjectScene[],
  crossSceneLinks: CrossSceneLink[] = [],
  savedLayout?: CanvasNodeRef[] | null
): GraphData {
  if (!Array.isArray(scenes) || scenes.length === 0) {
    return { nodes: [], links: [] };
  }

  const effectiveScenes = applyConditionalCityOriginPromotion(scenes);

  const layoutMap = new Map<string, CanvasNodeRef>();
  if (Array.isArray(savedLayout)) {
    for (const ref of savedLayout) {
      const refKey = (ref?.id || ref?.nodeId || '').trim();
      if (!refKey) continue;
      const isNamespaced = /^scene-\d+::/i.test(refKey);
      const lowerKey = refKey.toLowerCase();
      // First-write-wins for un-namespaced bare keys so later scenes never overwrite Scene 1 coordinates
      if (!isNamespaced && (layoutMap.has(refKey) || layoutMap.has(lowerKey))) {
        continue;
      }
      layoutMap.set(refKey, ref);
      layoutMap.set(lowerKey, ref);
    }
  }

  const compositeNodes: Node[] = [];
  const compositeLinks: Link[] = [];
  const nodeExistsSet = new Set<string>();
  const scenesWithValidSavedLayout = new Set<string>();
  let wasCompositeLayoutHealed = false;

  const compactSlotMap = computeCompactCanvasSlotMap(scenes);

  effectiveScenes.forEach((scene, idx) => {
    const logicalSceneIndex = typeof scene.sceneIndex === 'number' ? scene.sceneIndex : idx;
    const sceneId = scene.sceneId || scene.id || `scene-${logicalSceneIndex + 1}`;
    const rawNodes = scene.graphData?.nodes || [];
    const rawLinks = scene.graphData?.links || [];
    if (rawNodes.length === 0) return;

    const visualSlotIndex = compactSlotMap.get(sceneId) ?? logicalSceneIndex;
    const sceneIndex = visualSlotIndex;
    const targetSlotCenter = getSceneCenterOffset(visualSlotIndex);
    const center =
      scene.centerOffset &&
      !isLegacyCenterOffset(scene.centerOffset, logicalSceneIndex) &&
      Math.abs(scene.centerOffset.x - targetSlotCenter.x) < 0.5
        ? scene.centerOffset
        : targetSlotCenter;
    const seedList = resolveSceneSeedList(scene);

    // Coordinate Memory Migration: detect per-scene legacy (1600px stride) or compacted logical-slot positions.
    const lookupSavedRef = (canonicalId: string, namespacedId: string) =>
      layoutMap.get(namespacedId) ||
      layoutMap.get(namespacedId.toLowerCase()) ||
      (logicalSceneIndex === 0 ? layoutMap.get(canonicalId) || layoutMap.get(canonicalId.toLowerCase()) : undefined);
    const sceneSavedXs: number[] = [];
    const sceneRawXs: number[] = [];
    for (const rawNode of rawNodes) {
      if (!rawNode || !rawNode.id) continue;
      const canon = stripSceneNamespace(rawNode.canonicalId || rawNode.id);
      const ref = lookupSavedRef(canon, namespaceSceneNodeId(sceneId, canon));
      if (ref && typeof ref.x === 'number') sceneSavedXs.push(ref.x);
      if (typeof rawNode.x === 'number') sceneRawXs.push(rawNode.x);
    }
    const resolveCompactClusterShiftX = (xs: number[]): number => {
      const legacyShift = detectLegacyStrideShiftX(visualSlotIndex, xs);
      if (legacyShift !== 0) {
        const shiftedMean =
          xs.reduce((sum, x) => sum + x, 0) / Math.max(1, xs.length) + legacyShift;
        if (Math.abs(shiftedMean - targetSlotCenter.x) <= SCENE_TERRITORY_MAX_DX) {
          return legacyShift;
        }
      }
      if (visualSlotIndex !== logicalSceneIndex && xs.length > 0) {
        const meanX = xs.reduce((sum, x) => sum + x, 0) / xs.length;
        const logicalCenterX = SCENE_BASE_CENTER_X + logicalSceneIndex * SCENE_HORIZONTAL_STRIDE;
        if (Math.abs(meanX - logicalCenterX) < Math.abs(meanX - targetSlotCenter.x) && Math.abs(meanX - logicalCenterX) <= SCENE_TERRITORY_MAX_DX) {
          return targetSlotCenter.x - logicalCenterX;
        }
      }
      return legacyShift;
    };
    const savedShiftX = resolveCompactClusterShiftX(sceneSavedXs);
    const rawShiftX = resolveCompactClusterShiftX(sceneRawXs);

    // Count scene seeds first so multi-root scenes are evaluated with multi-root centroid bounds
    const orderedSceneSeedIds: string[] = [];
    for (const rawNode of rawNodes) {
      if (!rawNode || !rawNode.id) continue;
      const canonicalId = stripSceneNamespace(rawNode.canonicalId || rawNode.id);
      const isSeedNode =
        rawNode.type === 'artist' &&
        (Boolean(rawNode.isSceneSeed) ||
          Boolean(rawNode.isSeed) ||
          isCanonicalSeedMatch(canonicalId, seedList) ||
          (rawNode.label ? isCanonicalSeedMatch(rawNode.label, seedList) : false) ||
          (scene.curatedSeedArtists ? isCanonicalSeedMatch(canonicalId, toSeedArtistsArray(scene.curatedSeedArtists)) : false) ||
          (rawNode.label && scene.curatedSeedArtists ? isCanonicalSeedMatch(rawNode.label, toSeedArtistsArray(scene.curatedSeedArtists)) : false));
      if (isSeedNode && !orderedSceneSeedIds.includes(canonicalId.toLowerCase())) {
        orderedSceneSeedIds.push(canonicalId.toLowerCase());
      }
    }
    const sceneSeedCount = orderedSceneSeedIds.length;

    // Territory & Seed Integrity Sanitizer: verify both savedRef (canvasLayout) and rawNode
    // coordinates stay within this scene's territory around `center`.
    // For multi-root scenes (sceneSeedCount > 1), allow individual co-roots up to ±360px
    // while verifying that the centroid of all positioned seeds sits within 220px of `center`.
    let isSceneLayoutCorrupted = false;
    const positionedSeedCoords: Array<{ x: number; y: number }> = [];
    const maxSeedDx = sceneSeedCount > 1 ? SCENE_MULTI_SEED_MAX_DX : SCENE_SEED_MAX_DX;
    const maxSeedDy = sceneSeedCount > 1 ? SCENE_MULTI_SEED_MAX_DY : SCENE_SEED_MAX_DY;

    for (const rawNode of rawNodes) {
      if (!rawNode || !rawNode.id) continue;
      const canonicalId = stripSceneNamespace(rawNode.canonicalId || rawNode.id);
      const isSeedNode = orderedSceneSeedIds.includes(canonicalId.toLowerCase());
      if (isSceneLayoutCorrupted) continue;

      const namespacedId = namespaceSceneNodeId(sceneId, canonicalId);
      const savedRef = lookupSavedRef(canonicalId, namespacedId);
      const hasSavedCoords =
        savedRef &&
        typeof savedRef.x === 'number' &&
        Number.isFinite(savedRef.x) &&
        typeof savedRef.y === 'number' &&
        Number.isFinite(savedRef.y);
      const hasRawCoords =
        typeof rawNode.x === 'number' &&
        Number.isFinite(rawNode.x) &&
        typeof rawNode.y === 'number' &&
        Number.isFinite(rawNode.y);
      const candX = hasSavedCoords
        ? (savedRef!.x as number) + savedShiftX
        : hasRawCoords
          ? (rawNode.x as number) + rawShiftX
          : undefined;
      const candY = hasSavedCoords
        ? (savedRef!.y as number)
        : hasRawCoords
          ? (rawNode.y as number)
          : undefined;
      if (candX === undefined || candY === undefined) continue;

      const dx = Math.abs(candX - center.x);
      const dy = Math.abs(candY - center.y);
      if (isSeedNode) {
        positionedSeedCoords.push({ x: candX, y: candY });
        if (dx > maxSeedDx || dy > maxSeedDy) {
          isSceneLayoutCorrupted = true;
        }
      } else if (dx > SCENE_TERRITORY_MAX_DX || dy > SCENE_TERRITORY_MAX_DY) {
        isSceneLayoutCorrupted = true;
      }
    }

    if (!isSceneLayoutCorrupted && sceneSeedCount > 1 && positionedSeedCoords.length > 0) {
      const meanSeedX = positionedSeedCoords.reduce((s, p) => s + p.x, 0) / positionedSeedCoords.length;
      const meanSeedY = positionedSeedCoords.reduce((s, p) => s + p.y, 0) / positionedSeedCoords.length;
      if (
        Math.abs(meanSeedX - center.x) > SCENE_MULTI_SEED_CENTROID_MAX_D ||
        Math.abs(meanSeedY - center.y) > SCENE_MULTI_SEED_CENTROID_MAX_D
      ) {
        isSceneLayoutCorrupted = true;
      }
    }

    const hasPinnedSavedRef = rawNodes.some((rawNode) => {
      if (!rawNode || !rawNode.id) return false;
      const canon = stripSceneNamespace(rawNode.canonicalId || rawNode.id);
      const ref = lookupSavedRef(canon, namespaceSceneNodeId(sceneId, canon));
      return Boolean(ref && typeof ref.x === 'number' && ref.fx !== null && ref.fy !== null);
    });
    if (!isSceneLayoutCorrupted && hasPinnedSavedRef) {
      scenesWithValidSavedLayout.add(sceneId);
    }

    // Safe Tick-0 "Editorial Compass" Pre-Computation (Scene-Local Pod Sectors + Radial Rings):
    // Deterministically computes starting (x, y) offsets around `center` from rawLinks adjacency
    // to `orderedSceneSeedIds` (with `node.group` as tie-breaker):
    //   • Ring 0 (0px single-root; 115–180px label-aware multi-root): Root Artist(s)
    //   • Ring 1 (105–171px single-root; 125–340px multi-root): Peer Artists & Shared Labels (deg >= 2),
    //     grouped into their root's angular wedge or the central crossover bridge junction
    //   • Ring 2 (185–235px single-root; 245–325px multi-root): Metadata (genre, country, founded, 1-degree label) aligned with parent angle
    const compassCoords = new Map<string, { x: number; y: number }>();
    {
      const canonNeighbors = new Map<string, Set<string>>();
      const canonDeg = new Map<string, number>();
      for (const rl of rawLinks) {
        if (!rl) continue;
        const rs = stripSceneNamespace(typeof rl.source === 'string' ? rl.source : rl.source?.id || '').toLowerCase();
        const rt = stripSceneNamespace(typeof rl.target === 'string' ? rl.target : rl.target?.id || '').toLowerCase();
        if (!rs || !rt || rs === rt) continue;
        if (!canonNeighbors.has(rs)) canonNeighbors.set(rs, new Set());
        if (!canonNeighbors.has(rt)) canonNeighbors.set(rt, new Set());
        canonNeighbors.get(rs)!.add(rt);
        canonNeighbors.get(rt)!.add(rs);
        canonDeg.set(rs, (canonDeg.get(rs) || 0) + 1);
        canonDeg.set(rt, (canonDeg.get(rt) || 0) + 1);
      }

      // Compute label-aware Ring 0 radius for multi-root scenes so co-root labels never collide
      // while staying well inside SCENE_MULTI_SEED_MAX_DX (360px) and leaving ample peer room within ±520px.
      let multiRootRadius = 130;
      if (sceneSeedCount > 1) {
        let maxRootHx = 65;
        for (const sId of orderedSceneSeedIds) {
          const rn = rawNodes.find((n: any) => n && stripSceneNamespace(n.canonicalId || n.id).toLowerCase() === sId);
          const lbl = rn ? getNodeDisplayLabel(rn) : sId;
          const hx = Math.max(18, Math.max(30, lbl.length * 7.5) / 2) + 24;
          if (hx > maxRootHx) maxRootHx = hx;
        }
        const chordNeeded = maxRootHx * 2 + 28;
        const chordFactor = 2 * Math.sin(Math.PI / sceneSeedCount);
        multiRootRadius = Math.min(195, Math.max(130, Math.ceil(chordNeeded / chordFactor)));
      }

      const seedAngles = new Map<string, number>();
      orderedSceneSeedIds.forEach((sId, k) => {
        const theta = sceneSeedCount <= 1 ? 0 : Math.PI + (2 * Math.PI * k) / sceneSeedCount;
        seedAngles.set(sId, theta);
        const r = sceneSeedCount <= 1 ? 15 : multiRootRadius;
        compassCoords.set(sId, {
          x: center.x + (sceneSeedCount <= 1 ? 0 : Math.cos(theta) * r),
          y: center.y + (sceneSeedCount <= 1 ? 0 : Math.sin(theta) * r),
        });
      });

      const podCounters = new Map<number, number>();
      let bridgeCounter = 0;
      let sceneLocalPeerIdx = 0;

      // Pass 1: Peer Artists & Shared Labels (Ring 1: 95..175px)
      for (const rn of rawNodes) {
        if (!rn || !rn.id) continue;
        const cId = stripSceneNamespace(rn.canonicalId || rn.id).toLowerCase();
        if (compassCoords.has(cId)) continue;
        const deg = canonDeg.get(cId) || 1;
        const isCoreActor = rn.type === 'artist' || (rn.type === 'label' && deg >= 2);
        if (!isCoreActor) continue;

        const nbs = canonNeighbors.get(cId) || new Set<string>();
        const touchedSeedIndices: number[] = [];
        orderedSceneSeedIds.forEach((sId, k) => {
          if (nbs.has(sId)) touchedSeedIndices.push(k);
        });

        let theta = 0;
        let radius = 115;

        if (sceneSeedCount <= 1) {
          theta = (sceneLocalPeerIdx * 137.5 * Math.PI) / 180;
          radius = 105 + (sceneLocalPeerIdx % 4) * 22;
        } else if (touchedSeedIndices.length > 1 || (touchedSeedIndices.length === 0 && (rn.group || 1) > sceneSeedCount)) {
          // Crossover Bridge actor: place above/below central junction with clear vertical breathing room
          const bIdx = bridgeCounter++;
          const sideSign = bIdx % 2 === 0 ? 1 : -1;
          const tier = Math.floor(bIdx / 2);
          theta = sideSign * (Math.PI / 2) + (tier % 2 === 0 ? 1 : -1) * Math.ceil(tier / 2) * 0.36;
          radius = 125 + (bIdx % 3) * 42;
        } else {
          const podIdx =
            touchedSeedIndices.length === 1
              ? touchedSeedIndices[0]
              : Math.max(0, Math.min(sceneSeedCount - 1, (rn.group || 1) - 1));
          const pCount = podCounters.get(podIdx) || 0;
          podCounters.set(podIdx, pCount + 1);
          const baseAngle = seedAngles.get(orderedSceneSeedIds[podIdx]) ?? 0;
          const wedgeHalfSpan = Math.min(Math.PI * 0.65, (Math.PI * 0.78) / sceneSeedCount);
          const slotOffset = pCount === 0 ? 0 : (pCount % 2 === 1 ? 1 : -1) * Math.ceil(pCount / 2) * 0.28;
          theta = baseAngle + Math.max(-wedgeHalfSpan, Math.min(wedgeHalfSpan, slotOffset));
          radius = Math.min(340, multiRootRadius + 95 + (pCount % 3) * 38);
        }

        sceneLocalPeerIdx++;
        compassCoords.set(cId, {
          x: center.x + Math.cos(theta) * radius,
          y: center.y + Math.sin(theta) * radius,
        });
      }

      // Pass 2: Contextual Metadata & 1-Degree Labels (Ring 2: 185..235px)
      let sceneLocalMetaIdx = 0;
      for (const rn of rawNodes) {
        if (!rn || !rn.id) continue;
        const cId = stripSceneNamespace(rn.canonicalId || rn.id).toLowerCase();
        if (compassCoords.has(cId)) continue;

        const nbs = canonNeighbors.get(cId) || new Set<string>();
        let sumX = 0;
        let sumY = 0;
        let parentCount = 0;
        nbs.forEach((nbId) => {
          const pPos = compassCoords.get(nbId);
          if (pPos) {
            sumX += pPos.x - center.x;
            sumY += pPos.y - center.y;
            parentCount++;
          }
        });

        const baseTheta =
          parentCount > 0 && Math.hypot(sumX, sumY) > 1
            ? Math.atan2(sumY, sumX) + ((sceneLocalMetaIdx % 3) - 1) * 0.18
            : (sceneLocalMetaIdx * 137.5 * Math.PI) / 180;
        const radius = sceneSeedCount > 1
          ? 245 + (sceneLocalMetaIdx % 3) * 40
          : 185 + (sceneLocalMetaIdx % 3) * 25;
        sceneLocalMetaIdx++;
        compassCoords.set(cId, {
          x: center.x + Math.cos(baseTheta) * radius,
          y: center.y + Math.sin(baseTheta) * radius,
        });
      }
    }

    for (const rawNode of rawNodes) {
      if (!rawNode || !rawNode.id) continue;
      const canonicalId = stripSceneNamespace(rawNode.canonicalId || rawNode.id);
      const namespacedId = namespaceSceneNodeId(sceneId, canonicalId);
      if (nodeExistsSet.has(namespacedId.toLowerCase())) continue;
      nodeExistsSet.add(namespacedId.toLowerCase());

      const isSceneSeed =
        rawNode.type === 'artist' &&
        (Boolean(rawNode.isSceneSeed) ||
          Boolean(rawNode.isSeed) ||
          isCanonicalSeedMatch(canonicalId, seedList) ||
          (rawNode.label ? isCanonicalSeedMatch(rawNode.label, seedList) : false) ||
          (scene.curatedSeedArtists ? isCanonicalSeedMatch(canonicalId, toSeedArtistsArray(scene.curatedSeedArtists)) : false) ||
          (rawNode.label && scene.curatedSeedArtists ? isCanonicalSeedMatch(rawNode.label, toSeedArtistsArray(scene.curatedSeedArtists)) : false));

      const savedRef = lookupSavedRef(canonicalId, namespacedId);

      const hasSavedCoords =
        savedRef &&
        typeof savedRef.x === 'number' &&
        Number.isFinite(savedRef.x) &&
        typeof savedRef.y === 'number' &&
        Number.isFinite(savedRef.y);
      const hasRawCoords =
        typeof rawNode.x === 'number' &&
        Number.isFinite(rawNode.x) &&
        typeof rawNode.y === 'number' &&
        Number.isFinite(rawNode.y);

      const candSavedX = hasSavedCoords ? (savedRef!.x as number) + savedShiftX : undefined;
      const candSavedY = hasSavedCoords ? (savedRef!.y as number) : undefined;
      const candRawX = hasRawCoords ? (rawNode.x as number) + rawShiftX : undefined;
      const candRawY = hasRawCoords ? (rawNode.y as number) : undefined;

      // Safeguard B: Per-Node Territory Sanitizer
      const isSavedInTerritory =
        !isSceneLayoutCorrupted &&
        candSavedX !== undefined &&
        candSavedY !== undefined &&
        Math.abs(candSavedX - center.x) <= SCENE_TERRITORY_MAX_DX &&
        Math.abs(candSavedY - center.y) <= SCENE_TERRITORY_MAX_DY;

      const isRawInTerritory =
        !isSceneLayoutCorrupted &&
        candRawX !== undefined &&
        candRawY !== undefined &&
        Math.abs(candRawX - center.x) <= SCENE_TERRITORY_MAX_DX &&
        Math.abs(candRawY - center.y) <= SCENE_TERRITORY_MAX_DY;

      if ((hasSavedCoords && !isSavedInTerritory) || (hasRawCoords && !isRawInTerritory)) {
        wasCompositeLayoutHealed = true;
      }

      const labelSnippetKey = rawNode.type === 'label'
        ? normalizeCanonicalLabelId(rawNode.label || canonicalId)
        : '';
      const snippetFromScene =
        scene.artistSnippets?.[canonicalId] ||
        scene.artistSnippets?.[canonicalId.toLowerCase()] ||
        (labelSnippetKey ? scene.artistSnippets?.[labelSnippetKey] : undefined) ||
        rawNode.narrativeSnippet;

      const nodeClone: Node = {
        ...rawNode,
        id: namespacedId,
        canonicalId,
        sceneId,
        sceneIndex,
        isSeed: isSceneSeed,
        isSceneSeed,
        ...(snippetFromScene ? { narrativeSnippet: snippetFromScene } : {}),
      };

      if (isSavedInTerritory) {
        nodeClone.x = candSavedX!;
        nodeClone.y = candSavedY!;
        // Preserve Coordinate Memory lock only for settled entries (fx/fy finite or legacy omitted),
        // never promoting explicitly unsettled (fx: null, fy: null) Tick-0 positions into hard pins.
        const isExplicitlyUnpinned = savedRef!.fx === null || savedRef!.fy === null;
        if (!isExplicitlyUnpinned) {
          nodeClone.fx = candSavedX!;
          nodeClone.fy = candSavedY!;
        }
      } else if (isRawInTerritory) {
        nodeClone.x = candRawX!;
        nodeClone.y = candRawY!;
        if (typeof rawNode.fx === 'number' && Number.isFinite(rawNode.fx) && typeof rawNode.fy === 'number' && Number.isFinite(rawNode.fy)) {
          const shiftedFx = rawNode.fx + rawShiftX;
          const isFxInTerritory = Math.abs(shiftedFx - center.x) <= SCENE_TERRITORY_MAX_DX;
          const isFyInTerritory = Math.abs(rawNode.fy - center.y) <= SCENE_TERRITORY_MAX_DY;
          if (isFxInTerritory && isFyInTerritory) {
            nodeClone.fx = shiftedFx;
            nodeClone.fy = rawNode.fy;
          }
        }
      } else if (isSceneLayoutCorrupted || (hasSavedCoords && !isSavedInTerritory) || (hasRawCoords && !isRawInTerritory)) {
        wasCompositeLayoutHealed = true;
        // Self-healing reset using Editorial Compass positions
        const compassPos = compassCoords.get(canonicalId.toLowerCase());
        nodeClone.x = compassPos ? compassPos.x : center.x;
        nodeClone.y = compassPos ? compassPos.y : center.y;
        if (isSceneSeed && sceneSeedCount <= 1) {
          nodeClone.fx = nodeClone.x;
          nodeClone.fy = nodeClone.y;
        } else {
          delete nodeClone.fx;
          delete nodeClone.fy;
        }
      } else {
        // Initialize using scene-local Editorial Compass around (1000 + k*1200, 1000)
        const compassPos = compassCoords.get(canonicalId.toLowerCase());
        nodeClone.x = compassPos ? compassPos.x : center.x;
        nodeClone.y = compassPos ? compassPos.y : center.y;
      }

      compositeNodes.push(nodeClone);
    }

    for (const rawLink of rawLinks) {
      if (!rawLink) continue;
      const rawSource = typeof rawLink.source === 'string' ? rawLink.source : rawLink.source?.id;
      const rawTarget = typeof rawLink.target === 'string' ? rawLink.target : rawLink.target?.id;
      if (!rawSource || !rawTarget) continue;

      const sourceNamespaced = namespaceSceneNodeId(sceneId, stripSceneNamespace(rawSource));
      const targetNamespaced = namespaceSceneNodeId(sceneId, stripSceneNamespace(rawTarget));

      if (
        !nodeExistsSet.has(sourceNamespaced.toLowerCase()) ||
        !nodeExistsSet.has(targetNamespaced.toLowerCase())
      ) {
        continue;
      }

      compositeLinks.push({
        ...rawLink,
        source: sourceNamespaced,
        target: targetNamespaced,
        sceneId,
        isCrossSceneBridge: false,
      });
    }
  });

  // Resolve deterministic identity bridges + per-scene bridge anchors + supplied cross-scene bridges
  const deterministicBridges = computeDeterministicIdentityBridges(scenes);
  const perSceneBridgeAnchors: CrossSceneLink[] = [];
  for (const scene of effectiveScenes) {
    if (Array.isArray(scene?.bridgeCrossSceneLinks) && scene.bridgeCrossSceneLinks.length > 0) {
      perSceneBridgeAnchors.push(...scene.bridgeCrossSceneLinks);
    }
  }
  const allBridges = mergeCrossSceneLinks(
    deterministicBridges,
    perSceneBridgeAnchors.length > 0 ? [...perSceneBridgeAnchors, ...crossSceneLinks] : crossSceneLinks
  );

  for (const bridge of allBridges) {
    const srcSceneId = bridge.sourceSceneId || bridge.fromSceneId || 'scene-1';
    const tgtSceneId = bridge.targetSceneId || bridge.toSceneId || 'scene-2';
    const srcCanonId = bridge.sourceCanonicalId || bridge.fromNodeId || '';
    const tgtCanonId = bridge.targetCanonicalId || bridge.toNodeId || '';
    const srcId = bridge.sourceNodeId || namespaceSceneNodeId(srcSceneId, srcCanonId);
    const tgtId = bridge.targetNodeId || namespaceSceneNodeId(tgtSceneId, tgtCanonId);
    if (!srcId || !tgtId || srcId.toLowerCase() === tgtId.toLowerCase()) {
      continue;
    }
    if (!nodeExistsSet.has(srcId.toLowerCase()) || !nodeExistsSet.has(tgtId.toLowerCase())) {
      continue;
    }

    compositeLinks.push({
      source: srcId,
      target: tgtId,
      sourceNodeId: srcId,
      targetNodeId: tgtId,
      value: 2,
      weight: typeof bridge.weight === 'number' ? bridge.weight : 0.85,
      forwardContext: bridge.forwardContext,
      inverseContext: bridge.inverseContext,
      context: bridge.forwardContext,
      isCrossSceneBridge: true,
      bridgeType: bridge.bridgeType,
      sourceSceneId: srcSceneId,
      targetSceneId: tgtSceneId,
    });
  }

  // Resolve any remaining node and text-label collisions across all scene clusters
  // before returning the composite GraphData ([Rule 21]).
  resolveSceneNodeOverlaps(compositeNodes, compositeLinks);

  // If a scene restored a valid saved canvasLayout, pin any remaining unpinned sprouted
  // metadata nodes (e.g. after onFork or filter toggles) at their de-overlapped positions
  // so metadata petals stay locked at rest with zero physics drift.
  if (scenesWithValidSavedLayout.size > 0) {
    for (const n of compositeNodes) {
      if (
        n.sceneId &&
        scenesWithValidSavedLayout.has(n.sceneId) &&
        n.type !== 'artist' &&
        (n.fx === undefined || n.fx === null || n.fy === undefined || n.fy === null) &&
        typeof n.x === 'number' &&
        Number.isFinite(n.x) &&
        typeof n.y === 'number' &&
        Number.isFinite(n.y)
      ) {
        n.fx = Math.round(n.x * 100) / 100;
        n.fy = Math.round(n.y * 100) / 100;
        n.x = n.fx;
        n.y = n.fy;
      }
    }
  }

  return {
    nodes: compositeNodes,
    links: compositeLinks,
    synthesisRationale: scenes[0]?.synthesisRationale || '',
    wasLayoutHealed: wasCompositeLayoutHealed,
  };
}

/**
 * Deduplicates Deep Cuts (`artist` and `label` nodes) by canonical ID across all Scenes,
 * ordered by Scene arrival and grouped by Canonical Presentation Sort (Artists before Labels — [Rule 29], [Rule 44]).
 */
export function computeDeduplicatedActiveNodes(scenes: ProjectScene[]): string[] {
  if (!Array.isArray(scenes) || scenes.length === 0) return [];

  const seenCanonicalNorms = new Set<string>();
  const orderedArtists: string[] = [];
  const orderedLabels: string[] = [];

  const sortedScenes = [...scenes].sort((a, b) => (a.sceneIndex ?? 0) - (b.sceneIndex ?? 0));

  for (const scene of sortedScenes) {
    const nodes = scene?.graphData?.nodes || [];
    const seedList = resolveSceneSeedList(scene);

    // 1. Scene Seed Artists first
    for (const node of nodes) {
      if (node.type !== 'artist') continue;
      const canonId = stripSceneNamespace(node.canonicalId || node.id);
      const isSeed =
        Boolean(node.isSceneSeed) ||
        Boolean(node.isSeed) ||
        isCanonicalSeedMatch(canonId, seedList) ||
        (node.label ? isCanonicalSeedMatch(node.label, seedList) : false);
      if (!isSeed) continue;

      const norm = normalizeCanonicalEntityId(canonId);
      const dedupKey = norm ? `artist:${norm}` : '';
      if (dedupKey && !seenCanonicalNorms.has(dedupKey)) {
        seenCanonicalNorms.add(dedupKey);
        orderedArtists.push(canonId);
      }
    }

    // 2. Scene Peer Artists
    for (const node of nodes) {
      if (node.type !== 'artist') continue;
      const canonId = stripSceneNamespace(node.canonicalId || node.id);
      const norm = normalizeCanonicalEntityId(canonId);
      const dedupKey = norm ? `artist:${norm}` : '';
      if (dedupKey && !seenCanonicalNorms.has(dedupKey)) {
        seenCanonicalNorms.add(dedupKey);
        orderedArtists.push(canonId);
      }
    }

    // 3. Scene Record Labels
    for (const node of nodes) {
      if (node.type !== 'label') continue;
      const canonId = stripSceneNamespace(node.canonicalId || node.id);
      const labelNorm = normalizeCanonicalLabelId(node.label || canonId) || normalizeCanonicalEntityId(canonId);
      const dedupKey = labelNorm ? `label:${labelNorm}` : '';
      if (dedupKey && !seenCanonicalNorms.has(dedupKey)) {
        seenCanonicalNorms.add(dedupKey);
        orderedLabels.push(canonId);
      }
    }
  }

  return [...orderedArtists, ...orderedLabels];
}

/**
 * Returns the deduplicated canonical Node list (one canonical Node per unique artist/label across all scenes)
 * for use in `<DetailsPanel>` (DEEP CUTS right drawer and Zine footer grid).
 * If an artist is a Root Artist in ANY Scene, its canonical Node has `isSeed: true` ([Rule 44]).
 */
export function buildCanonicalDeduplicatedNodesFromScenes(scenes: ProjectScene[]): Node[] {
  if (!Array.isArray(scenes) || scenes.length === 0) return [];

  const allProjectSeeds = getAllProjectSeedIds(scenes);
  const canonicalNodeMap = new Map<string, Node>();
  const orderedArtistKeys: string[] = [];
  const orderedLabelKeys: string[] = [];

  const sortedScenes = [...scenes].sort((a, b) => (a.sceneIndex ?? 0) - (b.sceneIndex ?? 0));

  const registerNode = (rawNode: any, scene: ProjectScene, isArtist: boolean, isLabel: boolean) => {
    if (!rawNode || !rawNode.id) return;
    const canonId = stripSceneNamespace(rawNode.canonicalId || rawNode.id);
    const entityNorm = normalizeCanonicalEntityId(canonId);
    const labelNorm = isLabel ? (normalizeCanonicalLabelId(rawNode.label || canonId) || entityNorm) : '';
    const mapKey = isLabel
      ? (labelNorm ? `label:${labelNorm}` : '')
      : (entityNorm ? `artist:${entityNorm}` : '');
    if (!mapKey) return;

    const isRootInAnyScene =
      isArtist &&
      (Boolean(rawNode.isSceneSeed) ||
        Boolean(rawNode.isSeed) ||
        isCanonicalSeedMatch(canonId, allProjectSeeds) ||
        (rawNode.label ? isCanonicalSeedMatch(rawNode.label, allProjectSeeds) : false));

    const snippet =
      scene.artistSnippets?.[canonId] ||
      scene.artistSnippets?.[entityNorm] ||
      (labelNorm ? scene.artistSnippets?.[labelNorm] : undefined) ||
      rawNode.narrativeSnippet;

    if (!canonicalNodeMap.has(mapKey)) {
      if (isLabel) {
        orderedLabelKeys.push(mapKey);
      } else {
        orderedArtistKeys.push(mapKey);
      }
      canonicalNodeMap.set(mapKey, {
        ...rawNode,
        id: canonId,
        canonicalId: canonId,
        sceneId: scene.sceneId || scene.id,
        sceneIndex: scene.sceneIndex,
        isSeed: isRootInAnyScene,
        isSceneSeed: isRootInAnyScene,
        ...(snippet ? { narrativeSnippet: snippet } : {}),
      });
    } else {
      const existing = canonicalNodeMap.get(mapKey)!;
      if (isRootInAnyScene && !existing.isSeed) {
        existing.isSeed = true;
        existing.isSceneSeed = true;
      }
      if (snippet && !existing.narrativeSnippet) {
        existing.narrativeSnippet = snippet;
      }
    }
  };

  for (const scene of sortedScenes) {
    const nodes = scene?.graphData?.nodes || [];
    const seedList = resolveSceneSeedList(scene);

    // 1. Scene Seed Artists first
    for (const rawNode of nodes) {
      if (rawNode.type !== 'artist' && rawNode.type) continue;
      const canonId = stripSceneNamespace(rawNode.canonicalId || rawNode.id);
      const isSeed =
        Boolean(rawNode.isSceneSeed) ||
        Boolean(rawNode.isSeed) ||
        isCanonicalSeedMatch(canonId, seedList) ||
        (rawNode.label ? isCanonicalSeedMatch(rawNode.label, seedList) : false);
      if (!isSeed) continue;
      registerNode(rawNode, scene, true, false);
    }

    // 2. Scene Peer Artists second
    for (const rawNode of nodes) {
      if (rawNode.type !== 'artist' && rawNode.type) continue;
      registerNode(rawNode, scene, true, false);
    }

    // 3. Scene Record Labels third
    for (const rawNode of nodes) {
      if (rawNode.type !== 'label') continue;
      registerNode(rawNode, scene, false, true);
    }
  }

  const artistNodes = orderedArtistKeys.map((k) => canonicalNodeMap.get(k)!);
  const labelNodes = orderedLabelKeys.map((k) => canonicalNodeMap.get(k)!);
  return [...artistNodes, ...labelNodes];
}

export function getAllProjectSeedIds(scenes: ProjectScene[]): string[] {
  if (!Array.isArray(scenes)) return [];
  const seen = new Set<string>();
  const result: string[] = [];

  for (const rawScene of scenes) {
    if (!rawScene) continue;
    const scene = normalizeProjectScene(rawScene, rawScene.sceneIndex ?? 0);
    const list = scene?.seedIds?.length
      ? scene.seedIds
      : scene?.seedArtistIds?.length
        ? scene.seedArtistIds
        : toSeedArtistsArray(scene?.seedArtists);
    for (const s of list) {
      const clean = stripSceneNamespace(String(s)).trim();
      const norm = normalizeCanonicalEntityId(clean);
      if (norm && !seen.has(norm)) {
        seen.add(norm);
        result.push(norm);
      }
    }
  }
  return result;
}

/**
 * Aggregates every unique Root Artist display name across all Scenes (scene order).
 * Accepts parsed scenes or the raw Firestore JSON string. When no scene carries seeds,
 * falls back to `fallbackSeedArtists` (legacy single-scene documents).
 */
export function getAllProjectSeedArtistsList(
  scenes: ProjectScene[] | string | null | undefined,
  fallbackSeedArtists?: unknown
): string[] {
  const parsedScenes: ProjectScene[] =
    typeof scenes === 'string' ? parseProjectScenes(scenes) : Array.isArray(scenes) ? scenes : [];
  const seen = new Set<string>();
  const names: string[] = [];
  const sorted = [...parsedScenes].sort((a, b) => (a?.sceneIndex ?? 0) - (b?.sceneIndex ?? 0));

  for (const scene of sorted) {
    for (const name of toSeedArtistsArray(scene?.seedArtists)) {
      const norm = normalizeCanonicalEntityId(name);
      if (norm && !seen.has(norm)) {
        seen.add(norm);
        names.push(name);
      }
    }
  }

  if (names.length === 0) {
    for (const name of toSeedArtistsArray(fallbackSeedArtists)) {
      const norm = normalizeCanonicalEntityId(name);
      if (norm && !seen.has(norm)) {
        seen.add(norm);
        names.push(name);
      }
    }
  }
  return names;
}

export function getAllProjectSeedArtistsString(
  scenes: ProjectScene[] | string | null | undefined,
  fallbackSeedArtists?: unknown
): string {
  return getAllProjectSeedArtistsList(scenes, fallbackSeedArtists).join('::');
}

export interface ProjectCardMetrics {
  sceneCount: number;
  seedList: string[];
  rootArtistsCount: number;
  recommendedCount: number;
  labelCount: number;
  deepCutsCount: number;
}

function getSurvivingGraphNodesForMetrics(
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
 * Pure, scene-aware Dashboard card metrics. Strips `scene-k::` namespaces, deduplicates
 * canonical entities across all Scenes, counts Root Artists across every Scene, and matches
 * `activeNodes` (canonical IDs) against canonical node IDs so multi-scene Deep Cuts resolve.
 */
export function computeProjectCardMetrics(project: {
  scenes?: string | ProjectScene[] | null;
  graphData?: string | GraphData | null;
  seedArtists?: unknown;
  activeNodes?: string[] | null;
} | null | undefined): ProjectCardMetrics {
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

  // Prefer authoritative per-scene topology; fall back to the composite / legacy graphData.
  let nodes: any[] = mappedScenes.flatMap((s) => getSurvivingGraphNodesForMetrics(s.graphData, seedNorms));
  if (nodes.length === 0 && project.graphData) {
    try {
      const pg = typeof project.graphData === 'string' ? JSON.parse(project.graphData) : project.graphData;
      nodes = getSurvivingGraphNodesForMetrics(pg, seedNorms);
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
    const canon = normalizeCanonicalEntityId(strippedId);
    if (!canon) continue;
    if (n.type === 'label') {
      const labelKey = normalizeCanonicalLabelId(n.label || strippedId) || canon;
      labelCanon.add(labelKey);
      rawLabelToCanon.set(canon, labelKey);
      const idLabelKey = normalizeCanonicalLabelId(strippedId);
      if (idLabelKey) rawLabelToCanon.set(idLabelKey, labelKey);
      rawLabelToCanon.set(labelKey, labelKey);
    } else if (n.type === 'artist' || !n.type) {
      if (!artistCanon.has(canon)) artistCanon.set(canon, n);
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

export function parseProjectScenes(
  rawScenes: string | ProjectScene[] | null | undefined
): ProjectScene[] {
  if (!rawScenes) return [];
  try {
    const parsed = typeof rawScenes === 'string' ? JSON.parse(rawScenes) : rawScenes;
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, MAX_SCENES_PER_PROJECT).map((s: any, idx: number) => normalizeProjectScene(s, idx));
  } catch (e) {
    console.warn('[parseProjectScenes] Failed to parse scenes:', e);
    return [];
  }
}

export function parseCrossSceneLinks(
  rawLinks: string | CrossSceneLink[] | null | undefined
): CrossSceneLink[] {
  if (!rawLinks) return [];
  try {
    const parsed = typeof rawLinks === 'string' ? JSON.parse(rawLinks) : rawLinks;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((l: any) => normalizeCrossSceneLink(l))
      .filter((l): l is CrossSceneLink => l !== null);
  } catch (e) {
    console.warn('[parseCrossSceneLinks] Failed to parse crossSceneLinks:', e);
    return [];
  }
}

/**
 * Universal multi-scene project title generator.
 * Resolves each seed across scenes to clean display names (via detailsCache or title-casing),
 * strips trailing ISO country slugs (-us, -gb, etc.), and deduplicates repeated artists case-insensitively.
 */
/**
 * Resolves the display names for root artists of a single scene, checking scene graphData.nodes,
 * detailsCache, and formatted slug Title Case.
 */
function resolveSceneRootDisplayNames(
  scene: ProjectScene,
  cacheMap?: Map<string, any> | null,
  seenCanonicalIds?: Set<string>
): string[] {
  const rawSeeds = toSeedArtistsArray(scene.curatedSeedArtists || scene.seedArtists || scene.title || scene.name);
  const resolvedNames: string[] = [];

  for (const seed of rawSeeds) {
    if (!seed || typeof seed !== 'string') continue;
    if (/^Scene\s+\d+$/i.test(seed.trim())) continue;
    const strippedSeed = stripSceneNamespace(seed).trim();
    if (!strippedSeed) continue;

    // Extract canonical slug and strip ISO country codes (-us, -gb, etc.)
    const cleanSeedNoCountry = stripCountrySlug(strippedSeed).trim();
    if (!cleanSeedNoCountry) continue;
    const bareSlug = cleanSeedNoCountry.toLowerCase();

    const canonNorm = normalizeCanonicalEntityId(cleanSeedNoCountry);
    if (!canonNorm) continue;
    const canonNormNoThe = stripLeadingTheFromSlug(canonNorm);
    if (seenCanonicalIds) {
      if (seenCanonicalIds.has(canonNorm) || (canonNormNoThe && seenCanonicalIds.has(canonNormNoThe))) continue;
      seenCanonicalIds.add(canonNorm);
      if (canonNormNoThe) seenCanonicalIds.add(canonNormNoThe);
    }

    let displayName: string | null = null;

    // 1. Check scene graphData.nodes for matching root artist node
    const sceneNodes = scene.graphData?.nodes || [];
    const matchingNode = sceneNodes.find((n: any) => {
      if (!n || n.type === 'label') return false;
      const nNorm = normalizeCanonicalEntityId(n.canonicalId || n.id);
      const nLabelNorm = n.label ? normalizeCanonicalEntityId(n.label) : '';
      const bareNode = stripCountrySlug(nNorm);
      const bareNodeNoThe = stripLeadingTheFromSlug(bareNode);
      const nLabelNoThe = stripLeadingTheFromSlug(nLabelNorm);
      return (
        nNorm === canonNorm ||
        nLabelNorm === canonNorm ||
        bareNode === canonNorm ||
        (Boolean(canonNormNoThe) && (bareNodeNoThe === canonNormNoThe || nLabelNoThe === canonNormNoThe))
      );
    });
    if (matchingNode && matchingNode.label && matchingNode.label.trim()) {
      const candidateLabel = matchingNode.label.trim();
      // Ensure it's not a raw country-suffixed slug
      if (!candidateLabel.includes('-us') && !candidateLabel.includes('-gb')) {
        displayName = candidateLabel;
      }
    }

    // 2. Attempt to resolve display name from detailsCache
    if (!displayName && cacheMap) {
      let entry = cacheMap.get(strippedSeed) ||
                  cacheMap.get(canonNorm) ||
                  cacheMap.get(strippedSeed.toLowerCase()) ||
                  cacheMap.get(bareSlug);
      if (!entry) {
        for (const [k, v] of cacheMap.entries()) {
          const strippedK = stripCountrySlug(normalizeCanonicalEntityId(k));
          const strippedKNoThe = stripLeadingTheFromSlug(strippedK);
          if (strippedK === canonNorm || (Boolean(canonNormNoThe) && strippedKNoThe === canonNormNoThe)) {
            entry = v;
            break;
          }
        }
      }
      if (entry) {
        displayName = entry.details?.artist || entry.artist || entry.name || entry.title || null;
      }
    }

    if (!displayName) {
      // If the seed was already formatted as a human display name (contains uppercase characters, e.g. "At the Drive-In", "Sense Field", "Lo-Fi"), preserve internal hyphens and casing intact
      if (cleanSeedNoCountry !== cleanSeedNoCountry.toLowerCase()) {
        displayName = cleanSeedNoCountry;
      } else {
        // Format raw lowercase slug into Title Case
        displayName = bareSlug
          .split(/[\s-_]+/)
          .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
          .join(' ');
      }
    }

    if (displayName) {
      resolvedNames.push(displayName);
    }
  }

  return resolvedNames;
}

function parseCacheMapHelper(detailsCache?: Map<string, any> | Record<string, any> | string | null): Map<string, any> | null {
  if (!detailsCache) return null;
  if (typeof (detailsCache as any).get === 'function') {
    return detailsCache as Map<string, any>;
  } else if (typeof detailsCache === 'string') {
    try {
      const parsed = JSON.parse(detailsCache);
      if (Array.isArray(parsed)) {
        return new Map(parsed);
      } else if (typeof parsed === 'object') {
        return new Map(Object.entries(parsed));
      }
    } catch {}
  } else if (typeof detailsCache === 'object') {
    return new Map(Object.entries(detailsCache));
  }
  return null;
}

/**
 * Derives a clean, multi-scene display title for a project by joining root artists
 * within each scene using ", " and joining distinct scenes using " + ".
 * (Phase B2.10: e.g. "The Jealous Sound, Hey Mercedes + Elliott + Jimmy Eat World + Yellowcard")
 */
export function generateProjectTitleFromScenes(
  scenes: ProjectScene[],
  detailsCache?: Map<string, any> | Record<string, any> | string | null
): string {
  if (!scenes || !Array.isArray(scenes) || scenes.length === 0) {
    return 'Untitled Zcene';
  }

  const cacheMap = parseCacheMapHelper(detailsCache);
  const seenCanonicalIds = new Set<string>();
  const sceneTitleParts: string[] = [];

  const nonBridgeScenes = scenes.filter(s => s?.isAutoBridge !== true);
  const candidateScenes = nonBridgeScenes.length > 0 ? nonBridgeScenes : scenes;

  for (const scene of candidateScenes) {
    const sceneRoots = resolveSceneRootDisplayNames(scene, cacheMap, seenCanonicalIds);
    if (sceneRoots.length > 0) {
      sceneTitleParts.push(sceneRoots.join(', '));
    }
  }

  if (sceneTitleParts.length === 0 && candidateScenes !== scenes) {
    for (const scene of scenes) {
      const sceneRoots = resolveSceneRootDisplayNames(scene, cacheMap, seenCanonicalIds);
      if (sceneRoots.length > 0) {
        sceneTitleParts.push(sceneRoots.join(', '));
      }
    }
  }

  return sceneTitleParts.length > 0 ? sceneTitleParts.join(' + ') : 'Untitled Zcene';
}

/**
 * Derives the legacy flat project title joining all root artists across all scenes with " + ".
 * Used strictly for backward-compatible auto-generated title detection ([Rule 16]).
 */
export function generateLegacyFlatProjectTitle(
  scenes: ProjectScene[],
  detailsCache?: Map<string, any> | Record<string, any> | string | null
): string {
  if (!scenes || !Array.isArray(scenes) || scenes.length === 0) {
    return 'Untitled Zcene';
  }

  const cacheMap = parseCacheMapHelper(detailsCache);
  const seenCanonicalIds = new Set<string>();
  const allRoots: string[] = [];

  for (const scene of scenes) {
    const sceneRoots = resolveSceneRootDisplayNames(scene, cacheMap, seenCanonicalIds);
    allRoots.push(...sceneRoots);
  }

  return allRoots.length > 0 ? allRoots.join(' + ') : 'Untitled Zcene';
}

/**
 * Detects whether a project name is auto-generated (or empty / default) versus a bespoke
 * user-customized title (Paramount Guardrail — Strict Bespoke Project Name Lock [Rule 16]).
 *
 * Returns true if:
 * 1. currentName is null, undefined, empty, or "Untitled Zcene"
 * 2. currentName matches the current scene-aware title: generateProjectTitleFromScenes(scenes, detailsCache)
 * 3. currentName matches the legacy flat ' + '-joined root artist list across all scenes
 *
 * Returns false if the user has manually typed any bespoke name (e.g. "2000s Emo Classics", "My Custom Emo Anthology").
 */
export function isAutoGeneratedProjectTitle(
  currentName: string | undefined | null,
  scenes: ProjectScene[],
  detailsCache?: Map<string, any> | Record<string, any> | string | null
): boolean {
  if (!currentName || typeof currentName !== 'string') return true;
  const trimmed = currentName.trim();
  if (!trimmed || trimmed === 'Untitled Zcene') return true;
  if (!scenes || !Array.isArray(scenes) || scenes.length === 0) return false;

  const normalizeAutoTitleForComparison = (title: string): string =>
    title
      .split(/\s*\+\s*/)
      .map((scenePart) =>
        scenePart
          .split(/\s*,\s*/)
          .map((artistPart) => stripLeadingTheFromSlug(normalizeCanonicalEntityId(stripCountrySlug(artistPart))))
          .filter(Boolean)
          .join(',')
      )
      .filter(Boolean)
      .join('+');

  const matchesAutoCandidate = (candidate: string): boolean => {
    if (!candidate || candidate === 'Untitled Zcene') return false;
    if (trimmed.toLowerCase() === candidate.trim().toLowerCase()) return true;
    const normTrimmed = normalizeAutoTitleForComparison(trimmed);
    const normCandidate = normalizeAutoTitleForComparison(candidate);
    return Boolean(normTrimmed) && normTrimmed === normCandidate;
  };

  const currentGenerated = generateProjectTitleFromScenes(scenes, detailsCache);
  if (matchesAutoCandidate(currentGenerated)) {
    return true;
  }

  const legacyFlat = generateLegacyFlatProjectTitle(scenes, detailsCache);
  if (matchesAutoCandidate(legacyFlat)) {
    return true;
  }

  // Also recognize the prior curated scenes' auto-generated title when a new uncurated scene has just been added
  const curatedScenes = scenes.filter(s => (s.graphData?.nodes?.length || 0) > 0);
  if (curatedScenes.length > 0 && curatedScenes.length < scenes.length) {
    const curatedGenerated = generateProjectTitleFromScenes(curatedScenes, detailsCache);
    if (matchesAutoCandidate(curatedGenerated)) {
      return true;
    }
    const curatedLegacy = generateLegacyFlatProjectTitle(curatedScenes, detailsCache);
    if (matchesAutoCandidate(curatedLegacy)) {
      return true;
    }
  }

  return false;
}

/**
 * Resolves the next project title after a Local Topology Direct Hit.
 * Reads live project name strictly from a ref (never a stale closure fallback)
 * and checks auto-title status against BOTH pre-mutation and post-mutation scenes
 * so Scene >= 2 Direct Hits upgrade auto-generated titles cleanly while preserving
 * bespoke user-renamed titles (Rule 16).
 */
export function resolveDirectHitProjectTitle(
  liveProjectName: string | undefined | null,
  priorScenes: ProjectScene[],
  updatedScenes: ProjectScene[],
  detailsCache?: Map<string, any> | Record<string, any> | string | null
): string {
  const cleanLiveName = typeof liveProjectName === 'string' ? liveProjectName.trim() : '';
  const isCurrentAutoTitle =
    isAutoGeneratedProjectTitle(cleanLiveName, priorScenes, detailsCache) ||
    isAutoGeneratedProjectTitle(cleanLiveName, updatedScenes, detailsCache);
  if (isCurrentAutoTitle) {
    return generateProjectTitleFromScenes(updatedScenes, detailsCache);
  }
  return cleanLiveName || generateProjectTitleFromScenes(updatedScenes, detailsCache);
}

/**
 * Compacts a detailsCache (Map, array of entries, or JSON string) into a deduplicated
 * array of [canonicalKey, profile] entries, storing exactly one canonical entry per entity
 * to prevent document bloat and respect Firestore's 1MB limit.
 *
 * Rules:
 * 1. Strips any scene namespace prefixes (scene-k::) from keys.
 * 2. Groups alias variants ("Sense Field", "sense-field", "sense-field-us", etc.) by base slug.
 * 3. Prefers geographically-suffixed IDs (e.g. "sense-field-us") over bare slugs ("sense-field").
 * 4. Preserves 100% of the profile fields, retaining the richest profile payload.
 */
export function compactDetailsCacheToCanonical(
  rawCache: any,
  nodes?: any[]
): [string, any][] {
  if (!rawCache) return [];

  let entries: [string, any][] = [];
  if (typeof rawCache === 'string') {
    try {
      const parsed = JSON.parse(rawCache);
      return compactDetailsCacheToCanonical(parsed, nodes);
    } catch {
      return [];
    }
  } else if (rawCache instanceof Map || (typeof rawCache?.get === 'function' && typeof rawCache?.set === 'function')) {
    entries = Array.from(rawCache.entries());
  } else if (Array.isArray(rawCache)) {
    for (const item of rawCache) {
      if (Array.isArray(item) && item.length >= 2) {
        if (Array.isArray(item[1]) && item[1].length >= 2 && typeof item[1][1] === 'object') {
          // Defensive unwrap if nested under index: [ '1', [ 'Sense Field', profile ] ]
          entries.push([String(item[1][0]), item[1][1]]);
        } else {
          entries.push([String(item[0]), item[1]]);
        }
      } else if (item && typeof item === 'object' && item.id) {
        entries.push([String(item.id), item]);
      }
    }
  } else if (typeof rawCache === 'object') {
    entries = Object.entries(rawCache);
  }

  if (entries.length === 0) return [];

  // ISO country suffix pattern (matches e.g. -us, -gb, -de, etc.)
  const ISO_SUFFIX_REGEX = /-(?:us|gb|uk|de|fr|ca|au|jp|se|no|fi|nl|be|ch|at|es|it|br|mx|nz|ie|pl|za)$/i;

  // Index any canonical node IDs passed in, partitioned by entity type (artist vs label)
  const artistNodeCanonicalMap = new Map<string, string>();
  const labelNodeCanonicalMap = new Map<string, string>();
  const artistNodeIds = new Set<string>();
  const labelNodeIds = new Set<string>();
  if (Array.isArray(nodes)) {
    for (const n of nodes) {
      if (!n) continue;
      const nType = String(n.type || 'artist').toLowerCase();
      if (nType !== 'artist' && nType !== 'label') continue;
      const isLbl = nType === 'label';
      const targetMap = isLbl ? labelNodeCanonicalMap : artistNodeCanonicalMap;
      const targetSet = isLbl ? labelNodeIds : artistNodeIds;
      const cleanId = stripSceneNamespace(n.id || '').trim().toLowerCase();
      const cleanCanon = stripSceneNamespace(n.canonicalId || '').trim().toLowerCase();
      const cleanName = isLbl
        ? normalizeCanonicalLabelId(n.name || n.label || n.details?.artist || '')
        : normalizeCanonicalEntityId(n.name || n.details?.artist || '');
      if (cleanId) targetSet.add(cleanId);
      if (cleanCanon) targetSet.add(cleanCanon);
      if (cleanName) targetSet.add(cleanName);
      if (cleanCanon) {
        if (cleanId) targetMap.set(cleanId, cleanCanon);
        if (cleanName) targetMap.set(cleanName, cleanCanon);
        const canonBaseSlug = isLbl ? cleanCanon : cleanCanon.replace(ISO_SUFFIX_REGEX, '');
        if (canonBaseSlug) targetMap.set(canonBaseSlug, cleanCanon);
      }
    }
  }

  interface GroupedCandidate {
    key: string;
    profile: any;
    score: number;
  }
  const groups = new Map<string, { isLabel: boolean; baseGroupKey: string; candidates: GroupedCandidate[] }>();

  for (const [rawKey, profile] of entries) {
    if (!rawKey || !profile || typeof profile !== 'object') continue;
    const cleanKey = stripSceneNamespace(String(rawKey)).trim();
    if (!cleanKey) continue;

    const lowerKey = cleanKey.toLowerCase();
    const artistName = profile.details?.artist || profile.artist || profile.name || profile.title || '';
    const nameNorm = normalizeCanonicalEntityId(artistName);

    const hasArtistMarkers = Boolean(
      profile.sonicDna ||
      (typeof profile.details?.style === 'string' && profile.details.style.trim().length > 0) ||
      (typeof profile.imageUrl === 'string' && profile.imageUrl.trim().length > 0) ||
      profile._isStub === true
    );
    const hasExplicitLabelMarkers = Boolean(
      profile.type === 'label' ||
      profile.entityType === 'label' ||
      (!hasArtistMarkers && profile.imageUrl === null)
    );
    const isLabelEntry = hasArtistMarkers
      ? false
      : (hasExplicitLabelMarkers || (labelNodeIds.has(lowerKey) && !artistNodeIds.has(lowerKey)));

    const activeNodeCanonMap = isLabelEntry ? labelNodeCanonicalMap : artistNodeCanonicalMap;
    // Base slug stripped of ISO suffix for artists, or canonical label slug for labels
    const baseSlug = isLabelEntry
      ? (normalizeCanonicalLabelId(cleanKey) || lowerKey.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''))
      : lowerKey.replace(ISO_SUFFIX_REGEX, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    const labelNameNorm = isLabelEntry ? normalizeCanonicalLabelId(artistName) : nameNorm;
    const canonicalOverride =
      activeNodeCanonMap.get(lowerKey) ||
      activeNodeCanonMap.get(baseSlug) ||
      (labelNameNorm ? activeNodeCanonMap.get(labelNameNorm) : undefined);
    const baseGroupKey = canonicalOverride
      ? (isLabelEntry ? canonicalOverride : canonicalOverride.replace(ISO_SUFFIX_REGEX, ''))
      : (baseSlug || labelNameNorm);
    if (!baseGroupKey) continue;
    const groupKey = `${isLabelEntry ? 'label' : 'artist'}::${baseGroupKey}`;

    // Calculate score for canonical key selection:
    // 3: Contains valid ISO country suffix (e.g. sense-field-us)
    // 2: Matches a known node's canonicalId
    // 1: Is a hyphenated slug (e.g. sense-field)
    // 0: Contains spaces or uppercase
    let score = 0;
    if (!isLabelEntry && ISO_SUFFIX_REGEX.test(lowerKey)) {
      score = 3;
    } else if (activeNodeCanonMap.has(lowerKey) || (cleanKey === activeNodeCanonMap.get(baseGroupKey))) {
      score = 2;
    } else if (!cleanKey.includes(' ') && cleanKey === lowerKey) {
      score = 1;
    }

    if (!groups.has(groupKey)) {
      groups.set(groupKey, { isLabel: isLabelEntry, baseGroupKey, candidates: [] });
    }
    groups.get(groupKey)!.candidates.push({ key: cleanKey, profile, score });
  }

  const result: [string, any][] = [];

  for (const group of groups.values()) {
    const { isLabel, baseGroupKey, candidates } = group;
    const activeNodeCanonMap = isLabel ? labelNodeCanonicalMap : artistNodeCanonicalMap;
    // Sort candidates by score desc (highest priority key first)
    candidates.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const aHasSpace = a.key.includes(' ') ? 1 : 0;
      const bHasSpace = b.key.includes(' ') ? 1 : 0;
      if (aHasSpace !== bHasSpace) return aHasSpace - bHasSpace;
      return b.key.length - a.key.length;
    });

    let bestKey = candidates[0].key.toLowerCase();
    if (activeNodeCanonMap.has(baseGroupKey)) {
      const explicitCanon = activeNodeCanonMap.get(baseGroupKey)!;
      if (explicitCanon) bestKey = explicitCanon;
    }

    let bestProfile = candidates[0].profile;
    for (const c of candidates) {
      if (
        (c.profile.discography?.length || 0) > (bestProfile.discography?.length || 0) ||
        (c.profile.summary?.length || 0) > (bestProfile.summary?.length || 0)
      ) {
        bestProfile = c.profile;
      }
    }

    result.push([bestKey, bestProfile]);
  }

  return result;
}

// ── Overarching History & Canonical Signature System ([Rule 29], [Rule 44]) ──

export const MAX_OVERARCHING_HISTORY_ENTRIES = 10;

/**
 * Computes a deterministic canonical signature for a set of curated scenes.
 * - Only includes curated scenes with mapped topology (graphData.nodes.length > 0).
 * - For each scene: extracts sorted canonical seed IDs and normalized discovery filters.
 * - Sorts all scene tokens alphabetically so scene ordering (scene-1, scene-2, etc.) does NOT alter the signature.
 */
export function computeSceneSetSignature(scenes: (ProjectScene | any)[]): string {
  if (!Array.isArray(scenes) || scenes.length === 0) return '';
  const curated = scenes.filter((s: any) => {
    if (!s) return false;
    let nodesCount = 0;
    if (s.graphData) {
      if (Array.isArray(s.graphData.nodes)) {
        nodesCount = s.graphData.nodes.length;
      } else if (typeof s.graphData === 'string') {
        try {
          const parsed = JSON.parse(s.graphData);
          nodesCount = parsed?.nodes?.length || 0;
        } catch {}
      }
    }
    return nodesCount > 0 || s.status === 'completed' || s.status === 'ready';
  });

  if (curated.length < 2) return '';

  const sceneTokens = curated.map((s: any) => {
    const rawSeeds = s.curatedSeedArtists || s.seedArtists || '';
    const seedArray = toSeedArtistsArray(rawSeeds);
    const sortedSeeds = seedArray
      .map(seed => normalizeCanonicalEntityId(seed))
      .filter(Boolean)
      .sort()
      .join(',');

    let filters = s.curatedDiscoveryFilters || s.discoveryFilters;
    if (typeof filters === 'string') {
      try { filters = JSON.parse(filters); } catch { filters = {}; }
    }
    const cleanFilters = filters && typeof filters === 'object' ? filters : {};
    const filterKeys = Object.keys(cleanFilters).filter(k => {
      const val = cleanFilters[k];
      return Array.isArray(val) ? val.length > 0 : Boolean(val);
    }).sort();

    let filterToken = '';
    if (filterKeys.length > 0) {
      const parts = filterKeys.map(k => {
        const val = cleanFilters[k];
        if (Array.isArray(val)) {
          return `${k}:${[...val].map(v => String(v).trim().toLowerCase()).sort().join(';')}`;
        }
        return `${k}:${String(val).trim().toLowerCase()}`;
      });
      filterToken = parts.join('&');
    }

    return filterToken ? `${sortedSeeds}#${filterToken}` : sortedSeeds;
  });

  return sceneTokens.sort().join('+');
}

/**
 * Parses overarchingHistory safely from JSON string or object representation.
 */
export function parseOverarchingHistory(raw: any): Record<string, OverarchingHistoryEntry> {
  if (!raw) return {};
  let parsed = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return {};
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
  return parsed as Record<string, OverarchingHistoryEntry>;
}

/**
 * Prunes overarchingHistory to the most recent entries per [Rule 29] to prevent Firestore document bloat.
 */
export function pruneOverarchingHistory(
  history: Record<string, OverarchingHistoryEntry>,
  maxEntries: number = MAX_OVERARCHING_HISTORY_ENTRIES
): Record<string, OverarchingHistoryEntry> {
  if (!history || typeof history !== 'object') return {};
  const entries = Object.entries(history);
  if (entries.length <= maxEntries) return history;

  entries.sort((a, b) => {
    const timeA = a[1].archivedAt ? new Date(a[1].archivedAt).getTime() : 0;
    const timeB = b[1].archivedAt ? new Date(b[1].archivedAt).getTime() : 0;
    return timeB - timeA;
  });

  const pruned: Record<string, OverarchingHistoryEntry> = {};
  for (let i = 0; i < maxEntries && i < entries.length; i++) {
    pruned[entries[i][0]] = entries[i][1];
  }
  return pruned;
}

export interface ShiftSceneCoordinatesParams {
  scenes: (ProjectScene | any)[];
  removedSceneId: string;
  canvasLayout?: CanvasNodeRef[] | string | null;
}

export interface ShiftSceneCoordinatesResult {
  remainingScenes: ProjectScene[];
  shiftedCanvasLayout: CanvasNodeRef[];
}

/**
 * Shifts both canvasLayout (savedPositions) AND scene.graphData.nodes x/fx Coordinates
 * when removing a scene per Guardrail 3 ([Rule 29], [Rule 44]).
 * For every remaining scene with oldIdx > removedIdx, computes dx = (newIdx - oldIdx) * 1050
 * and shifts both matching scene-k::* entries in canvasLayout AND any x/fx on s.graphData.nodes.
 */
export function shiftSceneClusterCoordinates({
  scenes,
  removedSceneId,
  canvasLayout,
}: ShiftSceneCoordinatesParams): ShiftSceneCoordinatesResult {
  if (!Array.isArray(scenes) || scenes.length === 0) {
    return { remainingScenes: [], shiftedCanvasLayout: [] };
  }

  const removedIdx = scenes.findIndex(
    (s) => (s?.sceneId || s?.id) === removedSceneId
  );
  if (removedIdx === -1) {
    let parsedLayout: CanvasNodeRef[] = [];
    if (canvasLayout) {
      if (typeof canvasLayout === 'string') {
        try { parsedLayout = JSON.parse(canvasLayout); } catch {}
      } else if (Array.isArray(canvasLayout)) {
        parsedLayout = [...canvasLayout];
      }
    }
    return {
      remainingScenes: [...scenes],
      shiftedCanvasLayout: parsedLayout,
    };
  }

  let parsedLayout: CanvasNodeRef[] = [];
  if (canvasLayout) {
    if (typeof canvasLayout === 'string') {
      try { parsedLayout = JSON.parse(canvasLayout); } catch {}
    } else if (Array.isArray(canvasLayout)) {
      parsedLayout = [...canvasLayout];
    }
  }

  // Filter out the removed scene's nodes from canvasLayout
  parsedLayout = parsedLayout.filter(
    (item) => !item.nodeId.startsWith(`${removedSceneId}::`)
  );

  const remainingScenes: ProjectScene[] = [];
  const sceneShiftMap = new Map<string, { newSceneId: string; dx: number }>();
  const oldCompactSlotMap = computeCompactCanvasSlotMap(scenes);
  const keptRawScenes = scenes.filter((_, oldIdx) => oldIdx !== removedIdx);
  const newCompactSlotMap = computeCompactCanvasSlotMap(
    keptRawScenes.map((s, newIdx) => ({ ...s, sceneIndex: newIdx }))
  );

  for (let oldIdx = 0; oldIdx < scenes.length; oldIdx++) {
    if (oldIdx === removedIdx) continue;
    const scene = scenes[oldIdx];
    const newIdx = remainingScenes.length;
    const oldSceneId = (scene.sceneId || scene.id || `scene-${oldIdx + 1}`).trim();
    const newSceneId = `scene-${newIdx + 1}`;
    const oldVisualSlot = oldCompactSlotMap.get(oldSceneId);
    const newVisualSlot = newCompactSlotMap.get(oldSceneId);
    const dx =
      oldVisualSlot !== undefined && newVisualSlot !== undefined
        ? (newVisualSlot - oldVisualSlot) * SCENE_HORIZONTAL_STRIDE
        : (newIdx - oldIdx) * SCENE_HORIZONTAL_STRIDE; // 1200px stride

    sceneShiftMap.set(oldSceneId, { newSceneId, dx });

    // 1. Re-namespace and shift graphData nodes & links
    let updatedGraphData: GraphData = { nodes: [], links: [] };
    if (scene.graphData) {
      const g = typeof scene.graphData === 'string'
        ? (() => { try { return JSON.parse(scene.graphData); } catch { return { nodes: [], links: [] }; } })()
        : scene.graphData;

      const rawNodes = Array.isArray(g.nodes) ? g.nodes : [];
      const rawLinks = Array.isArray(g.links) ? g.links : [];

      const newNodes = rawNodes.map((node: any) => {
        const canonical = stripSceneNamespace(node.canonicalId || node.id);
        const reNamespacedId = namespaceSceneNodeId(newSceneId, canonical);
        const newX = typeof node.x === 'number' ? node.x + dx : node.x;
        const newFx = typeof node.fx === 'number' ? node.fx + dx : node.fx;
        return {
          ...node,
          id: reNamespacedId,
          canonicalId: canonical,
          sceneId: newSceneId,
          sceneIndex: newIdx,
          ...(typeof newX === 'number' ? { x: newX } : {}),
          ...(typeof newFx === 'number' ? { fx: newFx } : {}),
        };
      });

      const newLinks = rawLinks.map((link: any) => {
        const srcId = typeof link.source === 'object' && link.source !== null ? link.source.id : link.source;
        const tgtId = typeof link.target === 'object' && link.target !== null ? link.target.id : link.target;
        const cleanSrcCanonical = stripSceneNamespace(srcId);
        const cleanTgtCanonical = stripSceneNamespace(tgtId);
        const newSrcId = namespaceSceneNodeId(newSceneId, cleanSrcCanonical);
        const newTgtId = namespaceSceneNodeId(newSceneId, cleanTgtCanonical);
        return {
          ...link,
          source: newSrcId,
          target: newTgtId,
        };
      });

      updatedGraphData = {
        nodes: newNodes,
        links: newLinks,
        ...(g.synthesisRationale ? { synthesisRationale: g.synthesisRationale } : {})
      };
    }

    // 2. Custom Name vs Default Re-indexing Resolution
    const isCuratedScene = (updatedGraphData.nodes?.length ?? 0) > 0;
    const seedsArray = toSeedArtistsArray(scene.curatedSeedArtists || scene.seedArtists);
    const seedsJoined = seedsArray.join(', ');
    const titleStr = typeof scene.title === 'string' ? scene.title.trim() : '';
    const isAutoSceneTitle =
      titleStr === seedsJoined ||
      titleStr === seedsArray.join(' + ');

    const hasExplicitCustomName = typeof scene.customName === 'string' && scene.customName.trim().length > 0;
    const hasLegacyCuratedCustomTitle =
      isCuratedScene &&
      seedsArray.length > 0 &&
      titleStr.length > 0 &&
      !/^scene(?:\s+\d+)?$/i.test(titleStr) &&
      !isAutoSceneTitle &&
      titleStr !== (scene.curatedSceneName || '').trim();

    const preservedCustomName = hasExplicitCustomName
      ? scene.customName!.trim()
      : (hasLegacyCuratedCustomTitle ? titleStr : undefined);

    const resolvedTitle = preservedCustomName || (seedsArray.length > 0 ? seedsJoined : `Scene ${newIdx + 1}`);
    const centerSlot = newVisualSlot !== undefined ? newVisualSlot : newIdx;

    const normalized = normalizeProjectScene({
      ...scene,
      id: newSceneId,
      sceneId: newSceneId,
      sceneIndex: newIdx,
      title: resolvedTitle,
      name: resolvedTitle,
      ...(preservedCustomName ? { customName: preservedCustomName } : { customName: undefined }),
      centerOffset: getSceneCenterOffset(centerSlot),
      graphData: updatedGraphData,
    }, newIdx);

    remainingScenes.push(normalized);
  }

  // Remap bridgeSourceSceneIds and bridgeCrossSceneLinks onto re-indexed scene IDs
  const remappedRemainingScenes = remainingScenes.map((scene) => {
    let nextSources = scene.bridgeSourceSceneIds;
    if (Array.isArray(nextSources) && nextSources.length === 2) {
      const leftMapped = sceneShiftMap.get(nextSources[0])?.newSceneId;
      const rightMapped = sceneShiftMap.get(nextSources[1])?.newSceneId;
      nextSources = leftMapped && rightMapped ? [leftMapped, rightMapped] : undefined;
    }
    let nextBridgeLinks = scene.bridgeCrossSceneLinks;
    if (Array.isArray(nextBridgeLinks) && nextBridgeLinks.length > 0) {
      nextBridgeLinks = nextBridgeLinks
        .map((b) => {
          const oldSrc = String(b.sourceSceneId || b.fromSceneId || '').trim();
          const oldTgt = String(b.targetSceneId || b.toSceneId || '').trim();
          const mappedSrc = sceneShiftMap.get(oldSrc)?.newSceneId;
          const mappedTgt = sceneShiftMap.get(oldTgt)?.newSceneId;
          if (!mappedSrc || !mappedTgt || mappedSrc === mappedTgt) return null;
          const srcCanon = stripSceneNamespace(b.sourceCanonicalId || b.fromNodeId || b.sourceNodeId || '');
          const tgtCanon = stripSceneNamespace(b.targetCanonicalId || b.toNodeId || b.targetNodeId || '');
          if (!srcCanon || !tgtCanon) return null;
          const newSrcNode = namespaceSceneNodeId(mappedSrc, srcCanon);
          const newTgtNode = namespaceSceneNodeId(mappedTgt, tgtCanon);
          return normalizeCrossSceneLink({
            ...b,
            id: `${newSrcNode}--${newTgtNode}`,
            sourceSceneId: mappedSrc,
            targetSceneId: mappedTgt,
            fromSceneId: mappedSrc,
            toSceneId: mappedTgt,
            sourceNodeId: newSrcNode,
            targetNodeId: newTgtNode,
            sourceCanonicalId: srcCanon,
            targetCanonicalId: tgtCanon,
            fromNodeId: srcCanon,
            toNodeId: tgtCanon,
          });
        })
        .filter((b): b is CrossSceneLink => b !== null);
    }
    if (nextSources === scene.bridgeSourceSceneIds && nextBridgeLinks === scene.bridgeCrossSceneLinks) {
      return scene;
    }
    return {
      ...scene,
      ...(nextSources ? { bridgeSourceSceneIds: nextSources } : { bridgeSourceSceneIds: undefined }),
      ...(nextBridgeLinks && nextBridgeLinks.length > 0
        ? { bridgeCrossSceneLinks: nextBridgeLinks }
        : { bridgeCrossSceneLinks: undefined }),
    };
  });

  // 3. Shift and re-namespace matching entries in canvasLayout
  const shiftedLayout: CanvasNodeRef[] = [];
  const seenShiftedKeys = new Set<string>();

  for (const item of parsedLayout) {
    if (item.nodeId.startsWith(`${removedSceneId}::`)) continue;
    const oldSid = extractSceneIdFromNodeId(item.nodeId);
    if (oldSid && sceneShiftMap.has(oldSid)) {
      const { newSceneId, dx } = sceneShiftMap.get(oldSid)!;
      const canonical = stripSceneNamespace(item.nodeId);
      const newKey = namespaceSceneNodeId(newSceneId, canonical);
      if (!seenShiftedKeys.has(newKey.toLowerCase())) {
        seenShiftedKeys.add(newKey.toLowerCase());
        shiftedLayout.push({
          ...item,
          nodeId: newKey,
          x: typeof item.x === 'number' ? item.x + dx : item.x,
          ...(typeof item.fx === 'number' ? { fx: item.fx + dx } : {}),
        });
      }
    }
    // Drop ghost entries from unmapped/dead scenes to prevent coordinate memory collision
  }

  return {
    remainingScenes: remappedRemainingScenes,
    shiftedCanvasLayout: shiftedLayout,
  };
}

/**
 * Canonicalizes project scenes to strict sequential IDs (scene-1, scene-2, ... scene-k),
 * re-namespacing all nodes, links, and canvasLayout coordinates.
 * Preserves custom titles and seed affiliations without offset ID drift.
 */
export function canonicalizeProjectScenes(
  scenes: ProjectScene[],
  canvasLayout?: string | CanvasNodeRef[] | null
): { canonicalScenes: ProjectScene[]; canonicalLayout: CanvasNodeRef[] } {
  if (!Array.isArray(scenes) || scenes.length === 0) {
    return { canonicalScenes: [], canonicalLayout: [] };
  }

  let parsedLayout: CanvasNodeRef[] = [];
  if (canvasLayout) {
    if (typeof canvasLayout === 'string') {
      try { parsedLayout = JSON.parse(canvasLayout); } catch {}
    } else if (Array.isArray(canvasLayout)) {
      parsedLayout = [...canvasLayout];
    }
  }

  const isAlreadyCanonical = scenes.every((s, idx) => (s.sceneId || s.id) === `scene-${idx + 1}`);
  if (isAlreadyCanonical) {
    return { canonicalScenes: [...scenes], canonicalLayout: parsedLayout };
  }

  const sceneShiftMap = new Map<string, { newSceneId: string; dx: number }>();
  const canonicalScenes: ProjectScene[] = [];

  for (let idx = 0; idx < scenes.length; idx++) {
    const scene = scenes[idx];
    const oldSceneId = (scene.sceneId || scene.id || `scene-${idx + 1}`).trim();
    const newSceneId = `scene-${idx + 1}`;
    const dx = 0; // In-place canonicalization retains current cluster centers

    sceneShiftMap.set(oldSceneId, { newSceneId, dx });

    let updatedGraphData: GraphData = { nodes: [], links: [] };
    if (scene.graphData) {
      const g = typeof scene.graphData === 'string'
        ? (() => { try { return JSON.parse(scene.graphData); } catch { return { nodes: [], links: [] }; } })()
        : scene.graphData;

      const rawNodes = Array.isArray(g.nodes) ? g.nodes : [];
      const rawLinks = Array.isArray(g.links) ? g.links : [];

      const newNodes = rawNodes.map((node: any) => {
        const canonical = stripSceneNamespace(node.canonicalId || node.id);
        return {
          ...node,
          id: namespaceSceneNodeId(newSceneId, canonical),
          canonicalId: canonical,
          sceneId: newSceneId,
          sceneIndex: idx,
        };
      });

      const newLinks = rawLinks.map((link: any) => {
        const srcId = typeof link.source === 'object' && link.source !== null ? link.source.id : link.source;
        const tgtId = typeof link.target === 'object' && link.target !== null ? link.target.id : link.target;
        return {
          ...link,
          source: namespaceSceneNodeId(newSceneId, stripSceneNamespace(srcId)),
          target: namespaceSceneNodeId(newSceneId, stripSceneNamespace(tgtId)),
        };
      });

      updatedGraphData = {
        nodes: newNodes,
        links: newLinks,
        ...(g.synthesisRationale ? { synthesisRationale: g.synthesisRationale } : {})
      };
    }

    canonicalScenes.push(normalizeProjectScene({
      ...scene,
      id: newSceneId,
      sceneId: newSceneId,
      sceneIndex: idx,
      centerOffset: getSceneCenterOffset(idx),
      graphData: updatedGraphData,
    }, idx));
  }

  const canonicalLayout: CanvasNodeRef[] = [];
  const seenLayoutKeys = new Set<string>();

  for (const item of parsedLayout) {
    const oldSid = extractSceneIdFromNodeId(item.nodeId);
    if (oldSid && sceneShiftMap.has(oldSid)) {
      const { newSceneId } = sceneShiftMap.get(oldSid)!;
      const canonical = stripSceneNamespace(item.nodeId);
      const newKey = namespaceSceneNodeId(newSceneId, canonical);
      if (!seenLayoutKeys.has(newKey.toLowerCase())) {
        seenLayoutKeys.add(newKey.toLowerCase());
        canonicalLayout.push({
          ...item,
          nodeId: newKey,
        });
      }
    }
  }

  return { canonicalScenes, canonicalLayout };
}

/**
 * Safeguard A: Canonicalizes archived cross-scene links to new canonical scene IDs.
 * Uses ordinal scene mapping combined with per-scene node membership verification
 * to preserve 100% of both sonic_lineage bridges and shared-entity identity bridges.
 */
export function canonicalizeCrossSceneLinks(
  crossSceneLinks: CrossSceneLink[],
  canonicalScenes: ProjectScene[]
): CrossSceneLink[] {
  if (!Array.isArray(crossSceneLinks) || crossSceneLinks.length === 0 || !Array.isArray(canonicalScenes) || canonicalScenes.length === 0) {
    return [];
  }

  // 1. Ordinal scene-ID mapping from legacy scene numbers to canonical scene IDs
  const referencedOldSceneIds = Array.from(
    new Set(
      crossSceneLinks.flatMap(l => [l.sourceSceneId || l.fromSceneId, l.targetSceneId || l.toSceneId]).filter(Boolean) as string[]
    )
  );

  referencedOldSceneIds.sort((a, b) => {
    const numA = parseInt((a.match(/\d+/) || ['0'])[0], 10);
    const numB = parseInt((b.match(/\d+/) || ['0'])[0], 10);
    return numA - numB;
  });

  const ordinalSceneMap = new Map<string, string>();
  referencedOldSceneIds.forEach((oldSid, idx) => {
    if (idx < canonicalScenes.length) {
      ordinalSceneMap.set(oldSid, canonicalScenes[idx].sceneId || `scene-${idx + 1}`);
    }
  });

  // 2. Build per-scene canonical node sets
  const sceneNodeSets = new Map<string, Set<string>>();
  canonicalScenes.forEach((s, idx) => {
    const sid = s.sceneId || s.id || `scene-${idx + 1}`;
    const nodeSet = new Set<string>();
    (s.graphData?.nodes || []).forEach((n: any) => {
      nodeSet.add(stripSceneNamespace(n.canonicalId || n.id).toLowerCase());
    });
    toSeedArtistsArray(s.curatedSeedArtists || s.seedArtists).forEach(seed => {
      nodeSet.add(normalizeCanonicalEntityId(seed).toLowerCase());
    });
    sceneNodeSets.set(sid, nodeSet);
  });

  const remappedBridges: CrossSceneLink[] = [];
  const seenPairKeys = new Set<string>();

  for (const bridge of crossSceneLinks) {
    const srcCanon = stripSceneNamespace(bridge.sourceCanonicalId || bridge.sourceNodeId || bridge.fromNodeId || '').toLowerCase();
    const tgtCanon = stripSceneNamespace(bridge.targetCanonicalId || bridge.targetNodeId || bridge.toNodeId || '').toLowerCase();
    const oldSrcSid = bridge.sourceSceneId || bridge.fromSceneId || '';
    const oldTgtSid = bridge.targetSceneId || bridge.toSceneId || '';

    let resolvedSrcSid = ordinalSceneMap.get(oldSrcSid);
    let resolvedTgtSid = ordinalSceneMap.get(oldTgtSid);

    // Verify node membership
    if (!resolvedSrcSid || !sceneNodeSets.get(resolvedSrcSid)?.has(srcCanon)) {
      resolvedSrcSid = canonicalScenes.find((s, idx) => sceneNodeSets.get(s.sceneId || s.id || `scene-${idx + 1}`)?.has(srcCanon))?.sceneId;
    }
    if (!resolvedTgtSid || !sceneNodeSets.get(resolvedTgtSid)?.has(tgtCanon)) {
      resolvedTgtSid = canonicalScenes.find((s, idx) => (s.sceneId || s.id || `scene-${idx + 1}`) !== resolvedSrcSid && sceneNodeSets.get(s.sceneId || s.id || `scene-${idx + 1}`)?.has(tgtCanon))?.sceneId;
    }

    // Safeguard A: Identity Bridge Preservation (srcCanon === tgtCanon)
    if (srcCanon === tgtCanon || bridge.bridgeType === 'identity') {
      const matchingScenes = canonicalScenes
        .filter((s, idx) => sceneNodeSets.get(s.sceneId || s.id || `scene-${idx + 1}`)?.has(srcCanon))
        .map((s, idx) => s.sceneId || s.id || `scene-${idx + 1}`);
      if (matchingScenes.length >= 2) {
        if (!resolvedSrcSid || !resolvedTgtSid || resolvedSrcSid === resolvedTgtSid) {
          resolvedSrcSid = matchingScenes[0];
          resolvedTgtSid = matchingScenes[1];
        }
      } else {
        continue; // Entity exists in < 2 scenes; cannot bridge
      }
    }

    if (!resolvedSrcSid || !resolvedTgtSid || resolvedSrcSid === resolvedTgtSid) {
      continue;
    }

    const newSrcNodeId = namespaceSceneNodeId(resolvedSrcSid, srcCanon);
    const newTgtNodeId = namespaceSceneNodeId(resolvedTgtSid, tgtCanon);
    const pairKey = [newSrcNodeId, newTgtNodeId].sort().join('--');
    if (seenPairKeys.has(pairKey)) continue;
    seenPairKeys.add(pairKey);

    remappedBridges.push({
      ...bridge,
      id: `${newSrcNodeId}--${newTgtNodeId}`,
      source: newSrcNodeId,
      target: newTgtNodeId,
      sourceSceneId: resolvedSrcSid,
      targetSceneId: resolvedTgtSid,
      sourceNodeId: newSrcNodeId,
      targetNodeId: newTgtNodeId,
      fromSceneId: resolvedSrcSid,
      toSceneId: resolvedTgtSid,
      sourceCanonicalId: srcCanon,
      targetCanonicalId: tgtCanon,
      fromNodeId: srcCanon,
      toNodeId: tgtCanon,
    });
  }

  return remappedBridges;
}

export interface CuratedSceneReorderPlan {
  canReorder: boolean;
  reason?: 'invalid' | 'bridge_self' | 'boundary' | 'draft_boundary' | 'bridge_flank_locked';
  orderedOldIndices: number[];
  movedToIndex: number;
}

function isCuratedAutoBridge(scene: any): boolean {
  return Boolean(scene && scene.isAutoBridge === true && isSceneCuratedOrCompleted(scene));
}

/**
 * Resolves the bridge-preserving target index permutation for reordering a curated stop.
 * - Never moves a curated `isAutoBridge` scene directly or crosses into uncurated drafts (Law 44).
 * - Swaps two curated stops directly across a single intervening curated bridge while keeping the bridge anchored.
 * - Moves an unbridged stop past an intact bonded `[A, Bridge(A,B), B]` unit so bridges stay flanked.
 * - Returns `canReorder: false, reason: 'bridge_flank_locked'` whenever a move would split a curated bridge's flanking pair.
 */
export function resolveCuratedSceneReorderOrder(
  scenes: (ProjectScene | any)[],
  fromIndex: number,
  direction: 'left' | 'right'
): CuratedSceneReorderPlan {
  const identity = Array.isArray(scenes) ? scenes.map((_, i) => i) : [];
  const blocked = (reason: NonNullable<CuratedSceneReorderPlan['reason']>): CuratedSceneReorderPlan => ({
    canReorder: false,
    reason,
    orderedOldIndices: identity,
    movedToIndex: fromIndex,
  });

  if (!Array.isArray(scenes) || scenes.length < 2 || !Number.isInteger(fromIndex) || fromIndex < 0 || fromIndex >= scenes.length) {
    return blocked('invalid');
  }
  if (!isSceneCuratedOrCompleted(scenes[fromIndex])) {
    return blocked('draft_boundary');
  }
  if (isCuratedAutoBridge(scenes[fromIndex])) {
    return blocked('bridge_self');
  }

  const delta = direction === 'left' ? -1 : 1;
  const adjIdx = fromIndex + delta;
  if (adjIdx < 0 || adjIdx >= scenes.length) {
    return blocked('boundary');
  }
  if (!isSceneCuratedOrCompleted(scenes[adjIdx])) {
    return blocked('draft_boundary');
  }

  // Case A: Moving across an adjacent curated bridge swaps flanking stops while keeping the bridge anchored
  if (isCuratedAutoBridge(scenes[adjIdx])) {
    const partnerIdx = fromIndex + 2 * delta;
    if (partnerIdx < 0 || partnerIdx >= scenes.length) {
      return blocked('boundary');
    }
    if (!isSceneCuratedOrCompleted(scenes[partnerIdx])) {
      return blocked('draft_boundary');
    }
    if (isCuratedAutoBridge(scenes[partnerIdx])) {
      return blocked('bridge_flank_locked');
    }
    const outerFromIdx = fromIndex - delta;
    if (outerFromIdx >= 0 && outerFromIdx < scenes.length && isCuratedAutoBridge(scenes[outerFromIdx])) {
      return blocked('bridge_flank_locked');
    }
    const outerPartnerIdx = partnerIdx + delta;
    if (outerPartnerIdx >= 0 && outerPartnerIdx < scenes.length && isCuratedAutoBridge(scenes[outerPartnerIdx])) {
      return blocked('bridge_flank_locked');
    }
    const orderedOldIndices = [...identity];
    orderedOldIndices[fromIndex] = partnerIdx;
    orderedOldIndices[partnerIdx] = fromIndex;
    return {
      canReorder: true,
      orderedOldIndices,
      movedToIndex: partnerIdx,
    };
  }

  // Case B: Moving toward an adjacent curated non-bridge stop
  const backIdx = fromIndex - delta;
  if (backIdx >= 0 && backIdx < scenes.length && isCuratedAutoBridge(scenes[backIdx])) {
    return blocked('bridge_flank_locked');
  }

  let endIdx = adjIdx;
  while (true) {
    const maybeBridgeIdx = endIdx + delta;
    if (maybeBridgeIdx < 0 || maybeBridgeIdx >= scenes.length) break;
    if (!isCuratedAutoBridge(scenes[maybeBridgeIdx])) break;
    const nextStopIdx = endIdx + 2 * delta;
    if (nextStopIdx < 0 || nextStopIdx >= scenes.length) {
      return blocked('boundary');
    }
    if (!isSceneCuratedOrCompleted(scenes[nextStopIdx])) {
      return blocked('draft_boundary');
    }
    if (isCuratedAutoBridge(scenes[nextStopIdx])) {
      return blocked('bridge_flank_locked');
    }
    endIdx = nextStopIdx;
  }

  const orderedOldIndices = [...identity];
  const [moved] = orderedOldIndices.splice(fromIndex, 1);
  orderedOldIndices.splice(endIdx, 0, moved);
  return {
    canReorder: true,
    orderedOldIndices,
    movedToIndex: endIdx,
  };
}

export interface ReorderProjectScenesParams {
  scenes: (ProjectScene | any)[];
  fromIndex?: number;
  toIndex?: number;
  targetOrder?: number[];
  canvasLayout?: CanvasNodeRef[] | string | null;
  crossSceneLinks?: CrossSceneLink[] | string | null;
}

export interface ReorderProjectScenesResult {
  didReorder: boolean;
  reorderedScenes: ProjectScene[];
  reorderedCanvasLayout: CanvasNodeRef[];
  reorderedCrossSceneLinks: CrossSceneLink[];
  sceneIdMap: Record<string, string>;
}

/**
 * V47.20: 0-Token Curated Scene Reordering ([Rule 21], [Rule 29], [Rule 44]).
 * Atomically moves a curated (mapped) scene from `fromIndex` to `toIndex`, canonically
 * re-indexing all scenes (`scene-1..scene-k`), shifting cluster coordinates & `canvasLayout`
 * by `(newIdx - oldIdx) * SCENE_HORIZONTAL_STRIDE` (`1200px`), and remapping `crossSceneLinks`
 * via a collision-free single-pass bijection.
 *
 * Strictly rejects out-of-bounds indices, no-op moves, or any swap touching an uncurated draft
 * scene (`graphData.nodes.length === 0`) so curated↔draft gaps can never corrupt Coordinate Memory.
 */
export function reorderProjectScenes({
  scenes,
  fromIndex,
  toIndex,
  targetOrder,
  canvasLayout,
  crossSceneLinks,
}: ReorderProjectScenesParams): ReorderProjectScenesResult {
  const parseLayoutInput = (raw: CanvasNodeRef[] | string | null | undefined): CanvasNodeRef[] => {
    if (!raw) return [];
    if (typeof raw === 'string') {
      try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? [...parsed] : [];
      } catch {
        return [];
      }
    }
    return Array.isArray(raw) ? [...raw] : [];
  };

  const parsedLayout = parseLayoutInput(canvasLayout);
  const parsedBridges = parseCrossSceneLinks(crossSceneLinks);

  const noopResult = (): ReorderProjectScenesResult => ({
    didReorder: false,
    reorderedScenes: Array.isArray(scenes) ? [...scenes] : [],
    reorderedCanvasLayout: parsedLayout,
    reorderedCrossSceneLinks: parsedBridges,
    sceneIdMap: {},
  });

  if (!Array.isArray(scenes) || scenes.length < 2) {
    return noopResult();
  }

  const isSceneMapped = (scene: any): boolean => {
    return isSceneCuratedOrCompleted(scene);
  };

  const oldCompactSlotMap = computeCompactCanvasSlotMap(scenes);
  let indexed: Array<{ scene: any; oldIdx: number }>;

  if (Array.isArray(targetOrder)) {
    if (targetOrder.length !== scenes.length) {
      return noopResult();
    }
    const seen = new Set<number>();
    let hasChange = false;
    let minChanged = scenes.length;
    let maxChanged = -1;
    for (let newIdx = 0; newIdx < targetOrder.length; newIdx++) {
      const oldIdx = targetOrder[newIdx];
      if (!Number.isInteger(oldIdx) || oldIdx < 0 || oldIdx >= scenes.length || seen.has(oldIdx)) {
        return noopResult();
      }
      seen.add(oldIdx);
      if (oldIdx !== newIdx) {
        hasChange = true;
        if (newIdx < minChanged) minChanged = newIdx;
        if (newIdx > maxChanged) maxChanged = newIdx;
      }
    }
    if (!hasChange) {
      return noopResult();
    }
    for (let i = minChanged; i <= maxChanged; i++) {
      if (!isSceneMapped(scenes[i])) {
        return noopResult();
      }
    }
    indexed = targetOrder.map(oldIdx => ({ scene: scenes[oldIdx], oldIdx }));
  } else {
    if (
      !Number.isInteger(fromIndex) ||
      !Number.isInteger(toIndex) ||
      fromIndex === toIndex ||
      fromIndex! < 0 ||
      toIndex! < 0 ||
      fromIndex! >= scenes.length ||
      toIndex! >= scenes.length
    ) {
      return noopResult();
    }
    const rangeStart = Math.min(fromIndex!, toIndex!);
    const rangeEnd = Math.max(fromIndex!, toIndex!);
    for (let i = rangeStart; i <= rangeEnd; i++) {
      if (!isSceneMapped(scenes[i])) {
        return noopResult();
      }
    }
    indexed = scenes.map((scene, oldIdx) => ({ scene, oldIdx }));
    const [movedEntry] = indexed.splice(fromIndex!, 1);
    indexed.splice(toIndex!, 0, movedEntry);
  }
  const newCompactSlotMap = computeCompactCanvasSlotMap(
    indexed.map(({ scene }, newIdx) => ({ ...scene, sceneIndex: newIdx }))
  );

  const round2 = (v: number): number => Math.round(v * 100) / 100;
  const sceneShiftMap = new Map<string, { newSceneId: string; newIdx: number; dx: number; centerSlot: number }>();
  const sceneIdMap: Record<string, string> = {};

  for (let newIdx = 0; newIdx < indexed.length; newIdx++) {
    const { scene, oldIdx } = indexed[newIdx];
    const oldSceneId = String(scene?.sceneId || scene?.id || `scene-${oldIdx + 1}`).trim();
    const newSceneId = `scene-${newIdx + 1}`;
    const oldSlot = oldCompactSlotMap.get(oldSceneId);
    const newSlot = newCompactSlotMap.get(oldSceneId);
    const dx =
      oldSlot !== undefined && newSlot !== undefined
        ? (newSlot - oldSlot) * SCENE_HORIZONTAL_STRIDE
        : (newIdx - oldIdx) * SCENE_HORIZONTAL_STRIDE;
    const centerSlot = newSlot !== undefined ? newSlot : newIdx;
    sceneShiftMap.set(oldSceneId, { newSceneId, newIdx, dx, centerSlot });
    sceneIdMap[oldSceneId] = newSceneId;
  }

  const reorderedScenes: ProjectScene[] = indexed.map(({ scene, oldIdx }, newIdx) => {
    const oldSceneId = String(scene?.sceneId || scene?.id || `scene-${oldIdx + 1}`).trim();
    const { newSceneId, dx, centerSlot } = sceneShiftMap.get(oldSceneId)!;

    let updatedGraphData: GraphData = { nodes: [], links: [] };
    if (scene?.graphData) {
      const g =
        typeof scene.graphData === 'string'
          ? (() => {
              try {
                return JSON.parse(scene.graphData);
              } catch {
                return { nodes: [], links: [] };
              }
            })()
          : scene.graphData;

      const rawNodes = Array.isArray(g?.nodes) ? g.nodes : [];
      const rawLinks = Array.isArray(g?.links) ? g.links : [];

      const newNodes = rawNodes.map((node: any) => {
        const canonical = stripSceneNamespace(node.canonicalId || node.id);
        const reNamespacedId = namespaceSceneNodeId(newSceneId, canonical);
        const newX = typeof node.x === 'number' && Number.isFinite(node.x) ? round2(node.x + dx) : node.x;
        const newFx = typeof node.fx === 'number' && Number.isFinite(node.fx) ? round2(node.fx + dx) : node.fx;
        return {
          ...node,
          id: reNamespacedId,
          canonicalId: canonical,
          sceneId: newSceneId,
          sceneIndex: newIdx,
          ...(typeof newX === 'number' ? { x: newX } : {}),
          ...(typeof newFx === 'number' ? { fx: newFx } : {}),
        };
      });

      const newLinks = rawLinks.map((link: any) => {
        const srcId = typeof link.source === 'object' && link.source !== null ? link.source.id : link.source;
        const tgtId = typeof link.target === 'object' && link.target !== null ? link.target.id : link.target;
        const newSrcId = namespaceSceneNodeId(newSceneId, stripSceneNamespace(srcId));
        const newTgtId = namespaceSceneNodeId(newSceneId, stripSceneNamespace(tgtId));
        return {
          ...link,
          source: newSrcId,
          target: newTgtId,
          sceneId: newSceneId,
        };
      });

      updatedGraphData = {
        nodes: newNodes,
        links: newLinks,
        ...(g?.synthesisRationale ? { synthesisRationale: g.synthesisRationale } : {}),
      };
    }

    const seedsArray = toSeedArtistsArray(scene?.curatedSeedArtists || scene?.seedArtists);
    const seedsJoined = seedsArray.join(', ');
    const titleStr = typeof scene?.title === 'string' ? scene.title.trim() : '';
    const isAutoSceneTitle = titleStr === seedsJoined || titleStr === seedsArray.join(' + ');

    const hasExplicitCustomName = typeof scene?.customName === 'string' && scene.customName.trim().length > 0;
    const hasCustomTitle =
      titleStr.length > 0 && !/^scene(?:\s+\d+)?$/i.test(titleStr) && !isAutoSceneTitle;

    const preservedCustomName = hasExplicitCustomName
      ? scene.customName.trim()
      : hasCustomTitle
        ? titleStr
        : undefined;

    const resolvedTitle = preservedCustomName || (seedsArray.length > 0 ? seedsJoined : `Scene ${newIdx + 1}`);
    const remappedBridgeSources: [string, string] | undefined =
      Array.isArray(scene?.bridgeSourceSceneIds) && scene.bridgeSourceSceneIds.length === 2
        ? (() => {
            const mapped0 = sceneShiftMap.get(scene.bridgeSourceSceneIds[0]);
            const mapped1 = sceneShiftMap.get(scene.bridgeSourceSceneIds[1]);
            const id0 = mapped0?.newSceneId || scene.bridgeSourceSceneIds[0];
            const id1 = mapped1?.newSceneId || scene.bridgeSourceSceneIds[1];
            const idx0 = mapped0?.newIdx ?? Math.max(0, parseInt(id0.replace(/^scene-/i, ''), 10) - 1);
            const idx1 = mapped1?.newIdx ?? Math.max(0, parseInt(id1.replace(/^scene-/i, ''), 10) - 1);
            return idx0 <= idx1 ? [id0, id1] : [id1, id0];
          })()
        : undefined;
    const remappedBridgeCrossLinks: CrossSceneLink[] | undefined =
      Array.isArray(scene?.bridgeCrossSceneLinks) && scene.bridgeCrossSceneLinks.length > 0
        ? scene.bridgeCrossSceneLinks
            .map((b: CrossSceneLink) => {
              const oldSrc = String(b.sourceSceneId || b.fromSceneId || '').trim();
              const oldTgt = String(b.targetSceneId || b.toSceneId || '').trim();
              const newSrcSid = sceneShiftMap.get(oldSrc)?.newSceneId || oldSrc;
              const newTgtSid = sceneShiftMap.get(oldTgt)?.newSceneId || oldTgt;
              if (!newSrcSid || !newTgtSid || newSrcSid === newTgtSid) return null;
              const srcCanon = stripSceneNamespace(b.sourceCanonicalId || b.fromNodeId || b.sourceNodeId || '');
              const tgtCanon = stripSceneNamespace(b.targetCanonicalId || b.toNodeId || b.targetNodeId || '');
              if (!srcCanon || !tgtCanon) return null;
              const newSrcNode = namespaceSceneNodeId(newSrcSid, srcCanon);
              const newTgtNode = namespaceSceneNodeId(newTgtSid, tgtCanon);
              return normalizeCrossSceneLink({
                ...b,
                id: `${newSrcNode}--${newTgtNode}`,
                sourceSceneId: newSrcSid,
                targetSceneId: newTgtSid,
                fromSceneId: newSrcSid,
                toSceneId: newTgtSid,
                sourceNodeId: newSrcNode,
                targetNodeId: newTgtNode,
                sourceCanonicalId: srcCanon,
                targetCanonicalId: tgtCanon,
                fromNodeId: srcCanon,
                toNodeId: tgtCanon,
              });
            })
            .filter((b: CrossSceneLink | null): b is CrossSceneLink => b !== null)
        : undefined;

    return normalizeProjectScene(
      {
        ...scene,
        id: newSceneId,
        sceneId: newSceneId,
        sceneIndex: newIdx,
        title: resolvedTitle,
        name: resolvedTitle,
        customName: preservedCustomName,
        centerOffset: getSceneCenterOffset(centerSlot),
        graphData: updatedGraphData,
        ...(remappedBridgeSources ? { bridgeSourceSceneIds: remappedBridgeSources } : {}),
        ...(remappedBridgeCrossLinks && remappedBridgeCrossLinks.length > 0
          ? { bridgeCrossSceneLinks: remappedBridgeCrossLinks }
          : {}),
      },
      newIdx
    );
  });

  // Shift and re-namespace canvasLayout via the exact bijection, stripping any legacy `id` / `sceneId`
  // fields so buildCompositeCanvasGraph (`ref?.id || ref?.nodeId`) always reads the updated `nodeId`.
  const reorderedCanvasLayout: CanvasNodeRef[] = [];
  const seenLayoutKeys = new Set<string>();

  for (const item of parsedLayout) {
    if (!item || typeof item !== 'object') continue;
    const rawKey = String(item.id || item.nodeId || '').trim();
    if (!rawKey) continue;
    const oldSid = extractSceneIdFromNodeId(rawKey) || (typeof item.sceneId === 'string' ? item.sceneId.trim() : null);
    if (!oldSid || !sceneShiftMap.has(oldSid)) continue;

    const { newSceneId, dx } = sceneShiftMap.get(oldSid)!;
    const canonical = stripSceneNamespace(rawKey);
    const newKey = namespaceSceneNodeId(newSceneId, canonical);
    if (seenLayoutKeys.has(newKey.toLowerCase())) continue;
    seenLayoutKeys.add(newKey.toLowerCase());

    const { id: _legacyId, sceneId: _legacySceneId, ...restItem } = item;
    reorderedCanvasLayout.push({
      ...restItem,
      nodeId: newKey,
      ...(typeof item.x === 'number' && Number.isFinite(item.x) ? { x: round2(item.x + dx) } : {}),
      ...(typeof item.fx === 'number' && Number.isFinite(item.fx) ? { fx: round2(item.fx + dx) } : {}),
    });
  }

  // Remap crossSceneLinks via exact bijection (preserves both identity & sonic_lineage bridges without ordinal drift)
  const reorderedCrossSceneLinks: CrossSceneLink[] = [];
  const seenBridgeKeys = new Set<string>();

  for (const bridge of parsedBridges) {
    const oldSrcSid = String(
      bridge.sourceSceneId || bridge.fromSceneId || extractSceneIdFromNodeId(bridge.sourceNodeId || '') || ''
    ).trim();
    const oldTgtSid = String(
      bridge.targetSceneId || bridge.toSceneId || extractSceneIdFromNodeId(bridge.targetNodeId || '') || ''
    ).trim();

    const newSrcSid = sceneShiftMap.get(oldSrcSid)?.newSceneId || oldSrcSid;
    const newTgtSid = sceneShiftMap.get(oldTgtSid)?.newSceneId || oldTgtSid;
    if (!newSrcSid || !newTgtSid || newSrcSid === newTgtSid) continue;

    const srcCanon = stripSceneNamespace(bridge.sourceCanonicalId || bridge.fromNodeId || bridge.sourceNodeId || '');
    const tgtCanon = stripSceneNamespace(bridge.targetCanonicalId || bridge.toNodeId || bridge.targetNodeId || '');
    if (!srcCanon || !tgtCanon) continue;

    const newSrcNodeId = namespaceSceneNodeId(newSrcSid, srcCanon);
    const newTgtNodeId = namespaceSceneNodeId(newTgtSid, tgtCanon);
    const pairKey = [newSrcNodeId.toLowerCase(), newTgtNodeId.toLowerCase()].sort().join('--');
    if (seenBridgeKeys.has(pairKey)) continue;
    seenBridgeKeys.add(pairKey);

    const normalized = normalizeCrossSceneLink({
      ...bridge,
      id: `${newSrcNodeId}--${newTgtNodeId}`,
      sourceSceneId: newSrcSid,
      targetSceneId: newTgtSid,
      fromSceneId: newSrcSid,
      toSceneId: newTgtSid,
      sourceNodeId: newSrcNodeId,
      targetNodeId: newTgtNodeId,
      sourceCanonicalId: srcCanon,
      targetCanonicalId: tgtCanon,
      fromNodeId: srcCanon,
      toNodeId: tgtCanon,
    });
    if (normalized) {
      reorderedCrossSceneLinks.push(normalized);
    }
  }

  return {
    didReorder: true,
    reorderedScenes,
    reorderedCanvasLayout,
    reorderedCrossSceneLinks,
    sceneIdMap,
  };
}

const normalizeArtistDuplicateSlug = (raw: string): string => {
  if (!raw || typeof raw !== 'string') return '';
  return stripSceneNamespace(raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’‘`]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .substring(0, 256);
};

interface ArtistDuplicateDescriptor {
  sceneId: string;
  lowerId: string;
  norm: string;
  bareNoThe: string;
  iso: string | null;
}

const buildArtistDuplicateDescriptor = (node: Node, sceneId: string): ArtistDuplicateDescriptor | null => {
  const lowerId = String(node.id || '').trim().toLowerCase();
  if (!lowerId) return null;

  const rawCanon = stripSceneNamespace(String(node.canonicalId || node.id || '')).trim();
  const norm = normalizeArtistDuplicateSlug(rawCanon || String(node.label || ''));
  if (!norm) return null;

  const labelNorm = node.label ? normalizeArtistDuplicateSlug(node.label) : '';
  const originIso = node.origin ? normalizeIsoCode(extractCountrySlug(node.origin)) : null;
  const trailingIso = extractTrailingCountryIso(norm);

  // Only treat a trailing 2-letter ISO code as a disambiguation routing suffix when it is
  // not literally part of the band's own name (protects "End It" vs "END" and "At the Drive-In")
  // unless explicit node.origin confirms that trailing ISO.
  const isTrailingPartOfBandName = Boolean(
    trailingIso &&
    labelNorm &&
    labelNorm === norm &&
    (!originIso || !areCountryIsosCompatible(trailingIso, originIso))
  );

  const effectiveOriginHint = node.origin || (trailingIso && !isTrailingPartOfBandName ? trailingIso : undefined);
  const bare = isTrailingPartOfBandName
    ? norm
    : normalizeArtistDuplicateSlug(stripCountrySlug(norm, effectiveOriginHint));
  const resolvedBare = bare || norm;
  const bareNoThe = stripLeadingTheFromSlug(resolvedBare) || resolvedBare;
  const resolvedIso = originIso || (!isTrailingPartOfBandName ? trailingIso : null);

  return {
    sceneId,
    lowerId,
    norm,
    bareNoThe,
    iso: resolvedIso,
  };
};

export interface SceneDuplicateEntry {
  duplicateArtistIds: Set<string>;
  dimmedNodeIds: Set<string>;
}

const isArtistLikeDuplicateNode = (node: any): boolean => {
  const nType = node?.type;
  return !nType || nType === 'artist' || nType === 'root' || nType === 'seed' || Boolean(node?.isRoot);
};

/**
 * Determines whether two artist nodes represent the same canonical duplicate artist
 * using the exact same descriptor & country-ISO compatibility rules as `computeSceneDuplicateNodeMap`
 * (matches leading "The" and trailing country-slug variants while rejecting homonyms like gb vs us).
 */
export function areDuplicateArtistNodes(a: Node | null | undefined, b: Node | null | undefined): boolean {
  if (!a || !b || !a.id || !b.id) return false;
  if (!isArtistLikeDuplicateNode(a) || !isArtistLikeDuplicateNode(b)) return false;
  const sceneA = a.sceneId || extractSceneIdFromNodeId(String(a.id)) || '__a__';
  const sceneB = b.sceneId || extractSceneIdFromNodeId(String(b.id)) || '__b__';
  const descA = buildArtistDuplicateDescriptor(a, sceneA);
  const descB = buildArtistDuplicateDescriptor(b, sceneB);
  if (!descA || !descB) return false;
  return descA.bareNoThe === descB.bareNoThe && areCountryIsosCompatible(descA.iso, descB.iso);
}

const resolveDuplicateNodeSceneId = (node: Node): string | null => {
  if (node.sceneId && typeof node.sceneId === 'string' && node.sceneId.trim()) {
    return node.sceneId.trim();
  }
  const fromId = extractSceneIdFromNodeId(String(node.id || ''));
  if (fromId) return fromId;
  if (typeof node.sceneIndex === 'number' && Number.isFinite(node.sceneIndex) && node.sceneIndex >= 0) {
    return `scene-${Math.floor(node.sceneIndex) + 1}`;
  }
  return null;
};

interface DuplicateGraphIndex {
  sceneIdsPresent: Set<string>;
  artistBuckets: Map<string, ArtistDuplicateDescriptor[]>;
  nodeSceneByLowerId: Map<string, string>;
  nodeIsArtistByLowerId: Map<string, boolean>;
  metadataNodesByScene: Map<string, string[]>;
}

const indexDuplicateGraphNodes = (nodes: Node[]): DuplicateGraphIndex => {
  const sceneIdsPresent = new Set<string>();
  const artistBuckets = new Map<string, ArtistDuplicateDescriptor[]>();
  const nodeSceneByLowerId = new Map<string, string>();
  const nodeIsArtistByLowerId = new Map<string, boolean>();
  const metadataNodesByScene = new Map<string, string[]>();

  for (const node of nodes) {
    if (!node || !node.id) continue;
    const sceneId = resolveDuplicateNodeSceneId(node);
    if (!sceneId) continue;
    sceneIdsPresent.add(sceneId);

    const lowerId = String(node.id).trim().toLowerCase();
    const isArtist = isArtistLikeDuplicateNode(node);
    nodeSceneByLowerId.set(lowerId, sceneId);
    nodeIsArtistByLowerId.set(lowerId, isArtist);

    if (isArtist) {
      const desc = buildArtistDuplicateDescriptor(node, sceneId);
      if (!desc) continue;
      const list = artistBuckets.get(desc.bareNoThe);
      if (list) list.push(desc);
      else artistBuckets.set(desc.bareNoThe, [desc]);
      continue;
    }

    const metaList = metadataNodesByScene.get(sceneId);
    if (metaList) metaList.push(lowerId);
    else metadataNodesByScene.set(sceneId, [lowerId]);
  }

  return {
    sceneIdsPresent,
    artistBuckets,
    nodeSceneByLowerId,
    nodeIsArtistByLowerId,
    metadataNodesByScene,
  };
};

const collectMetadataArtistsInScene = (
  links: Link[],
  nodeSceneByLowerId: Map<string, string>,
  nodeIsArtistByLowerId: Map<string, boolean>
): Map<string, Set<string>> => {
  const metadataArtistsInScene = new Map<string, Set<string>>();
  for (const link of Array.isArray(links) ? links : []) {
    if (!link || (link as any).isCrossSceneBridge) continue;
    const rawSource = (link as any).source;
    const rawTarget = (link as any).target;
    const sLower = String(typeof rawSource === 'object' && rawSource !== null ? rawSource.id : rawSource || '').trim().toLowerCase();
    const tLower = String(typeof rawTarget === 'object' && rawTarget !== null ? rawTarget.id : rawTarget || '').trim().toLowerCase();
    if (!sLower || !tLower || sLower === tLower) continue;

    const sScene = nodeSceneByLowerId.get(sLower);
    const tScene = nodeSceneByLowerId.get(tLower);
    if (!sScene || !tScene || sScene !== tScene) continue;

    const sIsArtist = nodeIsArtistByLowerId.get(sLower) ?? false;
    const tIsArtist = nodeIsArtistByLowerId.get(tLower) ?? false;
    if (sIsArtist && !tIsArtist) {
      const set = metadataArtistsInScene.get(tLower);
      if (set) set.add(sLower);
      else metadataArtistsInScene.set(tLower, new Set([sLower]));
    } else if (tIsArtist && !sIsArtist) {
      const set = metadataArtistsInScene.get(sLower);
      if (set) set.add(tLower);
      else metadataArtistsInScene.set(sLower, new Set([tLower]));
    }
  }
  return metadataArtistsInScene;
};

const cascadeOrphanedMetadataForScene = (
  dimmedArtistIds: Set<string>,
  sceneMetadata: string[] | undefined,
  metadataArtistsInScene: Map<string, Set<string>>,
  targetSet: Set<string>
): void => {
  if (dimmedArtistIds.size === 0 || !sceneMetadata || sceneMetadata.length === 0) return;
  for (const metaId of sceneMetadata) {
    const connectedArtists = metadataArtistsInScene.get(metaId);
    if (!connectedArtists || connectedArtists.size === 0) continue;
    let allConnectedArtistsAreDuplicates = true;
    for (const artistId of connectedArtists) {
      if (!dimmedArtistIds.has(artistId)) {
        allConnectedArtistsAreDuplicates = false;
        break;
      }
    }
    if (allConnectedArtistsAreDuplicates) {
      targetSet.add(metaId);
    }
  }
};

/**
 * Computes board-wide overlapping artists (Root Artist + Artist unified) per scene, plus
 * intra-scene orphaned metadata (Label, Genre, Origin, Founded) whose connected artists in
 * that scene are all dimmed duplicates. Surviving shared metadata connected to at least one
 * non-duplicate artist stays bright to preserve bridge discovery context.
 */
export function computeSceneDuplicateNodeMap(
  nodes: Node[],
  links: Link[] = []
): Map<string, SceneDuplicateEntry> {
  const duplicateMap = new Map<string, SceneDuplicateEntry>();
  if (!Array.isArray(nodes) || nodes.length === 0) return duplicateMap;

  const {
    sceneIdsPresent,
    artistBuckets,
    nodeSceneByLowerId,
    nodeIsArtistByLowerId,
    metadataNodesByScene,
  } = indexDuplicateGraphNodes(nodes);

  for (const sceneId of sceneIdsPresent) {
    duplicateMap.set(sceneId, {
      duplicateArtistIds: new Set<string>(),
      dimmedNodeIds: new Set<string>(),
    });
  }

  if (sceneIdsPresent.size < 2) {
    return duplicateMap;
  }

  for (const descriptors of artistBuckets.values()) {
    if (descriptors.length < 2) continue;
    for (let i = 0; i < descriptors.length; i++) {
      const a = descriptors[i];
      for (let j = i + 1; j < descriptors.length; j++) {
        const b = descriptors[j];
        if (a.sceneId === b.sceneId) continue;
        if (!areCountryIsosCompatible(a.iso, b.iso)) continue;
        const entryA = duplicateMap.get(a.sceneId);
        const entryB = duplicateMap.get(b.sceneId);
        entryA?.duplicateArtistIds.add(a.lowerId);
        entryA?.dimmedNodeIds.add(a.lowerId);
        entryB?.duplicateArtistIds.add(b.lowerId);
        entryB?.dimmedNodeIds.add(b.lowerId);
      }
    }
  }

  const metadataArtistsInScene = collectMetadataArtistsInScene(links, nodeSceneByLowerId, nodeIsArtistByLowerId);
  for (const [sceneId, entry] of duplicateMap.entries()) {
    cascadeOrphanedMetadataForScene(
      entry.duplicateArtistIds,
      metadataNodesByScene.get(sceneId),
      metadataArtistsInScene,
      entry.dimmedNodeIds
    );
  }

  return duplicateMap;
}

export interface LiveSceneDuplicateState {
  dimmedNodeIdsSet: Set<string>;
  effectivelyDimmedArtistCounts: Record<string, number>;
  activeDuplicateCounts: Record<string, number>;
  displayDuplicateCounts: Record<string, number>;
}

/**
 * Computes live active-duplicate counts and dimmed node IDs across currently visible scenes,
 * enforcing the sole-bright-copy guarantee (an artist copy is only dimmed when at least one
 * compatible bright copy remains visible in another un-dimmed scene) and cascading
 * intra-scene orphaned metadata strictly against effectively dimmed artists.
 */
export function computeLiveSceneDuplicateState(
  nodes: Node[],
  links: Link[] = [],
  dimmedSceneIds: Iterable<string> = [],
  dimmedDuplicateSceneIds: Iterable<string> = []
): LiveSceneDuplicateState {
  const dimmedNodeIdsSet = new Set<string>();
  const effectivelyDimmedArtistCounts: Record<string, number> = {};
  const activeDuplicateCounts: Record<string, number> = {};
  const displayDuplicateCounts: Record<string, number> = {};

  if (!Array.isArray(nodes) || nodes.length === 0) {
    return {
      dimmedNodeIdsSet,
      effectivelyDimmedArtistCounts,
      activeDuplicateCounts,
      displayDuplicateCounts,
    };
  }

  const dimmedSceneSet = new Set<string>();
  for (const sid of dimmedSceneIds) {
    if (typeof sid === 'string' && sid.trim()) dimmedSceneSet.add(sid.trim());
  }

  const dimmedDuplicateSceneList: string[] = [];
  const dimmedDuplicateSceneSet = new Set<string>();
  for (const sid of dimmedDuplicateSceneIds) {
    if (typeof sid === 'string' && sid.trim()) {
      const trimmed = sid.trim();
      if (!dimmedDuplicateSceneSet.has(trimmed)) {
        dimmedDuplicateSceneSet.add(trimmed);
        dimmedDuplicateSceneList.push(trimmed);
      }
    }
  }

  const {
    sceneIdsPresent,
    artistBuckets,
    nodeSceneByLowerId,
    nodeIsArtistByLowerId,
    metadataNodesByScene,
  } = indexDuplicateGraphNodes(nodes);

  const effectivelyDimmedArtistIdsByScene = new Map<string, Set<string>>();
  const activeDuplicateArtistIdsByScene = new Map<string, Set<string>>();
  for (const sceneId of sceneIdsPresent) {
    effectivelyDimmedArtistIdsByScene.set(sceneId, new Set<string>());
    activeDuplicateArtistIdsByScene.set(sceneId, new Set<string>());
  }

  const visibleSceneCount = Array.from(sceneIdsPresent).filter((sid) => !dimmedSceneSet.has(sid)).length;
  if (visibleSceneCount >= 2) {
    for (const descriptors of artistBuckets.values()) {
      const visibleDescriptors = descriptors.filter((d) => !dimmedSceneSet.has(d.sceneId));
      if (visibleDescriptors.length < 2) continue;

      const dimmedLowerIds = new Set<string>();

      // Pass 1: apply duplicate-dimming in order while always keeping >= 1 bright compatible copy.
      for (const targetScene of dimmedDuplicateSceneList) {
        if (dimmedSceneSet.has(targetScene)) continue;
        for (const u of visibleDescriptors) {
          if (u.sceneId !== targetScene || dimmedLowerIds.has(u.lowerId)) continue;
          const hasBrightCompatiblePeer = visibleDescriptors.some(
            (v) =>
              v.sceneId !== u.sceneId &&
              !dimmedLowerIds.has(v.lowerId) &&
              areCountryIsosCompatible(u.iso, v.iso)
          );
          if (hasBrightCompatiblePeer) {
            dimmedLowerIds.add(u.lowerId);
            effectivelyDimmedArtistIdsByScene.get(targetScene)?.add(u.lowerId);
            dimmedNodeIdsSet.add(u.lowerId);
          }
        }
      }

      // Pass 2: count live active overlaps among remaining bright copies in non-duplicate-dimmed scenes.
      for (const u of visibleDescriptors) {
        if (dimmedDuplicateSceneSet.has(u.sceneId) || dimmedLowerIds.has(u.lowerId)) continue;
        const hasOtherBrightPeer = visibleDescriptors.some(
          (v) =>
            v.sceneId !== u.sceneId &&
            !dimmedLowerIds.has(v.lowerId) &&
            areCountryIsosCompatible(u.iso, v.iso)
        );
        if (hasOtherBrightPeer) {
          activeDuplicateArtistIdsByScene.get(u.sceneId)?.add(u.lowerId);
        }
      }
    }

    const metadataArtistsInScene = collectMetadataArtistsInScene(links, nodeSceneByLowerId, nodeIsArtistByLowerId);
    for (const [sceneId, dimmedArtistIds] of effectivelyDimmedArtistIdsByScene.entries()) {
      cascadeOrphanedMetadataForScene(
        dimmedArtistIds,
        metadataNodesByScene.get(sceneId),
        metadataArtistsInScene,
        dimmedNodeIdsSet
      );
    }
  }

  for (const sceneId of sceneIdsPresent) {
    const effCount = effectivelyDimmedArtistIdsByScene.get(sceneId)?.size ?? 0;
    const activeCount = activeDuplicateArtistIdsByScene.get(sceneId)?.size ?? 0;
    effectivelyDimmedArtistCounts[sceneId] = effCount;
    activeDuplicateCounts[sceneId] = activeCount;
    if (dimmedSceneSet.has(sceneId)) {
      displayDuplicateCounts[sceneId] = 0;
    } else if (dimmedDuplicateSceneSet.has(sceneId)) {
      displayDuplicateCounts[sceneId] = effCount;
    } else {
      displayDuplicateCounts[sceneId] = activeCount;
    }
  }

  return {
    dimmedNodeIdsSet,
    effectivelyDimmedArtistCounts,
    activeDuplicateCounts,
    displayDuplicateCounts,
  };
}

/**
 * Builds a composite node-duplicate map across curated scenes (normalizing IDs with `scene-k::canonicalId`)
 * so Zine headers and ROOTS Bridge Scene cards share identical overlap detection.
 */
export function buildCompositeSceneDuplicateMap(scenes: ProjectScene[]): Map<string, SceneDuplicateEntry> {
  if (!Array.isArray(scenes) || scenes.length < 2) {
    return new Map<string, SceneDuplicateEntry>();
  }
  const compositeNodes: Node[] = [];
  scenes.forEach((sc, idx) => {
    const sid = sc?.sceneId || sc?.id || `scene-${idx + 1}`;
    for (const n of sc?.graphData?.nodes || []) {
      if (!n || !n.id) continue;
      const rawCanon = stripSceneNamespace(String(n.canonicalId || n.id || n.label || ''));
      if (!rawCanon) continue;
      compositeNodes.push({
        ...n,
        id: namespaceSceneNodeId(sid, rawCanon),
        canonicalId: rawCanon,
        sceneId: sid,
      });
    }
  });
  return computeSceneDuplicateNodeMap(compositeNodes, []);
}

export interface BridgeSceneArtistCounts {
  isStructuralBridge: boolean;
  totalArtistsCount: number;
  uniqueArtistsCount: number;
}

/**
 * Single source of truth for non-root artist totals and unique (non-overlapping) artist counts
 * on a scene, shared by Zine headers (`ARTISTS` / `UNIQUE ARTISTS`) and ROOTS Bridge Scene cards.
 */
export function computeBridgeSceneArtistCounts(params: {
  scene: ProjectScene;
  sceneKey: string;
  scenes: ProjectScene[];
  sceneDuplicateMap: Map<string, SceneDuplicateEntry>;
  extraSeedCandidates?: string[];
}): BridgeSceneArtistCounts {
  const { scene, sceneKey, scenes, sceneDuplicateMap, extraSeedCandidates = [] } = params;
  const isStructuralBridge = isCrossoverSceneOnBoard(scene, scenes);
  const rawSeeds = toSeedArtistsArray(scene.curatedSeedArtists || scene.seedArtists);
  const seedCandidates = [...rawSeeds, ...extraSeedCandidates];
  const sceneDupArtistIds = sceneDuplicateMap.get(sceneKey)?.duplicateArtistIds;
  const seenSceneArtists = new Set<string>();
  const seenUniqueBridgeArtists = new Set<string>();

  for (const n of scene.graphData?.nodes || []) {
    if (!n || n.type !== 'artist') continue;
    const rawCanon = stripSceneNamespace(n.canonicalId || n.id || n.label || '');
    if (
      n.isSeed ||
      (n as any).isRoot ||
      isCanonicalSeedMatch(rawCanon, seedCandidates) ||
      (n.label && isCanonicalSeedMatch(n.label, seedCandidates))
    ) {
      continue;
    }
    const artistKey = normalizeCanonicalEntityId(rawCanon) || rawCanon.toLowerCase();
    if (!artistKey) continue;
    seenSceneArtists.add(artistKey);
    const namespacedLower = namespaceSceneNodeId(sceneKey, rawCanon).toLowerCase();
    if (!sceneDupArtistIds?.has(namespacedLower)) {
      seenUniqueBridgeArtists.add(artistKey);
    }
  }

  return {
    isStructuralBridge,
    totalArtistsCount: seenSceneArtists.size,
    uniqueArtistsCount: seenUniqueBridgeArtists.size,
  };
}

const resolveDeduplicatedSceneSeeds = (scene: {
  curatedSeedArtists?: string;
  seedArtists?: string;
  seedIds?: string[];
  seedArtistIds?: string[];
}): string[] => {
  const raw = resolveSceneSeedList(scene);
  const unique: string[] = [];
  for (const seed of raw) {
    const trimmed = typeof seed === 'string' ? seed.trim() : '';
    if (!trimmed) continue;
    if (!isCanonicalSeedMatch(trimmed, unique)) {
      unique.push(trimmed);
    }
  }
  return unique;
};

/**
 * Deterministically identifies whether a curated scene is a structural Crossover scene
 * on a multi-scene board (>= 2 curated scenes), independent of customName:
 *   1. Multi-root (at least 2 distinct canonical roots, excluding standalone single-root scenes).
 *   2. Not a proper root-subset of another curated scene (protects multi-root anchor scenes).
 *   3. Bridges roots across >= 2 distinct sibling curated scenes, OR is a strict root superset
 *      of a sibling curated scene (covers 2-scene boards such as Scene A + Crossover(A, B)).
 */
export function isCrossoverSceneOnBoard(
  scene: ProjectScene,
  curatedScenes: ProjectScene[]
): boolean {
  if (!scene || !Array.isArray(curatedScenes)) return false;
  if (scene.isAutoBridge === true) {
    const completedCount = curatedScenes.filter((s) => isSceneCuratedOrCompleted(s)).length;
    if (completedCount >= 2) return true;
  }
  const curated = curatedScenes.filter((s) => (s?.graphData?.nodes?.length ?? 0) > 0);
  if (curated.length < 2) return false;

  const targetSeeds = resolveDeduplicatedSceneSeeds(scene);
  if (targetSeeds.length < 2) return false;

  const targetKey = scene.sceneId || scene.id || '';
  let matchedSiblingCount = 0;
  let isStrictSupersetOfSibling = false;

  for (const sibling of curated) {
    if (sibling === scene) continue;
    const siblingKey = sibling.sceneId || sibling.id || '';
    if (targetKey && siblingKey && siblingKey === targetKey) continue;

    const siblingSeeds = resolveDeduplicatedSceneSeeds(sibling);
    if (siblingSeeds.length === 0) continue;

    const isProperSubsetOfSibling =
      siblingSeeds.length > targetSeeds.length &&
      targetSeeds.every((seed) => isCanonicalSeedMatch(seed, siblingSeeds));
    if (isProperSubsetOfSibling) {
      return false;
    }

    const sharesAnyRoot = targetSeeds.some((seed) => isCanonicalSeedMatch(seed, siblingSeeds));
    if (sharesAnyRoot) {
      matchedSiblingCount += 1;
    }

    const isStrictSuperset =
      targetSeeds.length > siblingSeeds.length &&
      siblingSeeds.every((seed) => isCanonicalSeedMatch(seed, targetSeeds));
    if (isStrictSuperset) {
      isStrictSupersetOfSibling = true;
    }
  }

  return matchedSiblingCount >= 2 || isStrictSupersetOfSibling;
}

const DEFAULT_BRIDGE_PRICING_LABEL_RE = /^(?:bridge\s+scene|crossover)(?:\s+\d+)?$/i;

function hasAnyActiveSceneFiltersForPricing(filters: any): boolean {
  if (!filters || typeof filters !== 'object') return false;
  if (typeof filters.foundedAfter === 'number' && Number.isFinite(filters.foundedAfter)) return true;
  if (typeof filters.foundedBefore === 'number' && Number.isFinite(filters.foundedBefore)) return true;
  if (Array.isArray(filters.includeOrigins) && filters.includeOrigins.some((v: any) => typeof v === 'string' && v.trim().length > 0)) return true;
  if (Array.isArray(filters.excludeOrigins) && filters.excludeOrigins.some((v: any) => typeof v === 'string' && v.trim().length > 0)) return true;
  if (Array.isArray(filters.includeGenres) && filters.includeGenres.some((v: any) => typeof v === 'string' && v.trim().length > 0)) return true;
  if (Array.isArray(filters.anchorLabels) && filters.anchorLabels.some((v: any) => typeof v === 'string' && v.trim().length > 0)) return true;
  return false;
}

function resolvePricingSceneSeeds(scene: ProjectScene): string[] {
  const isCurated = Boolean(scene.curatedSeedArtists?.trim()) || (scene.graphData?.nodes?.length ?? 0) > 0;
  const raw = isCurated
    ? resolveSceneSeedList(scene)
    : (() => {
        const draftSeeds = toSeedArtistsArray(scene.seedArtists);
        return draftSeeds.length > 0 ? draftSeeds : resolveSceneSeedList(scene);
      })();
  const unique: string[] = [];
  for (const seed of raw) {
    const trimmed = typeof seed === 'string' ? seed.trim() : '';
    if (!trimmed) continue;
    if (!isCanonicalSeedMatch(trimmed, unique)) {
      unique.push(trimmed);
    }
  }
  return unique;
}

/**
 * Authoritative Auto-Bridge Scene pricing classifier shared by frontend and Cloud Functions
 * (bundled auto-bridges bill 0T when paired with a paid non-bridge scene; standalone auto-bridges bill 5T):
 * 1. Zero active Discovery Anchors (filtered scenes always stay 10T).
 * 2. Default bridge/crossover label (custom-authored multi-root scenes stay 10T).
 * 3. Board has >= 2 scenes and this scene has >= 2 unique roots touching >= 2 distinct siblings
 *    (and is not a proper subset of a sibling scene).
 * 4. Every root in this scene belongs to at least one sibling scene (anti-spoof guard).
 */
export function isAutoBridgeSceneForPricing(
  scene: ProjectScene | null | undefined,
  allScenes: ProjectScene[]
): boolean {
  if (!scene || !Array.isArray(allScenes) || allScenes.length < 2) return false;
  if (hasAnyActiveSceneFiltersForPricing(scene.discoveryFilters)) return false;

  const targetSeeds = resolvePricingSceneSeeds(scene);
  if (targetSeeds.length < 2) return false;

  const targetKey = scene.sceneId || scene.id || '';

  // Explicit isAutoBridge path (post-curation Zine rename safe):
  // Bypasses ONLY the DEFAULT_BRIDGE_PRICING_LABEL_RE label check while STILL enforcing
  // strict flanked position, non-empty disjoint flanking neighbors, and exact subset of flanking roots
  // so a crafted payload can never spoof a 10T custom scene as a 0T bridge.
  if (scene.isAutoBridge === true) {
    const scenePos = allScenes.findIndex(
      (s) => s === scene || Boolean(targetKey && (s?.sceneId || s?.id || '') === targetKey)
    );
    if (scenePos <= 0 || scenePos >= allScenes.length - 1) return false;

    const leftSeeds = resolvePricingSceneSeeds(allScenes[scenePos - 1]);
    const rightSeeds = resolvePricingSceneSeeds(allScenes[scenePos + 1]);
    if (leftSeeds.length === 0 || rightSeeds.length === 0) return false;

    // Flanking neighbors must be disjoint
    const areDisjoint = !leftSeeds.some((ls) => isCanonicalSeedMatch(ls, rightSeeds));
    if (!areDisjoint) return false;

    // Must not be a proper subset of either neighbor
    const isProperSubsetOfLeft =
      leftSeeds.length > targetSeeds.length &&
      targetSeeds.every((seed) => isCanonicalSeedMatch(seed, leftSeeds));
    const isProperSubsetOfRight =
      rightSeeds.length > targetSeeds.length &&
      targetSeeds.every((seed) => isCanonicalSeedMatch(seed, rightSeeds));
    if (isProperSubsetOfLeft || isProperSubsetOfRight) return false;

    // Must touch both flanking neighbors, and every root must belong to left or right
    const touchesLeft = targetSeeds.some((seed) => isCanonicalSeedMatch(seed, leftSeeds));
    const touchesRight = targetSeeds.some((seed) => isCanonicalSeedMatch(seed, rightSeeds));
    const flankingSeeds = [...leftSeeds, ...rightSeeds];
    return (
      touchesLeft &&
      touchesRight &&
      targetSeeds.every((seed) => isCanonicalSeedMatch(seed, flankingSeeds))
    );
  }

  // Legacy path (saved projects without isAutoBridge): requires default bridge/crossover label
  const explicitCustom = typeof scene.customName === 'string' ? scene.customName.trim() : '';
  const fallbackTitle = typeof scene.title === 'string' ? scene.title.trim() : '';
  const fallbackName = typeof scene.name === 'string' ? scene.name.trim() : '';
  const labelToCheck = explicitCustom || fallbackTitle || fallbackName;
  if (!DEFAULT_BRIDGE_PRICING_LABEL_RE.test(labelToCheck)) return false;

  let matchedSiblingCount = 0;
  const allSiblingSeeds: string[] = [];

  for (const sibling of allScenes) {
    if (!sibling || sibling === scene) continue;
    const siblingKey = sibling.sceneId || sibling.id || '';
    if (targetKey && siblingKey && siblingKey === targetKey) continue;

    const siblingSeeds = resolvePricingSceneSeeds(sibling);
    if (siblingSeeds.length === 0) continue;

    const isProperSubsetOfSibling =
      siblingSeeds.length > targetSeeds.length &&
      targetSeeds.every((seed) => isCanonicalSeedMatch(seed, siblingSeeds));
    if (isProperSubsetOfSibling) {
      return false;
    }

    if (targetSeeds.some((seed) => isCanonicalSeedMatch(seed, siblingSeeds))) {
      matchedSiblingCount += 1;
    }
    for (const sSeed of siblingSeeds) {
      allSiblingSeeds.push(sSeed);
    }
  }

  return (
    matchedSiblingCount >= 2 &&
    targetSeeds.every((seed) => isCanonicalSeedMatch(seed, allSiblingSeeds))
  );
}

export interface BatchScenePricingResult {
  totalCost: number;
  hasPaidNonBridgeScene: boolean;
  bundledAutoBridgeCount: number;
  standaloneAutoBridgeCount: number;
  paidSceneCount: number;
}

/**
 * Single source of truth batch pricer shared by frontend, Box 4 remove recovery,
 * executeCurationPipeline, computeUncompletedScenesRefundCost, and Discovery Ledger:
 * - Bundled unfiltered auto-injected Bridge Scenes bill 0T when at least one paid non-bridge scene
 *   is in the batch (or when forceBundledBridgePricing is true for refund evaluation).
 * - Standalone unfiltered auto-injected Bridge Scenes bill 5T (anti-abuse guard).
 * - Custom multi-root, spoofed, or filtered scenes bill 10T.
 * - Unfiltered single-root scenes bill 5T.
 */
export function computeBatchScenesTokenCost(params: {
  batchScenes: ProjectScene[];
  allBoardScenes: ProjectScene[];
  forceBundledBridgePricing?: boolean;
  hasActiveFilters?: (scene: ProjectScene) => boolean;
}): BatchScenePricingResult {
  const batchScenes = Array.isArray(params.batchScenes) ? params.batchScenes : [];
  const allBoardScenes = Array.isArray(params.allBoardScenes) ? params.allBoardScenes : [];
  const classified = batchScenes.map((sc) => {
    const scSeeds = toSeedArtistsArray(sc?.seedArtists);
    const scHasFilters = params.hasActiveFilters
      ? params.hasActiveFilters(sc)
      : hasAnyActiveSceneFiltersForPricing(sc?.discoveryFilters);
    const scIsAutoBridge = !scHasFilters && isAutoBridgeSceneForPricing(sc, allBoardScenes);
    return {
      seedCount: Math.max(1, scSeeds.length),
      scHasFilters,
      scIsAutoBridge,
    };
  });

  const hasPaidNonBridgeScene =
    Boolean(params.forceBundledBridgePricing) || classified.some((c) => !c.scIsAutoBridge);

  let totalCost = 0;
  let bundledAutoBridgeCount = 0;
  let standaloneAutoBridgeCount = 0;
  let paidSceneCount = 0;

  for (const c of classified) {
    totalCost += computeBaseProjectTokenCost(
      c.seedCount,
      c.scHasFilters,
      c.scIsAutoBridge,
      hasPaidNonBridgeScene
    );
    if (c.scIsAutoBridge) {
      if (hasPaidNonBridgeScene) {
        bundledAutoBridgeCount += 1;
      } else {
        standaloneAutoBridgeCount += 1;
      }
    } else {
      paidSceneCount += 1;
    }
  }

  return {
    totalCost,
    hasPaidNonBridgeScene,
    bundledAutoBridgeCount,
    standaloneAutoBridgeCount,
    paidSceneCount,
  };
}

/**
 * Returns the canonical scene keys of curated Crossover scenes that should have
 * duplicate-dimming activated by default on board load (strictly gated on duplicateCount > 0).
 */
export function computeDefaultDimmedCrossoverSceneIds(
  scenes: ProjectScene[],
  sceneDuplicateMap: Map<string, SceneDuplicateEntry>
): string[] {
  if (!Array.isArray(scenes) || scenes.length < 2) return [];
  const curatedEntries = scenes
    .map((scene, idx) => ({
      scene,
      sceneKey: scene.sceneId || scene.id || `scene-${idx + 1}`,
    }))
    .filter(({ scene }) => (scene?.graphData?.nodes?.length ?? 0) > 0);

  if (curatedEntries.length < 2) return [];

  const curatedScenes = curatedEntries.map(({ scene }) => scene);
  return curatedEntries
    .filter(
      ({ scene, sceneKey }) =>
        (sceneDuplicateMap.get(sceneKey)?.duplicateArtistIds.size ?? 0) > 0 &&
        isCrossoverSceneOnBoard(scene, curatedScenes)
    )
    .map(({ sceneKey }) => sceneKey);
}

export interface ResolveBookendCoverUrlsParams {
  scenes?: ProjectScene[] | string | null;
  seedArtists?: string | null;
  seedArtistIds?: string[] | null;
  seedImageUrls?: (string | null)[] | null;
  seedImageUrl?: string | null;
  detailsCache?: string | Map<string, any> | [string, any][] | Record<string, any> | null;
  graphData?: any;
}

/**
 * Resolves cover artwork URLs for Crate cards and OG cards using the strict Bookend Artwork Rule:
 * - Single-scene (<= 1 core scene): Root 1 (if single-root) or Root 1 + Root 2 (if multi-root).
 *   Never hunts past index 1 for Root 3+.
 * - Multi-scene (>= 2 core scenes, excluding Bridge Scenes and empty 0-root drafts):
 *   First core scene's Root 1 + Last core scene's Root 1.
 * - Strictly no substitute root/scene fallback if a bookend image is missing.
 * - Deduplicates only when both resolved bookend URLs are literally identical.
 */
export function resolveProjectBookendCoverUrls(params: ResolveBookendCoverUrlsParams): string[] {
  const {
    scenes,
    seedArtists,
    seedArtistIds,
    seedImageUrls,
    seedImageUrl,
    detailsCache,
    graphData,
  } = params || {};

  const sanitizeArtworkUrl = (raw: unknown): string | null => {
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!trimmed || trimmed === 'not-found') return null;
    return trimmed;
  };

  const finalizeCoverUrls = (urls: (string | null)[]): string[] => {
    const valid = urls.filter((u): u is string => Boolean(u));
    if (valid.length >= 2 && valid[0] === valid[1]) {
      return [valid[0]];
    }
    return valid.slice(0, 2);
  };

  const parsedScenes: ProjectScene[] =
    typeof scenes === 'string' ? parseProjectScenes(scenes) : Array.isArray(scenes) ? scenes : [];
  const sortedScenes = [...parsedScenes]
    .map((scene, idx) => ({
      scene,
      sortIdx:
        typeof scene?.sceneIndex === 'number' && Number.isFinite(scene.sceneIndex)
          ? scene.sceneIndex
          : idx,
      origIdx: idx,
    }))
    .sort((a, b) => a.sortIdx - b.sortIdx || a.origIdx - b.origIdx)
    .map((entry) => entry.scene);

  const hasSceneRoots = (scene: ProjectScene | null | undefined): boolean => {
    if (!scene) return false;
    if (toSeedArtistsArray(scene.curatedSeedArtists || scene.seedArtists).length > 0) return true;
    if (Array.isArray(scene.seedIds) && scene.seedIds.some((id) => Boolean(String(id || '').trim()))) {
      return true;
    }
    if (Array.isArray(scene.seedArtistIds) && scene.seedArtistIds.some((id) => Boolean(String(id || '').trim()))) {
      return true;
    }
    return false;
  };

  const isBridgeScene = (scene: ProjectScene | null | undefined): boolean => {
    if (!scene) return false;
    if (scene.isAutoBridge === true || (scene as any).isBridgeScene === true) return true;
    return isCrossoverSceneOnBoard(scene, sortedScenes);
  };

  const coreScenes = sortedScenes.filter((scene) => scene && !isBridgeScene(scene) && hasSceneRoots(scene));

  // Lazy cache map so /crates stays O(1) when frozen seedImageUrls already align.
  let cacheMapResolved = false;
  let cacheMap: Map<string, any> | null = null;
  const getCacheMap = (): Map<string, any> | null => {
    if (cacheMapResolved) return cacheMap;
    cacheMapResolved = true;
    if (!detailsCache) {
      cacheMap = null;
    } else if (Array.isArray(detailsCache)) {
      cacheMap = new Map(detailsCache);
    } else {
      cacheMap = parseCacheMapHelper(detailsCache);
    }
    return cacheMap;
  };

  let parsedTopGraphNodes: any[] | null = null;
  const getGraphNodes = (rawGraph: any): any[] => {
    if (!rawGraph) return [];
    if (typeof rawGraph === 'string') {
      try {
        const parsed = JSON.parse(rawGraph);
        return Array.isArray(parsed?.nodes) ? parsed.nodes : [];
      } catch {
        return [];
      }
    }
    return Array.isArray(rawGraph?.nodes) ? rawGraph.nodes : [];
  };

  const getTopGraphNodes = (): any[] => {
    if (parsedTopGraphNodes === null) {
      parsedTopGraphNodes = getGraphNodes(graphData);
    }
    return parsedTopGraphNodes;
  };

  const flatSeedNames = toSeedArtistsArray(seedArtists);
  const flatSeedIds = Array.isArray(seedArtistIds)
    ? seedArtistIds.map((id) => stripSceneNamespace(String(id || '')).trim())
    : [];
  const hasAlignedSeedIds =
    Array.isArray(seedImageUrls) &&
    flatSeedIds.length > 0 &&
    seedImageUrls.length === flatSeedIds.length;
  const hasAlignedSeedNames =
    Array.isArray(seedImageUrls) &&
    flatSeedNames.length > 0 &&
    seedImageUrls.length === flatSeedNames.length;

  const extractSceneRootAt = (
    scene: ProjectScene,
    rootIndex: number
  ): { name: string; canonicalId: string } | null => {
    const names = toSeedArtistsArray(scene.curatedSeedArtists || scene.seedArtists);
    const rawIds =
      Array.isArray(scene.seedIds) && scene.seedIds.length > 0
        ? scene.seedIds
        : Array.isArray(scene.seedArtistIds)
          ? scene.seedArtistIds
          : [];
    const ids = rawIds.map((s) => stripSceneNamespace(String(s || '')).trim()).filter(Boolean);
    if (rootIndex >= names.length && rootIndex >= ids.length) return null;

    const name = names[rootIndex] || ids[rootIndex] || '';
    let canonicalId = '';
    if (ids[rootIndex] && (!names[rootIndex] || isCanonicalSeedMatch(ids[rootIndex], [names[rootIndex]]))) {
      canonicalId = ids[rootIndex];
    } else if (names[rootIndex]) {
      canonicalId = ids.find((id) => isCanonicalSeedMatch(id, [names[rootIndex]])) || '';
    }
    return { name, canonicalId };
  };

  const findEntryImageInCache = (root: { name: string; canonicalId: string }): string | null => {
    const map = getCacheMap();
    if (!map || map.size === 0) return null;

    const normCanonical = root.canonicalId ? normalizeCanonicalEntityId(root.canonicalId) : '';
    const normName = root.name ? normalizeCanonicalEntityId(root.name) : '';
    const bareName = normName ? normalizeCanonicalEntityId(stripCountrySlug(normName)) : '';
    const targetIso = extractTrailingCountryIso(root.canonicalId || root.name);

    const extractEntryUrl = (entry: any): string | null =>
      sanitizeArtworkUrl(entry?.imageUrl || entry?.details?.imageUrl);

    if (normCanonical) {
      const exactCanonical = map.get(normCanonical) || map.get(root.canonicalId.toLowerCase());
      if (exactCanonical) {
        const url = extractEntryUrl(exactCanonical);
        if (url) return url;
      }
    }

    if (normName) {
      const directKeys = [normName, root.name.toLowerCase(), bareName].filter(Boolean);
      for (const key of directKeys) {
        const keyIso = extractTrailingCountryIso(key);
        if (targetIso && keyIso && !areCountryIsosCompatible(targetIso, keyIso)) continue;
        const entry = map.get(key);
        if (entry) {
          const url = extractEntryUrl(entry);
          if (url) return url;
        }
      }
    }

    const bareTarget = bareName || (normCanonical ? normalizeCanonicalEntityId(stripCountrySlug(normCanonical)) : '');
    if (bareTarget) {
      for (const [rawKey, entry] of map.entries()) {
        const kStr = stripSceneNamespace(String(rawKey || '')).trim();
        const kNorm = normalizeCanonicalEntityId(kStr);
        if (!kNorm) continue;
        const kIso = extractTrailingCountryIso(kStr);
        if (targetIso && kIso && !areCountryIsosCompatible(targetIso, kIso)) continue;
        const kBare = normalizeCanonicalEntityId(stripCountrySlug(kNorm));
        if (
          (normCanonical && (kNorm === normCanonical || kNorm.startsWith(`${normCanonical}-`))) ||
          kBare === bareTarget ||
          kNorm.startsWith(`${bareTarget}-`)
        ) {
          const url = extractEntryUrl(entry);
          if (url) return url;
        }
      }
    }

    return null;
  };

  const findImageInGraphNodes = (
    nodes: any[],
    root: { name: string; canonicalId: string }
  ): string | null => {
    if (!Array.isArray(nodes) || nodes.length === 0) return null;
    const normCanonical = root.canonicalId ? normalizeCanonicalEntityId(root.canonicalId) : '';
    const targetIso = extractTrailingCountryIso(root.canonicalId || root.name);
    const matchTarget = root.canonicalId || root.name;

    const match = nodes.find((fn: any) => {
      if (!fn) return false;
      const fnRawId = stripSceneNamespace(String(fn.canonicalId || fn.id || '')).trim();
      const fnNormId = normalizeCanonicalEntityId(fnRawId);
      const fnIso = extractTrailingCountryIso(fnRawId);
      if (targetIso && fnIso && !areCountryIsosCompatible(targetIso, fnIso)) {
        return false;
      }
      if (normCanonical && fnNormId === normCanonical) {
        return true;
      }
      if (matchTarget && fnRawId && isCanonicalSeedMatch(fnRawId, [matchTarget])) {
        return true;
      }
      if (root.name && fn.label && isCanonicalSeedMatch(String(fn.label), [root.name])) {
        return true;
      }
      return false;
    });
    return match ? sanitizeArtworkUrl(match.imageUrl) : null;
  };

  const resolveExactRootUrl = (
    root: { name: string; canonicalId: string },
    opts: { fromEnd: boolean; isLeftPrimary: boolean; targetScene?: ProjectScene }
  ): string | null => {
    const normCanonical = root.canonicalId ? normalizeCanonicalEntityId(root.canonicalId) : '';
    let matchedAlignedCanonicalSlot = false;
    let matchedAlignedNameSlot = false;

    // Priority 1: O(1) aligned seedArtistIds <-> seedImageUrls lookup
    if (hasAlignedSeedIds && normCanonical && Array.isArray(seedImageUrls)) {
      const start = opts.fromEnd ? flatSeedIds.length - 1 : 0;
      const end = opts.fromEnd ? -1 : flatSeedIds.length;
      const step = opts.fromEnd ? -1 : 1;
      for (let i = start; i !== end; i += step) {
        if (normalizeCanonicalEntityId(flatSeedIds[i]) === normCanonical) {
          matchedAlignedCanonicalSlot = true;
          const url = sanitizeArtworkUrl(seedImageUrls[i]);
          if (url) return url;
          break;
        }
      }
    }

    // Priority 2: Exact detailsCache lookup (immune to homonym name deduplication)
    const cacheUrl = findEntryImageInCache(root);
    if (cacheUrl) return cacheUrl;

    // Priority 3: Aligned flat seedArtists <-> seedImageUrls lookup (right-to-left scan for right bookend)
    if (!matchedAlignedCanonicalSlot && hasAlignedSeedNames && Array.isArray(seedImageUrls)) {
      const start = opts.fromEnd ? flatSeedNames.length - 1 : 0;
      const end = opts.fromEnd ? -1 : flatSeedNames.length;
      const step = opts.fromEnd ? -1 : 1;
      for (let i = start; i !== end; i += step) {
        const candidateName = flatSeedNames[i];
        const isMatch =
          (root.canonicalId && isCanonicalSeedMatch(candidateName, [root.canonicalId])) ||
          (root.name && isCanonicalSeedMatch(candidateName, [root.name]));
        if (isMatch) {
          matchedAlignedNameSlot = true;
          const url = sanitizeArtworkUrl(seedImageUrls[i]);
          if (url) return url;
          break;
        }
      }
    }

    // Priority 4: Exact-root graphData node lookup (scene graph first, then top-level)
    if (opts.targetScene?.graphData) {
      const sceneNodeUrl = findImageInGraphNodes(getGraphNodes(opts.targetScene.graphData), root);
      if (sceneNodeUrl) return sceneNodeUrl;
    }
    const topNodeUrl = findImageInGraphNodes(getTopGraphNodes(), root);
    if (topNodeUrl) return topNodeUrl;

    // Priority 5: Legacy seedImageUrl (left bookend only, and ONLY when no aligned seedImageUrls slot existed for it;
    // prevents substituting Root 2's URL stored in top-level seedImageUrl when Root 1 is explicitly null/'not-found')
    if (opts.isLeftPrimary && !matchedAlignedCanonicalSlot && !matchedAlignedNameSlot) {
      const legacyUrl = sanitizeArtworkUrl(seedImageUrl);
      if (legacyUrl) return legacyUrl;
    }

    return null;
  };

  // Branch A: Multi-scene (2+ core scenes) -> First core scene Root 1 + Last core scene Root 1
  if (coreScenes.length >= 2) {
    const firstCore = coreScenes[0];
    const lastCore = coreScenes[coreScenes.length - 1];
    const leftRoot = extractSceneRootAt(firstCore, 0);
    const rightRoot = extractSceneRootAt(lastCore, 0);

    const leftUrl = leftRoot
      ? resolveExactRootUrl(leftRoot, { fromEnd: false, isLeftPrimary: true, targetScene: firstCore })
      : null;
    const rightUrl = rightRoot
      ? resolveExactRootUrl(rightRoot, { fromEnd: true, isLeftPrimary: false, targetScene: lastCore })
      : null;

    return finalizeCoverUrls([leftUrl, rightUrl]);
  }

  // Branch B: Single-scene (<= 1 core scene) -> Root 1 (and Root 2 if multi-root); never hunt Root 3+
  if (Array.isArray(seedImageUrls) && seedImageUrls.length > 0) {
    const slot0 = sanitizeArtworkUrl(seedImageUrls[0]);
    const slot1 = seedImageUrls.length >= 2 ? sanitizeArtworkUrl(seedImageUrls[1]) : null;
    if (slot0 || slot1) {
      return finalizeCoverUrls([slot0, slot1]);
    }
  }

  const singleScene = coreScenes[0];
  const singleRoots: { name: string; canonicalId: string }[] = [];
  if (singleScene) {
    const r0 = extractSceneRootAt(singleScene, 0);
    const r1 = extractSceneRootAt(singleScene, 1);
    if (r0) singleRoots.push(r0);
    if (r1) singleRoots.push(r1);
  } else {
    flatSeedNames.slice(0, 2).forEach((name, idx) => {
      singleRoots.push({ name, canonicalId: flatSeedIds[idx] || '' });
    });
  }

  if (singleRoots.length === 0) {
    const legacyOnly = sanitizeArtworkUrl(seedImageUrl);
    return legacyOnly ? [legacyOnly] : [];
  }

  const resolvedSingle = singleRoots.map((root, idx) =>
    resolveExactRootUrl(root, {
      fromEnd: false,
      isLeftPrimary: idx === 0,
      targetScene: singleScene,
    })
  );
  return finalizeCoverUrls(resolvedSingle);
}
