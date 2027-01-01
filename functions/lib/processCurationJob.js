"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.processCurationJob = void 0;
exports.isStructuralBridgeSceneOnBoard = isStructuralBridgeSceneOnBoard;
exports.pickNextUncuratedScene = pickNextUncuratedScene;
exports.shouldDegradeBundledBridgeFailure = shouldDegradeBundledBridgeFailure;
exports.buildDegradedBridgeScene = buildDegradedBridgeScene;
exports.resolveBundledBridgeDegradationPlan = resolveBundledBridgeDegradationPlan;
exports.stripHeavyScenePayloadsForChainedJob = stripHeavyScenePayloadsForChainedJob;
exports.buildFlankingBridgeRosterContext = buildFlankingBridgeRosterContext;
exports.resolveStep4BGenreTarget = resolveStep4BGenreTarget;
exports.remapAndPruneBridgeAfterStep2 = remapAndPruneBridgeAfterStep2;
exports.detectSeveredBridgeFlanks = detectSeveredBridgeFlanks;
exports.selectWinningBridgeDraft = selectWinningBridgeDraft;
exports.buildBridgeEditorialContext = buildBridgeEditorialContext;
exports.resolveCompletedActiveSceneId = resolveCompletedActiveSceneId;
exports.resolveChainedSceneSeedArtistsPayload = resolveChainedSceneSeedArtistsPayload;
exports.hoistPrimarySeedsFirst = hoistPrimarySeedsFirst;
exports.findFailedPrimarySeedInBatch = findFailedPrimarySeedInBatch;
exports.resolvePartialHopFailureProjectTitle = resolvePartialHopFailureProjectTitle;
exports.buildPartialHopFailureSurvivingPayload = buildPartialHopFailureSurvivingPayload;
exports.resolveFailedArtistInfo = resolveFailedArtistInfo;
exports.formatUserFacingFailureMessage = formatUserFacingFailureMessage;
exports.canonicalizeCachedProfileOrigin = canonicalizeCachedProfileOrigin;
exports.computeStep6OriginSelfHealPatch = computeStep6OriginSelfHealPatch;
exports.canonicalizeAndPruneSceneGraph = canonicalizeAndPruneSceneGraph;
exports.derivePersistedProjectEntityLists = derivePersistedProjectEntityLists;
exports.validateArtistDetailsSchema = validateArtistDetailsSchema;
exports.sanitizeUndefinedProperties = sanitizeUndefinedProperties;
exports.normalizeDetailsForWrite = normalizeDetailsForWrite;
exports.stripTier3ArtworkCustomizationForTier1Write = stripTier3ArtworkCustomizationForTier1Write;
exports.pruneUnverifiedPeerArtistsFromGraph = pruneUnverifiedPeerArtistsFromGraph;
exports.evaluatePostHydrationFailClosedGate = evaluatePostHydrationFailClosedGate;
exports.shouldSkipStep6ProactiveCacheUpdate = shouldSkipStep6ProactiveCacheUpdate;
exports.resolveLabelLeadingTheAdoptionCandidate = resolveLabelLeadingTheAdoptionCandidate;
const firestore_1 = require("firebase-functions/v2/firestore");
const app_1 = require("firebase-admin/app");
const firestore_2 = require("firebase-admin/firestore");
const errorTranslationLayer_1 = require("./services/errorTranslationLayer");
const curatorService_1 = require("./services/curatorService");
const cacheQualification_1 = require("./services/cacheQualification");
const isoCountries_1 = require("./shared/isoCountries");
const ontology_1 = require("./shared/ontology");
const genreNormalization_1 = require("./shared/genreNormalization");
const executeCurationPipeline_1 = require("./executeCurationPipeline");
const routerStubService_1 = require("./services/routerStubService");
const artistSearchTokens_1 = require("./shared/artistSearchTokens");
const originGeoVerifier_1 = require("./services/originGeoVerifier");
const originNormalization_1 = require("./shared/originNormalization");
const multiSceneUtils_1 = require("./shared/multiSceneUtils");
const gravity_1 = require("./shared/gravity");
const labelNormalization_1 = require("./shared/labelNormalization");
const tokenWallet_1 = require("./tokenWallet");
const classifyCurationErrorCode = (err) => {
    const msg = String(err?.message || err || "");
    if (msg.includes("CATALOG_VERIFICATION_TIMEOUT"))
        return "CATALOG_VERIFICATION_TIMEOUT";
    if (msg.includes("INSUFFICIENT_VERIFIED_SCENE_PEERS"))
        return "INSUFFICIENT_VERIFIED_SCENE_PEERS";
    if (msg.includes("UNVERIFIED_SEED_ENTITY"))
        return "UNVERIFIED_SEED_ENTITY";
    if (msg.includes("CURATION_SEED_COOLDOWN"))
        return "CURATION_SEED_COOLDOWN";
    if (msg.includes("CURATION_DAILY_FAILURE_LIMIT"))
        return "CURATION_DAILY_FAILURE_LIMIT";
    if (msg.toLowerCase().includes("timed out") || msg.toLowerCase().includes("deadline"))
        return "WORKER_TIMEOUT";
    return "WORKER_ERROR";
};
// Initialize Firebase Admin SDK if not already done
if ((0, app_1.getApps)().length === 0) {
    (0, app_1.initializeApp)();
}
const db = (0, firestore_2.getFirestore)();
try {
    db.settings({ ignoreUndefinedProperties: true });
}
catch (e) {
    // Ignore if already set by another function module
}
const resolveDeduplicatedSceneSeedsForOrdering = (scene) => {
    const raw = (0, multiSceneUtils_1.resolveSceneSeedList)(scene);
    const unique = [];
    for (const seed of raw) {
        const trimmed = typeof seed === 'string' ? seed.trim() : '';
        if (!trimmed)
            continue;
        if (!(0, multiSceneUtils_1.isCanonicalSeedMatch)(trimmed, unique)) {
            unique.push(trimmed);
        }
    }
    return unique;
};
/**
 * Identifies whether a scene (curated or uncurated) is a structural multi-root Bridge Scene
 * connecting roots from >= 2 sibling scenes (or a strict root superset of a sibling scene).
 */
function isStructuralBridgeSceneOnBoard(scene, allScenes) {
    if (!scene || !Array.isArray(allScenes) || allScenes.length < 2)
        return false;
    if (scene.isAutoBridge === true)
        return true;
    const targetSeeds = resolveDeduplicatedSceneSeedsForOrdering(scene);
    if (targetSeeds.length < 2)
        return false;
    const targetKey = scene.sceneId || scene.id || '';
    let matchedSiblingCount = 0;
    let isStrictSupersetOfSibling = false;
    for (const sibling of allScenes) {
        if (!sibling || sibling === scene)
            continue;
        const siblingKey = sibling.sceneId || sibling.id || '';
        if (targetKey && siblingKey && siblingKey === targetKey)
            continue;
        const siblingSeeds = resolveDeduplicatedSceneSeedsForOrdering(sibling);
        if (siblingSeeds.length === 0)
            continue;
        const isProperSubsetOfSibling = siblingSeeds.length > targetSeeds.length &&
            targetSeeds.every((seed) => (0, multiSceneUtils_1.isCanonicalSeedMatch)(seed, siblingSeeds));
        if (isProperSubsetOfSibling) {
            return false;
        }
        if (targetSeeds.some((seed) => (0, multiSceneUtils_1.isCanonicalSeedMatch)(seed, siblingSeeds))) {
            matchedSiblingCount += 1;
        }
        if (targetSeeds.length > siblingSeeds.length &&
            siblingSeeds.every((seed) => (0, multiSceneUtils_1.isCanonicalSeedMatch)(seed, targetSeeds))) {
            isStrictSupersetOfSibling = true;
        }
    }
    return matchedSiblingCount >= 2 || isStrictSupersetOfSibling;
}
/**
 * Prefers core standalone scenes before structural Bridge Scenes so every sibling roster
 * is populated prior to Bridge Scene Step 3 editorial synthesis, even on cold-cache batches.
 */
function pickNextUncuratedScene(uncuratedScenes, allScenes) {
    if (!Array.isArray(uncuratedScenes) || uncuratedScenes.length === 0)
        return undefined;
    const coreScene = uncuratedScenes.find((s) => !isStructuralBridgeSceneOnBoard(s, allScenes));
    return coreScene || uncuratedScenes[0];
}
function shouldDegradeBundledBridgeFailure(params) {
    return Boolean(params.isTargetBridgeScene &&
        params.batchHasPaidNonBridgeScene === true &&
        params.completedScenesCount > 0);
}
function buildDegradedBridgeScene(params) {
    const { targetScene, targetSceneId, targetSceneIndex, artistList } = params;
    const fallbackSeedStr = targetScene?.seedArtists ||
        artistList.filter(Boolean).join("::");
    return (0, multiSceneUtils_1.normalizeProjectScene)({
        ...(targetScene || {}),
        id: targetSceneId,
        sceneId: targetSceneId,
        sceneIndex: targetScene?.sceneIndex ?? targetSceneIndex,
        customName: targetScene?.customName || "Bridge Scene",
        title: targetScene?.title || targetScene?.customName || "Bridge Scene",
        name: targetScene?.name || targetScene?.customName || "Bridge Scene",
        seedArtists: fallbackSeedStr,
        curatedSeedArtists: fallbackSeedStr,
        seedIds: targetScene?.seedIds || [],
        seedArtistIds: targetScene?.seedArtistIds || targetScene?.seedIds || [],
        discoveryFilters: targetScene?.discoveryFilters || {},
        curatedDiscoveryFilters: targetScene?.discoveryFilters || {},
        graphData: { nodes: [], links: [] },
        synthesisRationale: "",
        artistSnippets: {},
        centerOffset: (0, multiSceneUtils_1.getSceneCenterOffset)(targetScene?.sceneIndex ?? targetSceneIndex),
        status: "completed",
        isAutoBridge: true,
        ...(targetScene?.bridgeSourceSceneIds
            ? { bridgeSourceSceneIds: targetScene.bridgeSourceSceneIds }
            : {}),
        bridgeOutcome: "degraded",
        updatedAt: Date.now(),
    }, targetScene?.sceneIndex ?? targetSceneIndex);
}
function resolveBundledBridgeDegradationPlan(params) {
    const { scenes, targetSceneId, targetSceneIndex, artistList, batchHasPaidNonBridgeScene } = params;
    const targetScene = scenes.find((s) => (s.sceneId || s.id) === targetSceneId);
    const completedCount = scenes.filter((s) => (s.sceneId || s.id) !== targetSceneId && (0, multiSceneUtils_1.isSceneCuratedOrCompleted)(s)).length;
    const isTargetBridgeScene = Boolean(targetScene && isStructuralBridgeSceneOnBoard(targetScene, scenes));
    if (!shouldDegradeBundledBridgeFailure({
        isTargetBridgeScene,
        batchHasPaidNonBridgeScene,
        completedScenesCount: completedCount,
    })) {
        return {
            shouldDegrade: false,
            updatedScenes: scenes,
            remainingUncuratedScenes: scenes.filter((s) => !(0, multiSceneUtils_1.isSceneCuratedOrCompleted)(s)),
        };
    }
    const degradedScene = buildDegradedBridgeScene({
        targetScene,
        targetSceneId,
        targetSceneIndex,
        artistList,
    });
    const updatedScenes = scenes.map((s, idx) => (s.sceneId || s.id) === targetSceneId ? degradedScene : (0, multiSceneUtils_1.normalizeProjectScene)(s, idx));
    if (!updatedScenes.some((s) => (s.sceneId || s.id) === targetSceneId)) {
        updatedScenes.push(degradedScene);
    }
    updatedScenes.sort((a, b) => (a.sceneIndex ?? 0) - (b.sceneIndex ?? 0));
    const remainingUncuratedScenes = updatedScenes.filter((s) => !(0, multiSceneUtils_1.isSceneCuratedOrCompleted)(s));
    const nextScene = pickNextUncuratedScene(remainingUncuratedScenes, updatedScenes);
    return {
        shouldDegrade: true,
        degradedScene,
        updatedScenes,
        remainingUncuratedScenes,
        nextScene,
    };
}
/**
 * Strips heavy graphData, synthesisRationale, and artistSnippets blobs before persisting
 * `inputPayload.scenes` on chained `curationJobs/{nextJobId}` docs so job documents stay
 * far below Firestore's 1 MiB ceiling. Column 3 and `recoverStaleCurationLock` always read
 * authoritative full scenes from `users/{uid}/projects/{projectId}.scenes`.
 */
function stripHeavyScenePayloadsForChainedJob(scenes) {
    if (!Array.isArray(scenes))
        return [];
    return scenes.map((s, idx) => ({
        id: s.sceneId || s.id || `scene-${idx + 1}`,
        sceneId: s.sceneId || s.id || `scene-${idx + 1}`,
        sceneIndex: typeof s.sceneIndex === "number" ? s.sceneIndex : idx,
        title: s.title || s.name || `Scene ${idx + 1}`,
        name: s.name || s.title || `Scene ${idx + 1}`,
        ...(s.customName ? { customName: s.customName } : {}),
        ...(s.curatedSceneName ? { curatedSceneName: s.curatedSceneName } : {}),
        seedArtists: s.seedArtists || "",
        ...(s.curatedSeedArtists ? { curatedSeedArtists: s.curatedSeedArtists } : {}),
        seedIds: Array.isArray(s.seedIds) ? s.seedIds : [],
        seedArtistIds: Array.isArray(s.seedArtistIds) ? s.seedArtistIds : (Array.isArray(s.seedIds) ? s.seedIds : []),
        discoveryFilters: s.discoveryFilters || {},
        ...(s.curatedDiscoveryFilters ? { curatedDiscoveryFilters: s.curatedDiscoveryFilters } : {}),
        graphData: { nodes: [], links: [] },
        synthesisRationale: "",
        artistSnippets: {},
        centerOffset: s.centerOffset || (0, multiSceneUtils_1.getSceneCenterOffset)(typeof s.sceneIndex === "number" ? s.sceneIndex : idx),
        status: s.status || "idle",
        ...(s.isAutoBridge === true ? { isAutoBridge: true } : {}),
        ...(Array.isArray(s.bridgeSourceSceneIds) && s.bridgeSourceSceneIds.length === 2
            ? { bridgeSourceSceneIds: [s.bridgeSourceSceneIds[0], s.bridgeSourceSceneIds[1]] }
            : {}),
        ...(s.bridgeOutcome ? { bridgeOutcome: s.bridgeOutcome } : {}),
        ...(s.bridgeCorridorRationale ? { bridgeCorridorRationale: s.bridgeCorridorRationale } : {}),
        updatedAt: typeof s.updatedAt === "number" ? s.updatedAt : Date.now(),
    }));
}
/**
 * Builds the flanking-scene roster context for context-aware elastic Bridge curation.
 * Uses `bridgeSourceSceneIds` (falling back to adjacent indices for legacy boards),
 * collects all already-mapped artists & labels into `excludedCanonicalIds`, and on
 * 5-scene boards (S1-B1-S3-B2-S5) also excludes any other completed Bridge Scene's
 * net-new entities so B1 and B2 never duplicate each other.
 */
function buildFlankingBridgeRosterContext(targetSceneId, allScenes, detailsMap) {
    if (!targetSceneId || !Array.isArray(allScenes) || allScenes.length < 3)
        return undefined;
    const targetIdx = allScenes.findIndex((s) => (s.sceneId || s.id) === targetSceneId);
    if (targetIdx === -1)
        return undefined;
    const targetScene = allScenes[targetIdx];
    let leftScene;
    let rightScene;
    if (Array.isArray(targetScene.bridgeSourceSceneIds) &&
        targetScene.bridgeSourceSceneIds.length === 2) {
        const [leftId, rightId] = targetScene.bridgeSourceSceneIds;
        leftScene = allScenes.find((s) => (s.sceneId || s.id) === leftId);
        rightScene = allScenes.find((s) => (s.sceneId || s.id) === rightId);
    }
    if (!leftScene && targetIdx > 0)
        leftScene = allScenes[targetIdx - 1];
    if (!rightScene && targetIdx < allScenes.length - 1)
        rightScene = allScenes[targetIdx + 1];
    if (!leftScene || !rightScene || leftScene === rightScene)
        return undefined;
    if ((leftScene.graphData?.nodes?.length ?? 0) === 0 || (rightScene.graphData?.nodes?.length ?? 0) === 0) {
        return undefined;
    }
    const buildSummary = (scene, fallbackIdx) => {
        const sid = scene.sceneId || scene.id || `scene-${fallbackIdx + 1}`;
        const nodes = Array.isArray(scene.graphData?.nodes) ? scene.graphData.nodes : [];
        const artists = [];
        const labels = [];
        const genreSet = new Set();
        const years = [];
        const validNodeIdMap = {};
        for (const n of nodes) {
            if (!n || !n.id)
                continue;
            const canonId = (0, multiSceneUtils_1.stripSceneNamespace)(n.canonicalId || n.id);
            if (!canonId)
                continue;
            if (n.type === "genre") {
                const gLabel = String(n.label || canonId).trim();
                if (gLabel)
                    genreSet.add(gLabel);
                continue;
            }
            if (n.type === "founded") {
                const yr = parseInt(String(n.label || canonId), 10);
                if (Number.isFinite(yr) && yr >= 1900 && yr <= 2030)
                    years.push(yr);
                continue;
            }
            if (n.type === "artist" || n.type === "label") {
                const isLabel = n.type === "label";
                const labelStr = String(n.label || (0, curatorService_1.titleCaseArtistId)((0, isoCountries_1.stripCountrySlug)(canonId))).trim();
                const normId = isLabel ? (0, curatorService_1.normalizeLabelId)(canonId) : (0, curatorService_1.normalizeArtistId)(canonId);
                const bareId = isLabel ? normId : (0, isoCountries_1.stripCountrySlug)(normId);
                const cached = detailsMap?.get(canonId) ||
                    detailsMap?.get(normId) ||
                    (bareId ? detailsMap?.get(bareId) : undefined);
                const producers = !isLabel && Array.isArray(cached?.producers)
                    ? cached.producers
                        .filter((p) => typeof p === "string" && p.trim().length > 0)
                        .map((p) => p.trim())
                        .slice(0, 3)
                    : [];
                const entity = {
                    canonicalId: canonId,
                    label: labelStr,
                    ...(n.origin || cached?.details?.origin ? { origin: String(n.origin || cached.details.origin) } : {}),
                    ...(!isLabel && cached?.details?.genre ? { genre: String(cached.details.genre) } : {}),
                    ...(cached?.details?.founded ? { founded: String(cached.details.founded) } : {}),
                    ...(producers.length > 0 ? { producers } : {}),
                };
                if (isLabel)
                    labels.push(entity);
                else
                    artists.push(entity);
                const lookupEntry = { canonicalId: canonId, label: labelStr, type: (isLabel ? "label" : "artist") };
                validNodeIdMap[canonId] = lookupEntry;
                validNodeIdMap[canonId.toLowerCase()] = lookupEntry;
                if (normId)
                    validNodeIdMap[normId] = lookupEntry;
                if (bareId && !validNodeIdMap[bareId])
                    validNodeIdMap[bareId] = lookupEntry;
            }
        }
        const minYear = years.length > 0 ? Math.min(...years) : undefined;
        const maxYear = years.length > 0 ? Math.max(...years) : undefined;
        return {
            sceneId: sid,
            displayName: (0, multiSceneUtils_1.getSceneDisplayName)(scene, scene.sceneIndex ?? fallbackIdx),
            roots: (0, multiSceneUtils_1.toSeedArtistsArray)(scene.curatedSeedArtists || scene.seedArtists),
            artists,
            labels,
            genres: Array.from(genreSet),
            eraRange: minYear && maxYear ? `${minYear}-${maxYear}` : undefined,
            validNodeIdMap,
        };
    };
    const leftIdx = allScenes.indexOf(leftScene);
    const rightIdx = allScenes.indexOf(rightScene);
    const leftSummary = buildSummary(leftScene, leftIdx);
    const rightSummary = buildSummary(rightScene, rightIdx);
    const excludedIdsSet = new Set();
    const excludedNamesSet = new Set();
    const registerExcluded = (rawId, label, isLabel) => {
        const norm = isLabel ? (0, curatorService_1.normalizeLabelId)(rawId) : (0, curatorService_1.normalizeArtistId)(rawId);
        const bare = isLabel ? norm : (0, isoCountries_1.stripCountrySlug)(norm);
        if (norm)
            excludedIdsSet.add(norm);
        if (bare)
            excludedIdsSet.add(bare);
        if (label && label.trim())
            excludedNamesSet.add(label.trim());
    };
    for (const summary of [leftSummary, rightSummary]) {
        summary.artists.forEach((a) => registerExcluded(a.canonicalId, a.label, false));
        summary.labels.forEach((l) => registerExcluded(l.canonicalId, l.label, true));
        summary.roots.forEach((r) => registerExcluded(r, r, false));
    }
    // 5-scene board safeguard: exclude net-new entities from any OTHER completed Bridge Scene (e.g. B1 when curating B2)
    for (const other of allScenes) {
        const otherId = other.sceneId || other.id || "";
        if (!otherId || otherId === targetSceneId || otherId === leftSummary.sceneId || otherId === rightSummary.sceneId) {
            continue;
        }
        const isOtherBridge = other.isAutoBridge === true || isStructuralBridgeSceneOnBoard(other, allScenes);
        if (!isOtherBridge || (other.graphData?.nodes?.length ?? 0) === 0)
            continue;
        for (const n of other.graphData?.nodes || []) {
            if (!n || (n.type !== "artist" && n.type !== "label"))
                continue;
            const canon = (0, multiSceneUtils_1.stripSceneNamespace)(n.canonicalId || n.id || "");
            registerExcluded(canon, String(n.label || canon), n.type === "label");
        }
    }
    const leftArtistNorms = new Map();
    const leftLabelNorms = new Map();
    for (const a of leftSummary.artists) {
        const k = (0, isoCountries_1.stripCountrySlug)((0, curatorService_1.normalizeArtistId)(a.canonicalId));
        if (k)
            leftArtistNorms.set(k, a.label);
    }
    for (const l of leftSummary.labels) {
        const k = (0, curatorService_1.normalizeLabelId)(l.canonicalId);
        if (k)
            leftLabelNorms.set(k, l.label);
    }
    const existingSharedArtists = [];
    const existingSharedLabels = [];
    const existingSharedEntities = [];
    for (const a of rightSummary.artists) {
        const key = (0, isoCountries_1.stripCountrySlug)((0, curatorService_1.normalizeArtistId)(a.canonicalId));
        if (key && leftArtistNorms.has(key) && !existingSharedArtists.includes(a.label)) {
            existingSharedArtists.push(a.label);
            if (!existingSharedEntities.includes(a.label))
                existingSharedEntities.push(a.label);
        }
    }
    for (const l of rightSummary.labels) {
        const key = (0, curatorService_1.normalizeLabelId)(l.canonicalId);
        if (key && leftLabelNorms.has(key) && !existingSharedLabels.includes(l.label)) {
            existingSharedLabels.push(l.label);
            if (!existingSharedEntities.includes(l.label))
                existingSharedEntities.push(l.label);
        }
    }
    let flankingOntologyReceipts = [];
    if (detailsMap && detailsMap.size > 0) {
        const rawReceipts = (0, ontology_1.computeProjectOntologyReceipts)({
            nodes: [...(leftScene.graphData?.nodes || []), ...(rightScene.graphData?.nodes || [])],
            detailsCache: detailsMap,
            scenes: [leftScene, rightScene],
            maxReceipts: 12,
            prioritizeCrossScene: true,
        });
        const crossSceneOnly = rawReceipts.filter((r) => r.isCrossScene === true);
        flankingOntologyReceipts = (0, ontology_1.formatOntologyReceiptsForPrompt)(crossSceneOnly, 8);
    }
    return {
        targetSceneId,
        leftScene: leftSummary,
        rightScene: rightSummary,
        excludedCanonicalIds: Array.from(excludedIdsSet),
        excludedDisplayNames: Array.from(excludedNamesSet),
        existingSharedEntities,
        existingSharedArtists,
        existingSharedLabels,
        flankingOntologyReceipts,
    };
}
/**
 * Resolves the Step 4B target genre node for an artist lacking a genre edge.
 * - Always reuses an exact canonical ID match inside `podGenreNodes`.
 * - On standard single-movement scenes, falls back to Tier 1 fuzzy Pod Genre Affinity.
 * - On multi-genre context-aware Bridge Scenes, skips fuzzy token-substring snapping so
 *   distinct hydrated atomic genres remain intact (e.g. Hardcore Punk vs. Post-Hardcore).
 */
function resolveStep4BGenreTarget(params) {
    const { rawGenreStr, podGenreNodes, isContextAwareBridge } = params;
    const rawGenres = String(rawGenreStr)
        .split(/[\/,]/)
        .map((g) => g.trim())
        .filter(Boolean);
    const candidateGenre = rawGenres[0] || 'Alternative';
    const canonicalGenreId = (0, genreNormalization_1.normalizeGenreId)(candidateGenre) || (0, curatorService_1.normalizeArtistId)(candidateGenre);
    const formattedGenreLabel = (0, genreNormalization_1.formatGenreDisplayLabel)(candidateGenre, canonicalGenreId);
    const exactMatch = podGenreNodes.find((pgn) => pgn.id === canonicalGenreId ||
        (0, genreNormalization_1.normalizeGenreId)(pgn.label || pgn.id) === canonicalGenreId);
    if (exactMatch) {
        return {
            matchedExistingNode: exactMatch,
            canonicalGenreId,
            formattedGenreLabel,
        };
    }
    if (!isContextAwareBridge) {
        const candidateTokens = rawGenres.flatMap((g) => g.toLowerCase().split(/\s+/).filter((w) => w.length > 2));
        for (const pgn of podGenreNodes) {
            const pgnLabel = (pgn.label || pgn.id).toLowerCase();
            const pgnTokens = pgnLabel.split(/\s+/).filter((w) => w.length > 2);
            const sharesToken = candidateTokens.some((ct) => pgnTokens.some((pt) => ct.includes(pt) || pt.includes(ct)));
            if (sharesToken) {
                return {
                    matchedExistingNode: pgn,
                    canonicalGenreId,
                    formattedGenreLabel,
                };
            }
        }
    }
    return {
        matchedExistingNode: null,
        canonicalGenreId,
        formattedGenreLabel,
    };
}
/**
 * Post-Step-2 canonical ID remapping and duplicate alias re-check for elastic Bridge Scenes.
 * 1. Re-checks post-Step-2 canonicalized artist/label node IDs against excludedCanonicalIds,
 *    stripping any alias that resolved to an already-mapped flanking or prior-bridge entity.
 * 2. Remaps every bridgeCrossSceneLinks endpoint through artistIdRewriteMap / labelIdRewriteMap.
 * 3. Prunes any orphaned bridgeCrossSceneLinks whose bridge entity did not survive.
 */
function remapAndPruneBridgeAfterStep2(params) {
    const { finalGraph, bridgeCrossSceneLinks, artistIdRewriteMap, labelIdRewriteMap, excludedCanonicalIds, targetSceneId, } = params;
    const excludedSet = new Set((excludedCanonicalIds || []).map((id) => (0, curatorService_1.normalizeArtistId)(id)).filter(Boolean));
    const excludedBareSet = new Set(Array.from(excludedSet).map((id) => (0, isoCountries_1.stripCountrySlug)(id)).filter(Boolean));
    const isExcludedAfterRewrite = (nodeId, isLabel) => {
        const norm = isLabel ? (0, curatorService_1.normalizeLabelId)(nodeId) : (0, curatorService_1.normalizeArtistId)(nodeId);
        const bare = isLabel ? norm : (0, isoCountries_1.stripCountrySlug)(norm);
        if (norm && excludedSet.has(norm))
            return true;
        if (bare && excludedBareSet.has(bare)) {
            const candIso = isLabel ? null : (0, isoCountries_1.extractTrailingCountryIso)(norm);
            if (!candIso)
                return true;
            for (const ex of excludedSet) {
                if ((0, isoCountries_1.stripCountrySlug)(ex) === bare) {
                    const exIso = (0, isoCountries_1.extractTrailingCountryIso)(ex);
                    if (!exIso || (0, isoCountries_1.areCountryIsosCompatible)(candIso, exIso))
                        return true;
                }
            }
        }
        return false;
    };
    const nodes = Array.isArray(finalGraph?.nodes) ? finalGraph.nodes : [];
    const links = Array.isArray(finalGraph?.links) ? finalGraph.links : [];
    const strippedPostStep2Ids = [];
    const strippedSet = new Set();
    const survivingEntities = nodes.filter((n) => {
        if (!n || (n.type !== "artist" && n.type !== "label"))
            return true;
        const isLabel = n.type === "label";
        if (isExcludedAfterRewrite(String(n.id), isLabel)) {
            strippedPostStep2Ids.push(String(n.id));
            strippedSet.add(String(n.id));
            return false;
        }
        return true;
    });
    const remainingArtists = survivingEntities.filter((n) => (n.type || "artist") === "artist");
    if (remainingArtists.length === 0) {
        return {
            finalGraph: { nodes: [], links: [] },
            bridgeCrossSceneLinks: [],
            strippedPostStep2Ids,
            remainingArtistCount: 0,
        };
    }
    const survivingEntityIds = new Set(survivingEntities
        .filter((n) => n.type === "artist" || n.type === "label")
        .map((n) => String(n.id)));
    const keptLinks = links.filter((l) => {
        const s = typeof l.source === "string" ? l.source : String(l.source?.id || "");
        const t = typeof l.target === "string" ? l.target : String(l.target?.id || "");
        return !strippedSet.has(s) && !strippedSet.has(t);
    });
    const linkedNodeIds = new Set();
    for (const l of keptLinks) {
        const s = typeof l.source === "string" ? l.source : String(l.source?.id || "");
        const t = typeof l.target === "string" ? l.target : String(l.target?.id || "");
        if (survivingEntityIds.has(s))
            linkedNodeIds.add(t);
        if (survivingEntityIds.has(t))
            linkedNodeIds.add(s);
    }
    const finalNodes = survivingEntities.filter((n) => {
        if (n.type === "artist" || n.type === "label") {
            if (n.type === "label")
                return linkedNodeIds.has(String(n.id));
            return true;
        }
        return linkedNodeIds.has(String(n.id));
    });
    const finalNodeIds = new Set(finalNodes.map((n) => String(n.id)));
    const finalLinks = keptLinks.filter((l) => {
        const s = typeof l.source === "string" ? l.source : String(l.source?.id || "");
        const t = typeof l.target === "string" ? l.target : String(l.target?.id || "");
        return finalNodeIds.has(s) && finalNodeIds.has(t);
    });
    const remapId = (rawId) => {
        const clean = (0, multiSceneUtils_1.stripSceneNamespace)(rawId);
        const normA = (0, curatorService_1.normalizeArtistId)(clean);
        const bareA = (0, isoCountries_1.stripCountrySlug)(normA);
        const normL = (0, curatorService_1.normalizeLabelId)(clean);
        if (artistIdRewriteMap.has(normA))
            return artistIdRewriteMap.get(normA);
        if (labelIdRewriteMap.has(normL))
            return labelIdRewriteMap.get(normL);
        if (bareA && artistIdRewriteMap.has(bareA)) {
            const cand = artistIdRewriteMap.get(bareA);
            const srcIso = (0, isoCountries_1.extractTrailingCountryIso)(normA);
            if (!srcIso || (0, isoCountries_1.areCountryIsosCompatible)(srcIso, (0, isoCountries_1.extractTrailingCountryIso)(cand))) {
                return cand;
            }
        }
        return clean;
    };
    const remappedLinks = [];
    const seenKeys = new Set();
    for (const link of bridgeCrossSceneLinks || []) {
        if (!link)
            continue;
        const isSourceBridge = link.sourceSceneId === targetSceneId;
        const isTargetBridge = link.targetSceneId === targetSceneId;
        const nextSrcCanon = isSourceBridge ? remapId(link.sourceCanonicalId) : link.sourceCanonicalId;
        const nextTgtCanon = isTargetBridge ? remapId(link.targetCanonicalId) : link.targetCanonicalId;
        if (isSourceBridge && !finalNodeIds.has(nextSrcCanon))
            continue;
        if (isTargetBridge && !finalNodeIds.has(nextTgtCanon))
            continue;
        const nextSrcNodeId = (0, multiSceneUtils_1.namespaceSceneNodeId)(link.sourceSceneId, nextSrcCanon);
        const nextTgtNodeId = (0, multiSceneUtils_1.namespaceSceneNodeId)(link.targetSceneId, nextTgtCanon);
        const dedupeKey = [nextSrcNodeId.toLowerCase(), nextTgtNodeId.toLowerCase()].sort().join("--");
        if (seenKeys.has(dedupeKey))
            continue;
        seenKeys.add(dedupeKey);
        const normalized = (0, multiSceneUtils_1.normalizeCrossSceneLink)({
            ...link,
            id: `${nextSrcNodeId}--${nextTgtNodeId}`,
            source: nextSrcNodeId,
            target: nextTgtNodeId,
            sourceNodeId: nextSrcNodeId,
            targetNodeId: nextTgtNodeId,
            sourceCanonicalId: nextSrcCanon,
            targetCanonicalId: nextTgtCanon,
            fromNodeId: nextSrcCanon,
            toNodeId: nextTgtCanon,
        });
        if (normalized)
            remappedLinks.push(normalized);
    }
    return {
        finalGraph: { nodes: finalNodes, links: finalLinks },
        bridgeCrossSceneLinks: remappedLinks,
        strippedPostStep2Ids,
        remainingArtistCount: remainingArtists.length,
    };
}
/**
 * Checks whether both outer flanking scenes remain anchored to surviving Bridge entities
 * after Step 2 hydration / Option P2 pruning. Accounts for Step 2 canonical ID re-keying
 * (e.g. leading-"The" re-keys via artistIdRewriteMap / labelIdRewriteMap) so valid re-keyed
 * anchors are never misclassified as severed flanks.
 */
function detectSeveredBridgeFlanks(params) {
    const { survivingNodes, pendingBridgeCrossSceneLinks, leftSceneId, rightSceneId, targetSceneId, artistIdRewriteMap, labelIdRewriteMap, } = params;
    const survivingArtistExact = new Set();
    const survivingArtistNorm = new Set();
    const survivingArtistBareNoThe = new Set();
    const survivingArtistIsosByBareNoThe = new Map();
    const survivingLabelNorm = new Set();
    for (const node of survivingNodes || []) {
        if (!node || !node.id)
            continue;
        const rawId = String(node.id);
        const typeLower = String(node.type || "artist").toLowerCase();
        if (typeLower === "label") {
            const normL = (0, curatorService_1.normalizeLabelId)(rawId);
            if (normL)
                survivingLabelNorm.add(normL);
            continue;
        }
        if (typeLower !== "artist")
            continue;
        survivingArtistExact.add(rawId);
        const normA = (0, curatorService_1.normalizeArtistId)(rawId);
        if (normA)
            survivingArtistNorm.add(normA);
        const bare = (0, isoCountries_1.stripCountrySlug)(normA);
        const bareNoThe = (0, isoCountries_1.stripLeadingTheFromSlug)(bare);
        if (bareNoThe) {
            survivingArtistBareNoThe.add(bareNoThe);
            const iso = (0, isoCountries_1.extractTrailingCountryIso)(normA);
            if (iso) {
                let isoSet = survivingArtistIsosByBareNoThe.get(bareNoThe);
                if (!isoSet) {
                    isoSet = new Set();
                    survivingArtistIsosByBareNoThe.set(bareNoThe, isoSet);
                }
                isoSet.add(iso);
            }
        }
    }
    const expandCandidates = (rawCanonId) => {
        const clean = (0, multiSceneUtils_1.stripSceneNamespace)(rawCanonId || "");
        const cands = new Set();
        if (!clean)
            return [];
        cands.add(clean);
        const normA = (0, curatorService_1.normalizeArtistId)(clean);
        const normL = (0, curatorService_1.normalizeLabelId)(clean);
        if (normA)
            cands.add(normA);
        if (normL)
            cands.add(normL);
        const addFromMap = (map, key) => {
            if (!map || !key)
                return;
            const forward = map.get(key);
            if (forward)
                cands.add(forward);
            for (const [k, v] of map.entries()) {
                if (v === key)
                    cands.add(k);
                if (k === key)
                    cands.add(v);
            }
        };
        addFromMap(artistIdRewriteMap, clean);
        addFromMap(artistIdRewriteMap, normA);
        addFromMap(labelIdRewriteMap, clean);
        addFromMap(labelIdRewriteMap, normL);
        return Array.from(cands);
    };
    const doesBridgeEntitySurvive = (rawCanonId) => {
        const candidates = expandCandidates(rawCanonId);
        for (const cand of candidates) {
            if (survivingArtistExact.has(cand))
                return true;
            const normA = (0, curatorService_1.normalizeArtistId)(cand);
            if (normA && survivingArtistNorm.has(normA))
                return true;
            const normL = (0, curatorService_1.normalizeLabelId)(cand);
            if (normL && survivingLabelNorm.has(normL))
                return true;
            const bare = (0, isoCountries_1.stripCountrySlug)(normA);
            const bareNoThe = (0, isoCountries_1.stripLeadingTheFromSlug)(bare);
            if (bareNoThe && survivingArtistBareNoThe.has(bareNoThe)) {
                const candIso = (0, isoCountries_1.extractTrailingCountryIso)(normA);
                const isoSet = survivingArtistIsosByBareNoThe.get(bareNoThe);
                if (!candIso || !isoSet || isoSet.size === 0)
                    return true;
                for (const existingIso of isoSet) {
                    if ((0, isoCountries_1.areCountryIsosCompatible)(candIso, existingIso))
                        return true;
                }
            }
        }
        return false;
    };
    const survivingAnchorLinks = [];
    const prunedAnchorBridgeIdsSet = new Set();
    const anchoredFlanksSet = new Set();
    for (const link of pendingBridgeCrossSceneLinks || []) {
        if (!link)
            continue;
        const isSourceBridge = link.sourceSceneId === targetSceneId;
        const isTargetBridge = link.targetSceneId === targetSceneId;
        if (!isSourceBridge && !isTargetBridge)
            continue;
        const bridgeCanonId = isSourceBridge ? link.sourceCanonicalId : link.targetCanonicalId;
        const flankSceneId = isSourceBridge ? link.targetSceneId : link.sourceSceneId;
        if (doesBridgeEntitySurvive(bridgeCanonId)) {
            survivingAnchorLinks.push(link);
            if (flankSceneId === leftSceneId || flankSceneId === rightSceneId) {
                anchoredFlanksSet.add(flankSceneId);
            }
        }
        else if (bridgeCanonId) {
            prunedAnchorBridgeIdsSet.add((0, multiSceneUtils_1.stripSceneNamespace)(bridgeCanonId));
        }
    }
    const flankOrder = [leftSceneId, rightSceneId].filter(Boolean);
    const anchoredFlankSceneIds = flankOrder.filter((fid) => anchoredFlanksSet.has(fid));
    const severedFlankSceneIds = flankOrder.filter((fid) => !anchoredFlanksSet.has(fid));
    return {
        survivingAnchorLinks,
        anchoredFlankSceneIds,
        severedFlankSceneIds,
        prunedAnchorBridgeIds: Array.from(prunedAnchorBridgeIdsSet),
    };
}
/**
 * Non-regressive winner selector between Attempt 1 and Attempt 2 Clean Bridge Re-Roll drafts.
 */
function selectWinningBridgeDraft(attempt1, attempt2) {
    if (attempt2.survivingArtistCount === 0 && attempt1.survivingArtistCount > 0) {
        return { winner: attempt1, selectedAttempt: 1 };
    }
    if (attempt2.anchoredFlankCount > attempt1.anchoredFlankCount) {
        return { winner: attempt2, selectedAttempt: 2 };
    }
    if (attempt2.anchoredFlankCount === attempt1.anchoredFlankCount &&
        attempt2.survivingArtistCount >= attempt1.survivingArtistCount) {
        return { winner: attempt2, selectedAttempt: 2 };
    }
    return { winner: attempt1, selectedAttempt: 1 };
}
/**
 * Computes net-new crossover artists/labels vs. duplicated sibling acts for Bridge Scene Step 3.
 */
function buildBridgeEditorialContext(params) {
    const { targetSceneId, artistList, finalGraph, existingProjectScenes } = params;
    if (!Array.isArray(artistList) ||
        artistList.length < 2 ||
        !Array.isArray(existingProjectScenes) ||
        existingProjectScenes.length < 2) {
        return undefined;
    }
    const candidateSeedString = artistList.join('::');
    const candidateScene = (0, multiSceneUtils_1.normalizeProjectScene)({
        id: targetSceneId,
        sceneId: targetSceneId,
        seedArtists: candidateSeedString,
        curatedSeedArtists: candidateSeedString,
        graphData: finalGraph || { nodes: [], links: [] },
    });
    let replaced = false;
    const boardScenes = existingProjectScenes.map((s, idx) => {
        const sid = s.sceneId || s.id || `scene-${idx + 1}`;
        if (sid === targetSceneId) {
            replaced = true;
            return { ...s, ...candidateScene, customName: s.customName, curatedSceneName: s.curatedSceneName };
        }
        return s;
    });
    if (!replaced) {
        boardScenes.push(candidateScene);
    }
    if (!isStructuralBridgeSceneOnBoard(candidateScene, boardScenes)) {
        return undefined;
    }
    const candidateSeeds = resolveDeduplicatedSceneSeedsForOrdering(candidateScene);
    const populatedSiblingsWithIndex = boardScenes
        .map((scene, idx) => ({
        scene,
        idx,
        sid: scene.sceneId || scene.id || `scene-${idx + 1}`,
    }))
        .filter(({ scene, sid }) => sid !== targetSceneId && (scene.graphData?.nodes?.length ?? 0) > 0);
    const matchingSiblings = populatedSiblingsWithIndex.filter(({ scene }) => {
        const sibSeeds = resolveDeduplicatedSceneSeedsForOrdering(scene);
        return sibSeeds.some((seed) => (0, multiSceneUtils_1.isCanonicalSeedMatch)(seed, candidateSeeds));
    });
    const siblingsForSummary = matchingSiblings.length > 0 ? matchingSiblings : populatedSiblingsWithIndex;
    const siblingSceneDescriptions = [];
    const seenDescriptions = new Set();
    for (const { scene, idx } of siblingsForSummary) {
        const displayName = (0, multiSceneUtils_1.getSceneDisplayName)(scene, idx);
        const humanSeeds = (0, multiSceneUtils_1.toSeedArtistsArray)(scene.curatedSeedArtists || scene.seedArtists);
        const sibSeeds = humanSeeds.length > 0
            ? humanSeeds.map((s) => (0, curatorService_1.cleanArtistDisplayName)(s) || s)
            : resolveDeduplicatedSceneSeedsForOrdering(scene).map((s) => (0, curatorService_1.titleCaseArtistId)((0, isoCountries_1.stripCountrySlug)(s)));
        const seedSummary = sibSeeds.join(', ');
        const desc = seedSummary && seedSummary.toLowerCase() !== displayName.toLowerCase()
            ? `${displayName} (${seedSummary})`
            : displayName;
        if (desc && !seenDescriptions.has(desc.toLowerCase())) {
            seenDescriptions.add(desc.toLowerCase());
            siblingSceneDescriptions.push(desc);
        }
    }
    const compositeNodes = [];
    const siblingLabelIds = new Set();
    for (const { scene, sid } of populatedSiblingsWithIndex) {
        for (const n of scene.graphData?.nodes || []) {
            if (!n || !n.id)
                continue;
            const canon = (0, multiSceneUtils_1.stripSceneNamespace)(String(n.canonicalId || n.id));
            if (n.type === 'label') {
                const lblKey = (0, curatorService_1.normalizeLabelId)(n.label || canon);
                if (lblKey)
                    siblingLabelIds.add(lblKey);
                continue;
            }
            const nType = n.type;
            if (!nType || nType === 'artist' || nType === 'root' || nType === 'seed' || Boolean(n.isRoot)) {
                compositeNodes.push({
                    ...n,
                    id: (0, multiSceneUtils_1.namespaceSceneNodeId)(sid, canon),
                    canonicalId: canon,
                    sceneId: sid,
                });
            }
        }
    }
    for (const n of finalGraph?.nodes || []) {
        if (!n || !n.id)
            continue;
        const nType = n.type;
        if (!nType || nType === 'artist' || nType === 'root' || nType === 'seed' || Boolean(n.isRoot)) {
            const canon = (0, multiSceneUtils_1.stripSceneNamespace)(String(n.canonicalId || n.id));
            compositeNodes.push({
                ...n,
                id: (0, multiSceneUtils_1.namespaceSceneNodeId)(targetSceneId, canon),
                canonicalId: canon,
                sceneId: targetSceneId,
            });
        }
    }
    const dupMap = (0, multiSceneUtils_1.computeSceneDuplicateNodeMap)(compositeNodes, []);
    const dupArtistIds = dupMap.get(targetSceneId)?.duplicateArtistIds || new Set();
    const duplicatedArtists = [];
    const seenDupNames = new Set();
    const crossoverArtists = [];
    const seenCrossoverNames = new Set();
    const netNewLabels = [];
    const seenNetNewLabels = new Set();
    const allBridgeLabels = [];
    const seenAllBridgeLabels = new Set();
    for (const n of finalGraph?.nodes || []) {
        if (!n || !n.id)
            continue;
        const rawCanon = (0, multiSceneUtils_1.stripSceneNamespace)(String(n.canonicalId || n.id));
        if (n.type === 'label') {
            const rawLbl = String(n.label || rawCanon).trim();
            const displayLbl = (0, curatorService_1.cleanLabelDisplayName)(rawLbl) || rawLbl;
            const lblKey = (0, curatorService_1.normalizeLabelId)(rawLbl) || (0, curatorService_1.normalizeLabelId)(rawCanon);
            if (displayLbl && !seenAllBridgeLabels.has(displayLbl.toLowerCase())) {
                seenAllBridgeLabels.add(displayLbl.toLowerCase());
                allBridgeLabels.push(displayLbl);
            }
            if (displayLbl && lblKey && !siblingLabelIds.has(lblKey) && !seenNetNewLabels.has(displayLbl.toLowerCase())) {
                seenNetNewLabels.add(displayLbl.toLowerCase());
                netNewLabels.push(displayLbl);
            }
            continue;
        }
        const nType = n.type;
        if (!nType || nType === 'artist' || nType === 'root' || nType === 'seed' || Boolean(n.isRoot)) {
            const namespacedLower = (0, multiSceneUtils_1.namespaceSceneNodeId)(targetSceneId, rawCanon).toLowerCase();
            const rawName = String(n.label || '').trim() || (0, curatorService_1.titleCaseArtistId)((0, isoCountries_1.stripCountrySlug)(rawCanon));
            const displayName = (0, curatorService_1.cleanArtistDisplayName)(rawName) || rawName;
            if (!displayName)
                continue;
            if (dupArtistIds.has(namespacedLower)) {
                if (!seenDupNames.has(displayName.toLowerCase())) {
                    seenDupNames.add(displayName.toLowerCase());
                    duplicatedArtists.push(displayName);
                }
                continue;
            }
            const isRootNode = Boolean(n.isSeed || n.isRoot || nType === 'root' || nType === 'seed') ||
                (0, multiSceneUtils_1.isCanonicalSeedMatch)(rawCanon, artistList) ||
                (0, multiSceneUtils_1.isCanonicalSeedMatch)(displayName, artistList);
            if (!isRootNode && !seenCrossoverNames.has(displayName.toLowerCase())) {
                seenCrossoverNames.add(displayName.toLowerCase());
                crossoverArtists.push(displayName);
            }
        }
    }
    const crossoverLabels = netNewLabels.length > 0 ? netNewLabels : allBridgeLabels;
    if (siblingSceneDescriptions.length === 0 &&
        crossoverArtists.length === 0 &&
        duplicatedArtists.length === 0) {
        return undefined;
    }
    return {
        siblingSceneDescriptions,
        crossoverArtists,
        crossoverLabels,
        duplicatedArtists,
    };
}
/**
 * Resolves the persisted project activeSceneId on job completion or intermediate baton handoff.
 * Final completion (`nextChainedJobId === null`) always lands on the first sorted scene (`scene-1`),
 * even when Step 0 or core-before-bridge ordering retargeted the final hop to a middle scene.
 */
function resolveCompletedActiveSceneId(nextChainedJobId, nextChainedTargetSceneId, targetSceneId, finalProjectScenes) {
    if (nextChainedJobId) {
        return nextChainedTargetSceneId || targetSceneId;
    }
    return finalProjectScenes[0]?.sceneId || finalProjectScenes[0]?.id || 'scene-1';
}
/**
 * Resolves the `artists` string passed to chained Baton Handoff and Catch 2 retargeted jobs.
 * Prefers canonical suffixed `seedIds` / `seedArtistIds` (e.g. `against-me-us`) over raw display
 * strings (`Against Me!`) so downstream workers receive unambiguous canonical identities while
 * keeping human display labels in `seedNames`.
 */
function resolveChainedSceneSeedArtistsPayload(scene) {
    if (!scene)
        return '';
    const canonicalIds = Array.isArray(scene.seedIds) && scene.seedIds.length > 0
        ? scene.seedIds
        : (Array.isArray(scene.seedArtistIds) && scene.seedArtistIds.length > 0 ? scene.seedArtistIds : []);
    const cleanedIds = canonicalIds
        .map((id) => String(id || '').trim())
        .filter(Boolean);
    if (cleanedIds.length > 0) {
        return cleanedIds.join('::');
    }
    return String(scene.seedArtists || '').trim();
}
/**
 * Stably partitions the Step 2 hydration queue so primary seed artists are always hydrated
 * in Batch 1 before peer batches (enabling early primary-seed fail-fast before spending
 * Gemini/iTunes compute on remaining batches).
 */
function hoistPrimarySeedsFirst(entities, artistList) {
    if (!Array.isArray(entities) || entities.length <= 1 || !Array.isArray(artistList) || artistList.length === 0) {
        return entities;
    }
    const primarySeeds = [];
    const others = [];
    for (const entity of entities) {
        const isLabel = String(entity?.type || 'artist').toLowerCase() === 'label';
        const isSeed = !isLabel && artistList.some((seed) => (0, isoCountries_1.isEntitySeedMatch)(seed, entity.id) || (entity.name ? (0, isoCountries_1.isEntitySeedMatch)(seed, entity.name) : false));
        if (isSeed) {
            primarySeeds.push(entity);
        }
        else {
            others.push(entity);
        }
    }
    return [...primarySeeds, ...others];
}
/**
 * Checks only primary seed artists belonging to a just-completed hydration batch.
 * Mirrors the post-loop Step 2B gate exactly: allows `_isReadOnly` verified legacy docs
 * and `<1920` pre-recording classical composers (via `isCatalogVerifiedArtist`), and returns
 * the first failed primary seed so the worker can abort immediately before subsequent batches.
 */
function findFailedPrimarySeedInBatch(params) {
    const { chunk, nonNullChunkResults, artistList, resolvedSeedNormMap } = params;
    if (!Array.isArray(chunk) || chunk.length === 0 || !Array.isArray(artistList) || artistList.length === 0) {
        return null;
    }
    for (const entity of chunk) {
        if (String(entity?.type || 'artist').toLowerCase() === 'label')
            continue;
        const matchedSeed = artistList.find((seed) => (0, isoCountries_1.isEntitySeedMatch)(seed, entity.id) || (entity.name ? (0, isoCountries_1.isEntitySeedMatch)(seed, entity.name) : false));
        if (!matchedSeed)
            continue;
        const seedNorm = (0, curatorService_1.normalizeArtistId)(matchedSeed);
        const canonicalSeedId = resolvedSeedNormMap.get(seedNorm) ?? (0, curatorService_1.normalizeArtistId)(entity.id);
        const stagedSeed = nonNullChunkResults.find((r) => !r.isLabel &&
            (r.pair[0] === entity.id ||
                r.pair[0] === canonicalSeedId ||
                (0, isoCountries_1.isEntitySeedMatch)(matchedSeed, r.pair[0])));
        const seedDetails = stagedSeed?.pair?.[1] ?? null;
        if (!seedDetails || (!seedDetails._isReadOnly && !(0, cacheQualification_1.isCatalogVerifiedArtist)(seedDetails))) {
            return { canonicalSeedId, seedDetails };
        }
    }
    return null;
}
/**
 * Recomputes a project's auto-generated title from surviving completed scenes after a
 * partial multi-scene hop failure (e.g. `"Rufio + Against Me!"` -> `"Rufio"`), strictly
 * preserving bespoke user-customized titles under Rule 16 (`isAutoGeneratedProjectTitle`).
 */
function resolvePartialHopFailureProjectTitle(params) {
    const { currentName, allScenes, completedScenes, detailsCache } = params;
    if (!Array.isArray(completedScenes) || completedScenes.length === 0) {
        return null;
    }
    if (!(0, multiSceneUtils_1.isAutoGeneratedProjectTitle)(currentName, allScenes, detailsCache)) {
        return null;
    }
    const nextTitle = (0, multiSceneUtils_1.generateProjectTitleFromScenes)(completedScenes, detailsCache);
    return nextTitle && nextTitle !== 'Untitled Zcene' ? nextTitle : null;
}
/**
 * Builds the complete surviving Firestore project update after a partial multi-scene
 * hop failure (including Step 0 Direct Hit scenes that were hydrated in memory before
 * an earlier hop failed). Drops the failed scene and any uncurated or orphaned Bridge
 * Scenes, canonically re-indexes surviving scenes starting at `scene-1`, and persists
 * graphData, compacted detailsCache, seedImageUrls, entity lists, activeSceneId, and
 * recomputed auto-title so no empty zombie project is ever marked `completed`.
 */
function buildPartialHopFailureSurvivingPayload(params) {
    const { allScenes, failedSceneId, detailsMap, liveDetailsCache, canvasLayout, existingCrossSceneLinks, existingOverarchingRationale, currentName, fallbackArtistsStr, } = params;
    if (!Array.isArray(allScenes) || allScenes.length === 0) {
        return null;
    }
    const getSceneKey = (scene, idx) => String(scene?.sceneId || scene?.id || `scene-${idx + 1}`).trim();
    const isBridge = (scene) => scene.isAutoBridge === true || isStructuralBridgeSceneOnBoard(scene, allScenes);
    const hasPopulatedNodes = (scene) => Boolean(scene?.graphData && Array.isArray(scene.graphData.nodes) && scene.graphData.nodes.length > 0);
    const survivingCoreSceneKeys = new Set();
    for (let idx = 0; idx < allScenes.length; idx++) {
        const scene = allScenes[idx];
        const sceneKey = getSceneKey(scene, idx);
        if (failedSceneId && sceneKey === failedSceneId)
            continue;
        if (!(0, multiSceneUtils_1.isSceneCuratedOrCompleted)(scene))
            continue;
        if (isBridge(scene))
            continue;
        if (!hasPopulatedNodes(scene))
            continue;
        survivingCoreSceneKeys.add(sceneKey);
    }
    if (survivingCoreSceneKeys.size === 0) {
        return null;
    }
    const survivingScenes = [];
    for (let idx = 0; idx < allScenes.length; idx++) {
        const scene = allScenes[idx];
        const sceneKey = getSceneKey(scene, idx);
        if (failedSceneId && sceneKey === failedSceneId)
            continue;
        if (survivingCoreSceneKeys.has(sceneKey)) {
            survivingScenes.push(scene);
            continue;
        }
        // Keep a completed Bridge Scene strictly when both immediate original neighbors survived.
        if (isBridge(scene) && (0, multiSceneUtils_1.isSceneCuratedOrCompleted)(scene)) {
            const prevScene = idx > 0 ? allScenes[idx - 1] : null;
            const nextScene = idx + 1 < allScenes.length ? allScenes[idx + 1] : null;
            const prevKey = prevScene ? getSceneKey(prevScene, idx - 1) : '';
            const nextKey = nextScene ? getSceneKey(nextScene, idx + 1) : '';
            if (prevKey &&
                nextKey &&
                survivingCoreSceneKeys.has(prevKey) &&
                survivingCoreSceneKeys.has(nextKey)) {
                survivingScenes.push(scene);
            }
        }
    }
    if (survivingScenes.length === 0) {
        return null;
    }
    const { canonicalScenes, canonicalLayout } = (0, multiSceneUtils_1.canonicalizeProjectScenes)(survivingScenes, canvasLayout);
    const nextCrossSceneLinks = canonicalScenes.length >= 2
        ? (0, multiSceneUtils_1.canonicalizeCrossSceneLinks)((0, multiSceneUtils_1.parseCrossSceneLinks)(existingCrossSceneLinks), canonicalScenes)
        : [];
    const nextOverarchingRationale = canonicalScenes.length >= 2 ? (existingOverarchingRationale || '') : '';
    const projectGraphToPersist = (0, multiSceneUtils_1.buildCompositeCanvasGraph)(canonicalScenes, nextCrossSceneLinks, canonicalLayout);
    // Merge live project detailsCache first, then overlay in-memory Step 0 detailsMap so fresh peer profiles win.
    const unifiedDetailsMap = new Map();
    const ingestIntoUnifiedMap = (source) => {
        if (!source)
            return;
        if (source instanceof Map) {
            source.forEach((value, key) => {
                if (typeof key === 'string' && key && value && typeof value === 'object') {
                    unifiedDetailsMap.set(key, value);
                }
            });
            return;
        }
        let parsed = source;
        if (typeof source === 'string') {
            try {
                parsed = JSON.parse(source);
            }
            catch {
                return;
            }
        }
        if (Array.isArray(parsed)) {
            for (const entry of parsed) {
                if (Array.isArray(entry) && typeof entry[0] === 'string' && entry[0] && entry[1] && typeof entry[1] === 'object') {
                    unifiedDetailsMap.set(entry[0], entry[1]);
                }
            }
        }
        else if (parsed && typeof parsed === 'object') {
            for (const [key, value] of Object.entries(parsed)) {
                if (key && value && typeof value === 'object') {
                    unifiedDetailsMap.set(key, value);
                }
            }
        }
    };
    ingestIntoUnifiedMap(liveDetailsCache);
    ingestIntoUnifiedMap(detailsMap);
    const compactedCacheEntries = (0, multiSceneUtils_1.compactDetailsCacheToCanonical)(unifiedDetailsMap, projectGraphToPersist.nodes);
    const nextSeedArtists = (0, multiSceneUtils_1.getAllProjectSeedArtistsString)(canonicalScenes, fallbackArtistsStr || '');
    const nextSeedArtistIds = (0, multiSceneUtils_1.getAllProjectSeedIds)(canonicalScenes);
    const { artistEntityIds, labelEntityIds, hoistedActiveNodes, } = derivePersistedProjectEntityLists(canonicalScenes, projectGraphToPersist, nextSeedArtists);
    const extractedSeedImageUrls = [];
    for (const seed of nextSeedArtistIds) {
        const seedNorm = (0, curatorService_1.normalizeArtistId)(seed);
        const match = compactedCacheEntries.find((item) => {
            const key = (0, curatorService_1.normalizeArtistId)(item[0]);
            return (0, isoCountries_1.isEntitySeedMatch)(seedNorm, key) || key === seedNorm || key.startsWith(seedNorm + '-') || seedNorm.startsWith(key + '-');
        });
        let url = null;
        if (match && match[1]) {
            const candidate = match[1].imageUrl || match[1].details?.imageUrl || null;
            if (candidate &&
                candidate !== 'not-found' &&
                typeof candidate === 'string' &&
                candidate.trim().length > 0 &&
                !(0, curatorService_1.isUnverifiedWikimediaUrl)(candidate)) {
                url = candidate.trim();
            }
        }
        extractedSeedImageUrls.push(url);
    }
    const extractedSeedImageUrl = extractedSeedImageUrls.find((u) => Boolean(u)) || null;
    const recomputedTitle = resolvePartialHopFailureProjectTitle({
        currentName,
        allScenes,
        completedScenes: canonicalScenes,
        detailsCache: compactedCacheEntries,
    });
    const projectUpdate = {
        schemaVersion: 43,
        scenes: JSON.stringify(canonicalScenes),
        sceneCount: canonicalScenes.length,
        activeSceneId: canonicalScenes[0]?.sceneId || 'scene-1',
        graphData: JSON.stringify(projectGraphToPersist),
        detailsCache: JSON.stringify(compactedCacheEntries),
        overarchingRationale: nextOverarchingRationale,
        crossSceneLinks: JSON.stringify(nextCrossSceneLinks),
        ...(canonicalLayout.length > 0 ? { canvasLayout: JSON.stringify(canonicalLayout) } : {}),
        seedArtists: nextSeedArtists,
        seedArtistIds: nextSeedArtistIds,
        artistIds: artistEntityIds,
        labelIds: labelEntityIds,
        activeNodes: hoistedActiveNodes,
        seedImageUrls: extractedSeedImageUrls,
        seedImageUrl: extractedSeedImageUrl,
        ...(recomputedTitle ? { name: recomputedTitle } : {}),
    };
    return { canonicalScenes, projectUpdate };
}
/**
 * Extracts a human-readable display name, slug, and combined admin label for the
 * artist that triggered a curation failure (e.g. "Angine de Poitrine (angine-de-poitrine-fr)").
 */
function resolveFailedArtistInfo(params) {
    const { error, targetSceneId, scenes, artistList, seedNames, lockedSeeds } = params;
    const rawMsg = String(error?.message || error || '');
    const seedMatch = rawMsg.match(/Primary seed "([^"]+)"/i);
    const matchedSlug = seedMatch?.[1]?.trim() || null;
    const targetScene = Array.isArray(scenes)
        ? scenes.find((s) => (s?.sceneId || s?.id) === targetSceneId)
        : undefined;
    const sceneSeedNames = targetScene ? (0, multiSceneUtils_1.toSeedArtistsArray)(targetScene.seedArtists) : [];
    const fallbackSlug = matchedSlug ||
        (Array.isArray(artistList) && artistList.length > 0 ? String(artistList[0] || '').trim() : '') ||
        null;
    let displayName = null;
    if (fallbackSlug) {
        const norm = (0, curatorService_1.normalizeArtistId)(fallbackSlug);
        const bare = (0, isoCountries_1.stripCountrySlug)(norm);
        const locked = lockedSeeds?.[fallbackSlug] ||
            (norm ? lockedSeeds?.[norm] : undefined) ||
            (bare ? lockedSeeds?.[bare] : undefined);
        const mappedName = seedNames?.[fallbackSlug] ||
            (norm ? seedNames?.[norm] : undefined) ||
            (bare ? seedNames?.[bare] : undefined) ||
            locked?.name;
        if (typeof mappedName === 'string' && mappedName.trim()) {
            displayName = mappedName.trim();
        }
        else if (sceneSeedNames.length > 0) {
            const matchedSceneName = sceneSeedNames.find((name) => (0, isoCountries_1.isEntitySeedMatch)(fallbackSlug, name));
            if (matchedSceneName) {
                displayName = matchedSceneName.trim();
            }
        }
        if (!displayName) {
            displayName = (0, curatorService_1.cleanArtistDisplayName)((0, curatorService_1.titleCaseArtistId)((0, isoCountries_1.stripCountrySlug)(fallbackSlug))) || null;
        }
    }
    else if (sceneSeedNames.length > 0) {
        displayName = sceneSeedNames[0].trim() || null;
    }
    const slug = fallbackSlug || null;
    let label = null;
    if (displayName && slug && displayName.toLowerCase() !== slug.toLowerCase()) {
        label = `${displayName} (${slug})`;
    }
    else {
        label = displayName || slug || null;
    }
    return { displayName, slug, label };
}
/**
 * Interpolates a known failed artist display name into the translated UNVERIFIED_SEED_ENTITY
 * message while leaving all other messages untouched.
 */
function formatUserFacingFailureMessage(baseTranslatedMessage, errorCode, failedArtistDisplayName) {
    const cleanName = typeof failedArtistDisplayName === 'string' ? failedArtistDisplayName.trim() : '';
    if (errorCode === 'UNVERIFIED_SEED_ENTITY' && cleanName) {
        return baseTranslatedMessage.replace('enough real catalog history here to map this scene cleanly.', `enough real catalog history for ${cleanName} to map this scene cleanly.`);
    }
    return baseTranslatedMessage;
}
/**
 * Non-destructively verifies and canonicalizes a cached entity profile's `details.origin`
 * to full `City, Country` (or `Country`) using `originGeoVerifier` + `shared/originNormalization.ts`.
 * Handles both cached labels (`New Haven, USA` -> `New Haven, United States`) and cached artists
 * (`Brooklyn, NY, USA` -> `New York, United States`).
 */
function canonicalizeCachedProfileOrigin(profile, expectedIso, fallbackName) {
    if (!profile || typeof profile !== 'object' || !profile.details || typeof profile.details !== 'object') {
        return { profile, didChange: false, wasStripped: false };
    }
    const rawOrigin = typeof profile.details.origin === 'string' ? profile.details.origin.trim() : '';
    if (!rawOrigin) {
        return { profile, didChange: false, wasStripped: false };
    }
    let candidateOrigin = rawOrigin;
    let wasStripped = false;
    if (!(0, originGeoVerifier_1.isOriginCityVerifiedForCountry)(rawOrigin, expectedIso)) {
        const healResult = (0, originGeoVerifier_1.verifyOriginCityMatchesCountry)(rawOrigin, profile.members, profile.details.artist || fallbackName, expectedIso);
        if (healResult.sanitizedOrigin) {
            candidateOrigin = healResult.sanitizedOrigin;
            wasStripped = healResult.wasStripped;
        }
    }
    const canonicalOrigin = (0, originNormalization_1.canonicalizeOriginString)(candidateOrigin, expectedIso) || candidateOrigin;
    if (!canonicalOrigin || canonicalOrigin === profile.details.origin) {
        return { profile, didChange: false, wasStripped };
    }
    return {
        profile: {
            ...profile,
            details: {
                ...profile.details,
                origin: canonicalOrigin,
            },
        },
        didChange: true,
        wasStripped,
        previousOrigin: rawOrigin,
        canonicalOrigin,
    };
}
/**
 * Computes the minimal Firestore self-heal patch to persist a canonicalized `details.origin`
 * onto an existing Tier 1 `/labels/{id}` or `/artists/{id}` document when skipped by
 * `shouldSkipStep6ProactiveCacheUpdate` (handling both object and legacy JSON-string `detailsCache`).
 */
function computeStep6OriginSelfHealPatch(existingDocData, recDetails, expectedIso) {
    if (!existingDocData || !recDetails?.details?.origin || typeof recDetails.details.origin !== 'string') {
        return {};
    }
    const targetOrigin = (0, originNormalization_1.canonicalizeOriginString)(recDetails.details.origin, expectedIso) || recDetails.details.origin.trim();
    if (!targetOrigin || !(0, originGeoVerifier_1.isOriginCityVerifiedForCountry)(targetOrigin, expectedIso)) {
        return {};
    }
    const rawExistingCache = existingDocData.detailsCache;
    const isStringCache = typeof rawExistingCache === 'string';
    let parsedExisting = rawExistingCache;
    if (isStringCache) {
        try {
            parsedExisting = JSON.parse(rawExistingCache);
        }
        catch {
            return {};
        }
    }
    if (!parsedExisting || typeof parsedExisting !== 'object' || Array.isArray(parsedExisting)) {
        return {};
    }
    const existingOriginVal = parsedExisting?.details?.origin;
    if (typeof existingOriginVal !== 'string' || existingOriginVal === targetOrigin) {
        return {};
    }
    const canonicalExistingVal = (0, originNormalization_1.canonicalizeOriginString)(existingOriginVal, expectedIso);
    const needsOriginHeal = !(0, originGeoVerifier_1.isOriginCityVerifiedForCountry)(existingOriginVal, expectedIso) ||
        (Boolean(canonicalExistingVal) && canonicalExistingVal !== existingOriginVal);
    if (!needsOriginHeal) {
        return {};
    }
    if (isStringCache) {
        return {
            detailsCache: JSON.stringify({
                ...parsedExisting,
                details: {
                    ...(parsedExisting.details || {}),
                    origin: targetOrigin,
                },
            }),
        };
    }
    return { 'detailsCache.details.origin': targetOrigin };
}
/**
 * Canonicalizes label node IDs (collapsing suffix and alias variants such as `rca-victor` -> `rca`),
 * remaps and deduplicates edges, and prunes Degree-0 orphaned ghost nodes and non-canonical country nodes
 * whenever the graph carries links (preserving minimal `links: []` fixtures).
 */
function canonicalizeAndPruneSceneGraph(graph, protectedSeedIds = new Set()) {
    const rawNodes = Array.isArray(graph?.nodes) ? graph.nodes : [];
    const rawLinks = Array.isArray(graph?.links) ? graph.links : [];
    if (rawNodes.length === 0) {
        return { nodes: [], links: [], prunedNodesCount: 0, prunedLinksCount: 0 };
    }
    // Pass A: Canonical Label ID Normalization & Node/Link Deduplication
    const labelRemap = new Map();
    const dedupedNodesMap = new Map();
    for (const rawNode of rawNodes) {
        if (!rawNode || !rawNode.id)
            continue;
        const node = { ...rawNode };
        if (node.type === 'label') {
            const rawId = (0, multiSceneUtils_1.stripSceneNamespace)(String(node.id));
            const rawCanon = (0, multiSceneUtils_1.stripSceneNamespace)(String(node.canonicalId || node.id));
            const canonicalLabelId = (0, curatorService_1.normalizeLabelId)(rawCanon) || (0, curatorService_1.normalizeLabelId)(node.label || rawId) || rawId;
            const scenePrefix = (0, multiSceneUtils_1.extractSceneIdFromNodeId)(String(node.id));
            const targetNodeId = scenePrefix ? (0, multiSceneUtils_1.namespaceSceneNodeId)(scenePrefix, canonicalLabelId) : canonicalLabelId;
            labelRemap.set(String(node.id), targetNodeId);
            if (rawId)
                labelRemap.set(rawId, canonicalLabelId);
            if (rawCanon)
                labelRemap.set(rawCanon, canonicalLabelId);
            const normRaw = (0, curatorService_1.normalizeArtistId)(rawId);
            if (normRaw)
                labelRemap.set(normRaw, canonicalLabelId);
            node.id = targetNodeId;
            if (node.canonicalId || scenePrefix) {
                node.canonicalId = canonicalLabelId;
            }
        }
        if (!dedupedNodesMap.has(node.id)) {
            dedupedNodesMap.set(node.id, node);
        }
        else if (node.type === 'label') {
            const existing = dedupedNodesMap.get(node.id);
            if (!existing.narrativeSnippet && node.narrativeSnippet) {
                existing.narrativeSnippet = node.narrativeSnippet;
            }
        }
    }
    let nodes = Array.from(dedupedNodesMap.values());
    const resolveEndpointId = (rawEndpointId) => {
        if (labelRemap.has(rawEndpointId))
            return labelRemap.get(rawEndpointId);
        const stripped = (0, multiSceneUtils_1.stripSceneNamespace)(rawEndpointId);
        const mappedStripped = labelRemap.get(stripped) || labelRemap.get((0, curatorService_1.normalizeArtistId)(stripped));
        if (!mappedStripped)
            return rawEndpointId;
        const scenePrefix = (0, multiSceneUtils_1.extractSceneIdFromNodeId)(rawEndpointId);
        return scenePrefix ? (0, multiSceneUtils_1.namespaceSceneNodeId)(scenePrefix, mappedStripped) : mappedStripped;
    };
    const uniqueLinksMap = new Map();
    for (const rawLink of rawLinks) {
        if (!rawLink)
            continue;
        const link = { ...rawLink };
        const sRaw = typeof link.source === 'object' && link.source !== null ? String(link.source.id || '') : String(link.source || '');
        const tRaw = typeof link.target === 'object' && link.target !== null ? String(link.target.id || '') : String(link.target || '');
        if (!sRaw || !tRaw)
            continue;
        const finalS = resolveEndpointId(sRaw);
        const finalT = resolveEndpointId(tRaw);
        if (!finalS || !finalT || finalS === finalT)
            continue;
        if (typeof link.source === 'object' && link.source !== null) {
            link.source = { ...link.source, id: finalS };
        }
        else {
            link.source = finalS;
        }
        if (typeof link.target === 'object' && link.target !== null) {
            link.target = { ...link.target, id: finalT };
        }
        else {
            link.target = finalT;
        }
        const linkKey = [finalS, finalT].sort().join('--');
        if (!uniqueLinksMap.has(linkKey)) {
            uniqueLinksMap.set(linkKey, link);
        }
    }
    let links = Array.from(uniqueLinksMap.values());
    let prunedNodesCount = 0;
    let prunedLinksCount = 0;
    // Pass B: Degree-0 Cleanup (runs whenever graph has links; preserves links: [] fixtures)
    if (links.length > 0) {
        const validNodeIds = new Set(nodes.map((n) => n.id));
        const connectedNodeIds = new Set();
        for (const link of links) {
            const sId = typeof link.source === 'string' ? link.source : link.source.id;
            const tId = typeof link.target === 'string' ? link.target : link.target.id;
            if (validNodeIds.has(sId) && validNodeIds.has(tId)) {
                connectedNodeIds.add(sId);
                connectedNodeIds.add(tId);
            }
        }
        const isProtectedSeed = (nodeId) => {
            if (protectedSeedIds.has(nodeId))
                return true;
            const stripped = (0, multiSceneUtils_1.stripSceneNamespace)(nodeId);
            return protectedSeedIds.has(stripped) || protectedSeedIds.has((0, curatorService_1.normalizeArtistId)(stripped));
        };
        const originalNodeCount = nodes.length;
        nodes = nodes.filter((node) => {
            if (node.type === 'country') {
                const strippedNodeId = (0, multiSceneUtils_1.stripSceneNamespace)(String(node.canonicalId || node.id || ''));
                if ((0, originNormalization_1.isCityOriginNode)(node)) {
                    let isCityRequired = false;
                    for (const n of nodes) {
                        if (n.type === 'artist') {
                            const strippedArtist = (0, multiSceneUtils_1.stripSceneNamespace)(String(n.canonicalId || n.id || ''));
                            const suffixIso = (0, isoCountries_1.extractTrailingCountryIso)(strippedArtist);
                            const parsed = (0, originNormalization_1.parseCanonicalOrigin)(n.origin, suffixIso);
                            if (parsed.cityKey && parsed.countryIso && parsed.citySlug) {
                                if ((node.cityKey && node.cityKey === parsed.cityKey) ||
                                    (0, originNormalization_1.buildCityOriginNodeId)(parsed.countryIso, parsed.citySlug) === strippedNodeId) {
                                    isCityRequired = true;
                                    break;
                                }
                            }
                        }
                    }
                    if (!isCityRequired) {
                        return false;
                    }
                    return connectedNodeIds.has(node.id) || isProtectedSeed(node.id);
                }
                let isRequired = false;
                for (const n of nodes) {
                    if (n.type === 'artist' || n.type === 'label') {
                        const stripped = (0, multiSceneUtils_1.stripSceneNamespace)(String(n.canonicalId || n.id || ''));
                        const suffixIso = (0, isoCountries_1.extractTrailingCountryIso)(stripped);
                        const canonSlug = suffixIso || (n.origin ? (0, curatorService_1.extractCountrySlug)(n.origin) : 'global');
                        if (canonSlug !== 'global') {
                            const canonCountryName = isoCountries_1.ISO_TO_COUNTRY_NAME[canonSlug] || canonSlug;
                            if ((0, curatorService_1.normalizeArtistId)(canonCountryName) === (0, multiSceneUtils_1.stripSceneNamespace)(String(node.id))) {
                                isRequired = true;
                                break;
                            }
                        }
                    }
                }
                if (!isRequired) {
                    return false;
                }
            }
            return connectedNodeIds.has(node.id) || isProtectedSeed(node.id);
        });
        prunedNodesCount = originalNodeCount - nodes.length;
        const finalValidNodes = new Set(nodes.map((n) => n.id));
        const originalLinkCount = links.length;
        links = links.filter((link) => {
            const sId = typeof link.source === 'string' ? link.source : link.source.id;
            const tId = typeof link.target === 'string' ? link.target : link.target.id;
            return finalValidNodes.has(sId) && finalValidNodes.has(tId);
        });
        prunedLinksCount = originalLinkCount - links.length;
    }
    return { nodes, links, prunedNodesCount, prunedLinksCount };
}
/**
 * Derives persisted `artistIds`, `labelIds`, and `activeNodes` strictly from surviving
 * canonical artist and label nodes after Degree-0 cleanup and label alias canonicalization.
 */
function derivePersistedProjectEntityLists(finalProjectScenes, graphObj, fallbackArtistsStr = '') {
    const fallbackSeedNorms = (fallbackArtistsStr || '')
        .split('::')
        .map((a) => (0, curatorService_1.normalizeArtistId)(a.trim()))
        .filter(Boolean);
    const populatedScenes = (finalProjectScenes || []).filter((s) => Array.isArray(s?.graphData?.nodes) && s.graphData.nodes.length > 0);
    const survivingScenes = populatedScenes.map((scene) => {
        const protectedSeeds = new Set(fallbackSeedNorms);
        for (const s of (0, multiSceneUtils_1.resolveSceneSeedList)(scene)) {
            const norm = (0, curatorService_1.normalizeArtistId)((0, multiSceneUtils_1.stripSceneNamespace)(s));
            if (norm)
                protectedSeeds.add(norm);
        }
        for (const sId of scene.seedIds || []) {
            const norm = (0, curatorService_1.normalizeArtistId)((0, multiSceneUtils_1.stripSceneNamespace)(sId));
            if (norm)
                protectedSeeds.add(norm);
        }
        const cleaned = canonicalizeAndPruneSceneGraph(scene.graphData, protectedSeeds);
        return {
            ...scene,
            graphData: {
                ...(scene.graphData || {}),
                nodes: cleaned.nodes,
                links: cleaned.links,
            },
        };
    });
    const fallbackProtected = new Set(fallbackSeedNorms);
    const survivingFallbackGraph = survivingScenes.length === 0
        ? canonicalizeAndPruneSceneGraph(graphObj, fallbackProtected)
        : null;
    const allSurvivingNodes = survivingScenes.length >= 1
        ? survivingScenes.flatMap((s) => s.graphData?.nodes || [])
        : (survivingFallbackGraph?.nodes || []);
    const artistEntityIds = Array.from(new Set(allSurvivingNodes
        .filter((n) => n && (n.type === 'artist' || !n.type))
        .map((n) => (0, curatorService_1.normalizeArtistId)((0, multiSceneUtils_1.stripSceneNamespace)(n.canonicalId || n.id)))
        .filter(Boolean)));
    const labelEntityIds = Array.from(new Set(allSurvivingNodes
        .filter((n) => n && n.type === 'label')
        .map((n) => (0, curatorService_1.normalizeLabelId)((0, multiSceneUtils_1.stripSceneNamespace)(n.canonicalId || n.id)))
        .filter(Boolean)));
    let hoistedActiveNodes = [];
    if (survivingScenes.length >= 1) {
        hoistedActiveNodes = (0, multiSceneUtils_1.computeDeduplicatedActiveNodes)(survivingScenes);
    }
    else if (allSurvivingNodes.length > 0) {
        const isSeedNode = (nodeId) => {
            const normId = (0, curatorService_1.normalizeArtistId)((0, multiSceneUtils_1.stripSceneNamespace)(nodeId));
            return fallbackSeedNorms.some((s) => normId === s || normId.startsWith(s + '-') || s.startsWith(normId + '-'));
        };
        const seen = new Set();
        const orderedArtists = [];
        const orderedLabels = [];
        for (const n of allSurvivingNodes) {
            if (!n || !n.id || (n.type !== 'artist' && n.type))
                continue;
            const canonId = (0, multiSceneUtils_1.stripSceneNamespace)(n.canonicalId || n.id);
            const norm = (0, curatorService_1.normalizeArtistId)(canonId);
            if (isSeedNode(canonId) && norm && !seen.has(`artist:${norm}`)) {
                seen.add(`artist:${norm}`);
                orderedArtists.push(canonId);
            }
        }
        for (const n of allSurvivingNodes) {
            if (!n || !n.id || (n.type !== 'artist' && n.type))
                continue;
            const canonId = (0, multiSceneUtils_1.stripSceneNamespace)(n.canonicalId || n.id);
            const norm = (0, curatorService_1.normalizeArtistId)(canonId);
            if (norm && !seen.has(`artist:${norm}`)) {
                seen.add(`artist:${norm}`);
                orderedArtists.push(canonId);
            }
        }
        for (const n of allSurvivingNodes) {
            if (!n || !n.id || n.type !== 'label')
                continue;
            const canonId = (0, multiSceneUtils_1.stripSceneNamespace)(n.canonicalId || n.id);
            const labelNorm = (0, curatorService_1.normalizeLabelId)(n.label || canonId) || (0, curatorService_1.normalizeArtistId)(canonId);
            if (labelNorm && !seen.has(`label:${labelNorm}`)) {
                seen.add(`label:${labelNorm}`);
                orderedLabels.push(canonId);
            }
        }
        hoistedActiveNodes = [...orderedArtists, ...orderedLabels];
    }
    return { artistEntityIds, labelEntityIds, hoistedActiveNodes };
}
/**
 * Sanity Check (Architecture V33 / Rule 8 & Rule 40):
 * Validate that detailsCache is a structured object matching the V33 schema,
 * and specifically reject raw strings, arrays, empty discographies, or prose-fallback stubs
 * to prevent database pollution.
 */
function validateArtistDetailsSchema(artistId, details, expectedIso) {
    if (!details) {
        throw new Error(`[Schema Sanity Check] detailsCache is null or undefined for artist: ${artistId}`);
    }
    if (typeof details === "string") {
        throw new Error(`[Schema Sanity Check] detailsCache is serialized as a raw string for artist: ${artistId}`);
    }
    if (Array.isArray(details)) {
        throw new Error(`[Schema Sanity Check] detailsCache is an array instead of a structured object for artist: ${artistId}`);
    }
    // Allow explicit primary-seed emergency JIT stub fallback (Rule 17)
    if (details._isStub === true) {
        return;
    }
    // Verify biography/summary
    const bio = details.summary || details.bio;
    if (!bio || typeof bio !== 'string' || bio.trim().length <= 50) {
        throw new Error(`[Schema Sanity Check] detailsCache is missing or has short summary (<= 50 chars) for artist: ${artistId}`);
    }
    // Verify details object
    if (!details.details || typeof details.details !== 'object') {
        throw new Error(`[Schema Sanity Check] detailsCache.details is missing or invalid for artist: ${artistId}`);
    }
    const { genre, origin, founded } = details.details;
    if (!genre || typeof genre !== 'string' || !genre.trim()) {
        throw new Error(`[Schema Sanity Check] detailsCache.details is missing genre for artist: ${artistId}`);
    }
    if (!origin || typeof origin !== 'string' || !origin.trim()) {
        throw new Error(`[Schema Sanity Check] detailsCache.details is missing origin for artist: ${artistId}`);
    }
    if (!founded || typeof founded !== 'string' || !founded.trim()) {
        throw new Error(`[Schema Sanity Check] detailsCache.details is missing founded year for artist: ${artistId}`);
    }
    // Verify discography (Rule 40: must be an array; honest empty arrays [] accepted for unindexed artists)
    if (!Array.isArray(details.discography)) {
        throw new Error(`[Schema Sanity Check / Rule 40] detailsCache.discography is missing or empty ([]) for artist: ${artistId}`);
    }
    // Verify recommendationReason (Rule 40: forbid grounding prose fallback)
    const recReason = String(details.recommendationReason || '').trim();
    if (!recReason || recReason.toLowerCase().includes('synthesised from live cultural archives')) {
        throw new Error(`[Schema Sanity Check / Rule 40] detailsCache.recommendationReason is missing or contains forbidden prose fallback for artist: ${artistId}`);
    }
    const lockIso = expectedIso || (0, isoCountries_1.extractTrailingCountryIso)(artistId);
    if (lockIso && !(0, isoCountries_1.doesOriginMatchExpectedIso)(details.details.origin, lockIso)) {
        throw new Error('[Schema Sanity Check / Origin-Suffix Parity] detailsCache.details.origin ("' + details.details.origin + '") contradicts expected ISO ("' + lockIso + '") for artist: ' + artistId);
    }
    if (!(0, originGeoVerifier_1.isOriginCityVerifiedForCountry)(details.details.origin, lockIso)) {
        throw new Error('[Schema Sanity Check / OriginGeoVerifier] detailsCache.details.origin ("' + details.details.origin + '") contains an unverified or wrong-country city for artist: ' + artistId);
    }
    // Verify sonicDna (Rule 40 & Rule 50: hard 6-axis integer 1..10 artist requirement)
    if (!(0, gravity_1.sanitizeSonicDna)(details.sonicDna)) {
        throw new Error(`[Schema Sanity Check / Rule 40] detailsCache.sonicDna is missing or invalid (6 integer axes 1..10 required) for artist: ${artistId}`);
    }
    // Verify Tier 1 ontology fields (v50.1: honest [] accepted, missing/non-array rejected)
    if (!Array.isArray(details.memberSlugs)) {
        throw new Error(`[Schema Sanity Check / Rule 40] detailsCache.memberSlugs is missing or not an array for artist: ${artistId}`);
    }
    if (!Array.isArray(details.producers)) {
        throw new Error(`[Schema Sanity Check / Rule 40] detailsCache.producers is missing or not an array for artist: ${artistId}`);
    }
    if (!Array.isArray(details.producerSlugs)) {
        throw new Error(`[Schema Sanity Check / Rule 40] detailsCache.producerSlugs is missing or not an array for artist: ${artistId}`);
    }
    if (!(0, cacheQualification_1.isFullyQualifiedEntityProfile)(details, false, lockIso, { requireVerifiedCatalog: true })) {
        throw new Error(`[Schema Sanity Check / Rule 40] detailsCache failed V33 isFullyQualifiedEntityProfile / catalog verification check for artist: ${artistId}`);
    }
}
/**
 * Helper to identify Firestore Sentinel values (FieldValue transforms like serverTimestamp(),
 * deleteField(), increment(), and Timestamp objects) across both Admin and Client SDKs.
 */
function isFirestoreSentinel(obj) {
    if (!obj || typeof obj !== 'object')
        return false;
    if (obj instanceof firestore_2.FieldValue || obj instanceof firestore_2.Timestamp)
        return true;
    const cName = obj.constructor ? obj.constructor.name : '';
    if (cName.includes('FieldValue') || cName.includes('Timestamp') || cName.includes('Transform'))
        return true;
    if (typeof obj.isEqual === 'function' && (obj.methodName || obj._methodName || obj.nanoseconds !== undefined))
        return true;
    return false;
}
/**
 * Recursively removes any undefined properties from an object to prevent
 * Firestore serialization errors. Note: null values are intentionally preserved —
 * Firestore's Node.js SDK accepts null as a valid stored value, and stripping it
 * would cause fields like imageUrl to be entirely absent from the document.
 *
 * CRITICAL (FieldValue / Timestamp Preservation):
 * Must explicitly preserve Firestore Sentinel values (FieldValue transforms like serverTimestamp(),
 * deleteField(), increment(), and Timestamp objects). Stripping or traversing them as generic objects
 * removes their prototype/metadata and flattens them into empty objects ({}), corrupting timestamps into empty maps.
 */
function sanitizeUndefinedProperties(obj) {
    if (obj === null || obj === undefined)
        return null;
    if (isFirestoreSentinel(obj)) {
        return obj;
    }
    if (Array.isArray(obj)) {
        return obj.map(item => sanitizeUndefinedProperties(item));
    }
    if (typeof obj === 'object') {
        const clean = {};
        for (const key of Object.keys(obj)) {
            const val = obj[key];
            if (val !== undefined) { // Only strip undefined — null is a valid Firestore value
                clean[key] = sanitizeUndefinedProperties(val);
            }
        }
        return clean;
    }
    return obj;
}
/**
 * Belt-and-suspenders write boundary normalizer.
 * Guarantees that imageUrl is always written as a string (even "") to Firestore,
 * regardless of what upstream LLM parsing or sanitization returned.
 * Applied immediately before every sanitizeUndefinedProperties call at write time.
 */
function normalizeDetailsForWrite(details) {
    if (!details || typeof details !== 'object' || Array.isArray(details))
        return details;
    const { _isReadOnly, ...rest } = details;
    delete rest.essentialAlbums;
    delete rest.founders;
    delete rest.founderSlugs;
    if (rest.details && typeof rest.details === 'object') {
        const cleanInner = { ...rest.details };
        delete cleanInner.parentLabel;
        delete cleanInner.parentLabelSlug;
        rest.details = cleanInner;
    }
    return {
        ...rest,
        imageUrl: (typeof details.imageUrl === 'string') ? details.imageUrl : ""
    };
}
/**
 * Tier 1 Write-Back Immunity Guard (V49.7):
 * Restores an artist's original Tier 1 artwork & heroItunesCollectionId when a Tier 3
 * user project has swapped the Deep Cut cover, and strips Tier 3-only customization keys
 * (`defaultImageUrl`, `defaultHeroItunesCollectionId`) before writing to global `/artists/{id}`.
 */
function stripTier3ArtworkCustomizationForTier1Write(details) {
    if (!details || typeof details !== 'object' || Array.isArray(details))
        return details;
    const { defaultImageUrl, defaultHeroItunesCollectionId, ...rest } = details;
    if (defaultImageUrl !== undefined || defaultHeroItunesCollectionId !== undefined) {
        return {
            ...rest,
            imageUrl: typeof defaultImageUrl === 'string' ? defaultImageUrl : '',
            heroItunesCollectionId: defaultHeroItunesCollectionId ?? null,
            previewUrl: null,
            previewTrackName: null,
            previewCollectionId: null,
        };
    }
    return rest;
}
/**
 * Option P2 (100% Front-Door-to-Zine Symmetry):
 * Evaluates every non-seed artist node directly against detailsCacheEntries right inside
 * Surgical Graph Pruning (before Step 2B, Step 3 Zine prose, Step 5, and Step 6).
 * Prunes unverified Tier 4 peers (including timed-out peers), strips dangling links,
 * removes resulting orphaned label/genre/country/founded nodes, and preserves a safe >= 2 artist floor.
 */
function pruneUnverifiedPeerArtistsFromGraph(params) {
    const { finalGraph, detailsCacheEntries, stagedEntries, recommendedEntities, seedNorms, resolvedSeedNormMap, } = params;
    if (!finalGraph || !Array.isArray(finalGraph.nodes)) {
        return {
            prunedPeerIds: [],
            prunedOrphanIds: [],
            floorCapped: false,
            survivingVerifiedArtistCount: 0,
            unverifiedRemainingArtistIds: [],
        };
    }
    const getLinkEndpointId = (ep) => (typeof ep === 'string' ? ep : String(ep?.id ?? '')).trim();
    const protectedSeedIds = new Set(seedNorms);
    for (const sNorm of seedNorms) {
        const resolved = resolvedSeedNormMap.get(sNorm);
        if (resolved)
            protectedSeedIds.add(resolved);
    }
    const isProtectedSeed = (nodeId) => {
        const normId = (0, curatorService_1.normalizeArtistId)(nodeId);
        if (protectedSeedIds.has(nodeId) || protectedSeedIds.has(normId))
            return true;
        return seedNorms.some((s) => (0, isoCountries_1.isEntitySeedMatch)(s, normId));
    };
    const labelCachePairs = new Set();
    for (const staged of stagedEntries) {
        if (!staged?.pair)
            continue;
        if (staged.isLabel) {
            labelCachePairs.add(staged.pair);
        }
    }
    const findArtistCacheEntry = (nodeId) => {
        const nodeNorm = (0, curatorService_1.normalizeArtistId)(nodeId);
        for (const pair of detailsCacheEntries) {
            if (!pair || labelCachePairs.has(pair))
                continue;
            const entryKey = String(pair[0] || '');
            if (!entryKey)
                continue;
            if (entryKey === nodeId ||
                (0, curatorService_1.normalizeArtistId)(entryKey) === nodeNorm ||
                (0, isoCountries_1.isEntitySeedMatch)(nodeNorm, entryKey)) {
                return pair;
            }
        }
        return undefined;
    };
    const allArtistNodes = finalGraph.nodes.filter((n) => ((n?.type || 'artist').toLowerCase() === 'artist'));
    const prunablePeerOrder = [];
    for (const node of allArtistNodes) {
        const nodeId = String(node?.id || '').trim();
        if (!nodeId || isProtectedSeed(nodeId))
            continue;
        const matchedEntry = findArtistCacheEntry(nodeId);
        const details = matchedEntry?.[1];
        if (details && (0, cacheQualification_1.isCatalogVerifiedArtist)(details))
            continue;
        if (details && details._isReadOnly && (0, curatorService_1.isVerifiedItunesArtworkUrl)(details.imageUrl))
            continue;
        prunablePeerOrder.push(nodeId);
    }
    const maxPrunable = Math.max(0, allArtistNodes.length - 2);
    const floorCapped = prunablePeerOrder.length > maxPrunable;
    const prunedPeerIdsArr = prunablePeerOrder.slice(0, maxPrunable);
    const countSurvivingVerification = () => {
        const survivingArtists = (finalGraph.nodes || []).filter((n) => ((n?.type || 'artist').toLowerCase() === 'artist'));
        let survivingVerifiedArtistCount = 0;
        const unverifiedRemainingArtistIds = [];
        for (const node of survivingArtists) {
            const nodeId = String(node?.id || '').trim();
            const matchedEntry = nodeId ? findArtistCacheEntry(nodeId) : undefined;
            const details = matchedEntry?.[1];
            const isVerified = Boolean(details &&
                ((0, cacheQualification_1.isCatalogVerifiedArtist)(details) || (details._isReadOnly && (0, curatorService_1.isVerifiedItunesArtworkUrl)(details.imageUrl))));
            if (isVerified) {
                survivingVerifiedArtistCount++;
            }
            else if (nodeId) {
                unverifiedRemainingArtistIds.push(nodeId);
            }
        }
        return { survivingVerifiedArtistCount, unverifiedRemainingArtistIds };
    };
    if (prunedPeerIdsArr.length === 0) {
        const counts = countSurvivingVerification();
        return {
            prunedPeerIds: [],
            prunedOrphanIds: [],
            floorCapped,
            ...counts,
        };
    }
    const prunedPeerSet = new Set(prunedPeerIdsArr);
    const prunedPeerNormSet = new Set(prunedPeerIdsArr.map((id) => (0, curatorService_1.normalizeArtistId)(id)).filter(Boolean));
    finalGraph.nodes = finalGraph.nodes.filter((n) => !prunedPeerSet.has(String(n?.id || '').trim()));
    if (Array.isArray(finalGraph.links)) {
        finalGraph.links = finalGraph.links.filter((link) => {
            const srcId = getLinkEndpointId(link?.source);
            const tgtId = getLinkEndpointId(link?.target);
            return srcId !== '' && tgtId !== '' && !prunedPeerSet.has(srcId) && !prunedPeerSet.has(tgtId);
        });
    }
    // Immediate pre-Step-3 orphan non-artist cleanup (labels, genres, countries, founded years)
    const survivingArtistIds = new Set(finalGraph.nodes
        .filter((n) => ((n?.type || 'artist').toLowerCase() === 'artist'))
        .map((n) => String(n?.id || '').trim())
        .filter(Boolean));
    const nonArtistsLinkedToSurvivingArtist = new Set();
    if (Array.isArray(finalGraph.links)) {
        for (const link of finalGraph.links) {
            const srcId = getLinkEndpointId(link?.source);
            const tgtId = getLinkEndpointId(link?.target);
            if (!srcId || !tgtId)
                continue;
            if (survivingArtistIds.has(srcId))
                nonArtistsLinkedToSurvivingArtist.add(tgtId);
            if (survivingArtistIds.has(tgtId))
                nonArtistsLinkedToSurvivingArtist.add(srcId);
        }
    }
    const prunedOrphanIdsArr = [];
    const prunedOrphanLabelIds = new Set();
    const prunedOrphanLabelNorms = new Set();
    finalGraph.nodes = finalGraph.nodes.filter((n) => {
        const typeLower = (n?.type || 'artist').toLowerCase();
        if (typeLower === 'artist')
            return true;
        const nodeId = String(n?.id || '').trim();
        if (!nodeId || nonArtistsLinkedToSurvivingArtist.has(nodeId))
            return true;
        prunedOrphanIdsArr.push(nodeId);
        if (typeLower === 'label') {
            prunedOrphanLabelIds.add(nodeId);
            const lblNorm = (0, curatorService_1.normalizeLabelId)(nodeId) || (0, curatorService_1.normalizeLabelId)(n?.label || '');
            if (lblNorm)
                prunedOrphanLabelNorms.add(lblNorm);
        }
        return false;
    });
    if (prunedOrphanIdsArr.length > 0 && Array.isArray(finalGraph.links)) {
        const orphanSet = new Set(prunedOrphanIdsArr);
        finalGraph.links = finalGraph.links.filter((link) => {
            const srcId = getLinkEndpointId(link?.source);
            const tgtId = getLinkEndpointId(link?.target);
            return srcId !== '' && tgtId !== '' && !orphanSet.has(srcId) && !orphanSet.has(tgtId);
        });
    }
    const matchesPrunedArtist = (rawKey) => {
        if (!rawKey)
            return false;
        if (prunedPeerSet.has(rawKey))
            return true;
        const normKey = (0, curatorService_1.normalizeArtistId)(rawKey);
        if (prunedPeerNormSet.has(normKey))
            return true;
        return Array.from(prunedPeerNormSet).some((pNorm) => (0, isoCountries_1.isEntitySeedMatch)(pNorm, normKey));
    };
    const matchesPrunedOrphanLabel = (rawKey) => {
        if (!rawKey)
            return false;
        if (prunedOrphanLabelIds.has(rawKey))
            return true;
        const normLbl = (0, curatorService_1.normalizeLabelId)(rawKey);
        return normLbl !== '' && prunedOrphanLabelNorms.has(normLbl);
    };
    const removedPairs = new Set();
    for (let i = detailsCacheEntries.length - 1; i >= 0; i--) {
        const pair = detailsCacheEntries[i];
        const entryKey = String(pair?.[0] || '').trim();
        const isLbl = labelCachePairs.has(pair);
        const shouldDrop = isLbl
            ? matchesPrunedOrphanLabel(entryKey)
            : matchesPrunedArtist(entryKey);
        if (shouldDrop) {
            removedPairs.add(pair);
            detailsCacheEntries.splice(i, 1);
        }
    }
    for (let i = stagedEntries.length - 1; i >= 0; i--) {
        const staged = stagedEntries[i];
        const entryKey = String(staged?.pair?.[0] || '').trim();
        const shouldDrop = removedPairs.has(staged.pair) ||
            (staged.isLabel ? matchesPrunedOrphanLabel(entryKey) : matchesPrunedArtist(entryKey));
        if (shouldDrop) {
            stagedEntries.splice(i, 1);
        }
    }
    for (let i = recommendedEntities.length - 1; i >= 0; i--) {
        const ent = recommendedEntities[i];
        if (!ent)
            continue;
        const entId = String(ent.id || '').trim();
        const origId = String(ent.originalNodeId || '').trim();
        const shouldDrop = ent.type === 'label'
            ? (matchesPrunedOrphanLabel(entId) || matchesPrunedOrphanLabel(origId))
            : (matchesPrunedArtist(entId) || matchesPrunedArtist(origId));
        if (shouldDrop) {
            recommendedEntities.splice(i, 1);
        }
    }
    const counts = countSurvivingVerification();
    return {
        prunedPeerIds: prunedPeerIdsArr,
        prunedOrphanIds: prunedOrphanIdsArr,
        floorCapped,
        ...counts,
    };
}
/**
 * Strict fail-closed gate executed immediately after Option P2 peer pruning and before Step 2B/Step 3/Step 6:
 * Ensures timed-out unverified scenes or scenes missing enough verified artists never save partial projects,
 * never write to global Tier 1, and trigger 100% auto-refund (or uncompleted-scene refund on multi-scene hops).
 */
function evaluatePostHydrationFailClosedGate(params) {
    const { finalGraph, stagedEntries, detailsCacheEntries, pruneResult, minVerifiedArtists } = params;
    const transientFailureKeys = new Set();
    const labelPairs = new Set();
    for (const staged of stagedEntries) {
        if (!staged?.pair)
            continue;
        if (staged.isLabel) {
            labelPairs.add(staged.pair);
            continue;
        }
        if (staged.isTransientScrapeFailure) {
            const k = String(staged.pair[0] || '').trim();
            if (k) {
                transientFailureKeys.add(k);
                const kNorm = (0, curatorService_1.normalizeArtistId)(k);
                if (kNorm)
                    transientFailureKeys.add(kNorm);
            }
        }
    }
    const findArtistDetails = (artistKey) => {
        const keyNorm = (0, curatorService_1.normalizeArtistId)(artistKey);
        for (const pair of detailsCacheEntries) {
            if (!pair || labelPairs.has(pair))
                continue;
            const k = String(pair[0] || '');
            if (!k)
                continue;
            if (k === artistKey || (0, curatorService_1.normalizeArtistId)(k) === keyNorm || (0, isoCountries_1.isEntitySeedMatch)(keyNorm, k)) {
                return pair[1];
            }
        }
        return undefined;
    };
    const timedOutUnverifiedIds = [];
    for (const staged of stagedEntries) {
        if (!staged || staged.isLabel || !staged.isTransientScrapeFailure)
            continue;
        const key = String(staged.pair?.[0] || '').trim();
        if (!key)
            continue;
        const d = staged.pair?.[1] || findArtistDetails(key);
        const isVerified = Boolean(d && ((0, cacheQualification_1.isCatalogVerifiedArtist)(d) || (d._isReadOnly && (0, curatorService_1.isVerifiedItunesArtworkUrl)(d.imageUrl))));
        if (!isVerified && !timedOutUnverifiedIds.includes(key)) {
            timedOutUnverifiedIds.push(key);
        }
    }
    if (finalGraph && Array.isArray(finalGraph.nodes)) {
        for (const node of finalGraph.nodes) {
            if ((node?.type || 'artist').toLowerCase() !== 'artist')
                continue;
            const nodeId = String(node?.id || '').trim();
            if (!nodeId)
                continue;
            const nodeNorm = (0, curatorService_1.normalizeArtistId)(nodeId);
            if (!transientFailureKeys.has(nodeId) && !transientFailureKeys.has(nodeNorm))
                continue;
            const d = findArtistDetails(nodeId);
            const isVerified = Boolean(d && ((0, cacheQualification_1.isCatalogVerifiedArtist)(d) || (d._isReadOnly && (0, curatorService_1.isVerifiedItunesArtworkUrl)(d.imageUrl))));
            if (!isVerified && !timedOutUnverifiedIds.includes(nodeId)) {
                timedOutUnverifiedIds.push(nodeId);
            }
        }
    }
    if (timedOutUnverifiedIds.length > 0) {
        return {
            shouldAbort: true,
            errorCode: 'CATALOG_VERIFICATION_TIMEOUT',
            reason: `Job-wide iTunes verification budget expired before ${timedOutUnverifiedIds.length} artist(s) [${timedOutUnverifiedIds.join(', ')}] could be verified.`,
            timedOutUnverifiedIds,
        };
    }
    if (pruneResult.floorCapped ||
        pruneResult.unverifiedRemainingArtistIds.length > 0 ||
        pruneResult.survivingVerifiedArtistCount < minVerifiedArtists) {
        return {
            shouldAbort: true,
            errorCode: 'INSUFFICIENT_VERIFIED_SCENE_PEERS',
            reason: `Only ${pruneResult.survivingVerifiedArtistCount} verified artist(s) remain (minimum ${minVerifiedArtists}; unverified remaining: [${pruneResult.unverifiedRemainingArtistIds.join(', ')}]; floorCapped=${pruneResult.floorCapped}).`,
            timedOutUnverifiedIds: [],
        };
    }
    return {
        shouldAbort: false,
        timedOutUnverifiedIds: [],
    };
}
/**
 * Strips artist-centric fields from a label profile before caching in Firestore.
 */
function sanitizeLabelProfile(details) {
    if (!details)
        return null;
    let parsed = typeof details === 'string' ? JSON.parse(details) : details;
    if (!parsed || typeof parsed !== 'object')
        return null;
    const labelIdHint = (0, curatorService_1.normalizeLabelId)(parsed.details?.artist || parsed.artist || parsed.name || '');
    const labelOntology = (0, ontology_1.sanitizeLabelOntology)(parsed.details?.parentLabel, parsed.founders, labelIdHint);
    const cleanNotableArtists = (0, curatorService_1.sanitizeNotableArtists)(parsed.details?.notableArtists);
    const cleanNotableArtistNotes = (0, curatorService_1.sanitizeNotableArtistNotes)(parsed.details?.notableArtistNotes, cleanNotableArtists);
    const cleanDetails = {
        genre: parsed.details?.genre || null,
        origin: parsed.details?.origin || null,
        founded: parsed.details?.founded || null,
        parentLabel: labelOntology.parentLabel,
        parentLabelSlug: labelOntology.parentLabelSlug,
        notableArtists: cleanNotableArtists,
        ...(cleanNotableArtistNotes ? { notableArtistNotes: cleanNotableArtistNotes } : {}),
    };
    return {
        summary: (0, genreNormalization_1.stripEmDashes)(parsed.summary || parsed.bio || parsed.description || ""),
        imageUrl: null,
        details: cleanDetails,
        founders: labelOntology.founders,
        founderSlugs: labelOntology.founderSlugs,
        discography: Array.isArray(parsed.discography)
            ? parsed.discography.map((album) => ({
                albumName: (0, curatorService_1.sanitizeAlbumName)(album?.albumName, cleanDetails.notableArtists),
                releaseYear: typeof album?.releaseYear === 'string' ? album.releaseYear.trim() : String(album?.releaseYear || '')
            }))
            : [],
        links: Array.isArray(parsed.links) ? parsed.links : [],
        recommendationReason: (0, genreNormalization_1.stripEmDashes)(parsed.recommendationReason || ""),
    };
}
/**
 * Stateful Project UX Upgrade: Update the user's project document status
 * to reflect in-progress background curation and write back completed graphData.
 */
async function updateProjectStatus(userId, projectId, updates) {
    try {
        const projectRef = db.collection("users").doc(userId).collection("projects").doc(projectId);
        const sanitizedUpdates = sanitizeUndefinedProperties(updates);
        await projectRef.update({
            ...sanitizedUpdates,
            updatedAt: firestore_2.FieldValue.serverTimestamp()
        });
        console.log(`[Curation Backend] Project ${projectId} status updated successfully:`, sanitizedUpdates);
    }
    catch (err) {
        console.error(`[Curation Backend] Failed to update project ${projectId} status:`, err.message);
    }
}
/**
 * Determines whether Step 6 should skip proactive Firestore writes and bare router
 * stub upserts for a read-only cache hit.
 * - Non-seed peers/labels always skip when `_isReadOnly` is set.
 * - Single-root unfiltered runs (`!isComplexGeneration`) never skip here so Step 6
 *   can preserve atomic seed write-back and `cache_upgrade` repairs.
 * - Complex/Bridge roots (`matchingSeedNorm && isComplexGeneration`) skip cleanly
 *   when the existing Tier 1 doc is already a healthy deep v4 doc with canonical parity.
 */
function shouldSkipStep6ProactiveCacheUpdate(params) {
    const { recDetails, matchingSeedNorm, isComplexGeneration, recSnapExists, existingDocData, cleanCanonicalId, canonicalBareIdForWrite, idFieldKey, } = params;
    if (!recDetails || !recDetails._isReadOnly) {
        return false;
    }
    if (!matchingSeedNorm) {
        return true;
    }
    if (!isComplexGeneration) {
        return false;
    }
    if (!recSnapExists || !existingDocData) {
        return false;
    }
    if (existingDocData._isStub || existingDocData.redirectTo || existingDocData.isAmbiguous) {
        return false;
    }
    const integrityStatus = existingDocData.dataIntegrityStatus;
    if (integrityStatus === "degraded" || integrityStatus === "unverified" || integrityStatus === "failed") {
        return false;
    }
    const hasStructuredDetails = Boolean(existingDocData.detailsCache) &&
        typeof existingDocData.detailsCache === "object" &&
        !Array.isArray(existingDocData.detailsCache);
    const isDeepV4 = existingDocData.isDeep === true && Number(existingDocData.cacheVersion || 0) >= 4;
    const hasCanonicalParity = existingDocData.cacheKey === cleanCanonicalId &&
        existingDocData[idFieldKey] === canonicalBareIdForWrite;
    return hasStructuredDetails && isDeepV4 && hasCanonicalParity;
}
/**
 * Option B Leading-"The " Label Counterpart Adoption (Step 2 Read Gate):
 * Keeps `normalizeCanonicalLabelId` lossless so genuine `"The X"` vs. `"X"` label homonyms
 * (e.g. `"The End Records"` [Metal] vs. `"End Records"` [Doo-Wop]) stay isolated, while allowing
 * a cold label miss like `"The Pink Label"` (`/labels/the-pink`) to adopt an existing qualified,
 * scene-compatible `/labels/pink` doc at $0.00 (and vice versa: `"Flenser"` -> `/labels/the-flenser`).
 */
async function resolveLabelLeadingTheAdoptionCandidate(params) {
    const { db, primaryLabelId, connectedArtists, connectedGenres } = params;
    const altLabelId = (0, labelNormalization_1.resolveLeadingTheLabelCounterpart)(primaryLabelId);
    if (!altLabelId || altLabelId === primaryLabelId)
        return null;
    const altDoc = await db.collection("labels").doc(altLabelId).get();
    if (!altDoc?.exists)
        return null;
    const altData = altDoc.data();
    if (!altData || altData._isStub || altData.redirectTo || altData.isAmbiguous || !altData.detailsCache) {
        return null;
    }
    let altCachedDetails = altData.detailsCache;
    if (typeof altCachedDetails === 'string') {
        try {
            altCachedDetails = JSON.parse(altCachedDetails);
        }
        catch {
            return null;
        }
    }
    if (!altCachedDetails)
        return null;
    if (Array.isArray(altCachedDetails) && altCachedDetails.length > 0) {
        const match = altCachedDetails.find((item) => (0, curatorService_1.normalizeLabelId)(item[0]) === altLabelId);
        if (match && match[1]) {
            altCachedDetails = match[1];
        }
        else {
            altCachedDetails = Array.isArray(altCachedDetails[0]) ? altCachedDetails[0][1] : altCachedDetails[0];
        }
    }
    if (!(0, cacheQualification_1.isFullyQualifiedEntityProfile)(altCachedDetails, true, null, { requireMembersAndPeers: true })) {
        return null;
    }
    if (!(0, curatorService_1.doesLabelProfileMatchSceneContext)(altCachedDetails, connectedArtists, connectedGenres)) {
        return null;
    }
    return {
        adoptedLabelId: altLabelId,
        details: altCachedDetails,
    };
}
exports.processCurationJob = (0, firestore_1.onDocumentCreated)({
    document: "curationJobs/{jobId}",
    secrets: ["GEMINI_API_KEY"],
    timeoutSeconds: 540, // Firebase Functions v2 SDK enforces a hard 540s cap for Firestore event triggers
    memory: "2GiB",
    maxInstances: 20,
}, async (event) => {
    const snapshot = event.data;
    if (!snapshot) {
        console.log("No data associated with the event");
        return;
    }
    const jobId = event.params.jobId;
    const jobDocRef = db.collection("curationJobs").doc(jobId);
    let jobData = null;
    let isClaimed = false;
    try {
        await db.runTransaction(async (transaction) => {
            const freshSnap = await transaction.get(jobDocRef);
            if (!freshSnap.exists) {
                console.warn(`[Curation Backend] [Idempotency] Job ${jobId} does not exist in Firestore. Skipping.`);
                return;
            }
            const liveData = freshSnap.data();
            if (liveData?.status !== "pending") {
                console.log(`[Curation Backend] [Idempotency] Job ${jobId} already claimed or resolved with status: "${liveData?.status}". Duplicate event delivery rejected (CloudEvent ID: ${event.id || 'unknown'}).`);
                return;
            }
            // Atomically transition status: pending -> processing
            transaction.update(jobDocRef, {
                status: "processing",
                claimedAt: firestore_2.FieldValue.serverTimestamp(),
                claimedByEventId: event.id || null,
                updatedAt: firestore_2.FieldValue.serverTimestamp()
            });
            jobData = liveData;
            isClaimed = true;
        });
    }
    catch (claimErr) {
        console.error(`[Curation Backend] [Idempotency] Transaction error attempting to claim job ${jobId}:`, claimErr.message);
        return; // Exit cleanly with 200 OK to prevent Eventarc crash loop
    }
    if (!isClaimed || !jobData) {
        console.log(`[Curation Backend] [Idempotency] Exiting invocation without processing (Job ${jobId} already active or completed).`);
        return;
    }
    console.log(`[Curation Backend] Successfully claimed job ${jobId} (CloudEvent ID: ${event.id || 'unknown'}). Status transitioned to 'processing'.`);
    const jobStartMs = Date.now();
    const maxLockExpiresAtMs = jobStartMs + 660_000;
    let lastLockRefreshMs = jobStartMs;
    const { jobType, inputPayload } = jobData;
    await (0, tokenWallet_1.refreshCurationLock)(jobData.userId, inputPayload?.curationSessionId, jobId, maxLockExpiresAtMs);
    if (inputPayload?.projectId && jobData.userId) {
        await updateProjectStatus(jobData.userId, inputPayload.projectId, { status: "curating" });
    }
    let targetSceneId = inputPayload?.targetSceneId || inputPayload?.activeSceneId || "scene-1";
    let parsedTargetIdx = parseInt(String(targetSceneId).replace(/^scene-/i, ""), 10);
    let targetSceneIndex = typeof inputPayload?.sceneIndex === "number" && inputPayload.sceneIndex >= 0
        ? inputPayload.sceneIndex
        : Number.isFinite(parsedTargetIdx) && parsedTargetIdx >= 1
            ? parsedTargetIdx - 1
            : 0;
    let existingProjectScenes = (0, multiSceneUtils_1.parseProjectScenes)(inputPayload?.scenes);
    const existingProjectDetailsMap = new Map();
    let initialProjectDocData = null;
    let artistList = (inputPayload?.artists || '')
        .split('::')
        .map((a) => a.trim())
        .filter(Boolean);
    let isAllScenesDirectHitBatch = false;
    const collectedTokens = {};
    const usageCollector = {
        push: (model, usage) => {
            if (!collectedTokens[model])
                collectedTokens[model] = { prompt: 0, candidates: 0, total: 0 };
            collectedTokens[model].prompt += usage.promptTokenCount;
            collectedTokens[model].candidates += usage.candidatesTokenCount;
            collectedTokens[model].total += usage.totalTokenCount;
        }
    };
    const checkpointPartialApiUsage = async () => {
        try {
            const mergedPartial = (0, tokenWallet_1.mergeApiUsageMaps)(inputPayload?.foregroundApiUsage, collectedTokens);
            if (Object.keys(mergedPartial).length > 0) {
                await jobDocRef.set({
                    partialApiUsage: mergedPartial,
                    updatedAt: firestore_2.FieldValue.serverTimestamp(),
                }, { merge: true });
            }
        }
        catch {
            // Non-fatal checkpoint
        }
    };
    let existingProjectCanvasLayout;
    try {
        console.log(`[Curation Backend] Executing ${jobType} for user ${jobData.userId} with payload:`, inputPayload);
        let result = null;
        let nextChainedJobId = null;
        let didRunSelfContainedPhase1 = false;
        if (inputPayload?.canvasLayout) {
            try {
                const parsedInputLayout = typeof inputPayload.canvasLayout === "string"
                    ? JSON.parse(inputPayload.canvasLayout)
                    : inputPayload.canvasLayout;
                if (Array.isArray(parsedInputLayout)) {
                    existingProjectCanvasLayout = parsedInputLayout;
                }
            }
            catch {
                // Ignore malformed layout
            }
        }
        const existingArtistDetailsMap = new Map();
        const existingLabelDetailsMap = new Map();
        const inferIsLabelProfile = (profile) => {
            if (!profile || typeof profile !== "object")
                return false;
            if (profile.type === "label" || profile.entityType === "label")
                return true;
            const hasArtistMarkers = Boolean(profile.sonicDna ||
                (typeof profile.details?.style === "string" && profile.details.style.trim().length > 0) ||
                (typeof profile.imageUrl === "string" && profile.imageUrl.trim().length > 0) ||
                profile._isStub === true);
            return !hasArtistMarkers && profile.imageUrl === null;
        };
        const storeTypedDetailsEntry = (key, profile, isLabelHint) => {
            if (!key || !profile)
                return;
            const isLbl = typeof isLabelHint === "boolean" ? isLabelHint : inferIsLabelProfile(profile);
            const { profile: canonicalProfile } = canonicalizeCachedProfileOrigin(profile, isLbl ? null : (0, isoCountries_1.extractTrailingCountryIso)(key), key);
            existingProjectDetailsMap.set(key, canonicalProfile);
            const targetMap = isLbl ? existingLabelDetailsMap : existingArtistDetailsMap;
            targetMap.set(key, canonicalProfile);
            targetMap.set(isLbl ? (0, curatorService_1.normalizeLabelId)(key) : (0, curatorService_1.normalizeArtistId)(key), canonicalProfile);
        };
        const ingestDetailsCacheIntoMap = (rawCache, targetEntityId) => {
            if (!rawCache)
                return;
            try {
                const parsed = typeof rawCache === "string" ? JSON.parse(rawCache) : rawCache;
                if (Array.isArray(parsed)) {
                    for (const item of parsed) {
                        if (Array.isArray(item) && item.length === 2 && item[0] && item[1]) {
                            const key = (0, multiSceneUtils_1.stripSceneNamespace)(String(item[0]));
                            storeTypedDetailsEntry(key, item[1]);
                            existingProjectDetailsMap.set((0, curatorService_1.normalizeArtistId)(key), item[1]);
                        }
                    }
                }
                else if (parsed && typeof parsed === "object") {
                    // Check if parsed is itself a single entity profile object (e.g. from an artists/{id} document)
                    const isSingleProfile = Boolean(parsed.summary || parsed.details || parsed.imageUrl || parsed.discography) &&
                        !('nodes' in parsed);
                    if (isSingleProfile) {
                        const canonicalId = targetEntityId || (parsed.details?.artist ? (0, curatorService_1.normalizeArtistId)(parsed.details.artist) : null);
                        if (canonicalId) {
                            const norm = (0, curatorService_1.normalizeArtistId)((0, multiSceneUtils_1.stripSceneNamespace)(canonicalId));
                            const bare = (0, isoCountries_1.stripCountrySlug)(norm);
                            storeTypedDetailsEntry(canonicalId, parsed);
                            existingProjectDetailsMap.set(norm, parsed);
                            if (bare)
                                storeTypedDetailsEntry(bare, parsed);
                        }
                    }
                    else {
                        for (const [k, v] of Object.entries(parsed)) {
                            if (k && v) {
                                const key = (0, multiSceneUtils_1.stripSceneNamespace)(k);
                                storeTypedDetailsEntry(key, v);
                                existingProjectDetailsMap.set((0, curatorService_1.normalizeArtistId)(key), v);
                            }
                        }
                    }
                }
            }
            catch {
                // Ignore malformed cache
            }
        };
        const ingestEntityDocIntoMap = (docId, aData, isLabel, redirectTo) => {
            if (!aData)
                return;
            let profile = aData.detailsCache ? (typeof aData.detailsCache === 'string' ? JSON.parse(aData.detailsCache) : aData.detailsCache) : null;
            if (Array.isArray(profile) && profile.length > 0) {
                profile = Array.isArray(profile[0]) ? profile[0][1] : profile[0];
            }
            if (!profile || !profile.summary) {
                if (aData.summary || aData.bio || aData.details) {
                    const cleanedSonicDna = isLabel ? undefined : (0, gravity_1.sanitizeSonicDna)(aData.sonicDna);
                    profile = {
                        summary: aData.summary || aData.bio || aData.description || (isLabel ? 'Record label active in the music scene.' : ''),
                        imageUrl: aData.imageUrl || '',
                        details: aData.details || { artist: aData.name || aData.seedArtists || aData.label || docId },
                        members: aData.members || [],
                        discography: aData.discography || [],
                        youtubeVideoId: aData.youtubeVideoId || undefined,
                        previewUrl: aData.previewUrl || undefined,
                        previewTrackName: aData.previewTrackName || undefined,
                        previewCollectionId: aData.previewCollectionId || undefined,
                        itunesArtistId: aData.itunesArtistId || undefined,
                        heroItunesCollectionId: aData.heroItunesCollectionId || undefined,
                        ...(cleanedSonicDna ? { sonicDna: cleanedSonicDna } : {}),
                    };
                }
                else if (isLabel) {
                    profile = {
                        summary: 'Record label active in the music scene.',
                        imageUrl: '',
                        details: { artist: aData.name || aData.label || docId, genre: '', style: '', origin: '', founded: '', notableArtists: [] },
                        members: [],
                        discography: []
                    };
                }
            }
            if (profile && (profile.summary || profile.details)) {
                const norm = isLabel ? (0, curatorService_1.normalizeLabelId)(docId) : (0, curatorService_1.normalizeArtistId)(docId);
                const bare = isLabel ? norm : (0, isoCountries_1.stripCountrySlug)(norm);
                storeTypedDetailsEntry(docId, profile, isLabel);
                storeTypedDetailsEntry(norm, profile, isLabel);
                if (bare)
                    storeTypedDetailsEntry(bare, profile, isLabel);
                if (redirectTo) {
                    const redirNorm = isLabel ? (0, curatorService_1.normalizeLabelId)(redirectTo) : (0, curatorService_1.normalizeArtistId)(redirectTo);
                    const redirBare = isLabel ? redirNorm : (0, isoCountries_1.stripCountrySlug)(redirNorm);
                    storeTypedDetailsEntry(redirectTo, profile, isLabel);
                    storeTypedDetailsEntry(redirNorm, profile, isLabel);
                    if (redirBare)
                        storeTypedDetailsEntry(redirBare, profile, isLabel);
                }
            }
        };
        ingestDetailsCacheIntoMap(inputPayload?.detailsCache || inputPayload?.existingDetailsCache);
        if (inputPayload?.projectId && jobData.userId) {
            try {
                const projSnap = await db
                    .collection("users")
                    .doc(jobData.userId)
                    .collection("projects")
                    .doc(inputPayload.projectId)
                    .get();
                if (projSnap && projSnap.exists) {
                    const projData = projSnap.data();
                    initialProjectDocData = projData;
                    if (projData?.scenes) {
                        const authoritativeProjScenes = (0, multiSceneUtils_1.parseProjectScenes)(projData.scenes);
                        if (authoritativeProjScenes.length > 0) {
                            existingProjectScenes = authoritativeProjScenes;
                        }
                    }
                    if (!existingProjectCanvasLayout && projData?.canvasLayout) {
                        try {
                            const parsedProjLayout = typeof projData.canvasLayout === "string"
                                ? JSON.parse(projData.canvasLayout)
                                : projData.canvasLayout;
                            if (Array.isArray(parsedProjLayout)) {
                                existingProjectCanvasLayout = parsedProjLayout;
                            }
                        }
                        catch {
                            // Ignore malformed canvasLayout
                        }
                    }
                    if (projData?.detailsCache) {
                        ingestDetailsCacheIntoMap(projData.detailsCache);
                    }
                }
            }
            catch {
                // Safe fallback if project doc isn't mocked in unit tests
            }
        }
        if (jobType === "graph_generation") {
            const stepZeroHydratedSceneIds = new Set();
            // ── Step 0: Immediate Global Cache Direct Hit Hydration for Queued Scenes ──
            // Hydrate any pending scenes in existingProjectScenes that are 100% Global Cache Direct Hits.
            // Follows redirectTo router stubs (Catch 1) and sets activeNodes & curatedSeedArtists.
            for (let i = 0; i < existingProjectScenes.length; i++) {
                const s = existingProjectScenes[i];
                const sSeeds = (s.seedArtists || '').split('::').map((a) => a.trim()).filter(Boolean);
                if (!(0, multiSceneUtils_1.isSceneCuratedOrCompleted)(s) && s.isAutoBridge !== true && sSeeds.length === 1 && !(0, cacheQualification_1.hasActiveDiscoveryFilters)(s.discoveryFilters)) {
                    try {
                        const seedNorm = (0, curatorService_1.normalizeArtistId)(sSeeds[0]);
                        let resolvedCanonicalId = s.seedIds?.[0] || seedNorm;
                        let seedDoc = await db.collection("artists").doc(resolvedCanonicalId).get();
                        if (seedDoc.exists) {
                            const seedData = seedDoc.data();
                            // Catch 1: Follow redirectTo router stub to canonical document (e.g. korn -> korn-us)
                            if (seedData?.redirectTo && seedData.redirectTo !== resolvedCanonicalId) {
                                const targetDoc = await db.collection("artists").doc(seedData.redirectTo).get();
                                if (targetDoc.exists) {
                                    resolvedCanonicalId = seedData.redirectTo;
                                    seedDoc = targetDoc;
                                }
                            }
                        }
                        if (seedDoc.exists && seedDoc.data()?.graphData && seedDoc.data()?.detailsCache) {
                            const sCache = seedDoc.data();
                            const parsedGraph = typeof sCache.graphData === 'string' ? JSON.parse(sCache.graphData) : sCache.graphData;
                            let cachedDetails = typeof sCache.detailsCache === 'string' ? JSON.parse(sCache.detailsCache) : sCache.detailsCache;
                            if (Array.isArray(cachedDetails) && cachedDetails.length > 0) {
                                const match = cachedDetails.find((item) => (0, curatorService_1.normalizeArtistId)(item[0]) === resolvedCanonicalId);
                                cachedDetails = match ? match[1] : (Array.isArray(cachedDetails[0]) ? cachedDetails[0][1] : cachedDetails[0]);
                            }
                            if (parsedGraph?.nodes?.length >= 2 && (0, cacheQualification_1.isFullyQualifiedEntityProfile)(cachedDetails, false, null, { requireMembersAndPeers: true })) {
                                const cleanedDirectHit = canonicalizeAndPruneSceneGraph(parsedGraph, new Set([resolvedCanonicalId, seedNorm]));
                                const cleanParsedGraph = {
                                    ...parsedGraph,
                                    nodes: cleanedDirectHit.nodes,
                                    links: cleanedDirectHit.links,
                                };
                                const hydratedDirectHitSnippets = {
                                    ...(sCache.artistSnippets && typeof sCache.artistSnippets === 'object' ? sCache.artistSnippets : {}),
                                };
                                for (const node of (cleanParsedGraph.nodes || [])) {
                                    if (node?.narrativeSnippet && typeof node.narrativeSnippet === 'string' && node.narrativeSnippet.trim()) {
                                        const rawNodeId = (0, multiSceneUtils_1.stripSceneNamespace)(node.canonicalId || node.id || '');
                                        const normNodeId = node.type === 'label' ? (0, curatorService_1.normalizeLabelId)(rawNodeId) : (0, curatorService_1.normalizeArtistId)(rawNodeId);
                                        if (rawNodeId && !hydratedDirectHitSnippets[rawNodeId])
                                            hydratedDirectHitSnippets[rawNodeId] = node.narrativeSnippet;
                                        if (normNodeId && !hydratedDirectHitSnippets[normNodeId])
                                            hydratedDirectHitSnippets[normNodeId] = node.narrativeSnippet;
                                    }
                                }
                                s.graphData = cleanParsedGraph;
                                s.synthesisRationale = sCache.synthesisRationale || cleanParsedGraph.synthesisRationale || "";
                                s.artistSnippets = hydratedDirectHitSnippets;
                                {
                                    const otherSceneNamesLower = new Set(existingProjectScenes
                                        .filter((_, otherIdx) => otherIdx !== i)
                                        .flatMap((other) => [other?.customName, other?.curatedSceneName])
                                        .map((n) => (typeof n === 'string' ? n.trim().toLowerCase() : ''))
                                        .filter(Boolean));
                                    const rawDirectHitSceneName = (0, multiSceneUtils_1.normalizeCuratedSceneName)(sCache.curatedSceneName, sSeeds) ||
                                        (0, multiSceneUtils_1.resolveFallbackCuratedSceneNameFromGenre)(cachedDetails?.details?.genre, sSeeds);
                                    if (rawDirectHitSceneName && !otherSceneNamesLower.has(rawDirectHitSceneName.toLowerCase())) {
                                        s.curatedSceneName = rawDirectHitSceneName;
                                    }
                                }
                                s.status = "ready";
                                s.pathway = "direct_hit";
                                s.curatedSeedArtists = s.seedArtists;
                                s.seedIds = [resolvedCanonicalId];
                                s.seedArtistIds = [resolvedCanonicalId];
                                s.activeNodes = (0, multiSceneUtils_1.computeDeduplicatedActiveNodes)([s]);
                                ingestDetailsCacheIntoMap(sCache.detailsCache, resolvedCanonicalId);
                                const stepZeroSceneKey = s.sceneId || s.id || `scene-${i + 1}`;
                                stepZeroHydratedSceneIds.add(stepZeroSceneKey);
                                if (s.sceneId)
                                    stepZeroHydratedSceneIds.add(s.sceneId);
                                if (s.id)
                                    stepZeroHydratedSceneIds.add(s.id);
                                // Architecture V45.1 (Phase B2.2): Batch-fetch peer artists and labels from global
                                // collections for this Direct Hit scene so existingProjectDetailsMap is 100% complete.
                                // Eliminates client-side net::ERR_INSUFFICIENT_RESOURCES storm on project load.
                                const missingNodeIds = [];
                                for (const node of (cleanParsedGraph.nodes || [])) {
                                    if (node.type !== 'artist' && node.type !== 'label' && node.type)
                                        continue;
                                    const isLbl = node.type === 'label';
                                    const rawId = (0, multiSceneUtils_1.stripSceneNamespace)(node.id || node.canonicalId || '');
                                    const normId = isLbl ? (0, curatorService_1.normalizeLabelId)(rawId) : (0, curatorService_1.normalizeArtistId)(rawId);
                                    if (rawId && !existingProjectDetailsMap.has(rawId) && (!normId || !existingProjectDetailsMap.has(normId))) {
                                        missingNodeIds.push({ id: node.id, type: isLbl ? 'label' : 'artist', rawId });
                                    }
                                }
                                if (missingNodeIds.length > 0) {
                                    const artistNodes = missingNodeIds.filter(n => n.type === 'artist');
                                    const labelNodes = missingNodeIds.filter(n => n.type === 'label');
                                    if (artistNodes.length > 0) {
                                        try {
                                            const artistRefs = artistNodes.map(n => db.collection("artists").doc((0, curatorService_1.normalizeArtistId)(n.rawId)));
                                            const artistDocs = await db.getAll(...artistRefs);
                                            for (const aDoc of artistDocs) {
                                                if (aDoc.exists) {
                                                    let aData = aDoc.data();
                                                    let originalDocId = aDoc.id;
                                                    let redirectedId = undefined;
                                                    if (aData?.redirectTo && aData.redirectTo !== aDoc.id) {
                                                        redirectedId = aData.redirectTo;
                                                        const redirDoc = await db.collection("artists").doc(aData.redirectTo).get();
                                                        if (redirDoc.exists) {
                                                            aData = redirDoc.data();
                                                        }
                                                    }
                                                    ingestEntityDocIntoMap(originalDocId, aData, false, redirectedId);
                                                }
                                            }
                                        }
                                        catch (peerErr) {
                                            console.warn(`[Curation Backend] Non-fatal error batch-fetching peer artists for direct hit scene:`, peerErr);
                                        }
                                    }
                                    if (labelNodes.length > 0) {
                                        try {
                                            const labelRefs = labelNodes.map(n => db.collection("labels").doc((0, curatorService_1.normalizeLabelId)(n.rawId)));
                                            const labelDocs = await db.getAll(...labelRefs);
                                            for (const lDoc of labelDocs) {
                                                if (lDoc.exists) {
                                                    const lData = lDoc.data();
                                                    ingestEntityDocIntoMap(lDoc.id, lData, true);
                                                }
                                            }
                                        }
                                        catch (peerErr) {
                                            console.warn(`[Curation Backend] Non-fatal error batch-fetching peer labels for direct hit scene:`, peerErr);
                                        }
                                    }
                                }
                                console.log(`[Curation Backend] [Step 0 Direct Hit] Immediately hydrated scene "${s.sceneId || i}" (${sSeeds[0]} -> ${resolvedCanonicalId}) and ${missingNodeIds.length} peer profiles from Global Cache.`);
                            }
                        }
                    }
                    catch (dhErr) {
                        console.warn(`[Curation Backend] Non-fatal batch direct hit check failed for scene ${s.sceneId}:`, dhErr);
                    }
                }
            }
            // Catch 2 & Guard 2 + Core-First Hop Ordering:
            // If targetSceneId was hydrated by Step 0, or if Hop 1 targeted a Bridge Scene while core scenes
            // are still uncurated, retarget Hop 1 to the first uncurated core scene.
            const targetSceneObj = existingProjectScenes.find(s => (s.sceneId || s.id) === targetSceneId);
            const targetSceneAlreadyHydrated = Boolean(targetSceneObj && stepZeroHydratedSceneIds.has(targetSceneId));
            const uncuratedAfterStepZero = existingProjectScenes.filter(s => !(0, multiSceneUtils_1.isSceneCuratedOrCompleted)(s));
            const preferredNextUncurated = pickNextUncuratedScene(uncuratedAfterStepZero, existingProjectScenes);
            const hasEmptyBaseGraph = !inputPayload?.baseGraph?.nodes || inputPayload.baseGraph.nodes.length === 0;
            const shouldDeferBridgeHop1 = Boolean(!targetSceneAlreadyHydrated &&
                hasEmptyBaseGraph &&
                targetSceneObj &&
                isStructuralBridgeSceneOnBoard(targetSceneObj, existingProjectScenes) &&
                preferredNextUncurated &&
                (preferredNextUncurated.sceneId || preferredNextUncurated.id) !== targetSceneId);
            isAllScenesDirectHitBatch = false;
            if (targetSceneAlreadyHydrated || shouldDeferBridgeHop1) {
                const remainingUncurated = preferredNextUncurated;
                if (remainingUncurated) {
                    targetSceneId = remainingUncurated.sceneId || remainingUncurated.id || "scene-1";
                    targetSceneIndex = remainingUncurated.sceneIndex ?? 0;
                    const retargetedArtistsStr = resolveChainedSceneSeedArtistsPayload(remainingUncurated);
                    artistList = retargetedArtistsStr.split('::').map((s) => s.trim()).filter(Boolean);
                    inputPayload.targetSceneId = targetSceneId;
                    inputPayload.sceneIndex = targetSceneIndex;
                    inputPayload.artists = retargetedArtistsStr;
                    inputPayload.filters = remainingUncurated.discoveryFilters || {};
                    inputPayload.baseGraph = { nodes: [], links: [] };
                    // Guard 2: Clean stale seed locks so nextScene curates fresh
                    delete inputPayload.lockedSeeds;
                    inputPayload.seedStubs = {};
                    console.log(shouldDeferBridgeHop1
                        ? `[Curation Backend] [Core-First Hop Ordering] Deferred Bridge Scene in Hop 1. Retargeted Hop 1 to core scene ${targetSceneId} (${artistList.join(', ')}).`
                        : `[Curation Backend] [Catch 2 Retargeting] Target scene hydrated by Step 0. Retargeted Hop 1 to uncurated scene ${targetSceneId} (${artistList.join(', ')}).`);
                }
                else if (targetSceneAlreadyHydrated) {
                    console.log(`[Curation Backend] [Catch 2 All-Cached Batch] All queued scenes are hydrated Direct Hits! Fast-forwarding directly to Step 3B Overarching Zine.`);
                    isAllScenesDirectHitBatch = true;
                }
            }
            // Determine if we should run in mock mode
            const isEmulator = false; // TEMPORARILY DISABLED: process.env.FUNCTIONS_EMULATOR === "true";
            const isMissingApiKey = !process.env.GEMINI_API_KEY;
            const forceMocks = inputPayload?.useMocks === true;
            if (isEmulator || isMissingApiKey || forceMocks) {
                console.log(`[Curation Backend] [Step 1: Graph Generation Started] Mock conditions met. Running simulated mock.`);
                // Keep the 5-second simulated delay for verification of loading screens
                await new Promise(resolve => setTimeout(resolve, 5000));
                const mockDetails = [
                    [
                        "Skeleton Node",
                        {
                            summary: "Skeleton Node is a simulated music project created to verify the background orchestrator pipeline.",
                            details: { artist: "Skeleton Node", genre: "Synth-wave", origin: "San Jose, USA", founded: "2026", notableArtists: [] },
                            members: ["Antigravity (Synthesizer)"],
                            links: [],
                            discography: [{ albumName: "Beta Launch", releaseYear: "2026" }],
                            recommendationReason: "Used to test the Cloud Function pipeline.",
                            youtubeVideoId: "dQw4w9WgXcQ"
                        }
                    ]
                ];
                result = {
                    graphData: {
                        nodes: [
                            { id: "Skeleton Node", type: "artist", group: 1 }
                        ],
                        links: [],
                    },
                    detailsCache: JSON.stringify(mockDetails)
                };
            }
            else if ((inputPayload?.mode === "overarching_only" || isAllScenesDirectHitBatch) && existingProjectScenes.length >= 2) {
                console.log(`[Curation Backend] [Overarching-Only Mode] Synthesizing Overarching Zine & Cross-Scene Bridges across ${existingProjectScenes.length} scenes...`);
                // Architecture V45.1 (Phase B2.2 Catch-All): Ensure all nodes across all populated scenes
                // are fully ingested into existingProjectDetailsMap before synthesizing Overarching Zine
                const allPopulatedNodes = existingProjectScenes
                    .flatMap(s => (s.graphData?.nodes || []))
                    .filter(Boolean);
                const uningestedArtists = allPopulatedNodes.filter(n => {
                    const rawId = (0, multiSceneUtils_1.stripSceneNamespace)(n.id || n.canonicalId || '');
                    return (n.type === 'artist' || !n.type) && rawId && !existingProjectDetailsMap.has(rawId) && !existingProjectDetailsMap.has((0, curatorService_1.normalizeArtistId)(rawId));
                });
                const uningestedLabels = allPopulatedNodes.filter(n => {
                    const rawId = (0, multiSceneUtils_1.stripSceneNamespace)(n.id || n.canonicalId || '');
                    return n.type === 'label' && rawId && !existingProjectDetailsMap.has(rawId) && !existingProjectDetailsMap.has((0, curatorService_1.normalizeLabelId)(rawId));
                });
                if (uningestedArtists.length > 0) {
                    try {
                        const aRefs = Array.from(new Set(uningestedArtists.map(n => (0, curatorService_1.normalizeArtistId)((0, multiSceneUtils_1.stripSceneNamespace)(n.id || n.canonicalId || ''))))).map(id => db.collection("artists").doc(id));
                        const aDocs = await db.getAll(...aRefs);
                        for (const aDoc of aDocs) {
                            if (aDoc.exists) {
                                let aData = aDoc.data();
                                let originalDocId = aDoc.id;
                                let redirectedId = undefined;
                                if (aData?.redirectTo && aData.redirectTo !== aDoc.id) {
                                    redirectedId = aData.redirectTo;
                                    const redirDoc = await db.collection("artists").doc(aData.redirectTo).get();
                                    if (redirDoc.exists)
                                        aData = redirDoc.data();
                                }
                                ingestEntityDocIntoMap(originalDocId, aData, false, redirectedId);
                            }
                        }
                    }
                    catch (e) {
                        console.warn('[Curation Backend] Non-fatal batch hydrate catch-all for artists failed:', e);
                    }
                }
                if (uningestedLabels.length > 0) {
                    try {
                        const lRefs = Array.from(new Set(uningestedLabels.map(n => (0, curatorService_1.normalizeLabelId)((0, multiSceneUtils_1.stripSceneNamespace)(n.id || n.canonicalId || ''))))).map(id => db.collection("labels").doc(id));
                        const lDocs = await db.getAll(...lRefs);
                        for (const lDoc of lDocs) {
                            if (lDoc.exists) {
                                const lData = lDoc.data();
                                ingestEntityDocIntoMap(lDoc.id, lData, true);
                            }
                        }
                    }
                    catch (e) {
                        console.warn('[Curation Backend] Non-fatal batch hydrate catch-all for labels failed:', e);
                    }
                }
                const reconciledOverarchingEdges = (0, labelNormalization_1.reconcileMultiSceneLabelLinks)(existingProjectScenes, existingProjectDetailsMap);
                if (reconciledOverarchingEdges > 0) {
                    console.log(`[Curation Backend] [Step 3B Direct Hit / Overarching] Reconciled ${reconciledOverarchingEdges} missing artist<->label edge(s) across existing scenes (zero new nodes).`);
                }
                const detailsLookupObj = Object.fromEntries(existingProjectDetailsMap.entries());
                const overarchingResult = await (0, curatorService_1.generateOverarchingZineBackend)(existingProjectScenes, detailsLookupObj, usageCollector);
                const activeScene = existingProjectScenes.find((s) => (s.sceneId || s.id) === targetSceneId) ||
                    existingProjectScenes[existingProjectScenes.length - 1];
                const populatedExistingScenes = existingProjectScenes.filter((s) => s.graphData && Array.isArray(s.graphData.nodes) && s.graphData.nodes.length > 0);
                const compositeOverarchingGraph = populatedExistingScenes.length >= 1
                    ? (0, multiSceneUtils_1.buildCompositeCanvasGraph)(existingProjectScenes, overarchingResult.crossSceneLinks, existingProjectCanvasLayout)
                    : (activeScene?.graphData || { nodes: [], links: [] });
                const compactedCacheEntries = (0, multiSceneUtils_1.compactDetailsCacheToCanonical)(existingProjectDetailsMap, compositeOverarchingGraph.nodes);
                result = {
                    graphData: compositeOverarchingGraph,
                    detailsCache: JSON.stringify(compactedCacheEntries),
                    scenes: existingProjectScenes,
                    overarchingRationale: overarchingResult.overarchingRationale,
                    crossSceneLinks: overarchingResult.crossSceneLinks,
                };
            }
            else {
                const seedNamesMap = inputPayload.seedNames || {};
                const lockedSeedsMap = inputPayload.lockedSeeds || {};
                const seedItunesIdsMap = inputPayload.seedItunesIds || {};
                const disambigHintsMap = inputPayload.disambiguationHints || {};
                const disambigGenresMap = inputPayload.disambiguationGenres || {};
                const seedStubsMap = inputPayload.seedStubs || {};
                const lookupUnambiguousMapEntry = (map, idOrName, norm, bare, requireUniqueIso) => {
                    if (!map)
                        return null;
                    for (const k of [norm, bare, idOrName]) {
                        if (k && map[k] !== undefined && map[k] !== null && map[k] !== '') {
                            return { key: k, value: map[k] };
                        }
                    }
                    const matches = [];
                    for (const [k, v] of Object.entries(map)) {
                        if (v === undefined || v === null || v === '' || k.startsWith('__MAP__'))
                            continue;
                        if ((0, isoCountries_1.isEntitySeedMatch)(norm, k)) {
                            matches.push({ key: k, value: v });
                        }
                    }
                    if (matches.length === 0)
                        return null;
                    if (matches.length === 1)
                        return matches[0];
                    if (requireUniqueIso) {
                        const distinctIsos = new Set();
                        for (const m of matches) {
                            const rawVal = m.value;
                            const iso = typeof rawVal === 'string'
                                ? (0, isoCountries_1.normalizeIsoCode)((0, curatorService_1.extractCountrySlug)(rawVal))
                                : (rawVal?.countryIso ? (0, isoCountries_1.normalizeIsoCode)(rawVal.countryIso) : (rawVal?.origin ? (0, isoCountries_1.normalizeIsoCode)((0, curatorService_1.extractCountrySlug)(String(rawVal.origin))) : null));
                            if (iso)
                                distinctIsos.add(iso);
                        }
                        if (distinctIsos.size === 1)
                            return matches[0];
                    }
                    return null;
                };
                const getSeedLock = (idOrName, displayNameHint) => {
                    if (!idOrName)
                        return null;
                    const norm = (0, curatorService_1.normalizeArtistId)(idOrName);
                    const bare = (0, curatorService_1.normalizeArtistId)((0, isoCountries_1.stripCountrySlug)(idOrName));
                    const directMatch = lookupUnambiguousMapEntry(lockedSeedsMap, idOrName, norm, bare, true);
                    const direct = directMatch?.value;
                    const stub = lookupUnambiguousMapEntry(seedStubsMap, idOrName, norm, bare)?.value;
                    const hintOriginMatch = lookupUnambiguousMapEntry(disambigHintsMap, idOrName, norm, bare, true);
                    const hintOrigin = direct?.origin || hintOriginMatch?.value || stub?.details?.origin || null;
                    const cleanOrigin = hintOrigin && hintOrigin !== 'Unknown' ? String(hintOrigin) : null;
                    const hintGenreMatch = lookupUnambiguousMapEntry(disambigGenresMap, idOrName, norm, bare);
                    const matchedKey = directMatch?.key || hintOriginMatch?.key;
                    const hintGenre = direct?.genre || hintGenreMatch?.value || (matchedKey ? disambigGenresMap[matchedKey] : null) || stub?.details?.genre || null;
                    const cleanGenre = hintGenre && hintGenre !== 'Unknown' ? String(hintGenre) : null;
                    const directItunesId = Number(direct?.itunesArtistId);
                    const mapItunesEntry = lookupUnambiguousMapEntry(seedItunesIdsMap, idOrName, norm, bare);
                    const mapItunesId = Number(mapItunesEntry?.value);
                    const validItunesArtistId = Number.isFinite(directItunesId) && directItunesId > 0
                        ? directItunesId
                        : (Number.isFinite(mapItunesId) && mapItunesId > 0 ? mapItunesId : null);
                    const resolvedDisplayName = (typeof displayNameHint === 'string' && displayNameHint.trim() ? displayNameHint.trim() : null) ||
                        direct?.name ||
                        seedNamesMap[norm] ||
                        seedNamesMap[bare] ||
                        seedNamesMap[idOrName] ||
                        (matchedKey ? seedNamesMap[matchedKey] : null) ||
                        idOrName;
                    const countryIso = (0, isoCountries_1.resolveCanonicalNodeCountryIso)({
                        entityId: idOrName,
                        displayName: resolvedDisplayName,
                        explicitIso: direct?.countryIso,
                        originHint: cleanOrigin,
                    });
                    if (!cleanOrigin && !countryIso && !cleanGenre && !validItunesArtistId)
                        return null;
                    return { origin: cleanOrigin, countryIso, genre: cleanGenre, itunesArtistId: validItunesArtistId };
                };
                artistList = (inputPayload.artists || '')
                    .split('::')
                    .map((a) => a.trim())
                    .filter(Boolean);
                console.log(`[Curation Backend] [Phase 1: Global Cache Routing] Checking seeds: ${artistList.join(', ')}`);
                // ── Fix A: Canonical Slug Resolution Map ──────────────────────────────────
                // Performs the same slug-dedup query that executeCurationPipeline runs in Column 2,
                // building a single authoritative map of raw seed norm → canonical Firestore doc ID.
                // All subsequent seed document writes (synthesisRationale, Phase 1 lookup, subgraph
                // extraction) MUST use this map as their sole source of truth.
                // Aligns with architecture_truth.md Law §6 (Canonical Alias Resolution).
                const resolvedSeedNormMap = new Map();
                for (const seed of artistList) {
                    const seedNorm = (0, curatorService_1.normalizeArtistId)(seed);
                    const seedDisplayHint = seedNamesMap[seedNorm] ||
                        seedNamesMap[seed] ||
                        seedNamesMap[seed.toLowerCase()] ||
                        seed;
                    const seedLock = getSeedLock(seed, seedDisplayHint);
                    const expectedSeedIso = (0, isoCountries_1.resolveCanonicalNodeCountryIso)({
                        entityId: seed,
                        displayName: seedDisplayHint,
                        explicitIso: seedLock?.countryIso,
                        originHint: seedLock?.origin,
                    });
                    const strippedSeed = (0, curatorService_1.normalizeArtistId)((0, isoCountries_1.stripCountrySlug)(seed, expectedSeedIso || seedLock?.origin));
                    let canonicalId = expectedSeedIso
                        ? (0, isoCountries_1.canonicalizeEntitySlugWithCountry)(seedNorm, expectedSeedIso, seedDisplayHint)
                        : seedNorm;
                    try {
                        let effectiveStrippedSeed = strippedSeed;
                        let dedupQuery = await db.collection('artists')
                            .where('artistId', '>=', strippedSeed)
                            .where('artistId', '<=', strippedSeed + '\uf8ff')
                            .limit(10)
                            .get();
                        if (dedupQuery.empty) {
                            const strippedSeedNoThe = (0, isoCountries_1.stripLeadingTheFromSlug)(strippedSeed);
                            if (strippedSeedNoThe && strippedSeedNoThe !== strippedSeed) {
                                effectiveStrippedSeed = strippedSeedNoThe;
                                dedupQuery = await db.collection('artists')
                                    .where('artistId', '>=', strippedSeedNoThe)
                                    .where('artistId', '<=', strippedSeedNoThe + '\uf8ff')
                                    .limit(10)
                                    .get();
                            }
                        }
                        if (!dedupQuery.empty) {
                            const hasAmbiguousSibling = (0, isoCountries_1.inspectSlugDedupAmbiguity)(dedupQuery.docs.map(d => ({ id: d.id, data: d.data() })), effectiveStrippedSeed);
                            for (const snap of dedupQuery.docs) {
                                const snapData = snap.data();
                                if (!(0, executeCurationPipeline_1.shouldAdoptCanonicalSlugCandidate)(expectedSeedIso, snap.id, snapData, effectiveStrippedSeed, { hasAmbiguousSibling, isSeed: true })) {
                                    continue;
                                }
                                if (snap.id !== seedNorm && snapData.artistId) {
                                    canonicalId = snap.id;
                                    if (snapData.graphData)
                                        break;
                                }
                            }
                        }
                    }
                    catch (dedupErr) {
                        console.warn(`[Curation Backend] [Fix A] Seed slug dedup failed for "${seedNorm}", proceeding with raw norm.`, dedupErr);
                    }
                    resolvedSeedNormMap.set(seedNorm, canonicalId);
                    console.log(`[Curation Backend] [Fix A] Seed slug resolved: "${seedNorm}" → "${canonicalId}"`);
                }
                // ─────────────────────────────────────────────────────────────────────────
                const resolvedSeedArray = [];
                for (const seed of artistList) {
                    const seedNorm = (0, curatorService_1.normalizeArtistId)(seed);
                    // Fix C: Use the canonical slug from resolvedSeedNormMap, not the raw seedNorm.
                    // Without this, Phase 1 reads artists/buggin (2 fields) instead of
                    // artists/buggin-us (14 fields), evaluating as a cache miss every time.
                    // Aligns with architecture_truth.md Law §1 (Column 3 must not re-synthesize hydrated data).
                    const canonicalSeedId = resolvedSeedNormMap.get(seedNorm) ?? seedNorm;
                    let cachedDetails = null;
                    try {
                        // We check artists collection primarily for seeds (Fix C: use canonical slug doc)
                        const cacheDoc = await db.collection("artists").doc(canonicalSeedId).get();
                        if (cacheDoc.exists) {
                            const cacheData = cacheDoc.data();
                            if (cacheData && cacheData.detailsCache) {
                                cachedDetails = typeof cacheData.detailsCache === 'string' ? JSON.parse(cacheData.detailsCache) : cacheData.detailsCache;
                                if (Array.isArray(cachedDetails) && cachedDetails.length > 0) {
                                    const match = cachedDetails.find((item) => (0, curatorService_1.normalizeArtistId)(item[0]) === seedNorm);
                                    if (match && match[1]) {
                                        cachedDetails = match[1];
                                    }
                                    else {
                                        cachedDetails = Array.isArray(cachedDetails[0]) ? cachedDetails[0][1] : cachedDetails[0];
                                    }
                                }
                            }
                        }
                    }
                    catch (e) {
                        console.warn(`Failed cache lookup for ${seedNorm}`, e);
                    }
                    const cleanSeedDisplayName = seedNamesMap[canonicalSeedId] ||
                        seedNamesMap[seedNorm] ||
                        seedNamesMap[seed.toLowerCase()] ||
                        seedNamesMap[(0, isoCountries_1.stripCountrySlug)(seedNorm)] ||
                        (0, isoCountries_1.stripCountrySlug)(seed);
                    const seedLock = getSeedLock(canonicalSeedId, cleanSeedDisplayName) || getSeedLock(seed, cleanSeedDisplayName);
                    const expectedSeedIso = seedLock?.countryIso || (0, isoCountries_1.extractTrailingCountryIso)(canonicalSeedId);
                    if ((0, cacheQualification_1.isFullyQualifiedEntityProfile)(cachedDetails, false, expectedSeedIso, { requireMembersAndPeers: true })) {
                        console.log(`[Phase 1] Cache Hit for seed: ${seed}`);
                        const canonicalCachedSeedName = (typeof cachedDetails?.details?.artist === 'string' && cachedDetails.details.artist.trim()) ||
                            cleanSeedDisplayName;
                        seedNamesMap[canonicalSeedId] = canonicalCachedSeedName;
                        seedNamesMap[seedNorm] = canonicalCachedSeedName;
                        resolvedSeedArray.push({
                            id: canonicalSeedId,
                            name: canonicalCachedSeedName,
                            origin: cachedDetails.details.origin || "",
                            genre: cachedDetails.details.genre || "",
                            isCacheHit: true
                        });
                    }
                    else {
                        // V47.18 (Pillar B): Lock pre-validated seed identity in Worker Phase 1/2.
                        // When a cold or degraded seed already arrives with lockedSeeds or complete Box 4 pre-flight metadata
                        // (valid trailing ISO country code + origin + genre + display name), honor its locked identity
                        // directly without invoking a redundant third Flash validation call.
                        const strippedSeedForLock = (0, isoCountries_1.stripCountrySlug)(canonicalSeedId, expectedSeedIso || seedLock?.origin);
                        const lockedSeedEntry = inputPayload.lockedSeeds?.[canonicalSeedId] ||
                            inputPayload.lockedSeeds?.[seedNorm] ||
                            inputPayload.lockedSeeds?.[seed] ||
                            (strippedSeedForLock ? inputPayload.lockedSeeds?.[strippedSeedForLock] : undefined);
                        const preValidatedOrigin = lockedSeedEntry?.origin ||
                            seedLock?.origin ||
                            (typeof cachedDetails?.details?.origin === 'string' ? cachedDetails.details.origin.trim() : '');
                        const preValidatedGenre = lockedSeedEntry?.genre ||
                            seedLock?.genre ||
                            (typeof cachedDetails?.details?.genre === 'string' ? cachedDetails.details.genre.trim() : '');
                        const preValidatedName = lockedSeedEntry?.name ||
                            seedNamesMap[canonicalSeedId] ||
                            seedNamesMap[seedNorm] ||
                            seedNamesMap[seed] ||
                            (strippedSeedForLock ? seedNamesMap[strippedSeedForLock] : undefined) ||
                            (typeof cachedDetails?.details?.artist === 'string' ? cachedDetails.details.artist.trim() : '');
                        const resolvedTrailingIso = (0, isoCountries_1.extractTrailingCountryIso)(canonicalSeedId);
                        const hasLockedWorkerSeedIdentity = Boolean(resolvedTrailingIso &&
                            !canonicalSeedId.endsWith('-uk') &&
                            !(0, isoCountries_1.isBareDisplayNameIsoCollision)(canonicalSeedId, preValidatedName) &&
                            preValidatedOrigin &&
                            String(preValidatedOrigin).trim() &&
                            String(preValidatedOrigin).trim() !== 'Unknown' &&
                            (0, isoCountries_1.doesOriginMatchExpectedIso)(String(preValidatedOrigin).trim(), resolvedTrailingIso) &&
                            preValidatedGenre &&
                            String(preValidatedGenre).trim() &&
                            String(preValidatedGenre).trim() !== 'Unknown' &&
                            preValidatedName &&
                            String(preValidatedName).trim());
                        if (hasLockedWorkerSeedIdentity) {
                            const lockedCleanName = String(preValidatedName).trim();
                            const lockedCleanOrigin = String(preValidatedOrigin).trim();
                            const lockedCleanGenre = String(preValidatedGenre).trim();
                            console.log(`[Phase 1] Pre-validated seed identity locked in worker for "${canonicalSeedId}" ("${lockedCleanName}", ${lockedCleanOrigin}, ${lockedCleanGenre}). Bypassing redundant Phase 2 Flash call.`);
                            // Single-authority Rule 17/36: bare router stubs are minted strictly post-verification in Step 6.
                            seedNamesMap[canonicalSeedId] = lockedCleanName;
                            seedNamesMap[seedNorm] = lockedCleanName;
                            resolvedSeedArray.push({
                                id: canonicalSeedId,
                                name: lockedCleanName,
                                origin: lockedCleanOrigin,
                                genre: lockedCleanGenre,
                                isCacheHit: false,
                            });
                        }
                        else {
                            console.log(`[Phase 1] Cache Miss for seed: ${seed}. Routing to Phase 2 (Flash-Lite).`);
                            // Phase 2: Origin Validation (Flash-Lite) - Fallback for unvalidated callers lacking pre-flight metadata
                            const queryForValidation = cleanSeedDisplayName || (0, isoCountries_1.stripCountrySlug)(seed);
                            const validationHints = (seedLock?.origin || seedLock?.genre)
                                ? { originHint: seedLock.origin || undefined, genreHint: seedLock.genre || undefined }
                                : undefined;
                            const validationResult = await (0, curatorService_1.validateSeedOriginBackend)(queryForValidation, validationHints);
                            if (validationResult.apiUsage) {
                                usageCollector.push(validationResult.apiUsage.model, validationResult.apiUsage);
                            }
                            if (validationResult.isValid) {
                                const validatedCleanName = cleanSeedDisplayName || validationResult.id;
                                const resolvedValidatedOrigin = validationResult.origin || seedLock?.origin || "";
                                resolvedSeedArray.push({
                                    id: (0, executeCurationPipeline_1.canonicalizeArtistSlugWithOrigin)(validationResult.id, resolvedValidatedOrigin),
                                    name: validatedCleanName,
                                    origin: resolvedValidatedOrigin,
                                    genre: validationResult.genre || seedLock?.genre || "",
                                    isCacheHit: false
                                });
                            }
                            else {
                                throw new Error(`Validation failed for root artist: ${seed}. It is not recognized as a valid musical entity.`);
                            }
                        }
                    }
                }
                console.log(`[Phase 3: The Aggregator Gate] Resolved Seed Array:`, resolvedSeedArray);
                // Self-Contained Phase 1: If inputPayload.baseGraph is empty (chained hop or deferred worker mode),
                // generate Phase 1 topology right here inside the worker.
                let finalGraph = inputPayload.baseGraph;
                const currentTargetForTopo = existingProjectScenes.find((s) => (s.sceneId || s.id) === targetSceneId);
                const isTargetBridgeForTopo = Boolean(currentTargetForTopo &&
                    (currentTargetForTopo.isAutoBridge === true ||
                        isStructuralBridgeSceneOnBoard(currentTargetForTopo, existingProjectScenes)));
                const flankingBridgeContext = isTargetBridgeForTopo
                    ? buildFlankingBridgeRosterContext(targetSceneId, existingProjectScenes, existingProjectDetailsMap)
                    : undefined;
                const isContextAwareBridge = Boolean(flankingBridgeContext);
                let pendingBridgeCrossSceneLinks = [];
                let isDirectConnectionBridge = false;
                let bridgeOutcomeHint = 'populated';
                let bridgeCorridorRationale = undefined;
                let directConnectionReason = undefined;
                if (!finalGraph || !Array.isArray(finalGraph.nodes) || finalGraph.nodes.length === 0) {
                    didRunSelfContainedPhase1 = true;
                    console.log(`[Curation Backend] [Phase 1 Self-Contained] Generating Phase 1 topology inside worker for scene ${targetSceneId}...`);
                    const topoResult = await (0, executeCurationPipeline_1.resolveSceneTopologyBackend)({
                        db,
                        artistList,
                        filters: inputPayload.filters || {},
                        seedNamesMap,
                        disambiguationHints: disambigHintsMap,
                        disambiguationGenres: disambigGenresMap,
                        isBridgeScene: isTargetBridgeForTopo,
                        elasticBridgeContext: flankingBridgeContext,
                        usageCollector,
                    });
                    finalGraph = topoResult.finalGraph;
                    if (Array.isArray(topoResult.bridgeCrossSceneLinks)) {
                        pendingBridgeCrossSceneLinks = topoResult.bridgeCrossSceneLinks;
                    }
                    if (topoResult.bridgeOutcomeHint) {
                        bridgeOutcomeHint = topoResult.bridgeOutcomeHint;
                    }
                    if (topoResult.corridorRationale) {
                        bridgeCorridorRationale = topoResult.corridorRationale;
                    }
                    if (topoResult.isDirectConnection) {
                        isDirectConnectionBridge = true;
                    }
                    if (topoResult.directConnectionReason) {
                        directConnectionReason = topoResult.directConnectionReason;
                    }
                    if (topoResult.detailsCacheEntries.length > 0) {
                        for (const [k, v] of topoResult.detailsCacheEntries) {
                            existingProjectDetailsMap.set(k, v);
                        }
                    }
                    await checkpointPartialApiUsage();
                }
                // Structural Integrity Guard: Verify that we have a valid, rich graph (relaxed to 0 for context-aware elastic Bridges)
                const artistNodesCount = finalGraph?.nodes?.filter((n) => n.type === 'artist' || !n.type).length || 0;
                const minimumRequiredArtists = isContextAwareBridge ? 0 : 2;
                if (isContextAwareBridge && (isDirectConnectionBridge || artistNodesCount === 0)) {
                    isDirectConnectionBridge = true;
                    finalGraph = { nodes: [], links: [] };
                    pendingBridgeCrossSceneLinks = [];
                    bridgeOutcomeHint =
                        flankingBridgeContext &&
                            flankingBridgeContext.existingSharedArtists.length > 0 &&
                            bridgeOutcomeHint === 'direct_connection'
                            ? 'direct_connection'
                            : 'no_bridge';
                }
                else if (!finalGraph || !finalGraph.nodes || finalGraph.nodes.length === 0 || artistNodesCount < minimumRequiredArtists) {
                    throw new Error(`Generated graph failed structural integrity check. Artist nodes count: ${artistNodesCount} (minimum required: ${minimumRequiredArtists}). Curation aborted.`);
                }
                // Infer missing `origin` on artist/label nodes from `artist/label <-> country` edges BEFORE hydration
                const inferredOriginsCount = (0, isoCountries_1.inferNodeOriginsFromCountryLinks)(finalGraph.nodes, finalGraph.links);
                if (inferredOriginsCount > 0) {
                    console.log(`[Curation Backend] Inferred origin from country links for ${inferredOriginsCount} graph node(s).`);
                }
                // Build sceneAnchorIsos from locked seeds, resolved seeds, and explicit origin guardrails
                // so deep-cut slug dedup never adopts a cached foreign homonym (e.g. paradox-de inside a Thai scene).
                const sceneAnchorIsos = new Set();
                for (const seed of artistList) {
                    const seedNorm = (0, curatorService_1.normalizeArtistId)(seed);
                    const canonicalSeedId = resolvedSeedNormMap.get(seedNorm) ?? seedNorm;
                    const lock = getSeedLock(canonicalSeedId) || getSeedLock(seed);
                    const iso = lock?.countryIso || (0, isoCountries_1.extractTrailingCountryIso)(canonicalSeedId);
                    if (iso)
                        sceneAnchorIsos.add(iso);
                }
                for (const rs of resolvedSeedArray) {
                    const rsIso = (0, isoCountries_1.extractTrailingCountryIso)(rs?.id || '') || (rs?.origin ? (0, isoCountries_1.normalizeIsoCode)((0, curatorService_1.extractCountrySlug)(rs.origin)) : null);
                    if (rsIso)
                        sceneAnchorIsos.add(rsIso);
                }
                if (Array.isArray(inputPayload.filters?.includeOrigins)) {
                    for (const rawIncOrigin of inputPayload.filters.includeOrigins) {
                        const incIso = (0, isoCountries_1.normalizeIsoCode)((0, curatorService_1.extractCountrySlug)(String(rawIncOrigin)));
                        if (incIso)
                            sceneAnchorIsos.add(incIso);
                    }
                }
                // Parse seed artists list (already done above)
                // Strip regional slugs from the seed artists string to prevent prompt hallucination
                const cleanSeedArtistsContext = artistList
                    .map((a) => {
                    const norm = (0, curatorService_1.normalizeArtistId)(a);
                    const canonical = resolvedSeedNormMap.get(norm) ?? norm;
                    return seedNamesMap[canonical] || seedNamesMap[norm] || (0, isoCountries_1.stripCountrySlug)(a);
                })
                    .join('::');
                // Bounded Clean Bridge Re-Roll state (max 1 re-roll when Option P2 severs a flanking anchor)
                const MAX_BRIDGE_POST_P2_REROLLS = 1;
                const maxBridgeDraftAttempts = isContextAwareBridge ? 1 + MAX_BRIDGE_POST_P2_REROLLS : 1;
                const attempt1VerifiedReuseMap = new Map();
                const lookupAttempt1VerifiedReuse = (candidateId, isLabel, expectedIso) => {
                    const direct = attempt1VerifiedReuseMap.get(candidateId);
                    if (direct && direct.isLabel === isLabel)
                        return direct;
                    const normKey = isLabel ? (0, curatorService_1.normalizeLabelId)(candidateId) : (0, curatorService_1.normalizeArtistId)(candidateId);
                    const byNorm = attempt1VerifiedReuseMap.get(normKey);
                    if (byNorm && byNorm.isLabel === isLabel)
                        return byNorm;
                    if (!isLabel) {
                        const bareNoThe = (0, isoCountries_1.stripLeadingTheFromSlug)((0, isoCountries_1.stripCountrySlug)(normKey));
                        if (bareNoThe) {
                            for (const entry of attempt1VerifiedReuseMap.values()) {
                                if (entry.isLabel)
                                    continue;
                                const entryBareNoThe = (0, isoCountries_1.stripLeadingTheFromSlug)((0, isoCountries_1.stripCountrySlug)((0, curatorService_1.normalizeArtistId)(entry.canonicalId)));
                                if (entryBareNoThe !== bareNoThe)
                                    continue;
                                const entryIso = (0, isoCountries_1.extractTrailingCountryIso)(entry.canonicalId);
                                if (!expectedIso || !entryIso || (0, isoCountries_1.areCountryIsosCompatible)(expectedIso, entryIso)) {
                                    return entry;
                                }
                            }
                        }
                    }
                    return null;
                };
                let recommendedEntities = [];
                let detailsCacheEntries = [];
                let skipTier1LabelKeys = new Set();
                let stagedEntries = [];
                let p2Result = {
                    prunedPeerIds: [],
                    prunedOrphanIds: [],
                    floorCapped: false,
                    survivingVerifiedArtistCount: 0,
                    unverifiedRemainingArtistIds: [],
                };
                let attempt1Snapshot = null;
                let activeRerollBridgeContext = undefined;
                for (let bridgeDraftAttempt = 1; bridgeDraftAttempt <= maxBridgeDraftAttempts; bridgeDraftAttempt++) {
                    if (bridgeDraftAttempt > 1) {
                        if (!activeRerollBridgeContext)
                            break;
                        try {
                            console.log(`[Elastic Bridge Re-Roll] Launching clean Attempt ${bridgeDraftAttempt} Phase 1 with ${activeRerollBridgeContext.priorFailedDraftContext?.prunedArtistNames?.length || 0} pruned artist(s) blacklisted...`);
                            const rerollTopo = await (0, executeCurationPipeline_1.resolveSceneTopologyBackend)({
                                db,
                                artistList,
                                filters: inputPayload.filters || {},
                                seedNamesMap,
                                disambiguationHints: disambigHintsMap,
                                disambiguationGenres: disambigGenresMap,
                                isBridgeScene: true,
                                elasticBridgeContext: activeRerollBridgeContext,
                                usageCollector,
                            });
                            await checkpointPartialApiUsage();
                            finalGraph = rerollTopo.finalGraph;
                            pendingBridgeCrossSceneLinks = Array.isArray(rerollTopo.bridgeCrossSceneLinks)
                                ? rerollTopo.bridgeCrossSceneLinks
                                : [];
                            bridgeOutcomeHint = rerollTopo.bridgeOutcomeHint || 'populated';
                            bridgeCorridorRationale = rerollTopo.corridorRationale;
                            isDirectConnectionBridge = Boolean(rerollTopo.isDirectConnection);
                            directConnectionReason = rerollTopo.directConnectionReason;
                            const rerollArtistCount = Array.isArray(finalGraph?.nodes)
                                ? finalGraph.nodes.filter((n) => (n?.type || 'artist') === 'artist').length
                                : 0;
                            if (isDirectConnectionBridge || rerollArtistCount === 0) {
                                if (attempt1Snapshot && attempt1Snapshot.survivingArtistCount > 0) {
                                    console.warn(`[Elastic Bridge Re-Roll Decision] Attempt 2 produced 0 artists; retaining Attempt 1 snapshot (${attempt1Snapshot.survivingArtistCount} artists, ${attempt1Snapshot.anchoredFlankCount} anchored flank(s)).`);
                                    finalGraph = attempt1Snapshot.finalGraph;
                                    recommendedEntities = attempt1Snapshot.recommendedEntities;
                                    detailsCacheEntries = attempt1Snapshot.detailsCacheEntries;
                                    stagedEntries = attempt1Snapshot.stagedEntries;
                                    skipTier1LabelKeys = attempt1Snapshot.skipTier1LabelKeys;
                                    pendingBridgeCrossSceneLinks = attempt1Snapshot.pendingBridgeCrossSceneLinks;
                                    isDirectConnectionBridge = attempt1Snapshot.isDirectConnectionBridge;
                                    bridgeOutcomeHint = attempt1Snapshot.bridgeOutcomeHint;
                                    bridgeCorridorRationale = attempt1Snapshot.bridgeCorridorRationale;
                                    directConnectionReason = attempt1Snapshot.directConnectionReason;
                                    p2Result = attempt1Snapshot.p2Result;
                                }
                                break;
                            }
                            (0, isoCountries_1.inferNodeOriginsFromCountryLinks)(finalGraph.nodes, finalGraph.links);
                        }
                        catch (rerollErr) {
                            console.warn(`[Elastic Bridge Re-Roll Decision] Attempt 2 failed (${rerollErr?.message || rerollErr}); retaining Attempt 1 snapshot.`);
                            if (attempt1Snapshot) {
                                finalGraph = attempt1Snapshot.finalGraph;
                                recommendedEntities = attempt1Snapshot.recommendedEntities;
                                detailsCacheEntries = attempt1Snapshot.detailsCacheEntries;
                                stagedEntries = attempt1Snapshot.stagedEntries;
                                skipTier1LabelKeys = attempt1Snapshot.skipTier1LabelKeys;
                                pendingBridgeCrossSceneLinks = attempt1Snapshot.pendingBridgeCrossSceneLinks;
                                isDirectConnectionBridge = attempt1Snapshot.isDirectConnectionBridge;
                                bridgeOutcomeHint = attempt1Snapshot.bridgeOutcomeHint;
                                bridgeCorridorRationale = attempt1Snapshot.bridgeCorridorRationale;
                                directConnectionReason = attempt1Snapshot.directConnectionReason;
                                p2Result = attempt1Snapshot.p2Result;
                            }
                            break;
                        }
                    }
                    // [Pre-Hydration ID Standardization Removed]
                    // executeCurationPipeline already correctly assigns canonical slugged IDs (e.g. 'buggin-us')
                    // to both the node AND its links. Muting it here prevents disconnected spiderwebs.
                    // 1. ISOLATE INTERACTIVE NODES: Explicitly filter out Structural Hubs (genre, founded, country)
                    // Structural hubs bypass the hydration loop entirely.
                    const graphNodeById = new Map();
                    for (const gn of finalGraph.nodes || []) {
                        if (gn?.id)
                            graphNodeById.set(String(gn.id), gn);
                    }
                    const resolveLabelSceneContext = (labelNode) => {
                        const labelIdStr = String(labelNode?.id || '').trim();
                        const labelNorm = (0, curatorService_1.normalizeLabelId)(labelNode?.label || labelIdStr);
                        const connectedArtistNodes = [];
                        const seenArtistIds = new Set();
                        const links = Array.isArray(finalGraph.links) ? finalGraph.links : [];
                        for (const l of links) {
                            const sId = typeof l?.source === 'string' ? l.source : String(l?.source?.id || '');
                            const tId = typeof l?.target === 'string' ? l.target : String(l?.target?.id || '');
                            if (!sId || !tId)
                                continue;
                            const sMatchesLabel = sId === labelIdStr || (labelNorm !== '' && (0, curatorService_1.normalizeLabelId)(sId) === labelNorm);
                            const tMatchesLabel = tId === labelIdStr || (labelNorm !== '' && (0, curatorService_1.normalizeLabelId)(tId) === labelNorm);
                            const peerId = sMatchesLabel ? tId : (tMatchesLabel ? sId : '');
                            if (!peerId)
                                continue;
                            const peerNode = graphNodeById.get(peerId);
                            if (peerNode && (peerNode.type || 'artist').toLowerCase() === 'artist' && !seenArtistIds.has(peerId)) {
                                seenArtistIds.add(peerId);
                                connectedArtistNodes.push(peerNode);
                            }
                        }
                        const connectedArtists = [];
                        const connectedGenresSet = new Set();
                        for (const artNode of connectedArtistNodes) {
                            const artNorm = (0, curatorService_1.normalizeArtistId)(artNode.id);
                            const artCanon = resolvedSeedNormMap.get(artNorm) ?? artNorm;
                            const displayArtist = seedNamesMap[artCanon] ||
                                seedNamesMap[artNorm] ||
                                seedNamesMap[artNode.id] ||
                                (artNode.label ? (0, curatorService_1.cleanArtistDisplayName)(artNode.label) : (0, curatorService_1.titleCaseArtistId)((0, isoCountries_1.stripCountrySlug)(artNode.id)));
                            if (displayArtist && !connectedArtists.includes(displayArtist)) {
                                connectedArtists.push(displayArtist);
                            }
                            if (typeof artNode.genre === 'string' && artNode.genre.trim() && artNode.genre.trim().toLowerCase() !== 'unknown') {
                                connectedGenresSet.add(artNode.genre.trim());
                            }
                            const seedMatch = resolvedSeedArray.find((rs) => (0, isoCountries_1.isEntitySeedMatch)(rs?.id || '', artNode.id));
                            if (seedMatch?.genre && String(seedMatch.genre).trim().toLowerCase() !== 'unknown') {
                                connectedGenresSet.add(String(seedMatch.genre).trim());
                            }
                            for (const l of links) {
                                const sId = typeof l?.source === 'string' ? l.source : String(l?.source?.id || '');
                                const tId = typeof l?.target === 'string' ? l.target : String(l?.target?.id || '');
                                const otherId = sId === artNode.id ? tId : (tId === artNode.id ? sId : '');
                                if (!otherId)
                                    continue;
                                const otherNode = graphNodeById.get(otherId);
                                if (otherNode && (otherNode.type || '').toLowerCase() === 'genre') {
                                    const gLabel = String(otherNode.label || otherNode.id || '').trim();
                                    if (gLabel && gLabel.toLowerCase() !== 'unknown') {
                                        connectedGenresSet.add(gLabel);
                                    }
                                }
                            }
                        }
                        if (connectedGenresSet.size === 0) {
                            for (const rs of resolvedSeedArray) {
                                if (rs?.genre && String(rs.genre).trim().toLowerCase() !== 'unknown') {
                                    connectedGenresSet.add(String(rs.genre).trim());
                                }
                            }
                        }
                        return {
                            connectedArtists,
                            connectedGenres: Array.from(connectedGenresSet),
                        };
                    };
                    recommendedEntities = finalGraph.nodes.filter((n) => n.type === 'artist' || n.type === 'label').map((n) => {
                        const norm = (0, curatorService_1.normalizeArtistId)(n.id);
                        const canonical = resolvedSeedNormMap.get(norm) ?? norm;
                        const isLabelNode = n.type === 'label';
                        const rawLabelName = isLabelNode
                            ? String(n.rawLabelName || n.label || n.id || '').trim()
                            : undefined;
                        if (isLabelNode && 'rawLabelName' in n) {
                            delete n.rawLabelName;
                        }
                        const cleanName = isLabelNode
                            ? (0, curatorService_1.cleanLabelDisplayName)(n.label || n.id)
                            : (seedNamesMap[canonical] || seedNamesMap[norm] || seedNamesMap[n.id] || (n.label ? (0, curatorService_1.cleanArtistDisplayName)(n.label) : n.id));
                        const isSeed = !isLabelNode && artistList.some((s) => (0, isoCountries_1.isEntitySeedMatch)(s, n.id));
                        const nodeSeedLock = isSeed ? (getSeedLock(n.id, cleanName) || getSeedLock(canonical, cleanName)) : null;
                        const labelCtx = isLabelNode ? resolveLabelSceneContext(n) : null;
                        return {
                            id: n.id,
                            originalNodeId: n.id,
                            name: cleanName,
                            ...(rawLabelName ? { rawLabelName } : {}),
                            ...(labelCtx ? { connectedArtists: labelCtx.connectedArtists, connectedGenres: labelCtx.connectedGenres } : {}),
                            type: n.type,
                            origin: nodeSeedLock?.origin || n.origin || null,
                            genre: labelCtx && labelCtx.connectedGenres.length > 0
                                ? labelCtx.connectedGenres.join(', ')
                                : (nodeSeedLock?.genre || n.genre || null),
                            group: n.group || 1
                        };
                    });
                    // Deduplicate colliding label aliases in the hydration queue (e.g. "RCA" and "RCA Victor" -> "rca")
                    {
                        const seenLabelNormsInQueue = new Set();
                        const dedupedRecommendedEntities = recommendedEntities.filter((e) => {
                            if (e.type !== 'label')
                                return true;
                            const normLbl = (0, curatorService_1.normalizeLabelId)(e.id) || (0, curatorService_1.normalizeLabelId)(e.name);
                            if (!normLbl)
                                return true;
                            if (seenLabelNormsInQueue.has(normLbl))
                                return false;
                            seenLabelNormsInQueue.add(normLbl);
                            return true;
                        });
                        recommendedEntities.length = 0;
                        recommendedEntities.push(...dedupedRecommendedEntities);
                    }
                    // CRITICAL FIX: Ensure all seed artists are explicitly placed into the hydration queue
                    // for intentional scenes (skipped strictly for context-aware zero-duplicate Bridge Scenes).
                    if (!isContextAwareBridge) {
                        for (const seed of artistList) {
                            const seedNorm = (0, curatorService_1.normalizeArtistId)(seed);
                            const canonicalSeedId = resolvedSeedNormMap.get(seedNorm) ?? seedNorm;
                            const cleanName = seedNamesMap[canonicalSeedId] || seedNamesMap[seedNorm] || (0, isoCountries_1.stripCountrySlug)(seed);
                            const missingSeedLock = getSeedLock(canonicalSeedId) || getSeedLock(seed);
                            const exists = recommendedEntities.some((e) => e.type !== 'label' && ((0, isoCountries_1.isEntitySeedMatch)(seedNorm, e.id) || (0, isoCountries_1.isEntitySeedMatch)(seedNorm, e.name)));
                            if (!exists) {
                                recommendedEntities.unshift({
                                    id: canonicalSeedId,
                                    originalNodeId: canonicalSeedId,
                                    name: cleanName,
                                    type: 'artist',
                                    origin: missingSeedLock?.origin || null,
                                    genre: missingSeedLock?.genre || null,
                                    group: 1
                                });
                                console.log(`[Curation Backend] Explicitly pushing missing seed artist into gap-filling queue: ${seed} (${cleanName})`);
                            }
                        }
                    }
                    // Hoist primary seed artists to Batch 1 so non-transient seed failures abort early
                    const orderedRecommendedEntities = hoistPrimarySeedsFirst(recommendedEntities, artistList);
                    recommendedEntities.length = 0;
                    recommendedEntities.push(...orderedRecommendedEntities);
                    console.log(`[Curation Backend] [Step 2: Hydration Loop Started] Hydrating details for ${recommendedEntities.length} entities in the graph:`, recommendedEntities.map((e) => `${e.name} (${e.type})`));
                    detailsCacheEntries = [];
                    skipTier1LabelKeys = new Set();
                    stagedEntries = [];
                    // Fetch details in concurrency chunks of 3 to respect the 15 RPM Gemini limit
                    // (1 text + 1 image req per node = ~6 requests per batch)
                    const batchSize = 3;
                    const labelCount = recommendedEntities.filter((e) => e.type === 'label').length;
                    const remainingLabelBatches = Math.ceil(labelCount / batchSize);
                    const itunesDeadlineMs = Math.max(jobStartMs + 180_000, jobStartMs + 540_000 - (remainingLabelBatches * 26_000 + 150_000));
                    const jobItunesPacer = (0, curatorService_1.createItunesPacer)({
                        minIntervalMs: 3500,
                        cooldownMs: 50_000,
                        maxCooldownRetries: 1,
                        deadlineMs: itunesDeadlineMs
                    });
                    for (let i = 0; i < recommendedEntities.length; i += batchSize) {
                        const chunk = recommendedEntities.slice(i, i + batchSize);
                        console.log(`[Curation Backend] Hydrating batch ${Math.floor(i / batchSize) + 1} of ${Math.ceil(recommendedEntities.length / batchSize)} (${chunk.length} entities)...`);
                        const batchStartTime = Date.now();
                        let batchAiCallsCount = 0;
                        const chunkResults = await Promise.all(chunk.map(async (entityObj, idx) => {
                            const rawName = entityObj.name;
                            const isLabel = entityObj.type === 'label';
                            let artistNormId = entityObj.id; // Bug 1 & 2 Fix: Preserve the pre-slugged ID
                            // V11.5 / V30 Guardrail: Strip any filter tags the AI may have hallucinated onto the node ID.
                            // This must happen at the point of entry — BEFORE any cache lookups or hydration —
                            // so that a poisoned ID like "spaced-us-after:2018" or "dischord-inc_labels:dischord" is sanitized
                            // before it can propagate into detailsCacheEntries or Firestore.
                            artistNormId = artistNormId.replace(/-(after|before|genre|inc_genres|exc_origins|inc_origins|label|inc_labels|anchor_labels):[^\s]+/gi, '');
                            if (isLabel) {
                                artistNormId = (0, curatorService_1.normalizeLabelId)(artistNormId);
                            }
                            entityObj.id = artistNormId; // Keep entityObj.id in sync so hydration result at line 700 is clean
                            // ── Slug Deduplication Guard (Cross-Homonym Protected) ─────────────────
                            const isSeedEntity = !isLabel && artistList.some((s) => (0, isoCountries_1.isEntitySeedMatch)(s, artistNormId));
                            const entitySeedLock = isSeedEntity ? (getSeedLock(artistNormId, rawName) || getSeedLock(rawName, rawName)) : null;
                            let expectedNodeIso = !isLabel
                                ? (0, isoCountries_1.resolveCanonicalNodeCountryIso)({
                                    entityId: artistNormId,
                                    displayName: rawName,
                                    explicitIso: entitySeedLock?.countryIso,
                                    originHint: entitySeedLock?.origin || entityObj.origin || null,
                                })
                                : null;
                            const resolvedOriginHint = !isLabel
                                ? (entitySeedLock?.origin || entityObj.origin || (expectedNodeIso ? isoCountries_1.ISO_TO_COUNTRY_NAME[expectedNodeIso] : null) || null)
                                : (entityObj.origin || null);
                            const resolvedGenreHint = entitySeedLock?.genre || entityObj.genre || null;
                            let hadExistingCachedDoc = false;
                            if (bridgeDraftAttempt > 1 && attempt1VerifiedReuseMap.size > 0) {
                                const probeExpectedIso = !isLabel
                                    ? (0, isoCountries_1.resolveCanonicalNodeCountryIso)({
                                        entityId: artistNormId,
                                        displayName: rawName,
                                        explicitIso: entitySeedLock?.countryIso,
                                        originHint: entitySeedLock?.origin || entityObj.origin || null,
                                    })
                                    : null;
                                const reused = lookupAttempt1VerifiedReuse(artistNormId, isLabel, probeExpectedIso);
                                if (reused &&
                                    (!isLabel || (0, curatorService_1.doesLabelProfileMatchSceneContext)(reused.details, entityObj.connectedArtists, entityObj.connectedGenres))) {
                                    artistNormId = reused.canonicalId;
                                    entityObj.id = reused.canonicalId;
                                    console.log(`[Curation Backend] [Bridge Re-Roll Cache Hit] Reusing Attempt 1 verified entity: ${artistNormId}`);
                                    return {
                                        isLabel,
                                        pair: [reused.canonicalId, { ...reused.details }],
                                    };
                                }
                            }
                            if (!isLabel) {
                                try {
                                    const baseNormId = (0, curatorService_1.normalizeArtistId)((0, isoCountries_1.stripCountrySlug)(rawName, expectedNodeIso || resolvedOriginHint)); // without country suffix
                                    let effectiveBaseNormId = baseNormId;
                                    let existingQuery = await db.collection("artists")
                                        .where("artistId", ">=", baseNormId)
                                        .where("artistId", "<=", baseNormId + "\uf8ff")
                                        .limit(10)
                                        .get();
                                    // V47.18 (Gap 1): Also check leading-"the-" counterpart (both stripping and adding "the-")
                                    // so a cached "the-murder-city-devils-us" doc is adopted at $0.00 when Gemini recommends peer "Murder City Devils".
                                    const strippedNoThe = (0, isoCountries_1.stripLeadingTheFromSlug)(baseNormId);
                                    const altBaseNormId = strippedNoThe && strippedNoThe !== baseNormId
                                        ? strippedNoThe
                                        : (baseNormId.length >= 3 ? `the-${baseNormId}` : null);
                                    let existingDocs = existingQuery.empty ? [] : existingQuery.docs;
                                    if (existingDocs.length === 0 && altBaseNormId && altBaseNormId !== baseNormId) {
                                        const altQuery = await db.collection("artists")
                                            .where("artistId", ">=", altBaseNormId)
                                            .where("artistId", "<=", altBaseNormId + "\uf8ff")
                                            .limit(10)
                                            .get();
                                        if (!altQuery.empty) {
                                            effectiveBaseNormId = altBaseNormId;
                                            existingDocs = altQuery.docs;
                                        }
                                    }
                                    if (existingDocs.length > 0) {
                                        const hasAmbiguousSibling = (0, isoCountries_1.inspectSlugDedupAmbiguity)(existingDocs.map(d => ({ id: d.id, data: d.data() })), effectiveBaseNormId);
                                        // Pick the most-complete compatible canonical doc (has graphData preferred)
                                        let bestDocId = artistNormId;
                                        for (const snap of existingDocs) {
                                            const snapData = snap.data();
                                            if (!(0, executeCurationPipeline_1.shouldAdoptCanonicalSlugCandidate)(expectedNodeIso, snap.id, snapData, effectiveBaseNormId, {
                                                sceneAnchorIsos,
                                                hasAmbiguousSibling,
                                                isSeed: isSeedEntity,
                                            })) {
                                                continue;
                                            }
                                            hadExistingCachedDoc = true;
                                            if (snap.id !== artistNormId && snapData.artistId) {
                                                if (snapData.graphData || snap.id === artistNormId) {
                                                    bestDocId = snap.id;
                                                    break;
                                                }
                                                bestDocId = snap.id;
                                            }
                                        }
                                        if (bestDocId !== artistNormId) {
                                            console.log(`[Curation Backend] Slug Dedup: Adopting existing canonical ID "${bestDocId}" instead of minting "${artistNormId}"`);
                                            artistNormId = bestDocId;
                                        }
                                    }
                                }
                                catch (dedupErr) {
                                    console.warn(`[Curation Backend] Slug dedup query failed for "${rawName}", proceeding with derived ID:`, dedupErr);
                                }
                                // V11.6 / V30: Re-sanitize after slug dedup in case the dedup loop adopted a poisoned historical ID
                                artistNormId = artistNormId.replace(/-(after|before|genre|inc_genres|exc_origins|inc_origins|label|inc_labels|anchor_labels):[^\s]+/gi, '');
                                entityObj.id = artistNormId;
                                if (!expectedNodeIso) {
                                    expectedNodeIso = (0, isoCountries_1.resolveCanonicalNodeCountryIso)({
                                        entityId: artistNormId,
                                        displayName: rawName,
                                        originHint: resolvedOriginHint,
                                    });
                                }
                            }
                            // 0. V43 Cross-Scene Project Cache Reuse ([Rule 44]):
                            // Check existing project detailsCache (from prior Scenes) FIRST before querying Firestore or calling 3.6 Flash.
                            let details = null;
                            const typedProjectDetailsMap = isLabel ? existingLabelDetailsMap : existingArtistDetailsMap;
                            const typedNormKey = isLabel ? (0, curatorService_1.normalizeLabelId)(artistNormId) : (0, curatorService_1.normalizeArtistId)(artistNormId);
                            const priorSceneCached = typedProjectDetailsMap.get(artistNormId) ||
                                typedProjectDetailsMap.get(typedNormKey);
                            if (priorSceneCached &&
                                (0, cacheQualification_1.isFullyQualifiedEntityProfile)(priorSceneCached, isLabel, expectedNodeIso, { requireMembersAndPeers: true }) &&
                                (!isLabel || (0, curatorService_1.doesLabelProfileMatchSceneContext)(priorSceneCached, entityObj.connectedArtists, entityObj.connectedGenres))) {
                                const { profile: healedPriorProfile, didChange: priorOriginHealed, previousOrigin: priorOrig, canonicalOrigin: priorCanon } = canonicalizeCachedProfileOrigin(priorSceneCached, expectedNodeIso, rawName);
                                if (priorOriginHealed) {
                                    console.log(`[Read Gate / OriginNormalization] Canonicalized cross-scene cached origin on ${artistNormId}: "${priorOrig}" -> "${priorCanon}"`);
                                }
                                details = { ...healedPriorProfile, _isReadOnly: true };
                                hadExistingCachedDoc = true;
                                console.log(`[Curation Backend] [V43 Cross-Scene Cache Hit] Reusing project detailsCache for: ${artistNormId}`);
                            }
                            else if (isLabel && priorSceneCached) {
                                skipTier1LabelKeys.add(artistNormId);
                                if (typedNormKey)
                                    skipTier1LabelKeys.add(typedNormKey);
                            }
                            // 1. Check local Firestore Cache if not already resolved from prior scene
                            if (!details) {
                                try {
                                    const collName = isLabel ? "labels" : "artists";
                                    let hadLabelHomonymBypass = false;
                                    const cacheDoc = await db.collection(collName).doc(artistNormId).get();
                                    if (cacheDoc.exists) {
                                        const cacheData = cacheDoc.data();
                                        if (cacheData && !cacheData._isStub && !cacheData.redirectTo && !cacheData.isAmbiguous) {
                                            hadExistingCachedDoc = true;
                                        }
                                        if (cacheData && cacheData.detailsCache) {
                                            let cachedDetails = cacheData.detailsCache;
                                            if (typeof cachedDetails === 'string') {
                                                try {
                                                    cachedDetails = JSON.parse(cachedDetails);
                                                }
                                                catch (e) { }
                                            }
                                            if (cachedDetails) {
                                                // Un-nest array wrapper layer if legacy format [ [ "name", { ... } ] ]
                                                if (Array.isArray(cachedDetails) && cachedDetails.length > 0) {
                                                    const match = cachedDetails.find((item) => (0, curatorService_1.normalizeArtistId)(item[0]) === artistNormId);
                                                    if (match && match[1]) {
                                                        cachedDetails = match[1];
                                                    }
                                                    else {
                                                        cachedDetails = Array.isArray(cachedDetails[0]) ? cachedDetails[0][1] : cachedDetails[0];
                                                    }
                                                }
                                                const cachedOriginCheck = canonicalizeCachedProfileOrigin(cachedDetails, expectedNodeIso, rawName);
                                                if (cachedOriginCheck.didChange) {
                                                    console.warn(`[Read Gate / OriginNormalization] Self-healing cached origin on ${artistNormId}: "${cachedOriginCheck.previousOrigin}" -> "${cachedOriginCheck.canonicalOrigin}"`);
                                                    cachedDetails = cachedOriginCheck.profile;
                                                }
                                                // Architecture V33 (Rule 8 & Rule 40) Universal Cache Validation:
                                                // A cached document is only a valid hit if it satisfies isFullyQualifiedEntityProfile
                                                // (summary > 50 chars, genre, origin, founded, non-empty discography >= 1 album for artists,
                                                // authentic recommendationReason free of prose-fallback text, and non-empty imageUrl).
                                                const isCacheComplete = (0, cacheQualification_1.isFullyQualifiedEntityProfile)(cachedDetails, isLabel, expectedNodeIso, { requireMembersAndPeers: true });
                                                if (isCacheComplete) {
                                                    if (isLabel &&
                                                        !(0, curatorService_1.doesLabelProfileMatchSceneContext)(cachedDetails, entityObj.connectedArtists, entityObj.connectedGenres)) {
                                                        console.warn(`[Curation Backend] [Label Homonym Read Bypass] Cached /labels/${artistNormId} (genre='${cachedDetails?.details?.genre || ''}') does not match scene context (artists=[${(entityObj.connectedArtists || []).join(', ')}], genres=[${(entityObj.connectedGenres || []).join(', ')}]). Bypassing Tier 1 cache for scene-local hydration without overwriting Tier 1.`);
                                                        hadLabelHomonymBypass = true;
                                                        skipTier1LabelKeys.add(artistNormId);
                                                        const normLblKey = (0, curatorService_1.normalizeLabelId)(artistNormId);
                                                        if (normLblKey)
                                                            skipTier1LabelKeys.add(normLblKey);
                                                    }
                                                    else {
                                                        details = cachedDetails;
                                                        console.log(`[Curation Backend] Direct cache hit (complete) for details of: ${artistNormId}`);
                                                    }
                                                }
                                                else if (cachedDetails) {
                                                    console.log(`[Curation Backend] Cache doc found but failed V33 qualification gate for: ${artistNormId}. Routing to full hydration.`);
                                                }
                                            }
                                        }
                                    }
                                    if (isLabel && !details && !hadLabelHomonymBypass) {
                                        const adopted = await resolveLabelLeadingTheAdoptionCandidate({
                                            db,
                                            primaryLabelId: artistNormId,
                                            connectedArtists: entityObj.connectedArtists,
                                            connectedGenres: entityObj.connectedGenres,
                                        });
                                        if (adopted) {
                                            const prevLabelId = artistNormId;
                                            artistNormId = adopted.adoptedLabelId;
                                            entityObj.id = adopted.adoptedLabelId;
                                            hadExistingCachedDoc = true;
                                            const adoptedOriginCheck = canonicalizeCachedProfileOrigin(adopted.details, null, rawName);
                                            if (adoptedOriginCheck.didChange) {
                                                console.warn(`[Read Gate / OriginNormalization] Self-healing adopted label origin on ${adopted.adoptedLabelId}: "${adoptedOriginCheck.previousOrigin}" -> "${adoptedOriginCheck.canonicalOrigin}"`);
                                            }
                                            details = adoptedOriginCheck.profile;
                                            console.log(`[Curation Backend] [Label Leading-The Adoption] Adopted existing /labels/${adopted.adoptedLabelId} for "${rawName}" instead of minting /labels/${prevLabelId}`);
                                        }
                                    }
                                }
                                catch (cacheErr) {
                                    console.warn(`[Curation Backend] Direct cache lookup failed for details of: ${artistNormId}`, cacheErr);
                                }
                            }
                            // 2. Fetch from Gemini if cache miss or partial hydration needed
                            let requiresTextHydration = false;
                            let requiresImageScraping = false;
                            // Extract clean human-readable name for APIs by prioritizing seedNamesMap, then stripping known country slugs
                            let searchArtistName = seedNamesMap[artistNormId] ||
                                seedNamesMap[(0, curatorService_1.normalizeArtistId)(rawName)] ||
                                (0, isoCountries_1.stripCountrySlug)(rawName, expectedNodeIso || resolvedOriginHint);
                            if (details && details.details && details.details.artist) {
                                searchArtistName = details.details.artist;
                            }
                            if (!details || !(0, cacheQualification_1.isFullyQualifiedEntityProfile)(details, isLabel, expectedNodeIso, { requireMembersAndPeers: true })) {
                                requiresTextHydration = true;
                                requiresImageScraping = true;
                            }
                            else {
                                // Complete canonical cache hit -> STRICT BYPASS
                                // Note: details.imageUrl is guaranteed non-empty (either https:// or terminal 'not-found'
                                // after a verified 4-tier discography scrape). Legacy 'not-found' docs or V47.16 v3 docs
                                // qualify for a single $0.00 iTunes-only re-scrape (zero Gemini spend) and are stamped itunesScrapeVersion: 4.
                                let isReadOnly = true;
                                const needsRule38Upgrade = (0, curatorService_1.shouldRunRule38NotFoundUpgrade)(details, isLabel) ||
                                    (0, curatorService_1.shouldRunRule38ArtistNameUpgrade)(details, isLabel);
                                const hasUnverifiedWikimediaImage = !isLabel && (0, curatorService_1.isUnverifiedWikimediaUrl)(details.imageUrl);
                                const hasTerminalNullScrape = !details.imageUrl && Number(details.itunesScrapeVersion) >= 4;
                                if (((!details.imageUrl && !hasTerminalNullScrape) || needsRule38Upgrade || hasUnverifiedWikimediaImage) && !isLabel) {
                                    requiresImageScraping = true;
                                    isReadOnly = false;
                                    if (needsRule38Upgrade) {
                                        console.log(`[Image Scraper / Rule 38 V47.8] Queuing one-time $0.00 iTunes-only upgrade for legacy not-found doc: ${artistNormId}`);
                                    }
                                    else if (hasUnverifiedWikimediaImage) {
                                        console.log(`[Image Scraper / Rule 38] Queuing iTunes re-scrape to replace unverified Wikimedia/Wikipedia URL on: ${artistNormId}`);
                                    }
                                }
                                if (isReadOnly) {
                                    details._isReadOnly = true;
                                }
                                else {
                                    delete details._isReadOnly;
                                }
                            }
                            const tempNode = {
                                id: entityObj.id,
                                label: searchArtistName,
                                type: entityObj.type,
                                origin: resolvedOriginHint || undefined,
                                genre: resolvedGenreHint || undefined,
                                group: entityObj.group || 1
                            };
                            const hydrationHints = {
                                originHint: resolvedOriginHint,
                                countryIso: expectedNodeIso,
                                genreHint: resolvedGenreHint,
                                ...(isLabel ? {
                                    connectedArtists: Array.isArray(entityObj.connectedArtists) ? entityObj.connectedArtists : [],
                                    connectedGenres: Array.isArray(entityObj.connectedGenres) ? entityObj.connectedGenres : [],
                                    rawLabelName: entityObj.rawLabelName || searchArtistName,
                                } : {}),
                            };
                            // Stagger concurrent requests by 1000ms to prevent API burst rate limiting (iTunes & Gemini)
                            if (idx > 0 && (requiresTextHydration || requiresImageScraping)) {
                                await new Promise(resolve => setTimeout(resolve, idx * 1000));
                            }
                            if (requiresTextHydration) {
                                batchAiCallsCount++;
                                console.log(`[Curation Backend] Cache miss (or missing text). Hydrating details for ${isLabel ? 'label' : 'artist'}: ${searchArtistName}...`);
                                // Change 2 — Per-node transient retry with 2-second backoff.
                                // Now also retries on JSON parse failures or schema validation errors (AI hallucination glitches).
                                const isTransientError = (err) => {
                                    const msg = (err?.message || String(err)).toLowerCase();
                                    return /429|503|resource.?exhausted|service.?unavailable|too many requests|timeout|fetch failed|network|socket|parse|invalid data|json/i.test(msg);
                                };
                                try {
                                    details = await (0, curatorService_1.fetchNodeDetailsBackend)(tempNode, finalGraph, cleanSeedArtistsContext, hydrationHints, usageCollector);
                                }
                                catch (firstErr) {
                                    if (isTransientError(firstErr)) {
                                        console.warn(`[Curation Backend] Transient error for ${artistNormId}. Retrying in 8s...`, firstErr.message);
                                        await new Promise(resolve => setTimeout(resolve, 8000));
                                        try {
                                            batchAiCallsCount++;
                                            details = await (0, curatorService_1.fetchNodeDetailsBackend)(tempNode, finalGraph, cleanSeedArtistsContext, hydrationHints, usageCollector);
                                            console.log(`[Curation Backend] Retry succeeded for: ${artistNormId}`);
                                        }
                                        catch (retryErr) {
                                            console.error(`[Curation Backend] Retry also failed for: ${artistNormId}. Safely skipping cache write.`, retryErr.message);
                                            return null;
                                        }
                                    }
                                    else {
                                        console.error(`[Curation Backend] Hydration failed (non-transient) for: ${artistNormId}. Safely skipping cache write.`, firstErr.message);
                                        return null;
                                    }
                                }
                                // Realign searchArtistName if the LLM provided a cleaner, verified name
                                if (details && details.details && details.details.artist) {
                                    searchArtistName = details.details.artist;
                                }
                                if (isLabel &&
                                    details &&
                                    !(0, curatorService_1.doesLabelProfileMatchSceneContext)(details, entityObj.connectedArtists, entityObj.connectedGenres)) {
                                    console.warn(`[Quality Baseline] [Label Homonym Prune] Rejecting mismatched label "${artistNormId}" (genre='${details?.details?.genre || ''}') after retries; pruning label node only before Step 3.`);
                                    return null;
                                }
                            }
                            let isTransientScrapeFailure = false;
                            let isPerArtistCapFailure = false;
                            if (details) {
                                if (!details.details) {
                                    details.details = { genre: "", origin: "", founded: "", notableArtists: [] };
                                }
                                let verifiedItunesArtistName = null;
                                // 4. Scrape dedicated Image URL & Reconcile Discography (Artists Only, Rule 38)
                                if (requiresImageScraping && searchArtistName && !isLabel) {
                                    const hadExistingVerifiedArtwork = Boolean(!requiresTextHydration &&
                                        hadExistingCachedDoc &&
                                        (0, curatorService_1.isVerifiedItunesArtworkUrl)(details.imageUrl));
                                    try {
                                        let attemptName = searchArtistName;
                                        const lockedOriginForScrape = (expectedNodeIso && !(0, isoCountries_1.doesOriginMatchExpectedIso)(details.details.origin, expectedNodeIso))
                                            ? (resolvedOriginHint || isoCountries_1.ISO_TO_COUNTRY_NAME[expectedNodeIso] || details.details.origin)
                                            : (details.details.origin || resolvedOriginHint || "");
                                        const scrapeResult = await (0, curatorService_1.scrapeImageUrlBackend)(attemptName, 'artist', details.details.genre || resolvedGenreHint || "", details.summary || "", lockedOriginForScrape, details.discography || [], expectedNodeIso, details.details.founded, {
                                            pacer: jobItunesPacer,
                                            essentialAlbums: details.essentialAlbums,
                                            ...(isSeedEntity && entitySeedLock?.itunesArtistId
                                                ? { preferredItunesArtistId: entitySeedLock.itunesArtistId }
                                                : {}),
                                            ...(0, curatorService_1.getArtistScrapeCapOptions)(isSeedEntity),
                                        });
                                        if (scrapeResult && scrapeResult.imageUrl) {
                                            details.imageUrl = scrapeResult.imageUrl;
                                            if (Array.isArray(scrapeResult.reconciledDiscography)) {
                                                details.discography = scrapeResult.reconciledDiscography;
                                            }
                                            if (scrapeResult.itunesArtistId) {
                                                details.itunesArtistId = scrapeResult.itunesArtistId;
                                            }
                                            if (scrapeResult.heroItunesCollectionId && Number(scrapeResult.heroItunesCollectionId) > 0) {
                                                details.heroItunesCollectionId = Number(scrapeResult.heroItunesCollectionId);
                                            }
                                            if (scrapeResult.verifiedArtistName) {
                                                verifiedItunesArtistName = scrapeResult.verifiedArtistName;
                                            }
                                            details.itunesScrapeVersion = curatorService_1.CURRENT_ITUNES_SCRAPE_VERSION;
                                        }
                                        else if (hadExistingVerifiedArtwork) {
                                            console.warn(`[Image Scraper / Rule 38 V47.17] Non-destructive fallback for ${searchArtistName}: preserving existing verified artwork and discography on transient miss.`);
                                            if (!requiresTextHydration) {
                                                details._isReadOnly = true;
                                            }
                                        }
                                        else {
                                            // TIER 4 FALLBACK (Option P2): Preserve existing text-only discography only on job-wide pacer aborts
                                            // or primary seeds; clean Tier 4 and per-artist-capped peers will be pruned pre-Step-3.
                                            const isJobWideTimeoutOrRateLimit = Boolean(scrapeResult?.rateLimited || scrapeResult?.deadlineReached);
                                            const isPerArtistCapReached = Boolean(scrapeResult?.perArtistCapReached && !isJobWideTimeoutOrRateLimit);
                                            if (isJobWideTimeoutOrRateLimit) {
                                                isTransientScrapeFailure = true;
                                            }
                                            if (isPerArtistCapReached) {
                                                isPerArtistCapFailure = true;
                                            }
                                            const preservedDiscography = (isSeedEntity || isJobWideTimeoutOrRateLimit)
                                                ? (Array.isArray(scrapeResult?.reconciledDiscography)
                                                    ? scrapeResult.reconciledDiscography
                                                    : (0, curatorService_1.applyEssentialAlbumBadges)((0, curatorService_1.sanitizeTextOnlyDiscography)(details.discography, searchArtistName), details.essentialAlbums))
                                                : [];
                                            const skipReason = scrapeResult?.rateLimited
                                                ? 'rate-limited'
                                                : scrapeResult?.deadlineReached
                                                    ? 'deadline-budget-reached'
                                                    : isPerArtistCapReached
                                                        ? 'per-artist-cap-reached'
                                                        : null;
                                            if (!isSeedEntity && !isJobWideTimeoutOrRateLimit) {
                                                console.warn(`[Image Scraper / Rule 38 Option P2] Unverified peer ${searchArtistName}${skipReason ? ` (${skipReason})` : ''}: setting not-found, clearing unverified discography to [], and queuing pre-Step-3 peer pruning.`);
                                            }
                                            else {
                                                console.warn(`[Image Scraper / Rule 38] No verified image for ${searchArtistName}${skipReason ? ` (${skipReason})` : ''}. Setting not-found and preserving ${preservedDiscography.length} text-only discography item(s).`);
                                            }
                                            details.imageUrl = 'not-found';
                                            details.discography = preservedDiscography;
                                            details.itunesArtistId = null;
                                            details.heroItunesCollectionId = null;
                                            if (!scrapeResult?.rateLimited && !scrapeResult?.deadlineReached) {
                                                if (!isPerArtistCapReached) {
                                                    details.itunesScrapeVersion = curatorService_1.CURRENT_ITUNES_SCRAPE_VERSION;
                                                }
                                            }
                                        }
                                    }
                                    catch (e) {
                                        if (hadExistingVerifiedArtwork) {
                                            console.warn(`[Image Scraper / Rule 38 V47.17] Non-destructive fallback on error for ${searchArtistName}: preserving existing verified artwork and discography.`);
                                            if (!requiresTextHydration) {
                                                details._isReadOnly = true;
                                            }
                                        }
                                        else {
                                            isTransientScrapeFailure = true;
                                            console.warn(`[Image Scraper / Rule 38] Timeout/Error for ${searchArtistName}. Setting not-found and preserving peer under transient error guard.`);
                                            details.imageUrl = 'not-found';
                                            details.discography = isSeedEntity
                                                ? (0, curatorService_1.applyEssentialAlbumBadges)((0, curatorService_1.sanitizeTextOnlyDiscography)(details.discography, searchArtistName), details.essentialAlbums)
                                                : [];
                                            details.itunesArtistId = null;
                                            details.heroItunesCollectionId = null;
                                        }
                                    }
                                }
                                else if (isLabel) {
                                    details.imageUrl = null;
                                }
                                delete details.essentialAlbums;
                                const finalCleanArtistName = verifiedItunesArtistName ||
                                    (typeof details.details.artist === 'string' && details.details.artist.trim()) ||
                                    seedNamesMap[artistNormId] ||
                                    seedNamesMap[(0, curatorService_1.normalizeArtistId)(rawName)] ||
                                    searchArtistName;
                                details.details.artist = finalCleanArtistName;
                                if (!isLabel && finalCleanArtistName) {
                                    entityObj.name = finalCleanArtistName;
                                }
                                // V47.18 (Pillar C.3): Re-key brand-new cold non-seed peer slug when iTunes verifies an official
                                // leading-"The " display name (e.g. "murder-city-devils-us" -> "the-murder-city-devils-us")
                                // before any Firestore document exists, while leaving existing cached docs untouched.
                                if (!isLabel && !isSeedEntity && !hadExistingCachedDoc && verifiedItunesArtistName) {
                                    const verifiedBareSlug = (0, curatorService_1.normalizeArtistId)(verifiedItunesArtistName);
                                    const currentIso = (0, isoCountries_1.extractTrailingCountryIso)(artistNormId);
                                    const currentBareSlug = currentIso
                                        ? (0, isoCountries_1.stripCountrySlug)(artistNormId, currentIso)
                                        : (0, isoCountries_1.stripCountrySlug)(artistNormId);
                                    if (verifiedBareSlug &&
                                        currentBareSlug &&
                                        verifiedBareSlug !== currentBareSlug &&
                                        (0, isoCountries_1.stripLeadingTheFromSlug)(verifiedBareSlug) === (0, isoCountries_1.stripLeadingTheFromSlug)(currentBareSlug)) {
                                        const rekeyedPeerId = (0, executeCurationPipeline_1.canonicalizeArtistSlugWithOrigin)(verifiedBareSlug, expectedNodeIso || details.details.origin || resolvedOriginHint || currentIso || undefined, verifiedItunesArtistName);
                                        if (rekeyedPeerId && rekeyedPeerId !== artistNormId) {
                                            console.log(`[Curation Backend] [Pillar C.3 Cold Peer Re-Key] Re-keying new peer "${artistNormId}" → "${rekeyedPeerId}" ("${verifiedItunesArtistName}")`);
                                            artistNormId = rekeyedPeerId;
                                            entityObj.id = rekeyedPeerId;
                                        }
                                    }
                                }
                                if (isSeedEntity && finalCleanArtistName) {
                                    seedNamesMap[artistNormId] = finalCleanArtistName;
                                    seedNamesMap[(0, curatorService_1.normalizeArtistId)(rawName)] = finalCleanArtistName;
                                }
                                // Note: synthesisRationale is NOT stamped here. The real Root Breakdown is
                                // generated after all hydration completes (Step 4) and written back to the
                                // seed artist doc explicitly. Pre-stamping a stub would pollute the artist
                                // doc and corrupt the Roots Breakdown displayed on cache hits.
                                console.log(`[Curation Backend] Hydration successful for: ${artistNormId}`);
                            }
                            if (!details)
                                return null;
                            // Sync strictly to the topology node ID, ignoring any internal deduplication mutation.
                            return {
                                isLabel,
                                pair: [entityObj.id, details],
                                ...(isTransientScrapeFailure ? { isTransientScrapeFailure: true } : {}),
                                ...(isPerArtistCapFailure ? { isPerArtistCapReached: true } : {}),
                            };
                        }));
                        const nonNullChunkResults = chunkResults.filter((r) => Boolean(r));
                        console.log(`[Curation Backend] [Step 3: In-Memory Staging] Batch hydration complete. Staged ${nonNullChunkResults.length} entities into detailsCacheEntries...`);
                        for (const res of nonNullChunkResults) {
                            const existingStagedIdx = stagedEntries.findIndex((staged) => staged.isLabel === res.isLabel &&
                                (staged.pair[0] === res.pair[0] ||
                                    (res.isLabel
                                        ? (0, curatorService_1.normalizeLabelId)(res.pair[0]) === (0, curatorService_1.normalizeLabelId)(staged.pair[0])
                                        : (0, isoCountries_1.isEntitySeedMatch)((0, curatorService_1.normalizeArtistId)(res.pair[0]), staged.pair[0]))));
                            if (existingStagedIdx !== -1) {
                                const prevPair = stagedEntries[existingStagedIdx].pair;
                                stagedEntries[existingStagedIdx] = res;
                                const cacheIdx = detailsCacheEntries.indexOf(prevPair);
                                if (cacheIdx !== -1) {
                                    detailsCacheEntries[cacheIdx] = res.pair;
                                }
                                else {
                                    detailsCacheEntries.push(res.pair);
                                }
                            }
                            else {
                                stagedEntries.push(res);
                                detailsCacheEntries.push(res.pair);
                            }
                        }
                        const failedBatchSeed = isContextAwareBridge
                            ? null
                            : findFailedPrimarySeedInBatch({
                                chunk,
                                nonNullChunkResults,
                                artistList,
                                resolvedSeedNormMap,
                            });
                        if (failedBatchSeed) {
                            throw new Error(`UNVERIFIED_SEED_ENTITY: Primary seed "${failedBatchSeed.canonicalSeedId}" failed digital catalog verification in Batch ${Math.floor(i / batchSize) + 1} (imageUrl=${failedBatchSeed.seedDetails?.imageUrl ?? 'none'}, itunesArtistId=${failedBatchSeed.seedDetails?.itunesArtistId ?? 'null'}). Aborting curation early and refunding tokens.`);
                        }
                        if (Date.now() - lastLockRefreshMs >= 180_000) {
                            await (0, tokenWallet_1.refreshCurationLock)(jobData.userId, inputPayload?.curationSessionId, jobId, maxLockExpiresAtMs);
                            lastLockRefreshMs = Date.now();
                        }
                        // ── Dynamic Rate-Limit Cooldown ──────────────────────────────────────────────
                        // The Gemini 15 RPM quota requires a minimum 25-second window between full batches
                        // of 3 entities (~3 calls). If the batch made 0 Gemini calls (100% cache hits),
                        // the rate-limit window does not need to elapse and cooldown is skipped completely.
                        // For partial batches, the window scales proportionally to batchAiCallsCount.
                        if (i + batchSize < recommendedEntities.length) {
                            const batchElapsedMs = Date.now() - batchStartTime;
                            if (batchAiCallsCount === 0) {
                                console.log(`[Curation Backend] Batch complete (${Math.round(batchElapsedMs / 1000)}s active, 0 Gemini calls). 100% cache hits — skipping rate-limit cooldown.`);
                            }
                            else {
                                const dynamicWindowMs = Math.min(25000, Math.max(8000, Math.ceil((batchAiCallsCount / 3) * 25000)));
                                const remainingCooldownMs = Math.max(0, dynamicWindowMs - batchElapsedMs);
                                if (remainingCooldownMs > 0) {
                                    console.log(`[Curation Backend] Batch complete (${Math.round(batchElapsedMs / 1000)}s active, ${batchAiCallsCount} Gemini calls). Cooling down for ${Math.round(remainingCooldownMs / 1000)}s to respect rate limits...`);
                                    await new Promise(resolve => setTimeout(resolve, remainingCooldownMs));
                                }
                                else {
                                    console.log(`[Curation Backend] Batch complete (${Math.round(batchElapsedMs / 1000)}s active, ${batchAiCallsCount} Gemini calls). Rate-limit window already elapsed — skipping cooldown.`);
                                }
                            }
                        }
                    }
                    // Change 3: Hydration Completeness Audit Log.
                    // Identifies any nodes that failed hydration (null result) and logs a warning
                    // consistently against the exact type-partitioned staged set.
                    const failedHydrationIds = recommendedEntities
                        .filter((e) => {
                        const isLabel = e.type === 'label';
                        const eNorm = isLabel ? (0, curatorService_1.normalizeLabelId)(e.name) : (0, curatorService_1.normalizeArtistId)(e.name);
                        return !stagedEntries.some((staged) => {
                            if (staged.isLabel !== isLabel)
                                return false;
                            const entryKey = staged.pair[0];
                            if (entryKey === e.id)
                                return true;
                            return isLabel
                                ? (0, curatorService_1.normalizeLabelId)(entryKey) === eNorm
                                : (0, isoCountries_1.isEntitySeedMatch)(eNorm, entryKey);
                        });
                    })
                        .map((e) => e.name);
                    const hydratedSuccessCount = recommendedEntities.length - failedHydrationIds.length;
                    console.log(`[Curation Backend] Hydration complete. Success: ${hydratedSuccessCount}/${recommendedEntities.length} entities (${detailsCacheEntries.length} staged entries).`);
                    if (failedHydrationIds.length > 0) {
                        console.warn(`[Curation Backend] HYDRATION INCOMPLETE: ${failedHydrationIds.length} node(s) failed and will not be pre-cached: ${failedHydrationIds.join(', ')}`);
                    }
                    else {
                        console.log(`[Curation Backend] All ${recommendedEntities.length} entities hydrated successfully: zero-miss compliance confirmed.`);
                    }
                    // Defense-in-Depth Primary-Seed Fail-Closed Abort (skipped strictly for context-aware zero-duplicate Bridges):
                    if (!isContextAwareBridge) {
                        for (const seed of artistList) {
                            const seedNorm = (0, curatorService_1.normalizeArtistId)(seed);
                            const canonicalSeedId = resolvedSeedNormMap.get(seedNorm) ?? seedNorm;
                            const stagedSeed = stagedEntries.find((staged) => !staged.isLabel &&
                                (staged.pair[0] === canonicalSeedId ||
                                    staged.pair[0] === seedNorm ||
                                    (0, isoCountries_1.isEntitySeedMatch)(seedNorm, staged.pair[0])));
                            const seedDetails = stagedSeed?.pair?.[1];
                            if (!seedDetails || (!seedDetails._isReadOnly && !(0, cacheQualification_1.isCatalogVerifiedArtist)(seedDetails))) {
                                throw new Error(`UNVERIFIED_SEED_ENTITY: Primary seed "${canonicalSeedId}" failed digital catalog verification (imageUrl=${seedDetails?.imageUrl ?? 'none'}, itunesArtistId=${seedDetails?.itunesArtistId ?? 'null'}). Aborting curation and refunding tokens.`);
                            }
                        }
                    }
                    // QUALITY BASELINE: Surgical Graph Pruning
                    // Any non-seed entity that completely failed text hydration (LLM could not
                    // generate a bio/genre after all retries) is excised from the graph topology
                    // right here, before the Roots Breakdown or any write-back. This prevents
                    // hollow nodes from appearing in the Spiderweb or polluting the database.
                    // Seeds are NOT pruned here: a missing seed causes a fatal throw below.
                    const hydratedArtistNorms = new Set(stagedEntries.filter(s => !s.isLabel).map(s => (0, curatorService_1.normalizeArtistId)(s.pair[0])));
                    const hydratedLabelNorms = new Set(stagedEntries.filter(s => s.isLabel).map(s => (0, curatorService_1.normalizeLabelId)(s.pair[0])));
                    const seedNormSet = new Set(artistList.map((a) => (0, curatorService_1.normalizeArtistId)(a)));
                    if (finalGraph.nodes) {
                        const prunedIds = new Set();
                        finalGraph.nodes = finalGraph.nodes.filter((node) => {
                            const typeLower = (node.type || 'artist').toLowerCase();
                            const isLabelNode = typeLower === 'label';
                            const isStructural = !['artist', 'label'].includes(typeLower);
                            const nodeNorm = isLabelNode ? (0, curatorService_1.normalizeLabelId)(node.id) : (0, curatorService_1.normalizeArtistId)(node.id);
                            const isSeedNode = !isLabelNode && Array.from(seedNormSet).some((s) => (0, isoCountries_1.isEntitySeedMatch)(s, nodeNorm));
                            const isHydrated = isLabelNode
                                ? hydratedLabelNorms.has(nodeNorm)
                                : Array.from(hydratedArtistNorms).some((h) => h === nodeNorm || (0, isoCountries_1.isEntitySeedMatch)(nodeNorm, h));
                            if (!isHydrated && !isSeedNode && !isStructural) {
                                console.warn(`[Quality Baseline] Surgically pruning unhydratable node from graph topology: ${node.id}`);
                                prunedIds.add(node.id);
                                return false;
                            }
                            return true;
                        });
                        if (prunedIds.size > 0 && finalGraph.links) {
                            finalGraph.links = finalGraph.links.filter((link) => {
                                const srcId = typeof link.source === 'string' ? link.source : link.source?.id;
                                const tgtId = typeof link.target === 'string' ? link.target : link.target?.id;
                                return !prunedIds.has(srcId) && !prunedIds.has(tgtId);
                            });
                            console.log(`[Quality Baseline] Pruned ${prunedIds.size} hollow node(s) and their connections from the graph.`);
                        }
                    }
                    // Option P2: Prune unverified clean Tier 4 non-seed peer artists & resulting orphan metadata/labels pre-Step-3
                    const initialPeerCount = Array.isArray(finalGraph.nodes)
                        ? finalGraph.nodes.filter((node) => {
                            if ((node?.type || 'artist').toLowerCase() !== 'artist')
                                return false;
                            const nodeNorm = (0, curatorService_1.normalizeArtistId)(String(node?.id || ''));
                            if (!nodeNorm)
                                return false;
                            return !Array.from(seedNormSet).some((s) => {
                                const resolved = resolvedSeedNormMap.get(s);
                                return s === nodeNorm || resolved === nodeNorm || (0, isoCountries_1.isEntitySeedMatch)(s, nodeNorm);
                            });
                        }).length
                        : 0;
                    p2Result = pruneUnverifiedPeerArtistsFromGraph({
                        finalGraph,
                        detailsCacheEntries,
                        stagedEntries,
                        recommendedEntities,
                        seedNorms: artistList.map((a) => (0, curatorService_1.normalizeArtistId)(a)),
                        resolvedSeedNormMap,
                    });
                    if (p2Result.prunedPeerIds.length > 0) {
                        console.log(`[Quality Baseline] [Option P2] Pruned ${p2Result.prunedPeerIds.length} unverified peer artist(s) [${p2Result.prunedPeerIds.join(', ')}] and ${p2Result.prunedOrphanIds.length} orphaned node(s) before Step 3${p2Result.floorCapped ? ' (floor-capped >= 2 artists)' : ''}.`);
                        if (initialPeerCount > 0 && (p2Result.prunedPeerIds.length >= 2 || p2Result.prunedPeerIds.length / initialPeerCount >= 0.20)) {
                            const capStagedIds = stagedEntries
                                .filter((s) => !s.isLabel && s.isPerArtistCapReached)
                                .map((s) => String(s.pair[0] || '').trim())
                                .filter(Boolean);
                            const capPrunedIds = [];
                            const cleanMissPrunedIds = [];
                            for (const peerId of p2Result.prunedPeerIds) {
                                const peerNorm = (0, curatorService_1.normalizeArtistId)(peerId);
                                const isCapPruned = capStagedIds.some((cid) => cid === peerId || (0, curatorService_1.normalizeArtistId)(cid) === peerNorm || (0, isoCountries_1.isEntitySeedMatch)(peerNorm, cid));
                                if (isCapPruned) {
                                    capPrunedIds.push(peerId);
                                }
                                else {
                                    cleanMissPrunedIds.push(peerId);
                                }
                            }
                            const survivingPeers = Math.max(0, initialPeerCount - p2Result.prunedPeerIds.length);
                            const pruneRatioPct = Math.round((p2Result.prunedPeerIds.length / initialPeerCount) * 100);
                            console.warn(`[Quality Baseline] [High Peer Prune Alert] Pruned ${p2Result.prunedPeerIds.length}/${initialPeerCount} Phase 1 peer artist(s) (${pruneRatioPct}%, surviving=${survivingPeers}; perArtistCap=[${capPrunedIds.join(', ') || 'none'}]; cleanMiss=[${cleanMissPrunedIds.join(', ') || 'none'}]).`);
                        }
                    }
                    // Post-Option-P2 Bridge Flank Integrity check & bounded Clean Bridge Re-Roll decision
                    if (isContextAwareBridge && flankingBridgeContext && !isDirectConnectionBridge) {
                        const step2ArtistRewriteMap = new Map();
                        const step2LabelRewriteMap = new Map();
                        for (const rec of recommendedEntities) {
                            if (!rec?.originalNodeId || !rec?.id || rec.originalNodeId === rec.id)
                                continue;
                            if (rec.type === 'label') {
                                step2LabelRewriteMap.set(String(rec.originalNodeId), String(rec.id));
                                step2LabelRewriteMap.set((0, curatorService_1.normalizeLabelId)(rec.originalNodeId), (0, curatorService_1.normalizeLabelId)(rec.id));
                            }
                            else {
                                step2ArtistRewriteMap.set(String(rec.originalNodeId), String(rec.id));
                                step2ArtistRewriteMap.set((0, curatorService_1.normalizeArtistId)(rec.originalNodeId), (0, curatorService_1.normalizeArtistId)(rec.id));
                            }
                        }
                        const flankIntegrity = detectSeveredBridgeFlanks({
                            survivingNodes: finalGraph.nodes || [],
                            pendingBridgeCrossSceneLinks,
                            leftSceneId: flankingBridgeContext.leftScene.sceneId,
                            rightSceneId: flankingBridgeContext.rightScene.sceneId,
                            targetSceneId,
                            artistIdRewriteMap: step2ArtistRewriteMap,
                            labelIdRewriteMap: step2LabelRewriteMap,
                        });
                        const survivingArtistNodes = (finalGraph.nodes || []).filter((n) => (n?.type || 'artist').toLowerCase() === 'artist');
                        const survivingArtistCount = survivingArtistNodes.length;
                        const shouldReroll = bridgeDraftAttempt === 1 &&
                            p2Result.prunedPeerIds.length > 0 &&
                            (flankIntegrity.severedFlankSceneIds.length > 0 ||
                                (survivingArtistCount === 0 && flankingBridgeContext.existingSharedArtists.length === 0));
                        console.log(`[Elastic Bridge Flank Integrity] ${JSON.stringify({
                            sceneId: targetSceneId,
                            attempt: bridgeDraftAttempt,
                            prunedPeerIds: p2Result.prunedPeerIds,
                            prunedAnchorBridgeIds: flankIntegrity.prunedAnchorBridgeIds,
                            survivingArtistCount,
                            anchoredFlankSceneIds: flankIntegrity.anchoredFlankSceneIds,
                            severedFlankSceneIds: flankIntegrity.severedFlankSceneIds,
                            willReroll: shouldReroll,
                        })}`);
                        if (shouldReroll) {
                            attempt1Snapshot = {
                                finalGraph,
                                recommendedEntities,
                                detailsCacheEntries,
                                stagedEntries,
                                skipTier1LabelKeys,
                                pendingBridgeCrossSceneLinks,
                                isDirectConnectionBridge,
                                bridgeOutcomeHint,
                                bridgeCorridorRationale,
                                directConnectionReason,
                                p2Result,
                                anchoredFlankCount: flankIntegrity.anchoredFlankSceneIds.length,
                                survivingArtistCount,
                            };
                            const survivingNodeIdSet = new Set((finalGraph.nodes || []).map((n) => String(n?.id || '')).filter(Boolean));
                            const survivingArtistNormSet = new Set(survivingArtistNodes.map((n) => (0, curatorService_1.normalizeArtistId)(String(n?.id || ''))).filter(Boolean));
                            const survivingLabelNormSet = new Set((finalGraph.nodes || [])
                                .filter((n) => String(n?.type || '').toLowerCase() === 'label')
                                .map((n) => (0, curatorService_1.normalizeLabelId)(String(n?.id || '')))
                                .filter(Boolean));
                            // Seed reuse map STRICTLY with verified, surviving Attempt 1 entities (never pruned/unverified)
                            attempt1VerifiedReuseMap.clear();
                            for (const staged of stagedEntries) {
                                const entryKey = String(staged?.pair?.[0] || '').trim();
                                const entryDetails = staged?.pair?.[1];
                                if (!entryKey || !entryDetails)
                                    continue;
                                if (staged.isLabel) {
                                    const normL = (0, curatorService_1.normalizeLabelId)(entryKey);
                                    const survives = survivingNodeIdSet.has(entryKey) || survivingLabelNormSet.has(normL);
                                    if (survives && (0, cacheQualification_1.isFullyQualifiedEntityProfile)(entryDetails, true, null, { requireMembersAndPeers: true })) {
                                        const payload = { canonicalId: entryKey, details: entryDetails, isLabel: true, hadExistingCachedDoc: true };
                                        attempt1VerifiedReuseMap.set(entryKey, payload);
                                        if (normL)
                                            attempt1VerifiedReuseMap.set(normL, payload);
                                    }
                                }
                                else {
                                    const normA = (0, curatorService_1.normalizeArtistId)(entryKey);
                                    const survives = survivingNodeIdSet.has(entryKey) || survivingArtistNormSet.has(normA);
                                    if (survives && (0, cacheQualification_1.isCatalogVerifiedArtist)(entryDetails)) {
                                        const payload = { canonicalId: entryKey, details: entryDetails, isLabel: false, hadExistingCachedDoc: true };
                                        attempt1VerifiedReuseMap.set(entryKey, payload);
                                        if (normA)
                                            attempt1VerifiedReuseMap.set(normA, payload);
                                    }
                                }
                            }
                            const resolvePrunedLabel = (prunedId) => {
                                const rec = recommendedEntities.find((r) => r?.id === prunedId ||
                                    r?.originalNodeId === prunedId ||
                                    (0, curatorService_1.normalizeArtistId)(String(r?.id || '')) === (0, curatorService_1.normalizeArtistId)(prunedId));
                                if (rec?.name)
                                    return String(rec.name).trim();
                                return (0, curatorService_1.titleCaseArtistId)((0, isoCountries_1.stripCountrySlug)(prunedId));
                            };
                            const prunedArtistNames = Array.from(new Set(p2Result.prunedPeerIds.map(resolvePrunedLabel).filter(Boolean)));
                            const survivingPreviousArtistNames = Array.from(new Set(survivingArtistNodes
                                .map((n) => String(n?.label || '').trim() || (0, curatorService_1.titleCaseArtistId)((0, isoCountries_1.stripCountrySlug)(String(n?.id || ''))))
                                .filter(Boolean)));
                            const nextExcludedCanonicalIds = new Set(flankingBridgeContext.excludedCanonicalIds || []);
                            for (const pid of p2Result.prunedPeerIds) {
                                nextExcludedCanonicalIds.add(pid);
                                const normP = (0, curatorService_1.normalizeArtistId)(pid);
                                if (normP)
                                    nextExcludedCanonicalIds.add(normP);
                                const bareP = (0, isoCountries_1.stripCountrySlug)(normP);
                                if (bareP)
                                    nextExcludedCanonicalIds.add(bareP);
                            }
                            const nextExcludedDisplayNames = Array.from(new Set([...(flankingBridgeContext.excludedDisplayNames || []), ...prunedArtistNames]));
                            activeRerollBridgeContext = {
                                ...flankingBridgeContext,
                                excludedCanonicalIds: Array.from(nextExcludedCanonicalIds),
                                excludedDisplayNames: nextExcludedDisplayNames,
                                priorFailedDraftContext: {
                                    prunedArtistNames,
                                    severedFlankSceneIds: flankIntegrity.severedFlankSceneIds,
                                    survivingPreviousArtistNames,
                                },
                            };
                            continue;
                        }
                        if (bridgeDraftAttempt > 1 && attempt1Snapshot) {
                            const attempt2Snapshot = {
                                finalGraph,
                                recommendedEntities,
                                detailsCacheEntries,
                                stagedEntries,
                                skipTier1LabelKeys,
                                pendingBridgeCrossSceneLinks,
                                isDirectConnectionBridge,
                                bridgeOutcomeHint,
                                bridgeCorridorRationale,
                                directConnectionReason,
                                p2Result,
                                anchoredFlankCount: flankIntegrity.anchoredFlankSceneIds.length,
                                survivingArtistCount,
                            };
                            const { selectedAttempt } = selectWinningBridgeDraft(attempt1Snapshot, attempt2Snapshot);
                            console.log(`[Elastic Bridge Re-Roll Decision] Selected Attempt ${selectedAttempt} (Attempt 1: ${attempt1Snapshot.anchoredFlankCount} flank(s), ${attempt1Snapshot.survivingArtistCount} artist(s) | Attempt 2: ${attempt2Snapshot.anchoredFlankCount} flank(s), ${attempt2Snapshot.survivingArtistCount} artist(s)).`);
                            if (selectedAttempt === 1) {
                                finalGraph = attempt1Snapshot.finalGraph;
                                recommendedEntities = attempt1Snapshot.recommendedEntities;
                                detailsCacheEntries = attempt1Snapshot.detailsCacheEntries;
                                stagedEntries = attempt1Snapshot.stagedEntries;
                                skipTier1LabelKeys = attempt1Snapshot.skipTier1LabelKeys;
                                pendingBridgeCrossSceneLinks = attempt1Snapshot.pendingBridgeCrossSceneLinks;
                                isDirectConnectionBridge = attempt1Snapshot.isDirectConnectionBridge;
                                bridgeOutcomeHint = attempt1Snapshot.bridgeOutcomeHint;
                                bridgeCorridorRationale = attempt1Snapshot.bridgeCorridorRationale;
                                directConnectionReason = attempt1Snapshot.directConnectionReason;
                                p2Result = attempt1Snapshot.p2Result;
                            }
                        }
                        break;
                    }
                    break;
                } // end bridgeDraftAttempt loop
                const failClosedDecision = isContextAwareBridge
                    ? { shouldAbort: false, errorCode: undefined, reason: '' }
                    : evaluatePostHydrationFailClosedGate({
                        finalGraph,
                        stagedEntries,
                        detailsCacheEntries,
                        pruneResult: p2Result,
                        minVerifiedArtists: Math.max(2, artistList.length),
                    });
                if (isContextAwareBridge) {
                    const postHydrationBridgeArtists = (finalGraph.nodes || []).filter((n) => (n?.type || 'artist').toLowerCase() === 'artist').length;
                    if (postHydrationBridgeArtists === 0) {
                        isDirectConnectionBridge = true;
                        finalGraph = { nodes: [], links: [] };
                        pendingBridgeCrossSceneLinks = [];
                        bridgeOutcomeHint =
                            flankingBridgeContext &&
                                flankingBridgeContext.existingSharedArtists.length > 0 &&
                                bridgeOutcomeHint === 'direct_connection'
                                ? 'direct_connection'
                                : 'no_bridge';
                    }
                }
                if (failClosedDecision.shouldAbort && failClosedDecision.errorCode) {
                    console.error(`[Fail-Closed Gate] Aborting scene cleanly (${failClosedDecision.errorCode}): ${failClosedDecision.reason}`);
                    throw new Error(`${failClosedDecision.errorCode}: ${failClosedDecision.reason}`);
                }
                // [Stage 2 LLM Pass] Mint a full, deep-cut-aware Roots Breakdown
                // [Stage 2 LLM Pass] Mint a full, deep-cut-aware Roots Breakdown unconditionally.
                // Per the Unified Canvas Architecture (Phase 4), once gap-filling is complete the system
                // ALWAYS mints a rich narrative — for single-seed, multi-seed, and filtered jobs alike.
                // isSandboxMode governs write-back isolation only; it must not suppress content generation.
                console.log(`[Curation Backend] Batch hydration complete. Executing Step 2B Level 2 Boundary Audit & Final 3.1 Pro Synthesis...`);
                const idRewriteMap = new Map();
                const seedNorms = artistList.map((a) => (0, curatorService_1.normalizeArtistId)(a));
                inputPayload.filters = (0, cacheQualification_1.sanitizeDiscoveryFilters)(inputPayload.filters);
                const currentTargetForComplex = existingProjectScenes.find((s) => (s.sceneId || s.id) === targetSceneId);
                const isCurrentTargetBridge = Boolean(currentTargetForComplex &&
                    (currentTargetForComplex.isAutoBridge === true ||
                        isStructuralBridgeSceneOnBoard(currentTargetForComplex, existingProjectScenes)));
                const isComplexGeneration = artistList.length > 1 ||
                    (0, cacheQualification_1.hasActiveDiscoveryFilters)(inputPayload.filters) ||
                    isCurrentTargetBridge;
                let resolvedAnchorResolution = undefined;
                // --- Step 2B: Level 2 Post-Hydration Boundary Audit (Architecture V30.3 / Rule 41) ---
                // Runs BEFORE Step 3 (generateRootsBreakdownBackend) so post-hydration boundary violators
                // (e.g., drain-us founded 2014 vs 2015–2026 guardrail) are pruned from both finalGraph
                // and detailsCacheEntries before the Magazine narrative and 1-sentence hooks are synthesized.
                if ((0, cacheQualification_1.hasActiveTier2Filters)(inputPayload.filters) && inputPayload.filters && finalGraph.nodes) {
                    const activeFilters = inputPayload.filters;
                    const includeSlugs = new Set((activeFilters.includeOrigins || []).map((o) => (0, curatorService_1.extractCountrySlug)(o)).filter((s) => s && s !== 'global'));
                    const excludeSlugs = new Set((activeFilters.excludeOrigins || []).map((o) => (0, curatorService_1.extractCountrySlug)(o)).filter((s) => s && s !== 'global'));
                    const protectedSeeds = new Set(seedNorms);
                    for (const sNorm of seedNorms) {
                        if (resolvedSeedNormMap.has(sNorm))
                            protectedSeeds.add(resolvedSeedNormMap.get(sNorm));
                    }
                    const isProtectedSeed = (nodeId) => {
                        const normId = (0, curatorService_1.normalizeArtistId)(nodeId);
                        if (protectedSeeds.has(nodeId) || protectedSeeds.has(normId))
                            return true;
                        return seedNorms.some((s) => (0, isoCountries_1.isEntitySeedMatch)(s, normId));
                    };
                    const level2Violators = new Set();
                    const level2ViolatorNorms = new Set();
                    for (const node of finalGraph.nodes) {
                        if (node.type !== 'artist' || isProtectedSeed(node.id))
                            continue;
                        const nodeNorm = (0, curatorService_1.normalizeArtistId)(node.id);
                        const nodeLabelNorm = (0, curatorService_1.normalizeArtistId)(node.label || node.id);
                        const detailsStaged = stagedEntries.find((staged) => !staged.isLabel &&
                            (staged.pair[0] === node.id ||
                                (0, isoCountries_1.isEntitySeedMatch)(nodeNorm, staged.pair[0]) ||
                                (0, isoCountries_1.isEntitySeedMatch)(nodeLabelNorm, staged.pair[0])));
                        const detailsEntry = detailsStaged?.pair;
                        const meta = detailsEntry?.[1]?.details || {};
                        // Check hydrated founded year only if explicitly present in hydrated detailsEntry (avoid pruning unhydrated nodes)
                        const foundedYear = (0, genreNormalization_1.parseHistoricalFoundedYear)(meta.founded);
                        if (foundedYear !== undefined) {
                            if (activeFilters.foundedAfter && foundedYear < Number(activeFilters.foundedAfter)) {
                                level2Violators.add(node.id);
                                level2ViolatorNorms.add(nodeNorm);
                            }
                            if (activeFilters.foundedBefore && foundedYear > Number(activeFilters.foundedBefore)) {
                                level2Violators.add(node.id);
                                level2ViolatorNorms.add(nodeNorm);
                            }
                        }
                        // Check hydrated origin only if explicitly present in hydrated detailsEntry
                        if (meta.origin) {
                            const canonSlug = (0, curatorService_1.extractCountrySlug)(meta.origin);
                            if (canonSlug && canonSlug !== 'global') {
                                if (includeSlugs.size > 0 && !includeSlugs.has(canonSlug)) {
                                    level2Violators.add(node.id);
                                    level2ViolatorNorms.add(nodeNorm);
                                }
                                if (excludeSlugs.size > 0 && excludeSlugs.has(canonSlug)) {
                                    level2Violators.add(node.id);
                                    level2ViolatorNorms.add(nodeNorm);
                                }
                            }
                        }
                    }
                    if (level2Violators.size > 0) {
                        const nonSeedArtists = finalGraph.nodes.filter((n) => n.type === 'artist' && !isProtectedSeed(n.id));
                        // Only prune if at least 1 non-seed artist remains to preserve topological integrity
                        if (nonSeedArtists.length - level2Violators.size >= 1) {
                            console.log(`[Curation Backend] Step 2B Level 2 Audit: Pruning ${level2Violators.size} post-hydration boundary violator(s) prior to synthesis:`, Array.from(level2Violators));
                            finalGraph.nodes = finalGraph.nodes.filter((n) => !level2Violators.has(n.id));
                            if (finalGraph.links) {
                                finalGraph.links = finalGraph.links.filter((l) => {
                                    const sId = typeof l.source === 'string' ? l.source : l.source.id;
                                    const tId = typeof l.target === 'string' ? l.target : l.target.id;
                                    return !level2Violators.has(sId) && !level2Violators.has(tId);
                                });
                            }
                            for (let i = detailsCacheEntries.length - 1; i >= 0; i--) {
                                const entryKey = String(detailsCacheEntries[i]?.[0] || '');
                                const matchingStaged = stagedEntries.find((s) => s.pair === detailsCacheEntries[i]);
                                if (matchingStaged?.isLabel)
                                    continue;
                                const isViolatorEntry = level2Violators.has(entryKey) ||
                                    Array.from(level2ViolatorNorms).some((vNorm) => (0, isoCountries_1.isEntitySeedMatch)(vNorm, entryKey));
                                if (isViolatorEntry) {
                                    const removedPair = detailsCacheEntries[i];
                                    detailsCacheEntries.splice(i, 1);
                                    const stagedIdx = stagedEntries.findIndex((s) => s.pair === removedPair);
                                    if (stagedIdx !== -1)
                                        stagedEntries.splice(stagedIdx, 1);
                                }
                            }
                        }
                    }
                }
                await checkpointPartialApiUsage();
                let rootBreakdownStr = "";
                let curatedSceneNameStr = undefined;
                const sceneArtistSnippetsMap = {};
                try {
                    // V48.0 ([Law 49]): Build compact label-to-artist adjacency roster for Step 3 mandatory label hooks
                    const labelRosterLines = [];
                    if (Array.isArray(finalGraph.nodes) && Array.isArray(finalGraph.links)) {
                        const nodeByIdForRoster = new Map(finalGraph.nodes.map((n) => [String(n.id), n]));
                        const labelNodes = finalGraph.nodes.filter((n) => n.type === 'label');
                        for (const lbl of labelNodes) {
                            const connectedArtists = [];
                            for (const l of finalGraph.links) {
                                const sId = typeof l.source === 'string' ? l.source : l.source?.id;
                                const tId = typeof l.target === 'string' ? l.target : l.target?.id;
                                const otherId = sId === lbl.id ? tId : (tId === lbl.id ? sId : null);
                                if (!otherId)
                                    continue;
                                const otherNode = nodeByIdForRoster.get(String(otherId));
                                if (otherNode?.type === 'artist') {
                                    const artistLabel = otherNode.label || (0, isoCountries_1.stripCountrySlug)(otherNode.id);
                                    if (artistLabel && !connectedArtists.includes(artistLabel)) {
                                        connectedArtists.push(artistLabel);
                                    }
                                }
                            }
                            const displayLbl = lbl.label || lbl.id;
                            labelRosterLines.push(connectedArtists.length > 0
                                ? `- ${displayLbl}: ${connectedArtists.join(', ')}`
                                : `- ${displayLbl}`);
                        }
                    }
                    // Step 3A (V10/V43/V48): Native JSON Generation (Scene Root Breakdown + Artist & Label 1-Sentence Hooks)
                    const existingBoardSceneNames = existingProjectScenes
                        .filter((s) => (s.sceneId || s.id) !== targetSceneId)
                        .map((s) => (typeof s.customName === 'string' && s.customName.trim() ? s.customName.trim() : s.curatedSceneName?.trim() || ''))
                        .filter((n) => Boolean(n) && !/^scene\s+\d+$/i.test(n) && !/^bridge\s+scene(?:\s+\d+)?$/i.test(n));
                    const bridgeEditorialContext = isContextAwareBridge && flankingBridgeContext
                        ? isDirectConnectionBridge
                            ? {
                                siblingSceneDescriptions: [
                                    `${flankingBridgeContext.leftScene.displayName} (${flankingBridgeContext.leftScene.roots.join(', ')})`,
                                    `${flankingBridgeContext.rightScene.displayName} (${flankingBridgeContext.rightScene.roots.join(', ')})`,
                                ],
                                crossoverArtists: [],
                                crossoverLabels: [],
                                duplicatedArtists: [],
                                isDirectConnection: bridgeOutcomeHint === 'direct_connection',
                                bridgeOutcome: bridgeOutcomeHint === 'direct_connection' ? 'direct_connection' : 'no_bridge',
                                directConnectionReason,
                                sharedFlankingEntities: bridgeOutcomeHint === 'direct_connection'
                                    ? flankingBridgeContext.existingSharedArtists
                                    : [],
                                isZeroDuplicateBridge: true,
                            }
                            : {
                                siblingSceneDescriptions: [
                                    `${flankingBridgeContext.leftScene.displayName} (${flankingBridgeContext.leftScene.roots.join(', ')})`,
                                    `${flankingBridgeContext.rightScene.displayName} (${flankingBridgeContext.rightScene.roots.join(', ')})`,
                                ],
                                crossoverArtists: (finalGraph.nodes || [])
                                    .filter((n) => n?.type === 'artist')
                                    .map((n) => String(n.label || n.id)),
                                crossoverLabels: (finalGraph.nodes || [])
                                    .filter((n) => n?.type === 'label')
                                    .map((n) => String(n.label || n.id)),
                                duplicatedArtists: [],
                                bridgeOutcome: 'populated',
                                corridorRationale: bridgeCorridorRationale,
                                isZeroDuplicateBridge: true,
                            }
                        : buildBridgeEditorialContext({
                            targetSceneId,
                            artistList,
                            finalGraph,
                            existingProjectScenes,
                        });
                    const sceneOntologyReceipts = (0, ontology_1.computeProjectOntologyReceipts)({
                        nodes: Array.isArray(finalGraph.nodes) ? finalGraph.nodes : [],
                        detailsCache: detailsCacheEntries,
                        maxReceipts: 8,
                    });
                    const verifiedOntologyLines = (0, ontology_1.formatOntologyReceiptsForPrompt)(sceneOntologyReceipts, 8);
                    const rootBreakdownPayload = await (0, curatorService_1.generateRootsBreakdownBackend)(inputPayload.artists, detailsCacheEntries, usageCollector, inputPayload.filters, labelRosterLines, existingBoardSceneNames, bridgeEditorialContext, verifiedOntologyLines);
                    if (rootBreakdownPayload) {
                        rootBreakdownStr = rootBreakdownPayload.editorialMarkdown;
                        finalGraph.synthesisRationale = rootBreakdownStr;
                        const candidateSceneName = (0, multiSceneUtils_1.normalizeCuratedSceneName)(rootBreakdownPayload.sceneName, artistList);
                        if (candidateSceneName) {
                            const existingBoardNamesLower = new Set(existingBoardSceneNames.map((n) => n.toLowerCase()));
                            if (!existingBoardNamesLower.has(candidateSceneName.toLowerCase())) {
                                curatedSceneNameStr = candidateSceneName;
                            }
                        }
                        // Apply native 1-sentence hooks for tooltips ([Rule 26], [Law 49])
                        if (rootBreakdownPayload.artistSnippets && Array.isArray(rootBreakdownPayload.artistSnippets)) {
                            console.log(`[Curation Backend] Step 3: Natively extracted ${rootBreakdownPayload.artistSnippets.length} epicenter hooks.`);
                            rootBreakdownPayload.artistSnippets.forEach((s) => {
                                if (s?.id && s?.snippet) {
                                    const cleanHook = (0, genreNormalization_1.stripEmDashes)(String(s.snippet));
                                    sceneArtistSnippetsMap[s.id] = cleanHook;
                                    sceneArtistSnippetsMap[(0, curatorService_1.normalizeArtistId)(s.id)] = cleanHook;
                                    const lblKey = (0, curatorService_1.normalizeLabelId)(s.id);
                                    if (lblKey)
                                        sceneArtistSnippetsMap[lblKey] = cleanHook;
                                }
                            });
                            finalGraph.nodes.forEach((n) => {
                                if (n.type !== 'artist' && n.type !== 'label')
                                    return;
                                const nodeNorm = (0, curatorService_1.normalizeArtistId)(n.id);
                                const nodeBare = (0, isoCountries_1.stripCountrySlug)(nodeNorm);
                                const nodeBareNoThe = (0, isoCountries_1.stripLeadingTheFromSlug)(nodeBare);
                                const nodeLabelNorm = n.label ? (0, curatorService_1.normalizeArtistId)(n.label) : '';
                                const nodeLabelNoThe = (0, isoCountries_1.stripLeadingTheFromSlug)(nodeLabelNorm);
                                const nodeLabelCanonical = n.type === 'label' ? (0, curatorService_1.normalizeLabelId)(n.label || n.id) : '';
                                const snippetObj = rootBreakdownPayload.artistSnippets.find((s) => {
                                    if (!s?.id)
                                        return false;
                                    if (n.type === 'label') {
                                        const sLblNorm = (0, curatorService_1.normalizeLabelId)(s.id);
                                        return ((nodeLabelCanonical && sLblNorm === nodeLabelCanonical) ||
                                            (0, curatorService_1.normalizeArtistId)(s.id) === nodeNorm ||
                                            s.id.toLowerCase() === n.id.toLowerCase() ||
                                            (n.label && s.id.toLowerCase() === String(n.label).toLowerCase()));
                                    }
                                    const sNorm = (0, curatorService_1.normalizeArtistId)(s.id);
                                    const sBare = (0, isoCountries_1.stripCountrySlug)(sNorm);
                                    const sBareNoThe = (0, isoCountries_1.stripLeadingTheFromSlug)(sBare);
                                    return (sNorm === nodeNorm ||
                                        (nodeBare && sBare === nodeBare) ||
                                        (nodeBareNoThe && sBareNoThe === nodeBareNoThe) ||
                                        (nodeLabelNorm && (sNorm === nodeLabelNorm || (0, isoCountries_1.stripLeadingTheFromSlug)(sNorm) === nodeLabelNoThe)) ||
                                        s.id.toLowerCase() === n.id.toLowerCase());
                                });
                                if (snippetObj && snippetObj.snippet) {
                                    const cleanHook = (0, genreNormalization_1.stripEmDashes)(String(snippetObj.snippet));
                                    n.narrativeSnippet = cleanHook;
                                    sceneArtistSnippetsMap[n.id] = cleanHook;
                                    sceneArtistSnippetsMap[nodeNorm] = cleanHook;
                                    if (nodeLabelCanonical) {
                                        sceneArtistSnippetsMap[nodeLabelCanonical] = cleanHook;
                                    }
                                }
                            });
                        }
                    }
                    // Step 4: Topology Parity (Rule 23): reconcile narrative citations against graph edges.
                    // Runs BEFORE the ID Rewrite so node IDs in the narrative still match pre-rewrite graph IDs.
                    if (rootBreakdownStr && finalGraph.nodes && finalGraph.links && process.env.GEMINI_API_KEY) {
                        try {
                            console.log(`[Curation Backend] Step 4: Auditing narrative for missing graph edges...`);
                            const existingLinkIds = finalGraph.links.map((l) => ({
                                source: typeof l.source === 'string' ? l.source : l.source.id,
                                target: typeof l.target === 'string' ? l.target : l.target.id,
                            }));
                            const nodePayload = finalGraph.nodes.map((n) => ({ id: n.id, type: n.type, label: n.label }));
                            const artistNodeIdSet = new Set(finalGraph.nodes.filter((n) => n.type === 'artist').map((n) => n.id));
                            const reconciledEdges = await (0, curatorService_1.reconcileNarrativeEdges)(process.env.GEMINI_API_KEY, rootBreakdownStr, nodePayload, existingLinkIds, usageCollector);
                            const safeReconciledEdges = reconciledEdges.filter((edge) => artistNodeIdSet.has(edge.source) && artistNodeIdSet.has(edge.target));
                            if (safeReconciledEdges.length > 0) {
                                console.log(`[Curation Backend] Step 4: Injecting ${safeReconciledEdges.length} narrative-cited missing edge(s):`, safeReconciledEdges.map(e => `${e.source} → ${e.target}`));
                                safeReconciledEdges.forEach(edge => {
                                    finalGraph.links.push({
                                        source: edge.source,
                                        target: edge.target,
                                        value: 1,
                                        weight: edge.weight,
                                        forwardContext: edge.forwardContext,
                                        inverseContext: edge.inverseContext,
                                    });
                                });
                            }
                            else {
                                console.log(`[Curation Backend] Step 4: No missing narrative edges found. Graph topology is already consistent.`);
                            }
                        }
                        catch (reconcileErr) {
                            console.warn(`[Curation Backend] Step 4: Narrative parsing failed (non-fatal):`, reconcileErr);
                        }
                    }
                    const artistIdRewriteMap = new Map();
                    const labelIdRewriteMap = new Map();
                    for (const entityObj of recommendedEntities) {
                        const isLabel = entityObj.type === 'label';
                        const recNorm = isLabel ? (0, curatorService_1.normalizeLabelId)(entityObj.name) : (0, curatorService_1.normalizeArtistId)(entityObj.name);
                        const matchingSeedNorm = !isLabel
                            ? seedNorms.find((s) => (0, isoCountries_1.isEntitySeedMatch)(s, recNorm) || (entityObj.id && (0, isoCountries_1.isEntitySeedMatch)(s, entityObj.id)))
                            : undefined;
                        const recStaged = stagedEntries.find((staged) => {
                            if (staged.isLabel !== isLabel)
                                return false;
                            const entry = staged.pair;
                            return (entry[0] === entityObj.id ||
                                (entityObj.originalNodeId && entry[0] === entityObj.originalNodeId) ||
                                (isLabel ? (0, curatorService_1.normalizeLabelId)(entry[0]) === recNorm : (0, isoCountries_1.isEntitySeedMatch)(recNorm, entry[0])));
                        });
                        const recDetailsEntry = recStaged?.pair;
                        // V47.18 (Gap 3): Derive the base slug from the slugDedup-adopted or Step 2 iTunes-canonicalized
                        // recDetailsEntry[0] (entityObj.id) so we never clobber an adopted/re-keyed canonical slug.
                        const entryKeyNorm = recDetailsEntry
                            ? (isLabel ? (0, curatorService_1.normalizeLabelId)(recDetailsEntry[0]) : (0, curatorService_1.normalizeArtistId)(recDetailsEntry[0]))
                            : recNorm;
                        const entryDisplayName = !isLabel
                            ? (recDetailsEntry?.[1]?.details?.artist || entityObj.label || undefined)
                            : undefined;
                        const normEntryDisplay = entryDisplayName ? (0, curatorService_1.normalizeArtistId)(entryDisplayName) : '';
                        const entryTrailingIso = !isLabel ? (0, isoCountries_1.extractTrailingCountryIso)(entryKeyNorm) : null;
                        const entryMatchesDisplayExactly = !isLabel &&
                            !/-[a-z]{2}$/i.test(entryKeyNorm) &&
                            Boolean(normEntryDisplay) &&
                            entryKeyNorm === normEntryDisplay;
                        const entryBareNorm = !isLabel
                            ? (entryMatchesDisplayExactly
                                ? entryKeyNorm
                                : (entryTrailingIso ? (0, isoCountries_1.stripCountrySlug)(entryKeyNorm, entryTrailingIso) : (0, isoCountries_1.stripCountrySlug)(entryKeyNorm)) || recNorm)
                            : recNorm;
                        let disambiguatedCanonicalId = entryKeyNorm;
                        if (isLabel) {
                            disambiguatedCanonicalId = (0, curatorService_1.normalizeLabelId)(disambiguatedCanonicalId);
                        }
                        else if (recDetailsEntry && !matchingSeedNorm) {
                            const originStr = recDetailsEntry[1]?.details?.origin;
                            disambiguatedCanonicalId = (0, executeCurationPipeline_1.canonicalizeArtistSlugWithOrigin)(entryBareNorm, originStr || entryTrailingIso || undefined, entryDisplayName);
                        }
                        const finalCanonicalId = disambiguatedCanonicalId;
                        const targetRewriteMap = isLabel ? labelIdRewriteMap : artistIdRewriteMap;
                        targetRewriteMap.set(recNorm, finalCanonicalId);
                        targetRewriteMap.set(entryKeyNorm, finalCanonicalId);
                        targetRewriteMap.set(entryBareNorm, finalCanonicalId);
                        if (!isLabel) {
                            idRewriteMap.set(recNorm, finalCanonicalId);
                            idRewriteMap.set(entryKeyNorm, finalCanonicalId);
                            idRewriteMap.set(entryBareNorm, finalCanonicalId);
                        }
                        if (entityObj.originalNodeId) {
                            const origNorm = isLabel
                                ? (0, curatorService_1.normalizeLabelId)(entityObj.originalNodeId)
                                : (0, curatorService_1.normalizeArtistId)(entityObj.originalNodeId);
                            if (origNorm) {
                                targetRewriteMap.set(origNorm, finalCanonicalId);
                                if (!isLabel) {
                                    idRewriteMap.set(origNorm, finalCanonicalId);
                                    const origIso = (0, isoCountries_1.extractTrailingCountryIso)(origNorm);
                                    const origBare = origIso ? (0, isoCountries_1.stripCountrySlug)(origNorm, origIso) : (0, isoCountries_1.stripCountrySlug)(origNorm);
                                    if (origBare) {
                                        targetRewriteMap.set(origBare, finalCanonicalId);
                                        idRewriteMap.set(origBare, finalCanonicalId);
                                    }
                                }
                            }
                        }
                        if (isLabel) {
                            labelIdRewriteMap.set((0, curatorService_1.normalizeArtistId)(entityObj.name), finalCanonicalId);
                        }
                        if (matchingSeedNorm) {
                            artistIdRewriteMap.set(matchingSeedNorm, finalCanonicalId);
                            idRewriteMap.set(matchingSeedNorm, finalCanonicalId);
                        }
                        entityObj.id = finalCanonicalId;
                        if (recDetailsEntry) {
                            recDetailsEntry[0] = finalCanonicalId; // update entry in-place for later logic
                        }
                    }
                    // Also ensure primary seeds are correctly mapped
                    for (const seed of artistList) {
                        const seedNorm = (0, curatorService_1.normalizeArtistId)(seed);
                        const canonicalSeedId = resolvedSeedNormMap.get(seedNorm) ?? seedNorm;
                        const finalCanonicalId = canonicalSeedId;
                        if (!artistIdRewriteMap.has(seedNorm)) {
                            artistIdRewriteMap.set(seedNorm, finalCanonicalId);
                        }
                        if (!idRewriteMap.has(seedNorm)) {
                            idRewriteMap.set(seedNorm, finalCanonicalId);
                        }
                        if (canonicalSeedId !== seedNorm && !artistIdRewriteMap.has(canonicalSeedId)) {
                            artistIdRewriteMap.set(canonicalSeedId, finalCanonicalId);
                        }
                        if (canonicalSeedId !== seedNorm && !idRewriteMap.has(canonicalSeedId)) {
                            idRewriteMap.set(canonicalSeedId, finalCanonicalId);
                        }
                    }
                    const preRewriteNodeTypeMap = new Map();
                    if (finalGraph.nodes) {
                        for (const node of finalGraph.nodes) {
                            if (node?.id) {
                                preRewriteNodeTypeMap.set(node.id, node.type || 'artist');
                                preRewriteNodeTypeMap.set((0, curatorService_1.normalizeArtistId)(node.id), node.type || 'artist');
                            }
                        }
                    }
                    // Apply Canonical ID Rewrite and Strict Deduplication to Graph Topology BEFORE Extraction
                    if (finalGraph.nodes) {
                        const uniqueNodesMap = new Map();
                        finalGraph.nodes.forEach((node) => {
                            const prevRawNodeId = node.id;
                            const isLabelNode = node.type === 'label';
                            const normId = isLabelNode ? (0, curatorService_1.normalizeLabelId)(node.id) : (0, curatorService_1.normalizeArtistId)(node.id);
                            const baseNormId = isLabelNode ? normId : (0, isoCountries_1.stripCountrySlug)(normId);
                            const nodeIso = isLabelNode ? null : (0, isoCountries_1.extractTrailingCountryIso)(normId);
                            const rewriteMapForNode = isLabelNode
                                ? labelIdRewriteMap
                                : (node.type === 'artist' || !node.type ? artistIdRewriteMap : idRewriteMap);
                            if (rewriteMapForNode.has(normId)) {
                                node.id = rewriteMapForNode.get(normId);
                            }
                            else if (isLabelNode && normId && normId !== node.id) {
                                node.id = normId;
                            }
                            else if (!isLabelNode && rewriteMapForNode.has(baseNormId)) {
                                const candidateRewrite = rewriteMapForNode.get(baseNormId);
                                if (!nodeIso || (0, isoCountries_1.areCountryIsosCompatible)(nodeIso, (0, isoCountries_1.extractTrailingCountryIso)(candidateRewrite))) {
                                    node.id = candidateRewrite;
                                }
                            }
                            // V47.18 (Gap 2 + Polish): Sync narrativeSnippet under the rewritten canonical node.id
                            // and delete the superseded pre-rewrite key (origNorm / prevRawNodeId) so no orphaned snippet key persists.
                            const rewrittenNormId = isLabelNode ? (0, curatorService_1.normalizeLabelId)(node.id) : (0, curatorService_1.normalizeArtistId)(node.id);
                            if (node.narrativeSnippet) {
                                sceneArtistSnippetsMap[node.id] = node.narrativeSnippet;
                                sceneArtistSnippetsMap[rewrittenNormId] = node.narrativeSnippet;
                            }
                            if (normId !== rewrittenNormId) {
                                delete sceneArtistSnippetsMap[normId];
                                if (prevRawNodeId !== node.id) {
                                    delete sceneArtistSnippetsMap[prevRawNodeId];
                                }
                            }
                            // Gate D: Overwrite node.origin ONLY when hydrated profile's origin satisfies Origin-Suffix Parity
                            const detailsStaged = stagedEntries.find((staged) => staged.isLabel === isLabelNode && staged.pair[0] === node.id);
                            const detailsEntry = detailsStaged?.pair;
                            const expectedIso = isLabelNode
                                ? null
                                : ((0, isoCountries_1.extractTrailingCountryIso)(node.id) || getSeedLock(node.id)?.countryIso || null);
                            if (detailsEntry && detailsEntry[1]?.details?.origin) {
                                const rawDetailsOrigin = String(detailsEntry[1].details.origin).trim();
                                const canonicalDetailsOrigin = (0, originNormalization_1.canonicalizeOriginString)(rawDetailsOrigin, expectedIso) || rawDetailsOrigin;
                                if (!expectedIso || (0, isoCountries_1.doesOriginMatchExpectedIso)(canonicalDetailsOrigin, expectedIso)) {
                                    node.origin = canonicalDetailsOrigin;
                                }
                                else {
                                    console.warn(`[Curation Backend] [Gate D] Blocked foreign homonym origin overwrite ("${detailsEntry[1].details.origin}") on node "${node.id}" (expected ISO: "${expectedIso}").`);
                                }
                            }
                            else if (node.origin && typeof node.origin === 'string') {
                                const canonicalExistingOrigin = (0, originNormalization_1.canonicalizeOriginString)(node.origin, expectedIso);
                                if (canonicalExistingOrigin) {
                                    node.origin = canonicalExistingOrigin;
                                }
                            }
                            if (!uniqueNodesMap.has(node.id)) {
                                uniqueNodesMap.set(node.id, node);
                            }
                        });
                        finalGraph.nodes = Array.from(uniqueNodesMap.values());
                    }
                    if (finalGraph.links) {
                        const uniqueLinksMap = new Map();
                        finalGraph.links.forEach((link) => {
                            const sId = typeof link.source === 'string' ? link.source : link.source.id;
                            const tId = typeof link.target === 'string' ? link.target : link.target.id;
                            const sType = preRewriteNodeTypeMap.get(sId) || preRewriteNodeTypeMap.get((0, curatorService_1.normalizeArtistId)(sId)) || 'artist';
                            const tType = preRewriteNodeTypeMap.get(tId) || preRewriteNodeTypeMap.get((0, curatorService_1.normalizeArtistId)(tId)) || 'artist';
                            const sIsLabel = sType === 'label';
                            const tIsLabel = tType === 'label';
                            const normS = sIsLabel ? (0, curatorService_1.normalizeLabelId)(sId) : (0, curatorService_1.normalizeArtistId)(sId);
                            const normT = tIsLabel ? (0, curatorService_1.normalizeLabelId)(tId) : (0, curatorService_1.normalizeArtistId)(tId);
                            const baseNormS = sIsLabel ? normS : (0, isoCountries_1.stripCountrySlug)(normS);
                            const baseNormT = tIsLabel ? normT : (0, isoCountries_1.stripCountrySlug)(normT);
                            const sRewriteMap = sIsLabel ? labelIdRewriteMap : artistIdRewriteMap;
                            const tRewriteMap = tIsLabel ? labelIdRewriteMap : artistIdRewriteMap;
                            let finalS = sId;
                            let finalT = tId;
                            const sIso = sIsLabel ? null : (0, isoCountries_1.extractTrailingCountryIso)(normS);
                            const tIso = tIsLabel ? null : (0, isoCountries_1.extractTrailingCountryIso)(normT);
                            if (sRewriteMap.has(normS)) {
                                finalS = sRewriteMap.get(normS);
                            }
                            else if (sIsLabel && normS && normS !== finalS) {
                                finalS = normS;
                            }
                            else if (!sIsLabel && sRewriteMap.has(baseNormS)) {
                                const candS = sRewriteMap.get(baseNormS);
                                if (!sIso || (0, isoCountries_1.areCountryIsosCompatible)(sIso, (0, isoCountries_1.extractTrailingCountryIso)(candS))) {
                                    finalS = candS;
                                }
                            }
                            if (tRewriteMap.has(normT)) {
                                finalT = tRewriteMap.get(normT);
                            }
                            else if (tIsLabel && normT && normT !== finalT) {
                                finalT = normT;
                            }
                            else if (!tIsLabel && tRewriteMap.has(baseNormT)) {
                                const candT = tRewriteMap.get(baseNormT);
                                if (!tIso || (0, isoCountries_1.areCountryIsosCompatible)(tIso, (0, isoCountries_1.extractTrailingCountryIso)(candT))) {
                                    finalT = candT;
                                }
                            }
                            if (typeof link.source === 'string')
                                link.source = finalS;
                            else
                                link.source.id = finalS;
                            if (typeof link.target === 'string')
                                link.target = finalT;
                            else
                                link.target.id = finalT;
                            if (finalS !== finalT) {
                                const linkKey = [finalS, finalT].sort().join('--');
                                if (!uniqueLinksMap.has(linkKey)) {
                                    uniqueLinksMap.set(linkKey, link);
                                }
                            }
                        });
                        finalGraph.links = Array.from(uniqueLinksMap.values());
                    }
                    // Safeguard #2: Post-Step-2 canonical ID remapping & excluded-ID alias re-check for context-aware Bridges
                    if (isContextAwareBridge && flankingBridgeContext) {
                        const bridgePostStep2 = remapAndPruneBridgeAfterStep2({
                            finalGraph,
                            bridgeCrossSceneLinks: pendingBridgeCrossSceneLinks,
                            artistIdRewriteMap,
                            labelIdRewriteMap,
                            excludedCanonicalIds: flankingBridgeContext.excludedCanonicalIds,
                            targetSceneId,
                        });
                        finalGraph.nodes = bridgePostStep2.finalGraph.nodes;
                        finalGraph.links = bridgePostStep2.finalGraph.links;
                        pendingBridgeCrossSceneLinks = bridgePostStep2.bridgeCrossSceneLinks;
                        if (bridgePostStep2.strippedPostStep2Ids.length > 0) {
                            console.log(`[Curation Backend] [Bridge Post-Step-2 Recheck] Stripped ${bridgePostStep2.strippedPostStep2Ids.length} alias duplicate(s): ${bridgePostStep2.strippedPostStep2Ids.join(', ')}`);
                        }
                        if (bridgePostStep2.remainingArtistCount === 0) {
                            isDirectConnectionBridge = true;
                            finalGraph.nodes = [];
                            finalGraph.links = [];
                            pendingBridgeCrossSceneLinks = [];
                            bridgeOutcomeHint =
                                flankingBridgeContext.existingSharedArtists.length > 0 &&
                                    bridgeOutcomeHint === 'direct_connection'
                                    ? 'direct_connection'
                                    : 'no_bridge';
                        }
                    }
                    // --- Step 4B: Deterministic Graph Enrichment & Pod Genre Affinity [Rule 39] ---
                    if (finalGraph.nodes && finalGraph.links) {
                        // Snapshot existing nodes to avoid concurrent modification issues during injection
                        const existingNodeMap = new Map();
                        finalGraph.nodes.forEach((n) => existingNodeMap.set(n.id, n));
                        // Set to track existing bidirectional links
                        const existingLinkSet = new Set();
                        finalGraph.links.forEach((l) => {
                            const s = typeof l.source === 'string' ? l.source : l.source.id;
                            const t = typeof l.target === 'string' ? l.target : l.target.id;
                            existingLinkSet.add(`${s}--${t}`);
                            existingLinkSet.add(`${t}--${s}`);
                        });
                        // Helper to determine if an endpoint is a country node or country slug
                        const isCountryEndpoint = (id) => {
                            const n = existingNodeMap.get(id);
                            if (n?.type === 'country')
                                return true;
                            return (0, isoCountries_1.isCanonicalCountrySlugOrCode)(id);
                        };
                        // Snapshot of all artist nodes before in-place node array growth
                        const artistNodesSnapshot = finalGraph.nodes.filter((n) => n.type === 'artist');
                        artistNodesSnapshot.forEach((node) => {
                            // Resolve metadata from stagedEntries (artist-only) or node properties
                            const detailsStaged = stagedEntries.find((staged) => !staged.isLabel && (staged.pair[0] === node.id || (0, isoCountries_1.isEntitySeedMatch)(node.id, staged.pair[0])));
                            const detailsEntry = detailsStaged?.pair;
                            const meta = detailsEntry?.[1]?.details || {};
                            const rawOrigin = node.origin || meta.origin;
                            // Gate D / Rule 40: Prioritize canonical ISO suffix on node.id across all 249 ISO countries (e.g. "klear-th" -> "th", "nasty-be" -> "be")
                            const suffixIso = typeof node.id === 'string' ? (0, isoCountries_1.extractTrailingCountryIso)(node.id) : null;
                            // 1. Country Reconciliation & Injection
                            if (suffixIso || rawOrigin) {
                                const canonSlug = suffixIso || (0, curatorService_1.extractCountrySlug)(rawOrigin);
                                if (canonSlug !== 'global') {
                                    const canonCountryName = isoCountries_1.ISO_TO_COUNTRY_NAME[canonSlug] || canonSlug;
                                    const canonCountryId = (0, curatorService_1.normalizeArtistId)(canonCountryName);
                                    // 1a. Reroute any links targeting non-canonical country endpoints
                                    let reroutedToCanon = false;
                                    finalGraph.links.forEach((link) => {
                                        const sId = typeof link.source === 'string' ? link.source : link.source.id;
                                        const tId = typeof link.target === 'string' ? link.target : link.target.id;
                                        const otherId = sId === node.id ? tId : (tId === node.id ? sId : null);
                                        if (otherId && isCountryEndpoint(otherId) && otherId !== canonCountryId) {
                                            if (sId === node.id) {
                                                if (typeof link.target === 'string')
                                                    link.target = canonCountryId;
                                                else
                                                    link.target.id = canonCountryId;
                                            }
                                            else {
                                                if (typeof link.source === 'string')
                                                    link.source = canonCountryId;
                                                else
                                                    link.source.id = canonCountryId;
                                            }
                                            reroutedToCanon = true;
                                            console.log(`[Curation Backend] Step 4B: Rerouted country link for "${node.id}" from "${otherId}" to canonical "${canonCountryId}"`);
                                        }
                                    });
                                    // 1b. Instantiate canonical country node if missing (and stamp baseline origin metadata)
                                    if (!existingNodeMap.has(canonCountryId)) {
                                        const newCountryNode = {
                                            id: canonCountryId,
                                            type: 'country',
                                            label: canonCountryName,
                                            origin: canonCountryName,
                                            originGranularity: 'country',
                                            countryIso: canonSlug,
                                            countryName: canonCountryName,
                                            group: 6
                                        };
                                        finalGraph.nodes.push(newCountryNode);
                                        existingNodeMap.set(canonCountryId, newCountryNode);
                                        console.log(`[Curation Backend] Step 4B: Injected missing canonical country node "${canonCountryId}" for artist "${node.id}"`);
                                    }
                                    else {
                                        const existingCountryNode = existingNodeMap.get(canonCountryId);
                                        if (existingCountryNode && existingCountryNode.type === 'country' && !(0, originNormalization_1.isCityOriginNode)(existingCountryNode)) {
                                            existingCountryNode.label = canonCountryName;
                                            existingCountryNode.origin = canonCountryName;
                                            existingCountryNode.originGranularity = 'country';
                                            existingCountryNode.countryIso = canonSlug;
                                            existingCountryNode.countryName = canonCountryName;
                                        }
                                    }
                                    // 1c. If rerouted, ensure existingLinkSet has the updated link key
                                    if (reroutedToCanon) {
                                        existingLinkSet.add(`${node.id}--${canonCountryId}`);
                                        existingLinkSet.add(`${canonCountryId}--${node.id}`);
                                    }
                                    // 1d. Inject country link if missing
                                    const hasCanonCountryLink = existingLinkSet.has(`${node.id}--${canonCountryId}`) ||
                                        finalGraph.links.some((l) => {
                                            const s = typeof l.source === 'string' ? l.source : l.source.id;
                                            const t = typeof l.target === 'string' ? l.target : l.target.id;
                                            return (s === node.id && t === canonCountryId) || (s === canonCountryId && t === node.id);
                                        });
                                    if (!hasCanonCountryLink) {
                                        finalGraph.links.push({
                                            source: node.id,
                                            target: canonCountryId,
                                            value: 1,
                                            weight: 0.2,
                                            forwardContext: `Formed in ${canonCountryName}`,
                                            inverseContext: `Home country of ${node.label || node.id}`
                                        });
                                        existingLinkSet.add(`${node.id}--${canonCountryId}`);
                                        existingLinkSet.add(`${canonCountryId}--${node.id}`);
                                        console.log(`[Curation Backend] Step 4B: Injected missing country link: "${node.id}" -> "${canonCountryId}" (weight: 0.2)`);
                                    }
                                }
                            }
                            // 2. Founded Year Injection
                            const parsedFounded = (0, genreNormalization_1.parseHistoricalFoundedYear)(meta.founded);
                            if (parsedFounded !== undefined) {
                                const foundedYear = String(parsedFounded);
                                const foundedNodeId = foundedYear;
                                // Instantiate founded node if missing
                                if (!existingNodeMap.has(foundedNodeId)) {
                                    const newFoundedNode = {
                                        id: foundedNodeId,
                                        type: 'founded',
                                        label: foundedYear,
                                        group: 7
                                    };
                                    finalGraph.nodes.push(newFoundedNode);
                                    existingNodeMap.set(foundedNodeId, newFoundedNode);
                                    console.log(`[Curation Backend] Step 4B: Injected missing founded node "${foundedNodeId}"`);
                                }
                                // Check if artist is already linked to ANY founded node
                                const hasFoundedLink = finalGraph.links.some((l) => {
                                    const s = typeof l.source === 'string' ? l.source : l.source.id;
                                    const t = typeof l.target === 'string' ? l.target : l.target.id;
                                    const otherId = s === node.id ? t : (t === node.id ? s : null);
                                    if (!otherId)
                                        return false;
                                    const otherNode = existingNodeMap.get(otherId);
                                    return otherNode?.type === 'founded' || /^\d{4}$/.test(otherId);
                                });
                                if (!hasFoundedLink) {
                                    finalGraph.links.push({
                                        source: node.id,
                                        target: foundedNodeId,
                                        value: 1,
                                        weight: 0.1,
                                        forwardContext: `Founded in ${foundedYear}`,
                                        inverseContext: `Formation year of ${node.label || node.id}`
                                    });
                                    existingLinkSet.add(`${node.id}--${foundedNodeId}`);
                                    existingLinkSet.add(`${foundedNodeId}--${node.id}`);
                                    console.log(`[Curation Backend] Step 4B: Injected missing founded link: "${node.id}" -> "${foundedNodeId}" (weight: 0.1)`);
                                }
                            }
                            // 3. Contextual Pod Genre Matching (2-Tier)
                            const hasGenreLink = finalGraph.links.some((l) => {
                                const s = typeof l.source === 'string' ? l.source : l.source.id;
                                const t = typeof l.target === 'string' ? l.target : l.target.id;
                                const otherId = s === node.id ? t : (t === node.id ? s : null);
                                if (!otherId)
                                    return false;
                                const otherNode = existingNodeMap.get(otherId);
                                return otherNode?.type === 'genre';
                            });
                            if (!hasGenreLink && meta.genre) {
                                // Find existing genre nodes belonging to the same pod group
                                const podGenreNodes = Array.from(existingNodeMap.values()).filter((n) => n.type === 'genre' && (node.group === undefined || n.group === node.group));
                                const { matchedExistingNode: targetGenreNode, canonicalGenreId: newGenreId, formattedGenreLabel, } = resolveStep4BGenreTarget({
                                    rawGenreStr: String(meta.genre),
                                    podGenreNodes,
                                    isContextAwareBridge,
                                });
                                if (targetGenreNode) {
                                    // Wire to existing pod genre
                                    finalGraph.links.push({
                                        source: node.id,
                                        target: targetGenreNode.id,
                                        value: 1,
                                        weight: 0.8,
                                        forwardContext: `Performs ${targetGenreNode.label || targetGenreNode.id}`,
                                        inverseContext: `Key sub-genre representing ${node.label || node.id}`
                                    });
                                    existingLinkSet.add(`${node.id}--${targetGenreNode.id}`);
                                    existingLinkSet.add(`${targetGenreNode.id}--${node.id}`);
                                    console.log(`[Curation Backend] Step 4B: Pod Genre Affinity wired "${node.id}" to existing genre "${targetGenreNode.id}" (weight: 0.8)`);
                                }
                                else {
                                    // Tier 2: Scene Divergence - mint new canonical genre node for this pod ([Law 49])
                                    if (!existingNodeMap.has(newGenreId)) {
                                        const newGenreNode = {
                                            id: newGenreId,
                                            type: 'genre',
                                            label: formattedGenreLabel,
                                            group: node.group || 1
                                        };
                                        finalGraph.nodes.push(newGenreNode);
                                        existingNodeMap.set(newGenreId, newGenreNode);
                                        console.log(`[Curation Backend] Step 4B: Minted divergent genre node "${newGenreId}" for pod group ${node.group}`);
                                    }
                                    finalGraph.links.push({
                                        source: node.id,
                                        target: newGenreId,
                                        value: 1,
                                        weight: 0.8,
                                        forwardContext: `Performs ${formattedGenreLabel}`,
                                        inverseContext: `Genre of ${node.label || node.id}`
                                    });
                                    existingLinkSet.add(`${node.id}--${newGenreId}`);
                                    existingLinkSet.add(`${newGenreId}--${node.id}`);
                                    console.log(`[Curation Backend] Step 4B: Injected divergent genre link: "${node.id}" -> "${newGenreId}" (weight: 0.8)`);
                                }
                            }
                        });
                        // 4. Deterministic Multi-Label Edge Reconciliation (Strict Zero-New-Nodes Contract, $0 AI cost)
                        const step4bSiblingScenes = existingProjectScenes.filter((s) => (s.sceneId || s.id) !== targetSceneId);
                        const step4bSiblingLabelEdges = (0, labelNormalization_1.extractSiblingSceneLabelEdges)(step4bSiblingScenes);
                        const step4bLabelReconcile = (0, labelNormalization_1.reconcileSceneLabelLinks)({
                            nodes: finalGraph.nodes,
                            links: finalGraph.links,
                            siblingSceneLabelEdges: step4bSiblingLabelEdges,
                            detailsLookup: (id, isLabel) => {
                                const targetNorm = isLabel ? (0, curatorService_1.normalizeLabelId)(id) : (0, curatorService_1.normalizeArtistId)(id);
                                const stagedHit = stagedEntries.find((staged) => {
                                    if (staged.isLabel !== isLabel)
                                        return false;
                                    const pairKey = staged.pair[0];
                                    return (pairKey === id ||
                                        (isLabel
                                            ? (0, curatorService_1.normalizeLabelId)(pairKey) === targetNorm
                                            : (0, isoCountries_1.isEntitySeedMatch)(targetNorm, pairKey)));
                                });
                                if (stagedHit?.pair?.[1])
                                    return stagedHit.pair[1];
                                const typedMap = isLabel ? existingLabelDetailsMap : existingArtistDetailsMap;
                                return typedMap.get(id) || (targetNorm ? typedMap.get(targetNorm) : undefined);
                            },
                        });
                        if (step4bLabelReconcile.addedCount > 0) {
                            console.log(`[Curation Backend] Step 4B: Reconciled ${step4bLabelReconcile.addedCount} missing artist<->label edge(s) against existing scene Label nodes (zero new nodes).`);
                        }
                        // --- Step 4B Level 2 Post-Hydration Boundary Audit (Architecture V30 / Rule 41) ---
                        if ((0, cacheQualification_1.hasActiveTier2Filters)(inputPayload.filters) && inputPayload.filters) {
                            const activeFilters = inputPayload.filters;
                            const includeSlugs = new Set((activeFilters.includeOrigins || []).map((o) => (0, curatorService_1.extractCountrySlug)(o)).filter((s) => s && s !== 'global'));
                            const excludeSlugs = new Set((activeFilters.excludeOrigins || []).map((o) => (0, curatorService_1.extractCountrySlug)(o)).filter((s) => s && s !== 'global'));
                            const protectedSeeds = new Set(seedNorms);
                            for (const sNorm of seedNorms) {
                                if (resolvedSeedNormMap.has(sNorm))
                                    protectedSeeds.add(resolvedSeedNormMap.get(sNorm));
                            }
                            const isProtectedSeed = (nodeId) => {
                                if (protectedSeeds.has(nodeId))
                                    return true;
                                return seedNorms.some((s) => (0, isoCountries_1.isEntitySeedMatch)(s, nodeId));
                            };
                            const level2Violators = new Set();
                            for (const node of finalGraph.nodes) {
                                if (node.type !== 'artist' || isProtectedSeed(node.id))
                                    continue;
                                const detailsStaged = stagedEntries.find((staged) => !staged.isLabel && (staged.pair[0] === node.id || (0, isoCountries_1.isEntitySeedMatch)(node.id, staged.pair[0])));
                                const detailsEntry = detailsStaged?.pair;
                                const meta = detailsEntry?.[1]?.details || {};
                                // Check hydrated founded year only if explicitly present in hydrated detailsEntry (avoid pruning unhydrated nodes)
                                const foundedYear = (0, genreNormalization_1.parseHistoricalFoundedYear)(meta.founded);
                                if (foundedYear !== undefined) {
                                    if (activeFilters.foundedAfter && foundedYear < Number(activeFilters.foundedAfter)) {
                                        level2Violators.add(node.id);
                                    }
                                    if (activeFilters.foundedBefore && foundedYear > Number(activeFilters.foundedBefore)) {
                                        level2Violators.add(node.id);
                                    }
                                }
                                // Check hydrated origin only if explicitly present in hydrated detailsEntry
                                if (meta.origin) {
                                    const canonSlug = (0, curatorService_1.extractCountrySlug)(meta.origin);
                                    if (canonSlug && canonSlug !== 'global') {
                                        if (includeSlugs.size > 0 && !includeSlugs.has(canonSlug)) {
                                            level2Violators.add(node.id);
                                        }
                                        if (excludeSlugs.size > 0 && excludeSlugs.has(canonSlug)) {
                                            level2Violators.add(node.id);
                                        }
                                    }
                                }
                            }
                            if (level2Violators.size > 0) {
                                const nonSeedArtists = finalGraph.nodes.filter((n) => n.type === 'artist' && !isProtectedSeed(n.id));
                                // Only prune if at least 1 non-seed artist remains to preserve topological integrity
                                if (nonSeedArtists.length - level2Violators.size >= 1) {
                                    console.log(`[Curation Backend] Step 4B Level 2 Audit: Pruning ${level2Violators.size} post-hydration boundary violator(s):`, Array.from(level2Violators));
                                    finalGraph.nodes = finalGraph.nodes.filter((n) => !level2Violators.has(n.id));
                                    finalGraph.links = finalGraph.links.filter((l) => {
                                        const sId = typeof l.source === 'string' ? l.source : l.source.id;
                                        const tId = typeof l.target === 'string' ? l.target : l.target.id;
                                        return !level2Violators.has(sId) && !level2Violators.has(tId);
                                    });
                                }
                            }
                        }
                    }
                    // --- Degree-0 Cleanup Phase ---
                    if (finalGraph.nodes && finalGraph.links) {
                        const protectedSeedIds = new Set();
                        for (const seedNorm of seedNorms) {
                            protectedSeedIds.add(seedNorm);
                            if (resolvedSeedNormMap.has(seedNorm)) {
                                protectedSeedIds.add(resolvedSeedNormMap.get(seedNorm));
                            }
                        }
                        const cleanedGraph = canonicalizeAndPruneSceneGraph(finalGraph, protectedSeedIds);
                        finalGraph.nodes = cleanedGraph.nodes;
                        finalGraph.links = cleanedGraph.links;
                        if (cleanedGraph.prunedNodesCount > 0) {
                            console.log(`[Curation Backend] Degree-0 Cleanup Phase: Pruned ${cleanedGraph.prunedNodesCount} orphaned ghost node(s).`);
                        }
                        if (cleanedGraph.prunedLinksCount > 0) {
                            console.log(`[Curation Backend] Degree-0 Cleanup Phase: Pruned ${cleanedGraph.prunedLinksCount} phantom edge(s).`);
                        }
                    }
                    // --- Step 4D: Tier 1 /genres/{genreId} Batched Hydration (V48.0 / Law 49) ---
                    // Non-fatal: canonicalizes surviving genre nodes, reads global /genres/{id} in a single batch,
                    // hydrates cold or 365d soft-expired genres in one 3.6 Flash (low) call, persists to /genres/{id}
                    // preserving immutable createdAt, and stamps narrativeSnippet directly onto finalGraph.nodes.
                    if (Array.isArray(finalGraph.nodes) && finalGraph.nodes.length > 0) {
                        try {
                            const genreIdRemap = new Map();
                            const dedupedByCanonGenre = new Map();
                            const nonGenreNodes = [];
                            for (const n of finalGraph.nodes) {
                                if (n?.type !== 'genre') {
                                    nonGenreNodes.push(n);
                                    continue;
                                }
                                const canonGenreId = (0, genreNormalization_1.normalizeGenreId)(n.label || n.id) || (0, curatorService_1.normalizeArtistId)(n.id);
                                if (!canonGenreId) {
                                    nonGenreNodes.push(n);
                                    continue;
                                }
                                const displayLabel = (0, genreNormalization_1.formatGenreDisplayLabel)(n.label || n.id, canonGenreId);
                                if (n.id !== canonGenreId) {
                                    genreIdRemap.set(String(n.id), canonGenreId);
                                }
                                n.id = canonGenreId;
                                n.label = displayLabel;
                                if (!dedupedByCanonGenre.has(canonGenreId)) {
                                    dedupedByCanonGenre.set(canonGenreId, n);
                                }
                                else {
                                    const existing = dedupedByCanonGenre.get(canonGenreId);
                                    if (!existing.narrativeSnippet && n.narrativeSnippet) {
                                        existing.narrativeSnippet = n.narrativeSnippet;
                                    }
                                }
                            }
                            if (genreIdRemap.size > 0 && Array.isArray(finalGraph.links)) {
                                const seenAfterRemap = new Set();
                                const remappedLinks = [];
                                for (const l of finalGraph.links) {
                                    const rawS = typeof l.source === 'string' ? l.source : l.source?.id;
                                    const rawT = typeof l.target === 'string' ? l.target : l.target?.id;
                                    const nextS = genreIdRemap.get(String(rawS)) || String(rawS);
                                    const nextT = genreIdRemap.get(String(rawT)) || String(rawT);
                                    if (!nextS || !nextT || nextS === nextT)
                                        continue;
                                    const pairKey = [nextS, nextT].sort().join('--');
                                    if (seenAfterRemap.has(pairKey))
                                        continue;
                                    seenAfterRemap.add(pairKey);
                                    l.source = nextS;
                                    l.target = nextT;
                                    remappedLinks.push(l);
                                }
                                finalGraph.links = remappedLinks;
                            }
                            const survivingGenreNodes = Array.from(dedupedByCanonGenre.values());
                            finalGraph.nodes = [...nonGenreNodes, ...survivingGenreNodes];
                            if (survivingGenreNodes.length > 0) {
                                const genreRefs = survivingGenreNodes.map((g) => db.collection('genres').doc(g.id));
                                const genreSnaps = await db.getAll(...genreRefs);
                                const resolvedGenreDescriptions = new Map();
                                const coldGenresToHydrate = [];
                                genreSnaps.forEach((snap, idx) => {
                                    const gNode = survivingGenreNodes[idx];
                                    const gId = String(gNode.id);
                                    const gName = String(gNode.label || (0, genreNormalization_1.formatGenreDisplayLabel)(gId, gId));
                                    if (snap.exists) {
                                        const docData = snap.data() || {};
                                        const cleanCachedDesc = (0, genreNormalization_1.sanitizeGenreDescription)(docData.description);
                                        const softExpired = (0, genreNormalization_1.isGenreDocSoftExpired)(docData);
                                        if (cleanCachedDesc && !softExpired) {
                                            resolvedGenreDescriptions.set(gId, cleanCachedDesc);
                                            return;
                                        }
                                        // Keep stale description as safety fallback if batch refresh fails
                                        if (cleanCachedDesc) {
                                            resolvedGenreDescriptions.set(gId, cleanCachedDesc);
                                        }
                                        coldGenresToHydrate.push({ genreId: gId, name: gName, hadExistingDoc: true });
                                    }
                                    else {
                                        coldGenresToHydrate.push({ genreId: gId, name: gName, hadExistingDoc: false });
                                    }
                                });
                                const warmHits = survivingGenreNodes.length - coldGenresToHydrate.length;
                                console.log(`[Curation Backend] Step 4D (/genres): ${survivingGenreNodes.length} genre(s) (${warmHits} warm cache hits, ${coldGenresToHydrate.length} cold/expired).`);
                                if (coldGenresToHydrate.length > 0) {
                                    const hydratedMap = await (0, curatorService_1.hydrateGenresBatchBackend)(coldGenresToHydrate.map(g => ({ genreId: g.genreId, name: g.name })), usageCollector);
                                    if (hydratedMap.size > 0) {
                                        const genreBatch = db.batch();
                                        let writeCount = 0;
                                        for (const reqItem of coldGenresToHydrate) {
                                            const hydrated = hydratedMap.get(reqItem.genreId);
                                            if (!hydrated || !hydrated.description)
                                                continue;
                                            resolvedGenreDescriptions.set(reqItem.genreId, hydrated.description);
                                            const docRef = db.collection('genres').doc(reqItem.genreId);
                                            if (reqItem.hadExistingDoc) {
                                                // Preserve immutable createdAt on 365d soft-expired refresh ([Rule 28], [Law 49])
                                                genreBatch.set(docRef, {
                                                    genreId: reqItem.genreId,
                                                    name: hydrated.name,
                                                    description: hydrated.description,
                                                    schemaVersion: 48,
                                                    updatedAt: firestore_2.FieldValue.serverTimestamp(),
                                                }, { merge: true });
                                            }
                                            else {
                                                genreBatch.set(docRef, {
                                                    genreId: reqItem.genreId,
                                                    name: hydrated.name,
                                                    description: hydrated.description,
                                                    schemaVersion: 48,
                                                    createdAt: firestore_2.FieldValue.serverTimestamp(),
                                                    updatedAt: firestore_2.FieldValue.serverTimestamp(),
                                                });
                                            }
                                            writeCount++;
                                        }
                                        if (writeCount > 0) {
                                            await genreBatch.commit();
                                            console.log(`[Curation Backend] Step 4D (/genres): Persisted ${writeCount} genre definition(s) to Tier 1 /genres.`);
                                        }
                                    }
                                }
                                // Stamp resolved descriptions directly onto finalGraph.nodes so Direct Hits & /z/:id require 0 extra reads
                                for (const gNode of survivingGenreNodes) {
                                    const desc = resolvedGenreDescriptions.get(String(gNode.id));
                                    if (desc) {
                                        gNode.narrativeSnippet = desc;
                                    }
                                }
                            }
                        }
                        catch (genreHydrationErr) {
                            console.warn(`[Curation Backend] Step 4D (/genres) non-fatal degradation: ${genreHydrationErr?.message || genreHydrationErr}`);
                        }
                    }
                    // --- Discovery Ledger Telemetry: Compute anchorResolution (Architecture V30.3 / Rule 41) ---
                    {
                        const activeFilters = inputPayload.filters;
                        const tier2Active = (0, cacheQualification_1.hasActiveTier2Filters)(activeFilters);
                        const tier3Active = (0, cacheQualification_1.hasActiveTier3Filters)(activeFilters);
                        if (!tier2Active && !tier3Active) {
                            resolvedAnchorResolution = "Tier 1 Only";
                        }
                        else if (tier2Active && !tier3Active) {
                            resolvedAnchorResolution = "Tier 1 + Tier 2 Applied";
                        }
                        else {
                            const hasRequestedGenres = Boolean(activeFilters?.includeGenres && activeFilters.includeGenres.length > 0);
                            const hasRequestedLabels = Boolean(activeFilters?.anchorLabels && activeFilters.anchorLabels.length > 0);
                            let genreSurvived = true;
                            if (hasRequestedGenres && activeFilters?.includeGenres) {
                                const reqGenres = activeFilters.includeGenres.map((g) => g.trim().toLowerCase()).filter(Boolean);
                                genreSurvived = (finalGraph.nodes || []).some((n) => {
                                    if (n.type !== 'genre')
                                        return false;
                                    const gLabel = String(n.label || n.id || '').toLowerCase();
                                    const gCanon = (0, genreNormalization_1.normalizeGenreId)(n.label || n.id || '');
                                    return reqGenres.some((rg) => {
                                        const rgCanon = (0, genreNormalization_1.normalizeGenreId)(rg);
                                        return gLabel.includes(rg) || rg.includes(gLabel) || (gCanon && rgCanon && gCanon === rgCanon);
                                    });
                                });
                            }
                            let labelSurvived = true;
                            if (hasRequestedLabels && activeFilters?.anchorLabels) {
                                const reqLabelIds = activeFilters.anchorLabels.map((l) => (0, curatorService_1.normalizeLabelId)(l)).filter(Boolean);
                                labelSurvived = (finalGraph.nodes || []).some((n) => {
                                    if (n.type !== 'label')
                                        return false;
                                    const nNorm = (0, curatorService_1.normalizeLabelId)(n.label || n.id || '');
                                    return reqLabelIds.includes(nNorm);
                                });
                            }
                            if (genreSurvived && labelSurvived) {
                                resolvedAnchorResolution = tier2Active
                                    ? "Tier 1 + Tier 2 + Tier 3 (Full Parity)"
                                    : "Tier 1 + Tier 3 Applied";
                            }
                            else if (hasRequestedGenres && hasRequestedLabels && genreSurvived && !labelSurvived) {
                                resolvedAnchorResolution = tier2Active
                                    ? "Tier 1 + Tier 2 + Tier 3 (Genre Applied; Label Bypassed — Narrative Gravity Only)"
                                    : "Tier 1 + Tier 3 (Genre Applied; Label Bypassed — Narrative Gravity Only)";
                            }
                            else if (hasRequestedGenres && hasRequestedLabels && !genreSurvived && labelSurvived) {
                                resolvedAnchorResolution = tier2Active
                                    ? "Tier 1 + Tier 2 + Tier 3 (Label Applied; Genre Bypassed — Narrative Gravity Only)"
                                    : "Tier 1 + Tier 3 (Label Applied; Genre Bypassed — Narrative Gravity Only)";
                            }
                            else {
                                resolvedAnchorResolution = tier2Active
                                    ? "Tier 1 + Tier 2 Applied (Tier 3 bypassed due to boundary conflict)"
                                    : "Tier 1 Only (Tier 3 bypassed)";
                            }
                        }
                        console.log(`[Curation Backend] Discovery Ledger Telemetry -> anchorResolution: "${resolvedAnchorResolution}"`);
                    }
                    // ── Step 4C: Deterministic Metadata Edge Weight Lock & Artist-Only Box 5 Calibration ─────────
                    if (finalGraph.nodes && finalGraph.links && finalGraph.links.length > 0) {
                        const nodeById = new Map(finalGraph.nodes.map((n) => [n.id, n]));
                        const canonicalSeedIdsForBox5 = resolvedSeedArray.map((s) => s.id).filter(Boolean);
                        // 1. Ensure 100% of artist nodes are reachable from a scene seed over artist<->artist links
                        //    so sub-islands (e.g. static-x -- disturbed -- drowning-pool) never float detached.
                        const artistNodesList = finalGraph.nodes.filter((n) => (n.type || 'artist') === 'artist');
                        const seedArtistNodesRaw = artistNodesList.filter((n) => canonicalSeedIdsForBox5.includes(n.id) ||
                            seedNorms.some((s) => (0, isoCountries_1.isEntitySeedMatch)(s, n.id)));
                        const seedArtistNodes = seedArtistNodesRaw.length > 0
                            ? seedArtistNodesRaw
                            : isContextAwareBridge && artistNodesList.length > 0
                                ? (() => {
                                    const deg = new Map();
                                    finalGraph.links.forEach((l) => {
                                        const sId = typeof l.source === 'string' ? l.source : l.source?.id;
                                        const tId = typeof l.target === 'string' ? l.target : l.target?.id;
                                        if (sId)
                                            deg.set(sId, (deg.get(sId) || 0) + 1);
                                        if (tId)
                                            deg.set(tId, (deg.get(tId) || 0) + 1);
                                    });
                                    const best = [...artistNodesList].sort((a, b) => (deg.get(b.id) || 0) - (deg.get(a.id) || 0))[0];
                                    return best ? [best] : [];
                                })()
                                : [];
                        if (seedArtistNodes.length > 0 && artistNodesList.length > seedArtistNodes.length) {
                            const aaAdj = new Map();
                            artistNodesList.forEach((n) => aaAdj.set(n.id, new Set()));
                            finalGraph.links.forEach((l) => {
                                const sId = typeof l.source === 'string' ? l.source : l.source?.id;
                                const tId = typeof l.target === 'string' ? l.target : l.target?.id;
                                if (aaAdj.has(sId) && aaAdj.has(tId) && sId !== tId) {
                                    aaAdj.get(sId).add(tId);
                                    aaAdj.get(tId).add(sId);
                                }
                            });
                            const reachableFromSeeds = new Set();
                            const bfsQueue = [];
                            seedArtistNodes.forEach((sn) => {
                                reachableFromSeeds.add(sn.id);
                                bfsQueue.push(sn.id);
                            });
                            while (bfsQueue.length > 0) {
                                const curr = bfsQueue.shift();
                                for (const nb of aaAdj.get(curr) || []) {
                                    if (!reachableFromSeeds.has(nb)) {
                                        reachableFromSeeds.add(nb);
                                        bfsQueue.push(nb);
                                    }
                                }
                            }
                            // Stitch any unreachable artist component to the primary seed via its highest-degree artist
                            const unvisited = artistNodesList.filter((n) => !reachableFromSeeds.has(n.id));
                            const visitedIslands = new Set();
                            for (const startNode of unvisited) {
                                if (visitedIslands.has(startNode.id))
                                    continue;
                                const comp = [];
                                const q = [startNode.id];
                                visitedIslands.add(startNode.id);
                                while (q.length > 0) {
                                    const c = q.shift();
                                    comp.push(c);
                                    for (const nb of aaAdj.get(c) || []) {
                                        if (!visitedIslands.has(nb) && !reachableFromSeeds.has(nb)) {
                                            visitedIslands.add(nb);
                                            q.push(nb);
                                        }
                                    }
                                }
                                comp.sort((a, b) => (aaAdj.get(b)?.size || 0) - (aaAdj.get(a)?.size || 0));
                                const bridgeRepId = comp[0];
                                const anchorSeedId = seedArtistNodes[0].id;
                                if (bridgeRepId && anchorSeedId && bridgeRepId !== anchorSeedId) {
                                    finalGraph.links.push({
                                        source: anchorSeedId,
                                        target: bridgeRepId,
                                        value: 1,
                                        weight: 0.3,
                                        forwardContext: isContextAwareBridge
                                            ? "connects across the crossover corridor with"
                                            : "shared era and broader scene lineage with",
                                        inverseContext: isContextAwareBridge
                                            ? "connects across the crossover corridor with"
                                            : "shared era and broader scene lineage with",
                                    });
                                    console.log(`[Curation Backend] Step 4C: Stitched disconnected artist component (${comp.join(', ')}) via "${anchorSeedId}" -> "${bridgeRepId}"`);
                                }
                            }
                        }
                        // 2. Lock clean deterministic weights on all metadata & label links ([Rule 39]):
                        //    0.2 Country, 0.1 Founded, 0.8 Genre, 0.7 Label
                        const artistToArtistLinksInput = [];
                        finalGraph.links.forEach((link) => {
                            const sId = typeof link.source === 'string' ? link.source : link.source?.id;
                            const tId = typeof link.target === 'string' ? link.target : link.target?.id;
                            const sNode = nodeById.get(sId);
                            const tNode = nodeById.get(tId);
                            const sType = sNode?.type || 'artist';
                            const tType = tNode?.type || 'artist';
                            if (sType === 'artist' && tType === 'artist') {
                                artistToArtistLinksInput.push({
                                    source: sId,
                                    target: tId,
                                    forwardContext: link.forwardContext || link.context || '',
                                });
                            }
                            else {
                                const metaType = sType !== 'artist' ? sType : tType;
                                if (metaType === 'country')
                                    link.weight = 0.2;
                                else if (metaType === 'founded')
                                    link.weight = 0.1;
                                else if (metaType === 'genre')
                                    link.weight = 0.8;
                                else if (metaType === 'label')
                                    link.weight = 0.7;
                                else if (link.weight === undefined)
                                    link.weight = 0.5;
                            }
                        });
                        // 3. Column 3, Box 5: Evaluate ONLY artist<->artist links via Gemini 3.6 Flash
                        if (artistToArtistLinksInput.length > 0 && process.env.GEMINI_API_KEY) {
                            console.log(`[Curation Backend] Executing Final Node Positioning (Box 5) using Flash for ${artistToArtistLinksInput.length} artist-to-artist links (skipped ${finalGraph.links.length - artistToArtistLinksInput.length} metadata links)...`);
                            const weightedLinks = await (0, curatorService_1.generateSemanticLinkWeights)(process.env.GEMINI_API_KEY, detailsCacheEntries, artistToArtistLinksInput, {
                                push: (model, usage) => {
                                    if (!collectedTokens[model])
                                        collectedTokens[model] = { prompt: 0, candidates: 0, total: 0 };
                                    collectedTokens[model].prompt += usage.promptTokenCount || 0;
                                    collectedTokens[model].candidates += usage.candidatesTokenCount || 0;
                                    collectedTokens[model].total += usage.totalTokenCount || 0;
                                }
                            }, canonicalSeedIdsForBox5);
                            if (weightedLinks && weightedLinks.length > 0) {
                                const weightMap = new Map();
                                weightedLinks.forEach((wl) => {
                                    if (wl?.source && wl?.target && typeof wl.weight === 'number') {
                                        const linkKey = [wl.source, wl.target].sort().join('--');
                                        weightMap.set(linkKey, Math.max(0.1, Math.min(1.0, Math.round(wl.weight * 100) / 100)));
                                    }
                                });
                                finalGraph.links.forEach((link) => {
                                    const sId = typeof link.source === 'string' ? link.source : link.source.id;
                                    const tId = typeof link.target === 'string' ? link.target : link.target.id;
                                    const sType = nodeById.get(sId)?.type || 'artist';
                                    const tType = nodeById.get(tId)?.type || 'artist';
                                    if (sType !== 'artist' || tType !== 'artist')
                                        return;
                                    const linkKey = [sId, tId].sort().join('--');
                                    if (weightMap.has(linkKey)) {
                                        link.weight = weightMap.get(linkKey);
                                    }
                                    else if (link.weight === undefined) {
                                        link.weight = 0.5;
                                    }
                                });
                                console.log(`[Curation Backend] Applied calibrated semantic weights to ${weightMap.size}/${artistToArtistLinksInput.length} artist-to-artist links.`);
                            }
                            else {
                                finalGraph.links.forEach((link) => {
                                    if (link.weight === undefined)
                                        link.weight = 0.5;
                                });
                                console.warn(`[Curation Backend] Box 5 weight generation returned empty. Applied fallback weight (0.5) to unscored artist links.`);
                            }
                        }
                        else {
                            finalGraph.links.forEach((link) => {
                                if (link.weight === undefined)
                                    link.weight = 0.5;
                            });
                        }
                    }
                    // ── Step 5: Root Breakdown Write-Back to Seed Artist Docs (Atomic Self-Heal) ────────────────
                    // Per the Unified Canvas Architecture (Column 3, Step 5), Single-Seed jobs persist
                    // the Root Breakdown to the seed artist's Firestore doc so that future cache hits
                    // serve the full 3.1 Pro narrative without re-generating it.
                    // This step uses an atomic transaction to detect and heal legacy split-brain orphans.
                    if (!isComplexGeneration) {
                        for (const seedName of artistList) {
                            const seedNorm = (0, curatorService_1.normalizeArtistId)(seedName);
                            const canonicalSeedId = resolvedSeedNormMap.get(seedNorm) ?? seedNorm;
                            const canonicalSeedIso = (0, isoCountries_1.extractTrailingCountryIso)(canonicalSeedId);
                            const stagedSeed = stagedEntries.find((staged) => !staged.isLabel &&
                                (staged.pair[0] === canonicalSeedId ||
                                    staged.pair[0] === seedNorm ||
                                    (0, isoCountries_1.isEntitySeedMatch)(seedNorm, staged.pair[0])));
                            const stagedSeedDetails = stagedSeed?.pair?.[1];
                            let seedPassesWriteGate = Boolean(stagedSeedDetails &&
                                (stagedSeedDetails._isReadOnly || (0, cacheQualification_1.isCatalogVerifiedArtist)(stagedSeedDetails)));
                            if (seedPassesWriteGate && stagedSeedDetails && !stagedSeedDetails._isReadOnly) {
                                try {
                                    validateArtistDetailsSchema(canonicalSeedId, normalizeDetailsForWrite(stagedSeedDetails), canonicalSeedIso);
                                }
                                catch {
                                    seedPassesWriteGate = false;
                                }
                            }
                            if (!seedPassesWriteGate) {
                                console.warn(`[Self-Heal] Write Gate BLOCK: Skipping Tier 1 seed write-back for unverified seed ${canonicalSeedId}`);
                                continue;
                            }
                            const bareSeedNorm = (canonicalSeedIso
                                ? (0, isoCountries_1.stripCountrySlug)(canonicalSeedId, canonicalSeedIso)
                                : (0, isoCountries_1.stripCountrySlug)(canonicalSeedId)) || (0, isoCountries_1.stripCountrySlug)(seedNorm);
                            const canonicalDocRef = db.collection('artists').doc(canonicalSeedId);
                            const rawSeedDocRef = db.collection('artists').doc(bareSeedNorm);
                            try {
                                await db.runTransaction(async (transaction) => {
                                    const canonicalSnap = await transaction.get(canonicalDocRef);
                                    if (!canonicalSnap.exists) {
                                        // Do not mint an empty _isStub: true doc in Step 5; Step 6 will create the full verified doc cleanly.
                                        return;
                                    }
                                    const canonicalData = canonicalSnap.data();
                                    let rawData = null;
                                    if (canonicalSeedId !== bareSeedNorm) {
                                        const rawSnap = await transaction.get(rawSeedDocRef);
                                        if (rawSnap.exists) {
                                            rawData = rawSnap.data();
                                        }
                                    }
                                    const canonicalUpdate = {
                                        'detailsCache.synthesisRationale': firestore_2.FieldValue.delete(),
                                        updatedAt: firestore_2.FieldValue.serverTimestamp()
                                    };
                                    let finalRationale = rootBreakdownStr;
                                    // Merge Orphan Data & Redirect (adopt orphaned rationale BEFORE evaluating validity)
                                    if (canonicalSeedId !== bareSeedNorm) {
                                        if (rawData) {
                                            if (!finalRationale && rawData.synthesisRationale) {
                                                finalRationale = rawData.synthesisRationale;
                                                console.log(`[Self-Heal] Adopting orphaned synthesisRationale for ${canonicalSeedId} in transaction`);
                                            }
                                            if (!rawData.redirectTo && (!rawData._isStub || !rawData.isAmbiguous)) {
                                                transaction.set(rawSeedDocRef, { redirectTo: canonicalSeedId }, { merge: true });
                                                console.log(`[Self-Heal] Queued redirectTo for orphaned stub ${bareSeedNorm} -> ${canonicalSeedId}`);
                                            }
                                        }
                                    }
                                    const hasValidRationale = typeof finalRationale === 'string' && finalRationale.trim().length >= 50;
                                    // Topology Hydration Check for Stubs
                                    const hasGraph = canonicalData?.graphData && ((typeof canonicalData.graphData === 'string' && canonicalData.graphData.length > 10) ||
                                        (typeof canonicalData.graphData === 'object' && canonicalData.graphData.nodes));
                                    if (hasValidRationale) {
                                        canonicalUpdate.synthesisRationale = finalRationale;
                                        canonicalUpdate.isPrimarySeed = true;
                                        canonicalUpdate.hasUniqueSpiderweb = true;
                                        if (!hasGraph) {
                                            const finalExtractId = idRewriteMap.get(canonicalSeedId) ?? idRewriteMap.get(seedNorm) ?? canonicalSeedId;
                                            const rawExtracted = (0, curatorService_1.extractArtistSubGraph)(finalExtractId, finalGraph, artistList);
                                            if (rawExtracted) {
                                                const safeExtractedGraph = JSON.parse(JSON.stringify(rawExtracted));
                                                if (safeExtractedGraph.nodes && safeExtractedGraph.nodes.length > 0) {
                                                    if (safeExtractedGraph.links) {
                                                        for (const link of safeExtractedGraph.links) {
                                                            link.source = typeof link.source === 'object' && link.source !== null ? link.source.id : link.source;
                                                            link.target = typeof link.target === 'object' && link.target !== null ? link.target.id : link.target;
                                                        }
                                                    }
                                                    safeExtractedGraph.synthesisRationale = finalRationale;
                                                    canonicalUpdate.graphData = JSON.stringify(safeExtractedGraph);
                                                    console.log(`[Self-Heal] Hydrating graphData for empty stub: ${canonicalSeedId}`);
                                                }
                                            }
                                        }
                                        else {
                                            // Partial healing: graphData already exists in canonicalData, but synthesisRationale was missing/stale!
                                            // Update graphData with the newly synthesized rationale so both root and parsed graph are unified!
                                            try {
                                                const existingGraph = typeof canonicalData.graphData === 'string'
                                                    ? JSON.parse(canonicalData.graphData)
                                                    : JSON.parse(JSON.stringify(canonicalData.graphData));
                                                if (existingGraph && existingGraph.nodes && existingGraph.nodes.length > 0) {
                                                    existingGraph.synthesisRationale = finalRationale;
                                                    canonicalUpdate.graphData = JSON.stringify(existingGraph);
                                                    console.log(`[Self-Heal] Updated existing graphData with synthesisRationale for ${canonicalSeedId}`);
                                                }
                                            }
                                            catch (parseErr) {
                                                console.warn(`[Self-Heal] Failed to re-embed synthesisRationale into existing graphData for ${canonicalSeedId}:`, parseErr);
                                            }
                                        }
                                    }
                                    else {
                                        // Architecture V29 Write Gate:
                                        // Block setting hasUniqueSpiderweb: true and do NOT write graphData if synthesisRationale is missing or < 50 chars!
                                        canonicalUpdate.hasUniqueSpiderweb = false;
                                        console.warn(`[Self-Heal] Write Gate: Suppressed graphData & hasUniqueSpiderweb for ${canonicalSeedId} due to missing/short synthesisRationale`);
                                    }
                                    transaction.set(canonicalDocRef, canonicalUpdate, { merge: true });
                                });
                                console.log(`[Curation Backend] ✅ Atomic write-back & self-heal completed for canonical seed doc: ${canonicalSeedId}`);
                            }
                            catch (e) {
                                console.warn(`[Curation Backend] Root Breakdown / Atomic Heal failed for artist doc: ${canonicalSeedId}`, e.message);
                            }
                        }
                    }
                }
                catch (e) {
                    console.error(`[Curation Backend] 3.1 Pro Post-Processing failed:`, e);
                }
                // Proactively cache each recommended entity (artist or label) as a deep cache entry as well!
                for (const entityObj of recommendedEntities) {
                    const recArtist = entityObj.name;
                    const isLabel = entityObj.type === 'label';
                    const recNorm = isLabel ? (0, curatorService_1.normalizeLabelId)(recArtist) : (0, curatorService_1.normalizeArtistId)(recArtist);
                    const matchingSeedNorm = !isLabel ? seedNorms.find((s) => (0, isoCountries_1.isEntitySeedMatch)(s, recNorm)) : undefined;
                    if (matchingSeedNorm) {
                        // Do NOT continue here. Let the seed fall through so it can be evaluated for partial hydration or missing assets during a cache upgrade.
                    }
                    const recStaged = stagedEntries.find((staged) => {
                        if (staged.isLabel !== isLabel)
                            return false;
                        const entry = staged.pair;
                        return (entry[0] === entityObj.id ||
                            (isLabel ? (0, curatorService_1.normalizeLabelId)(entry[0]) === recNorm : (0, isoCountries_1.isEntitySeedMatch)(recNorm, entry[0])));
                    });
                    const recDetailsEntry = recStaged?.pair;
                    let recDetails = recDetailsEntry ? recDetailsEntry[1] : null;
                    if (isLabel && !recDetails) {
                        console.warn(`[Curation Backend] Label cache write skipped for "${recNorm}" — missing detailsCache.`);
                        continue;
                    }
                    const entityExpectedIso = !isLabel
                        ? (getSeedLock(entityObj.id)?.countryIso ||
                            (0, isoCountries_1.extractTrailingCountryIso)(entityObj.id) ||
                            (matchingSeedNorm ? (0, isoCountries_1.extractTrailingCountryIso)(resolvedSeedNormMap.get(matchingSeedNorm) || matchingSeedNorm) : null))
                        : null;
                    const lookupSeedStub = () => {
                        if (!matchingSeedNorm || !inputPayload?.seedStubs)
                            return null;
                        const canonSeed = resolvedSeedNormMap.get(matchingSeedNorm) || matchingSeedNorm;
                        return (inputPayload.seedStubs[canonSeed] ||
                            inputPayload.seedStubs[entityObj.id] ||
                            inputPayload.seedStubs[matchingSeedNorm] ||
                            inputPayload.seedStubs[recNorm] ||
                            null);
                    };
                    // Change 1 — Symmetric artist null-guard + JIT Stub Fallback (Rule 17)
                    // Prevents writing a null detailsCache to Firestore when hydration failed for this artist.
                    // If the failed artist is a primary seed, we inject a pre-hydrated stub from inputPayload
                    // to prevent the frontend from falling into a "DATA UNAVAILABLE" state.
                    if (!isLabel && !recDetails) {
                        const fallbackSeedStub = lookupSeedStub();
                        if (fallbackSeedStub) {
                            recDetails = fallbackSeedStub;
                            console.log(`[Curation Backend] Injecting pre-hydrated JIT stub for failed seed artist: ${entityObj.id || recNorm}`);
                        }
                        else {
                            console.warn(`[Curation Backend] Artist cache write skipped for "${recNorm}" — missing detailsCache (hydration failed or was skipped during batch).`);
                            continue;
                        }
                    }
                    const collName = isLabel ? "labels" : "artists";
                    const idFieldKey = isLabel ? "labelId" : "artistId";
                    const rawCanonicalId = recDetailsEntry
                        ? recDetailsEntry[0]
                        : (matchingSeedNorm ? (resolvedSeedNormMap.get(matchingSeedNorm) || entityObj.id || recNorm) : (entityObj.id || recNorm));
                    // Gate C: Run Sanity Check & Origin-Suffix Parity — if a primary seed fails validation due to homonym poisoning,
                    // fall back to seedStubs (dataIntegrityStatus: 'degraded') rather than poisoning global artists/{id-iso}.
                    try {
                        if (!isLabel && recDetails) {
                            validateArtistDetailsSchema(rawCanonicalId, normalizeDetailsForWrite(recDetails), entityExpectedIso);
                        }
                        else if (isLabel && recDetails && !(0, cacheQualification_1.isFullyQualifiedEntityProfile)(recDetails, true)) {
                            throw new Error(`[Schema Sanity Check / Rule 40] Label detailsCache failed V33 isFullyQualifiedEntityProfile check for label: ${recNorm}`);
                        }
                    }
                    catch (validationErr) {
                        const fallbackSeedStub = !isLabel ? lookupSeedStub() : null;
                        if (fallbackSeedStub && !recDetails?._isStub) {
                            console.warn(`[Curation Backend] [Gate C] Primary seed "${rawCanonicalId}" failed Write Gate (${validationErr.message}). Falling back to seedStubs instead of poisoning global cache.`);
                            recDetails = fallbackSeedStub;
                            if (recDetailsEntry) {
                                recDetailsEntry[1] = fallbackSeedStub;
                            }
                        }
                        else {
                            console.warn(`[Curation Backend] Recommendation cache write skipped for "${rawCanonicalId}" — schema validation failed: ${validationErr.message}`);
                            continue;
                        }
                    }
                    // Guardrail: Strip any surviving filter tags hallucinated by the AI
                    const strippedId = rawCanonicalId.replace(/-(after|before|genre|inc_genres|exc_origins|inc_origins|label|inc_labels|anchor_labels):[^\s]+/gi, '');
                    const cleanCanonicalId = isLabel ? (0, curatorService_1.normalizeLabelId)(strippedId) : strippedId;
                    // Tier 1 Quarantine Gate: Never write unverified Tier 4 artists (!isCatalogVerifiedArtist) to /artists/{id}
                    // or mint bare router stubs; they remain safely isolated in the user's private project detailsCacheEntries.
                    if (!isLabel && !recDetails?._isReadOnly && !(0, cacheQualification_1.isCatalogVerifiedArtist)(recDetails)) {
                        console.warn(`[Curation Backend] [Tier 1 Write Gate BLOCK] Skipping Tier 1 /artists write & router stub for unverified artist: ${cleanCanonicalId} (imageUrl=${recDetails?.imageUrl ?? 'none'}, itunesArtistId=${recDetails?.itunesArtistId ?? 'null'})`);
                        continue;
                    }
                    // V47.18 (Pillar C): Derive artistId and bare router stub key strictly from cleanCanonicalId
                    // (stripping its trailing ISO suffix) so cacheKey, artistId, and the bare router stub
                    // are mathematically guaranteed never to diverge.
                    const canonicalTrailingIso = !isLabel ? (0, isoCountries_1.extractTrailingCountryIso)(cleanCanonicalId) : null;
                    const canonicalBareIdForWrite = isLabel
                        ? recNorm
                        : (canonicalTrailingIso
                            ? (0, isoCountries_1.stripCountrySlug)(cleanCanonicalId, canonicalTrailingIso)
                            : (0, isoCountries_1.stripCountrySlug)(cleanCanonicalId)) || recNorm;
                    // Tier 1 Label Homonym Quarantine & Non-Overwrite Gate:
                    // Never write a bypassed or scene-mismatched label to /labels/{slug}, and never overwrite an
                    // existing qualified Tier 1 label doc belonging to a disjoint genre.
                    if (isLabel) {
                        const normLblCanon = (0, curatorService_1.normalizeLabelId)(cleanCanonicalId);
                        if (skipTier1LabelKeys.has(cleanCanonicalId) ||
                            (normLblCanon && skipTier1LabelKeys.has(normLblCanon))) {
                            console.warn(`[Curation Backend] [Tier 1 Label Write Gate BLOCK] Skipping Tier 1 /labels/${cleanCanonicalId} write to preserve existing homonym doc.`);
                            continue;
                        }
                        if (!(0, curatorService_1.doesLabelProfileMatchSceneContext)(recDetails, entityObj.connectedArtists, entityObj.connectedGenres)) {
                            console.warn(`[Curation Backend] [Tier 1 Label Write Gate BLOCK] Skipping Tier 1 /labels/${cleanCanonicalId} write (scene context mismatch).`);
                            continue;
                        }
                    }
                    // Ensure the doc path ALWAYS writes strictly to the global, canonical ID
                    const recDocRef = db.collection(collName).doc(cleanCanonicalId);
                    const recSnap = await recDocRef.get();
                    if (isLabel && recSnap.exists) {
                        let existingLabelDetails = recSnap.data()?.detailsCache;
                        if (typeof existingLabelDetails === 'string') {
                            try {
                                existingLabelDetails = JSON.parse(existingLabelDetails);
                            }
                            catch {
                                existingLabelDetails = null;
                            }
                        }
                        if (existingLabelDetails &&
                            (0, cacheQualification_1.isFullyQualifiedEntityProfile)(existingLabelDetails, true) &&
                            !(0, curatorService_1.areLabelProfilesGenreCompatible)(existingLabelDetails, recDetails)) {
                            console.warn(`[Curation Backend] [Tier 1 Label Write Gate BLOCK] Existing /labels/${cleanCanonicalId} belongs to disjoint genre ('${existingLabelDetails?.details?.genre || ''}' vs '${recDetails?.details?.genre || ''}'); preserving existing Tier 1 doc.`);
                            continue;
                        }
                    }
                    // Bug 2: The Overwrite Violation - skip proactive cache update for perfect hits
                    if (shouldSkipStep6ProactiveCacheUpdate({
                        recDetails,
                        matchingSeedNorm,
                        isComplexGeneration,
                        recSnapExists: recSnap.exists,
                        existingDocData: recSnap.exists ? recSnap.data() : null,
                        cleanCanonicalId,
                        canonicalBareIdForWrite,
                        idFieldKey,
                    })) {
                        console.log(`[Curation Backend] Skipping proactive cache update for perfect hit (${collName}): ${cleanCanonicalId}`);
                        if (recSnap.exists) {
                            const existingData = recSnap.data() || {};
                            const selfHealPatch = {};
                            if (!existingData.createdAt && recSnap.createTime) {
                                selfHealPatch.createdAt = recSnap.createTime;
                            }
                            if (!isLabel &&
                                !existingData._isStub &&
                                !existingData.redirectTo &&
                                !existingData.isAmbiguous &&
                                (!Array.isArray(existingData.searchTokens) || existingData.searchTokens.length === 0)) {
                                let parsedExistingDetails = existingData.detailsCache;
                                if (typeof parsedExistingDetails === 'string') {
                                    try {
                                        parsedExistingDetails = JSON.parse(parsedExistingDetails);
                                    }
                                    catch {
                                        parsedExistingDetails = null;
                                    }
                                }
                                const tokens = (0, artistSearchTokens_1.buildArtistSearchTokens)([
                                    parsedExistingDetails?.details?.artist,
                                    existingData.seedArtists,
                                    canonicalBareIdForWrite,
                                ]);
                                if (tokens.length > 0) {
                                    selfHealPatch.searchTokens = tokens;
                                }
                            }
                            const originSelfHealPatch = computeStep6OriginSelfHealPatch(existingData, recDetails, entityExpectedIso);
                            Object.assign(selfHealPatch, originSelfHealPatch);
                            if (Object.keys(selfHealPatch).length > 0) {
                                await recDocRef.update(selfHealPatch);
                                console.log(`[Curation Backend] Self-healed metadata (${Object.keys(selfHealPatch).join(', ')}) for read-only doc: ${cleanCanonicalId}`);
                            }
                        }
                        continue;
                    }
                    if (!recSnap.exists) {
                        const tier3ProjectDetails = isLabel ? sanitizeLabelProfile(recDetails) : sanitizeUndefinedProperties(normalizeDetailsForWrite(recDetails));
                        const finalRecDetails = isLabel
                            ? tier3ProjectDetails
                            : sanitizeUndefinedProperties(normalizeDetailsForWrite(stripTier3ArtworkCustomizationForTier1Write(recDetails)));
                        if (recDetailsEntry) {
                            recDetailsEntry[1] = tier3ProjectDetails;
                        }
                        let safeExtractedGraph = null;
                        if (matchingSeedNorm && !isLabel && !isComplexGeneration) {
                            // Fix D-1: Pass the canonical slug ID (e.g. "buggin-us") instead of the raw
                            // matchingSeedNorm (e.g. "buggin"). finalGraph nodes carry slugged IDs assigned
                            // by executeCurationPipeline; extractArtistSubGraph uses strict equality, so
                            // "buggin" will never match a node whose id is "buggin-us". (Law §6)
                            const canonicalSeedForExtract = resolvedSeedNormMap.get(matchingSeedNorm) ?? matchingSeedNorm;
                            const finalExtractId = idRewriteMap.get(canonicalSeedForExtract) ?? canonicalSeedForExtract;
                            const rawExtracted = (0, curatorService_1.extractArtistSubGraph)(finalExtractId, finalGraph, artistList);
                            if (rawExtracted) {
                                safeExtractedGraph = JSON.parse(JSON.stringify(rawExtracted));
                                // Fix D-1 Guard: An empty subgraph { nodes: [], links: [] } is truthy but
                                // produces graphData that the frontend topology guard rejects as a stub.
                                // Coerce to null so no graphData is written — Law §1 (never write null data).
                                if (!safeExtractedGraph.nodes || safeExtractedGraph.nodes.length === 0) {
                                    console.warn(`[Curation Backend] [Fix D] extractArtistSubGraph returned empty topology for "${canonicalSeedForExtract}". Nulling graphData write to prevent stub corruption.`);
                                    safeExtractedGraph = null;
                                }
                                else {
                                    if (safeExtractedGraph.links) {
                                        for (const link of safeExtractedGraph.links) {
                                            link.source = typeof link.source === 'object' && link.source !== null ? link.source.id : link.source;
                                            link.target = typeof link.target === 'object' && link.target !== null ? link.target.id : link.target;
                                        }
                                    }
                                    if (finalGraph.synthesisRationale) {
                                        safeExtractedGraph.synthesisRationale = finalGraph.synthesisRationale;
                                    }
                                }
                            }
                        }
                        const hasValidRationale = !!(finalGraph.synthesisRationale && typeof finalGraph.synthesisRationale === 'string' && finalGraph.synthesisRationale.trim().length >= 50);
                        const shouldWriteUniqueSpiderweb = matchingSeedNorm && !isLabel && !isComplexGeneration && hasValidRationale;
                        const shouldWriteGraphData = safeExtractedGraph && !isComplexGeneration && hasValidRationale;
                        const seedDisplayName = (recDetails?.details?.artist && !isLabel) ? recDetails.details.artist : recArtist;
                        await recDocRef.set({
                            cacheKey: cleanCanonicalId,
                            [idFieldKey]: canonicalBareIdForWrite,
                            seedArtists: seedDisplayName,
                            ...(!isLabel ? { searchTokens: (0, artistSearchTokens_1.buildArtistSearchTokens)([seedDisplayName, canonicalBareIdForWrite]) } : {}),
                            graphData: shouldWriteGraphData ? JSON.stringify(safeExtractedGraph) : null,
                            detailsCache: finalRecDetails, // Save as structured object!
                            filters: (matchingSeedNorm && !isLabel && !isComplexGeneration) ? inputPayload.filters || null : null,
                            synthesisRationale: (matchingSeedNorm && hasValidRationale && !isComplexGeneration) ? finalGraph.synthesisRationale : null,
                            ...(matchingSeedNorm && hasValidRationale && !isComplexGeneration && curatedSceneNameStr
                                ? { curatedSceneName: curatedSceneNameStr }
                                : {}),
                            artistSnippets: (matchingSeedNorm && !isLabel && !isComplexGeneration && Object.keys(sceneArtistSnippetsMap).length > 0) ? sceneArtistSnippetsMap : null,
                            cacheVersion: 4,
                            createdAt: firestore_2.FieldValue.serverTimestamp(),
                            updatedAt: firestore_2.FieldValue.serverTimestamp(),
                            isDeep: true, // Marked Deep!
                            isPrimarySeed: !!matchingSeedNorm,
                            hasUniqueSpiderweb: shouldWriteUniqueSpiderweb ? true : false,
                            dataIntegrityStatus: matchingSeedNorm ? (recDetails?._isStub ? 'degraded' : 'verified') : undefined,
                        });
                        console.log(`[Curation Backend] Proactively created DEEP entry for recommendation (${collName}): ${cleanCanonicalId}`);
                    }
                    else {
                        const tier3ProjectDetails = isLabel ? sanitizeLabelProfile(recDetails) : sanitizeUndefinedProperties(normalizeDetailsForWrite(recDetails));
                        const finalRecDetails = isLabel
                            ? tier3ProjectDetails
                            : sanitizeUndefinedProperties(normalizeDetailsForWrite(stripTier3ArtworkCustomizationForTier1Write(recDetails)));
                        if (recDetailsEntry) {
                            recDetailsEntry[1] = tier3ProjectDetails;
                        }
                        const updatePayload = {
                            detailsCache: finalRecDetails,
                            updatedAt: firestore_2.FieldValue.serverTimestamp(),
                            cacheVersion: 4,
                            [idFieldKey]: canonicalBareIdForWrite,
                            cacheKey: cleanCanonicalId,
                            isDeep: true,
                            ...(!isLabel && finalRecDetails?.details?.artist ? { seedArtists: finalRecDetails.details.artist } : {}),
                            ...(!isLabel ? { searchTokens: (0, artistSearchTokens_1.buildArtistSearchTokens)([finalRecDetails?.details?.artist || recArtist, canonicalBareIdForWrite]) } : {}),
                        };
                        if (matchingSeedNorm) {
                            let safeExtractedGraph = null;
                            if (!isLabel && !isComplexGeneration) {
                                // Fix D-2: Same canonical slug resolution and empty-topology guard as Fix D-1,
                                // applied to the update (recSnap.exists) path. Both call sites must be
                                // consistent — one unguarded site is enough to corrupt the cache. (Law §1, §8)
                                const canonicalSeedForExtract = resolvedSeedNormMap.get(matchingSeedNorm) ?? matchingSeedNorm;
                                const finalExtractId = idRewriteMap.get(canonicalSeedForExtract) ?? canonicalSeedForExtract;
                                const rawExtracted = (0, curatorService_1.extractArtistSubGraph)(finalExtractId, finalGraph, artistList);
                                if (rawExtracted) {
                                    safeExtractedGraph = JSON.parse(JSON.stringify(rawExtracted));
                                    if (!safeExtractedGraph.nodes || safeExtractedGraph.nodes.length === 0) {
                                        console.warn(`[Curation Backend] [Fix D] extractArtistSubGraph returned empty topology for "${canonicalSeedForExtract}". Nulling graphData write.`);
                                        safeExtractedGraph = null;
                                    }
                                    else {
                                        if (safeExtractedGraph.links) {
                                            for (const link of safeExtractedGraph.links) {
                                                link.source = typeof link.source === 'object' && link.source !== null ? link.source.id : link.source;
                                                link.target = typeof link.target === 'object' && link.target !== null ? link.target.id : link.target;
                                            }
                                        }
                                        if (finalGraph.synthesisRationale) {
                                            safeExtractedGraph.synthesisRationale = finalGraph.synthesisRationale;
                                        }
                                    }
                                }
                            }
                            updatePayload.isPrimarySeed = true;
                            updatePayload.dataIntegrityStatus = recDetails?._isStub ? 'degraded' : 'verified';
                            if (!isComplexGeneration) {
                                const hasValidRationale = !!(finalGraph.synthesisRationale && typeof finalGraph.synthesisRationale === 'string' && finalGraph.synthesisRationale.trim().length >= 50);
                                const shouldWriteSpiderweb = !isLabel && hasValidRationale;
                                updatePayload.hasUniqueSpiderweb = shouldWriteSpiderweb;
                                if (!isLabel) {
                                    if (shouldWriteSpiderweb && safeExtractedGraph) {
                                        updatePayload.graphData = JSON.stringify(safeExtractedGraph);
                                    }
                                    updatePayload.filters = inputPayload.filters || null;
                                    if (hasValidRationale) {
                                        updatePayload.synthesisRationale = finalGraph.synthesisRationale;
                                        if (curatedSceneNameStr) {
                                            updatePayload.curatedSceneName = curatedSceneNameStr;
                                        }
                                    }
                                    if (Object.keys(sceneArtistSnippetsMap).length > 0) {
                                        updatePayload.artistSnippets = sceneArtistSnippetsMap;
                                    }
                                }
                            }
                        }
                        await recDocRef.update(sanitizeUndefinedProperties(updatePayload));
                        console.log(`[Curation Backend] Proactively updated detailsCache for recommendation (${collName}): ${cleanCanonicalId}`);
                    }
                    // Maintain Root-as-Router / Evolved Ambiguous Stub on `artists/{canonicalBareIdForWrite}` for all verified `-iso` artists
                    if (!isLabel &&
                        !recDetails?._isStub &&
                        cleanCanonicalId !== canonicalBareIdForWrite &&
                        (0, isoCountries_1.extractTrailingCountryIso)(cleanCanonicalId) &&
                        /-[a-z]{2}$/i.test(cleanCanonicalId) &&
                        !cleanCanonicalId.endsWith("-uk")) {
                        try {
                            await (0, routerStubService_1.upsertBareRouterStub)(db, canonicalBareIdForWrite, cleanCanonicalId, {
                                name: recDetails?.details?.artist || recArtist || canonicalBareIdForWrite,
                                origin: recDetails?.details?.origin,
                                genre: recDetails?.details?.genre,
                                summary: recDetails?.summary,
                            });
                        }
                        catch (stubSyncErr) {
                            console.warn(`[Curation Backend] Non-fatal bare router stub sync warning for "${canonicalBareIdForWrite}" -> "${cleanCanonicalId}":`, stubSyncErr);
                        }
                    }
                }
                // Topology already rewritten and deduplicated in the pre-computation block before Step 5.
                // Final Node Label Lock: Guarantee that artist nodes in the graph carry the canonical verified display name
                if (finalGraph && finalGraph.nodes && Array.isArray(finalGraph.nodes)) {
                    finalGraph.nodes.forEach((node) => {
                        if (node.type === 'artist' || !node.type) {
                            const nodeNorm = (0, curatorService_1.normalizeArtistId)(node.id);
                            const canonical = resolvedSeedNormMap.get(nodeNorm) ?? nodeNorm;
                            const detailsStaged = stagedEntries.find((staged) => !staged.isLabel &&
                                (staged.pair[0] === node.id ||
                                    staged.pair[0] === canonical ||
                                    (0, isoCountries_1.isEntitySeedMatch)(nodeNorm, staged.pair[0])));
                            const detailsEntry = detailsStaged?.pair;
                            const hydratedArtistName = typeof detailsEntry?.[1]?.details?.artist === 'string' && detailsEntry[1].details.artist.trim()
                                ? detailsEntry[1].details.artist.trim()
                                : null;
                            const cleanName = hydratedArtistName || seedNamesMap[canonical] || seedNamesMap[nodeNorm] || seedNamesMap[node.id];
                            if (cleanName) {
                                node.label = cleanName;
                            }
                        }
                        else if (node.type === 'label') {
                            const cleanLbl = (0, curatorService_1.cleanLabelDisplayName)(node.label || node.id);
                            if (cleanLbl) {
                                node.label = cleanLbl;
                            }
                        }
                    });
                }
                // V43 Multi-Scene Assembly & Step 3B Overarching Zine Synthesis ([Rule 44]):
                // Merge existing project detailsCache with the newly hydrated detailsCacheEntries so
                // shared and prior-scene entities remain in the unified project detailsCache.
                const mergedDetailsMap = new Map();
                for (const [k, v] of existingProjectDetailsMap.entries()) {
                    if (k && v)
                        mergedDetailsMap.set(k, v);
                }
                for (const [k, v] of detailsCacheEntries) {
                    if (k && v)
                        mergedDetailsMap.set(k, v);
                }
                const unifiedDetailsCacheEntries = existingProjectScenes.length > 1 || existingProjectDetailsMap.size > 0
                    ? Array.from(mergedDetailsMap.entries())
                    : detailsCacheEntries;
                const humanSeedList = artistList.map((a) => {
                    const norm = (0, curatorService_1.normalizeArtistId)(a);
                    const canonical = resolvedSeedNormMap.get(norm) ?? norm;
                    const matchingNode = (finalGraph.nodes || []).find((n) => n && (n.id === a || n.id === canonical || n.id === norm || (0, curatorService_1.normalizeArtistId)(n.id) === norm || (n.label && (0, curatorService_1.normalizeArtistId)(n.label) === norm)));
                    if (matchingNode && matchingNode.label && matchingNode.label.trim()) {
                        const candidate = matchingNode.label.trim();
                        if (!candidate.includes('-us') && !candidate.includes('-gb')) {
                            return candidate;
                        }
                    }
                    const nameFromMap = seedNamesMap[canonical] || seedNamesMap[norm];
                    if (nameFromMap)
                        return nameFromMap;
                    if (matchingNode && matchingNode.label)
                        return matchingNode.label.trim();
                    return (0, isoCountries_1.stripCountrySlug)(a);
                });
                const cleanHumanSeedString = humanSeedList.join('::');
                const completedSceneTitle = humanSeedList.join(" + ");
                const prevTargetScene = existingProjectScenes.find((s) => (s.sceneId || s.id) === targetSceneId);
                const completedScene = (0, multiSceneUtils_1.normalizeProjectScene)({
                    id: targetSceneId,
                    sceneId: targetSceneId,
                    sceneIndex: targetSceneIndex,
                    title: completedSceneTitle || `Scene ${targetSceneIndex + 1}`,
                    name: completedSceneTitle || `Scene ${targetSceneIndex + 1}`,
                    ...(prevTargetScene?.customName ? { customName: prevTargetScene.customName } : {}),
                    ...(curatedSceneNameStr ? { curatedSceneName: curatedSceneNameStr } : {}),
                    seedArtists: cleanHumanSeedString || cleanSeedArtistsContext,
                    curatedSeedArtists: cleanHumanSeedString || cleanSeedArtistsContext,
                    seedIds: resolvedSeedArray.map((s) => s.id),
                    seedArtistIds: resolvedSeedArray.map((s) => s.id),
                    discoveryFilters: inputPayload.filters || {},
                    curatedDiscoveryFilters: inputPayload.filters || {},
                    graphData: finalGraph,
                    synthesisRationale: finalGraph.synthesisRationale || rootBreakdownStr || "",
                    ...(prevTargetScene?.zineTitle ? { zineTitle: prevTargetScene.zineTitle } : {}),
                    ...(prevTargetScene?.zineIntro ? { zineIntro: prevTargetScene.zineIntro } : {}),
                    ...(prevTargetScene?.zineImages ? { zineImages: prevTargetScene.zineImages } : {}),
                    artistSnippets: sceneArtistSnippetsMap,
                    centerOffset: (0, multiSceneUtils_1.getSceneCenterOffset)(targetSceneIndex),
                    status: isDirectConnectionBridge ? "completed" : "ready",
                    pathway: isComplexGeneration ? "complex_generation" : "root_generation",
                    ...(prevTargetScene?.isAutoBridge === true ? { isAutoBridge: true } : {}),
                    ...(prevTargetScene?.bridgeSourceSceneIds
                        ? { bridgeSourceSceneIds: prevTargetScene.bridgeSourceSceneIds }
                        : {}),
                    ...(isContextAwareBridge
                        ? pendingBridgeCrossSceneLinks.length > 0
                            ? { bridgeCrossSceneLinks: pendingBridgeCrossSceneLinks }
                            : {}
                        : prevTargetScene?.bridgeCrossSceneLinks
                            ? { bridgeCrossSceneLinks: prevTargetScene.bridgeCrossSceneLinks }
                            : {}),
                    ...(isCurrentTargetBridge
                        ? {
                            bridgeOutcome: !isDirectConnectionBridge &&
                                Array.isArray(finalGraph?.nodes) &&
                                finalGraph.nodes.length > 0
                                ? "populated"
                                : bridgeOutcomeHint === "direct_connection"
                                    ? "direct_connection"
                                    : "no_bridge",
                            ...(!isDirectConnectionBridge && bridgeCorridorRationale
                                ? { bridgeCorridorRationale }
                                : {}),
                        }
                        : {}),
                    updatedAt: Date.now(),
                }, targetSceneIndex);
                const updatedScenes = existingProjectScenes.map((s, idx) => (s.sceneId || s.id) === targetSceneId ? completedScene : (0, multiSceneUtils_1.normalizeProjectScene)(s, idx));
                if (!updatedScenes.some((s) => (s.sceneId || s.id) === targetSceneId)) {
                    updatedScenes.push(completedScene);
                }
                updatedScenes.sort((a, b) => (a.sceneIndex ?? 0) - (b.sceneIndex ?? 0));
                // Chained Multi-Scene Evaluation: Are there remaining uncurated scenes queued in the project?
                const remainingUncuratedScenes = updatedScenes.filter((s) => !(0, multiSceneUtils_1.isSceneCuratedOrCompleted)(s));
                const isIntermediateChainedHop = remainingUncuratedScenes.length > 0;
                let overarchingRationale = "";
                let crossSceneLinks = [];
                if (isIntermediateChainedHop) {
                    console.log(`[Curation Backend] [Intermediate Hop] Scene ${targetSceneId} completed. ${remainingUncuratedScenes.length} uncurated scene(s) remaining. Skipping intermediate Step 3B Overarching Zine Synthesis.`);
                }
                else if (updatedScenes.length >= 2) {
                    console.log(`[Curation Backend] [Final Hop / Step 3B: Overarching Zine Synthesis] All scenes populated! Synthesizing Master Editorial & Cross-Scene Bridges across ${updatedScenes.length} scenes...`);
                    const reconciledFinalHopEdges = (0, labelNormalization_1.reconcileMultiSceneLabelLinks)(updatedScenes, mergedDetailsMap);
                    if (reconciledFinalHopEdges > 0) {
                        console.log(`[Curation Backend] [Final Hop / Step 3B] Reconciled ${reconciledFinalHopEdges} missing artist<->label edge(s) across ${updatedScenes.length} scenes (zero new nodes).`);
                    }
                    const unifiedDetailsObj = Object.fromEntries(unifiedDetailsCacheEntries);
                    const overarchingPayload = await (0, curatorService_1.generateOverarchingZineBackend)(updatedScenes, unifiedDetailsObj, usageCollector);
                    overarchingRationale = overarchingPayload.overarchingRationale;
                    const perSceneBridgeAnchors = [];
                    for (const sc of updatedScenes) {
                        if (Array.isArray(sc?.bridgeCrossSceneLinks) && sc.bridgeCrossSceneLinks.length > 0) {
                            perSceneBridgeAnchors.push(...sc.bridgeCrossSceneLinks);
                        }
                    }
                    crossSceneLinks =
                        perSceneBridgeAnchors.length > 0
                            ? (0, multiSceneUtils_1.mergeCrossSceneLinks)(perSceneBridgeAnchors, overarchingPayload.crossSceneLinks)
                            : overarchingPayload.crossSceneLinks;
                }
                const populatedCompletedScenes = updatedScenes.filter((s) => s.graphData && Array.isArray(s.graphData.nodes) && s.graphData.nodes.length > 0);
                const projectGraphToPersist = populatedCompletedScenes.length >= 1
                    ? (0, multiSceneUtils_1.buildCompositeCanvasGraph)(updatedScenes, crossSceneLinks, existingProjectCanvasLayout)
                    : finalGraph;
                result = {
                    graphData: projectGraphToPersist,
                    detailsCache: JSON.stringify((0, multiSceneUtils_1.compactDetailsCacheToCanonical)(unifiedDetailsCacheEntries, projectGraphToPersist.nodes)),
                    scenes: updatedScenes,
                    overarchingRationale,
                    crossSceneLinks,
                    isIntermediateChainedHop,
                    remainingUncuratedScenes,
                    ...(resolvedAnchorResolution ? { anchorResolution: resolvedAnchorResolution } : {})
                };
            }
        }
        else {
            throw new Error(`Unsupported jobType: ${jobType}`);
        }
        if (inputPayload?.projectId && jobData.userId && result?.graphData) {
            const graphObj = typeof result.graphData === 'string' ? JSON.parse(result.graphData) : result.graphData;
            const finalProjectScenes = Array.isArray(result.scenes)
                ? result.scenes
                : existingProjectScenes;
            const isMultiSceneProject = finalProjectScenes.length >= 2;
            const { artistEntityIds, labelEntityIds, hoistedActiveNodes, } = derivePersistedProjectEntityLists(finalProjectScenes, graphObj, inputPayload.artists || '');
            console.log(`[Curation Backend] [Phase 2B] Hoisted activeNodes: seed at [0]="${hoistedActiveNodes[0]}", total=${hoistedActiveNodes.length}`);
            // Column 3, Node 7 (Architecture V29 / V43): Extract and freeze seedImageUrls array from isolated detailsCache snapshot to project root
            const allProjectSeeds = isMultiSceneProject
                ? (0, multiSceneUtils_1.getAllProjectSeedIds)(finalProjectScenes)
                : (inputPayload.seedArtists || inputPayload.artists || '')
                    .split('::')
                    .map((a) => a.trim())
                    .filter(Boolean);
            const extractedSeedImageUrls = [];
            let extractedSeedImageUrl = null;
            try {
                if (result.detailsCache) {
                    const parsedCache = typeof result.detailsCache === 'string' ? JSON.parse(result.detailsCache) : result.detailsCache;
                    if (Array.isArray(parsedCache)) {
                        for (const seed of allProjectSeeds) {
                            const seedNorm = (0, curatorService_1.normalizeArtistId)(seed);
                            const match = parsedCache.find((item) => {
                                const key = (0, curatorService_1.normalizeArtistId)(item[0]);
                                return (0, isoCountries_1.isEntitySeedMatch)(seedNorm, key) || key === seedNorm || key.startsWith(seedNorm + '-') || seedNorm.startsWith(key + '-');
                            });
                            let url = null;
                            if (match && match[1]) {
                                const candidate = match[1].imageUrl || match[1].details?.imageUrl || null;
                                if (candidate &&
                                    candidate !== 'not-found' &&
                                    typeof candidate === 'string' &&
                                    candidate.trim().length > 0 &&
                                    !(0, curatorService_1.isUnverifiedWikimediaUrl)(candidate)) {
                                    url = candidate.trim();
                                }
                            }
                            extractedSeedImageUrls.push(url);
                        }
                    }
                }
            }
            catch (e) {
                console.warn(`[Curation Backend] Failed to extract seedImageUrls:`, e);
            }
            // Backward compatibility: first valid non-null seed image
            extractedSeedImageUrl = extractedSeedImageUrls.find(u => !!u) || null;
            const mergedApiUsage = {};
            if (inputPayload?.foregroundApiUsage && Object.keys(inputPayload.foregroundApiUsage).length > 0) {
                for (const [model, usage] of Object.entries(inputPayload.foregroundApiUsage)) {
                    const safeUsage = usage;
                    mergedApiUsage[model] = {
                        prompt: safeUsage.prompt || 0,
                        candidates: safeUsage.candidates || 0,
                        total: safeUsage.total || 0,
                    };
                }
            }
            else if (inputPayload?.mode !== 'overarching_only' &&
                inputPayload?.generationType !== 'Direct Hit' &&
                !didRunSelfContainedPhase1 &&
                !inputPayload?.deferPhase1ToWorker &&
                !inputPayload?.isChainedHop) {
                console.warn(`[Curation Backend] CRITICAL WARNING: inputPayload.foregroundApiUsage is empty or missing! Tokens dropped from Phase 1. Payload:`, inputPayload?.foregroundApiUsage);
            }
            for (const [model, usage] of Object.entries(collectedTokens)) {
                if (!mergedApiUsage[model]) {
                    mergedApiUsage[model] = { prompt: 0, candidates: 0, total: 0 };
                }
                mergedApiUsage[model].prompt += usage.prompt;
                mergedApiUsage[model].candidates += usage.candidates;
                mergedApiUsage[model].total += usage.total;
            }
            // Accumulate apiUsage and tokensSpent across scenes on the parent project document
            let accumulatedProjectApiUsage = { ...mergedApiUsage };
            let accumulatedTokensSpent = typeof inputPayload?.tokensSpent === "number" ? inputPayload.tokensSpent : 0;
            let pData = {};
            try {
                const projectSnap = await db.collection("users").doc(jobData.userId).collection("projects").doc(inputPayload.projectId).get();
                if (projectSnap.exists) {
                    pData = projectSnap.data() || {};
                    if (pData.apiUsage && typeof pData.apiUsage === "object") {
                        accumulatedProjectApiUsage = { ...pData.apiUsage };
                        for (const [model, usage] of Object.entries(mergedApiUsage)) {
                            const u = usage;
                            if (!accumulatedProjectApiUsage[model]) {
                                accumulatedProjectApiUsage[model] = { prompt: 0, candidates: 0, total: 0 };
                            }
                            accumulatedProjectApiUsage[model].prompt = (accumulatedProjectApiUsage[model].prompt || 0) + (u.prompt || 0);
                            accumulatedProjectApiUsage[model].candidates = (accumulatedProjectApiUsage[model].candidates || 0) + (u.candidates || 0);
                            accumulatedProjectApiUsage[model].total = (accumulatedProjectApiUsage[model].total || 0) + (u.total || 0);
                        }
                    }
                    if (typeof pData.tokensSpent === "number" && pData.tokensSpent > 0) {
                        // tokensSpent is already settled authoritatively on the project document by settleCurationProjectTokens
                        accumulatedTokensSpent = pData.tokensSpent;
                    }
                }
            }
            catch (pErr) {
                console.warn(`[Curation Backend] Non-fatal project telemetry fetch warning:`, pErr?.message || pErr);
            }
            // Overarching History Persistence ([Rule 29], Guardrail 1, Safeguard B)
            const existingHistoryMap = (0, multiSceneUtils_1.parseOverarchingHistory)(pData?.overarchingHistory || initialProjectDocData?.overarchingHistory || inputPayload?.overarchingHistory);
            const newSig = (result.overarchingRationale && finalProjectScenes.length >= 2)
                ? (0, multiSceneUtils_1.computeSceneSetSignature)(finalProjectScenes)
                : "";
            // 1. Pre-archive previous overarching state if it existed and was settled across >= 2 scenes
            const prevDocRationale = pData?.overarchingRationale || initialProjectDocData?.overarchingRationale;
            const prevDocScenesRaw = pData?.scenes || initialProjectDocData?.scenes;
            if (prevDocRationale && prevDocScenesRaw) {
                const prevDocScenes = (0, multiSceneUtils_1.parseProjectScenes)(prevDocScenesRaw);
                if (prevDocScenes.length >= 2) {
                    let prevSig = (0, multiSceneUtils_1.computeSceneSetSignature)(prevDocScenes);
                    let scenesForPrevArchive = prevDocScenes;
                    // Safeguard B: Safe prevSig === newSig disambiguation.
                    // If prevSig matches newSig and targetSceneId exists, targetSceneId was already in prevDocScenes (new scene addition).
                    // Exclude targetSceneId to compute the signature of the scenes settled BEFORE targetSceneId.
                    if (prevSig === newSig && targetSceneId) {
                        const priorSettledScenes = prevDocScenes.filter(s => (s.sceneId || s.id) !== targetSceneId && ((s.graphData?.nodes?.length ?? 0) > 0 || s.status === 'completed' || s.status === 'ready'));
                        prevSig = (0, multiSceneUtils_1.computeSceneSetSignature)(priorSettledScenes);
                        scenesForPrevArchive = priorSettledScenes;
                    }
                    if (prevSig && prevSig !== newSig && !existingHistoryMap[prevSig]) {
                        const rawCrossLinks = pData?.crossSceneLinks ?? initialProjectDocData?.crossSceneLinks;
                        let parsedCrossLinks = [];
                        if (typeof rawCrossLinks === "string") {
                            try {
                                parsedCrossLinks = JSON.parse(rawCrossLinks);
                            }
                            catch { }
                        }
                        else if (Array.isArray(rawCrossLinks)) {
                            parsedCrossLinks = rawCrossLinks;
                        }
                        existingHistoryMap[prevSig] = {
                            sceneSignature: prevSig,
                            overarchingRationale: prevDocRationale,
                            ...(pData?.overarchingZineTitle || initialProjectDocData?.overarchingZineTitle
                                ? { overarchingZineTitle: pData?.overarchingZineTitle || initialProjectDocData?.overarchingZineTitle }
                                : {}),
                            ...(pData?.overarchingZineIntro || initialProjectDocData?.overarchingZineIntro
                                ? { overarchingZineIntro: pData?.overarchingZineIntro || initialProjectDocData?.overarchingZineIntro }
                                : {}),
                            ...(pData?.overarchingZineImages || initialProjectDocData?.overarchingZineImages
                                ? { overarchingZineImages: pData?.overarchingZineImages || initialProjectDocData?.overarchingZineImages }
                                : {}),
                            crossSceneLinks: parsedCrossLinks,
                            archivedAt: new Date().toISOString(),
                            sceneCount: scenesForPrevArchive.length,
                            sceneSeeds: scenesForPrevArchive.map((s) => s.curatedSeedArtists || s.seedArtists || "").filter(Boolean),
                        };
                    }
                }
            }
            // 2. Archive the newly synthesized overarching state if multi-scene (bank at birth with editorial metadata)
            if (newSig) {
                const priorEntryForSig = existingHistoryMap[newSig];
                existingHistoryMap[newSig] = {
                    sceneSignature: newSig,
                    overarchingRationale: result.overarchingRationale,
                    ...(result.overarchingZineTitle || priorEntryForSig?.overarchingZineTitle
                        ? { overarchingZineTitle: result.overarchingZineTitle || priorEntryForSig?.overarchingZineTitle }
                        : {}),
                    ...(result.overarchingZineIntro || priorEntryForSig?.overarchingZineIntro
                        ? { overarchingZineIntro: result.overarchingZineIntro || priorEntryForSig?.overarchingZineIntro }
                        : {}),
                    ...(result.overarchingZineImages && Array.isArray(result.overarchingZineImages) && result.overarchingZineImages.length > 0
                        ? { overarchingZineImages: result.overarchingZineImages }
                        : priorEntryForSig?.overarchingZineImages
                            ? { overarchingZineImages: priorEntryForSig.overarchingZineImages }
                            : {}),
                    crossSceneLinks: result.crossSceneLinks || [],
                    archivedAt: new Date().toISOString(),
                    sceneCount: finalProjectScenes.length,
                    sceneSeeds: finalProjectScenes.map((s) => s.curatedSeedArtists || s.seedArtists || "").filter(Boolean),
                };
            }
            const prunedOverarchingHistory = (0, multiSceneUtils_1.pruneOverarchingHistory)(existingHistoryMap);
            const serializedOverarchingHistory = Object.keys(prunedOverarchingHistory).length > 0
                ? JSON.stringify(prunedOverarchingHistory)
                : undefined;
            // Attach overarchingHistory directly to result for immediate in-memory hydration
            if (serializedOverarchingHistory) {
                result.overarchingHistory = serializedOverarchingHistory;
            }
            nextChainedJobId = null;
            let nextChainedTargetSceneId;
            if (result.isIntermediateChainedHop && result.remainingUncuratedScenes?.length > 0) {
                const nextScene = pickNextUncuratedScene(result.remainingUncuratedScenes, finalProjectScenes) ||
                    result.remainingUncuratedScenes[0];
                nextChainedTargetSceneId = nextScene.sceneId || nextScene.id;
                const nextJobRef = db.collection("curationJobs").doc();
                nextChainedJobId = nextJobRef.id;
                const { foregroundApiUsage: _fa, lockedSeeds: _ls, seedStubs: _ss, detailsCache: _dc, existingDetailsCache: _edc, ...cleanInputPayload } = inputPayload || {};
                await nextJobRef.set({
                    status: "pending",
                    jobType: "graph_generation",
                    userId: jobData.userId,
                    createdAt: firestore_2.FieldValue.serverTimestamp(),
                    updatedAt: firestore_2.FieldValue.serverTimestamp(),
                    inputPayload: {
                        ...cleanInputPayload,
                        targetSceneId: nextChainedTargetSceneId,
                        sceneIndex: nextScene.sceneIndex,
                        scenes: stripHeavyScenePayloadsForChainedJob(finalProjectScenes),
                        artists: resolveChainedSceneSeedArtistsPayload(nextScene),
                        filters: nextScene.discoveryFilters || {},
                        isChainedHop: true,
                        tokensSpent: 0,
                        seedStubs: {},
                        baseGraph: { nodes: [], links: [] },
                    }
                });
                await (0, tokenWallet_1.refreshCurationLock)(jobData.userId, inputPayload?.curationSessionId, nextChainedJobId);
                console.log(`[Curation Backend] [Atomic Baton Handoff] Created chained job ${nextChainedJobId} targeting scene "${nextChainedTargetSceneId}".`);
            }
            const isAutoTitle = (0, multiSceneUtils_1.isAutoGeneratedProjectTitle)(pData?.name || inputPayload?.projectName, finalProjectScenes, result.detailsCache);
            const resolvedProjectName = isAutoTitle
                ? (0, multiSceneUtils_1.generateProjectTitleFromScenes)(finalProjectScenes, result.detailsCache)
                : (pData?.name || inputPayload?.projectName || (0, multiSceneUtils_1.generateProjectTitleFromScenes)(finalProjectScenes, result.detailsCache));
            await updateProjectStatus(jobData.userId, inputPayload.projectId, {
                status: nextChainedJobId ? "curating" : "completed",
                activeJobId: nextChainedJobId,
                schemaVersion: 43,
                name: resolvedProjectName,
                seedArtists: (0, multiSceneUtils_1.getAllProjectSeedArtistsString)(finalProjectScenes, inputPayload.seedArtists || inputPayload.artists || ''),
                graphData: JSON.stringify(result.graphData),
                ...(finalProjectScenes.length > 0
                    ? {
                        scenes: JSON.stringify(finalProjectScenes),
                        activeSceneId: resolveCompletedActiveSceneId(nextChainedJobId, nextChainedTargetSceneId, targetSceneId, finalProjectScenes),
                        sceneCount: finalProjectScenes.length,
                        seedArtistIds: (0, multiSceneUtils_1.getAllProjectSeedIds)(finalProjectScenes),
                        overarchingRationale: result.overarchingRationale || "",
                        crossSceneLinks: JSON.stringify(result.crossSceneLinks || []),
                    }
                    : {}),
                ...(serializedOverarchingHistory ? { overarchingHistory: serializedOverarchingHistory } : {}),
                artistIds: artistEntityIds,
                labelIds: labelEntityIds,
                detailsCache: result.detailsCache,
                activeNodes: hoistedActiveNodes, // Phase 2B: canonical seed-first ordering
                apiUsage: accumulatedProjectApiUsage,
                tokensSpent: accumulatedTokensSpent,
                ...(inputPayload?.generationType ? { generationType: inputPayload.generationType } : {}),
                ...(result.anchorResolution ? { anchorResolution: result.anchorResolution } : {}),
                seedImageUrls: extractedSeedImageUrls,
                ...(extractedSeedImageUrl ? { seedImageUrl: extractedSeedImageUrl } : {})
            });
            // V41/V43 Immutable Telemetry Dual-Write: Stamp exact cumulative telemetry onto the curation settlement transaction
            let calculatedCostUsd = 0;
            for (const [model, usage] of Object.entries(accumulatedProjectApiUsage)) {
                const u = usage;
                const prompt = Number(u.prompt) || 0;
                const candidates = Number(u.candidates) || 0;
                const total = Number(u.total) || (prompt + candidates);
                const reasoningTokens = Math.max(0, total - (prompt + candidates));
                if (model.includes('gemini-3.1-pro') || model.includes('gemini-1.5-pro')) {
                    if (prompt > 128000) {
                        calculatedCostUsd += (prompt / 1_000_000) * 7.00 + ((candidates + reasoningTokens) / 1_000_000) * 21.00;
                    }
                    else {
                        calculatedCostUsd += (prompt / 1_000_000) * 3.50 + ((candidates + reasoningTokens) / 1_000_000) * 10.50;
                    }
                }
                else {
                    calculatedCostUsd += (prompt / 1_000_000) * 1.50 + ((candidates + reasoningTokens) / 1_000_000) * 7.50;
                }
            }
            calculatedCostUsd = Number(calculatedCostUsd.toFixed(4));
            try {
                const userTxCol = db.collection("users").doc(jobData.userId).collection("tokenTransactions");
                let targetTxRef = null;
                // Strictly filter in-memory by settlement types so spend_preflight_lookup is NEVER overwritten
                // and no composite Firestore index on (curationSessionId, type) is required.
                if (inputPayload?.curationSessionId) {
                    const q = await userTxCol.where("curationSessionId", "==", inputPayload.curationSessionId).get();
                    const match = q.docs.find(d => ["spend_live_synthesis", "spend_direct_hit"].includes(d.data()?.type));
                    if (match) {
                        targetTxRef = match.ref;
                    }
                }
                if (!targetTxRef && inputPayload?.projectId) {
                    const q = await userTxCol.where("projectId", "==", inputPayload.projectId).get();
                    const match = q.docs.find(d => ["spend_live_synthesis", "spend_direct_hit"].includes(d.data()?.type));
                    if (match) {
                        targetTxRef = match.ref;
                    }
                }
                if (targetTxRef) {
                    await targetTxRef.set({
                        projectId: inputPayload.projectId,
                        apiUsage: accumulatedProjectApiUsage,
                        costUsd: calculatedCostUsd,
                        ...(inputPayload?.generationType ? { generationType: inputPayload.generationType } : {}),
                        ...(result.anchorResolution ? { anchorResolution: result.anchorResolution } : {}),
                        updatedAt: firestore_2.FieldValue.serverTimestamp(),
                    }, { merge: true });
                }
            }
            catch (txErr) {
                console.warn(`[Curation Backend] Non-fatal tokenTransactions dual-write warning:`, txErr?.message || txErr);
            }
        }
        // Complete job with 24-hour TTL expiration policy (unconditionally for all jobs, AFTER result.overarchingHistory is attached and projectDoc is updated)
        await jobDocRef.update({
            status: "completed",
            result,
            ...(nextChainedJobId ? { nextChainedJobId } : {}),
            updatedAt: firestore_2.FieldValue.serverTimestamp(),
            completedAt: firestore_2.FieldValue.serverTimestamp(),
            expireAt: firestore_2.Timestamp.fromMillis(Date.now() + 24 * 60 * 60 * 1000)
        });
        if (!nextChainedJobId && jobData?.userId) {
            await (0, tokenWallet_1.clearSeedFailureCooldown)({
                uid: jobData.userId,
                seedArtists: artistList,
            });
            await (0, tokenWallet_1.releaseCurationLock)(jobData.userId, inputPayload?.curationSessionId);
        }
        console.log(`[Curation Backend] Successfully completed job ${jobId} (set TTL expireAt +24h)`);
    }
    catch (error) {
        console.error(`[Curation Backend] Failed processing job ${jobId}:`, error);
        // Unified error messaging using the shared errorTranslationLayer
        const translatedError = (0, errorTranslationLayer_1.translateError)(error);
        const completedScenes = existingProjectScenes.filter((s) => (0, multiSceneUtils_1.isSceneCuratedOrCompleted)(s));
        const hasCompletedScenes = completedScenes.length > 0;
        // Phase A Graceful 0T Bridge Degradation:
        // If a bundled 0T Bridge Scene fails while >= 1 paid intentional scene is already completed,
        // mark it completed/degraded with 0 nodes, skip user cooldown penalties, and continue Baton
        // Handoff to any remaining scene (or run Step 3B Overarching Zine across surviving scenes).
        const degradationPlan = resolveBundledBridgeDegradationPlan({
            scenes: existingProjectScenes,
            targetSceneId,
            targetSceneIndex,
            artistList,
            batchHasPaidNonBridgeScene: typeof jobData?.inputPayload?.batchHasPaidNonBridgeScene === "boolean"
                ? jobData.inputPayload.batchHasPaidNonBridgeScene
                : undefined,
        });
        if (degradationPlan.shouldDegrade && degradationPlan.degradedScene && jobData?.userId && inputPayload?.projectId) {
            console.warn(`[Curation Backend] [Graceful 0T Bridge Degradation] Bridge scene "${targetSceneId}" degraded without blocking paid scenes (${degradationPlan.remainingUncuratedScenes.length} hop(s) remaining).`);
            const totalSunkApiUsage = (0, tokenWallet_1.mergeApiUsageMaps)(jobData?.inputPayload?.foregroundApiUsage, collectedTokens);
            const degradationNote = "Bundled Bridge Scene could not be completed and was skipped cleanly. Your completed scenes were preserved with no extra tokens charged.";
            await (0, tokenWallet_1.recordCurationFailureAudit)({
                source: "column3_worker_error",
                uid: jobData.userId,
                projectId: inputPayload.projectId,
                projectName: inputPayload?.projectName || artistList.join(", ") || null,
                seedArtists: artistList.join(", ") || null,
                jobId,
                curationSessionId: inputPayload?.curationSessionId || null,
                sceneId: targetSceneId,
                tokensRefunded: 0,
                isFullRefund: false,
                reason: `Graceful 0T Bridge degradation for scene ${targetSceneId}`,
                errorCode: classifyCurationErrorCode(error),
                errorMessage: translatedError.userFriendlyMessage,
                sunkApiUsage: totalSunkApiUsage,
                skipCooldown: true,
            });
            const degradedScenes = degradationPlan.updatedScenes;
            let chainedJobIdFromDegrade = null;
            let nextTargetSceneIdFromDegrade;
            if (degradationPlan.remainingUncuratedScenes.length > 0 && degradationPlan.nextScene) {
                const nextScene = degradationPlan.nextScene;
                nextTargetSceneIdFromDegrade = nextScene.sceneId || nextScene.id;
                const nextJobRef = db.collection("curationJobs").doc();
                chainedJobIdFromDegrade = nextJobRef.id;
                const { foregroundApiUsage: _fa, lockedSeeds: _ls, seedStubs: _ss, detailsCache: _dc, existingDetailsCache: _edc, ...cleanInputPayload } = inputPayload || {};
                await nextJobRef.set({
                    status: "pending",
                    jobType: "graph_generation",
                    userId: jobData.userId,
                    createdAt: firestore_2.FieldValue.serverTimestamp(),
                    updatedAt: firestore_2.FieldValue.serverTimestamp(),
                    inputPayload: {
                        ...cleanInputPayload,
                        targetSceneId: nextTargetSceneIdFromDegrade,
                        sceneIndex: nextScene.sceneIndex,
                        scenes: stripHeavyScenePayloadsForChainedJob(degradedScenes),
                        artists: resolveChainedSceneSeedArtistsPayload(nextScene),
                        filters: nextScene.discoveryFilters || {},
                        isChainedHop: true,
                        tokensSpent: 0,
                        seedStubs: {},
                        baseGraph: { nodes: [], links: [] },
                    },
                });
                await (0, tokenWallet_1.refreshCurationLock)(jobData.userId, inputPayload?.curationSessionId, chainedJobIdFromDegrade);
                await updateProjectStatus(jobData.userId, inputPayload.projectId, {
                    status: "curating",
                    activeJobId: chainedJobIdFromDegrade,
                    scenes: JSON.stringify(degradedScenes),
                    partialError: degradationNote,
                    partialErrorRefundedTokens: 0,
                });
            }
            else {
                const populatedSurviving = degradedScenes.filter((s) => s.graphData && Array.isArray(s.graphData.nodes) && s.graphData.nodes.length > 0);
                let overarchingRationale = "";
                let overarchingCrossLinks = [];
                if (degradedScenes.length >= 2 && populatedSurviving.length >= 2) {
                    try {
                        const unifiedDetailsObj = Object.fromEntries(existingProjectDetailsMap.entries());
                        const overarchingPayload = await (0, curatorService_1.generateOverarchingZineBackend)(degradedScenes, unifiedDetailsObj, usageCollector);
                        overarchingRationale = overarchingPayload.overarchingRationale;
                        overarchingCrossLinks = overarchingPayload.crossSceneLinks;
                    }
                    catch (ozErr) {
                        console.warn(`[Curation Backend] Non-fatal Overarching Zine warning after Bridge degradation:`, ozErr?.message || ozErr);
                    }
                }
                const survivingGraph = populatedSurviving.length >= 1
                    ? (0, multiSceneUtils_1.buildCompositeCanvasGraph)(degradedScenes, overarchingCrossLinks, existingProjectCanvasLayout)
                    : { nodes: [], links: [] };
                await updateProjectStatus(jobData.userId, inputPayload.projectId, {
                    status: "completed",
                    activeJobId: null,
                    scenes: JSON.stringify(degradedScenes),
                    graphData: JSON.stringify(survivingGraph),
                    overarchingRationale,
                    crossSceneLinks: JSON.stringify(overarchingCrossLinks),
                    partialError: degradationNote,
                    partialErrorRefundedTokens: 0,
                });
                await (0, tokenWallet_1.releaseCurationLock)(jobData.userId, inputPayload?.curationSessionId);
            }
            await jobDocRef.update({
                status: "completed",
                ...(chainedJobIdFromDegrade ? { nextChainedJobId: chainedJobIdFromDegrade } : {}),
                result: {
                    scenes: degradedScenes,
                    degradedBridgeSceneId: targetSceneId,
                },
                updatedAt: firestore_2.FieldValue.serverTimestamp(),
                completedAt: firestore_2.FieldValue.serverTimestamp(),
                expireAt: firestore_2.Timestamp.fromMillis(Date.now() + 24 * 60 * 60 * 1000),
            });
            return;
        }
        const errorCode = classifyCurationErrorCode(error);
        const failedArtistInfo = resolveFailedArtistInfo({
            error,
            targetSceneId,
            scenes: existingProjectScenes,
            artistList,
            seedNames: jobData?.inputPayload?.seedNames || null,
            lockedSeeds: jobData?.inputPayload?.lockedSeeds || null,
        });
        const userFacingErrorMessage = formatUserFacingFailureMessage(translatedError.userFriendlyMessage, errorCode, failedArtistInfo.displayName);
        const rawTechnicalDetail = String(error?.message || error || "")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 500);
        let liveProjData = null;
        let survivingPayload = null;
        let preservedScenesLabel = "";
        if (hasCompletedScenes && jobData?.inputPayload?.projectId && jobData?.userId) {
            console.warn(`[Curation Backend] Partial hop failure for scene ${targetSceneId}. Preserving completed scenes on project document.`);
            try {
                const liveProjSnap = await db
                    .collection("users")
                    .doc(jobData.userId)
                    .collection("projects")
                    .doc(jobData.inputPayload.projectId)
                    .get();
                if (liveProjSnap && liveProjSnap.exists) {
                    liveProjData = liveProjSnap.data();
                }
            }
            catch {
                // Fall back to initialProjectDocData if live read fails
            }
            const liveName = liveProjData?.name ??
                initialProjectDocData?.name ??
                jobData?.inputPayload?.projectName;
            survivingPayload = buildPartialHopFailureSurvivingPayload({
                allScenes: existingProjectScenes,
                failedSceneId: targetSceneId,
                detailsMap: existingProjectDetailsMap,
                liveDetailsCache: liveProjData?.detailsCache ?? initialProjectDocData?.detailsCache,
                canvasLayout: liveProjData?.canvasLayout ?? existingProjectCanvasLayout,
                existingCrossSceneLinks: liveProjData?.crossSceneLinks ?? initialProjectDocData?.crossSceneLinks,
                existingOverarchingRationale: liveProjData?.overarchingRationale ?? initialProjectDocData?.overarchingRationale,
                currentName: liveName,
                fallbackArtistsStr: artistList.join('::'),
            });
            if (survivingPayload) {
                const preservedTitles = [];
                for (const sc of survivingPayload.canonicalScenes) {
                    const title = (0, multiSceneUtils_1.generateProjectTitleFromScenes)([sc], survivingPayload.projectUpdate.detailsCache);
                    if (title && title !== 'Untitled Zcene' && !preservedTitles.includes(title)) {
                        preservedTitles.push(title);
                    }
                }
                preservedScenesLabel = preservedTitles.join(', ');
            }
        }
        const totalSunkApiUsage = (0, tokenWallet_1.mergeApiUsageMaps)(jobData?.inputPayload?.foregroundApiUsage, collectedTokens);
        const { costUsd: sunkCostUsd } = (0, tokenWallet_1.computeApiUsageCostUsd)(totalSunkApiUsage);
        let refundOutcome = { refundedTokens: 0, isFullRefund: !hasCompletedScenes };
        let uncompletedScenesRefundCost = undefined;
        if (jobData?.userId && jobData?.inputPayload?.curationSessionId) {
            uncompletedScenesRefundCost = (0, tokenWallet_1.computeUncompletedScenesRefundCost)({
                scenes: existingProjectScenes,
                targetSceneId,
                fallbackArtists: artistList,
                fallbackFilters: jobData?.inputPayload?.filters,
                batchHasPaidNonBridgeScene: typeof jobData?.inputPayload?.batchHasPaidNonBridgeScene === "boolean"
                    ? jobData.inputPayload.batchHasPaidNonBridgeScene
                    : undefined,
            });
            // Unified 100% session refund policy: any paid session that cannot deliver the full requested
            // Zcene refunds 100% of debited tokens (settlement + credited pre-flight), while bundled 0T
            // Bridge failures stay 0T.
            refundOutcome = uncompletedScenesRefundCost === 0
                ? await (0, tokenWallet_1.refundProjectSettlementOnError)({
                    uid: jobData.userId,
                    projectId: jobData.inputPayload?.projectId,
                    curationSessionId: jobData.inputPayload.curationSessionId,
                    refundAmountOverride: 0,
                    reason: `Column 3 Worker Failure for scene ${targetSceneId}`,
                    sunkCostUsd,
                    sunkApiUsage: totalSunkApiUsage,
                })
                : await (0, tokenWallet_1.refundProjectSettlementOnError)({
                    uid: jobData.userId,
                    projectId: jobData.inputPayload?.projectId,
                    curationSessionId: jobData.inputPayload.curationSessionId,
                    includePreFlightCredit: true,
                    reason: `Column 3 Worker Failure for scene ${targetSceneId}`,
                    sunkCostUsd,
                    sunkApiUsage: totalSunkApiUsage,
                });
        }
        if (jobData?.userId) {
            await (0, tokenWallet_1.recordCurationFailureAudit)({
                source: "column3_worker_error",
                uid: jobData.userId,
                projectId: jobData.inputPayload?.projectId || null,
                projectName: jobData.inputPayload?.projectName || artistList.join(", ") || null,
                seedArtists: artistList.join(", ") || null,
                failedArtist: failedArtistInfo.label,
                preservedScenes: preservedScenesLabel || null,
                technicalDetail: rawTechnicalDetail || null,
                jobId,
                curationSessionId: jobData.inputPayload?.curationSessionId || null,
                sceneId: targetSceneId,
                tokensRefunded: refundOutcome.refundedTokens,
                isFullRefund: refundOutcome.isFullRefund,
                reason: `Column 3 Worker Failure for scene ${targetSceneId}`,
                errorCode,
                errorMessage: userFacingErrorMessage,
                sunkApiUsage: totalSunkApiUsage,
            });
            await (0, tokenWallet_1.releaseCurationLock)(jobData.userId, jobData?.inputPayload?.curationSessionId);
        }
        await jobDocRef.update({
            status: "failed",
            errorMessage: userFacingErrorMessage,
            errorDetails: {
                rawMessage: error.message || String(error),
                statusCode: error.status || null,
                stack: error.stack || null
            },
            updatedAt: firestore_2.FieldValue.serverTimestamp(),
            completedAt: firestore_2.FieldValue.serverTimestamp(),
            expireAt: firestore_2.Timestamp.fromMillis(Date.now() + 24 * 60 * 60 * 1000)
        });
        if (jobData?.inputPayload?.projectId && jobData?.userId) {
            if (hasCompletedScenes && survivingPayload) {
                await updateProjectStatus(jobData.userId, jobData.inputPayload.projectId, {
                    ...survivingPayload.projectUpdate,
                    status: "completed",
                    activeJobId: null,
                    partialError: userFacingErrorMessage,
                    partialErrorRefundedTokens: uncompletedScenesRefundCost === 0
                        ? 0
                        : refundOutcome.refundedTokens > 0
                            ? refundOutcome.refundedTokens
                            : null,
                    partialErrorFailedArtist: failedArtistInfo.displayName || null,
                    partialErrorPreservedScenes: preservedScenesLabel || null,
                });
            }
            else {
                await updateProjectStatus(jobData.userId, jobData.inputPayload.projectId, {
                    status: "failed",
                    errorMessage: userFacingErrorMessage,
                    activeJobId: null
                });
            }
        }
    }
});
//# sourceMappingURL=processCurationJob.js.map