"use strict";
/**
 * V49.0 Gravity: Shared Pure Math Module (Lineage + Sound)
 *
 * Strictly pure and dependency-free so it compiles identically in both the browser
 * bundle and Firebase Cloud Functions (`functions/src/shared/gravity.ts`) with zero
 * circular imports.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.LINEAGE_SONIC_BRIDGE_MULTIPLIER = exports.LINEAGE_IDENTITY_BRIDGE_MULTIPLIER = exports.LINEAGE_HOP_DECAY = exports.SONIC_DNA_AXES = void 0;
exports.sanitizeSonicDna = sanitizeSonicDna;
exports.computeSoundSimilarity = computeSoundSimilarity;
exports.computeLineageProximity = computeLineageProximity;
exports.collectProjectGravityRoots = collectProjectGravityRoots;
exports.isArtistProjectRoot = isArtistProjectRoot;
exports.resolveGravityTargetRoots = resolveGravityTargetRoots;
exports.normalizeGravityEntityId = normalizeGravityEntityId;
exports.normalizeGravityRootOverrides = normalizeGravityRootOverrides;
exports.areGravityRootOverridesEqual = areGravityRootOverridesEqual;
exports.pruneGravityRootOverrides = pruneGravityRootOverrides;
exports.SONIC_DNA_AXES = [
    'aggression',
    'atmosphere',
    'melody',
    'experimentation',
    'electronic',
    'drive',
];
exports.LINEAGE_HOP_DECAY = 0.78;
exports.LINEAGE_IDENTITY_BRIDGE_MULTIPLIER = 1.0;
exports.LINEAGE_SONIC_BRIDGE_MULTIPLIER = 0.8;
// --- Pure Internal ID Normalization Helpers ---
const SCENE_PREFIX_RE = /^(?:scene-\d+(?:::|-))+/i;
const SCENE_EXTRACT_RE = /^(scene-\d+)(?:::|-)/i;
const TRAILING_ISO_RE = /-([a-z]{2})$/;
function stripScenePrefix(raw) {
    if (!raw || typeof raw !== 'string')
        return '';
    return raw.replace(SCENE_PREFIX_RE, '').trim();
}
function extractSceneId(raw) {
    if (!raw || typeof raw !== 'string')
        return null;
    const match = raw.match(SCENE_EXTRACT_RE);
    return match ? match[1].toLowerCase() : null;
}
function normalizeEntitySlug(raw) {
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
function extractTrailingIso(slug) {
    const match = slug.match(TRAILING_ISO_RE);
    return match ? match[1] : null;
}
function stripTrailingIso(slug) {
    return slug.replace(TRAILING_ISO_RE, '');
}
function areCanonicalIdsCompatible(a, b) {
    const normA = normalizeEntitySlug(a);
    const normB = normalizeEntitySlug(b);
    if (!normA || !normB)
        return false;
    if (normA === normB)
        return true;
    // Match bare slug against its country-suffixed counterpart (e.g. "end-it" <-> "end-it-us")
    // without false-failing when the bare band name itself ends in a 2-letter word ("-it", "-in", "-no").
    const isoA = extractTrailingIso(normA);
    const isoB = extractTrailingIso(normB);
    const bareA = isoA ? stripTrailingIso(normA) : normA;
    const bareB = isoB ? stripTrailingIso(normB) : normB;
    if (isoA && bareA && bareA === normB)
        return true;
    if (isoB && bareB && bareB === normA)
        return true;
    // Two distinct trailing country suffixes on the same bare slug (e.g. "oasis-gb" vs "oasis-us")
    // are distinct homonym artists and must never conflate.
    return false;
}
function parseSeedList(raw) {
    if (!raw)
        return [];
    if (Array.isArray(raw)) {
        const out = [];
        for (const item of raw) {
            if (typeof item === 'string') {
                for (const part of item.split('::')) {
                    const trimmed = part.trim();
                    if (trimmed)
                        out.push(trimmed);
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
function titleCaseSlug(slug) {
    const bare = stripTrailingIso(normalizeEntitySlug(slug));
    if (!bare)
        return slug;
    return bare
        .split('-')
        .filter(Boolean)
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');
}
function extractEndpointId(endpoint) {
    if (!endpoint)
        return '';
    if (typeof endpoint === 'string')
        return endpoint.trim();
    return typeof endpoint.id === 'string' ? endpoint.id.trim() : '';
}
function clampWeight(weight, fallback) {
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
function sanitizeSonicDna(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return undefined;
    }
    const source = raw;
    const cleaned = {};
    for (const axis of exports.SONIC_DNA_AXES) {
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
function computeSoundSimilarity(a, b) {
    const dnaA = sanitizeSonicDna(a);
    const dnaB = sanitizeSonicDna(b);
    if (!dnaA || !dnaB) {
        return null;
    }
    let sumSq = 0;
    for (const axis of exports.SONIC_DNA_AXES) {
        const delta = dnaA[axis] - dnaB[axis];
        sumSq += delta * delta;
    }
    const rmsDiff = Math.sqrt(sumSq / exports.SONIC_DNA_AXES.length);
    const similarity = Math.max(0, Math.min(1, 1 - rmsDiff / 9));
    let dots;
    let label;
    if (rmsDiff <= 1.1) {
        dots = 5;
        label = 'Sonic Twin';
    }
    else if (rmsDiff <= 2.25) {
        dots = 4;
        label = 'Close DNA';
    }
    else if (rmsDiff <= 3.3) {
        dots = 3;
        label = 'Shared Pulse';
    }
    else if (rmsDiff <= 4.5) {
        dots = 2;
        label = 'Distant Echo';
    }
    else {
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
function bucketLineageStrength(strength) {
    if (strength >= 0.85)
        return { dots: 5, label: 'Inner Circle' };
    if (strength >= 0.65)
        return { dots: 4, label: 'Close Peer' };
    if (strength >= 0.45)
        return { dots: 3, label: 'Scene Peer' };
    if (strength >= 0.25)
        return { dots: 2, label: 'Outer Orbit' };
    if (strength > 0)
        return { dots: 1, label: 'Far Edge' };
    return { dots: 0, label: 'Unlinked' };
}
const EPSILON = 1e-9;
function isBetterState(candidate, existing) {
    if (!existing)
        return true;
    if (candidate.strength > existing.strength + EPSILON)
        return true;
    if (existing.strength > candidate.strength + EPSILON)
        return false;
    if (candidate.hops < existing.hops)
        return true;
    if (candidate.hops > existing.hops)
        return false;
    return !candidate.viaCrossover && existing.viaCrossover;
}
function findMatchingArtistNodeIds(artistNodes, queryId) {
    const trimmed = (queryId || '').trim();
    if (!trimmed)
        return [];
    const queryNorm = normalizeEntitySlug(trimmed);
    const exactCanonMatches = [];
    const compatibleMatches = [];
    for (const node of artistNodes) {
        const nodeCanon = normalizeEntitySlug(node.canonicalId || node.id);
        if (!nodeCanon)
            continue;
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
function getNodeSceneId(node) {
    if (!node)
        return '';
    return (node.sceneId || extractSceneId(node.id) || '').toLowerCase().trim();
}
function runLineageDijkstra(params) {
    const { artistNodeMap, rootSeedNodeIds, artistTargetNodeIds, links, crossSceneLinks, includeCrossSceneBridges, } = params;
    if (rootSeedNodeIds.length === 0 || artistTargetNodeIds.length === 0) {
        return { dots: 0, strength: 0, hops: null, viaCrossover: false, label: 'Unlinked' };
    }
    // Build deduplicated undirected artist-only adjacency list.
    const adjacency = new Map();
    const edgeDedup = new Map();
    const registerEdge = (u, v, kind, weight) => {
        if (!u || !v || u === v)
            return;
        if (!artistNodeMap.has(u) || !artistNodeMap.has(v))
            return;
        const [a, b] = u < v ? [u, v] : [v, u];
        const key = `${a}||${b}||${kind}`;
        const existing = edgeDedup.get(key);
        if (!existing || weight > existing.weight) {
            edgeDedup.set(key, { from: a, to: b, kind, weight });
        }
    };
    for (const link of links || []) {
        if (!link)
            continue;
        const src = extractEndpointId(link.source) || (link.sourceNodeId || '').trim();
        const tgt = extractEndpointId(link.target) || (link.targetNodeId || '').trim();
        if (!artistNodeMap.has(src) || !artistNodeMap.has(tgt))
            continue;
        const isCrossBridge = Boolean(link.isCrossSceneBridge) || Boolean(link.bridgeType);
        if (isCrossBridge) {
            if (!includeCrossSceneBridges)
                continue;
            if (link.bridgeType === 'identity') {
                registerEdge(src, tgt, 'identity', exports.LINEAGE_IDENTITY_BRIDGE_MULTIPLIER);
            }
            else {
                registerEdge(src, tgt, 'sonic_lineage', clampWeight(link.weight, 0.85));
            }
        }
        else {
            registerEdge(src, tgt, 'intra', clampWeight(link.weight, 0.5));
        }
    }
    // Merge any standalone crossSceneLinks not already materialized inside `links`.
    if (includeCrossSceneBridges) {
        for (const bridge of crossSceneLinks || []) {
            if (!bridge)
                continue;
            let src = (bridge.sourceNodeId || bridge.source || '').trim();
            let tgt = (bridge.targetNodeId || bridge.target || '').trim();
            if ((!src || !artistNodeMap.has(src)) && bridge.sourceSceneId && bridge.sourceCanonicalId) {
                src = `${bridge.sourceSceneId}::${stripScenePrefix(bridge.sourceCanonicalId)}`;
            }
            if ((!tgt || !artistNodeMap.has(tgt)) && bridge.targetSceneId && bridge.targetCanonicalId) {
                tgt = `${bridge.targetSceneId}::${stripScenePrefix(bridge.targetCanonicalId)}`;
            }
            if (!artistNodeMap.has(src) || !artistNodeMap.has(tgt))
                continue;
            if (bridge.bridgeType === 'identity') {
                registerEdge(src, tgt, 'identity', exports.LINEAGE_IDENTITY_BRIDGE_MULTIPLIER);
            }
            else {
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
    const bestByNode = new Map();
    const frontier = [];
    for (const seedNodeId of rootSeedNodeIds) {
        const initialState = {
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
        if (!neighbors)
            continue;
        for (const edge of neighbors) {
            let nextStrength;
            let nextHops;
            let nextViaCrossover;
            if (edge.kind === 'identity') {
                nextStrength = current.strength * exports.LINEAGE_IDENTITY_BRIDGE_MULTIPLIER;
                nextHops = current.hops;
                nextViaCrossover = true;
            }
            else if (edge.kind === 'sonic_lineage') {
                nextStrength = current.strength * edge.weight * exports.LINEAGE_SONIC_BRIDGE_MULTIPLIER;
                nextHops = current.hops + 1;
                nextViaCrossover = true;
            }
            else {
                // Intra-scene artist <-> artist edge: Hop 1 takes raw weight; Hop >= 2 applies 0.78 decay.
                nextStrength =
                    current.hops === 0
                        ? current.strength * edge.weight
                        : current.strength * edge.weight * exports.LINEAGE_HOP_DECAY;
                nextHops = current.hops + 1;
                nextViaCrossover = current.viaCrossover;
            }
            if (nextStrength <= 0)
                continue;
            const candidate = {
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
    let winner;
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
function computeLineageProximity(params) {
    const { artistId, targetRootId, nodes, links, crossSceneLinks, restrictToSceneIds, } = params;
    const allowedScenes = restrictToSceneIds && restrictToSceneIds.length > 0
        ? new Set(restrictToSceneIds.map((s) => s.toLowerCase().trim()).filter(Boolean))
        : null;
    // 1. Collect artist-only nodes (strictly excluding genre/label/country/founded petals).
    const artistNodeMap = new Map();
    const artistNodes = [];
    for (const node of nodes || []) {
        if (!node || !node.id || node.type !== 'artist')
            continue;
        if (allowedScenes) {
            const nodeScene = getNodeSceneId(node);
            if (nodeScene && !allowedScenes.has(nodeScene))
                continue;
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
        const rootSceneIds = new Set();
        for (const rootId of rootSeedNodeIds) {
            const sceneId = getNodeSceneId(artistNodeMap.get(rootId));
            if (sceneId)
                rootSceneIds.add(sceneId);
        }
        const sharedSceneIds = [];
        for (const targetId of artistTargetNodeIds) {
            const sceneId = getNodeSceneId(artistNodeMap.get(targetId));
            if (sceneId && rootSceneIds.has(sceneId) && !sharedSceneIds.includes(sceneId)) {
                sharedSceneIds.push(sceneId);
            }
        }
        if (sharedSceneIds.length > 0) {
            let bestIntra = null;
            for (const sharedSceneId of sharedSceneIds) {
                const sceneArtistMap = new Map();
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
                    if (!bestIntra ||
                        intraResult.strength > bestIntra.strength + EPSILON ||
                        (Math.abs(intraResult.strength - bestIntra.strength) <= EPSILON &&
                            (intraResult.hops ?? Infinity) < (bestIntra.hops ?? Infinity))) {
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
function collectProjectGravityRoots(params) {
    const { nodes = [], scenes = [], seedArtists } = params;
    const artistNodes = (nodes || []).filter((n) => n && n.type === 'artist');
    const roots = [];
    const upsertRoot = (rawIdOrName, sceneId, sceneIndex, displayHint) => {
        const norm = normalizeEntitySlug(rawIdOrName);
        if (!norm)
            return;
        const matchingNodes = findMatchingArtistNodeIds(artistNodes, rawIdOrName);
        const firstMatchedNode = matchingNodes.length > 0
            ? artistNodes.find((n) => n.id === matchingNodes[0])
            : undefined;
        const canonicalId = firstMatchedNode
            ? normalizeEntitySlug(firstMatchedNode.canonicalId || firstMatchedNode.id)
            : norm;
        const displayName = (firstMatchedNode?.label && firstMatchedNode.label.trim()) ||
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
            }
            else if (seedNameList.length > 0) {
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
function isArtistProjectRoot(artistId, roots) {
    if (!artistId || !roots || roots.length === 0)
        return false;
    return roots.some((root) => areCanonicalIdsCompatible(artistId, root.canonicalId));
}
/**
 * Resolves and ranks available Gravity target roots for a selected artist:
 * - Excludes the artist itself by default (root-to-sibling-root exclusion; returns `[]`
 *   on the sole root of a single-root Zcene).
 * - Optionally scopes to specific `restrictToSceneIds` (e.g. Map Snippets).
 * - Ranks active scene roots first, then by highest `Lineage` strength, then by scene order.
 */
function resolveGravityTargetRoots(params) {
    const { artistId, activeSceneId, nodes, links, crossSceneLinks, scenes, seedArtists, restrictToSceneIds, excludeSelf = true, } = params;
    const allRoots = collectProjectGravityRoots({ nodes, scenes, seedArtists });
    if (allRoots.length === 0)
        return [];
    const normalizedActiveScene = (activeSceneId || '').toLowerCase().trim();
    const allowedScenes = restrictToSceneIds && restrictToSceneIds.length > 0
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
    const ranked = filtered.map((root) => {
        const isActiveSceneRoot = Boolean(normalizedActiveScene &&
            root.sceneIds.some((s) => s.toLowerCase() === normalizedActiveScene));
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
function normalizeGravityEntityId(raw) {
    return normalizeEntitySlug(raw);
}
/**
 * Normalizes and sorts a per-artist Gravity root override map (`artistCanonicalId -> rootCanonicalId`).
 * Drops invalid entries and self-comparisons, returning a deterministic key-sorted map.
 */
function normalizeGravityRootOverrides(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw))
        return {};
    const entries = [];
    for (const [rawArtistKey, rawRootVal] of Object.entries(raw)) {
        if (typeof rawArtistKey !== 'string' || typeof rawRootVal !== 'string')
            continue;
        const artistKey = normalizeEntitySlug(rawArtistKey);
        const rootKey = normalizeEntitySlug(rawRootVal);
        if (!artistKey || !rootKey)
            continue;
        if (areCanonicalIdsCompatible(artistKey, rootKey))
            continue;
        entries.push([artistKey, rootKey]);
    }
    entries.sort((a, b) => a[0].localeCompare(b[0]));
    const result = {};
    for (const [k, v] of entries) {
        result[k] = v;
    }
    return result;
}
/**
 * Compares two Gravity root override maps for canonical equality.
 */
function areGravityRootOverridesEqual(a, b) {
    const normA = normalizeGravityRootOverrides(a);
    const normB = normalizeGravityRootOverrides(b);
    const keysA = Object.keys(normA);
    const keysB = Object.keys(normB);
    if (keysA.length !== keysB.length)
        return false;
    for (let i = 0; i < keysA.length; i++) {
        const key = keysA[i];
        if (key !== keysB[i] || normA[key] !== normB[key])
            return false;
    }
    return true;
}
/**
 * Prunes stale Gravity root overrides when scenes or roots are removed during Edit/Fork.
 * Drops overrides targeting removed roots, removed artists, or single-root boards.
 */
function pruneGravityRootOverrides(overrides, params) {
    const normalized = normalizeGravityRootOverrides(overrides);
    const keys = Object.keys(normalized);
    if (keys.length === 0)
        return {};
    const survivingRoots = collectProjectGravityRoots({
        nodes: params.nodes,
        scenes: params.scenes,
        seedArtists: params.seedArtists,
    });
    if (survivingRoots.length <= 1)
        return {};
    const survivingArtists = [];
    const pushArtist = (n) => {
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
    const prunedEntries = [];
    for (const artistKey of keys) {
        const rootKey = normalized[artistKey];
        if (survivingArtists.length > 0 &&
            findMatchingArtistNodeIds(survivingArtists, artistKey).length === 0) {
            continue;
        }
        const matchedRoot = survivingRoots.find((r) => areCanonicalIdsCompatible(rootKey, r.canonicalId));
        if (!matchedRoot)
            continue;
        if (areCanonicalIdsCompatible(artistKey, matchedRoot.canonicalId))
            continue;
        prunedEntries.push([artistKey, matchedRoot.canonicalId]);
    }
    prunedEntries.sort((a, b) => a[0].localeCompare(b[0]));
    const result = {};
    for (const [k, v] of prunedEntries) {
        result[k] = v;
    }
    return result;
}
//# sourceMappingURL=gravity.js.map