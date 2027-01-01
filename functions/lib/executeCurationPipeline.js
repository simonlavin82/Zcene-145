"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.executeCurationPipeline = exports.validateSeedOriginCallable = exports.shouldAdoptCanonicalSlugCandidate = exports.canonicalizeArtistSlugWithOrigin = exports.stripCountrySlug = void 0;
exports.resolveSceneTopologyBackend = resolveSceneTopologyBackend;
exports.formatDeduplicatedReceiptSeeds = formatDeduplicatedReceiptSeeds;
exports.resolveBatchTargetScene = resolveBatchTargetScene;
exports.mergeTargetSceneForPipeline = mergeTargetSceneForPipeline;
exports.computePipelineSettlementPlan = computePipelineSettlementPlan;
exports.resolvePipelineWorkerRouting = resolvePipelineWorkerRouting;
const https_1 = require("firebase-functions/v2/https");
const app_1 = require("firebase-admin/app");
const firestore_1 = require("firebase-admin/firestore");
const curatorService_1 = require("./services/curatorService");
const genreNormalization_1 = require("./shared/genreNormalization");
const cacheQualification_1 = require("./services/cacheQualification");
const isoCountries_1 = require("./shared/isoCountries");
Object.defineProperty(exports, "canonicalizeArtistSlugWithOrigin", { enumerable: true, get: function () { return isoCountries_1.canonicalizeArtistSlugWithOrigin; } });
Object.defineProperty(exports, "shouldAdoptCanonicalSlugCandidate", { enumerable: true, get: function () { return isoCountries_1.shouldAdoptCanonicalSlugCandidate; } });
const tokenEconomy_1 = require("./shared/tokenEconomy");
const originNormalization_1 = require("./shared/originNormalization");
const multiSceneUtils_1 = require("./shared/multiSceneUtils");
const tokenWallet_1 = require("./tokenWallet");
const extractPipelineErrorCode = (err, fallback = "COLUMN2_ERROR") => {
    const msg = String(err?.message || err || "");
    const codeMatch = msg.match(/\b(CATALOG_VERIFICATION_TIMEOUT|INSUFFICIENT_VERIFIED_SCENE_PEERS|UNVERIFIED_SEED_ENTITY|CURATION_SEED_COOLDOWN|CURATION_DAILY_FAILURE_LIMIT|ACTIVE_CURATION_IN_PROGRESS)\b/);
    return codeMatch ? codeMatch[1] : fallback;
};
if ((0, app_1.getApps)().length === 0) {
    (0, app_1.initializeApp)();
}
const db = (0, firestore_1.getFirestore)();
try {
    db.settings({ ignoreUndefinedProperties: true });
}
catch (e) {
    // Ignore if already set by another function module
}
exports.stripCountrySlug = isoCountries_1.stripCountrySlug;
async function resolveSceneTopologyBackend(params) {
    const { db, artistList, filters = {}, seedNamesMap = {}, disambiguationHints = {}, disambiguationGenres = {}, originalQueries = {}, cachedSubgraphsContext, baseGraph, intent, isBridgeScene = false, elasticBridgeContext, } = params;
    const sanitizedFilters = (0, cacheQualification_1.sanitizeDiscoveryFilters)(filters);
    const hasActiveFilters = (0, cacheQualification_1.hasActiveDiscoveryFilters)(sanitizedFilters);
    const detailsCacheEntries = [];
    const collectedTokens = {};
    const localUsageCollector = {
        push: (model, usage) => {
            if (!collectedTokens[model])
                collectedTokens[model] = { prompt: 0, candidates: 0, total: 0 };
            collectedTokens[model].prompt += usage.promptTokenCount || 0;
            collectedTokens[model].candidates += usage.candidatesTokenCount || 0;
            collectedTokens[model].total += usage.totalTokenCount || 0;
            if (params.usageCollector)
                params.usageCollector.push(model, usage);
        }
    };
    if (elasticBridgeContext) {
        const rawElastic = await (0, curatorService_1.generateElasticBridgeGraphBackend)(elasticBridgeContext, localUsageCollector);
        const sanitized = (0, curatorService_1.sanitizeElasticBridgeTopology)({
            rawGraph: rawElastic.graphData,
            rawCrossSceneAnchors: rawElastic.crossSceneAnchors,
            bridgeMode: rawElastic.bridgeMode,
            directConnection: rawElastic.directConnection,
            bridgeContext: elasticBridgeContext,
            targetSceneId: elasticBridgeContext.targetSceneId,
        });
        const bridgeOutcomeHint = sanitized.survivingArtistCount > 0
            ? 'populated'
            : rawElastic.canUseDirectConnection && rawElastic.bridgeMode === 'direct_connection'
                ? 'direct_connection'
                : 'no_bridge';
        console.log(`[Elastic Bridge Phase 1 Telemetry] ${JSON.stringify({
            sceneId: elasticBridgeContext.targetSceneId,
            isReroll: Boolean(elasticBridgeContext.priorFailedDraftContext),
            canUseDirectConnection: rawElastic.canUseDirectConnection,
            bridgeMode: rawElastic.bridgeMode,
            bridgeOutcomeHint,
            finishReason: rawElastic.finishReason,
            usedRepairJson: Boolean(rawElastic.usedRepairJson),
            didRetryLazyPunt: Boolean(rawElastic.didRetryLazyPunt),
            retryReason: rawElastic.retryReason || '',
            rawNodeCount: sanitized.rawNodeCount,
            rawArtistCount: sanitized.rawArtistCount,
            rawLabelCount: sanitized.rawLabelCount,
            rawLinkCount: sanitized.rawLinkCount,
            strippedDuplicateCount: sanitized.strippedDuplicateIds.length,
            strippedDuplicateIds: sanitized.strippedDuplicateIds,
            survivingArtistCount: sanitized.survivingArtistCount,
            survivingLabelCount: sanitized.survivingLabelCount,
            survivingLinkCount: sanitized.survivingLinkCount,
            survivingArtistLinkCount: sanitized.survivingArtistLinkCount,
            rawAnchorCount: sanitized.rawAnchorCount,
            validAnchorCount: sanitized.bridgeCrossSceneLinks.length,
            anchoredFlankSceneIds: sanitized.anchoredFlankSceneIds,
            rejectedAnchorCount: sanitized.rejectedAnchorCount,
            phase1Usage: rawElastic.phase1Usage,
            corridorRationale: rawElastic.corridorRationale || '',
        })}`);
        return {
            finalGraph: sanitized.graphData,
            resolvedSeedArray: [],
            seedStubs: {},
            detailsCacheEntries: [],
            determinedGenerationType: "Complex Generation",
            collectedTokens,
            bridgeCrossSceneLinks: sanitized.bridgeCrossSceneLinks,
            isDirectConnection: sanitized.isDirectConnection,
            bridgeOutcomeHint,
            corridorRationale: rawElastic.corridorRationale,
            directConnectionReason: rawElastic.directConnectionReason,
        };
    }
    const usageCollector = params.usageCollector || {
        push: (model, usage) => {
            if (!collectedTokens[model])
                collectedTokens[model] = { prompt: 0, candidates: 0, total: 0 };
            collectedTokens[model].prompt += usage.promptTokenCount;
            collectedTokens[model].candidates += usage.candidatesTokenCount;
            collectedTokens[model].total += usage.totalTokenCount;
        }
    };
    const resolvedSeedArray = [];
    const seedStubs = {};
    let needsProGeneration = false;
    let hasStubHit = false;
    let hasCacheMiss = false;
    const cachedDocsData = {};
    const lookupUnambiguousSeedHint = (map, seedRaw, seedNormVal, preliminaryBareVal, strippedSeedVal, requireUniqueIso) => {
        if (!map)
            return null;
        const directKeys = [seedNormVal, strippedSeedVal, preliminaryBareVal, seedRaw].filter(Boolean);
        for (const k of directKeys) {
            if (map[k]) {
                return { key: k, value: map[k] };
            }
        }
        const matches = [];
        for (const [k, v] of Object.entries(map)) {
            if (!v || k.startsWith("__MAP__"))
                continue;
            if ((0, isoCountries_1.isEntitySeedMatch)(seedNormVal, k)) {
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
                const iso = (0, isoCountries_1.normalizeIsoCode)((0, curatorService_1.extractCountrySlug)(m.value));
                if (iso)
                    distinctIsos.add(iso);
            }
            if (distinctIsos.size === 1) {
                return matches[0];
            }
        }
        return null;
    };
    for (const seed of artistList) {
        const seedNorm = (0, curatorService_1.normalizeArtistId)(seed);
        const preliminaryBare = (0, curatorService_1.normalizeArtistId)((0, isoCountries_1.stripCountrySlug)(seed));
        const hintCountryMatch = lookupUnambiguousSeedHint(disambiguationHints, seed, seedNorm, preliminaryBare, null, true);
        const hintCountry = hintCountryMatch?.value || null;
        const seedDisplayHint = seedNamesMap[seedNorm] ||
            seedNamesMap[preliminaryBare] ||
            seedNamesMap[seed] ||
            seedNamesMap[seed.toLowerCase()] ||
            (hintCountryMatch?.key ? seedNamesMap[hintCountryMatch.key] : undefined) ||
            seed;
        const expectedSeedIso = (0, isoCountries_1.resolveCanonicalNodeCountryIso)({
            entityId: seed,
            displayName: seedDisplayHint,
            originHint: hintCountry,
        });
        const strippedSeed = (0, curatorService_1.normalizeArtistId)((0, isoCountries_1.stripCountrySlug)(seed, expectedSeedIso || hintCountry));
        const hintGenreMatch = lookupUnambiguousSeedHint(disambiguationGenres, seed, seedNorm, preliminaryBare, strippedSeed, false);
        const hintGenre = hintGenreMatch?.value ||
            (hintCountryMatch?.key && disambiguationGenres ? disambiguationGenres[hintCountryMatch.key] : null) ||
            null;
        let cachedDetails = null;
        let resolvedSeedNorm = expectedSeedIso
            ? (0, isoCountries_1.canonicalizeEntitySlugWithCountry)(seedNorm, expectedSeedIso, seedDisplayHint)
            : seedNorm;
        try {
            let effectiveStrippedSeed = strippedSeed;
            let dedupQuery = await db.collection("artists")
                .where("artistId", ">=", strippedSeed)
                .where("artistId", "<=", `${strippedSeed}\uf8ff`)
                .limit(10)
                .get();
            if (dedupQuery.empty) {
                const strippedSeedNoThe = (0, isoCountries_1.stripLeadingTheFromSlug)(strippedSeed);
                if (strippedSeedNoThe && strippedSeedNoThe !== strippedSeed) {
                    effectiveStrippedSeed = strippedSeedNoThe;
                    dedupQuery = await db.collection("artists")
                        .where("artistId", ">=", strippedSeedNoThe)
                        .where("artistId", "<=", `${strippedSeedNoThe}\uf8ff`)
                        .limit(10)
                        .get();
                }
            }
            if (!dedupQuery.empty) {
                const hasAmbiguousSibling = (0, isoCountries_1.inspectSlugDedupAmbiguity)(dedupQuery.docs.map(d => ({ id: d.id, data: d.data() })), effectiveStrippedSeed);
                for (const snap of dedupQuery.docs) {
                    const snapData = snap.data();
                    if (!(0, isoCountries_1.shouldAdoptCanonicalSlugCandidate)(expectedSeedIso, snap.id, snapData, effectiveStrippedSeed, { hasAmbiguousSibling, isSeed: true })) {
                        continue;
                    }
                    if (snap.id !== seedNorm && snapData.artistId) {
                        if (snapData.graphData) {
                            resolvedSeedNorm = snap.id;
                            break;
                        }
                        resolvedSeedNorm = snap.id;
                    }
                }
            }
        }
        catch (dedupErr) {
            console.warn(`[resolveSceneTopologyBackend] Seed slug dedup query failed for "${seedNorm}", proceeding with derived ID:`, dedupErr);
        }
        // Single-authority Rule 17/36: bare router stubs are minted strictly post-verification in Step 6.
        let hasGraphData = false;
        try {
            let cacheDoc = await db.collection("artists").doc(resolvedSeedNorm).get();
            if (cacheDoc.exists) {
                let cacheData = cacheDoc.data();
                if (cacheData && cacheData.redirectTo && cacheData.redirectTo !== resolvedSeedNorm) {
                    const redirectIso = (0, isoCountries_1.extractTrailingCountryIso)(cacheData.redirectTo);
                    const isValidRedirect = Boolean((0, isoCountries_1.areCountryIsosCompatible)(expectedSeedIso, redirectIso) &&
                        (!redirectIso || (/-[a-z]{2}$/i.test(cacheData.redirectTo) && !cacheData.redirectTo.endsWith('-uk'))));
                    if (isValidRedirect) {
                        const targetDoc = await db.collection("artists").doc(cacheData.redirectTo).get();
                        if (targetDoc.exists) {
                            resolvedSeedNorm = cacheData.redirectTo;
                            cacheDoc = targetDoc;
                            cacheData = targetDoc.data();
                        }
                    }
                    else if (expectedSeedIso) {
                        const hintedCanonicalId = `${strippedSeed}-${expectedSeedIso}`;
                        const hintedDoc = await db.collection("artists").doc(hintedCanonicalId).get();
                        if (hintedDoc.exists) {
                            resolvedSeedNorm = hintedCanonicalId;
                            cacheDoc = hintedDoc;
                            cacheData = hintedDoc.data();
                        }
                        else {
                            cacheData = undefined;
                        }
                    }
                }
                else if (cacheData?._isStub && expectedSeedIso) {
                    const hintedCanonicalId = `${strippedSeed}-${expectedSeedIso}`;
                    const hintedDoc = await db.collection("artists").doc(hintedCanonicalId).get();
                    if (hintedDoc.exists) {
                        resolvedSeedNorm = hintedCanonicalId;
                        cacheDoc = hintedDoc;
                        cacheData = hintedDoc.data();
                    }
                }
                if (cacheData) {
                    cachedDocsData[resolvedSeedNorm] = cacheData;
                    if (cacheData.graphData) {
                        const rawGraph = typeof cacheData.graphData === 'string' ? JSON.parse(cacheData.graphData) : cacheData.graphData;
                        if (rawGraph && rawGraph.nodes && rawGraph.nodes.length > 0) {
                            hasGraphData = true;
                        }
                    }
                    if (cacheData.detailsCache) {
                        cachedDetails = typeof cacheData.detailsCache === 'string' ? JSON.parse(cacheData.detailsCache) : cacheData.detailsCache;
                        if (Array.isArray(cachedDetails) && cachedDetails.length > 0) {
                            const match = cachedDetails.find((item) => (0, curatorService_1.normalizeArtistId)(item[0]) === resolvedSeedNorm);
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
        }
        catch (e) {
            console.warn(`[resolveSceneTopologyBackend] Failed cache lookup for ${resolvedSeedNorm}`, e);
        }
        const qualificationIso = expectedSeedIso || (0, isoCountries_1.extractTrailingCountryIso)(resolvedSeedNorm);
        if ((0, cacheQualification_1.isFullyQualifiedEntityProfile)(cachedDetails, false, qualificationIso, { requireMembersAndPeers: true })) {
            const cachedArtistName = typeof cachedDetails?.details?.artist === 'string' && cachedDetails.details.artist.trim()
                ? cachedDetails.details.artist.trim()
                : null;
            const cleanHitName = cachedArtistName || seedNamesMap[resolvedSeedNorm] || seedNamesMap[seedNorm] || seedNamesMap[seed.toLowerCase()] || seed;
            seedNamesMap[resolvedSeedNorm] = cleanHitName;
            seedNamesMap[seedNorm] = cleanHitName;
            if (hasGraphData) {
                resolvedSeedArray.push({
                    id: resolvedSeedNorm,
                    name: cleanHitName,
                    origin: cachedDetails.details.origin || "",
                    genre: cachedDetails.details.genre || "",
                    isCacheHit: true
                });
                detailsCacheEntries.push([resolvedSeedNorm, cachedDetails]);
            }
            else {
                needsProGeneration = true;
                hasStubHit = true;
                resolvedSeedArray.push({
                    id: resolvedSeedNorm,
                    name: cleanHitName,
                    origin: cachedDetails.details.origin || "",
                    genre: cachedDetails.details.genre || "",
                    isCacheHit: true
                });
                detailsCacheEntries.push([resolvedSeedNorm, cachedDetails]);
            }
        }
        else {
            needsProGeneration = true;
            hasCacheMiss = true;
            // V47.18 (Pillar B): Lock pre-validated seed identity in Column 2.
            // When a cold or degraded seed already arrives from Box 4 (<ConsolidatedValidationModal>)
            // with a valid trailing ISO country code, origin hint, genre hint, and display name,
            // honor its locked identity directly without invoking a redundant second Flash call.
            const lockedDisplayName = seedNamesMap[resolvedSeedNorm] ||
                seedNamesMap[seedNorm] ||
                seedNamesMap[strippedSeed] ||
                seedNamesMap[preliminaryBare] ||
                seedNamesMap[seed] ||
                seedNamesMap[seed.toLowerCase()] ||
                (typeof cachedDetails?.details?.artist === "string" ? cachedDetails.details.artist.trim() : "");
            const resolvedTrailingIso = (0, isoCountries_1.extractTrailingCountryIso)(resolvedSeedNorm);
            const lockedOriginHint = hintCountry ||
                (typeof cachedDetails?.details?.origin === "string" ? cachedDetails.details.origin.trim() : "");
            const lockedGenreHint = hintGenre ||
                (disambiguationGenres && disambiguationGenres[resolvedSeedNorm]) ||
                (typeof cachedDetails?.details?.genre === "string" ? cachedDetails.details.genre.trim() : "");
            const hasLockedPreFlightIdentity = Boolean(resolvedTrailingIso &&
                !resolvedSeedNorm.endsWith("-uk") &&
                !(0, isoCountries_1.isBareDisplayNameIsoCollision)(resolvedSeedNorm, lockedDisplayName) &&
                lockedOriginHint &&
                lockedOriginHint.trim() &&
                lockedOriginHint.trim() !== "Unknown" &&
                (0, isoCountries_1.doesOriginMatchExpectedIso)(lockedOriginHint, resolvedTrailingIso) &&
                lockedGenreHint &&
                lockedGenreHint.trim() &&
                lockedGenreHint.trim() !== "Unknown" &&
                lockedDisplayName &&
                lockedDisplayName.trim());
            if (hasLockedPreFlightIdentity) {
                const cleanLockedName = lockedDisplayName.trim();
                const cleanLockedOrigin = lockedOriginHint.trim();
                const cleanLockedGenre = lockedGenreHint.trim();
                console.log(`[Phase 1] Pre-validated seed identity locked for "${resolvedSeedNorm}" ("${cleanLockedName}", ${cleanLockedOrigin}, ${cleanLockedGenre}). Bypassing redundant Flash re-validation.`);
                seedNamesMap[resolvedSeedNorm] = cleanLockedName;
                seedNamesMap[seedNorm] = cleanLockedName;
                resolvedSeedArray.push({
                    id: resolvedSeedNorm,
                    name: cleanLockedName,
                    origin: cleanLockedOrigin,
                    genre: cleanLockedGenre,
                    isCacheHit: false,
                });
                seedStubs[resolvedSeedNorm] = {
                    _isStub: true,
                    summary: "Awaiting Deep Cut analysis...",
                    imageUrl: null,
                    details: {
                        genre: cleanLockedGenre,
                        origin: cleanLockedOrigin,
                        founded: "Unknown",
                        notableArtists: [],
                    },
                    discography: [],
                    links: [],
                };
            }
            else {
                let validationResult = null;
                const effectiveGenreHint = hintGenre || "Unknown";
                const rawId = seedNamesMap[resolvedSeedNorm] ||
                    seedNamesMap[seedNorm] ||
                    (originalQueries && (originalQueries[seedNorm] || originalQueries[strippedSeed])) ||
                    strippedSeed;
                const valResult = await (0, curatorService_1.validateSeedOriginBackend)(rawId || seed, hintCountry ? { originHint: hintCountry, genreHint: effectiveGenreHint } : undefined);
                validationResult = valResult;
                if (valResult.apiUsage) {
                    usageCollector.push(valResult.apiUsage.model, valResult.apiUsage);
                }
                if (validationResult.isValid) {
                    const bareNormId = (0, curatorService_1.normalizeArtistId)(validationResult.id);
                    const normId = (0, isoCountries_1.canonicalizeArtistSlugWithOrigin)(bareNormId, validationResult.origin);
                    const cleanMissName = seedNamesMap[normId] || seedNamesMap[bareNormId] || seedNamesMap[seedNorm] || seedNamesMap[seed.toLowerCase()] || validationResult.id;
                    resolvedSeedArray.push({
                        id: normId,
                        name: cleanMissName,
                        origin: validationResult.origin,
                        genre: validationResult.genre,
                        isCacheHit: false
                    });
                    seedStubs[normId] = {
                        _isStub: true,
                        summary: "Awaiting Deep Cut analysis...",
                        imageUrl: null,
                        details: {
                            genre: validationResult.genre || "Unknown",
                            origin: validationResult.origin || "Unknown",
                            founded: "Unknown",
                            notableArtists: []
                        },
                        discography: [],
                        links: []
                    };
                }
                else {
                    throw new https_1.HttpsError("failed-precondition", `Validation failed for root artist: ${seed}.`);
                }
            }
        }
    }
    const isComplexGeneration = artistList.length > 1 || hasActiveFilters || isBridgeScene;
    if (isComplexGeneration || intent === 'cache_upgrade') {
        needsProGeneration = true;
    }
    let finalGraph = (!isComplexGeneration && baseGraph) ? baseGraph : { nodes: [], links: [] };
    if (needsProGeneration) {
        // Strictly scope Step 1 disambiguation hints to the active scene's seeds so project-wide
        // sibling-root hints carried across batched hops never bleed into single-root scenes.
        const disambiguationHintsForPrompt = {};
        const activeSeedKeys = new Set();
        const registerActiveSeedKeys = (raw) => {
            if (!raw)
                return;
            const norm = (0, curatorService_1.normalizeArtistId)(raw);
            if (!norm)
                return;
            activeSeedKeys.add(norm);
            const bare = (0, curatorService_1.normalizeArtistId)((0, isoCountries_1.stripCountrySlug)(norm));
            if (bare) {
                activeSeedKeys.add(bare);
                const bareNoThe = (0, isoCountries_1.stripLeadingTheFromSlug)(bare);
                if (bareNoThe)
                    activeSeedKeys.add(bareNoThe);
            }
            const normNoThe = (0, isoCountries_1.stripLeadingTheFromSlug)(norm);
            if (normNoThe)
                activeSeedKeys.add(normNoThe);
        };
        for (const seed of artistList) {
            registerActiveSeedKeys(seed);
        }
        for (const seedItem of resolvedSeedArray) {
            registerActiveSeedKeys(seedItem.id);
            registerActiveSeedKeys(seedItem.name);
            const bareKey = (0, isoCountries_1.stripCountrySlug)((0, curatorService_1.normalizeArtistId)(seedItem.id));
            const nameNormKey = seedItem.name ? (0, curatorService_1.normalizeArtistId)(seedItem.name) : '';
            if (seedItem.origin || seedItem.genre) {
                const lockLine = `Artist "${seedItem.name}": Origin "${seedItem.origin || "Unknown"}", Genre "${seedItem.genre || "Unknown"}"`;
                disambiguationHintsForPrompt[seedItem.id] = lockLine;
                if (bareKey) {
                    disambiguationHintsForPrompt[bareKey] = lockLine;
                }
                if (nameNormKey && !disambiguationHintsForPrompt[nameNormKey]) {
                    disambiguationHintsForPrompt[nameNormKey] = lockLine;
                }
            }
            else if (disambiguationHints) {
                const fallbackHint = disambiguationHints[seedItem.id] ||
                    (bareKey ? disambiguationHints[bareKey] : undefined) ||
                    (nameNormKey ? disambiguationHints[nameNormKey] : undefined);
                if (fallbackHint) {
                    disambiguationHintsForPrompt[seedItem.id] = fallbackHint;
                    if (bareKey) {
                        disambiguationHintsForPrompt[bareKey] = fallbackHint;
                    }
                }
            }
        }
        if (disambiguationHints) {
            for (const [key, val] of Object.entries(disambiguationHints)) {
                if (!key.startsWith('__MAP__') || !val)
                    continue;
                const normMapTarget = (0, curatorService_1.normalizeArtistId)(key.slice('__MAP__'.length));
                const normVal = (0, curatorService_1.normalizeArtistId)(val);
                const bareVal = (0, curatorService_1.normalizeArtistId)((0, isoCountries_1.stripCountrySlug)(normVal));
                if (activeSeedKeys.has(normMapTarget) ||
                    activeSeedKeys.has(normVal) ||
                    (bareVal && activeSeedKeys.has(bareVal))) {
                    disambiguationHintsForPrompt[key] = val;
                }
            }
        }
        const displayArtistsForPrompt = resolvedSeedArray.length > 0
            ? resolvedSeedArray.map(s => s.name || s.id).join('::')
            : artistList.join('::');
        const result = await (0, curatorService_1.generateGraphDataBackend)(displayArtistsForPrompt, sanitizedFilters, isComplexGeneration ? undefined : cachedSubgraphsContext, isComplexGeneration ? undefined : baseGraph, disambiguationHintsForPrompt);
        finalGraph = result.graphData;
        if (result.apiUsage) {
            usageCollector.push(result.apiUsage.model, result.apiUsage);
        }
    }
    else if (!baseGraph || baseGraph.nodes.length === 0) {
        const seedNorm = resolvedSeedArray[0]?.id || (0, curatorService_1.normalizeArtistId)(artistList[0]);
        const cacheData = cachedDocsData[seedNorm] || cachedDocsData[(0, curatorService_1.normalizeArtistId)(artistList[0])] || null;
        if (cacheData) {
            if (cacheData && cacheData.graphData) {
                const rawGraph = typeof cacheData.graphData === 'string' ? JSON.parse(cacheData.graphData) : cacheData.graphData;
                finalGraph = JSON.parse(JSON.stringify(rawGraph));
                if (cacheData.synthesisRationale || rawGraph.synthesisRationale) {
                    finalGraph.synthesisRationale = cacheData.synthesisRationale || rawGraph.synthesisRationale;
                }
            }
        }
    }
    if (finalGraph.nodes) {
        (0, isoCountries_1.inferNodeOriginsFromCountryLinks)(finalGraph.nodes, finalGraph.links);
        const idRewriteMap = new Map();
        const dedupedNodesById = new Map();
        for (const n of finalGraph.nodes) {
            if (n.type) {
                n.type = n.type.toLowerCase();
            }
            else {
                n.type = 'artist';
            }
            const originalId = n.id;
            const originalNormId = (0, curatorService_1.normalizeArtistId)(n.id);
            let newId = originalNormId;
            if (n.type === 'genre') {
                newId = (0, genreNormalization_1.normalizeGenreId)(n.label || n.id) || originalNormId;
                n.label = (0, genreNormalization_1.formatGenreDisplayLabel)(n.label || n.id, newId);
            }
            else if (n.type === 'label') {
                newId = (0, curatorService_1.normalizeLabelId)(n.label || n.id) || originalNormId;
            }
            else {
                const seedMatch = resolvedSeedArray.find(s => (0, isoCountries_1.isEntitySeedMatch)(s.id, originalNormId));
                if (seedMatch) {
                    if (seedMatch.origin) {
                        n.origin = seedMatch.origin;
                    }
                    if (seedMatch.genre && !n.genre) {
                        n.genre = seedMatch.genre;
                    }
                    newId = seedMatch.id;
                }
                else if (n.type === 'artist' && n.origin) {
                    newId = (0, isoCountries_1.canonicalizeArtistSlugWithOrigin)(originalNormId, n.origin, n.label);
                }
            }
            if (newId !== originalId) {
                idRewriteMap.set(originalId, newId);
            }
            n.id = newId;
            const existing = dedupedNodesById.get(newId);
            if (!existing) {
                dedupedNodesById.set(newId, n);
            }
            else {
                if (!existing.narrativeSnippet && n.narrativeSnippet) {
                    existing.narrativeSnippet = n.narrativeSnippet;
                }
                if (!existing.label && n.label) {
                    existing.label = n.label;
                }
            }
        }
        finalGraph.nodes = Array.from(dedupedNodesById.values());
        if (finalGraph.links) {
            const seenLinkKeys = new Set();
            const cleanedLinks = [];
            for (const link of finalGraph.links) {
                const sId = typeof link.source === 'object' && link.source !== null ? link.source.id : link.source;
                const tId = typeof link.target === 'object' && link.target !== null ? link.target.id : link.target;
                link.source = (idRewriteMap.size > 0 && idRewriteMap.has(sId)) ? idRewriteMap.get(sId) : sId;
                link.target = (idRewriteMap.size > 0 && idRewriteMap.has(tId)) ? idRewriteMap.get(tId) : tId;
                if (!link.source || !link.target || link.source === link.target)
                    continue;
                const pairKey = [link.source, link.target].sort().join('--');
                if (seenLinkKeys.has(pairKey))
                    continue;
                seenLinkKeys.add(pairKey);
                cleanedLinks.push(link);
            }
            finalGraph.links = cleanedLinks;
        }
        for (const seed of artistList) {
            const seedNorm = (0, curatorService_1.normalizeArtistId)(seed);
            const resolvedSeed = resolvedSeedArray.find(r => (0, isoCountries_1.isEntitySeedMatch)(r.id, seedNorm) || (0, curatorService_1.normalizeArtistId)(r.name) === seedNorm || r.id === seedNorm);
            const sluggedSeedNorm = resolvedSeed ? resolvedSeed.id : seedNorm;
            const seedNode = finalGraph.nodes.find((n) => (n.type === 'artist' || !n.type) &&
                ((0, isoCountries_1.isEntitySeedMatch)(sluggedSeedNorm, n.id) || (0, isoCountries_1.isEntitySeedMatch)(seedNorm, n.id) || (0, isoCountries_1.isEntitySeedMatch)(seedNorm, n.label || '')));
            if (seedNode) {
                if (resolvedSeed?.name) {
                    seedNode.label = resolvedSeed.name;
                }
                if (seedNode.id !== sluggedSeedNorm) {
                    const oldId = seedNode.id;
                    seedNode.id = sluggedSeedNorm;
                    seedNode.label = resolvedSeed ? resolvedSeed.name : seed;
                    if (resolvedSeed?.origin)
                        seedNode.origin = resolvedSeed.origin;
                    if (finalGraph.links) {
                        for (const link of finalGraph.links) {
                            if (link.source === oldId)
                                link.source = sluggedSeedNorm;
                            if (link.target === oldId)
                                link.target = sluggedSeedNorm;
                        }
                    }
                }
            }
        }
    }
    let determinedGenerationType = "Direct Hit";
    if (artistList.length > 1 || hasActiveFilters) {
        determinedGenerationType = "Complex Generation";
    }
    else if (needsProGeneration) {
        if (hasStubHit && !hasCacheMiss) {
            determinedGenerationType = "Partial Generation";
        }
        else {
            determinedGenerationType = "Root Generation";
        }
    }
    return {
        finalGraph,
        resolvedSeedArray,
        seedStubs,
        detailsCacheEntries,
        determinedGenerationType,
        collectedTokens,
    };
}
exports.validateSeedOriginCallable = (0, https_1.onCall)({
    secrets: ["GEMINI_API_KEY"],
    timeoutSeconds: 60,
    memory: "512MiB",
    maxInstances: 20,
    cors: tokenWallet_1.ALLOWED_CORS_ORIGINS,
    enforceAppCheck: tokenWallet_1.ENFORCE_APP_CHECK,
}, async (request) => {
    const caller = (0, tokenWallet_1.requireAuthenticatedCaller)(request);
    const { seed, bundledSeedsLabel, originHint, genreHint, curationSessionId, mode, expectedProjectCost, rejectedItunesArtistIds, } = request.data || {};
    if (!seed || typeof seed !== "string" || !seed.trim() || seed.length > 160) {
        throw new https_1.HttpsError("invalid-argument", "Missing or invalid seed in payload");
    }
    if (typeof bundledSeedsLabel === "string" && bundledSeedsLabel.length > 320) {
        throw new https_1.HttpsError("invalid-argument", "bundledSeedsLabel exceeds maximum length.");
    }
    if (typeof originHint === "string" && originHint.length > 120) {
        throw new https_1.HttpsError("invalid-argument", "originHint exceeds maximum length.");
    }
    if (typeof genreHint === "string" && genreHint.length > 120) {
        throw new https_1.HttpsError("invalid-argument", "genreHint exceeds maximum length.");
    }
    if (Array.isArray(rejectedItunesArtistIds) && rejectedItunesArtistIds.length > 20) {
        throw new https_1.HttpsError("invalid-argument", "Too many rejectedItunesArtistIds.");
    }
    const normalizedRejectedIds = Array.isArray(rejectedItunesArtistIds)
        ? Array.from(new Set(rejectedItunesArtistIds
            .map((id) => Number(id))
            .filter((id) => Number.isFinite(id) && id > 0)))
        : [];
    // Rule 18 & 43: Atomic 1-Token Non-Refundable Pre-Flight / Escape-Hatch Lookup Fee (Admin bypassed)
    const resolvedMode = originHint || mode === "escape_hatch" ? "escape_hatch" : "initial_preflight";
    const effectiveLabel = (resolvedMode === "initial_preflight" && typeof bundledSeedsLabel === "string" && bundledSeedsLabel.trim())
        ? bundledSeedsLabel.trim()
        : String(seed).trim();
    const lookupBilling = await (0, tokenWallet_1.chargePreFlightLookupIfNeeded)({
        caller,
        curationSessionId,
        mode: resolvedMode,
        expectedProjectCost: expectedProjectCost === 10 ? 10 : 5,
        seedLabel: effectiveLabel,
    });
    try {
        const validationResult = await (0, curatorService_1.validateSeedOriginBackend)(seed, { originHint, genreHint });
        // Persist Flash pre-flight micro-cost telemetry BEFORE any Rule 11 rejection or Box 4 cancellation
        await (0, tokenWallet_1.recordPreFlightApiUsage)({
            caller,
            curationSessionId: lookupBilling.curationSessionId,
            seedLabel: String(seed).trim(),
            isValid: Boolean(validationResult.isValid),
            apiUsage: validationResult.apiUsage,
        });
        const isEscapeHatchQuery = Boolean((typeof originHint === "string" && originHint.trim()) ||
            (typeof genreHint === "string" && genreHint.trim()) ||
            mode === "escape_hatch");
        const buildNotFoundMessage = () => {
            const cleanOriginHint = typeof originHint === "string" ? originHint.trim() : "";
            const cleanGenreHint = typeof genreHint === "string" ? genreHint.trim() : "";
            const hintDetail = [cleanOriginHint, cleanGenreHint].filter(Boolean).join(", ");
            return isEscapeHatchQuery
                ? `Still couldn't verify "${seed}"${hintDetail ? ` (${hintDetail})` : ""}. Check the spelling or try another artist.`
                : `Couldn't verify "${seed}". Zcene only maps artists with an established catalog. Check the spelling or try another act.`;
        };
        // V11.6 Fix 2B (Rule 11): Hard-block the pipeline for unrecognizable entities or failed bouncer re-queries.
        if (!validationResult.isValid) {
            console.warn(`[validateSeedOriginCallable] Rule 11 BLOCK: Seed "${seed}" returned isValid: false. Rejecting pipeline.`);
            throw new https_1.HttpsError("not-found", buildNotFoundMessage());
        }
        let isAmbiguous = !!(validationResult.hasCollision && validationResult.candidates && validationResult.candidates.length > 1);
        const applySnappedCanonicalIdentity = async (snappedDisplayName, candIndex = 0) => {
            const targetCandidate = Array.isArray(validationResult.candidates) ? validationResult.candidates[candIndex] : null;
            const rawCandidateOrigin = targetCandidate?.origin || validationResult.origin || "";
            const candidateOrigin = rawCandidateOrigin ? ((0, originNormalization_1.canonicalizeOriginString)(rawCandidateOrigin) || rawCandidateOrigin) : "";
            if (candIndex === 0 && candidateOrigin) {
                validationResult.origin = candidateOrigin;
            }
            const effectiveDisplayName = snappedDisplayName || targetCandidate?.name || validationResult.id;
            if (candIndex === 0) {
                if (effectiveDisplayName !== validationResult.id) {
                    console.log(`[validateSeedOriginCallable] [iTunes Proof Authority] Snapped "${validationResult.id}" -> "${effectiveDisplayName}"`);
                }
                validationResult.id = effectiveDisplayName;
            }
            const snappedBareSlug = (0, curatorService_1.normalizeArtistId)(effectiveDisplayName);
            let snappedTargetId = (0, isoCountries_1.canonicalizeArtistSlugWithOrigin)(snappedBareSlug, candidateOrigin);
            try {
                const snappedIso = (0, isoCountries_1.extractTrailingCountryIso)(snappedTargetId);
                const strippedNoThe = (0, isoCountries_1.stripLeadingTheFromSlug)(snappedBareSlug);
                const altBareSlug = strippedNoThe !== snappedBareSlug ? strippedNoThe : `the-${snappedBareSlug}`;
                const altTargetId = snappedIso && altBareSlug !== snappedBareSlug
                    ? `${altBareSlug}-${snappedIso}`
                    : null;
                const primarySnap = await db.collection("artists").doc(snappedTargetId).get();
                const primaryData = primarySnap.exists ? primarySnap.data() : null;
                const isPrimaryNonStub = Boolean(primaryData && !primaryData._isStub && !primaryData.redirectTo && !primaryData.isAmbiguous);
                if (!isPrimaryNonStub && altTargetId && altTargetId !== snappedTargetId) {
                    const altSnap = await db.collection("artists").doc(altTargetId).get();
                    const altData = altSnap.exists ? altSnap.data() : null;
                    const isAltNonStub = Boolean(altData && !altData._isStub && !altData.redirectTo && !altData.isAmbiguous);
                    if (isAltNonStub) {
                        console.log(`[validateSeedOriginCallable] [iTunes Cache Reuse] Adopting existing cached doc "${altTargetId}" for "${effectiveDisplayName}"`);
                        snappedTargetId = altTargetId;
                    }
                }
            }
            catch (cacheCheckErr) {
                console.warn(`[validateSeedOriginCallable] Non-fatal existing cache doc check warning:`, cacheCheckErr);
            }
            if (targetCandidate) {
                validationResult.candidates[candIndex] = {
                    ...targetCandidate,
                    id: snappedTargetId,
                    name: effectiveDisplayName,
                    ...(candidateOrigin ? { origin: candidateOrigin } : {}),
                };
            }
        };
        // Front-Door $0.00 Release-Anchored iTunes Catalog Proof (BOTH Initial Pre-Flight and Escape Hatch).
        // Fail-closed on 0 catalog matches (not-found) and on iTunes transport outages (unavailable).
        if (isAmbiguous) {
            const rawCandidates = Array.isArray(validationResult.candidates) ? validationResult.candidates : [];
            const proofs = await Promise.all(rawCandidates.map((cand) => (0, curatorService_1.verifySeedInItunesCatalogBackend)({
                artistName: cand?.name || validationResult.id,
                genre: cand?.genre || validationResult.genre || "",
                origin: cand?.origin || validationResult.origin || "",
                foundedYear: cand?.foundedYear || validationResult.foundedYear || "",
                knownReleases: Array.isArray(cand?.knownReleases) ? cand.knownReleases : (validationResult.knownReleases || []),
                disambiguationSnippet: cand?.disambiguationSnippet || "",
                isEscapeHatch: isEscapeHatchQuery,
                rejectedItunesArtistIds: isEscapeHatchQuery ? normalizedRejectedIds : [],
                timeoutMs: isEscapeHatchQuery ? 3500 : 2500,
            })));
            const anyUnavailable = proofs.some((p) => p.itunesUnavailable);
            const verifiedCandidates = [];
            for (let idx = 0; idx < rawCandidates.length; idx++) {
                const cand = rawCandidates[idx];
                const proof = proofs[idx];
                if (!proof?.verified)
                    continue;
                const updatedName = proof.verifiedDisplayName || cand.name;
                const canonicalCandOrigin = cand.origin ? ((0, originNormalization_1.canonicalizeOriginString)(cand.origin) || cand.origin) : cand.origin;
                const updatedSlug = (0, isoCountries_1.canonicalizeArtistSlugWithOrigin)((0, curatorService_1.normalizeArtistId)(updatedName), canonicalCandOrigin);
                verifiedCandidates.push({
                    ...cand,
                    id: updatedSlug,
                    name: updatedName,
                    origin: canonicalCandOrigin,
                    itunesArtistId: proof.itunesArtistId ?? null,
                });
            }
            if (verifiedCandidates.length === 0) {
                if (anyUnavailable) {
                    throw new https_1.HttpsError("unavailable", "Catalog verification is temporarily busy. Please try again in a moment.");
                }
                console.warn(`[validateSeedOriginCallable] Rule 11 BLOCK: Collision candidates for "${seed}" failed $0 iTunes catalog proof.`);
                throw new https_1.HttpsError("not-found", buildNotFoundMessage());
            }
            validationResult.candidates = verifiedCandidates;
            if (verifiedCandidates.length === 1) {
                const sole = verifiedCandidates[0];
                validationResult.hasCollision = false;
                validationResult.id = sole.name;
                validationResult.origin = sole.origin;
                validationResult.genre = sole.genre;
                validationResult.itunesArtistId = sole.itunesArtistId ?? null;
                isAmbiguous = false;
                await applySnappedCanonicalIdentity(sole.name, 0);
            }
            else {
                validationResult.itunesArtistId = verifiedCandidates[0]?.itunesArtistId ?? null;
            }
        }
        else if (validationResult.id) {
            const primaryCand = Array.isArray(validationResult.candidates) ? validationResult.candidates[0] : null;
            const proof = await (0, curatorService_1.verifySeedInItunesCatalogBackend)({
                artistName: validationResult.id,
                genre: validationResult.genre || "",
                origin: validationResult.origin || "",
                foundedYear: validationResult.foundedYear || primaryCand?.foundedYear || "",
                knownReleases: validationResult.knownReleases || primaryCand?.knownReleases || [],
                disambiguationSnippet: primaryCand?.disambiguationSnippet || "",
                isEscapeHatch: isEscapeHatchQuery,
                rejectedItunesArtistIds: isEscapeHatchQuery ? normalizedRejectedIds : [],
                timeoutMs: isEscapeHatchQuery ? 3500 : 2500,
            });
            if (proof.itunesUnavailable) {
                throw new https_1.HttpsError("unavailable", "Catalog verification is temporarily busy. Please try again in a moment.");
            }
            if (!proof.verified) {
                console.warn(`[validateSeedOriginCallable] Rule 11 BLOCK: Seed "${seed}" (${validationResult.origin || originHint || 'unknown'}) failed $0 iTunes catalog proof (${proof.reason || 'no_match'}).`);
                throw new https_1.HttpsError("not-found", buildNotFoundMessage());
            }
            validationResult.itunesArtistId = proof.itunesArtistId ?? null;
            if (Array.isArray(validationResult.candidates) && validationResult.candidates.length >= 1) {
                validationResult.candidates[0] = {
                    ...validationResult.candidates[0],
                    itunesArtistId: proof.itunesArtistId ?? null,
                };
            }
            await applySnappedCanonicalIdentity(proof.verifiedDisplayName || validationResult.id, 0);
        }
        // V11.6 Fix 2 / V47.13 / V47.18 / V47.19: Programmatically enforce correctedInput:
        // - Case-insensitive matches ("void" -> "Void", "The hives" -> "The Hives") or invalid results force correctedInput = false
        // - Single-artist canonical name / typo / article normalizations force correctedInput = true
        // - Colliding typos ("nrvana" -> "Nirvana", hasCollision: true) preserve Flash's correctedInput: true
        const isCaseInsensitiveMatch = String(seed).trim().toLowerCase() === String(validationResult.id || "").trim().toLowerCase();
        if (!validationResult.isValid || isCaseInsensitiveMatch) {
            validationResult.correctedInput = false;
        }
        else if (!validationResult.hasCollision && Boolean(String(validationResult.id || "").trim())) {
            validationResult.correctedInput = true;
            console.log(`[validateSeedOriginCallable] Canonical normalization applied: "${seed}" → "${validationResult.id}"`);
        }
        // V47.19 Read-Only Pre-Flight Gateway:
        // Never write speculative router stubs to /artists during pre-flight before the user confirms in Box 4
        // (preventing orphan stubs on Cancel/Escape Hatch and keeping post-canonicalization Direct Hit checks pure).
        // If an ambiguous router stub already exists in /artists from prior confirmed curations, merge its cached
        // candidates in-memory so the radio disambiguation card surfaces all known homonyms.
        if (!isEscapeHatchQuery && isAmbiguous) {
            try {
                const candidates = validationResult.candidates || [];
                const bareNormId = (0, curatorService_1.normalizeArtistId)(seed);
                const stubDocRef = db.collection("artists").doc(bareNormId);
                const existingSnap = await stubDocRef.get();
                const existingCandidates = existingSnap.exists && Array.isArray(existingSnap.data()?.candidates)
                    ? existingSnap.data().candidates
                    : [];
                if (existingCandidates.length > 0) {
                    const mergedCandidates = [...candidates];
                    for (const prev of existingCandidates) {
                        if (prev?.id && !mergedCandidates.some((c) => c?.id === prev.id)) {
                            mergedCandidates.push(prev);
                        }
                    }
                    validationResult.candidates = mergedCandidates;
                }
            }
            catch (stubReadErr) {
                console.warn(`[validateSeedOriginCallable] Non-fatal cached candidate read warning for "${seed}":`, stubReadErr);
            }
        }
        // Log typo corrections so operators can monitor misuse patterns.
        if (validationResult.correctedInput) {
            console.log(`[validateSeedOriginCallable] Typo correction applied: "${seed}" → "${validationResult.id}"`);
        }
        return {
            ...validationResult,
            curationSessionId: lookupBilling.curationSessionId,
            tokenBalance: lookupBilling.tokenBalance,
        };
    }
    catch (err) {
        // Clean bouncer rejections (not-found) retain the 1-Token lookup fee.
        if (err instanceof https_1.HttpsError && err.code === "not-found") {
            throw err;
        }
        const isItunesUnavailable = err instanceof https_1.HttpsError && err.code === "unavailable";
        const reason = isItunesUnavailable ? "itunes_unavailable" : "validation_service_error";
        let wasRefunded = false;
        if (lookupBilling.charged > 0 && lookupBilling.txId) {
            const refundOutcome = await (0, tokenWallet_1.refundPreFlightLookupOnTechnicalError)({
                uid: caller.uid,
                curationSessionId: lookupBilling.curationSessionId,
                debitTxId: lookupBilling.txId,
                mode: resolvedMode,
                amount: lookupBilling.charged,
                reason,
                seedLabel: effectiveLabel,
            });
            wasRefunded = refundOutcome.refundedTokens > 0;
        }
        const errorMessage = isItunesUnavailable
            ? wasRefunded
                ? "Catalog verification is temporarily busy. Your 1 token was refunded. Please try again in a moment."
                : "Catalog verification is temporarily busy. Please try again in a moment."
            : wasRefunded
                ? "Artist verification is temporarily unavailable. Your 1 token was refunded. Please try again in a moment."
                : "Artist verification is temporarily unavailable. Please try again in a moment.";
        throw new https_1.HttpsError("unavailable", errorMessage);
    }
});
/**
 * Deduplicates unique root artist display names across one or more scenes
 * (case-insensitive, preserving first-appearance order) and joins them with " + "
 * to match the Dashboard project title convention (e.g. "Radiohead + Madball").
 */
function formatDeduplicatedReceiptSeeds(sceneSeedLists, seedNamesMap = {}) {
    const seen = new Set();
    const uniqueNames = [];
    for (const seedList of sceneSeedLists) {
        if (!Array.isArray(seedList))
            continue;
        for (const rawSeed of seedList) {
            const trimmed = typeof rawSeed === "string" ? rawSeed.trim() : "";
            if (!trimmed)
                continue;
            const displayName = (seedNamesMap[trimmed] ||
                seedNamesMap[trimmed.toLowerCase()] ||
                trimmed).trim();
            if (!displayName)
                continue;
            const key = displayName.toLowerCase();
            if (!seen.has(key)) {
                seen.add(key);
                uniqueNames.push(displayName);
            }
        }
    }
    return uniqueNames.join(" + ");
}
function resolveBatchTargetScene(params) {
    const { updatedScenes, uncuratedScenesInBatch, isUpfrontBatch, requestedTargetSceneId, requestedSceneIndex, requestedArtistList, requestedFilters, } = params;
    const baseTargetSceneId = requestedTargetSceneId || "scene-1";
    let targetSceneId = baseTargetSceneId;
    if (isUpfrontBatch && uncuratedScenesInBatch.length > 0) {
        const requestedIsUncurated = uncuratedScenesInBatch.some((s) => (s.sceneId || s.id) === targetSceneId);
        if (!requestedIsUncurated) {
            const firstCoreUncurated = uncuratedScenesInBatch.find((s) => (0, multiSceneUtils_1.toSeedArtistsArray)(s.seedArtists).length === 1);
            const chosen = firstCoreUncurated || uncuratedScenesInBatch[0];
            targetSceneId = chosen.sceneId || chosen.id || targetSceneId;
        }
    }
    const matchedIdx = updatedScenes.findIndex((s) => (s.sceneId || s.id) === targetSceneId);
    const matchedTargetScene = matchedIdx !== -1 ? updatedScenes[matchedIdx] : undefined;
    const parsedSceneIdx = parseInt(String(targetSceneId).replace(/^scene-/i, ""), 10);
    let targetSceneIndex;
    if (matchedTargetScene &&
        typeof matchedTargetScene.sceneIndex === "number" &&
        matchedTargetScene.sceneIndex >= 0) {
        targetSceneIndex = matchedTargetScene.sceneIndex;
    }
    else if (matchedIdx !== -1) {
        targetSceneIndex = matchedIdx;
    }
    else if (typeof requestedSceneIndex === "number" &&
        requestedSceneIndex >= 0) {
        targetSceneIndex = requestedSceneIndex;
    }
    else if (Number.isFinite(parsedSceneIdx) && parsedSceneIdx >= 1) {
        targetSceneIndex = parsedSceneIdx - 1;
    }
    else {
        targetSceneIndex = 0;
    }
    const wasRetargeted = targetSceneId !== baseTargetSceneId;
    let effectiveArtistList = requestedArtistList;
    let effectiveJobArtists = requestedArtistList.join("::");
    let effectiveFilters = requestedFilters;
    if (wasRetargeted && matchedTargetScene) {
        const syncedSeedIds = Array.isArray(matchedTargetScene.seedIds)
            ? matchedTargetScene.seedIds.map((id) => String(id).trim()).filter(Boolean)
            : [];
        const syncedSeedArtists = syncedSeedIds.length > 0
            ? syncedSeedIds
            : (0, multiSceneUtils_1.toSeedArtistsArray)(matchedTargetScene.seedArtists);
        if (syncedSeedArtists.length > 0) {
            effectiveArtistList = syncedSeedArtists;
            effectiveJobArtists = syncedSeedArtists.join("::");
        }
        effectiveFilters = (0, cacheQualification_1.sanitizeDiscoveryFilters)(matchedTargetScene.discoveryFilters || {});
    }
    return {
        targetSceneId,
        targetSceneIndex,
        matchedTargetScene,
        wasRetargeted,
        effectiveArtistList,
        effectiveJobArtists,
        effectiveFilters,
    };
}
function mergeTargetSceneForPipeline(params) {
    const { updatedScenes, targetSceneId, targetSceneIndex, shouldDeferToWorker, targetSceneDisplaySeeds, artistList, seedNamesMap, resolvedSeedArray, filters, finalGraph, determinedGenerationType, nowMs = Date.now(), } = params;
    const nextScenes = [...updatedScenes];
    const existingIdx = nextScenes.findIndex((s) => (s.sceneId || s.id) === targetSceneId);
    const prevTargetScene = existingIdx !== -1 ? nextScenes[existingIdx] : undefined;
    let activeScenePayload;
    if (shouldDeferToWorker && prevTargetScene) {
        const preservedIndex = typeof prevTargetScene.sceneIndex === "number" &&
            prevTargetScene.sceneIndex >= 0
            ? prevTargetScene.sceneIndex
            : targetSceneIndex;
        activeScenePayload = (0, multiSceneUtils_1.normalizeProjectScene)({
            ...prevTargetScene,
            id: targetSceneId,
            sceneId: targetSceneId,
            sceneIndex: preservedIndex,
            status: "curating",
            updatedAt: nowMs,
        }, preservedIndex);
    }
    else {
        activeScenePayload = (0, multiSceneUtils_1.normalizeProjectScene)({
            id: targetSceneId,
            sceneId: targetSceneId,
            sceneIndex: targetSceneIndex,
            title: targetSceneDisplaySeeds ||
                prevTargetScene?.title ||
                `Scene ${targetSceneIndex + 1}`,
            name: targetSceneDisplaySeeds ||
                prevTargetScene?.name ||
                `Scene ${targetSceneIndex + 1}`,
            ...(prevTargetScene?.customName
                ? { customName: prevTargetScene.customName }
                : {}),
            seedArtists: resolvedSeedArray.length > 0
                ? resolvedSeedArray.map((s) => s.name || s.id).join("::")
                : artistList.map((s) => seedNamesMap[s] || s).join("::") ||
                    prevTargetScene?.seedArtists ||
                    targetSceneDisplaySeeds,
            seedIds: resolvedSeedArray.length > 0
                ? resolvedSeedArray.map((s) => s.id)
                : artistList.map((a) => (0, curatorService_1.normalizeArtistId)(a)),
            seedArtistIds: resolvedSeedArray.length > 0
                ? resolvedSeedArray.map((s) => s.id)
                : artistList.map((a) => (0, curatorService_1.normalizeArtistId)(a)),
            discoveryFilters: filters || {},
            graphData: finalGraph,
            synthesisRationale: finalGraph.synthesisRationale || "",
            ...(prevTargetScene?.zineTitle
                ? { zineTitle: prevTargetScene.zineTitle }
                : {}),
            ...(prevTargetScene?.zineIntro
                ? { zineIntro: prevTargetScene.zineIntro }
                : {}),
            ...(prevTargetScene?.zineImages
                ? { zineImages: prevTargetScene.zineImages }
                : {}),
            artistSnippets: {},
            centerOffset: (0, multiSceneUtils_1.getSceneCenterOffset)(targetSceneIndex),
            status: determinedGenerationType === "Direct Hit" ? "ready" : "curating",
            pathway: determinedGenerationType === "Direct Hit"
                ? "direct_hit"
                : determinedGenerationType === "Complex Generation"
                    ? "complex_generation"
                    : "root_generation",
            updatedAt: nowMs,
        }, targetSceneIndex);
    }
    if (existingIdx !== -1) {
        nextScenes[existingIdx] = activeScenePayload;
    }
    else {
        nextScenes.push(activeScenePayload);
    }
    nextScenes.sort((a, b) => (a.sceneIndex ?? 0) - (b.sceneIndex ?? 0));
    return nextScenes;
}
function computePipelineSettlementPlan(params) {
    const { updatedScenes, uncuratedScenesInBatch, isUpfrontBatch, targetSceneId, effectiveArtistList, effectiveHasActiveFilters, seedNamesMap, } = params;
    const targetSceneObj = updatedScenes.find((sc) => (sc.sceneId || sc.id) === targetSceneId);
    const targetIsAutoBridge = targetSceneObj
        ? (0, multiSceneUtils_1.isAutoBridgeSceneForPricing)(targetSceneObj, updatedScenes) && !effectiveHasActiveFilters
        : false;
    let totalProjectCost = (0, tokenEconomy_1.computeBaseProjectTokenCost)(effectiveArtistList.length, effectiveHasActiveFilters, targetIsAutoBridge, false);
    let hasPaidNonBridgeScene = !targetIsAutoBridge;
    const targetSceneDisplaySeeds = formatDeduplicatedReceiptSeeds([effectiveArtistList], seedNamesMap);
    let batchDisplaySeeds = targetSceneDisplaySeeds;
    if (isUpfrontBatch) {
        const batchPricing = (0, multiSceneUtils_1.computeBatchScenesTokenCost)({
            batchScenes: uncuratedScenesInBatch,
            allBoardScenes: updatedScenes,
            hasActiveFilters: (sc) => (0, cacheQualification_1.hasActiveDiscoveryFilters)((0, cacheQualification_1.sanitizeDiscoveryFilters)(sc.discoveryFilters)),
        });
        totalProjectCost = batchPricing.totalCost;
        hasPaidNonBridgeScene = batchPricing.hasPaidNonBridgeScene;
        batchDisplaySeeds = formatDeduplicatedReceiptSeeds(uncuratedScenesInBatch.map(sc => (0, multiSceneUtils_1.toSeedArtistsArray)(sc.seedArtists)), seedNamesMap);
    }
    return { totalProjectCost, batchDisplaySeeds, targetSceneDisplaySeeds, hasPaidNonBridgeScene };
}
function resolvePipelineWorkerRouting(params) {
    const { updatedScenes, targetSceneId, isUpfrontBatch, deferPhase1ToWorker, determinedGenerationType = "Root Generation", requestedMode, } = params;
    const hasOtherUncuratedScenes = updatedScenes.some((s) => (s.sceneId || s.id) !== targetSceneId &&
        !(0, multiSceneUtils_1.isSceneCuratedOrCompleted)(s));
    const targetSceneObj = updatedScenes.find((s) => (s.sceneId || s.id) === targetSceneId);
    const targetIsBridgeScene = Boolean(targetSceneObj &&
        (targetSceneObj.isAutoBridge === true ||
            (0, multiSceneUtils_1.isAutoBridgeSceneForPricing)(targetSceneObj, updatedScenes)));
    const shouldDeferToWorker = deferPhase1ToWorker === true ||
        isUpfrontBatch ||
        hasOtherUncuratedScenes ||
        targetIsBridgeScene;
    const hasMultiSceneOrPendingBatch = updatedScenes.length >= 2 || hasOtherUncuratedScenes || isUpfrontBatch;
    const shouldSpawnCurationJob = determinedGenerationType !== "Direct Hit" || hasMultiSceneOrPendingBatch;
    const jobMode = requestedMode === "overarching_only"
        ? "overarching_only"
        : determinedGenerationType === "Direct Hit" &&
            updatedScenes.length >= 2 &&
            !hasOtherUncuratedScenes &&
            !isUpfrontBatch
            ? "overarching_only"
            : "standard";
    return {
        hasOtherUncuratedScenes,
        shouldDeferToWorker,
        shouldSpawnCurationJob,
        jobMode,
    };
}
exports.executeCurationPipeline = (0, https_1.onCall)({
    secrets: ["GEMINI_API_KEY"],
    timeoutSeconds: 540,
    memory: "1GiB",
    maxInstances: 20,
    cors: tokenWallet_1.ALLOWED_CORS_ORIGINS,
    enforceAppCheck: tokenWallet_1.ENFORCE_APP_CHECK,
}, async (request) => {
    const caller = (0, tokenWallet_1.requireAuthenticatedCaller)(request);
    const payload = request.data;
    const safePayload = { ...payload };
    if (safePayload.password)
        delete safePayload.password;
    console.log(`[Curation Backend] Executing executeCurationPipeline with payload:`, safePayload);
    if (!payload || !payload.artists || typeof payload.artists !== "string") {
        throw new https_1.HttpsError("invalid-argument", "Missing artists in payload");
    }
    if (payload.artists.length > 600) {
        throw new https_1.HttpsError("invalid-argument", "artists string exceeds maximum length.");
    }
    if (payload.overarchingHistory !== undefined && payload.overarchingHistory !== null) {
        const historySize = typeof payload.overarchingHistory === "string"
            ? payload.overarchingHistory.length
            : JSON.stringify(payload.overarchingHistory).length;
        if (historySize > 200_000) {
            throw new https_1.HttpsError("invalid-argument", "overarchingHistory exceeds maximum allowed size.");
        }
    }
    if (payload.canvasLayout !== undefined && payload.canvasLayout !== null) {
        const layoutSize = typeof payload.canvasLayout === "string"
            ? payload.canvasLayout.length
            : JSON.stringify(payload.canvasLayout).length;
        if (layoutSize > 500_000) {
            throw new https_1.HttpsError("invalid-argument", "canvasLayout exceeds maximum allowed size.");
        }
    }
    // Bind userId strictly to verified Firebase Auth identity
    payload.userId = caller.uid;
    const requestedArtistList = payload.artists
        .split('::')
        .map((a) => a.trim())
        .filter(Boolean);
    if (requestedArtistList.length === 0 || requestedArtistList.length > 10) {
        throw new https_1.HttpsError("invalid-argument", "Invalid number of root artists.");
    }
    const seedNamesMap = payload.seedNames || {};
    payload.filters = (0, cacheQualification_1.sanitizeDiscoveryFilters)(payload.filters);
    let updatedScenes = (0, multiSceneUtils_1.parseProjectScenes)(payload.scenes);
    if (updatedScenes.length > multiSceneUtils_1.MAX_SCENES_PER_PROJECT) {
        throw new https_1.HttpsError("invalid-argument", "Maximum of 5 scenes per project reached.");
    }
    // Catch 5A: isUpfrontBatch triggers ONLY when >1 scenes in the batch are uncurated
    const uncuratedScenesInBatch = updatedScenes.filter(s => !(0, multiSceneUtils_1.isSceneCuratedOrCompleted)(s));
    const isUpfrontBatch = uncuratedScenesInBatch.length > 1;
    const { targetSceneId, targetSceneIndex, effectiveArtistList, effectiveJobArtists, effectiveFilters, } = resolveBatchTargetScene({
        updatedScenes,
        uncuratedScenesInBatch,
        isUpfrontBatch,
        requestedTargetSceneId: payload.targetSceneId || payload.activeSceneId,
        requestedSceneIndex: payload.sceneIndex,
        requestedArtistList,
        requestedFilters: payload.filters,
    });
    const effectiveHasActiveFilters = (0, cacheQualification_1.hasActiveDiscoveryFilters)(effectiveFilters);
    if (targetSceneIndex >= multiSceneUtils_1.MAX_SCENES_PER_PROJECT) {
        throw new https_1.HttpsError("invalid-argument", "Maximum of 5 scenes per project reached.");
    }
    // Rule 18 & 43: Settle remaining project token balance (multi-scene batch aggregate; 0T bundled / 5T standalone Auto-Bridge pricing)
    const { totalProjectCost, batchDisplaySeeds, targetSceneDisplaySeeds, hasPaidNonBridgeScene } = computePipelineSettlementPlan({
        updatedScenes,
        uncuratedScenesInBatch,
        isUpfrontBatch,
        targetSceneId,
        effectiveArtistList,
        effectiveHasActiveFilters,
        seedNamesMap,
    });
    // Pillar 2: Pre-debit retry guard against repeated refunded failures (0 AI burn, 0T charged)
    await (0, tokenWallet_1.assertCurationRetryGuard)({
        caller,
        seedArtists: effectiveArtistList,
    });
    const settlement = await (0, tokenWallet_1.settleCurationProjectTokens)({
        caller,
        curationSessionId: payload.curationSessionId,
        totalProjectCost,
        projectId: payload.projectId,
        targetSceneId,
        txType: "spend_live_synthesis",
        description: `Zcene Synthesis: ${batchDisplaySeeds}`,
        generationTypeToStamp: effectiveHasActiveFilters ? "Filtered Live Synthesis" : "Root Generation",
        seedArtist: batchDisplaySeeds,
        batchHasPaidNonBridgeScene: hasPaidNonBridgeScene,
    });
    let collectedTokens = {};
    try {
        const initialRouting = resolvePipelineWorkerRouting({
            updatedScenes,
            targetSceneId,
            isUpfrontBatch,
            deferPhase1ToWorker: payload.deferPhase1ToWorker,
        });
        const shouldDeferToWorker = initialRouting.shouldDeferToWorker;
        let finalGraph = payload.baseGraph || { nodes: [], links: [] };
        let resolvedSeedArray = [];
        let seedStubs = {};
        let determinedGenerationType = "Root Generation";
        if (!shouldDeferToWorker) {
            const targetSceneForRouting = updatedScenes.find((sc) => (sc.sceneId || sc.id) === targetSceneId);
            const isTargetBridgeForRouting = Boolean(targetSceneForRouting &&
                (targetSceneForRouting.isAutoBridge === true ||
                    (0, multiSceneUtils_1.isAutoBridgeSceneForPricing)(targetSceneForRouting, updatedScenes)));
            const topoResult = await resolveSceneTopologyBackend({
                db,
                artistList: effectiveArtistList,
                filters: effectiveFilters,
                seedNamesMap,
                disambiguationHints: payload.disambiguationHints,
                disambiguationGenres: payload.disambiguationGenres,
                originalQueries: payload.originalQueries,
                cachedSubgraphsContext: payload.cachedSubgraphsContext,
                baseGraph: payload.baseGraph,
                intent: payload.intent,
                isBridgeScene: isTargetBridgeForRouting,
            });
            finalGraph = topoResult.finalGraph;
            resolvedSeedArray = topoResult.resolvedSeedArray;
            seedStubs = topoResult.seedStubs;
            determinedGenerationType = topoResult.determinedGenerationType;
            collectedTokens = topoResult.collectedTokens;
        }
        const recommendedEntities = (finalGraph.nodes || [])
            .filter((n) => n.type === 'artist' || n.type === 'label')
            .map((n) => ({
            id: n.id,
            name: n.label || n.id,
            type: n.type,
            origin: n.origin || null
        }));
        for (const seed of effectiveArtistList) {
            const seedNorm = (0, curatorService_1.normalizeArtistId)(seed);
            const resolvedSeed = resolvedSeedArray.find(r => (0, isoCountries_1.isEntitySeedMatch)(r.id, seedNorm) || (0, curatorService_1.normalizeArtistId)(r.name) === seedNorm);
            const targetSeedId = resolvedSeed ? resolvedSeed.id : seed;
            const exists = recommendedEntities.some((e) => e.type === 'artist' &&
                ((0, isoCountries_1.isEntitySeedMatch)(targetSeedId, e.id) || (0, isoCountries_1.isEntitySeedMatch)(seedNorm, e.name)));
            if (!exists) {
                recommendedEntities.unshift({
                    id: targetSeedId,
                    name: resolvedSeed?.name || seed,
                    type: 'artist',
                    origin: resolvedSeed?.origin || null
                });
            }
        }
        console.log(`[Pipeline Diamond] -> Skipping synchronous hydration (Delegated to processCurationJob)`);
        let curationJobId = null;
        let existingSavedLayout;
        if (Array.isArray(payload.canvasLayout)) {
            existingSavedLayout = payload.canvasLayout;
        }
        else if (typeof payload.canvasLayout === 'string') {
            try {
                const parsedLayout = JSON.parse(payload.canvasLayout);
                if (Array.isArray(parsedLayout))
                    existingSavedLayout = parsedLayout;
            }
            catch { }
        }
        if (payload.userId && payload.projectId) {
            try {
                let existingProjName = undefined;
                const projectDocRef = db.collection('users').doc(payload.userId).collection('projects').doc(payload.projectId);
                try {
                    const existingProjSnap = await projectDocRef.get();
                    if (existingProjSnap.exists) {
                        const existingProjData = existingProjSnap.data();
                        existingProjName = existingProjData?.name;
                        if (updatedScenes.length === 0 && existingProjData?.scenes) {
                            updatedScenes = (0, multiSceneUtils_1.parseProjectScenes)(existingProjData.scenes);
                        }
                        if (!existingSavedLayout && existingProjData?.canvasLayout) {
                            try {
                                const parsedLayout = typeof existingProjData.canvasLayout === 'string'
                                    ? JSON.parse(existingProjData.canvasLayout)
                                    : existingProjData.canvasLayout;
                                if (Array.isArray(parsedLayout))
                                    existingSavedLayout = parsedLayout;
                            }
                            catch { }
                        }
                    }
                }
                catch (readErr) {
                    // Graceful fallback if project doc doesn't exist yet or in unit test mocks without .get()
                }
                updatedScenes = mergeTargetSceneForPipeline({
                    updatedScenes,
                    targetSceneId,
                    targetSceneIndex,
                    shouldDeferToWorker,
                    targetSceneDisplaySeeds,
                    artistList: effectiveArtistList,
                    seedNamesMap,
                    resolvedSeedArray,
                    filters: effectiveFilters,
                    finalGraph,
                    determinedGenerationType,
                });
                const populatedUpdatedScenes = updatedScenes.filter(s => s.graphData && Array.isArray(s.graphData.nodes) && s.graphData.nodes.length > 0);
                const compositeProjectGraph = populatedUpdatedScenes.length >= 1
                    ? (0, multiSceneUtils_1.buildCompositeCanvasGraph)(populatedUpdatedScenes, [], existingSavedLayout)
                    : finalGraph;
                console.log(`[Pipeline Diamond] -> Initiating Curation Pipeline for ${payload.projectId} (scene=${targetSceneId}) with type: ${determinedGenerationType}`);
                const projectUpdate = {
                    graphData: JSON.stringify(compositeProjectGraph),
                    schemaVersion: 43,
                    scenes: JSON.stringify(updatedScenes),
                    activeSceneId: targetSceneId,
                    sceneCount: updatedScenes.length,
                    seedArtistIds: (0, multiSceneUtils_1.getAllProjectSeedIds)(updatedScenes),
                    supportsLabelDeepCuts: true,
                    generationType: determinedGenerationType,
                    tokensSpent: settlement.projectTokensSpent,
                    updatedAt: firestore_1.FieldValue.serverTimestamp()
                };
                if (updatedScenes.length > 1) {
                    const isAuto = (0, multiSceneUtils_1.isAutoGeneratedProjectTitle)(existingProjName, updatedScenes);
                    if (isAuto) {
                        const multiSceneTitle = (0, multiSceneUtils_1.generateProjectTitleFromScenes)(updatedScenes);
                        if (multiSceneTitle && multiSceneTitle !== 'Untitled Zcene') {
                            projectUpdate.name = multiSceneTitle;
                        }
                    }
                }
                await projectDocRef.set(projectUpdate, { merge: true });
                console.log(`[Pipeline Diamond] -> Successfully updated project ${payload.projectId} graphData & scenes via Admin SDK`);
                const postMergeRouting = resolvePipelineWorkerRouting({
                    updatedScenes,
                    targetSceneId,
                    isUpfrontBatch,
                    deferPhase1ToWorker: payload.deferPhase1ToWorker,
                    determinedGenerationType,
                    requestedMode: payload.mode,
                });
                if (postMergeRouting.shouldSpawnCurationJob) {
                    // Persist end-to-end lockedSeeds map (keyed by BOTH canonical suffixed ID and bare ID)
                    // so Column 3 hydration & iTunes scraping never suffer disambiguation amnesia.
                    const lockedSeeds = {};
                    const normalizedDisambiguationHints = { ...(payload.disambiguationHints || {}) };
                    const normalizedDisambiguationGenres = { ...(payload.disambiguationGenres || {}) };
                    const seedItunesIdsMap = payload.seedItunesIds || {};
                    if (resolvedSeedArray.length > 0) {
                        for (const s of resolvedSeedArray) {
                            const bareId = (0, isoCountries_1.stripCountrySlug)((0, curatorService_1.normalizeArtistId)(s.id));
                            const countryIso = (0, isoCountries_1.extractTrailingCountryIso)(s.id) || (s.origin ? (0, isoCountries_1.normalizeIsoCode)((0, curatorService_1.extractCountrySlug)(s.origin)) : null);
                            const lockedItunesId = Number(seedItunesIdsMap[s.id]) ||
                                (bareId ? Number(seedItunesIdsMap[bareId]) : 0) ||
                                null;
                            const lockEntry = {
                                id: s.id,
                                bareId,
                                name: s.name,
                                origin: s.origin || "",
                                countryIso,
                                genre: s.genre || "",
                                ...(lockedItunesId && Number.isFinite(lockedItunesId) ? { itunesArtistId: lockedItunesId } : {}),
                            };
                            lockedSeeds[s.id] = lockEntry;
                            if (bareId) {
                                lockedSeeds[bareId] = lockEntry;
                            }
                            if (s.origin) {
                                normalizedDisambiguationHints[s.id] = s.origin;
                                if (bareId)
                                    normalizedDisambiguationHints[bareId] = s.origin;
                            }
                            if (s.genre) {
                                normalizedDisambiguationGenres[s.id] = s.genre;
                                if (bareId)
                                    normalizedDisambiguationGenres[bareId] = s.genre;
                            }
                        }
                    }
                    else {
                        // Deferred upfront batch (shouldDeferToWorker=true): hydrate lockedSeeds directly from
                        // pre-flight disambiguationHints/disambiguationGenres/seedNames so worker logs and payload
                        // maintain parity with single-scene runs.
                        for (const rawSeed of effectiveArtistList) {
                            const seedNorm = (0, curatorService_1.normalizeArtistId)(rawSeed);
                            const bareId = (0, isoCountries_1.stripCountrySlug)(seedNorm);
                            const origin = normalizedDisambiguationHints[seedNorm] ||
                                (bareId ? normalizedDisambiguationHints[bareId] : "") ||
                                normalizedDisambiguationHints[rawSeed] ||
                                "";
                            const genre = normalizedDisambiguationGenres[seedNorm] ||
                                (bareId ? normalizedDisambiguationGenres[bareId] : "") ||
                                normalizedDisambiguationGenres[rawSeed] ||
                                "";
                            const name = seedNamesMap[seedNorm] ||
                                (bareId ? seedNamesMap[bareId] : "") ||
                                seedNamesMap[rawSeed] ||
                                rawSeed;
                            const countryIso = (0, isoCountries_1.extractTrailingCountryIso)(seedNorm) ||
                                (origin ? (0, isoCountries_1.normalizeIsoCode)((0, curatorService_1.extractCountrySlug)(origin)) : null);
                            const lockId = countryIso
                                ? (0, isoCountries_1.canonicalizeArtistSlugWithOrigin)(bareId || seedNorm, origin || countryIso)
                                : seedNorm;
                            const lockedItunesId = Number(seedItunesIdsMap[lockId]) ||
                                Number(seedItunesIdsMap[seedNorm]) ||
                                (bareId ? Number(seedItunesIdsMap[bareId]) : 0) ||
                                null;
                            if (origin || countryIso || genre) {
                                const lockEntry = {
                                    id: lockId,
                                    bareId,
                                    name,
                                    origin,
                                    countryIso,
                                    genre,
                                    ...(lockedItunesId && Number.isFinite(lockedItunesId) ? { itunesArtistId: lockedItunesId } : {}),
                                };
                                lockedSeeds[lockId] = lockEntry;
                                if (bareId) {
                                    lockedSeeds[bareId] = lockEntry;
                                }
                            }
                        }
                    }
                    curationJobId = payload.jobId || db.collection('curationJobs').doc().id;
                    const jobRef = db.collection('curationJobs').doc(curationJobId);
                    await jobRef.set({
                        status: "pending",
                        jobType: "graph_generation",
                        userId: payload.userId,
                        createdAt: firestore_1.FieldValue.serverTimestamp(),
                        updatedAt: firestore_1.FieldValue.serverTimestamp(),
                        inputPayload: {
                            ...payload,
                            mode: postMergeRouting.jobMode,
                            deferPhase1ToWorker: shouldDeferToWorker,
                            targetSceneId,
                            sceneIndex: targetSceneIndex,
                            scenes: updatedScenes,
                            curationSessionId: settlement.curationSessionId,
                            batchHasPaidNonBridgeScene: hasPaidNonBridgeScene,
                            tokensSpent: settlement.tokensSpent,
                            artists: resolvedSeedArray.length > 0 ? resolvedSeedArray.map(s => s.id).join('::') : effectiveJobArtists,
                            filters: effectiveFilters,
                            seedNames: {
                                ...seedNamesMap,
                                ...Object.fromEntries(resolvedSeedArray.map(s => [s.id, s.name]))
                            },
                            disambiguationHints: normalizedDisambiguationHints,
                            disambiguationGenres: normalizedDisambiguationGenres,
                            lockedSeeds,
                            baseGraph: finalGraph,
                            generationType: determinedGenerationType,
                            foregroundApiUsage: collectedTokens,
                            seedStubs: seedStubs
                        }
                    });
                    await (0, tokenWallet_1.updateCurationLockJobId)(caller.uid, settlement.curationSessionId, curationJobId);
                    const lockedSeedIdsSummary = Array.from(new Set(Object.values(lockedSeeds).map(s => s.id))).join(', ');
                    console.log(`[Pipeline Diamond] -> Created curation job ${curationJobId} for background hydration (scene=${targetSceneId}, lockedSeeds=${lockedSeedIdsSummary})`);
                    // Update project with activeJobId and lock status to curating
                    await projectDocRef.set({
                        status: "curating",
                        activeJobId: curationJobId,
                        updatedAt: firestore_1.FieldValue.serverTimestamp(),
                    }, { merge: true });
                }
                else {
                    console.log(`[Pipeline Diamond] -> Single Seed Cache Hit: Skipping background hydration job.`);
                    await projectDocRef.set({
                        status: "completed",
                        activeJobId: null,
                        updatedAt: firestore_1.FieldValue.serverTimestamp(),
                    }, { merge: true });
                    await (0, tokenWallet_1.releaseCurationLock)(caller.uid, settlement.curationSessionId);
                }
            }
            catch (err) {
                console.error(`[Pipeline Diamond] -> Failed to update project doc ${payload.projectId} / spawn job`, err);
                throw err;
            }
        }
        else {
            // No background curation job spawned when projectId is omitted -> release lock immediately
            await (0, tokenWallet_1.releaseCurationLock)(caller.uid, settlement.curationSessionId);
        }
        console.log(`[Pipeline Diamond] -> Curation Phase 1 Complete, returning structural payload to client`);
        return {
            graphData: finalGraph,
            targetSceneId,
            scenes: updatedScenes,
            detailsCache: "[]",
            rootBreakdown: null,
            activeJobId: curationJobId,
            tokensSpent: settlement.tokensSpent,
            tokenBalance: settlement.tokenBalance,
        };
    }
    catch (pipelineErr) {
        const { costUsd: sunkCostUsd } = (0, tokenWallet_1.computeApiUsageCostUsd)(collectedTokens);
        await (0, tokenWallet_1.releaseCurationLock)(caller.uid, settlement.curationSessionId);
        const refundOutcome = settlement.tokensSpent === 0
            ? await (0, tokenWallet_1.refundProjectSettlementOnError)({
                uid: caller.uid,
                projectId: payload.projectId,
                curationSessionId: settlement.curationSessionId,
                refundAmountOverride: 0,
                reason: "Column 2 Topology Pipeline Error",
                sunkCostUsd,
                sunkApiUsage: collectedTokens,
            })
            : await (0, tokenWallet_1.refundProjectSettlementOnError)({
                uid: caller.uid,
                projectId: payload.projectId,
                curationSessionId: settlement.curationSessionId,
                includePreFlightCredit: true,
                reason: "Column 2 Topology Pipeline Error",
                sunkCostUsd,
                sunkApiUsage: collectedTokens,
            });
        await (0, tokenWallet_1.recordCurationFailureAudit)({
            source: "column2_error",
            uid: caller.uid,
            userEmail: caller.email,
            projectId: payload.projectId || null,
            projectName: batchDisplaySeeds || null,
            seedArtists: batchDisplaySeeds || null,
            curationSessionId: settlement.curationSessionId,
            sceneId: targetSceneId,
            tokensRefunded: refundOutcome.refundedTokens,
            isFullRefund: refundOutcome.isFullRefund,
            reason: "Column 2 Topology Pipeline Error",
            errorCode: extractPipelineErrorCode(pipelineErr, "COLUMN2_ERROR"),
            errorMessage: pipelineErr?.message || String(pipelineErr),
            sunkApiUsage: collectedTokens,
        });
        throw pipelineErr;
    }
});
//# sourceMappingURL=executeCurationPipeline.js.map