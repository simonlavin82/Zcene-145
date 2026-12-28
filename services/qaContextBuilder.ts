import {
  Node,
  Link,
  NodeDetails,
  GraphData,
  ChatMessage,
  ProjectScene,
  CrossSceneLink,
  UserTaste,
  SonicDna,
  SonicDnaAxis,
} from '../types';
import {
  SONIC_DNA_AXES,
  LINEAGE_HOP_DECAY,
  LINEAGE_IDENTITY_BRIDGE_MULTIPLIER,
  LINEAGE_SONIC_BRIDGE_MULTIPLIER,
  LineageProximityLabel,
  LineageDotCount,
  SoundSimilarityResult,
  RankedGravityTargetRoot,
  sanitizeSonicDna,
  computeSoundSimilarity,
  collectProjectGravityRoots,
  resolveGravityTargetRoots,
} from '../shared/gravity';
import {
  sanitizeDirectionalLinkContext,
  resolveFallbackRelationContext,
} from '../shared/linkContext';
import { isPreRecordingClassicalComposer } from '../shared/genreNormalization';
import {
  stripSceneNamespace,
  extractSceneIdFromNodeId,
  normalizeCanonicalEntityId,
  normalizeCanonicalLabelId,
  isCrossoverSceneOnBoard,
  getSceneDisplayName,
  resolveSceneSeedList,
  isCanonicalSeedMatch,
} from '../shared/multiSceneUtils';
import { ISO_TO_COUNTRY_NAME, extractCountrySlug, stripCountrySlug } from '../shared/isoCountries';
import { stripEmDashes } from '../shared/genreNormalization';
import {
  OntologyReceipt,
  computeProjectOntologyReceipts,
  filterReceiptsForEntity,
  findReceiptsBetweenEntities,
  formatOntologyReceiptsForPrompt,
  evaluateMarkerOntologyMatch,
} from '../shared/ontology';
import { escapeMarkerRegex, parseMarkerKeywords } from '../shared/markerAnnotation';
import {
  normalizeArtistId,
  normalizeLabelId,
  cleanArtistDisplayName,
  cleanLabelDisplayName,
} from './artistCacheService';

export type QaChatMessage = ChatMessage & {
  mode?: 'instant' | 'live';
};

export interface QaChatContextInput {
  scenes?: ProjectScene[];
  crossSceneLinks?: CrossSceneLink[];
  overarchingRationale?: string;
  activeSceneId?: string;
  seedArtists?: string[];
  projectName?: string;
  userTaste?: UserTaste;
}

export interface QaScenePresence {
  sceneId: string;
  sceneIndex: number;
  sceneName: string;
  isBridgeScene: boolean;
  isRootInScene: boolean;
  snippet?: string;
  synthesisRationale?: string;
  seedNames: string[];
  artistCount: number;
}

export interface QaEdgePredicate {
  peerId: string;
  peerCanonicalId: string;
  peerName: string;
  peerType: string;
  forwardPredicate: string;
  inversePredicate: string;
  isCrossScene: boolean;
  bridgeType?: string;
  weight: number;
  sceneId?: string;
  sceneName?: string;
  isBridgeScene: boolean;
}

export interface QaConnectedLabelInfo {
  canonicalId: string;
  name: string;
  hook?: string;
  labelMates: string[];
}

export interface QaConnectedGenreInfo {
  name: string;
  description?: string;
}

export interface QaSteppingStoneStep {
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  predicate: string;
  sceneId?: string;
  sceneName?: string;
  isBridgeScene: boolean;
  isCrossSceneLink: boolean;
}

export interface QaSteppingStonePathResult {
  dots: LineageDotCount;
  strength: number;
  hops: number | null;
  viaCrossover: boolean;
  label: LineageProximityLabel;
  bridgeSceneNames: string[];
  steps: QaSteppingStoneStep[];
}

export interface QaRootGravitySummary {
  rootCanonicalId: string;
  rootName: string;
  primarySceneName: string;
  isActiveSceneRoot: boolean;
  lineage: QaSteppingStonePathResult;
  sound: SoundSimilarityResult | null;
  sharedAxesText: string;
  contrastAxesText: string;
}

export interface QaMarkerMatchSummary {
  profileName: string;
  matches: number;
  totalActive: number;
  matchedCriteria: string[];
  labelFamilyTooltip?: string;
  lineageHits: Array<{ label: string; viaName: string; type: string }>;
}

export interface QaChipPlan {
  eligibleChips: string[];
  visibleChips: string[];
  overflowChips: string[];
}

export interface QaConnectionDropdownGroup {
  label: 'Direct Connections' | 'Project Roots' | 'Across Other Scenes';
  peers: string[];
}

export interface QaEntityContext {
  node: Node;
  canonicalId: string;
  displayName: string;
  isLabel: boolean;
  details: NodeDetails | null;
  graphData: GraphData;
  detailsCache: Map<string, NodeDetails>;
  scenes: ProjectScene[];
  populatedScenes: ProjectScene[];
  crossSceneLinks: CrossSceneLink[];
  overarchingRationale: string;
  projectName: string;
  activeSceneId?: string;
  scenePresences: QaScenePresence[];
  inAnyBridgeScene: boolean;
  primaryHook: string;
  directArtistEdges: QaEdgePredicate[];
  crossSceneBridgeEdges: QaEdgePredicate[];
  connectedLabels: QaConnectedLabelInfo[];
  connectedGenres: QaConnectedGenreInfo[];
  connectedOrigins: string[];
  sameOriginPeers: string[];
  onMapRoster: Array<{ name: string; canonicalId: string; sceneNames: string[] }>;
  sonicDna?: SonicDna;
  sonicDnaSummary: string;
  rootGravity: QaRootGravitySummary[];
  markerMatches: QaMarkerMatchSummary[];
  projectOntologyReceipts: OntologyReceipt[];
  entityOntologyReceipts: OntologyReceipt[];
  genre: string;
  style: string;
  origin: string;
  founded: string;
}

const PURE_COUNTRY_ORIGIN_SET: Set<string> = (() => {
  const set = new Set<string>(
    Object.values(ISO_TO_COUNTRY_NAME).map((name) => name.toLowerCase().trim())
  );
  [
    'usa',
    'us',
    'u.s.',
    'u.s.a.',
    'united states of america',
    'uk',
    'u.k.',
    'great britain',
    'britain',
  ].forEach((alias) => set.add(alias));
  return set;
})();

const evaluateOriginMatch = (favOriginRaw?: string | null, nodeOriginRaw?: string | null): boolean => {
  const favOrigin = (favOriginRaw || '').toLowerCase().trim();
  const origin = (nodeOriginRaw || '').toLowerCase().trim();
  if (!favOrigin || !origin) return false;
  if (origin.includes(favOrigin) || favOrigin.includes(origin)) return true;

  if (!favOrigin.includes(',') && PURE_COUNTRY_ORIGIN_SET.has(favOrigin)) {
    const favIso = extractCountrySlug(favOrigin);
    let nodeIso = extractCountrySlug(origin);
    if (nodeIso === 'global') {
      const trailingToken = origin.split(',').pop()?.trim().toLowerCase() || '';
      if (trailingToken === 'us' || trailingToken === 'u.s.' || trailingToken === 'u.s.a.') {
        nodeIso = 'us';
      } else if (trailingToken === 'uk' || trailingToken === 'u.k.') {
        nodeIso = 'gb';
      }
    }
    return favIso !== 'global' && favIso === nodeIso;
  }
  return false;
};

const getEndpointId = (ep: string | { id?: string } | undefined | null): string => {
  if (!ep) return '';
  if (typeof ep === 'string') return ep.trim();
  return typeof ep.id === 'string' ? ep.id.trim() : '';
};

const stripMarkdownPlain = (text: string): string =>
  stripEmDashes(
    (text || '')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/__([^_]+)__/g, '$1')
      .replace(/_([^_]+)_/g, '$1')
      .replace(/#{1,6}\s*/g, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
  )
    .replace(/\s+/g, ' ')
    .trim();

const formatEntityDisplayName = (node: Node | undefined, rawId: string, allNodes: Node[]): string => {
  const isLabel = node?.type === 'label';
  const raw = (node?.label && typeof node.label === 'string' && node.label.trim())
    ? node.label.trim()
    : stripSceneNamespace(rawId);
  return isLabel
    ? cleanLabelDisplayName(raw, allNodes) || raw
    : cleanArtistDisplayName(raw, allNodes) || raw;
};

const normalizeEntityCompareKey = (rawIdOrLabel: string, isLabel = false): string => {
  const stripped = stripSceneNamespace(rawIdOrLabel || '');
  if (!stripped) return '';
  return isLabel
    ? normalizeLabelId(stripped) || normalizeCanonicalEntityId(stripped)
    : normalizeCanonicalEntityId(stripped);
};

const areSameEntity = (a: string, b: string, isLabel = false): boolean => {
  const keyA = normalizeEntityCompareKey(a, isLabel);
  const keyB = normalizeEntityCompareKey(b, isLabel);
  if (!keyA || !keyB) return false;
  if (keyA === keyB) return true;
  if (!isLabel) {
    const bareA = stripCountrySlug(keyA);
    const bareB = stripCountrySlug(keyB);
    if (bareA && bareB && (bareA === keyB || bareB === keyA)) return true;
  }
  return false;
};

const resolveSceneLabelInfo = (
  sceneId: string | undefined,
  populatedScenes: ProjectScene[]
): { sceneName: string; isBridgeScene: boolean; scene?: ProjectScene } => {
  if (!sceneId || populatedScenes.length === 0) {
    return { sceneName: 'Scene 1', isBridgeScene: false };
  }
  const idx = populatedScenes.findIndex(
    (s, i) => (s.sceneId || s.id || `scene-${i + 1}`).toLowerCase() === sceneId.toLowerCase()
  );
  if (idx === -1) {
    return { sceneName: sceneId, isBridgeScene: false };
  }
  const scene = populatedScenes[idx];
  const isBridgeScene = isCrossoverSceneOnBoard(scene, populatedScenes);
  const rawName = getSceneDisplayName(scene, idx);
  const sceneName = isBridgeScene && /^scene \d+$/i.test(rawName) ? 'Bridge Scene' : rawName;
  return {
    sceneName,
    isBridgeScene,
    scene,
  };
};

export function resolveNodeDetailsFromCache(
  detailsCache: Map<string, NodeDetails> | undefined | null,
  nodeOrId: Node | string,
  nodeType?: string
): NodeDetails | null {
  if (!detailsCache || detailsCache.size === 0) return null;
  const isLabel = typeof nodeOrId === 'string' ? nodeType === 'label' : nodeOrId?.type === 'label';
  const rawId = typeof nodeOrId === 'string' ? nodeOrId : (nodeOrId?.id || '');
  const canon = typeof nodeOrId === 'string'
    ? stripSceneNamespace(rawId)
    : stripSceneNamespace(nodeOrId?.canonicalId || rawId);
  const labelText = typeof nodeOrId === 'string' ? '' : (nodeOrId?.label || '');

  const candidates = new Set<string>();
  const add = (val?: string | null) => {
    if (!val || typeof val !== 'string') return;
    const t = val.trim();
    if (!t) return;
    candidates.add(t);
    candidates.add(t.toLowerCase());
    const stripped = stripSceneNamespace(t);
    if (stripped) {
      candidates.add(stripped);
      candidates.add(stripped.toLowerCase());
      candidates.add(normalizeArtistId(stripped));
      candidates.add(normalizeCanonicalEntityId(stripped));
      const bare = stripCountrySlug(normalizeArtistId(stripped));
      if (bare) candidates.add(bare);
      if (isLabel) {
        const lbl = normalizeLabelId(stripped);
        if (lbl) candidates.add(lbl);
      }
    }
  };

  add(rawId);
  add(canon);
  if (isLabel && labelText) add(labelText);

  for (const k of candidates) {
    const entry = detailsCache.get(k);
    if (entry) return entry;
  }
  return null;
}

export function findAllNodeInstances(
  graphData: GraphData,
  canonicalOrRawId: string,
  nodeType?: string
): Node[] {
  const nodes = graphData?.nodes || [];
  const isLabel = nodeType === 'label';
  const targetStripped = stripSceneNamespace(canonicalOrRawId || '');
  const targetNorm = normalizeEntityCompareKey(targetStripped, isLabel);
  if (!targetNorm) return [];

  return nodes.filter((n) => {
    if (!n || !n.id) return false;
    if (nodeType && n.type !== nodeType) return false;
    const nCanon = stripSceneNamespace(n.canonicalId || n.id);
    if (areSameEntity(nCanon, targetStripped, n.type === 'label')) return true;
    if (n.label && areSameEntity(n.label, targetStripped, n.type === 'label')) return true;
    return false;
  });
}

const getSceneSnippetForEntity = (
  scene: ProjectScene,
  canonicalId: string,
  labelOrName?: string,
  isLabel = false
): string | undefined => {
  const snippets = scene?.artistSnippets;
  if (!snippets || typeof snippets !== 'object') return undefined;

  const stripped = stripSceneNamespace(canonicalId);
  const candidates = [
    stripped,
    stripped.toLowerCase(),
    normalizeArtistId(stripped),
    normalizeCanonicalEntityId(stripped),
    stripCountrySlug(normalizeArtistId(stripped)),
  ];
  if (isLabel) {
    candidates.push(normalizeCanonicalLabelId(labelOrName || stripped));
    candidates.push(normalizeLabelId(labelOrName || stripped));
  }
  for (const key of candidates) {
    if (key && typeof snippets[key] === 'string' && snippets[key].trim()) {
      return stripEmDashes(snippets[key].trim());
    }
  }
  return undefined;
};

export function collectPerSceneSnippets(
  node: Node,
  scenes: ProjectScene[] = [],
  graphData?: GraphData
): QaScenePresence[] {
  const populated = (scenes || []).filter((s) => (s?.graphData?.nodes?.length ?? 0) > 0);
  const canonId = stripSceneNamespace(node.canonicalId || node.id);
  const isLabel = node.type === 'label';

  if (populated.length === 0) {
    return [
      {
        sceneId: node.sceneId || 'scene-1',
        sceneIndex: node.sceneIndex ?? 0,
        sceneName: 'Scene 1',
        isBridgeScene: false,
        isRootInScene: Boolean(node.isSeed || node.isSceneSeed),
        snippet: node.narrativeSnippet ? stripEmDashes(node.narrativeSnippet) : undefined,
        synthesisRationale: graphData?.synthesisRationale,
        seedNames: [],
        artistCount: (graphData?.nodes || []).filter((n) => n.type === 'artist').length,
      },
    ];
  }

  const presences: QaScenePresence[] = [];
  const sortedEntries = populated
    .map((scene, idx) => ({ scene, idx }))
    .sort((a, b) => (a.scene.sceneIndex ?? a.idx) - (b.scene.sceneIndex ?? b.idx));
  const seenSnippets = new Set<string>();

  for (const { scene, idx } of sortedEntries) {
    const sNodes = scene.graphData?.nodes || [];
    const matched = sNodes.find((sn) => {
      if (sn.type !== node.type) return false;
      const snCanon = stripSceneNamespace(sn.canonicalId || sn.id);
      return (
        areSameEntity(snCanon, canonId, isLabel) ||
        (node.label && sn.label ? areSameEntity(sn.label, node.label, isLabel) : false)
      );
    });
    if (!matched) continue;

    const sceneId = (scene.sceneId || scene.id || `scene-${idx + 1}`).toLowerCase();
    const isBridgeScene = isCrossoverSceneOnBoard(scene, populated);
    const rawName = getSceneDisplayName(scene, idx);
    const sceneName = isBridgeScene && /^scene \d+$/i.test(rawName) ? 'Bridge Scene' : rawName;
    const seedList = resolveSceneSeedList(scene);
    const isRootInScene =
      !isLabel &&
      (Boolean(matched.isSceneSeed) ||
        Boolean(matched.isSeed) ||
        isCanonicalSeedMatch(canonId, seedList) ||
        (matched.label ? isCanonicalSeedMatch(matched.label, seedList) : false));

    const sceneSpecificSnippet =
      getSceneSnippetForEntity(scene, canonId, matched.label || node.label, isLabel) ||
      (matched.narrativeSnippet ? stripEmDashes(matched.narrativeSnippet) : undefined);

    const candidateSnippet =
      sceneSpecificSnippet ||
      (presences.length === 0 && node.narrativeSnippet ? stripEmDashes(node.narrativeSnippet) : undefined);

    let snippet: string | undefined;
    if (candidateSnippet) {
      const norm = candidateSnippet.toLowerCase().replace(/\s+/g, ' ').trim();
      if (!seenSnippets.has(norm)) {
        seenSnippets.add(norm);
        snippet = candidateSnippet;
      }
    }

    presences.push({
      sceneId,
      sceneIndex: typeof scene.sceneIndex === 'number' ? scene.sceneIndex : idx,
      sceneName,
      isBridgeScene,
      isRootInScene,
      snippet,
      synthesisRationale: scene.synthesisRationale,
      seedNames: seedList.map((s) => cleanArtistDisplayName(s, sNodes)),
      artistCount: sNodes.filter((n) => n.type === 'artist').length,
    });
  }

  presences.sort((a, b) => a.sceneIndex - b.sceneIndex);
  return presences;
}

const SONIC_AXIS_LOW_DESCRIPTORS: Record<SonicDnaAxis, string> = {
  aggression: 'minimal aggression',
  atmosphere: 'dry, direct production',
  melody: 'minimal traditional melody',
  experimentation: 'classic songcraft',
  electronic: 'organic acoustic instrumentation',
  drive: 'unhurried pacing',
};

const SONIC_AXIS_LABELS: Record<SonicDnaAxis, string> = {
  aggression: 'aggression',
  atmosphere: 'atmosphere',
  melody: 'melody',
  experimentation: 'experimentation',
  electronic: 'electronic texture',
  drive: 'rhythmic drive',
};

export function describeSonicDna(rawDna?: unknown): string {
  const dna = sanitizeSonicDna(rawDna);
  if (!dna) return '';

  const rankedHigh = [...SONIC_DNA_AXES]
    .map((axis) => ({ axis, val: dna[axis] }))
    .sort((a, b) => b.val - a.val);

  const highs = rankedHigh.filter((item) => item.val >= 7).slice(0, 3);
  const lows = [...SONIC_DNA_AXES]
    .map((axis) => ({ axis, val: dna[axis] }))
    .filter((item) => item.val <= 3)
    .sort((a, b) => a.val - b.val)
    .slice(0, 2);

  const peakEntries = (highs.length > 0 ? highs : rankedHigh.slice(0, 2)).map(
    (item) => `${SONIC_AXIS_LABELS[item.axis]} (${item.val}/10)`
  );

  let text = `Sonic DNA peaks in ${peakEntries.join(', ')}`;
  if (lows.length > 0) {
    text += `, with ${lows.map((l) => `${SONIC_AXIS_LOW_DESCRIPTORS[l.axis]} (${l.val}/10)`).join(' and ')}`;
  }
  return `${text}.`;
}

export function compareSonicDnaAxes(
  rawA?: unknown,
  rawB?: unknown
): { sharedText: string; contrastText: string } {
  const dnaA = sanitizeSonicDna(rawA);
  const dnaB = sanitizeSonicDna(rawB);
  if (!dnaA || !dnaB) return { sharedText: '', contrastText: '' };

  const comparisons = SONIC_DNA_AXES.map((axis) => ({
    axis,
    a: dnaA[axis],
    b: dnaB[axis],
    delta: Math.abs(dnaA[axis] - dnaB[axis]),
    avg: (dnaA[axis] + dnaB[axis]) / 2,
  }));

  const sharedHigh = comparisons
    .filter((c) => c.delta <= 2 && c.avg >= 6)
    .sort((x, y) => x.delta - y.delta || y.avg - x.avg)
    .slice(0, 2);

  const sharedAny =
    sharedHigh.length > 0
      ? sharedHigh
      : [...comparisons].sort((x, y) => x.delta - y.delta).slice(0, 2);

  const contrasts = comparisons
    .filter((c) => c.delta >= 3)
    .sort((x, y) => y.delta - x.delta)
    .slice(0, 2);

  const sharedText = sharedAny
    .map((c) => `${SONIC_AXIS_LABELS[c.axis]} (${c.a} vs. ${c.b})`)
    .join(' and ');

  const contrastText = contrasts
    .map((c) => `${SONIC_AXIS_LABELS[c.axis]} (${c.a} vs. ${c.b})`)
    .join(' and ');

  return { sharedText, contrastText };
}

export function collectEntityEdgeContexts(
  node: Node,
  graphData: GraphData,
  scenes: ProjectScene[] = [],
  crossSceneLinks: CrossSceneLink[] = [],
  detailsCache?: Map<string, NodeDetails>
) {
  const allNodes = graphData?.nodes || [];
  const allLinks = graphData?.links || [];
  const populated = (scenes || []).filter((s) => (s?.graphData?.nodes?.length ?? 0) > 0);
  const canonId = stripSceneNamespace(node.canonicalId || node.id);
  const isLabel = node.type === 'label';

  const nodeInstances = findAllNodeInstances(graphData, canonId, node.type);
  const instanceIdSet = new Set<string>(
    [node.id, ...nodeInstances.map((n) => n.id)].map((id) => id.toLowerCase())
  );

  const nodeByLowerId = new Map<string, Node>();
  for (const n of allNodes) {
    if (n?.id) nodeByLowerId.set(n.id.toLowerCase(), n);
  }

  const artistAndLabelEdgesByPeer = new Map<string, QaEdgePredicate>();
  const labelIdsSet = new Map<string, { canonicalId: string; name: string; nodeIds: string[] }>();
  const genreMap = new Map<string, QaConnectedGenreInfo>();
  const originMap = new Map<string, { label: string; nodeIds: string[] }>();

  const registerEdge = (
    srcId: string,
    tgtId: string,
    link: {
      forwardContext?: string;
      inverseContext?: string;
      context?: string;
      weight?: number;
      isCrossSceneBridge?: boolean;
      bridgeType?: string;
    }
  ) => {
    const srcLower = srcId.toLowerCase();
    const tgtLower = tgtId.toLowerCase();
    const isSrcSelf = instanceIdSet.has(srcLower);
    const isTgtSelf = instanceIdSet.has(tgtLower);
    if (!isSrcSelf && !isTgtSelf) return;
    if (isSrcSelf && isTgtSelf) return;

    const selfId = isSrcSelf ? srcId : tgtId;
    const otherId = isSrcSelf ? tgtId : srcId;
    const selfNode = nodeByLowerId.get(selfId.toLowerCase()) || node;
    const otherNode = nodeByLowerId.get(otherId.toLowerCase());
    if (!otherNode) return;

    const otherCanon = stripSceneNamespace(otherNode.canonicalId || otherNode.id);
    if (areSameEntity(otherCanon, canonId, otherNode.type === 'label') && otherNode.type === node.type) {
      return;
    }

    const otherDisplay = formatEntityDisplayName(otherNode, otherNode.id, allNodes);
    const selfDisplay = formatEntityDisplayName(selfNode, selfNode.id, allNodes);

    if (otherNode.type === 'label') {
      const lblCanon = normalizeLabelId(otherNode.label || otherCanon) || otherCanon;
      const existing = labelIdsSet.get(lblCanon);
      if (existing) {
        if (!existing.nodeIds.includes(otherNode.id)) existing.nodeIds.push(otherNode.id);
      } else {
        labelIdsSet.set(lblCanon, { canonicalId: lblCanon, name: otherDisplay, nodeIds: [otherNode.id] });
      }
    } else if (otherNode.type === 'genre') {
      const gKey = otherDisplay.toLowerCase();
      if (!genreMap.has(gKey)) {
        genreMap.set(gKey, {
          name: otherDisplay,
          description: otherNode.narrativeSnippet ? stripEmDashes(otherNode.narrativeSnippet) : undefined,
        });
      } else if (otherNode.narrativeSnippet && !genreMap.get(gKey)!.description) {
        genreMap.get(gKey)!.description = stripEmDashes(otherNode.narrativeSnippet);
      }
      return;
    } else if (otherNode.type === 'country') {
      const oKey = otherDisplay.toLowerCase();
      const existing = originMap.get(oKey);
      if (existing) {
        if (!existing.nodeIds.includes(otherNode.id)) existing.nodeIds.push(otherNode.id);
      } else {
        originMap.set(oKey, { label: otherDisplay, nodeIds: [otherNode.id] });
      }
      return;
    } else if (otherNode.type === 'founded') {
      return;
    }

    if (otherNode.type !== 'artist' && otherNode.type !== 'label') return;

    const selfSceneId = selfNode.sceneId || extractSceneIdFromNodeId(selfNode.id) || undefined;
    const otherSceneId = otherNode.sceneId || extractSceneIdFromNodeId(otherNode.id) || undefined;
    const isCrossScene =
      Boolean(link.isCrossSceneBridge) ||
      Boolean(link.bridgeType) ||
      Boolean(selfSceneId && otherSceneId && selfSceneId !== otherSceneId);

    const sceneInfo = resolveSceneLabelInfo(otherSceneId || selfSceneId, populated);
    const sceneRationale = sceneInfo.scene?.synthesisRationale || graphData?.synthesisRationale;

    const rawFwd = isSrcSelf ? link.forwardContext : link.inverseContext;
    const rawInv = isSrcSelf ? link.inverseContext : link.forwardContext;
    const cleanFwd =
      sanitizeDirectionalLinkContext(rawFwd, selfDisplay, otherDisplay) ||
      resolveFallbackRelationContext({
        sourceNode: { id: selfNode.id, type: selfNode.type, label: selfDisplay },
        targetNode: { id: otherNode.id, type: otherNode.type, label: otherDisplay },
        allNodes: allNodes.map((n) => ({ id: n.id, type: n.type, label: formatEntityDisplayName(n, n.id, allNodes) })),
        allLinks,
        synthesisRationale: sceneRationale,
        legacyLinkContext: link.context,
      });
    const cleanInv =
      sanitizeDirectionalLinkContext(rawInv, otherDisplay, selfDisplay) || '';

    const peerKey = `${otherNode.type}:${normalizeEntityCompareKey(otherCanon, otherNode.type === 'label')}`;
    const weight = typeof link.weight === 'number' && Number.isFinite(link.weight) ? link.weight : 0.5;
    const existingEdge = artistAndLabelEdgesByPeer.get(peerKey);

    if (!existingEdge || (isCrossScene && !existingEdge.isCrossScene) || weight > existingEdge.weight) {
      artistAndLabelEdgesByPeer.set(peerKey, {
        peerId: otherNode.id,
        peerCanonicalId: otherCanon,
        peerName: otherDisplay,
        peerType: otherNode.type,
        forwardPredicate: stripEmDashes(cleanFwd),
        inversePredicate: stripEmDashes(cleanInv),
        isCrossScene,
        bridgeType: link.bridgeType,
        weight,
        sceneId: otherSceneId || selfSceneId,
        sceneName: sceneInfo.sceneName,
        isBridgeScene: sceneInfo.isBridgeScene,
      });
    }
  };

  for (const link of allLinks) {
    if (!link) continue;
    const s = getEndpointId(link.source) || (link.sourceNodeId || '');
    const t = getEndpointId(link.target) || (link.targetNodeId || '');
    if (s && t) registerEdge(s, t, link);
  }

  for (const bridge of crossSceneLinks || []) {
    if (!bridge) continue;
    let s = (bridge.sourceNodeId || bridge.source || '').trim();
    let t = (bridge.targetNodeId || bridge.target || '').trim();
    if ((!s || !nodeByLowerId.has(s.toLowerCase())) && bridge.sourceSceneId && bridge.sourceCanonicalId) {
      s = `${bridge.sourceSceneId}::${stripSceneNamespace(bridge.sourceCanonicalId)}`;
    }
    if ((!t || !nodeByLowerId.has(t.toLowerCase())) && bridge.targetSceneId && bridge.targetCanonicalId) {
      t = `${bridge.targetSceneId}::${stripSceneNamespace(bridge.targetCanonicalId)}`;
    }
    if (s && t) registerEdge(s, t, { ...bridge, isCrossSceneBridge: true });
  }

  const allDirectEdges = Array.from(artistAndLabelEdgesByPeer.values()).sort((a, b) => {
    if (a.isCrossScene !== b.isCrossScene) return a.isCrossScene ? -1 : 1;
    return b.weight - a.weight || a.peerName.localeCompare(b.peerName);
  });

  const directArtistEdges = allDirectEdges.filter((e) => e.peerType === 'artist');
  const crossSceneBridgeEdges = allDirectEdges.filter((e) => e.isCrossScene);

  // Build connectedLabels enriched with contextual hooks and labelmates
  const connectedLabels: QaConnectedLabelInfo[] = [];
  for (const lblEntry of labelIdsSet.values()) {
    const lblNodeSet = new Set(lblEntry.nodeIds.map((id) => id.toLowerCase()));
    const mates = new Set<string>();
    for (const link of allLinks) {
      const s = getEndpointId(link.source).toLowerCase();
      const t = getEndpointId(link.target).toLowerCase();
      const mateId = lblNodeSet.has(s) ? t : lblNodeSet.has(t) ? s : '';
      if (!mateId || instanceIdSet.has(mateId)) continue;
      const mateNode = nodeByLowerId.get(mateId);
      if (mateNode && mateNode.type === 'artist') {
        const mateCanon = stripSceneNamespace(mateNode.canonicalId || mateNode.id);
        if (!areSameEntity(mateCanon, canonId, isLabel)) {
          mates.add(formatEntityDisplayName(mateNode, mateNode.id, allNodes));
        }
      }
    }

    let hook: string | undefined;
    for (const s of populated) {
      const h = getSceneSnippetForEntity(s, lblEntry.canonicalId, lblEntry.name, true);
      if (h) {
        hook = h;
        break;
      }
    }
    if (!hook && detailsCache) {
      const lblDetails = resolveNodeDetailsFromCache(detailsCache, lblEntry.canonicalId, 'label');
      if (lblDetails?.recommendationReason) {
        hook = stripEmDashes(lblDetails.recommendationReason);
      }
    }

    connectedLabels.push({
      canonicalId: lblEntry.canonicalId,
      name: lblEntry.name,
      hook,
      labelMates: Array.from(mates).sort().slice(0, 4),
    });
  }

  // Same-origin peers across all scenes
  const sameOriginPeersSet = new Set<string>();
  const originNodeIdSet = new Set<string>();
  for (const o of originMap.values()) {
    for (const oid of o.nodeIds) originNodeIdSet.add(oid.toLowerCase());
  }
  const connectedOrigins = Array.from(originMap.values()).map((o) => o.label);
  const originKeys = connectedOrigins.map((o) => extractCountrySlug(o)).filter((k) => k && k !== 'global');

  for (const n of allNodes) {
    if (n.type !== 'artist') continue;
    const nCanon = stripSceneNamespace(n.canonicalId || n.id);
    if (areSameEntity(nCanon, canonId, isLabel)) continue;
    const nDisplay = formatEntityDisplayName(n, n.id, allNodes);
    const linkedToSameCountryNode = allLinks.some((l) => {
      const s = getEndpointId(l.source).toLowerCase();
      const t = getEndpointId(l.target).toLowerCase();
      return (
        (s === n.id.toLowerCase() && originNodeIdSet.has(t)) ||
        (t === n.id.toLowerCase() && originNodeIdSet.has(s))
      );
    });
    if (linkedToSameCountryNode) {
      sameOriginPeersSet.add(nDisplay);
    } else if (originKeys.length > 0 && n.origin) {
      const peerSlug = extractCountrySlug(n.origin);
      if (peerSlug && originKeys.includes(peerSlug)) {
        sameOriginPeersSet.add(nDisplay);
      }
    }
  }

  // Label on-map roster grouped with scene names
  const rosterByCanon = new Map<string, { name: string; canonicalId: string; sceneNames: Set<string> }>();
  if (isLabel) {
    for (const e of directArtistEdges) {
      const key = normalizeEntityCompareKey(e.peerCanonicalId, false);
      if (!rosterByCanon.has(key)) {
        rosterByCanon.set(key, {
          name: e.peerName,
          canonicalId: e.peerCanonicalId,
          sceneNames: new Set<string>(),
        });
      }
      if (e.sceneName) rosterByCanon.get(key)!.sceneNames.add(e.sceneName);
    }
  }

  return {
    directArtistEdges,
    crossSceneBridgeEdges,
    connectedLabels,
    connectedGenres: Array.from(genreMap.values()),
    connectedOrigins,
    sameOriginPeers: Array.from(sameOriginPeersSet).sort().slice(0, 6),
    onMapRoster: Array.from(rosterByCanon.values()).map((r) => ({
      name: r.name,
      canonicalId: r.canonicalId,
      sceneNames: Array.from(r.sceneNames),
    })),
  };
}

interface DijkstraStepState {
  nodeId: string;
  strength: number;
  hops: number;
  viaCrossover: boolean;
  parentNodeId: string | null;
  edgeKind: 'intra' | 'identity' | 'sonic_lineage' | null;
  predicate: string;
}

export function computeSteppingStonePath(
  sourceArtistId: string,
  targetArtistId: string,
  graphData: GraphData,
  crossSceneLinks: CrossSceneLink[] = [],
  scenes: ProjectScene[] = []
): QaSteppingStonePathResult {
  const allNodes = graphData?.nodes || [];
  const allLinks = graphData?.links || [];
  const populated = (scenes || []).filter((s) => (s?.graphData?.nodes?.length ?? 0) > 0);

  const artistNodes = allNodes.filter((n) => n && n.type === 'artist');
  const artistMap = new Map<string, Node>();
  for (const n of artistNodes) artistMap.set(n.id, n);

  const sourceIds = findAllNodeInstances({ nodes: artistNodes, links: [] }, sourceArtistId, 'artist').map((n) => n.id);
  const targetIds = findAllNodeInstances({ nodes: artistNodes, links: [] }, targetArtistId, 'artist').map((n) => n.id);

  if (sourceIds.length === 0 || targetIds.length === 0) {
    return { dots: 0, strength: 0, hops: null, viaCrossover: false, label: 'Unlinked', bridgeSceneNames: [], steps: [] };
  }

  const getSceneKey = (n?: Node) => (n?.sceneId || extractSceneIdFromNodeId(n?.id || '') || '').toLowerCase();

  const runSearch = (includeBridges: boolean, allowedScene?: string): QaSteppingStonePathResult => {
    const scopeMap = new Map<string, Node>();
    for (const n of artistNodes) {
      if (allowedScene && getSceneKey(n) !== allowedScene) continue;
      scopeMap.set(n.id, n);
    }
    const scopedSources = sourceIds.filter((id) => scopeMap.has(id));
    const scopedTargets = targetIds.filter((id) => scopeMap.has(id));
    if (scopedSources.length === 0 || scopedTargets.length === 0) {
      return { dots: 0, strength: 0, hops: null, viaCrossover: false, label: 'Unlinked', bridgeSceneNames: [], steps: [] };
    }

    type AdjEdge = {
      to: string;
      kind: 'intra' | 'identity' | 'sonic_lineage';
      weight: number;
      forwardContext?: string;
      inverseContext?: string;
      context?: string;
      fromIsSrc: boolean;
    };
    const adj = new Map<string, AdjEdge[]>();
    const addAdj = (u: string, edge: AdjEdge) => {
      const list = adj.get(u) || [];
      list.push(edge);
      adj.set(u, list);
    };

    const seenPair = new Map<string, number>();
    const registerUndirected = (
      u: string,
      v: string,
      kind: 'intra' | 'identity' | 'sonic_lineage',
      weight: number,
      meta: { forwardContext?: string; inverseContext?: string; context?: string }
    ) => {
      if (!u || !v || u === v || !scopeMap.has(u) || !scopeMap.has(v)) return;
      const [a, b] = u < v ? [u, v] : [v, u];
      const key = `${a}||${b}||${kind}`;
      if ((seenPair.get(key) ?? -1) >= weight) return;
      seenPair.set(key, weight);
      addAdj(u, { to: v, kind, weight, ...meta, fromIsSrc: true });
      addAdj(v, { to: u, kind, weight, ...meta, fromIsSrc: false });
    };

    for (const l of allLinks) {
      const s = getEndpointId(l.source) || (l.sourceNodeId || '');
      const t = getEndpointId(l.target) || (l.targetNodeId || '');
      if (!scopeMap.has(s) || !scopeMap.has(t)) continue;
      const isBridge = Boolean(l.isCrossSceneBridge) || Boolean(l.bridgeType);
      if (isBridge && !includeBridges) continue;
      const kind: 'intra' | 'identity' | 'sonic_lineage' = isBridge
        ? l.bridgeType === 'identity'
          ? 'identity'
          : 'sonic_lineage'
        : 'intra';
      const w =
        kind === 'identity'
          ? LINEAGE_IDENTITY_BRIDGE_MULTIPLIER
          : typeof l.weight === 'number' && Number.isFinite(l.weight)
          ? Math.min(1, Math.max(0.1, l.weight))
          : kind === 'sonic_lineage'
          ? 0.85
          : 0.5;
      registerUndirected(s, t, kind, w, {
        forwardContext: l.forwardContext,
        inverseContext: l.inverseContext,
        context: l.context,
      });
    }

    if (includeBridges) {
      for (const b of crossSceneLinks || []) {
        let s = (b.sourceNodeId || b.source || '').trim();
        let t = (b.targetNodeId || b.target || '').trim();
        if ((!s || !scopeMap.has(s)) && b.sourceSceneId && b.sourceCanonicalId) {
          s = `${b.sourceSceneId}::${stripSceneNamespace(b.sourceCanonicalId)}`;
        }
        if ((!t || !scopeMap.has(t)) && b.targetSceneId && b.targetCanonicalId) {
          t = `${b.targetSceneId}::${stripSceneNamespace(b.targetCanonicalId)}`;
        }
        const kind = b.bridgeType === 'identity' ? 'identity' : 'sonic_lineage';
        const w =
          kind === 'identity'
            ? LINEAGE_IDENTITY_BRIDGE_MULTIPLIER
            : typeof b.weight === 'number' && Number.isFinite(b.weight)
            ? Math.min(1, Math.max(0.1, b.weight))
            : 0.85;
        registerUndirected(s, t, kind, w, {
          forwardContext: b.forwardContext,
          inverseContext: b.inverseContext,
        });
      }
    }

    const EPS = 1e-9;
    const isBetter = (cand: DijkstraStepState, cur?: DijkstraStepState): boolean => {
      if (!cur) return true;
      if (cand.strength > cur.strength + EPS) return true;
      if (cur.strength > cand.strength + EPS) return false;
      if (cand.hops < cur.hops) return true;
      if (cand.hops > cur.hops) return false;
      return !cand.viaCrossover && cur.viaCrossover;
    };

    const best = new Map<string, DijkstraStepState>();
    const frontier: DijkstraStepState[] = [];
    for (const sId of scopedSources) {
      const init: DijkstraStepState = {
        nodeId: sId,
        strength: 1.0,
        hops: 0,
        viaCrossover: false,
        parentNodeId: null,
        edgeKind: null,
        predicate: '',
      };
      best.set(sId, init);
      frontier.push(init);
    }

    while (frontier.length > 0) {
      let bestIdx = 0;
      for (let i = 1; i < frontier.length; i++) {
        if (isBetter(frontier[i], frontier[bestIdx])) bestIdx = i;
      }
      const cur = frontier.splice(bestIdx, 1)[0];
      const rec = best.get(cur.nodeId);
      if (rec && !isBetter(cur, rec) && cur !== rec) continue;

      for (const edge of adj.get(cur.nodeId) || []) {
        let nextStrength = 0;
        let nextHops = cur.hops;
        let nextVia = cur.viaCrossover;

        if (edge.kind === 'identity') {
          nextStrength = cur.strength * LINEAGE_IDENTITY_BRIDGE_MULTIPLIER;
          nextVia = true;
        } else if (edge.kind === 'sonic_lineage') {
          nextStrength = cur.strength * edge.weight * LINEAGE_SONIC_BRIDGE_MULTIPLIER;
          nextHops = cur.hops + 1;
          nextVia = true;
        } else {
          nextStrength =
            cur.hops === 0
              ? cur.strength * edge.weight
              : cur.strength * edge.weight * LINEAGE_HOP_DECAY;
          nextHops = cur.hops + 1;
        }
        if (nextStrength <= 0) continue;

        const fromNode = scopeMap.get(cur.nodeId);
        const toNode = scopeMap.get(edge.to);
        const fromName = formatEntityDisplayName(fromNode, cur.nodeId, allNodes);
        const toName = formatEntityDisplayName(toNode, edge.to, allNodes);
        const rawDir = edge.fromIsSrc ? edge.forwardContext : edge.inverseContext;
        const scId = getSceneKey(toNode) || getSceneKey(fromNode);
        const scInfo = resolveSceneLabelInfo(scId, populated);
        const pred =
          sanitizeDirectionalLinkContext(rawDir, fromName, toName) ||
          (edge.kind === 'identity'
            ? ''
            : resolveFallbackRelationContext({
                sourceNode: { id: cur.nodeId, type: 'artist', label: fromName },
                targetNode: { id: edge.to, type: 'artist', label: toName },
                allNodes: allNodes.map((n) => ({
                  id: n.id,
                  type: n.type,
                  label: formatEntityDisplayName(n, n.id, allNodes),
                })),
                allLinks,
                synthesisRationale: scInfo.scene?.synthesisRationale || graphData?.synthesisRationale,
                legacyLinkContext: edge.context,
              }));

        const cand: DijkstraStepState = {
          nodeId: edge.to,
          strength: nextStrength,
          hops: nextHops,
          viaCrossover: nextVia,
          parentNodeId: cur.nodeId,
          edgeKind: edge.kind,
          predicate: stripEmDashes(pred),
        };
        const existing = best.get(edge.to);
        if (isBetter(cand, existing)) {
          best.set(edge.to, cand);
          frontier.push(cand);
        }
      }
    }

    let winner: DijkstraStepState | undefined;
    for (const tId of scopedTargets) {
      const s = best.get(tId);
      if (s && isBetter(s, winner)) winner = s;
    }

    if (!winner || winner.strength <= 0) {
      return { dots: 0, strength: 0, hops: null, viaCrossover: false, label: 'Unlinked', bridgeSceneNames: [], steps: [] };
    }

    const chain: DijkstraStepState[] = [];
    let cursor: DijkstraStepState | undefined = winner;
    const guard = new Set<string>();
    while (cursor && !guard.has(cursor.nodeId)) {
      guard.add(cursor.nodeId);
      chain.unshift(cursor);
      cursor = cursor.parentNodeId ? best.get(cursor.parentNodeId) : undefined;
    }

    const steps: QaSteppingStoneStep[] = [];
    const bridgeSceneNamesSet = new Set<string>();
    for (let i = 1; i < chain.length; i++) {
      const prev = chain[i - 1];
      const curr = chain[i];
      if (curr.edgeKind === 'identity') {
        // Collapse 0-hop twin identity jump between identical artist instances in different scenes
        continue;
      }
      const prevNode = scopeMap.get(prev.nodeId);
      const currNode = scopeMap.get(curr.nodeId);
      const prevName = formatEntityDisplayName(prevNode, prev.nodeId, allNodes);
      const currName = formatEntityDisplayName(currNode, curr.nodeId, allNodes);
      const scId = getSceneKey(currNode) || getSceneKey(prevNode);
      const scInfo = resolveSceneLabelInfo(scId, populated);
      if (scInfo.isBridgeScene) bridgeSceneNamesSet.add(scInfo.sceneName);
      steps.push({
        fromId: prev.nodeId,
        fromName: prevName,
        toId: curr.nodeId,
        toName: currName,
        predicate: curr.predicate,
        sceneId: scId || undefined,
        sceneName: scInfo.sceneName,
        isBridgeScene: scInfo.isBridgeScene,
        isCrossSceneLink: curr.edgeKind === 'sonic_lineage',
      });
    }

    const roundedStrength = Number(winner.strength.toFixed(4));
    let dots: LineageDotCount = 0;
    let label: LineageProximityLabel = 'Unlinked';
    if (roundedStrength >= 0.85) {
      dots = 5;
      label = 'Inner Circle';
    } else if (roundedStrength >= 0.65) {
      dots = 4;
      label = 'Close Peer';
    } else if (roundedStrength >= 0.45) {
      dots = 3;
      label = 'Scene Peer';
    } else if (roundedStrength >= 0.25) {
      dots = 2;
      label = 'Outer Orbit';
    } else if (roundedStrength > 0) {
      dots = 1;
      label = 'Far Edge';
    }

    return {
      dots,
      strength: roundedStrength,
      hops: winner.hops,
      viaCrossover: winner.viaCrossover,
      label,
      bridgeSceneNames: Array.from(bridgeSceneNamesSet),
      steps,
    };
  };

  // Match shared/gravity.ts co-resident intra-scene priority
  const sourceScenes = new Set(sourceIds.map((id) => getSceneKey(artistMap.get(id))).filter(Boolean));
  const sharedScenes = targetIds
    .map((id) => getSceneKey(artistMap.get(id)))
    .filter((sc) => sc && sourceScenes.has(sc));

  if (sharedScenes.length > 0) {
    let bestIntra: QaSteppingStonePathResult | null = null;
    for (const sc of Array.from(new Set(sharedScenes))) {
      const res = runSearch(false, sc);
      if (res.strength > 0) {
        if (!bestIntra || res.strength > bestIntra.strength) bestIntra = res;
      }
    }
    if (bestIntra) return bestIntra;
  }

  return runSearch(true);
}

export function evaluateEntityMarkers(
  node: Node,
  details: NodeDetails | null,
  connectedLabelNames: string[],
  userTaste?: UserTaste,
  detailsCache?: Map<string, NodeDetails>,
  graphData?: GraphData
): QaMarkerMatchSummary[] {
  if (!userTaste || !Array.isArray(userTaste) || !details || node.type === 'label') return [];
  const activeProfiles = userTaste.filter((p) => p && p.isActive);
  if (activeProfiles.length === 0) return [];

  const genreStr = (details?.details?.genre || '').toLowerCase().trim();
  const nodeStyle = (
    details?.details?.style ||
    (details as any)?.style ||
    (node as any)?.style ||
    ''
  )
    .toLowerCase()
    .trim();
  const foundedStr = details?.details?.founded || '';
  const currentCanonId = stripSceneNamespace(node.canonicalId || node.id);
  const currentDisplayName = node.label || details?.details?.artist || currentCanonId;

  return activeProfiles.map((profile) => {
    const matchedCriteria: string[] = [];
    let totalActive = 0;

    const ontologyMatch = evaluateMarkerOntologyMatch({
      profile,
      currentNodeId: currentCanonId,
      currentNodeName: currentDisplayName,
      currentDetails: details,
      connectedLabelNames,
      detailsCache: detailsCache || null,
      graphNodes: graphData?.nodes || [],
    });

    if (profile.favoriteLabel?.trim()) {
      totalActive += 1;
      if (ontologyMatch.labelMatch.matched) {
        const lblDesc = ontologyMatch.labelMatch.isFamilyMatch && ontologyMatch.labelMatch.tooltip
          ? ontologyMatch.labelMatch.tooltip
          : profile.favoriteLabel.trim();
        matchedCriteria.push(`Label (${lblDesc})`);
      }
    }

    if (profile.favoriteGenre?.trim()) {
      totalActive += 1;
      const fav = profile.favoriteGenre.toLowerCase().trim();
      if (genreStr && (genreStr.includes(fav) || fav.includes(genreStr))) {
        matchedCriteria.push(`Genre (${profile.favoriteGenre.trim()})`);
      }
    }

    if (profile.style?.trim()) {
      totalActive += 1;
      const rawStyleTokens = profile.style
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const bio = nodeStyle.length > 0 ? '' : (details?.summary || '').toLowerCase();
      const hook = nodeStyle.length > 0 ? '' : (details?.recommendationReason || '').toLowerCase();
      const matchedTokens = rawStyleTokens.filter((tok) => {
        const tLower = tok.toLowerCase();
        return nodeStyle.length > 0
          ? nodeStyle.includes(tLower) || tLower.includes(nodeStyle)
          : genreStr.includes(tLower) || bio.includes(tLower) || hook.includes(tLower);
      });
      if (matchedTokens.length > 0) {
        matchedCriteria.push(`Style (${matchedTokens.slice(0, 2).join(', ')})`);
      }
    }

    if (profile.favoriteOrigin?.trim()) {
      totalActive += 1;
      if (evaluateOriginMatch(profile.favoriteOrigin, details?.details?.origin)) {
        matchedCriteria.push(`Origin (${profile.favoriteOrigin.trim()})`);
      }
    }

    if (profile.eraMin !== null || profile.eraMax !== null) {
      totalActive += 1;
      if (foundedStr) {
        const yearMatch = foundedStr.match(/\b(19\d{2}|20\d{2})\b/);
        let year = yearMatch ? parseInt(yearMatch[0], 10) : null;
        if (!year) {
          const decMatch = foundedStr.match(/\b(\d{2})s\b/);
          if (decMatch) {
            const d = parseInt(decMatch[1], 10);
            year = d >= 50 ? 1900 + d : 2000 + d;
          }
        }
        if (year) {
          const minOk = profile.eraMin === null || year >= profile.eraMin;
          const maxOk = profile.eraMax === null || year <= profile.eraMax;
          if (minOk && maxOk) matchedCriteria.push(`Founded (${year})`);
        }
      }
    }

    const keywordTerms = parseMarkerKeywords(profile.keywords);
    if (keywordTerms.length > 0) {
      totalActive += 1;
      const membersText = Array.isArray(details?.members)
        ? details.members
            .map((m) => (typeof m === 'string' ? m : (m as any)?.name || ''))
            .join(' ')
        : '';
      const haystack = [
        details?.summary || '',
        details?.recommendationReason || '',
        membersText,
      ].join('\n');
      const matchedKw = keywordTerms.filter((term) => {
        try {
          const re = new RegExp(`(?<![\\p{L}\\p{N}_])${escapeMarkerRegex(term)}(?![\\p{L}\\p{N}_])`, 'iu');
          return re.test(haystack);
        } catch {
          return false;
        }
      });
      if (matchedKw.length > 0) {
        matchedCriteria.push(`Keywords (${matchedKw.slice(0, 2).join(', ')})`);
      }
    }

    return {
      profileName: profile.name,
      matches: matchedCriteria.length,
      totalActive,
      matchedCriteria,
      labelFamilyTooltip: ontologyMatch.labelMatch.isFamilyMatch ? ontologyMatch.labelMatch.tooltip : undefined,
      lineageHits: [],
    };
  });
}

export function buildQaEntityContext(
  currentNode: Node,
  detailsCache: Map<string, NodeDetails>,
  graphData: GraphData,
  qaContext?: QaChatContextInput
): QaEntityContext {
  const scenes = qaContext?.scenes || [];
  const populatedScenes = scenes.filter((s) => (s?.graphData?.nodes?.length ?? 0) > 0);
  const crossSceneLinks = qaContext?.crossSceneLinks || [];
  const overarchingRationale = stripEmDashes(qaContext?.overarchingRationale || '').trim();
  const projectName = qaContext?.projectName || '';
  const seedArtists = qaContext?.seedArtists || [];
  const activeSceneId = qaContext?.activeSceneId;

  const isLabel = currentNode.type === 'label';
  const canonId = stripSceneNamespace(currentNode.canonicalId || currentNode.id);
  const displayName = formatEntityDisplayName(currentNode, currentNode.id, graphData?.nodes || []);
  const details = resolveNodeDetailsFromCache(detailsCache, currentNode, currentNode.type);

  const scenePresences = collectPerSceneSnippets(currentNode, scenes, graphData);
  const inAnyBridgeScene = scenePresences.some((p) => p.isBridgeScene);

  const edgeBundle = collectEntityEdgeContexts(
    currentNode,
    graphData,
    scenes,
    crossSceneLinks,
    detailsCache
  );

  // Also fold any direct label field from details if graph edges omitted it (never currentNode.label!)
  const detailsLabelRaw = (details?.details as any)?.label;
  if (!isLabel && typeof detailsLabelRaw === 'string' && detailsLabelRaw.trim()) {
    const cleanLbl = cleanLabelDisplayName(detailsLabelRaw.trim(), graphData?.nodes || []);
    if (cleanLbl && !edgeBundle.connectedLabels.some((l) => l.name.toLowerCase() === cleanLbl.toLowerCase())) {
      edgeBundle.connectedLabels.push({
        canonicalId: normalizeLabelId(cleanLbl),
        name: cleanLbl,
        labelMates: [],
      });
    }
  }

  const primaryHook =
    scenePresences.find((p) => p.snippet)?.snippet ||
    (currentNode.narrativeSnippet ? stripEmDashes(currentNode.narrativeSnippet) : '') ||
    (details?.recommendationReason ? stripEmDashes(details.recommendationReason) : '');

  const sonicDna = !isLabel ? sanitizeSonicDna(details?.sonicDna) : undefined;
  const sonicDnaSummary = sonicDna ? describeSonicDna(sonicDna) : '';

  const rankedRoots: RankedGravityTargetRoot[] = !isLabel
    ? resolveGravityTargetRoots({
        artistId: canonId,
        activeSceneId,
        nodes: graphData?.nodes || [],
        links: graphData?.links || [],
        crossSceneLinks,
        scenes,
        seedArtists,
        excludeSelf: true,
      })
    : [];

  const rootGravity: QaRootGravitySummary[] = rankedRoots.map((root) => {
    const pathInfo = computeSteppingStonePath(
      canonId,
      root.canonicalId,
      graphData,
      crossSceneLinks,
      scenes
    );
    const rootDetails = resolveNodeDetailsFromCache(detailsCache, root.canonicalId, 'artist');
    const sound = computeSoundSimilarity(sonicDna, rootDetails?.sonicDna);
    const axisComp = compareSonicDnaAxes(sonicDna, rootDetails?.sonicDna);
    const rootSceneInfo = resolveSceneLabelInfo(root.primarySceneId, populatedScenes);

    return {
      rootCanonicalId: root.canonicalId,
      rootName: root.displayName,
      primarySceneName: rootSceneInfo.sceneName,
      isActiveSceneRoot: root.isActiveSceneRoot,
      lineage:
        pathInfo.strength > 0
          ? pathInfo
          : {
              dots: root.lineage.dots,
              strength: root.lineage.strength,
              hops: root.lineage.hops,
              viaCrossover: root.lineage.viaCrossover,
              label: root.lineage.label,
              bridgeSceneNames: [],
              steps: [],
            },
      sound,
      sharedAxesText: axisComp.sharedText,
      contrastAxesText: axisComp.contrastText,
    };
  });

  const markerMatches = evaluateEntityMarkers(
    currentNode,
    details,
    edgeBundle.connectedLabels.map((l) => l.name),
    qaContext?.userTaste,
    detailsCache,
    graphData
  );

  const projectOntologyReceipts = computeProjectOntologyReceipts({
    nodes: graphData?.nodes || [],
    detailsCache,
    scenes: populatedScenes,
    prioritizeCrossScene: populatedScenes.length >= 2,
  });
  const entityOntologyReceipts = filterReceiptsForEntity(projectOntologyReceipts, canonId, 6);

  const genre = stripEmDashes(details?.details?.genre || (currentNode as any).genre || '').trim();
  const style = stripEmDashes(details?.details?.style || (details as any)?.style || (currentNode as any).style || '').trim();
  const origin = stripEmDashes(
    details?.details?.origin ||
      currentNode.origin ||
      edgeBundle.connectedOrigins[0] ||
      ''
  ).trim();
  const founded = stripEmDashes(details?.details?.founded || (currentNode as any).founded || '').trim();

  return {
    node: currentNode,
    canonicalId: canonId,
    displayName,
    isLabel,
    details,
    graphData,
    detailsCache,
    scenes,
    populatedScenes,
    crossSceneLinks,
    overarchingRationale,
    projectName,
    activeSceneId,
    scenePresences,
    inAnyBridgeScene,
    primaryHook,
    directArtistEdges: edgeBundle.directArtistEdges,
    crossSceneBridgeEdges: edgeBundle.crossSceneBridgeEdges,
    connectedLabels: edgeBundle.connectedLabels,
    connectedGenres: edgeBundle.connectedGenres,
    connectedOrigins: edgeBundle.connectedOrigins,
    sameOriginPeers: edgeBundle.sameOriginPeers,
    onMapRoster: edgeBundle.onMapRoster,
    sonicDna,
    sonicDnaSummary,
    rootGravity,
    markerMatches,
    projectOntologyReceipts,
    entityOntologyReceipts,
    genre,
    style,
    origin,
    founded,
  };
}

export const toNotableArtistKey = (name: string): string =>
  stripSceneNamespace(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .substring(0, 256);

export function getFilteredNotableArtists(
  details: NodeDetails | null | undefined,
  node?: Node | null,
  isLabel = false
): string[] {
  const rawNotable = details?.details?.notableArtists;
  if (!Array.isArray(rawNotable) || rawNotable.length === 0) return [];

  if (isLabel) {
    return rawNotable
      .filter((name): name is string => typeof name === 'string' && name.trim().length > 0)
      .map((name) => name.trim());
  }

  const currentArtistLower = String(
    details?.details?.artist || (details as any)?.artist || node?.label || node?.id || ''
  )
    .trim()
    .toLowerCase();
  const currentArtistNorm = toNotableArtistKey(currentArtistLower);

  const memberNamesSet = new Set<string>();
  const memberNormsSet = new Set<string>();

  if (Array.isArray(details?.members)) {
    details!.members!.forEach((m: any) => {
      const raw = typeof m === 'string' ? m : (typeof m?.name === 'string' ? m.name : '');
      const clean = raw.replace(/\s*\(.*?\)/g, '').trim().toLowerCase();
      if (clean) {
        memberNamesSet.add(clean);
        memberNormsSet.add(toNotableArtistKey(clean));
      }
    });
  }

  return rawNotable
    .filter((artistName): artistName is string => {
      if (typeof artistName !== 'string' || !artistName.trim()) return false;
      const lower = artistName.trim().toLowerCase();
      const norm = toNotableArtistKey(artistName);

      if (lower === currentArtistLower || (norm && norm === currentArtistNorm)) {
        return false;
      }
      if (memberNamesSet.has(lower) || (norm && memberNormsSet.has(norm))) {
        return false;
      }
      return true;
    })
    .map((name) => name.trim());
}

export function lookupNotableArtistNote(
  notes: Record<string, string> | undefined | null,
  artistName: string
): string | undefined {
  if (!notes || typeof notes !== 'object' || Array.isArray(notes) || !artistName) return undefined;
  const slug = toNotableArtistKey(artistName);
  if (slug && typeof notes[slug] === 'string' && notes[slug].trim()) {
    return notes[slug].trim();
  }
  const exact = notes[artistName];
  if (typeof exact === 'string' && exact.trim()) {
    return exact.trim();
  }
  const lowerTarget = artistName.trim().toLowerCase();
  for (const [k, v] of Object.entries(notes)) {
    if (typeof v !== 'string' || !v.trim()) continue;
    if (k.trim().toLowerCase() === lowerTarget || toNotableArtistKey(k) === slug) {
      return v.trim();
    }
  }
  return undefined;
}

export function buildQaChipPlan(
  node: Node,
  details: NodeDetails | null,
  graphData: GraphData,
  detailsCache: Map<string, NodeDetails>,
  qaContext?: QaChatContextInput
): QaChipPlan {
  const isLabel = node.type === 'label';
  const scenes = qaContext?.scenes || [];
  const populatedScenes = scenes.filter((s) => (s?.graphData?.nodes?.length ?? 0) > 0);
  const crossSceneLinks = qaContext?.crossSceneLinks || [];
  const presences = collectPerSceneSnippets(node, scenes, graphData);
  const edgeBundle = collectEntityEdgeContexts(node, graphData, scenes, crossSceneLinks, detailsCache);

  const isMultiScene = populatedScenes.length >= 2;
  const bridgesScenes =
    isMultiScene &&
    (presences.length >= 2 ||
      presences.some((p) => p.isBridgeScene) ||
      edgeBundle.crossSceneBridgeEdges.length > 0);

  const eligibleChips: string[] = [];

  if (isLabel) {
    if (bridgesScenes) {
      eligibleChips.push('How do they bridge the scenes?');
    }
    eligibleChips.push('What is their legacy in the scene?');
    eligibleChips.push('Who are their most notable artists?');
    eligibleChips.push('What genres do they specialize in?');
  } else {
    if (bridgesScenes) {
      eligibleChips.push('How do they bridge the scenes?');
    }

    const canonId = stripSceneNamespace(node.canonicalId || node.id);
    const rankedRoots = resolveGravityTargetRoots({
      artistId: canonId,
      activeSceneId: qaContext?.activeSceneId,
      nodes: graphData?.nodes || [],
      links: graphData?.links || [],
      crossSceneLinks,
      scenes,
      seedArtists: qaContext?.seedArtists,
      excludeSelf: true,
    });
    if (rankedRoots.length === 1) {
      eligibleChips.push(`How close are they to ${rankedRoots[0].displayName}?`);
    } else if (rankedRoots.length >= 2) {
      eligibleChips.push('Gravity vs. roots?');
    }

    eligibleChips.push('What sound do they have?');
    eligibleChips.push('Their role here?');

    if (getFilteredNotableArtists(details, node, false).length > 0) {
      eligibleChips.push("Who's in their Scene Circle?");
    }
  }

  return {
    eligibleChips,
    visibleChips: eligibleChips,
    overflowChips: [],
  };
}

export function buildConnectionDropdownGroups(
  node: Node,
  graphData: GraphData,
  scenes: ProjectScene[] = [],
  crossSceneLinks: CrossSceneLink[] = []
): QaConnectionDropdownGroup[] {
  if (!node || node.type !== 'artist') return [];

  const allNodes = graphData?.nodes || [];
  const canonSelf = stripSceneNamespace(node.canonicalId || node.id);
  const seenCanon = new Set<string>();
  const selfNorm = normalizeEntityCompareKey(canonSelf, false);
  if (selfNorm) seenCanon.add(selfNorm);

  const edgeBundle = collectEntityEdgeContexts(node, graphData, scenes, crossSceneLinks);

  const directPeers: string[] = [];
  for (const edge of edgeBundle.directArtistEdges) {
    const norm = normalizeEntityCompareKey(edge.peerCanonicalId, false);
    if (!norm || seenCanon.has(norm)) continue;
    seenCanon.add(norm);
    directPeers.push(edge.peerName);
  }

  const projectRoots: string[] = [];
  const roots = collectProjectGravityRoots({ nodes: allNodes, scenes });
  for (const root of roots) {
    if (areSameEntity(root.canonicalId, canonSelf, false)) continue;
    const norm = normalizeEntityCompareKey(root.canonicalId, false);
    if (!norm || seenCanon.has(norm)) continue;
    seenCanon.add(norm);
    projectRoots.push(root.displayName);
  }

  const otherScenePeers: string[] = [];
  const populated = scenes.filter((s) => (s?.graphData?.nodes?.length ?? 0) > 0);
  if (populated.length >= 2) {
    for (const n of allNodes) {
      if (n.type !== 'artist') continue;
      const nCanon = stripSceneNamespace(n.canonicalId || n.id);
      const norm = normalizeEntityCompareKey(nCanon, false);
      if (!norm || seenCanon.has(norm)) continue;
      seenCanon.add(norm);
      otherScenePeers.push(formatEntityDisplayName(n, n.id, allNodes));
    }
    otherScenePeers.sort((a, b) => a.localeCompare(b));
  }

  const groups: QaConnectionDropdownGroup[] = [];
  if (directPeers.length > 0) {
    groups.push({ label: 'Direct Connections', peers: directPeers });
  }
  if (projectRoots.length > 0) {
    groups.push({ label: 'Project Roots', peers: projectRoots });
  }
  if (otherScenePeers.length > 0) {
    groups.push({ label: 'Across Other Scenes', peers: otherScenePeers });
  }
  return groups;
}

const LEGACY_AND_CURRENT_INSTANT_PROMPTS = new Set([
  'where are they from?',
  'what sound do they have?',
  'what labels are they on?',
  'recent history?',
  'their role here?',
  "who's in their scene circle?",
  'how do they bridge the scenes?',
  'gravity vs. roots?',
  'how do they match my markers?',
  'what is their legacy in the scene?',
  'what genres do they specialize in?',
  'who are their most notable artists?',
  'when were they founded and where?',
]);

const isLegacyInstantPrompt = (text: string): boolean => {
  const lower = (text || '').trim().toLowerCase();
  if (!lower) return false;
  if (LEGACY_AND_CURRENT_INSTANT_PROMPTS.has(lower)) return true;
  if (lower.startsWith('what is the connection to ')) return true;
  if (lower.startsWith('how close are they to ')) return true;
  return false;
};

export function filterLiveChatHistory(history: QaChatMessage[]): ChatMessage[] {
  if (!Array.isArray(history) || history.length === 0) return [];

  const liveOnly: ChatMessage[] = [];
  let skipNextModelIfInstant = false;

  for (const msg of history) {
    if (!msg) continue;
    if (msg.mode === 'instant') {
      skipNextModelIfInstant = msg.role === 'user';
      continue;
    }
    if (msg.mode === 'live') {
      skipNextModelIfInstant = false;
      liveOnly.push({ role: msg.role, text: msg.text, timestamp: msg.timestamp });
      continue;
    }

    // Legacy untagged message fallback
    if (msg.role === 'user' && isLegacyInstantPrompt(msg.text)) {
      skipNextModelIfInstant = true;
      continue;
    }
    if (msg.role === 'model' && skipNextModelIfInstant) {
      skipNextModelIfInstant = false;
      continue;
    }
    skipNextModelIfInstant = false;
    liveOnly.push({ role: msg.role, text: msg.text, timestamp: msg.timestamp });
  }

  return liveOnly.slice(-6);
}

const clampBriefText = (text: string, maxLen: number): string => {
  const cleaned = stripMarkdownPlain(text);
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, Math.max(0, maxLen - 3)).trim()}...`;
};

export function buildDeepWebProjectBrief(ctx: QaEntityContext): string {
  const lines: string[] = [];

  // 1. [SUBJECT ENTITY] (<= 1,350 chars)
  const subjectLines: string[] = [];
  const sceneBadges = ctx.scenePresences.map((p) =>
    p.isBridgeScene ? `${p.sceneName} [BRIDGE SCENE]` : p.sceneName
  );
  subjectLines.push(
    `Name: ${ctx.displayName} (${ctx.isLabel ? 'Record Label' : 'Artist'})` +
      (sceneBadges.length > 0 ? ` | Scenes: ${sceneBadges.join(', ')}` : '')
  );

  if (ctx.genre) {
    const primaryGenreDef = ctx.connectedGenres.find((g) => g.description)?.description;
    subjectLines.push(
      `Genre: ${ctx.genre}` +
        (primaryGenreDef ? ` (${clampBriefText(primaryGenreDef, 140)})` : '')
    );
  }
  if (ctx.style && !ctx.isLabel) subjectLines.push(`Style: ${ctx.style}`);
  if (!ctx.isLabel && ctx.connectedLabels.length > 0) {
    const lblText = ctx.connectedLabels
      .slice(0, 4)
      .map((l) => (l.hook ? `${l.name} (${clampBriefText(l.hook, 90)})` : l.name))
      .join('; ');
    subjectLines.push(`Connected Labels: ${lblText}`);
  }
  if (ctx.origin || ctx.founded) {
    subjectLines.push(
      [ctx.origin ? `Origin: ${ctx.origin}` : '', ctx.founded ? `Founded: ${ctx.founded}` : '']
        .filter(Boolean)
        .join(' | ')
    );
  }

  const hooks = ctx.scenePresences
    .filter((p) => p.snippet)
    .map((p) => (ctx.populatedScenes.length >= 2 ? `[${p.sceneName}] ${p.snippet}` : p.snippet!));
  if (hooks.length > 0) {
    subjectLines.push(`Curator Hooks: ${clampBriefText(hooks.join(' / '), 240)}`);
  } else if (ctx.primaryHook) {
    subjectLines.push(`Curator Hook: ${clampBriefText(ctx.primaryHook, 220)}`);
  }

  if (!ctx.isLabel && ctx.sonicDna) {
    const axesRaw = SONIC_DNA_AXES.map((a) => `${a}:${ctx.sonicDna![a]}`).join(', ');
    subjectLines.push(`Sonic DNA (1-10): ${axesRaw}. ${ctx.sonicDnaSummary}`);
  }

  if (!ctx.isLabel && Array.isArray(ctx.details?.members) && ctx.details!.members!.length > 0) {
    subjectLines.push(`Members: ${ctx.details!.members!.slice(0, 6).join(', ')}`);
  }
  if (!ctx.isLabel && Array.isArray(ctx.details?.producers) && ctx.details!.producers!.length > 0) {
    subjectLines.push(`Producers: ${ctx.details!.producers!.slice(0, 4).join(', ')}`);
  }
  if (ctx.isLabel) {
    const labelOntParts: string[] = [];
    if (Array.isArray(ctx.details?.founders) && ctx.details!.founders!.length > 0) {
      labelOntParts.push(`Founders: ${ctx.details!.founders!.slice(0, 3).join(', ')}`);
    }
    if (typeof ctx.details?.details?.parentLabel === 'string' && ctx.details.details.parentLabel.trim()) {
      labelOntParts.push(`Parent Label: ${ctx.details.details.parentLabel.trim()}`);
    }
    if (labelOntParts.length > 0) {
      subjectLines.push(labelOntParts.join(' | '));
    }
  }
  if (Array.isArray(ctx.details?.discography) && ctx.details!.discography!.length > 0) {
    const discogList = ctx.details!.discography!;
    const showEssentialTag = !ctx.isLabel && discogList.length >= 4;
    const albums = discogList
      .slice(0, 5)
      .map((a) => {
        const isEss = showEssentialTag && a.isEssential === true;
        if (a.releaseYear && isEss) return `${a.albumName} (${a.releaseYear}, Essential)`;
        if (a.releaseYear) return `${a.albumName} (${a.releaseYear})`;
        if (isEss) return `${a.albumName} (Essential)`;
        return a.albumName;
      })
      .join(', ');
    const isClassical =
      !ctx.isLabel &&
      isPreRecordingClassicalComposer(ctx.details?.details?.genre, ctx.details?.details?.founded);
    const sectionLabel = ctx.isLabel
      ? 'Key Catalog Releases'
      : isClassical
        ? 'Selected Works'
        : 'Discography';
    subjectLines.push(`${sectionLabel}: ${albums}`);
  }
  if (ctx.isLabel && ctx.onMapRoster.length > 0) {
    subjectLines.push(
      `On-Map Roster: ${ctx.onMapRoster
        .slice(0, 6)
        .map((r) => (r.sceneNames.length > 0 ? `${r.name} (${r.sceneNames.join('/')})` : r.name))
        .join(', ')}`
    );
  } else if (
    Array.isArray(ctx.details?.details?.notableArtists) &&
    ctx.details!.details!.notableArtists!.length > 0
  ) {
    subjectLines.push(
      `${ctx.isLabel ? 'Broader Roster' : 'Scene Circle'}: ${ctx.details!.details!.notableArtists!
        .slice(0, 6)
        .join(', ')}`
    );
  }
  if (ctx.details?.summary) {
    subjectLines.push(`Bio: ${clampBriefText(ctx.details.summary, 350)}`);
  }

  const subjectRaw = subjectLines.join('\n');
  const subjectBlock = `[SUBJECT ENTITY]\n${subjectRaw.length <= 1350 ? subjectRaw : `${subjectRaw.slice(0, 1347).trim()}...`}`;
  lines.push(subjectBlock);

  // 2. [DIRECT CONNECTIONS] (max 10, <= 900 chars)
  if (ctx.directArtistEdges.length > 0) {
    const edgeRows = ctx.directArtistEdges.slice(0, 10).map((e) => {
      const tag = e.isCrossScene ? '[BRIDGE] ' : '';
      return `- ${tag}${e.peerName}: ${e.forwardPredicate}`;
    });
    const edgeBlock = `[DIRECT CONNECTIONS]\n${edgeRows.join('\n')}`.slice(0, 900);
    lines.push(edgeBlock);
  }

  // 3. [GRAVITY & STEPPING-STONE PATHS] (artists only, max 5 roots, <= 750 chars)
  if (!ctx.isLabel && ctx.rootGravity.length > 0) {
    const gravRows = ctx.rootGravity.slice(0, 5).map((g) => {
      const hopStr =
        g.lineage.hops !== null ? `${g.lineage.hops} hop${g.lineage.hops === 1 ? '' : 's'}` : 'unlinked';
      const pathChain =
        g.lineage.steps.length >= 2
          ? ` via ${g.lineage.steps.map((s) => (s.isBridgeScene ? `${s.toName} [${s.sceneName}]` : s.toName)).join(' -> ')}`
          : '';
      const soundPart = g.sound
        ? ` | Sound ${g.sound.dots}/5 ${g.sound.label}` +
          (g.sharedAxesText ? ` (shared: ${g.sharedAxesText})` : '') +
          (g.contrastAxesText ? ` (contrast: ${g.contrastAxesText})` : '')
        : '';
      return `- vs. ${g.rootName} (${g.primarySceneName}): Lineage ${g.lineage.dots}/5 ${g.lineage.label} (${hopStr})${pathChain}${soundPart}`;
    });
    lines.push(`[GRAVITY & STEPPING-STONE PATHS]\n${gravRows.join('\n')}`.slice(0, 750));
  }

  // 4. [PROJECT CONSTELLATION] (scales 1 -> 5 scenes, <= 1,500 chars)
  const constLines: string[] = [];
  if (ctx.projectName) {
    constLines.push(`Project: "${ctx.projectName}" (${Math.max(1, ctx.populatedScenes.length)} scene${ctx.populatedScenes.length === 1 ? '' : 's'})`);
  }
  if (ctx.populatedScenes.length > 0) {
    ctx.populatedScenes.slice(0, 5).forEach((s, idx) => {
      const sName = getSceneDisplayName(s, idx);
      const isBridge = isCrossoverSceneOnBoard(s, ctx.populatedScenes);
      const roots = resolveSceneSeedList(s).map((r) => cleanArtistDisplayName(r, s.graphData?.nodes || []));
      const artistCount = (s.graphData?.nodes || []).filter((n) => n.type === 'artist').length;
      const tag = isBridge ? '[BRIDGE SCENE] ' : '';
      constLines.push(
        `- Scene ${idx + 1}: ${tag}"${sName}" (Roots: ${roots.join(', ') || 'None'}; ${artistCount} artists)`
      );
    });
  }
  const activePresence =
    ctx.scenePresences.find((p) => p.sceneId === ctx.activeSceneId?.toLowerCase()) ||
    ctx.scenePresences[0];
  if (activePresence?.synthesisRationale) {
    constLines.push(
      `Active Scene Narrative (${activePresence.sceneName}): ${clampBriefText(activePresence.synthesisRationale, 280)}`
    );
  }
  if (ctx.populatedScenes.length >= 2 && ctx.overarchingRationale) {
    constLines.push(`Overarching Multi-Scene Thesis: ${clampBriefText(ctx.overarchingRationale, 380)}`);
  }
  if (ctx.populatedScenes.length >= 2 && ctx.crossSceneLinks.length > 0) {
    const bridgeLines = ctx.crossSceneLinks.slice(0, 5).map((b) => {
      const sName = cleanArtistDisplayName(stripSceneNamespace(b.sourceCanonicalId || b.source || ''), ctx.graphData?.nodes || []);
      const tName = cleanArtistDisplayName(stripSceneNamespace(b.targetCanonicalId || b.target || ''), ctx.graphData?.nodes || []);
      const pred = stripEmDashes(b.forwardContext || 'links to');
      return `${sName} ${pred} ${tName}`;
    });
    constLines.push(`Key Cross-Scene Bridges: ${bridgeLines.join('; ')}`);
  }
  if (constLines.length > 0) {
    lines.push(`[PROJECT CONSTELLATION]\n${constLines.join('\n')}`.slice(0, 1500));
  }

  // 5. [VERIFIED ONTOLOGY RECEIPTS] (omitted when none, <= 450 chars)
  if (Array.isArray(ctx.entityOntologyReceipts) && ctx.entityOntologyReceipts.length > 0) {
    const receiptLines = formatOntologyReceiptsForPrompt(ctx.entityOntologyReceipts, 5);
    lines.push(`[VERIFIED ONTOLOGY RECEIPTS]\n${receiptLines.join('\n')}`.slice(0, 450));
  }

  // 6. [USER MARKERS] (omitted when none, <= 250 chars)
  if (ctx.markerMatches.length > 0) {
    const markerLines = ctx.markerMatches
      .slice(0, 3)
      .map((m) => {
        const lineageNote = m.lineageHits && m.lineageHits.length > 0
          ? `; ${m.lineageHits.slice(0, 2).map((h) => h.label).join(', ')}`
          : '';
        return (
          `- ${m.profileName}: ${m.matches}/${m.totalActive} hits` +
          (m.matchedCriteria.length > 0 ? ` (${m.matchedCriteria.join(', ')}${lineageNote})` : (lineageNote ? ` (${lineageNote.slice(2)})` : ''))
        );
      });
    lines.push(`[USER MARKERS]\n${markerLines.join('\n')}`.slice(0, 250));
  }

  const combined = stripEmDashes(lines.join('\n\n'));
  return combined.length <= 5400 ? combined : `${combined.slice(0, 5397)}...`;
}

// --- Pass 9.1: Natural-Language Prose & Ephemeral Persistence Helpers ---

export function formatNaturalList(items: string[]): string {
  const cleaned = (items || []).map((s) => s.trim()).filter(Boolean);
  if (cleaned.length === 0) return '';
  if (cleaned.length === 1) return cleaned[0];
  if (cleaned.length === 2) return `${cleaned[0]} and ${cleaned[1]}`;
  return `${cleaned.slice(0, -1).join(', ')}, and ${cleaned[cleaned.length - 1]}`;
}

export function formatSceneLabel(
  sceneName: string,
  isBridgeScene: boolean,
  opts?: { withArticle?: boolean }
): string {
  const name = (sceneName || '').trim() || 'Scene 1';
  if (!isBridgeScene) return name;
  if (/^bridge scene$/i.test(name)) {
    return opts?.withArticle ? 'the Bridge Scene' : 'Bridge Scene';
  }
  if (/\bbridge\b/i.test(name)) {
    return name;
  }
  return `${name} (Bridge Scene)`;
}

export function ensureSentence(text: string): string {
  let cleaned = stripEmDashes((text || '').trim())
    .replace(/\s+/g, ' ')
    .replace(/\(\s*([^)]*?)[.!?]+\s*\)[.!?]*$/g, '$1.')
    .replace(/([.!?]){2,}$/g, '$1')
    .replace(/[,;:]\s*$/, '');
  if (!cleaned) return '';
  if (!/[.!?]$/.test(cleaned)) {
    cleaned += '.';
  }
  return cleaned;
}

export function polishInstantProse(text: string): string {
  return stripEmDashes(text || '')
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((paragraph) =>
      paragraph
        .replace(/\*\*(.*?)\*\*/g, '$1')
        .replace(/\*(.*?)\*/g, '$1')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/\.\)\./g, '.')
        .replace(/\)\./g, ').')
        .replace(/\.\.+/g, '.')
        .replace(/\s+([.,!?;:])/g, '$1')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter(Boolean)
    .join('\n\n');
}

const SONIC_AXIS_LOW_KEEPING_PHRASES: Record<SonicDnaAxis, string> = {
  aggression: 'aggression low',
  atmosphere: 'production stripped-back',
  melody: 'traditional melody sparse',
  experimentation: 'songcraft grounded',
  electronic: 'electronics minimal',
  drive: 'pacing unhurried',
};

const STEP_WORD_MAP: Record<number, string> = {
  2: 'two',
  3: 'three',
  4: 'four',
  5: 'five',
};

const formatStepCountWord = (count: number): string =>
  STEP_WORD_MAP[count] || String(count);

export function describeSonicDnaNatural(rawDna?: unknown): string {
  const dna = sanitizeSonicDna(rawDna);
  if (!dna) return '';

  const rankedHigh = [...SONIC_DNA_AXES]
    .map((axis) => ({ axis, val: dna[axis] }))
    .sort((a, b) => b.val - a.val);

  const highs = rankedHigh.filter((item) => item.val >= 7).slice(0, 3);
  const lows = [...SONIC_DNA_AXES]
    .map((axis) => ({ axis, val: dna[axis] }))
    .filter((item) => item.val <= 3)
    .sort((a, b) => a.val - b.val)
    .slice(0, 2);

  const highLabels = (highs.length > 0 ? highs : rankedHigh.slice(0, 2)).map(
    (item) => SONIC_AXIS_LABELS[item.axis]
  );

  let text = `Sonically, they lean heavily into ${formatNaturalList(highLabels)}`;
  if (lows.length > 0) {
    const lowDescriptions = lows.map((l) => SONIC_AXIS_LOW_KEEPING_PHRASES[l.axis]);
    text += ` while keeping ${formatNaturalList(lowDescriptions)}`;
  }
  return `${text}.`;
}

export function narrateSonicComparison(
  nameA: string,
  nameB: string,
  dnaA?: unknown,
  dnaB?: unknown,
  sound?: SoundSimilarityResult | null,
  opts?: { subject?: 'They' | 'The two' }
): string {
  if (!sound) return '';

  const subject = opts?.subject || 'They';
  const parsedA = sanitizeSonicDna(dnaA);
  const parsedB = sanitizeSonicDna(dnaB);

  let tierPhrase = 'share a common sonic pulse';
  if (sound.dots === 5) tierPhrase = 'are near sonic twins';
  else if (sound.dots === 4) tierPhrase = 'share a closely matched sound';
  else if (sound.dots === 3) tierPhrase = 'share a common sonic pulse';
  else if (sound.dots === 2) tierPhrase = 'carry only distant sonic echoes of one another';
  else if (sound.dots === 1) tierPhrase = 'occupy opposite ends of the sonic spectrum';

  if (!parsedA || !parsedB) {
    return `${nameA} and ${nameB} ${tierPhrase}.`;
  }

  const comparisons = SONIC_DNA_AXES.map((axis) => ({
    axis,
    a: parsedA[axis],
    b: parsedB[axis],
    delta: Math.abs(parsedA[axis] - parsedB[axis]),
    avg: (parsedA[axis] + parsedB[axis]) / 2,
  }));

  if (sound.dots >= 3) {
    const shared = comparisons
      .filter((c) => c.delta <= 2 && c.avg >= 6)
      .sort((x, y) => x.delta - y.delta || y.avg - x.avg)
      .slice(0, 2);
    const chosen = shared.length > 0 ? shared : [...comparisons].sort((x, y) => x.delta - y.delta).slice(0, 2);
    const axisList = formatNaturalList(chosen.map((c) => SONIC_AXIS_LABELS[c.axis]));
    return `${subject} ${tierPhrase}${axisList ? `, anchored by ${axisList}` : ''}.`;
  }

  const aHigher = comparisons
    .filter((c) => c.a - c.b >= 2)
    .sort((x, y) => (y.a - y.b) - (x.a - x.b))
    .slice(0, 2)
    .map((c) => SONIC_AXIS_LABELS[c.axis]);

  const bHigher = comparisons
    .filter((c) => c.b - c.a >= 2)
    .sort((x, y) => (y.b - y.a) - (x.b - x.a))
    .slice(0, 2)
    .map((c) => SONIC_AXIS_LABELS[c.axis]);

  if (aHigher.length > 0 && bHigher.length > 0) {
    return `${subject} ${tierPhrase}, with ${nameA} leaning far more into ${formatNaturalList(aHigher)} while ${nameB} pushes harder on ${formatNaturalList(bHigher)}.`;
  }
  return `${subject} ${tierPhrase}.`;
}

export function narrateLineageProximity(
  nameA: string,
  nameB: string,
  path: QaSteppingStonePathResult,
  opts?: { usePronoun?: boolean }
): string {
  const usePronoun = Boolean(opts?.usePronoun);
  if (path.dots === 0 || path.hops === null) {
    return usePronoun
      ? `They share no direct lineage link with ${nameB} on this map`
      : `${nameA} and ${nameB} have no direct lineage link connecting them on this map`;
  }
  switch (path.dots) {
    case 5:
      return usePronoun
        ? `They sit inside ${nameB}'s inner lineage circle`
        : `${nameA} sits inside ${nameB}'s inner lineage circle`;
    case 4:
      return usePronoun
        ? 'The two are close scene peers'
        : `${nameA} and ${nameB} are close scene peers`;
    case 3:
      return usePronoun
        ? 'The two share close scene lineage'
        : `${nameA} and ${nameB} share close scene lineage`;
    case 2:
      return usePronoun
        ? `They sit in the outer orbit of ${nameB}'s lineage`
        : `${nameA} sits in the outer orbit of ${nameB}'s lineage`;
    case 1:
    default:
      return usePronoun
        ? `They sit at the far edge of ${nameB}'s lineage`
        : `${nameA} sits at the far edge of ${nameB}'s lineage`;
  }
}

const AUX_LEAD_RE = /^(?:was|were|is|are|has|have|had)\b/i;
const PASSIVE_PARTICIPLE_RE =
  /^(?:conceived|influenced|inspired|formed|founded|co-founded|produced|co-produced|signed|led|fronted|rooted|born|created|driven|shaped|built|anchored|championed|mentored|discovered|backed|distributed|released|recorded|mixed|mastered|spun|forged|molded|steered|guided|fueled|linked|tied|connected|paired|grouped|associated|featured)\s+(?:as|by|from|in|into|off|on|out|through|to|under|via|with)\b/i;

export function isPassivePredicate(predicate: string): boolean {
  const trimmed = (predicate || '').trim();
  if (!trimmed || AUX_LEAD_RE.test(trimmed)) return false;
  return PASSIVE_PARTICIPLE_RE.test(trimmed);
}

export function formatSubjectPredicate(subject: string, predicate: string, peerName: string): string {
  const cleanPred = (predicate || '').trim();
  const verbPhrase = isPassivePredicate(cleanPred) ? `were ${cleanPred}` : cleanPred;
  return `${subject} ${verbPhrase} ${peerName}`.replace(/\s+/g, ' ').trim();
}

export function formatPairedPredicates(
  subject: string,
  first: { predicate: string; peerName: string },
  second?: { predicate: string; peerName: string }
): string {
  const firstPassive = isPassivePredicate(first.predicate);
  const firstClause = formatSubjectPredicate(subject, first.predicate, first.peerName);
  if (!second) return firstClause;
  const secondClean = (second.predicate || '').trim();
  const secondPassive = isPassivePredicate(secondClean);
  const secondVerb = !firstPassive && secondPassive ? `were ${secondClean}` : secondClean;
  return `${firstClause} and ${secondVerb} ${second.peerName}`.replace(/\s+/g, ' ').trim();
}

const MARKER_CRITERION_PROSE_MAP: Record<string, string> = {
  label: 'label',
  genre: 'genre',
  style: 'style',
  origin: 'origin',
  founded: 'founding era',
};

export function formatMarkerCriterionLabel(rawCriterion: string): string {
  const trimmed = (rawCriterion || '').trim();
  const match = trimmed.match(/^([^(]+?)(?:\s*\((.+)\))?$/);
  const rawKey = (match ? match[1] : trimmed).trim();
  const value = match && match[2] ? match[2].trim() : '';
  const proseKey = MARKER_CRITERION_PROSE_MAP[rawKey.toLowerCase()] || rawKey.toLowerCase();
  return value ? `${proseKey} (${value})` : proseKey;
}

export function formatMultiHopChainClause(
  nameA: string,
  nameB: string,
  path: QaSteppingStonePathResult
): string {
  if (path.steps.length < 2) return '';
  const chainNodes = [path.steps[0].fromName, ...path.steps.map((s) => s.toName)];
  const stepWord = formatStepCountWord(path.steps.length);
  const bridgeNote =
    path.bridgeSceneNames.length > 0
      ? ` through ${formatNaturalList(
          path.bridgeSceneNames.map((b) => formatSceneLabel(b, true, { withArticle: true }))
        )}`
      : '';
  return `${nameA} links to ${nameB} in ${stepWord} steps${bridgeNote}: ${chainNodes.join(' -> ')}.`;
}

export function extractRosterEraSpan(
  node: Node,
  graphData: GraphData,
  detailsCache?: Map<string, NodeDetails>
): string | null {
  if (!node || !graphData) return null;
  const edges = collectEntityEdgeContexts(node, graphData, [], [], detailsCache);
  const years: number[] = [];
  for (const edge of edges.directArtistEdges) {
    if (edge.peerType !== 'artist') continue;
    const d = resolveNodeDetailsFromCache(detailsCache, edge.peerCanonicalId, 'artist');
    const foundedStr = d?.details?.founded || '';
    const match = foundedStr.match(/\b(19\d{2}|20\d{2})\b/);
    if (match) years.push(parseInt(match[1], 10));
  }
  if (years.length < 2) return null;
  const minYear = Math.min(...years);
  const maxYear = Math.max(...years);
  const minDecade = Math.floor(minYear / 10) * 10;
  const maxDecade = Math.floor(maxYear / 10) * 10;
  if (minDecade === maxDecade) {
    return `the ${minDecade}s`;
  }
  return `the ${minDecade}s through the ${maxDecade}s`;
}

export function serializePersistedChatHistories(
  chatHistories: Map<string, ChatMessage[]>
): string {
  if (!chatHistories || chatHistories.size === 0) return '[]';
  const entries: Array<[string, ChatMessage[]]> = [];
  for (const [nodeId, msgs] of chatHistories.entries()) {
    if (!Array.isArray(msgs) || msgs.length === 0) continue;
    const persisted = msgs.filter((m) => (m as QaChatMessage)?.mode !== 'instant');
    if (persisted.length > 0) {
      entries.push([nodeId, persisted]);
    }
  }
  return JSON.stringify(entries);
}
