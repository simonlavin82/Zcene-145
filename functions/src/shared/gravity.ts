/**
 * V49.0 Gravity: Shared Pure Math Module (Lineage + Sound)
 *
 * Strictly pure and dependency-free so it compiles identically in both the browser
 * bundle and Firebase Cloud Functions (`functions/src/shared/gravity.ts`) with zero
 * circular imports.
 */

export type SonicDnaAxis =
  | 'aggression'
  | 'atmosphere'
  | 'melody'
  | 'experimentation'
  | 'electronic'
  | 'drive';

export const SONIC_DNA_AXES: readonly SonicDnaAxis[] = [
  'aggression',
  'atmosphere',
  'melody',
  'experimentation',
  'electronic',
  'drive',
] as const;

export type SonicDna = Record<SonicDnaAxis, number>;

export type SoundDotCount = 1 | 2 | 3 | 4 | 5;
export type SoundProximityLabel =
  | 'Sonic Twin'
  | 'Close DNA'
  | 'Shared Pulse'
  | 'Distant Echo'
  | 'Sonic Contrast';

export interface SoundSimilarityResult {
  dots: SoundDotCount;
  rmsDiff: number;
  similarity: number;
  label: SoundProximityLabel;
}

export type LineageDotCount = 0 | 1 | 2 | 3 | 4 | 5;
export type LineageProximityLabel =
  | 'Inner Circle'
  | 'Close Peer'
  | 'Scene Peer'
  | 'Outer Orbit'
  | 'Far Edge'
  | 'Unlinked';

export interface LineageProximityResult {
  dots: LineageDotCount;
  strength: number;
  hops: number | null;
  viaCrossover: boolean;
  label: LineageProximityLabel;
}

export const LINEAGE_HOP_DECAY = 0.78;
export const LINEAGE_IDENTITY_BRIDGE_MULTIPLIER = 1.0;
export const LINEAGE_SONIC_BRIDGE_MULTIPLIER = 0.8;

/**
 * Minimal structural node shape compatible with `types.ts` `Node` without importing `../types`.
 */
export interface GravityGraphNode {
  id: string;
  canonicalId?: string;
  sceneId?: string;
  sceneIndex?: number;
  isSceneSeed?: boolean;
  isSeed?: boolean;
  label?: string;
  type: 'artist' | 'genre' | 'label' | 'country' | 'founded' | string;
}

/**
 * Minimal structural link shape compatible with `types.ts` `Link` (pre- or post-D3 hydration).
 */
export interface GravityGraphLink {
  source: string | { id?: string; canonicalId?: string };
  target: string | { id?: string; canonicalId?: string };
  weight?: number;
  sceneId?: string;
  isCrossSceneBridge?: boolean;
  bridgeType?: 'identity' | 'sonic_lineage' | string;
  sourceSceneId?: string;
  targetSceneId?: string;
  sourceNodeId?: string;
  targetNodeId?: string;
}

/**
 * Minimal structural cross-scene bridge shape compatible with `types.ts` `CrossSceneLink`.
 */
export interface GravityCrossSceneLink {
  source?: string;
  target?: string;
  sourceSceneId?: string;
  targetSceneId?: string;
  sourceNodeId?: string;
  targetNodeId?: string;
  sourceCanonicalId?: string;
  targetCanonicalId?: string;
  bridgeType: 'identity' | 'sonic_lineage' | string;
  weight?: number;
}

/**
 * Minimal structural scene shape compatible with `types.ts` `ProjectScene`.
 */
export interface GravitySceneInput {
  sceneId?: string;
  id?: string;
  sceneIndex?: number;
  seedArtists?: string | string[];
  seedIds?: string[];
  seedArtistIds?: string[];
  graphData?: {
    nodes?: GravityGraphNode[];
    links?: GravityGraphLink[];
  } | null;
}

export interface GravityTargetRoot {
  canonicalId: string;
  displayName: string;
  sceneIds: string[];
  primarySceneId: string;
  primarySceneIndex: number;
  nodeIds: string[];
}

export interface RankedGravityTargetRoot extends GravityTargetRoot {
  isActiveSceneRoot: boolean;
  lineage: LineageProximityResult;
}

export interface ComputeLineageProximityParams {
  artistId: string;
  targetRootId: string;
  nodes: readonly GravityGraphNode[];
  links: readonly GravityGraphLink[];
  crossSceneLinks?: readonly GravityCrossSceneLink[] | null;
  /** Optional scene filter when strictly scoping traversal to one or more scenes. */
  restrictToSceneIds?: readonly string[] | null;
}

export interface CollectProjectGravityRootsParams {
  nodes?: readonly GravityGraphNode[] | null;
  scenes?: readonly GravitySceneInput[] | null;
  seedArtists?: string | readonly string[] | null;
}

export interface ResolveGravityTargetRootsParams {
  artistId: string;
  activeSceneId?: string | null;
  nodes: readonly GravityGraphNode[];
  links: readonly GravityGraphLink[];
  crossSceneLinks?: readonly GravityCrossSceneLink[] | null;
  scenes?: readonly GravitySceneInput[] | null;
  seedArtists?: string | readonly string[] | null;
  /** Optional scene filter (e.g. active scene(s) for Map Snippets). */
  restrictToSceneIds?: readonly string[] | null;
  /** Defaults to true so root cards never compare against themselves. */
  excludeSelf?: boolean;
}

// --- Pure Internal ID Normalization Helpers ---

const SCENE_PREFIX_RE = /^(?:scene-\d+(?:::|-))+/i;
const SCENE_EXTRACT_RE = /^(scene-\d+)(?:::|-)/i;
const TRAILING_ISO_RE = /-([a-z]{2})$/;

function stripScenePrefix(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw.replace(SCENE_PREFIX_RE, '').trim();
}

function extractSceneId(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const match = raw.match(SCENE_EXTRACT_RE);
  return match ? match[1].toLowerCase() : null;
}

function normalizeEntitySlug(raw: string): string {
  const stripped = stripScenePrefix(raw);
  return stripped
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function extractTrailingIso(slug: string): string | null {
  const match = slug.match(TRAILING_ISO_RE);
  return match ? match[1] : null;
}

function stripTrailingIso(slug: string): string {
  return slug.replace(TRAILING_ISO_RE, '');
}

function areCanonicalIdsCompatible(a: string, b: string): boolean {
  const normA = normalizeEntitySlug(a);
  const normB = normalizeEntitySlug(b);
  if (!normA || !normB) return false;
  if (normA === normB) return true;

  // Match bare slug against its country-suffixed counterpart (e.g. "end-it" <-> "end-it-us")
  // without false-failing when the bare band name itself ends in a 2-letter word ("-it", "-in", "-no").
  const isoA = extractTrailingIso(normA);
  const isoB = extractTrailingIso(normB);
  const bareA = isoA ? stripTrailingIso(normA) : normA;
  const bareB = isoB ? stripTrailingIso(normB) : normB;

  if (isoA && bareA && bareA === normB) return true;
  if (isoB && bareB && bareB === normA) return true;

  // Two distinct trailing country suffixes on the same bare slug (e.g. "oasis-gb" vs "oasis-us")
  // are distinct homonym artists and must never conflate.
  return false;
}

function parseSeedList(raw?: string | readonly string[] | null): string[] {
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

function titleCaseSlug(slug: string): string {
  const bare = stripTrailingIso(normalizeEntitySlug(slug));
  if (!bare) return slug;
  return bare
    .split('-')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function extractEndpointId(endpoint: string | { id?: string } | undefined | null): string {
  if (!endpoint) return '';
  if (typeof endpoint === 'string') return endpoint.trim();
  return typeof endpoint.id === 'string' ? endpoint.id.trim() : '';
}

function clampWeight(weight: unknown, fallback: number): number {
  if (typeof weight !== 'number' || !Number.isFinite(weight)) {
    return fallback;
  }
  return Math.min(1.0, Math.max(0.1, weight));
}

// --- Public Sonic DNA Sanitization & Sound Similarity ---

/**
 * Validates all 6 `SonicDna` axes, rounding and clamping each finite numeric value
 * to an integer in `1..10`. Returns `undefined` if any axis is missing, non-numeric,
 * NaN, or infinite.
 */
export function sanitizeSonicDna(raw: unknown): SonicDna | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return undefined;
  }
  const source = raw as Record<string, unknown>;
  const cleaned = {} as SonicDna;

  for (const axis of SONIC_DNA_AXES) {
    const value = source[axis];
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      return undefined;
    }
    cleaned[axis] = Math.min(10, Math.max(1, Math.round(value)));
  }

  return cleaned;
}

/**
 * Computes normalized RMS acoustic similarity between two `SonicDna` vectors.
 * Returns `null` when either artist lacks a complete, valid 6-axis vector.
 */
export function computeSoundSimilarity(
  a?: unknown,
  b?: unknown
): SoundSimilarityResult | null {
  const dnaA = sanitizeSonicDna(a);
  const dnaB = sanitizeSonicDna(b);
  if (!dnaA || !dnaB) {
    return null;
  }

  let sumSq = 0;
  for (const axis of SONIC_DNA_AXES) {
    const delta = dnaA[axis] - dnaB[axis];
    sumSq += delta * delta;
  }

  const rmsDiff = Math.sqrt(sumSq / SONIC_DNA_AXES.length);
  const similarity = Math.max(0, Math.min(1, 1 - rmsDiff / 9));

  let dots: SoundDotCount;
  let label: SoundProximityLabel;

  if (rmsDiff <= 1.1) {
    dots = 5;
    label = 'Sonic Twin';
  } else if (rmsDiff <= 2.25) {
    dots = 4;
    label = 'Close DNA';
  } else if (rmsDiff <= 3.3) {
    dots = 3;
    label = 'Shared Pulse';
  } else if (rmsDiff <= 4.5) {
    dots = 2;
    label = 'Distant Echo';
  } else {
    dots = 1;
    label = 'Sonic Contrast';
  }

  return {
    dots,
    rmsDiff: Number(rmsDiff.toFixed(4)),
    similarity: Number(similarity.toFixed(4)),
    label,
  };
}

// --- Public Lineage Proximity (Max-Product Dijkstra) ---

function bucketLineageStrength(strength: number): {
  dots: LineageDotCount;
  label: LineageProximityLabel;
} {
  if (strength >= 0.85) return { dots: 5, label: 'Inner Circle' };
  if (strength >= 0.65) return { dots: 4, label: 'Close Peer' };
  if (strength >= 0.45) return { dots: 3, label: 'Scene Peer' };
  if (strength >= 0.25) return { dots: 2, label: 'Outer Orbit' };
  if (strength > 0) return { dots: 1, label: 'Far Edge' };
  return { dots: 0, label: 'Unlinked' };
}

interface DijkstraState {
  nodeId: string;
  strength: number;
  hops: number;
  viaCrossover: boolean;
}

interface AdjacencyEdge {
  to: string;
  kind: 'intra' | 'identity' | 'sonic_lineage';
  weight: number;
}

const EPSILON = 1e-9;

function isBetterState(candidate: DijkstraState, existing?: DijkstraState): boolean {
  if (!existing) return true;
  if (candidate.strength > existing.strength + EPSILON) return true;
  if (existing.strength > candidate.strength + EPSILON) return false;
  if (candidate.hops < existing.hops) return true;
  if (candidate.hops > existing.hops) return false;
  return !candidate.viaCrossover && existing.viaCrossover;
}

function findMatchingArtistNodeIds(
  artistNodes: readonly GravityGraphNode[],
  queryId: string
): string[] {
  const trimmed = (queryId || '').trim();
  if (!trimmed) return [];

  const queryNorm = normalizeEntitySlug(trimmed);
  const exactCanonMatches: string[] = [];
  const compatibleMatches: string[] = [];

  for (const node of artistNodes) {
    const nodeCanon = normalizeEntitySlug(node.canonicalId || node.id);
    if (!nodeCanon) continue;

    if (nodeCanon === queryNorm) {
      exactCanonMatches.push(node.id);
      continue;
    }

    const nodeLabelNorm = node.label ? normalizeEntitySlug(node.label) : '';
    if (nodeLabelNorm && nodeLabelNorm === queryNorm) {
      compatibleMatches.push(node.id);
      continue;
    }

    if (areCanonicalIdsCompatible(nodeCanon, queryNorm)) {
      compatibleMatches.push(node.id);
    }
  }

  return exactCanonMatches.length > 0 ? exactCanonMatches : compatibleMatches;
}

function getNodeSceneId(node?: GravityGraphNode): string {
  if (!node) return '';
  return (node.sceneId || extractSceneId(node.id) || '').toLowerCase().trim();
}

interface RunLineageDijkstraParams {
  artistNodeMap: Map<string, GravityGraphNode>;
  rootSeedNodeIds: readonly string[];
  artistTargetNodeIds: readonly string[];
  links: readonly GravityGraphLink[];
  crossSceneLinks?: readonly GravityCrossSceneLink[] | null;
  includeCrossSceneBridges: boolean;
}

function runLineageDijkstra(params: RunLineageDijkstraParams): LineageProximityResult {
  const {
    artistNodeMap,
    rootSeedNodeIds,
    artistTargetNodeIds,
    links,
    crossSceneLinks,
    includeCrossSceneBridges,
  } = params;

  if (rootSeedNodeIds.length === 0 || artistTargetNodeIds.length === 0) {
    return { dots: 0, strength: 0, hops: null, viaCrossover: false, label: 'Unlinked' };
  }

  // Build deduplicated undirected artist-only adjacency list.
  const adjacency = new Map<string, AdjacencyEdge[]>();
  const edgeDedup = new Map<string, AdjacencyEdge & { from: string }>();

  const registerEdge = (
    u: string,
    v: string,
    kind: 'intra' | 'identity' | 'sonic_lineage',
    weight: number
  ) => {
    if (!u || !v || u === v) return;
    if (!artistNodeMap.has(u) || !artistNodeMap.has(v)) return;
    const [a, b] = u < v ? [u, v] : [v, u];
    const key = `${a}||${b}||${kind}`;
    const existing = edgeDedup.get(key);
    if (!existing || weight > existing.weight) {
      edgeDedup.set(key, { from: a, to: b, kind, weight });
    }
  };

  for (const link of links || []) {
    if (!link) continue;
    const src = extractEndpointId(link.source) || (link.sourceNodeId || '').trim();
    const tgt = extractEndpointId(link.target) || (link.targetNodeId || '').trim();
    if (!artistNodeMap.has(src) || !artistNodeMap.has(tgt)) continue;

    const isCrossBridge = Boolean(link.isCrossSceneBridge) || Boolean(link.bridgeType);
    if (isCrossBridge) {
      if (!includeCrossSceneBridges) continue;
      if (link.bridgeType === 'identity') {
        registerEdge(src, tgt, 'identity', LINEAGE_IDENTITY_BRIDGE_MULTIPLIER);
      } else {
        registerEdge(src, tgt, 'sonic_lineage', clampWeight(link.weight, 0.85));
      }
    } else {
      registerEdge(src, tgt, 'intra', clampWeight(link.weight, 0.5));
    }
  }

  // Merge any standalone crossSceneLinks not already materialized inside `links`.
  if (includeCrossSceneBridges) {
    for (const bridge of crossSceneLinks || []) {
      if (!bridge) continue;
      let src = (bridge.sourceNodeId || bridge.source || '').trim();
      let tgt = (bridge.targetNodeId || bridge.target || '').trim();

      if ((!src || !artistNodeMap.has(src)) && bridge.sourceSceneId && bridge.sourceCanonicalId) {
        src = `${bridge.sourceSceneId}::${stripScenePrefix(bridge.sourceCanonicalId)}`;
      }
      if ((!tgt || !artistNodeMap.has(tgt)) && bridge.targetSceneId && bridge.targetCanonicalId) {
        tgt = `${bridge.targetSceneId}::${stripScenePrefix(bridge.targetCanonicalId)}`;
      }
      if (!artistNodeMap.has(src) || !artistNodeMap.has(tgt)) continue;

      if (bridge.bridgeType === 'identity') {
        registerEdge(src, tgt, 'identity', LINEAGE_IDENTITY_BRIDGE_MULTIPLIER);
      } else {
        registerEdge(src, tgt, 'sonic_lineage', clampWeight(bridge.weight, 0.85));
      }
    }
  }

  edgeDedup.forEach((edge) => {
    const listA = adjacency.get(edge.from) || [];
    listA.push({ to: edge.to, kind: edge.kind, weight: edge.weight });
    adjacency.set(edge.from, listA);

    const listB = adjacency.get(edge.to) || [];
    listB.push({ to: edge.from, kind: edge.kind, weight: edge.weight });
    adjacency.set(edge.to, listB);
  });

  // Multi-instance root seeding + max-product Dijkstra.
  const bestByNode = new Map<string, DijkstraState>();
  const frontier: DijkstraState[] = [];

  for (const seedNodeId of rootSeedNodeIds) {
    const initialState: DijkstraState = {
      nodeId: seedNodeId,
      strength: 1.0,
      hops: 0,
      viaCrossover: false,
    };
    bestByNode.set(seedNodeId, initialState);
    frontier.push(initialState);
  }

  while (frontier.length > 0) {
    // Select best unexpanded state (highest strength, fewest hops, non-crossover preferred).
    let bestIdx = 0;
    for (let i = 1; i < frontier.length; i++) {
      if (isBetterState(frontier[i], frontier[bestIdx])) {
        bestIdx = i;
      }
    }
    const current = frontier.splice(bestIdx, 1)[0];
    const recorded = bestByNode.get(current.nodeId);
    if (recorded && !isBetterState(current, recorded) && current !== recorded) {
      continue;
    }

    const neighbors = adjacency.get(current.nodeId);
    if (!neighbors) continue;

    for (const edge of neighbors) {
      let nextStrength: number;
      let nextHops: number;
      let nextViaCrossover: boolean;

      if (edge.kind === 'identity') {
        nextStrength = current.strength * LINEAGE_IDENTITY_BRIDGE_MULTIPLIER;
        nextHops = current.hops;
        nextViaCrossover = true;
      } else if (edge.kind === 'sonic_lineage') {
        nextStrength = current.strength * edge.weight * LINEAGE_SONIC_BRIDGE_MULTIPLIER;
        nextHops = current.hops + 1;
        nextViaCrossover = true;
      } else {
        // Intra-scene artist <-> artist edge: Hop 1 takes raw weight; Hop >= 2 applies 0.78 decay.
        nextStrength =
          current.hops === 0
            ? current.strength * edge.weight
            : current.strength * edge.weight * LINEAGE_HOP_DECAY;
        nextHops = current.hops + 1;
        nextViaCrossover = current.viaCrossover;
      }

      if (nextStrength <= 0) continue;

      const candidate: DijkstraState = {
        nodeId: edge.to,
        strength: nextStrength,
        hops: nextHops,
        viaCrossover: nextViaCrossover,
      };

      const existing = bestByNode.get(edge.to);
      if (isBetterState(candidate, existing)) {
        bestByNode.set(edge.to, candidate);
        frontier.push(candidate);
      }
    }
  }

  // Select best score across all namespaced instances of the target artist.
  let winner: DijkstraState | undefined;
  for (const targetNodeId of artistTargetNodeIds) {
    const state = bestByNode.get(targetNodeId);
    if (state && isBetterState(state, winner)) {
      winner = state;
    }
  }

  if (!winner || winner.strength <= 0) {
    return { dots: 0, strength: 0, hops: null, viaCrossover: false, label: 'Unlinked' };
  }

  const roundedStrength = Number(winner.strength.toFixed(4));
  const { dots, label } = bucketLineageStrength(roundedStrength);

  return {
    dots,
    strength: roundedStrength,
    hops: winner.hops,
    viaCrossover: winner.viaCrossover,
    label,
  };
}

/**
 * Computes graph-structural `Lineage` proximity between an artist and a target root
 * via max-product Dijkstra over strictly `artist <-> artist` edges:
 * - Co-resident same-scene priority: when `restrictToSceneIds` is not explicitly set and
 *   both artists share >= 1 scene, evaluates strictly intra-scene paths within each shared
 *   scene first (`viaCrossover: false`) so same-scene comparisons never route through
 *   cross-scene bridges when reachable locally.
 * - Intra-scene edges: Hop 1 = `weight`, Hop >= 2 = `strength * weight * 0.78`.
 * - Cross-scene `identity` bridges: 0-hop transfer (`* 1.0`), `viaCrossover = true`.
 * - Cross-scene `sonic_lineage` bridges: `strength * weight * 0.80` (+1 hop), `viaCrossover = true`.
 * - Non-artist petals (`genre`, `label`, `country`, `founded`) are strictly ignored.
 */
export function computeLineageProximity(
  params: ComputeLineageProximityParams
): LineageProximityResult {
  const {
    artistId,
    targetRootId,
    nodes,
    links,
    crossSceneLinks,
    restrictToSceneIds,
  } = params;

  const allowedScenes =
    restrictToSceneIds && restrictToSceneIds.length > 0
      ? new Set(restrictToSceneIds.map((s) => s.toLowerCase().trim()).filter(Boolean))
      : null;

  // 1. Collect artist-only nodes (strictly excluding genre/label/country/founded petals).
  const artistNodeMap = new Map<string, GravityGraphNode>();
  const artistNodes: GravityGraphNode[] = [];

  for (const node of nodes || []) {
    if (!node || !node.id || node.type !== 'artist') continue;
    if (allowedScenes) {
      const nodeScene = getNodeSceneId(node);
      if (nodeScene && !allowedScenes.has(nodeScene)) continue;
    }
    artistNodeMap.set(node.id, node);
    artistNodes.push(node);
  }

  if (artistNodes.length === 0) {
    return { dots: 0, strength: 0, hops: null, viaCrossover: false, label: 'Unlinked' };
  }

  const rootSeedNodeIds = findMatchingArtistNodeIds(artistNodes, targetRootId);
  const artistTargetNodeIds = findMatchingArtistNodeIds(artistNodes, artistId);

  if (rootSeedNodeIds.length === 0 || artistTargetNodeIds.length === 0) {
    return { dots: 0, strength: 0, hops: null, viaCrossover: false, label: 'Unlinked' };
  }

  // 2. Co-resident intra-scene priority: when both artists co-reside in >= 1 scene and
  //    no explicit `restrictToSceneIds` scope was passed, prefer purely intra-scene paths
  //    within each shared scene before considering cross-scene bridges.
  if (!allowedScenes) {
    const rootSceneIds = new Set<string>();
    for (const rootId of rootSeedNodeIds) {
      const sceneId = getNodeSceneId(artistNodeMap.get(rootId));
      if (sceneId) rootSceneIds.add(sceneId);
    }

    const sharedSceneIds: string[] = [];
    for (const targetId of artistTargetNodeIds) {
      const sceneId = getNodeSceneId(artistNodeMap.get(targetId));
      if (sceneId && rootSceneIds.has(sceneId) && !sharedSceneIds.includes(sceneId)) {
        sharedSceneIds.push(sceneId);
      }
    }

    if (sharedSceneIds.length > 0) {
      let bestIntra: LineageProximityResult | null = null;

      for (const sharedSceneId of sharedSceneIds) {
        const sceneArtistMap = new Map<string, GravityGraphNode>();
        for (const node of artistNodes) {
          if (getNodeSceneId(node) === sharedSceneId) {
            sceneArtistMap.set(node.id, node);
          }
        }
        const sceneRootIds = rootSeedNodeIds.filter((id) => sceneArtistMap.has(id));
        const sceneTargetIds = artistTargetNodeIds.filter((id) => sceneArtistMap.has(id));
        const intraResult = runLineageDijkstra({
          artistNodeMap: sceneArtistMap,
          rootSeedNodeIds: sceneRootIds,
          artistTargetNodeIds: sceneTargetIds,
          links,
          crossSceneLinks: null,
          includeCrossSceneBridges: false,
        });

        if (intraResult.strength > 0) {
          if (
            !bestIntra ||
            intraResult.strength > bestIntra.strength + EPSILON ||
            (Math.abs(intraResult.strength - bestIntra.strength) <= EPSILON &&
              (intraResult.hops ?? Infinity) < (bestIntra.hops ?? Infinity))
          ) {
            bestIntra = intraResult;
          }
        }
      }

      if (bestIntra) {
        return bestIntra;
      }
    }
  }

  // 3. Full multi-scene Dijkstra (cross-scene comparisons or disconnected local fallback).
  return runLineageDijkstra({
    artistNodeMap,
    rootSeedNodeIds,
    artistTargetNodeIds,
    links,
    crossSceneLinks,
    includeCrossSceneBridges: true,
  });
}

// --- Target Root Discovery, Self-Exclusion & Ranking ---

/**
 * Collects all deduplicated project roots across scenes (with fallback to `seedArtists`
 * and `isSeed` / `isSceneSeed` artist nodes for legacy single-scene graphs).
 */
export function collectProjectGravityRoots(
  params: CollectProjectGravityRootsParams
): GravityTargetRoot[] {
  const { nodes = [], scenes = [], seedArtists } = params;
  const artistNodes = (nodes || []).filter((n) => n && n.type === 'artist');

  const roots: GravityTargetRoot[] = [];

  const upsertRoot = (
    rawIdOrName: string,
    sceneId: string,
    sceneIndex: number,
    displayHint?: string
  ) => {
    const norm = normalizeEntitySlug(rawIdOrName);
    if (!norm) return;

    const matchingNodes = findMatchingArtistNodeIds(artistNodes, rawIdOrName);
    const firstMatchedNode = matchingNodes.length > 0
      ? artistNodes.find((n) => n.id === matchingNodes[0])
      : undefined;

    const canonicalId = firstMatchedNode
      ? normalizeEntitySlug(firstMatchedNode.canonicalId || firstMatchedNode.id)
      : norm;
    const displayName =
      (firstMatchedNode?.label && firstMatchedNode.label.trim()) ||
      (displayHint && displayHint.trim()) ||
      titleCaseSlug(canonicalId);

    const existing = roots.find((r) => areCanonicalIdsCompatible(r.canonicalId, canonicalId));
    if (existing) {
      if (sceneId && !existing.sceneIds.includes(sceneId)) {
        existing.sceneIds.push(sceneId);
      }
      if (sceneIndex < existing.primarySceneIndex) {
        existing.primarySceneIndex = sceneIndex;
        existing.primarySceneId = sceneId;
      }
      for (const nid of matchingNodes) {
        if (!existing.nodeIds.includes(nid)) {
          existing.nodeIds.push(nid);
        }
      }
      if (canonicalId.length > existing.canonicalId.length && canonicalId.startsWith(`${existing.canonicalId}-`)) {
        existing.canonicalId = canonicalId;
      }
      return;
    }

    roots.push({
      canonicalId,
      displayName,
      sceneIds: sceneId ? [sceneId] : [],
      primarySceneId: sceneId || 'scene-1',
      primarySceneIndex: sceneIndex,
      nodeIds: [...matchingNodes],
    });
  };

  if (scenes && scenes.length > 0) {
    scenes.forEach((scene, idx) => {
      const sId = (scene.sceneId || scene.id || `scene-${idx + 1}`).toLowerCase();
      const sIndex = typeof scene.sceneIndex === 'number' ? scene.sceneIndex : idx;

      const seedIdList = [
        ...(Array.isArray(scene.seedIds) ? scene.seedIds : []),
        ...(Array.isArray(scene.seedArtistIds) ? scene.seedArtistIds : []),
      ];
      const seedNameList = parseSeedList(scene.seedArtists);

      if (seedIdList.length > 0) {
        seedIdList.forEach((sid, i) => {
          upsertRoot(sid, sId, sIndex, seedNameList[i]);
        });
      } else if (seedNameList.length > 0) {
        seedNameList.forEach((name) => {
          upsertRoot(name, sId, sIndex, name);
        });
      }

      // Also pick up any explicit seed-flagged artist nodes inside this scene.
      const sceneArtistNodes = artistNodes.filter((n) => {
        const nodeScene = (n.sceneId || extractSceneId(n.id) || '').toLowerCase();
        return nodeScene === sId && (n.isSceneSeed || n.isSeed);
      });
      for (const sn of sceneArtistNodes) {
        upsertRoot(sn.canonicalId || sn.id, sId, sIndex, sn.label);
      }
    });
  }

  // Fallback for single-scene / legacy projects without `scenes[]`.
  if (roots.length === 0) {
    const seedNames = parseSeedList(seedArtists);
    for (const name of seedNames) {
      upsertRoot(name, 'scene-1', 0, name);
    }
    for (const node of artistNodes) {
      if (node.isSceneSeed || node.isSeed) {
        const sId = (node.sceneId || extractSceneId(node.id) || 'scene-1').toLowerCase();
        const sIdx = typeof node.sceneIndex === 'number' ? node.sceneIndex : 0;
        upsertRoot(node.canonicalId || node.id, sId, sIdx, node.label);
      }
    }
  }

  roots.sort((a, b) => {
    if (a.primarySceneIndex !== b.primarySceneIndex) {
      return a.primarySceneIndex - b.primarySceneIndex;
    }
    return a.displayName.localeCompare(b.displayName);
  });

  return roots;
}

/**
 * Returns true if the given artist ID matches any root in the provided project root list.
 */
export function isArtistProjectRoot(
  artistId: string,
  roots: readonly GravityTargetRoot[]
): boolean {
  if (!artistId || !roots || roots.length === 0) return false;
  return roots.some((root) => areCanonicalIdsCompatible(artistId, root.canonicalId));
}

/**
 * Resolves and ranks available Gravity target roots for a selected artist:
 * - Excludes the artist itself by default (root-to-sibling-root exclusion; returns `[]`
 *   on the sole root of a single-root Zcene).
 * - Optionally scopes to specific `restrictToSceneIds` (e.g. Map Snippets).
 * - Ranks active scene roots first, then by highest `Lineage` strength, then by scene order.
 */
export function resolveGravityTargetRoots(
  params: ResolveGravityTargetRootsParams
): RankedGravityTargetRoot[] {
  const {
    artistId,
    activeSceneId,
    nodes,
    links,
    crossSceneLinks,
    scenes,
    seedArtists,
    restrictToSceneIds,
    excludeSelf = true,
  } = params;

  const allRoots = collectProjectGravityRoots({ nodes, scenes, seedArtists });
  if (allRoots.length === 0) return [];

  const normalizedActiveScene = (activeSceneId || '').toLowerCase().trim();
  const allowedScenes =
    restrictToSceneIds && restrictToSceneIds.length > 0
      ? new Set(restrictToSceneIds.map((s) => s.toLowerCase().trim()).filter(Boolean))
      : null;

  const filtered = allRoots.filter((root) => {
    if (excludeSelf && areCanonicalIdsCompatible(artistId, root.canonicalId)) {
      return false;
    }
    if (allowedScenes) {
      const rootScenes = root.sceneIds.map((s) => s.toLowerCase());
      if (!rootScenes.some((s) => allowedScenes.has(s))) {
        return false;
      }
    }
    return true;
  });

  const ranked: RankedGravityTargetRoot[] = filtered.map((root) => {
    const isActiveSceneRoot = Boolean(
      normalizedActiveScene &&
        root.sceneIds.some((s) => s.toLowerCase() === normalizedActiveScene)
    );
    const lineage = computeLineageProximity({
      artistId,
      targetRootId: root.canonicalId,
      nodes,
      links,
      crossSceneLinks,
      restrictToSceneIds,
    });
    return {
      ...root,
      isActiveSceneRoot,
      lineage,
    };
  });

  ranked.sort((a, b) => {
    if (a.isActiveSceneRoot !== b.isActiveSceneRoot) {
      return a.isActiveSceneRoot ? -1 : 1;
    }
    if (Math.abs(a.lineage.strength - b.lineage.strength) > EPSILON) {
      return b.lineage.strength - a.lineage.strength;
    }
    if (a.primarySceneIndex !== b.primarySceneIndex) {
      return a.primarySceneIndex - b.primarySceneIndex;
    }
    return a.displayName.localeCompare(b.displayName);
  });

  return ranked;
}

/**
 * Normalizes a raw artist/root identifier into its canonical Gravity entity key.
 */
export function normalizeGravityEntityId(raw: string): string {
  return normalizeEntitySlug(raw);
}

/**
 * Normalizes and sorts a per-artist Gravity root override map (`artistCanonicalId -> rootCanonicalId`).
 * Drops invalid entries and self-comparisons, returning a deterministic key-sorted map.
 */
export function normalizeGravityRootOverrides(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const entries: Array<[string, string]> = [];
  for (const [rawArtistKey, rawRootVal] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof rawArtistKey !== 'string' || typeof rawRootVal !== 'string') continue;
    const artistKey = normalizeEntitySlug(rawArtistKey);
    const rootKey = normalizeEntitySlug(rawRootVal);
    if (!artistKey || !rootKey) continue;
    if (areCanonicalIdsCompatible(artistKey, rootKey)) continue;
    entries.push([artistKey, rootKey]);
  }
  entries.sort((a, b) => a[0].localeCompare(b[0]));
  const result: Record<string, string> = {};
  for (const [k, v] of entries) {
    result[k] = v;
  }
  return result;
}

/**
 * Compares two Gravity root override maps for canonical equality.
 */
export function areGravityRootOverridesEqual(
  a: Record<string, string> | null | undefined,
  b: Record<string, string> | null | undefined
): boolean {
  const normA = normalizeGravityRootOverrides(a);
  const normB = normalizeGravityRootOverrides(b);
  const keysA = Object.keys(normA);
  const keysB = Object.keys(normB);
  if (keysA.length !== keysB.length) return false;
  for (let i = 0; i < keysA.length; i++) {
    const key = keysA[i];
    if (key !== keysB[i] || normA[key] !== normB[key]) return false;
  }
  return true;
}

/**
 * Prunes stale Gravity root overrides when scenes or roots are removed during Edit/Fork.
 * Drops overrides targeting removed roots, removed artists, or single-root boards.
 */
export function pruneGravityRootOverrides(
  overrides: Record<string, string> | null | undefined,
  params: CollectProjectGravityRootsParams & { artistNodes?: readonly GravityGraphNode[] | null }
): Record<string, string> {
  const normalized = normalizeGravityRootOverrides(overrides);
  const keys = Object.keys(normalized);
  if (keys.length === 0) return {};

  const survivingRoots = collectProjectGravityRoots({
    nodes: params.nodes,
    scenes: params.scenes,
    seedArtists: params.seedArtists,
  });
  if (survivingRoots.length <= 1) return {};

  const survivingArtists: GravityGraphNode[] = [];
  const pushArtist = (n?: GravityGraphNode | null) => {
    if (n && n.type === 'artist') {
      survivingArtists.push(n);
    }
  };
  for (const n of params.artistNodes ?? params.nodes ?? []) {
    pushArtist(n);
  }
  if (survivingArtists.length === 0 && Array.isArray(params.scenes)) {
    for (const sc of params.scenes) {
      for (const n of sc?.graphData?.nodes ?? []) {
        pushArtist(n);
      }
    }
  }

  const prunedEntries: Array<[string, string]> = [];
  for (const artistKey of keys) {
    const rootKey = normalized[artistKey];
    if (
      survivingArtists.length > 0 &&
      findMatchingArtistNodeIds(survivingArtists, artistKey).length === 0
    ) {
      continue;
    }
    const matchedRoot = survivingRoots.find((r) => areCanonicalIdsCompatible(rootKey, r.canonicalId));
    if (!matchedRoot) continue;
    if (areCanonicalIdsCompatible(artistKey, matchedRoot.canonicalId)) continue;
    prunedEntries.push([artistKey, matchedRoot.canonicalId]);
  }

  prunedEntries.sort((a, b) => a[0].localeCompare(b[0]));
  const result: Record<string, string> = {};
  for (const [k, v] of prunedEntries) {
    result[k] = v;
  }
  return result;
}
