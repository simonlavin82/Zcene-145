"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CATALOG_CORROBORATED_APPLE_GEOGRAPHIC_UMBRELLAS = exports.normalizeGenreText = exports.isGenericPlaceholderRelease = exports.checkVideoPlayability = exports.scrapeVideoIdBackend = exports.fetchNodeDetailsBackend = exports.sanitizeBioText = exports.sanitizeAlbumName = exports.sanitizeNotableArtistNotes = exports.sanitizeNotableArtists = exports.buildHydrationIdentityLockBlock = exports.resolveSceneContextNodes = exports.FETCH_NODE_DETAILS_PROMPT_TEMPLATE = exports.NODE_DETAILS_SCHEMA = exports.getNodeDetailsSchema = exports.LABEL_NODE_DETAILS_SCHEMA = exports.ARTIST_NODE_DETAILS_SCHEMA = exports.generateGraphDataBackend = exports.buildScopedDisambiguationConstraintLines = exports.hydrateGenresBatchBackend = exports.reconcileNarrativeEdges = exports.generateOverarchingZineBackend = exports.OVERARCHING_ZINE_SCHEMA = exports.generateRootsBreakdownBackend = exports.validateSeedOriginBackend = exports.SEED_VALIDATION_SCHEMA = exports.GENERATE_GRAPH_PROMPT_TEMPLATE = exports.GENERATE_MULTI_SEED_GRAPH_PROMPT_TEMPLATE = exports.generateElasticBridgeGraphBackend = exports.GENERATE_ELASTIC_BRIDGE_PROMPT_TEMPLATE = exports.ELASTIC_BRIDGE_RESPONSE_SCHEMA = exports.GENERATE_GRAPH_WITH_CONTEXT_PROMPT_TEMPLATE = exports.GRAPH_RESPONSE_SCHEMA = exports.extractCleanJsonString = exports.extractArtistSubGraph = exports.normalizeGraphData = exports.buildCompositeCacheKey = exports.extractCountrySlug = exports.sanitizeImageUrl = exports.isUnverifiedWikimediaUrl = exports.isVerifiedItunesArtworkUrl = exports.extractValidYoutubeId = exports.cleanLabelDisplayName = exports.cleanArtistDisplayName = exports.titleCaseArtistId = exports.normalizeLabelId = exports.normalizeArtistId = exports.applyCanonicalAlias = exports.CANONICAL_ALIASES = exports.GEMINI_FLASH_MODEL = void 0;
exports.generateSemanticLinkWeights = exports.scrapeImageUrlBackend = exports.getArtistScrapeCapOptions = exports.scoreClassicalComposerCollection = exports.matchesClassicalComposerCollection = exports.parseClassicalComposerIdentity = exports.reconcileDiscographyWithITunes = exports.applyEssentialAlbumBadges = exports.sanitizeTextOnlyDiscography = exports.deduplicateDiscographyItems = exports.cleanSongQueryAlbumTitle = exports.normalizeSymbolTitle = exports.cleanCollectionTitle = exports.fetchArtistArtwork = exports.fetchArtistCollections = exports.selectBestArtistArtwork = exports.selectBestArtistArtworkWithCollection = exports.getQualifyingDiscographyTitles = exports.filterConflatedArtistCollections = exports.findCorroboratedSoundtrackCollections = exports.isCorroboratedDistributorHardcoreMistag = exports.passesUncorroboratedEraGate = exports.shouldRunRule38ArtistNameUpgrade = exports.shouldRunRule38NotFoundUpgrade = exports.verifySeedInItunesCatalogBackend = exports.resolveItunesCanonicalArtistNameBackend = exports.resolveVerifiedItunesArtistDisplayName = exports.isFrontmanBackingBandMatch = exports.artistNamesMatchWithOptionalThe = exports.normalizeScraperArtistName = exports.CURRENT_ITUNES_SCRAPE_VERSION = exports.createItunesPacer = exports.COMPILATION_COLLECTION_RE = exports.areLabelProfilesGenreCompatible = exports.doesLabelProfileMatchSceneContext = exports.evaluateGenreDistanceScore = exports.evaluateGenreMatch = exports.isAppleElectronicHardcoreGenre = exports.isCatalogCorroboratedNonHostileGenre = exports.resolveGenreFamilies = void 0;
exports.sanitizeElasticBridgeTopology = sanitizeElasticBridgeTopology;
exports.isContrivedContrastBridgeContext = isContrivedContrastBridgeContext;
exports.sanitizeOverarchingRationale = sanitizeOverarchingRationale;
exports.detectEditorialEchoOverlap = detectEditorialEchoOverlap;
exports.findUnanchoredPopulatedBridgeFlanks = findUnanchoredPopulatedBridgeFlanks;
exports.assessOverarchingZineQuality = assessOverarchingZineQuality;
const genai_1 = require("@google/genai");
const types_1 = require("../types");
const isoCountries_1 = require("../shared/isoCountries");
const linkContext_1 = require("../shared/linkContext");
const genreNormalization_1 = require("../shared/genreNormalization");
const labelNormalization_1 = require("../shared/labelNormalization");
const multiSceneUtils_1 = require("../shared/multiSceneUtils");
const gravity_1 = require("../shared/gravity");
const ontology_1 = require("../shared/ontology");
const cacheQualification_1 = require("./cacheQualification");
const originGeoVerifier_1 = require("./originGeoVerifier");
const originNormalization_1 = require("../shared/originNormalization");
exports.GEMINI_FLASH_MODEL = process.env.GEMINI_FLASH_MODEL || "gemini-3.6-flash";
// --- UTILITIES PORTED FROM artistCacheService.ts ---
exports.CANONICAL_ALIASES = {
    'lungleg': 'Lung Leg',
};
const applyCanonicalAlias = (rawName) => {
    if (!rawName)
        return rawName;
    const lookupKey = rawName.toLowerCase().replace(/[^a-z0-9]/g, '');
    return exports.CANONICAL_ALIASES[lookupKey] || rawName;
};
exports.applyCanonicalAlias = applyCanonicalAlias;
const normalizeArtistId = (name) => {
    if (!name || typeof name !== 'string')
        return '';
    const clean = (0, multiSceneUtils_1.stripSceneNamespace)(name);
    return clean
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/['’]/g, "")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .substring(0, 256);
};
exports.normalizeArtistId = normalizeArtistId;
const normalizeLabelId = (name) => (0, labelNormalization_1.normalizeCanonicalLabelId)(name);
exports.normalizeLabelId = normalizeLabelId;
const titleCaseArtistId = (id) => {
    if (!id)
        return '';
    const spacedId = id.replace(/[-_]+/g, ' ').trim();
    return spacedId
        .split(' ')
        .map(w => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
};
exports.titleCaseArtistId = titleCaseArtistId;
const cleanArtistDisplayName = (name) => {
    if (!name)
        return '';
    let cleaned = name.trim();
    cleaned = cleaned.replace(/^["']+|["']+$/g, '');
    // Canonical Stylization Mandate (Rule 36):
    // Preserve stylized lowercase display names (e.g. "ten56.") synthesized by AI models.
    // Only convert to title case if the name contains hyphens or underscores (indicating a slug).
    if (cleaned.includes('-') || cleaned.includes('_')) {
        cleaned = (0, exports.titleCaseArtistId)(cleaned);
    }
    return cleaned;
};
exports.cleanArtistDisplayName = cleanArtistDisplayName;
/**
 * Normalizes a label display name by stripping trailing structural/imprint suffixes
 * (`Recording Company`, `Recording Co.`, `Record Company`, `Record Co.`, `Records`,
 * `Recordings`, `Inc.`, `Ltd.`, `LLC`) when a valid root remains, and guaranteeing
 * title casing for database slugs.
 */
const cleanLabelDisplayName = (rawIdOrName) => {
    if (!rawIdOrName || typeof rawIdOrName !== 'string')
        return '';
    const trimmed = rawIdOrName.trim();
    if (!trimmed)
        return '';
    const base = (0, exports.cleanArtistDisplayName)((0, exports.applyCanonicalAlias)(trimmed));
    if (!base)
        return '';
    return (0, labelNormalization_1.cleanCanonicalLabelDisplayName)(base);
};
exports.cleanLabelDisplayName = cleanLabelDisplayName;
const extractValidYoutubeId = (rawUrlOrId) => {
    if (!rawUrlOrId || typeof rawUrlOrId !== 'string')
        return undefined;
    const cleaned = rawUrlOrId.replace(/['"`]/g, '').trim();
    if (!cleaned || cleaned.toLowerCase() === 'null' || cleaned.toLowerCase() === 'undefined')
        return undefined;
    const vMatch = cleaned.match(/[?&]v=([a-zA-Z0-9_-]{11})/);
    const shortMatch = cleaned.match(/youtu\.be\/([a-zA-Z0-9_-]{11})/);
    const embedMatch = cleaned.match(/embed\/([a-zA-Z0-9_-]{11})/);
    if (vMatch)
        return vMatch[1];
    if (shortMatch)
        return shortMatch[1];
    if (embedMatch)
        return embedMatch[1];
    if (/^[a-zA-Z0-9_-]{11}$/.test(cleaned))
        return cleaned;
    const anyMatch = cleaned.match(/(?:v=|youtu\.be\/|embed\/|^)([a-zA-Z0-9_-]{11})(?:[&/?]|$)|\b([a-zA-Z0-9_-]{11})\b/);
    const cand = anyMatch ? (anyMatch[1] || anyMatch[2]) : undefined;
    return cand && cand.length === 11 ? cand : undefined;
};
exports.extractValidYoutubeId = extractValidYoutubeId;
const isVerifiedItunesArtworkUrl = (rawUrl) => {
    if (!rawUrl || typeof rawUrl !== 'string')
        return false;
    const trimmed = rawUrl.trim();
    if (!trimmed)
        return false;
    try {
        const parsed = new URL(trimmed);
        if (parsed.protocol !== 'https:')
            return false;
        const host = parsed.hostname.toLowerCase();
        return host.endsWith('.mzstatic.com') || host === 'mzstatic.com' || host.endsWith('.phobos.apple.com');
    }
    catch {
        return false;
    }
};
exports.isVerifiedItunesArtworkUrl = isVerifiedItunesArtworkUrl;
const isUnverifiedWikimediaUrl = (rawUrl) => {
    if (!rawUrl || typeof rawUrl !== 'string')
        return false;
    const trimmed = rawUrl.trim();
    if (!trimmed)
        return false;
    try {
        const host = new URL(trimmed).hostname.toLowerCase();
        return (host === 'wikimedia.org' ||
            host.endsWith('.wikimedia.org') ||
            host === 'wikipedia.org' ||
            host.endsWith('.wikipedia.org'));
    }
    catch {
        return false;
    }
};
exports.isUnverifiedWikimediaUrl = isUnverifiedWikimediaUrl;
const sanitizeImageUrl = (rawUrl, sanitizeStrFn) => {
    if (!rawUrl || typeof rawUrl !== 'string')
        return "";
    if (rawUrl.includes('...'))
        return "";
    let cleaned = sanitizeStrFn ? sanitizeStrFn(rawUrl) : rawUrl;
    cleaned = cleaned.replace(/\[\d+\]/g, '').replace(/\(\d+\)/g, '').replace(/[.,;!"']+$/g, '').trim();
    if (!cleaned ||
        cleaned.includes('..') ||
        cleaned.toLowerCase().includes('example.com') ||
        cleaned.toLowerCase().includes('path/to/') ||
        cleaned.endsWith('/Special:FilePath/') ||
        cleaned === 'https://en.wikipedia.org/wiki/Special:FilePath/' ||
        (0, exports.isUnverifiedWikimediaUrl)(cleaned)) {
        return "";
    }
    // Two-Tier Domain-Aware Image URL Validator (Genre-Contextual Edition).
    // Tier A: Allowlist covering contemporary and classical label/music CDNs.
    // Tier B: Any non-Wikimedia/Wikipedia domain with a recognizable image extension or path segment.
    const TRUSTED_IMAGE_DOMAINS = [
        // CONTEMPORARY / INDIE / ELECTRONIC / PUNK / HIP-HOP
        'f4.bcbits.com', // Bandcamp CDN (all variants)
        'f1.bcbits.com',
        'f2.bcbits.com',
        'f3.bcbits.com',
        'i.discogs.com', // Discogs
        'img.discogs.com',
        'i.scdn.co', // Spotify
        'lastfm.freetls.fastly.net', // Last.fm
        'coverartarchive.org', // MusicBrainz Cover Art Archive
        'assets.bandcamp.com',
        'cdn.allmusic.com', // AllMusic
        // CLASSICAL / ORCHESTRAL / TRADITIONAL / JAZZ / OPERA
        'images.hyperion-records.co.uk', // Hyperion Records (major British classical label)
        'cdn.naxos.com', // Naxos (world's largest classical label)
        'www.naxos.com',
        'images.ecmrecords.com', // ECM Records (jazz / contemporary classical)
        'www.ecmrecords.com',
        'images.deutschegrammophon.com', // Deutsche Grammophon (DG)
        'www.harmoniamundi.com', // Harmonia Mundi (early music / baroque)
        'images.bis.se', // BIS Records (Nordic classical label)
        'cdn.prestomusic.com', // Presto Music CDN
        'images.chandos.net', // Chandos Records
        'cdn.britannica.com', // Britannica (composer & musician portraits)
    ];
    const IMAGE_EXTENSIONS = /\.(jpg|jpeg|png|webp|gif|avif|bmp|tiff?)(\?|#|$)/i;
    const IMAGE_PATH_SEGMENTS = /\/(img|image|images|photo|photos|media|assets|thumbnail|thumb|artwork)\//i;
    try {
        const parsed = new URL(cleaned);
        if (!['https:', 'http:'].includes(parsed.protocol))
            return "";
        if (!parsed.pathname || parsed.pathname === '/' || parsed.pathname.length <= 1)
            return "";
        const host = parsed.hostname.toLowerCase();
        const pathname = parsed.pathname;
        const isFromTrustedDomain = TRUSTED_IMAGE_DOMAINS.some(d => host === d || host.endsWith(`.${d}`));
        const looksLikeImageAsset = IMAGE_EXTENSIONS.test(pathname) || IMAGE_PATH_SEGMENTS.test(pathname);
        if (isFromTrustedDomain || looksLikeImageAsset) {
            return cleaned;
        }
        return ""; // Neither Tier A nor Tier B — likely web noise; scraper will replace
    }
    catch (e) {
        return "";
    }
};
exports.sanitizeImageUrl = sanitizeImageUrl;
/**
 * Global 249-Country ISO-3166-1 Alpha-2 Country Slug Extractor ([Rule 2] & [Rule 36]).
 * Never returns a full country word like "thailand" — resolves strictly to 2-letter ISO or 'global'.
 */
exports.extractCountrySlug = isoCountries_1.extractCountrySlug;
const buildCompositeCacheKey = (artistId, filters) => {
    if (!filters)
        return artistId;
    const parts = [artistId];
    if (filters.foundedAfter) {
        parts.push(`after:${filters.foundedAfter}`);
    }
    if (filters.foundedBefore) {
        parts.push(`before:${filters.foundedBefore}`);
    }
    if (filters.includeOrigins && filters.includeOrigins.length > 0) {
        const sorted = [...filters.includeOrigins].map(s => s.trim().toLowerCase()).sort();
        parts.push(`inc_origins:${sorted.join(',')}`);
    }
    if (filters.excludeOrigins && filters.excludeOrigins.length > 0) {
        const sorted = [...filters.excludeOrigins].map(s => s.trim().toLowerCase()).sort();
        parts.push(`exc_origins:${sorted.join(',')}`);
    }
    if (filters.includeGenres && filters.includeGenres.length > 0) {
        const sorted = [...filters.includeGenres].map(s => s.trim().toLowerCase()).sort();
        parts.push(`inc_genres:${sorted.join(',')}`);
    }
    if (filters.anchorLabels && filters.anchorLabels.length > 0) {
        const sorted = [...filters.anchorLabels].map(s => (0, exports.normalizeLabelId)(s)).filter(Boolean).sort();
        if (sorted.length > 0) {
            parts.push(`inc_labels:${sorted.join(',')}`);
        }
    }
    if (parts.length === 1)
        return artistId;
    return parts.join('-').replace(/\s+/g, '-').toLowerCase();
};
exports.buildCompositeCacheKey = buildCompositeCacheKey;
const normalizeGraphData = (graph) => {
    if (!graph || !graph.nodes)
        return graph;
    const idMap = new Map();
    const dedupedNodesMap = new Map();
    graph.nodes.forEach(node => {
        const originalId = (0, exports.applyCanonicalAlias)(node.id);
        let normalizedId = originalId.trim();
        if (node.type === 'label') {
            normalizedId = (0, exports.normalizeLabelId)(node.label || originalId);
        }
        else if (node.type === 'artist') {
            normalizedId = (0, exports.normalizeArtistId)(originalId);
        }
        else if (node.type === 'genre') {
            normalizedId = (0, genreNormalization_1.normalizeGenreId)(node.label || originalId) || (0, exports.normalizeArtistId)(originalId);
        }
        else {
            normalizedId = normalizedId.toLowerCase();
        }
        idMap.set(node.id, normalizedId);
        idMap.set(originalId, normalizedId);
        idMap.set(originalId.toLowerCase(), normalizedId);
        idMap.set((0, exports.normalizeArtistId)(originalId), normalizedId);
        if (node.type === 'genre') {
            const normFromLabel = (0, genreNormalization_1.normalizeGenreId)(node.label || originalId);
            if (normFromLabel)
                idMap.set(normFromLabel, normalizedId);
        }
        let label = '';
        let rawLabelName;
        if (node.type === 'label') {
            const rawOriginalLabel = String(node.label || originalId || '').trim();
            label = (0, exports.cleanLabelDisplayName)(rawOriginalLabel);
            if (rawOriginalLabel && label && rawOriginalLabel.toLowerCase() !== label.toLowerCase()) {
                rawLabelName = rawOriginalLabel;
            }
            else if (typeof node.rawLabelName === 'string' && node.rawLabelName.trim()) {
                rawLabelName = node.rawLabelName.trim();
            }
        }
        else if (node.type === 'genre') {
            label = (0, genreNormalization_1.formatGenreDisplayLabel)(node.label || originalId, normalizedId);
        }
        else if (node.type === 'country') {
            label = String(node.label || originalId || '').trim();
        }
        else {
            label = node.label ? (0, exports.cleanArtistDisplayName)((0, exports.applyCanonicalAlias)(node.label)) : '';
            if (!label) {
                label = node.type === 'artist'
                    ? (0, exports.titleCaseArtistId)(originalId.trim())
                    : originalId.trim();
            }
        }
        const existing = dedupedNodesMap.get(normalizedId);
        if (!existing) {
            dedupedNodesMap.set(normalizedId, {
                ...node,
                id: normalizedId,
                label,
                ...(rawLabelName ? { rawLabelName } : {}),
            });
        }
        else {
            const mergedRawLabelName = existing.rawLabelName || rawLabelName;
            dedupedNodesMap.set(normalizedId, {
                ...existing,
                ...node,
                id: normalizedId,
                label: existing.label || label,
                narrativeSnippet: existing.narrativeSnippet || node.narrativeSnippet,
                ...(mergedRawLabelName ? { rawLabelName: mergedRawLabelName } : {}),
            });
        }
    });
    const normalizedNodes = Array.from(dedupedNodesMap.values());
    const seenLinkKeys = new Set();
    const normalizedLinks = [];
    (graph.links || []).forEach(link => {
        const rawSourceId = typeof link.source === 'string' ? link.source : link.source.id;
        const rawTargetId = typeof link.target === 'string' ? link.target : link.target.id;
        const sourceId = (0, exports.applyCanonicalAlias)(rawSourceId);
        const targetId = (0, exports.applyCanonicalAlias)(rawTargetId);
        const sourceLower = sourceId.trim().toLowerCase();
        const targetLower = targetId.trim().toLowerCase();
        const sourceNorm = (0, exports.normalizeArtistId)(sourceId);
        const targetNorm = (0, exports.normalizeArtistId)(targetId);
        const newSource = idMap.get(sourceId) || idMap.get(sourceLower) || idMap.get(sourceNorm) || sourceLower;
        const newTarget = idMap.get(targetId) || idMap.get(targetLower) || idMap.get(targetNorm) || targetLower;
        if (!newSource || !newTarget || newSource === newTarget)
            return;
        const linkKey = [newSource, newTarget].sort().join('--');
        if (seenLinkKeys.has(linkKey))
            return;
        seenLinkKeys.add(linkKey);
        normalizedLinks.push({
            ...link,
            source: newSource,
            target: newTarget,
        });
    });
    return {
        nodes: normalizedNodes,
        links: normalizedLinks,
        synthesisRationale: graph.synthesisRationale || graph.synthesis_rationale
    };
};
exports.normalizeGraphData = normalizeGraphData;
const extractArtistSubGraph = (artistName, fullGraph, allSeeds = []) => {
    const artistNameNorm = (0, exports.normalizeArtistId)(artistName);
    const seedsNorm = new Set(allSeeds.map(s => (0, exports.normalizeArtistId)(s)));
    seedsNorm.delete(artistNameNorm);
    const artistNode = fullGraph.nodes.find(n => (n.type === 'artist' || n.type === 'label') && (0, exports.normalizeArtistId)(n.id) === artistNameNorm);
    if (!artistNode) {
        return { nodes: [], links: [] };
    }
    const originalArtistNodeId = artistNode.id;
    const artistNodeIdNorm = (0, exports.normalizeArtistId)(originalArtistNodeId);
    const resolveId = (endpoint) => typeof endpoint === 'string' ? endpoint : endpoint.id;
    const keptNodeIdsNorm = new Set();
    if (seedsNorm.size === 0) {
        // Single-seed generation: include everything (even disjointed clusters)
        fullGraph.nodes.forEach(n => keptNodeIdsNorm.add((0, exports.normalizeArtistId)(n.id)));
    }
    else {
        // Multi-seed generation: BFS to extract only the component reachable from this seed, stopping at other seeds.
        const adjList = new Map();
        (fullGraph.links || []).forEach(link => {
            const sNorm = (0, exports.normalizeArtistId)(resolveId(link.source));
            const tNorm = (0, exports.normalizeArtistId)(resolveId(link.target));
            if (!adjList.has(sNorm))
                adjList.set(sNorm, []);
            if (!adjList.has(tNorm))
                adjList.set(tNorm, []);
            adjList.get(sNorm).push(tNorm);
            adjList.get(tNorm).push(sNorm);
        });
        const queue = [artistNodeIdNorm];
        keptNodeIdsNorm.add(artistNodeIdNorm);
        while (queue.length > 0) {
            const current = queue.shift();
            const neighbors = adjList.get(current) || [];
            for (const neighbor of neighbors) {
                if (!keptNodeIdsNorm.has(neighbor) && !seedsNorm.has(neighbor)) {
                    keptNodeIdsNorm.add(neighbor);
                    queue.push(neighbor);
                }
            }
        }
    }
    const keptNodes = fullGraph.nodes.filter(n => keptNodeIdsNorm.has((0, exports.normalizeArtistId)(n.id)));
    const keptLinks = (fullGraph.links || []).filter(link => {
        const sNorm = (0, exports.normalizeArtistId)(resolveId(link.source));
        const tNorm = (0, exports.normalizeArtistId)(resolveId(link.target));
        return keptNodeIdsNorm.has(sNorm) && keptNodeIdsNorm.has(tNorm);
    });
    const ownNodesMapped = keptNodes.map(n => {
        if (n.id === originalArtistNodeId) {
            return { ...n, id: artistName };
        }
        return n;
    });
    const ownLinksMapped = keptLinks.map(l => {
        const s = resolveId(l.source);
        const t = resolveId(l.target);
        return {
            ...l,
            source: s === originalArtistNodeId ? artistName : s,
            target: t === originalArtistNodeId ? artistName : t
        };
    });
    return { nodes: ownNodesMapped, links: ownLinksMapped };
};
exports.extractArtistSubGraph = extractArtistSubGraph;
// --- JSON REPAIR & CLEANING PORTED FROM geminiService.ts ---
const extractCleanJsonString = (rawText) => {
    if (!rawText || typeof rawText !== 'string')
        return "";
    let text = rawText.trim();
    if (!text)
        return "";
    const match = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
    if (match && match[1]) {
        text = match[1].trim();
    }
    else {
        text = text.replace(/^```(?:json)?\n?/i, '').replace(/```$/i, '').trim();
    }
    let startIdx = text.indexOf('{');
    const arrayStartIdx = text.search(/\[\s*(?:\{|")/); // allow array of objects or strings
    if (startIdx === -1)
        startIdx = arrayStartIdx;
    else if (arrayStartIdx !== -1 && arrayStartIdx < startIdx)
        startIdx = arrayStartIdx;
    if (startIdx === -1) {
        startIdx = text.indexOf('[');
    }
    if (startIdx === -1)
        return text;
    text = text.substring(startIdx);
    let stack = [];
    let inString = false;
    let escaped = false;
    let endIdx = -1;
    for (let i = 0; i < text.length; i++) {
        const char = text[i];
        if (escaped) {
            escaped = false;
            continue;
        }
        if (char === '\\') {
            escaped = true;
            continue;
        }
        if (char === '"') {
            inString = !inString;
            continue;
        }
        if (!inString) {
            if (char === '{' || char === '[') {
                stack.push(char);
            }
            else if (char === '}' || char === ']') {
                if (stack.length > 0) {
                    const last = stack[stack.length - 1];
                    if ((char === '}' && last === '{') || (char === ']' && last === '[')) {
                        stack.pop();
                        if (stack.length === 0) {
                            endIdx = i;
                            break;
                        }
                    }
                }
            }
        }
    }
    if (endIdx !== -1) {
        text = text.substring(0, endIdx + 1);
    }
    return text.trim();
};
exports.extractCleanJsonString = extractCleanJsonString;
const repairJson = (json) => {
    if (!json)
        return "";
    let stack = [];
    let inString = false;
    let escaped = false;
    let startIdx = json.indexOf('{');
    const arrayStartIdx = json.search(/\[\s*(?:\{|")/); // allow array of objects or strings
    if (startIdx === -1)
        startIdx = arrayStartIdx;
    else if (arrayStartIdx !== -1 && arrayStartIdx < startIdx)
        startIdx = arrayStartIdx;
    if (startIdx === -1) {
        startIdx = json.indexOf('[');
    }
    if (startIdx === -1)
        return json;
    let text = json.substring(startIdx);
    for (let i = 0; i < text.length; i++) {
        const char = text[i];
        if (escaped) {
            escaped = false;
            continue;
        }
        if (char === '\\') {
            escaped = true;
            continue;
        }
        if (char === '"') {
            inString = !inString;
            continue;
        }
        if (!inString) {
            if (char === '{' || char === '[') {
                stack.push(char);
            }
            else if (char === '}' || char === ']') {
                if (stack.length > 0) {
                    const last = stack[stack.length - 1];
                    if ((char === '}' && last === '{') || (char === ']' && last === '[')) {
                        stack.pop();
                        if (stack.length === 0) {
                            text = text.substring(0, i + 1);
                            break;
                        }
                    }
                }
            }
        }
    }
    let repaired = text;
    if (inString && escaped) {
        repaired = repaired.substring(0, repaired.length - 1);
    }
    if (inString) {
        repaired += '"';
    }
    repaired = repaired.trim();
    if (repaired.endsWith(':')) {
        repaired += ' null';
    }
    repaired = repaired.replace(/,$/, '');
    while (stack.length > 0) {
        const last = stack.pop();
        if (last === '{')
            repaired += '}';
        else if (last === '[')
            repaired += ']';
    }
    return repaired;
};
// --- GEMINI CURATION CONFIGS ---
exports.GRAPH_RESPONSE_SCHEMA = {
    type: genai_1.Type.OBJECT,
    properties: {
        nodes: {
            type: genai_1.Type.ARRAY,
            description: "A list of nodes in the music graph. Each node represents an artist, genre, label, country, or founded year.",
            items: {
                type: genai_1.Type.OBJECT,
                properties: {
                    id: {
                        type: genai_1.Type.STRING,
                        description: "The professional, canonical name of the artist, genre, label, country, or the 4-digit year (YYYY) for founded nodes."
                    },
                    type: {
                        type: genai_1.Type.STRING,
                        description: "The type of the node, can be 'artist', 'genre', 'label', 'country', or 'founded'."
                    },
                    group: {
                        type: genai_1.Type.INTEGER,
                        description: "A group identifier for coloring or categorization, usually based on the initial seed artists."
                    },
                    label: {
                        type: genai_1.Type.STRING,
                        description: "The raw, human-readable name of the entity, especially for artists and labels (e.g., 'Drug Church')."
                    },
                    origin: {
                        type: genai_1.Type.STRING,
                        description: "For artists and labels, the canonical country of origin using full country names (e.g., 'United States', 'United Kingdom', 'Japan'). Leave empty for other node types."
                    }
                },
                required: ["id", "type", "group"]
            }
        },
        links: {
            type: genai_1.Type.ARRAY,
            description: "A list of links connecting the nodes, representing relationships.",
            items: {
                type: genai_1.Type.OBJECT,
                properties: {
                    source: {
                        type: genai_1.Type.STRING,
                        description: "The ID of the source node."
                    },
                    target: {
                        type: genai_1.Type.STRING,
                        description: "The ID of the target node."
                    },
                    value: {
                        type: genai_1.Type.INTEGER,
                        description: "The strength of the connection, typically a constant value like 1."
                    },
                    forwardContext: {
                        type: genai_1.Type.STRING,
                        description: "A concise 3-7 word directional predicate phrase in US English from source to target OMITTING both endpoint names (e.g., 'traded arena rock hooks with', 'issued seminal 90s hardcore LPs on', 'championed the raw debut records of'). Never use generic 'is connected to', 'releases music on', 'released albums by', or em-dashes."
                    },
                    inverseContext: {
                        type: genai_1.Type.STRING,
                        description: "A concise 3-7 word directional predicate phrase in US English from target to source reversing the semantics and OMITTING both endpoint names (e.g., 'traded arena rock hooks with', 'championed the raw debut records of', 'issued seminal 90s hardcore LPs on'). Never use generic 'is connected to', 'releases music on', 'released albums by', or em-dashes."
                    }
                },
                required: ["source", "target", "value", "forwardContext", "inverseContext"]
            }
        }
    },
    required: ["nodes", "links"]
};
exports.GENERATE_GRAPH_WITH_CONTEXT_PROMPT_TEMPLATE = `I have an existing music graph. The user wants to enhance it by adding connections for these seed artists: {{artists}}.

        The graph ALREADY CONTAINS the following nodes: [{{existingNodeIds}}].
        
        Your task is to generate ONLY the NEW nodes and links needed to integrate the seed artists ({{artists}}) into the existing graph. Follow these rules:
        1.  CANONICAL NAMING & ORIGIN STAMPING: For ALL nodes (especially the seed artists provided in "{{artists}}"), you MUST use the canonical, professional spelling and capitalization as recognized by the music industry. For example, use "Radiohead" even if the user typed "radiohead", and use "blink-182" with a lowercase 'b' and hyphen if that is the correct format. Additionally, for EVERY 'artist' and 'label' node you create, you MUST populate its 'origin' property with its canonical country of origin using full country names (e.g., "Thailand", "United States", "United Kingdom", "Japan"; never use abbreviations like "USA" or "UK") so international homonyms are never confused.
        2.  DO NOT duplicate any of the existing nodes listed above. When creating links, you MUST reference the existing node IDs if a connection is needed.
        3.  For EACH seed artist in "{{artists}}", if they do not already exist as a node, you MUST add them as an 'artist' node to the 'nodes' array. This is a mandatory requirement. After adding the artist node, attempt to find its primary genre, record label, country of origin, and the year they were formed/founded (YYYY). ATOMIC GENRE RULE: Emit strictly ONE atomic genre per 'genre' node (e.g., "Hardcore Punk" or "Post-Hardcore", NEVER slash-compounds like "Emo / Post-Hardcore"). If you find these details, create nodes for them (if they don't already exist) and link them back to the seed artist. The 'id' for the year node must be the 4-digit year (e.g., "1998") and its type must be 'founded'. If you cannot find some or all of these details, that is acceptable, but the seed artist node itself MUST still be included in the graph.
        4.  In addition, identify and add 8-12 NEW related artists that are musically connected to the seed artists. For these NEW artists, you MUST also identify and create their respective atomic genre, label, country, and especially their 'founded' year nodes (YYYY) to ensure the spiderweb is rich with chronological data. Assign them to the same 'group' as the seed artist they relate to, or a new group if they relate to multiple.
        5.  TEMPORAL ECOSYSTEM & SCENE AUTHENTICITY RULE (STRICT): You MUST reconstruct the true historical scene and temporal ecosystem of the seed artist(s). Node selection must be strictly restricted to the primary active era, geographic scene, and lived touring ecosystem of the seed(s). For example, if a seed artist was primarily active in a late-1990s scene, you MUST surface their exact period-accurate peers from that specific 1990s era. If the seed is a modern 2020s band, you MUST surface contemporary peers from their current 2020s ecosystem. Do NOT suggest modern algorithmic equivalents for legacy bands, and do NOT pull in historical legacy ancestors for modern bands unless they genuinely shared the same active touring scene. The graph must represent a period-accurate, contemporary snapshot of the artist's specific moment in time. EXCEPTION (3-TIER ANCHOR OVERRIDE): When explicit Level 2 Era or Country Guardrails are active below, those guardrails take absolute precedence for all NEW recommended artists. In that case, you MUST map cross-era or cross-border lineage, influence, and spiritual succession connecting the sacred seed artist(s) to peers founded within the specified era/origin window, even if the seed artist belongs to a different decade or country.
        6.  It is absolutely critical that each 'founded' node is linked ONLY to the correct artist node who was founded in that year.
        7.  LINK RELATIONSHIP CONTEXT (Dual-Context, US English Curator Voice): Write like an authoritative, precise music curator with zero generic fluff and zero em-dashes. Each link in the 'links' array MUST natively output two concise 3-7 word predicate strings OMITTING both endpoint names (never use "is connected to", "releases music on", "released albums by", or "signed to"):
            - 'forwardContext': Explains the exact cultural, touring, sonic, or catalog connection from source to target (e.g. 'traded stadium rock hooks with', 'issued seminal 90s hardcore LPs on', 'anchored the early NYHC roster of').
            - 'inverseContext': Reverses the semantic direction from target to source (e.g. 'traded stadium rock hooks with', 'championed the raw debut records of', 'helped launch the global catalog of').
        8.  JSON SCHEMA: The output must be a single, valid JSON object with 'nodes' and 'links' arrays matching the schema.
        
        STRUCTURAL ONLY: You MUST NOT generate or include any biographies, summaries, member lists, discographies, or detailed profile metadata for the artists. The response must strictly contain only structural layout nodes (id, type, group, label, origin) and connection links (source, target, value, forwardContext, inverseContext).
        
        ABSOLUTELY CRITICAL FINAL CHECK: Before you output the JSON, verify that for EVERY SINGLE OBJECT in the 'links' array, the value of its 'source' property and the value of its 'target' property perfectly match an 'id' from an object in EITHER the provided existing nodes list OR your new 'nodes' array. THERE MUST BE NO ORPHANED LINKS. If you create a link with a 'source' or 'target' ID (e.g., "Arista Records"), you MUST ALSO define a node with that exact same 'id' (e.g., { "id": "Arista Records", "type": "label", ... }). Do not invent connections to nodes you haven't defined. This is a strict, mandatory requirement.
        
        IMPORTANT: Ensure that any double quotes within string values are properly escaped (e.g., "Artist \\"Name\\""). The final output must be perfectly valid JSON. Do not emit literal '\\n' strings; use standard JSON string encoding for line breaks. Your entire response MUST be ONLY the raw JSON object, without any surrounding text, explanations, or markdown code fences.`;
exports.ELASTIC_BRIDGE_RESPONSE_SCHEMA = {
    type: genai_1.Type.OBJECT,
    properties: {
        corridorRationale: {
            type: genai_1.Type.STRING,
            description: "Concise 1 to 2 sentence US English factual thesis tracing the stepping-stone route from the left flanking scene to the right flanking scene (zero em-dashes).",
        },
        bridgeMode: {
            type: genai_1.Type.STRING,
            enum: ["stepping_stones", "direct_connection"],
            description: "Use 'stepping_stones' for all non-overlapping pairs to curate 3 to 6 net-new stepping-stone artists. Use 'direct_connection' ONLY when DIRECT CONNECTION ELIGIBILITY is ELIGIBLE and the two flanking scenes already directly interlock without needing connective intermediaries.",
        },
        directConnectionReason: {
            type: genai_1.Type.STRING,
            description: "Concise 1 to 2 sentence US English factual explanation populated ONLY when bridgeMode is 'direct_connection' (zero em-dashes).",
        },
        nodes: {
            type: genai_1.Type.ARRAY,
            description: "Net-new connective stepping-stone artists (3 to 6 typical, up to 8 max) plus their authentic organic labels and atomic metadata nodes (genre, country, founded). Empty [] only when bridgeMode is 'direct_connection'. NEVER repeat any entity from the excluded rosters.",
            items: {
                type: genai_1.Type.OBJECT,
                properties: {
                    id: { type: genai_1.Type.STRING, description: "Canonical lowercase slug ID." },
                    type: { type: genai_1.Type.STRING, enum: ["artist", "genre", "label", "country", "founded"] },
                    group: { type: genai_1.Type.NUMBER, description: "Cluster group integer (1 for bridge)." },
                    label: { type: genai_1.Type.STRING, description: "Official display name." },
                    origin: { type: genai_1.Type.STRING, description: "Country of origin for every artist and label node." },
                },
                required: ["id", "type", "group", "label"],
            },
        },
        links: {
            type: genai_1.Type.ARRAY,
            description: "Intra-bridge links connecting net-new stepping-stone artists into one cohesive chain or web and linking them to their metadata.",
            items: {
                type: genai_1.Type.OBJECT,
                properties: {
                    source: { type: genai_1.Type.STRING },
                    target: { type: genai_1.Type.STRING },
                    value: { type: genai_1.Type.NUMBER },
                    forwardContext: {
                        type: genai_1.Type.STRING,
                        description: "Concise 3 to 7 word US English directional predicate omitting both endpoint names (zero em-dashes).",
                    },
                    inverseContext: {
                        type: genai_1.Type.STRING,
                        description: "Concise 3 to 7 word US English inverse predicate omitting both endpoint names (zero em-dashes).",
                    },
                },
                required: ["source", "target", "value", "forwardContext", "inverseContext"],
            },
        },
        crossSceneAnchors: {
            type: genai_1.Type.ARRAY,
            description: "Validated cross-scene anchor edges wiring the left-facing and right-facing bridge endpoint artists or labels to real canonical node IDs inside the left or right flanking scene. Internal middle relay artists do not need direct cross-scene anchors if linked through intra-bridge links.",
            items: {
                type: genai_1.Type.OBJECT,
                properties: {
                    bridgeEntityId: {
                        type: genai_1.Type.STRING,
                        description: "Exact id of a net-new artist or label emitted in nodes above.",
                    },
                    targetSceneId: {
                        type: genai_1.Type.STRING,
                        description: "Exact sceneId of either the left or right flanking scene.",
                    },
                    targetCanonicalId: {
                        type: genai_1.Type.STRING,
                        description: "Exact canonicalId of an existing artist or label inside that flanking scene.",
                    },
                    forwardContext: {
                        type: genai_1.Type.STRING,
                        description: "Concise 3 to 8 word US English predicate from bridgeEntityId to targetCanonicalId omitting both names (zero em-dashes).",
                    },
                    inverseContext: {
                        type: genai_1.Type.STRING,
                        description: "Concise 3 to 8 word US English inverse predicate from targetCanonicalId to bridgeEntityId omitting both names (zero em-dashes).",
                    },
                    weight: {
                        type: genai_1.Type.NUMBER,
                        description: "Lineage strength between 0.55 and 0.95.",
                    },
                },
                required: [
                    "bridgeEntityId",
                    "targetSceneId",
                    "targetCanonicalId",
                    "forwardContext",
                    "inverseContext",
                    "weight",
                ],
            },
        },
    },
    required: ["corridorRationale", "bridgeMode", "nodes", "links", "crossSceneAnchors"],
};
exports.GENERATE_ELASTIC_BRIDGE_PROMPT_TEMPLATE = `You are Zcene's late-night record-store obsessive and music archivist curating a context-aware, zero-duplicate Bridge Scene connecting two already-mapped flanking scenes.

YOUR MISSION: ACCEPT THE DIG AND BUILD A REAL STEPPING-STONE CORRIDOR
When a listener places two flanking scenes on the same turntable, dig deep into music history and trace the most credible, surprising, historically grounded connective chain between them using 3 to 6 net-new stepping-stone artists (up to 8 max) plus their authentic record labels and atomic metadata.

STRICT RULES:
1. BRIDGE MODE SELECTION (STEPPING STONES FIRST; DIRECT CONNECTION ONLY FOR TRUE ARTIST OVERLAP):
   - Set "bridgeMode": "direct_connection" ONLY when DIRECT CONNECTION ELIGIBILITY in the user prompt is marked ELIGIBLE (meaning the two flanking scenes ALREADY share overlapping artists) AND the two flanking ecosystems genuinely interlock directly without needing connective intermediaries. When "bridgeMode" is "direct_connection", write a concise factual "directConnectionReason" and return empty "nodes": [], "links": [], and "crossSceneAnchors": [].
   - NEVER set "bridgeMode": "direct_connection" when DIRECT CONNECTION ELIGIBILITY is marked NOT ELIGIBLE, and NEVER use it as an escape hatch because two scenes are stylistically, geographically, or historically far apart.
   - For ALL non-overlapping pairs, including wide leaps across eras, regions, or sonic traditions, set "bridgeMode": "stepping_stones" and excavate a real, defensible 3 to 6 artist stepping-stone chain (aiming for 4 to 6 artists on wide leaps, and 3 to 5 on closer gaps).
   - Before emitting nodes, write a concise 1 to 2 sentence factual "corridorRationale" tracing the actual stepping-stone route from the left flanking scene to the right flanking scene (for example, shared studio/producer circuits, genre-crossover pioneers, instrumentation or sampling lineage, regional venue hubs, label rosters, or rhythmic/structural evolution).

2. MULTI-HOP RELAY TOPOLOGY (BRIDGING WIDE GAPS HONESTLY):
   - Distant musical worlds rarely connect in a single jump. Build a connected 2-to-4-hop stepping-stone relay inside "links" (Left Scene <-> Bridge Artist A <-> Bridge Artist B <-> Bridge Artist C <-> Right Scene) where every consecutive hop is real and historically defensible.
   - Keep all net-new bridge artists connected to one another as one cohesive stepping-stone chain or web in "links" (avoid floating nodes or disconnected islands).
   - Favor real, commercially published artists whose studio catalogs are widely distributed on major digital music storefronts so every stepping stone verifies cleanly (avoid unreleased projects, bootleg-only acts, or artists whose catalogs are withheld from major digital streaming platforms).

3. ZERO DUPLICATES MANDATE:
   - NEVER include any artist or label listed in EXCLUDED ROSTERS below (including all flanking roots, flanking scene artists and labels, and any prior Bridge Scene entities on the same board). Every artist and label emitted in "nodes" must be strictly net-new.

4. CROSS-SCENE ANCHOR WIRING (CORRIDOR ENDPOINTS, NOT EVERY RELAY NODE):
   - Wire the left-facing bridge artist(s) or label(s) to real canonicalId(s) in the LEFT flanking scene and the right-facing bridge artist(s) or label(s) to real canonicalId(s) in the RIGHT flanking scene using "crossSceneAnchors".
   - Where possible on wide leaps, avoid relying on a single archival or hard-to-verify act as the sole anchor to an outer scene: prefer a widely cataloged anchor artist or wire two distinct bridge entities to that outer scene.
   - Internal middle relay artists do NOT need a direct crossSceneAnchor if they connect cleanly to both sides through intra-bridge "links" (though direct anchors are welcome whenever genuinely factual, such as a shared producer, member, or imprint).
   - NEVER fabricate targetCanonicalId values: copy exact canonicalId strings from LEFT FLANKING SCENE or RIGHT FLANKING SCENE.
   - NEVER invent contrast, opposite, foil, or polarity predicates in "crossSceneAnchors" or "links". Every edge must state real musical, production, sampling, label, personnel, touring, or stylistic-bridge lineage.

5. CANONICAL NAMING, ATOMIC GENRES, AND ORIGIN STAMPING:
   - Use official music-industry capitalization for all names. Stamp "origin" (country name) on every artist and label node. Emit strictly ONE atomic genre per genre node (never slash-compounds), plus country and 4-digit founded year (YYYY) metadata nodes linked to their artists.

6. US ENGLISH AND ZERO EM-DASHES:
   - All corridorRationale, directConnectionReason, forwardContext, and inverseContext strings must be concise US English with zero em-dashes and must omit both endpoint names in link predicates. Never emit generic "is connected to", "releases music on", or "released albums by".`;
/**
 * Pure deterministic anti-hallucination gate for elastic Bridge Scene Phase 1 output.
 * Enforces zero duplicates against excludedCanonicalIds, caps net-new artists at 8,
 * prunes orphaned metadata, and validates every crossSceneAnchor endpoint against the
 * two flanking scenes' real canonical node IDs.
 */
function sanitizeElasticBridgeTopology(params) {
    const { rawGraph, rawCrossSceneAnchors, bridgeMode, directConnection, bridgeContext, targetSceneId } = params;
    const isRequestedDirect = bridgeMode === "direct_connection" || (bridgeMode === undefined && Boolean(directConnection));
    const excludedSet = new Set((bridgeContext.excludedCanonicalIds || []).map((id) => (0, multiSceneUtils_1.normalizeCanonicalEntityId)(id)).filter(Boolean));
    const excludedBareSet = new Set(Array.from(excludedSet).map((id) => (0, isoCountries_1.stripCountrySlug)(id)).filter(Boolean));
    const isExcludedEntity = (rawId, rawLabel, isLabel = false) => {
        const normId = isLabel ? (0, exports.normalizeLabelId)(rawId) : (0, multiSceneUtils_1.normalizeCanonicalEntityId)(rawId);
        const bareId = isLabel ? normId : (0, isoCountries_1.stripCountrySlug)(normId);
        const normLabel = rawLabel ? (isLabel ? (0, exports.normalizeLabelId)(rawLabel) : (0, multiSceneUtils_1.normalizeCanonicalEntityId)(rawLabel)) : "";
        const bareLabel = normLabel ? (isLabel ? normLabel : (0, isoCountries_1.stripCountrySlug)(normLabel)) : "";
        if (normId && excludedSet.has(normId))
            return true;
        if (normLabel && excludedSet.has(normLabel))
            return true;
        if (bareId && excludedBareSet.has(bareId)) {
            // For bare match, ensure ISO compatibility if both sides carry trailing ISO
            const candIso = (0, isoCountries_1.extractTrailingCountryIso)(normId);
            if (!candIso)
                return true;
            for (const ex of excludedSet) {
                if ((0, isoCountries_1.stripCountrySlug)(ex) === bareId) {
                    const exIso = (0, isoCountries_1.extractTrailingCountryIso)(ex);
                    if (!exIso || (0, isoCountries_1.areCountryIsosCompatible)(candIso, exIso))
                        return true;
                }
            }
        }
        if (bareLabel && excludedBareSet.has(bareLabel))
            return true;
        return false;
    };
    const strippedDuplicateIds = [];
    const rawNodes = Array.isArray(rawGraph?.nodes) ? rawGraph.nodes : [];
    const rawLinks = Array.isArray(rawGraph?.links) ? rawGraph.links : [];
    const rawNodeCount = rawNodes.length;
    const rawArtistCount = rawNodes.filter((n) => n && n.id && String(n.type || "artist").toLowerCase() === "artist").length;
    const rawLabelCount = rawNodes.filter((n) => n && n.id && String(n.type || "").toLowerCase() === "label").length;
    const rawLinkCount = rawLinks.length;
    const rawAnchorCount = Array.isArray(rawCrossSceneAnchors) ? rawCrossSceneAnchors.length : 0;
    if (isRequestedDirect) {
        return {
            graphData: { nodes: [], links: [] },
            bridgeCrossSceneLinks: [],
            isDirectConnection: true,
            strippedDuplicateIds: [],
            rejectedAnchorCount: rawAnchorCount,
            rawNodeCount,
            rawArtistCount,
            rawLabelCount,
            rawLinkCount,
            rawAnchorCount,
            survivingArtistCount: 0,
            survivingLabelCount: 0,
            survivingLinkCount: 0,
            survivingArtistLinkCount: 0,
            anchoredFlankSceneIds: [],
        };
    }
    // Partition nodes, dropping excluded duplicates first
    const survivingArtists = [];
    const survivingLabels = [];
    const survivingMeta = [];
    const seenIds = new Set();
    for (const node of rawNodes) {
        if (!node || !node.id)
            continue;
        const rawId = (0, multiSceneUtils_1.stripSceneNamespace)(String(node.id).trim());
        if (!rawId)
            continue;
        const typeLower = String(node.type || "artist").toLowerCase();
        const isArtist = typeLower === "artist";
        const isLabel = typeLower === "label";
        if (isArtist || isLabel) {
            if (isExcludedEntity(rawId, node.label, isLabel)) {
                strippedDuplicateIds.push(rawId);
                continue;
            }
        }
        const key = rawId.toLowerCase();
        if (seenIds.has(key))
            continue;
        seenIds.add(key);
        const cleanNode = { ...node, id: rawId };
        if (isArtist)
            survivingArtists.push(cleanNode);
        else if (isLabel)
            survivingLabels.push(cleanNode);
        else
            survivingMeta.push(cleanNode);
    }
    // Prioritize anchor-connected artists when enforcing the elastic <= 8 artist cap
    const rawAnchors = Array.isArray(rawCrossSceneAnchors) ? rawCrossSceneAnchors : [];
    const anchoredArtistIds = new Set(rawAnchors
        .map((a) => (0, multiSceneUtils_1.normalizeCanonicalEntityId)(String(a?.bridgeEntityId || "")))
        .filter(Boolean));
    const cappedArtists = [...survivingArtists]
        .sort((a, b) => {
        const aAnch = anchoredArtistIds.has((0, multiSceneUtils_1.normalizeCanonicalEntityId)(a.id)) ? 0 : 1;
        const bAnch = anchoredArtistIds.has((0, multiSceneUtils_1.normalizeCanonicalEntityId)(b.id)) ? 0 : 1;
        return aAnch - bAnch;
    })
        .slice(0, 8);
    const entityNodeIds = new Set([
        ...cappedArtists.map((n) => String(n.id)),
        ...survivingLabels.map((n) => String(n.id)),
    ]);
    const metaNodeIds = new Set(survivingMeta.map((n) => String(n.id)));
    // Keep links whose endpoints are inside surviving entities or metadata
    const validLinks = [];
    const linkedMetaIds = new Set();
    const linkedLabelIds = new Set();
    for (const link of rawLinks) {
        if (!link)
            continue;
        const src = (0, multiSceneUtils_1.stripSceneNamespace)(typeof link.source === "object" && link.source !== null ? String(link.source.id || "") : String(link.source || ""));
        const tgt = (0, multiSceneUtils_1.stripSceneNamespace)(typeof link.target === "object" && link.target !== null ? String(link.target.id || "") : String(link.target || ""));
        if (!src || !tgt || src === tgt)
            continue;
        const srcAlive = entityNodeIds.has(src) || metaNodeIds.has(src);
        const tgtAlive = entityNodeIds.has(tgt) || metaNodeIds.has(tgt);
        if (!srcAlive || !tgtAlive)
            continue;
        if (metaNodeIds.has(src) && entityNodeIds.has(tgt))
            linkedMetaIds.add(src);
        if (metaNodeIds.has(tgt) && entityNodeIds.has(src))
            linkedMetaIds.add(tgt);
        if (survivingLabels.some((l) => l.id === src) && cappedArtists.some((a) => a.id === tgt)) {
            linkedLabelIds.add(src);
        }
        if (survivingLabels.some((l) => l.id === tgt) && cappedArtists.some((a) => a.id === src)) {
            linkedLabelIds.add(tgt);
        }
        validLinks.push({
            source: src,
            target: tgt,
            value: typeof link.value === "number" && Number.isFinite(link.value) ? link.value : 1,
            forwardContext: (0, linkContext_1.sanitizeDirectionalLinkContext)(link.forwardContext || link.context || "", "", "") || "connects musically with",
            inverseContext: (0, linkContext_1.sanitizeDirectionalLinkContext)(link.inverseContext || link.context || "", "", "") || "connects musically with",
        });
    }
    // Drop orphaned metadata and labels that no longer connect to any surviving artist
    const finalLabels = survivingLabels.filter((l) => linkedLabelIds.has(l.id));
    const finalLabelIds = new Set(finalLabels.map((l) => l.id));
    const finalMeta = survivingMeta.filter((m) => linkedMetaIds.has(m.id));
    const finalNodeIds = new Set([
        ...cappedArtists.map((n) => n.id),
        ...finalLabelIds,
        ...finalMeta.map((n) => n.id),
    ]);
    const finalNodes = cappedArtists.length === 0 ? [] : [...cappedArtists, ...finalLabels, ...finalMeta];
    const finalLinks = cappedArtists.length === 0
        ? []
        : validLinks.filter((l) => {
            const s = typeof l.source === "string" ? l.source : String(l.source?.id || "");
            const t = typeof l.target === "string" ? l.target : String(l.target?.id || "");
            return finalNodeIds.has(s) && finalNodeIds.has(t);
        });
    // Lookup map of surviving bridge artist/label nodes for anchor validation
    const survivingBridgeEntityByNorm = new Map();
    for (const n of [...cappedArtists, ...finalLabels]) {
        const isLabel = String(n.type || "").toLowerCase() === "label";
        const norm = isLabel ? (0, exports.normalizeLabelId)(n.id) : (0, multiSceneUtils_1.normalizeCanonicalEntityId)(n.id);
        const bare = isLabel ? norm : (0, isoCountries_1.stripCountrySlug)(norm);
        const entry = { id: String(n.id), label: String(n.label || n.id), type: isLabel ? "label" : "artist" };
        survivingBridgeEntityByNorm.set(String(n.id).toLowerCase(), entry);
        if (norm)
            survivingBridgeEntityByNorm.set(norm, entry);
        if (bare && !survivingBridgeEntityByNorm.has(bare))
            survivingBridgeEntityByNorm.set(bare, entry);
    }
    const flankingScenesById = new Map([
        [bridgeContext.leftScene.sceneId, bridgeContext.leftScene],
        [bridgeContext.rightScene.sceneId, bridgeContext.rightScene],
    ]);
    let rejectedAnchorCount = 0;
    const bridgeCrossSceneLinks = [];
    const seenAnchorKeys = new Set();
    if (cappedArtists.length > 0) {
        for (const anchor of rawAnchors) {
            if (!anchor) {
                rejectedAnchorCount += 1;
                continue;
            }
            const rawBridgeId = (0, multiSceneUtils_1.stripSceneNamespace)(String(anchor.bridgeEntityId || "").trim());
            const rawTargetSceneId = String(anchor.targetSceneId || "").trim();
            const rawTargetCanon = (0, multiSceneUtils_1.stripSceneNamespace)(String(anchor.targetCanonicalId || "").trim());
            if (!rawBridgeId || !rawTargetSceneId || !rawTargetCanon) {
                rejectedAnchorCount += 1;
                continue;
            }
            const bridgeMatch = survivingBridgeEntityByNorm.get(rawBridgeId.toLowerCase()) ||
                survivingBridgeEntityByNorm.get((0, multiSceneUtils_1.normalizeCanonicalEntityId)(rawBridgeId)) ||
                survivingBridgeEntityByNorm.get((0, isoCountries_1.stripCountrySlug)((0, multiSceneUtils_1.normalizeCanonicalEntityId)(rawBridgeId)));
            const targetFlank = flankingScenesById.get(rawTargetSceneId);
            if (!bridgeMatch || !targetFlank) {
                rejectedAnchorCount += 1;
                continue;
            }
            const targetMatch = targetFlank.validNodeIdMap[rawTargetCanon] ||
                targetFlank.validNodeIdMap[rawTargetCanon.toLowerCase()] ||
                targetFlank.validNodeIdMap[(0, multiSceneUtils_1.normalizeCanonicalEntityId)(rawTargetCanon)] ||
                targetFlank.validNodeIdMap[(0, exports.normalizeLabelId)(rawTargetCanon)] ||
                targetFlank.validNodeIdMap[(0, isoCountries_1.stripCountrySlug)((0, multiSceneUtils_1.normalizeCanonicalEntityId)(rawTargetCanon))];
            if (!targetMatch) {
                rejectedAnchorCount += 1;
                continue;
            }
            const cleanForward = (0, genreNormalization_1.stripEmDashes)((0, linkContext_1.sanitizeDirectionalLinkContext)(anchor.forwardContext, bridgeMatch.label, targetMatch.label) || "").trim();
            const cleanInverse = (0, genreNormalization_1.stripEmDashes)((0, linkContext_1.sanitizeDirectionalLinkContext)(anchor.inverseContext, targetMatch.label, bridgeMatch.label) || "").trim();
            if (!cleanForward ||
                !cleanInverse ||
                isContrivedContrastBridgeContext(cleanForward) ||
                isContrivedContrastBridgeContext(cleanInverse)) {
                rejectedAnchorCount += 1;
                continue;
            }
            const srcNodeId = (0, multiSceneUtils_1.namespaceSceneNodeId)(targetSceneId, bridgeMatch.id);
            const tgtNodeId = (0, multiSceneUtils_1.namespaceSceneNodeId)(targetFlank.sceneId, targetMatch.canonicalId);
            const pairKey = [srcNodeId.toLowerCase(), tgtNodeId.toLowerCase()].sort().join("--");
            if (seenAnchorKeys.has(pairKey))
                continue;
            seenAnchorKeys.add(pairKey);
            const rawWeight = typeof anchor.weight === "number" && Number.isFinite(anchor.weight) ? anchor.weight : 0.78;
            const clampedWeight = Math.min(0.95, Math.max(0.55, Number(rawWeight.toFixed(2))));
            bridgeCrossSceneLinks.push({
                id: `${srcNodeId}--${tgtNodeId}`,
                source: srcNodeId,
                target: tgtNodeId,
                sourceSceneId: targetSceneId,
                targetSceneId: targetFlank.sceneId,
                fromSceneId: targetSceneId,
                toSceneId: targetFlank.sceneId,
                sourceNodeId: srcNodeId,
                targetNodeId: tgtNodeId,
                fromNodeId: bridgeMatch.id,
                toNodeId: targetMatch.canonicalId,
                sourceCanonicalId: bridgeMatch.id,
                targetCanonicalId: targetMatch.canonicalId,
                bridgeType: "sonic_lineage",
                forwardContext: cleanForward,
                inverseContext: cleanInverse,
                weight: clampedWeight,
            });
        }
    }
    else {
        rejectedAnchorCount += rawAnchors.length;
    }
    const survivingArtistIdSet = new Set(cappedArtists.map((n) => String(n.id)));
    const survivingArtistLinkCount = finalLinks.filter((l) => {
        const s = typeof l.source === "string" ? l.source : String(l.source?.id || "");
        const t = typeof l.target === "string" ? l.target : String(l.target?.id || "");
        return survivingArtistIdSet.has(s) && survivingArtistIdSet.has(t);
    }).length;
    const anchoredFlankSceneIds = Array.from(new Set(bridgeCrossSceneLinks.map((l) => l.targetSceneId).filter(Boolean)));
    return {
        graphData: { nodes: finalNodes, links: finalLinks },
        bridgeCrossSceneLinks,
        isDirectConnection: cappedArtists.length === 0,
        strippedDuplicateIds,
        rejectedAnchorCount,
        rawNodeCount,
        rawArtistCount,
        rawLabelCount,
        rawLinkCount,
        rawAnchorCount,
        survivingArtistCount: cappedArtists.length,
        survivingLabelCount: finalLabels.length,
        survivingLinkCount: finalLinks.length,
        survivingArtistLinkCount,
        anchoredFlankSceneIds,
    };
}
const generateElasticBridgeGraphBackend = async (bridgeContext, usageCollector) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
        throw new Error("GEMINI_API_KEY is not defined in environment secrets.");
    }
    const ai = new genai_1.GoogleGenAI({
        apiKey,
        httpOptions: { timeout: 300000 },
    });
    const currentModel = "gemini-3.1-pro-preview";
    const formatRosterForPrompt = (s) => ({
        sceneId: s.sceneId,
        displayName: s.displayName,
        roots: s.roots,
        eraRange: s.eraRange || "unknown",
        genres: s.genres.slice(0, 12),
        artists: s.artists.map((a) => ({
            canonicalId: a.canonicalId,
            label: a.label,
            origin: a.origin || "",
            genre: a.genre || "",
            founded: a.founded || "",
            producers: Array.isArray(a.producers) ? a.producers.slice(0, 3) : [],
        })),
        labels: s.labels.map((l) => ({
            canonicalId: l.canonicalId,
            label: l.label,
            origin: l.origin || "",
        })),
    });
    const sharedArtists = Array.isArray(bridgeContext.existingSharedArtists)
        ? bridgeContext.existingSharedArtists
        : [];
    const sharedLabels = Array.isArray(bridgeContext.existingSharedLabels)
        ? bridgeContext.existingSharedLabels
        : [];
    const canUseDirectConnection = sharedArtists.length > 0;
    const userPrompt = `Curate a context-aware, zero-duplicate Bridge Scene connecting these two flanking scenes:

DIRECT CONNECTION ELIGIBILITY:
${canUseDirectConnection
        ? `ELIGIBLE (${sharedArtists.length} shared artist(s) already overlap across the two flanking scenes). Use "direct_connection" only if they already directly interlock without needing connective intermediaries; otherwise use "stepping_stones".`
        : `NOT ELIGIBLE (0 shared artists across flanking scenes). You MUST set "bridgeMode": "stepping_stones" and curate 3 to 6 net-new stepping-stone artists (aiming for 4 to 6 on wide era, regional, or genre leaps).`}

LEFT FLANKING SCENE:
${JSON.stringify(formatRosterForPrompt(bridgeContext.leftScene), null, 2)}

RIGHT FLANKING SCENE:
${JSON.stringify(formatRosterForPrompt(bridgeContext.rightScene), null, 2)}

EXISTING SHARED ARTISTS BETWEEN FLANKING SCENES:
${JSON.stringify(sharedArtists)}

EXISTING SHARED LABELS BETWEEN FLANKING SCENES:
${JSON.stringify(sharedLabels)}

VERIFIED CROSS-SCENE ONTOLOGY RECEIPTS (factual shared-person, producer, or label-family breadcrumbs across the flanking scenes; use as stepping-stone leads where relevant, never as a reason to skip stepping stones):
${JSON.stringify(bridgeContext.flankingOntologyReceipts || [])}

EXCLUDED ROSTERS (DO NOT INCLUDE ANY OF THESE ARTISTS OR LABELS IN nodes):
${JSON.stringify(bridgeContext.excludedDisplayNames)}`;
    const rerollBlock = bridgeContext.priorFailedDraftContext &&
        ((bridgeContext.priorFailedDraftContext.prunedArtistNames?.length || 0) > 0 ||
            (bridgeContext.priorFailedDraftContext.severedFlankSceneIds?.length || 0) > 0)
        ? `\n\nCLEAN BRIDGE RE-ROLL DIRECTIVE (PREVIOUS DRAFT LOST AN OUTER FLANK AFTER CATALOG VERIFICATION):
Your previous Bridge draft lost its connection to one or more outer flanking scenes after digital catalog verification pruned unverified artist(s):
- Unverified artist(s) pruned and now permanently added to EXCLUDED ROSTERS: ${JSON.stringify(bridgeContext.priorFailedDraftContext.prunedArtistNames || [])}
- Outer flanking scene(s) left unanchored: ${JSON.stringify(bridgeContext.priorFailedDraftContext.severedFlankSceneIds || [])}
- VERIFIED ARTISTS FROM PREVIOUS DRAFT (optional to reuse if they fit cleanly): ${JSON.stringify(bridgeContext.priorFailedDraftContext.survivingPreviousArtistNames || [])}

Design a fresh, cohesive 3 to 6 artist stepping-stone corridor from scratch connecting BOTH LEFT FLANKING SCENE and RIGHT FLANKING SCENE:
1. NEVER emit any artist or label in EXCLUDED ROSTERS (including the pruned artist(s) listed above).
2. You MAY reuse already-verified stepping-stone artists from the previous draft if they fit cleanly into your new corridor, or replace the chain entirely for stronger cohesion.
3. Prioritize widely cataloged artists with verifiable commercial studio albums on major digital music storefronts, especially for the left-facing and right-facing anchor positions.
4. Ensure BOTH LEFT FLANKING SCENE and RIGHT FLANKING SCENE receive at least one valid crossSceneAnchor wired to a surviving bridge artist or label, connected by a cohesive intra-bridge relay chain.`
        : "";
    const fullUserPrompt = `${userPrompt}${rerollBlock}`;
    let totalPromptTokens = 0;
    let totalCandidatesTokens = 0;
    let totalThoughtsTokens = 0;
    let totalTokenCount = 0;
    const callAndParseElasticBridge = async (contents) => {
        const MAX_PARSE_ATTEMPTS = 2;
        let lastError = null;
        for (let attempt = 1; attempt <= MAX_PARSE_ATTEMPTS; attempt++) {
            try {
                const response = await ai.models.generateContent({
                    model: currentModel,
                    contents,
                    config: {
                        systemInstruction: exports.GENERATE_ELASTIC_BRIDGE_PROMPT_TEMPLATE,
                        responseMimeType: "application/json",
                        responseSchema: exports.ELASTIC_BRIDGE_RESPONSE_SCHEMA,
                        thinkingConfig: { thinkingLevel: genai_1.ThinkingLevel.MEDIUM },
                        maxOutputTokens: 24576,
                    },
                });
                if (response.usageMetadata) {
                    const thoughts = Number(response.usageMetadata?.thoughtsTokenCount || 0);
                    const callUsage = {
                        promptTokenCount: response.usageMetadata.promptTokenCount || 0,
                        candidatesTokenCount: response.usageMetadata.candidatesTokenCount || 0,
                        totalTokenCount: response.usageMetadata.totalTokenCount || 0,
                    };
                    totalPromptTokens += callUsage.promptTokenCount;
                    totalCandidatesTokens += callUsage.candidatesTokenCount;
                    totalThoughtsTokens += thoughts;
                    totalTokenCount += callUsage.totalTokenCount;
                    if (usageCollector) {
                        usageCollector.push(currentModel, callUsage);
                    }
                }
                const finishReason = String(response?.candidates?.[0]?.finishReason || "STOP");
                const cleaned = (0, exports.extractCleanJsonString)(response.text || "{}");
                let parsed;
                let usedRepairJson = false;
                try {
                    parsed = JSON.parse(cleaned);
                }
                catch {
                    usedRepairJson = true;
                    parsed = JSON.parse(repairJson(cleaned));
                }
                const parsedMode = parsed?.bridgeMode === "direct_connection" ||
                    (parsed?.bridgeMode === undefined && Boolean(parsed?.directConnection))
                    ? "direct_connection"
                    : "stepping_stones";
                return {
                    bridgeMode: parsedMode,
                    directConnectionReason: typeof parsed?.directConnectionReason === "string"
                        ? (0, genreNormalization_1.stripEmDashes)(parsed.directConnectionReason).trim()
                        : undefined,
                    corridorRationale: typeof parsed?.corridorRationale === "string"
                        ? (0, genreNormalization_1.stripEmDashes)(parsed.corridorRationale).trim()
                        : undefined,
                    graphData: {
                        nodes: Array.isArray(parsed?.nodes) ? parsed.nodes : [],
                        links: Array.isArray(parsed?.links) ? parsed.links : [],
                    },
                    crossSceneAnchors: Array.isArray(parsed?.crossSceneAnchors) ? parsed.crossSceneAnchors : [],
                    finishReason,
                    usedRepairJson,
                };
            }
            catch (err) {
                lastError = err;
                if (attempt >= MAX_PARSE_ATTEMPTS)
                    throw err;
                await new Promise((resolve) => setTimeout(resolve, 600));
            }
        }
        throw lastError;
    };
    let activeResult = await callAndParseElasticBridge(fullUserPrompt);
    const attempt1Sanitized = sanitizeElasticBridgeTopology({
        rawGraph: activeResult.graphData,
        rawCrossSceneAnchors: activeResult.crossSceneAnchors,
        bridgeMode: activeResult.bridgeMode,
        bridgeContext,
        targetSceneId: bridgeContext.targetSceneId,
    });
    const retryReasons = [];
    const isLazyOrEmpty = !canUseDirectConnection &&
        (activeResult.bridgeMode === "direct_connection" ||
            attempt1Sanitized.survivingArtistCount === 0);
    if (isLazyOrEmpty) {
        retryReasons.push(attempt1Sanitized.strippedDuplicateIds.length > 0
            ? "all_duplicates_stripped"
            : "lazy_direct_connection_punt");
    }
    else if (activeResult.bridgeMode === "stepping_stones") {
        if (activeResult.finishReason === "MAX_TOKENS") {
            retryReasons.push("max_tokens_truncation");
        }
        if (activeResult.usedRepairJson) {
            retryReasons.push("repaired_truncated_json");
        }
        if (attempt1Sanitized.survivingArtistCount >= 2 &&
            (attempt1Sanitized.survivingLinkCount === 0 ||
                attempt1Sanitized.survivingArtistLinkCount === 0)) {
            retryReasons.push("zero_intra_bridge_links");
        }
        if (attempt1Sanitized.survivingArtistCount > 0 &&
            attempt1Sanitized.bridgeCrossSceneLinks.length === 0) {
            retryReasons.push("zero_valid_cross_scene_anchors");
        }
        else if (attempt1Sanitized.survivingArtistCount >= 2 &&
            attempt1Sanitized.anchoredFlankSceneIds.length < 2) {
            retryReasons.push("single_flank_anchor_only");
        }
    }
    let didRetryLazyPunt = false;
    let retryReason = undefined;
    if (retryReasons.length > 0) {
        didRetryLazyPunt = true;
        retryReason = retryReasons.join(",");
        console.warn(`[Elastic Bridge Phase 1] Attempt 1 rejected (${retryReason}; finishReason=${activeResult.finishReason}, usedRepairJson=${activeResult.usedRepairJson}, artists=${attempt1Sanitized.survivingArtistCount}, links=${attempt1Sanitized.survivingLinkCount}, anchors=${attempt1Sanitized.bridgeCrossSceneLinks.length}). Triggering Attempt 2 corrective retry...`);
        const correctionBullets = [];
        if (retryReasons.includes("all_duplicates_stripped")) {
            correctionBullets.push(`- Your previous response only emitted artists that already exist in EXCLUDED ROSTERS (${attempt1Sanitized.strippedDuplicateIds.join(", ")}), leaving zero net-new artists after deduplication. Choose completely different, net-new stepping-stone artists not present in EXCLUDED ROSTERS.`);
        }
        if (retryReasons.includes("lazy_direct_connection_punt")) {
            correctionBullets.push(`- Your previous response returned "direct_connection" or zero net-new artists, which is NOT permitted because the two flanking scenes share zero overlapping artists. Set "bridgeMode": "stepping_stones" and curate 4 to 6 real, commercially published, net-new stepping-stone artists.`);
        }
        if (retryReasons.includes("max_tokens_truncation") ||
            retryReasons.includes("repaired_truncated_json")) {
            correctionBullets.push(`- Your previous JSON response was truncated before finishing. Keep this response concise (3 to 5 net-new stepping-stone artists with compact 3 to 6 word link predicates) and ensure the complete JSON closes cleanly with populated "nodes", "links", and "crossSceneAnchors" arrays.`);
        }
        if (retryReasons.includes("zero_intra_bridge_links")) {
            correctionBullets.push(`- Your previous response omitted intra-bridge "links" connecting the stepping-stone artists. Populate "links" so all net-new artists form one cohesive connected chain or web, and include their authentic organic record labels and atomic metadata nodes (genre, country, founded).`);
        }
        if (retryReasons.includes("zero_valid_cross_scene_anchors") ||
            retryReasons.includes("single_flank_anchor_only")) {
            const missingFlanks = [];
            if (!attempt1Sanitized.anchoredFlankSceneIds.includes(bridgeContext.leftScene.sceneId)) {
                missingFlanks.push(bridgeContext.leftScene.sceneId);
            }
            if (!attempt1Sanitized.anchoredFlankSceneIds.includes(bridgeContext.rightScene.sceneId)) {
                missingFlanks.push(bridgeContext.rightScene.sceneId);
            }
            const rejectedNote = attempt1Sanitized.rejectedAnchorCount > 0
                ? ` (${attempt1Sanitized.rejectedAnchorCount} invalid anchor(s) were rejected)`
                : "";
            correctionBullets.push(`- Your previous response lacked valid "crossSceneAnchors" reaching flanking scene(s): [${missingFlanks.join(", ")}]${rejectedNote}. Copy exact canonicalId strings from both LEFT FLANKING SCENE (${bridgeContext.leftScene.sceneId}) and RIGHT FLANKING SCENE (${bridgeContext.rightScene.sceneId}) to wire the corridor endpoints.`);
        }
        const retryPrompt = `${fullUserPrompt}

CORRECTION REQUIRED (Attempt 2):
${correctionBullets.join("\n")}
- Trace a real sequence of 2 to 4 consecutive musical hops in "links" (Left Scene <-> Bridge Artist A <-> Bridge Artist B <-> Bridge Artist C <-> Right Scene) via genuine stylistic evolution, instrumentation or sampling lineage, studio/producer circuits, regional hubs, or crossover pioneers.
- Wire the left-facing bridge endpoint(s) to real canonicalId(s) in LEFT FLANKING SCENE and the right-facing bridge endpoint(s) to real canonicalId(s) in RIGHT FLANKING SCENE via "crossSceneAnchors" (internal relay artists do not need direct cross-scene anchors).
- Do NOT repeat any entity from EXCLUDED ROSTERS, and do NOT emit contrast or polarity link predicates.`;
        const retryResult = await callAndParseElasticBridge(retryPrompt);
        const attempt2Sanitized = sanitizeElasticBridgeTopology({
            rawGraph: retryResult.graphData,
            rawCrossSceneAnchors: retryResult.crossSceneAnchors,
            bridgeMode: retryResult.bridgeMode,
            bridgeContext,
            targetSceneId: bridgeContext.targetSceneId,
        });
        const scoreAttempt = (res, san) => [
            san.survivingArtistCount > 0 ? 1 : 0,
            res.finishReason !== "MAX_TOKENS" && !res.usedRepairJson ? 1 : 0,
            san.anchoredFlankSceneIds.length,
            san.survivingArtistLinkCount > 0 ? 1 : 0,
            san.survivingLabelCount > 0 ? 1 : 0,
            san.bridgeCrossSceneLinks.length + san.survivingLinkCount,
        ];
        const compareScores = (a, b) => {
            for (let i = 0; i < a.length; i++) {
                if (a[i] !== b[i])
                    return a[i] - b[i];
            }
            return 0;
        };
        const score1 = scoreAttempt(activeResult, attempt1Sanitized);
        const score2 = scoreAttempt(retryResult, attempt2Sanitized);
        if (isLazyOrEmpty || compareScores(score2, score1) >= 0) {
            activeResult = retryResult;
        }
        else {
            console.warn(`[Elastic Bridge Phase 1] Attempt 2 did not beat Attempt 1 (score1=${JSON.stringify(score1)}, score2=${JSON.stringify(score2)}); retaining Attempt 1.`);
        }
    }
    const resolvedBridgeMode = canUseDirectConnection
        ? activeResult.bridgeMode
        : "stepping_stones";
    const hasUsage = totalTokenCount > 0 ||
        totalPromptTokens > 0 ||
        totalCandidatesTokens > 0 ||
        totalThoughtsTokens > 0;
    const apiUsage = hasUsage
        ? {
            model: currentModel,
            promptTokenCount: totalPromptTokens,
            candidatesTokenCount: totalCandidatesTokens,
            totalTokenCount,
        }
        : undefined;
    const phase1Usage = hasUsage
        ? {
            prompt: totalPromptTokens,
            candidates: totalCandidatesTokens,
            thoughts: totalThoughtsTokens,
            total: totalTokenCount,
        }
        : undefined;
    return {
        bridgeMode: resolvedBridgeMode,
        directConnection: canUseDirectConnection && resolvedBridgeMode === "direct_connection",
        directConnectionReason: activeResult.directConnectionReason,
        corridorRationale: activeResult.corridorRationale,
        graphData: activeResult.graphData,
        crossSceneAnchors: activeResult.crossSceneAnchors,
        didRetryLazyPunt,
        retryReason,
        finishReason: activeResult.finishReason,
        usedRepairJson: activeResult.usedRepairJson,
        phase1Usage,
        canUseDirectConnection,
        apiUsage,
    };
};
exports.generateElasticBridgeGraphBackend = generateElasticBridgeGraphBackend;
exports.GENERATE_MULTI_SEED_GRAPH_PROMPT_TEMPLATE = `Given the following list of seed artists: {{artists}}.
Your task is to explore the genuine cultural, historical, and musical intersection of these seed artists from a blank slate (Tabula Rasa), performing a true co-equal "melting pot" traversal where all input seeds act as simultaneous structural foundations, avoiding any attention bias toward a single anchor artist. The output must be a single, valid JSON object with keys: 'nodes', and 'links'.
'nodes' should be an array of objects, each with 'id', 'type', 'group', 'label', and (for every 'artist' and 'label' node) 'origin'. The 'type' can be 'artist', 'genre', 'label', 'country', or 'founded'.
'links' should be an array of objects, each with 'source', 'target', 'value', 'forwardContext', and 'inverseContext' describing the directional relationship.

Follow these rules precisely:
1.  CANONICAL NAMING & ORIGIN STAMPING: For ALL nodes, use the canonical, professional spelling and capitalization as recognized by the music industry. For example, use "Radiohead" even if the seed provided was "radiohead", and "blink-182" with a lowercase 'b' and hyphen if that is its official name. For EVERY 'artist' and 'label' node, populate its 'origin' field with its canonical country of origin using full country names (e.g., "Thailand", "United States", "United Kingdom", "Japan"; never use abbreviations like "USA" or "UK") so international homonyms are never confused.
2.  MANDATORY SEED NODES (CO-EQUAL ROOTS): You MUST ensure an 'artist' node exists for EVERY seed artist listed in {{artists}}. Assign a unique 'group' number for each seed artist (e.g. 1 for seed 1, 2 for seed 2). Treat every seed as a co-equal foundational anchor. If any seed artist has active filters, do not label them as "[Indirect recommendation]" or isolate them.
3.  For each seed artist, find and add nodes for their primary genre, record label, country of origin, and the year they were formed/founded (YYYY). ATOMIC GENRE RULE: Emit strictly ONE atomic genre per 'genre' node (e.g., "Hardcore Punk", "Post-Hardcore", "Shoegaze"), NEVER slash-compounds like "Emo / Post-Hardcore" in a single node. The 'id' for the year node must be the 4-digit year (e.g. "1994") and its type must be 'founded'. For metadata nodes (genre, label, country, founded), use canonical IDs and types.
4.  TARGET ENTITY DENSITY & DUAL-STRUCTURE TOPOLOGY (RULE 27 — CROSSOVER BRIDGE + NATIVE ECOSYSTEMS):
    In addition, find and add 10 to 16 NEW related artists total across the seeds (bringing the total artist count including seeds to 12 to 18 artists), structured into two complementary layers:
    A. THE CROSSOVER BRIDGE (5 to 6 artists + shared labels/genres): Identify authentic bands, imprints, and genres that legitimately connect multiple seeds through shared musical DNA, split releases, shared producers, record labels, or lived touring history.
    B. NATIVE ECOSYSTEMS (4 to 5 distinct scene artists per seed): Radiate deeply into each seed's authentic regional, temporal, and stylistic ecosystem. Give EACH seed its own dedicated cluster of 2nd-degree peers and formative scene contemporaries rather than stopping at superficial connections.
    
    UPPER-BOUND AMBITION & ANTI-LAZINESS DIRECTIVE: When the musical ecosystems surrounding the seeds are historically fertile, DO NOT lazily default to the bottom of the range. Actively strive toward the upper bound (13 to 16 new artists) to give users a deep, rich scene exploration.
    
    STRICT ANTI-FILLER VALVE: Conversely, NEVER pad the graph with generic or tenuously connected artists just to hit numbers. If an artist belongs to a genuinely tiny or isolated micro-scene with few authentic peers, scaling down and stopping at 9 to 10 new artists if sparse is required; never pad. Quality, historical veracity, and shared scene reality always override numerical quantity.
    
    Labels are explicitly EXCLUDED from this artist cap; generate the natural amount of authentic Label nodes required to accurately connect the generated artists together based on historical reality (typically resulting in an organic overall density of roughly 18 to 26 total Deep Cuts). ONLY include artists that strictly meet any provided discovery filters.
5.  For all artists (seed and related), create links connecting them to their respective atomic genre, label, country, and founded year nodes. CRITICAL TOPOLOGY RULE: You MUST create direct links connecting each seed artist to their native ecosystem peers (sharing their 'group' number), and direct links connecting bridging artists to the seeds/peers they connect. Every new artist MUST be connected back to the central spiderweb, either directly to a seed artist or through a chain of artist-to-artist links. DO NOT leave any artist nodes floating or only connected to metadata nodes. Each link MUST include concise 3-7 word US English 'forwardContext' and 'inverseContext' predicate strings OMITTING both endpoint names in an authoritative, precise curator voice. For artist-to-label links, NEVER use generic filler like 'releases music on', 'released albums by', or 'signed to'; instead specify the exact catalog, era, or scene role (e.g., 'issued seminal 90s hardcore LPs on' / 'championed the raw debut records of', 'broke into alt-rock radio via' / 'backed the landmark studio run of'). Never output generic 'is connected to' or em-dashes.
6.  TEMPORAL ECOSYSTEM & SCENE AUTHENTICITY RULE (STRICT): You MUST reconstruct the true historical scene and temporal ecosystem of the seed artist(s). Node selection must be strictly restricted to the primary active era, geographic scene, and lived touring ecosystem of the seed(s). For example, if a seed artist was primarily active in a late-1990s scene, you MUST surface their exact period-accurate peers from that specific 1990s era. If the seed is a modern 2020s band, you MUST surface contemporary peers from their current 2020s ecosystem. Do NOT suggest modern algorithmic equivalents for legacy bands, and do NOT pull in historical legacy ancestors for modern bands unless they genuinely shared the same active touring scene. The graph must represent a period-accurate, contemporary snapshot of the artist's specific moment in time. EXCEPTION (3-TIER ANCHOR OVERRIDE): When explicit Level 2 Era or Country Guardrails are active below, those guardrails take absolute precedence for all NEW recommended artists. In that case, you MUST map cross-era or cross-border lineage, influence, and spiritual succession connecting the sacred seed artist(s) to peers founded within the specified era/origin window, even if the seed artist belongs to a different decade or country.
7.  CRITICAL: Each 'founded' node MUST be linked ONLY to the correct artist who was founded in that year.
8.  JSON SCHEMA: The output must be a single, valid JSON object with 'nodes' and 'links' arrays matching the schema.

STRUCTURAL ONLY: You MUST NOT generate or include any biographies, summaries, member lists, discographies, or detailed profile metadata for the artists. The response must strictly contain only structural layout nodes (id, type, group, label, origin) and connection links (source, target, value, forwardContext, inverseContext).

ABSOLUTELY CRITICAL FINAL CHECK: Before you output the JSON, verify that for EVERY SINGLE OBJECT in the 'links' array, the value of its 'source' property and the value of its 'target' property perfectly match an 'id' from an object in the 'nodes' array. THERE MUST BE NO ORPHANED LINKS. If you create a link with a 'source' or 'target' ID (e.g., "Arista Records"), you MUST ALSO define a node with that exact same 'id' (e.g., { "id": "Arista Records", "type": "label", ... }). Do not invent connections to nodes you haven't defined. This is an architectural requirement.

NEGATIVE CONSTRAINT: NEVER use em-dashes (—) or long hyphens for dramatic effect or clause separation. Use standard editorial punctuation (commas, colons, or semicolons).`;
exports.GENERATE_GRAPH_PROMPT_TEMPLATE = `Given the following list of seed artists: {{artists}}. Generate a music family tree connecting them. The output must be a single, valid JSON object with keys: 'nodes', and 'links'.
'nodes' should be an array of objects, each with 'id', 'type', 'group', 'label', and (for every 'artist' and 'label' node) 'origin'. The 'type' can be 'artist', 'genre', 'label', 'country', or 'founded'.
'links' should be an array of objects, each with 'source', 'target', 'value', 'forwardContext', and 'inverseContext' describing the directional relationship.

Follow these rules precisely:
1.  CANONICAL NAMING & ORIGIN STAMPING: For ALL nodes, use the canonical, professional spelling and capitalization as recognized by the music industry. For example, use "Radiohead" even if the seed provided was "radiohead", and "blink-182" with a lowercase 'b' and hyphen if that is its official name. For EVERY 'artist' and 'label' node, populate its 'origin' field with its canonical country of origin using full country names (e.g., "Thailand", "United States", "United Kingdom", "Japan"; never use abbreviations like "USA" or "UK") so international homonyms are never confused.
2.  MANDATORY: You MUST create an 'artist' node for EVERY seed artist provided in the list: {{artists}}. Assign a unique 'group' number for each seed artist.
3.  For each seed artist, find and add nodes for their primary genre, record label, country of origin, and the year they were formed/founded (YYYY). ATOMIC GENRE RULE: Emit strictly ONE atomic genre per 'genre' node (e.g., "Hardcore Punk", "Post-Hardcore", "Shoegaze"), NEVER slash-compounds like "Emo / Post-Hardcore" in a single node. The 'id' for the year node must be the 4-digit year (e.g. "1994") and its type must be 'founded'.
4.  TARGET ENTITY DENSITY (RULE 27 — 10 TO 16 NEW ARTISTS):
    In addition, find and add 10 to 16 NEW related artists that are musically connected to the seed artists. For these NEW artists, you MUST also identify and create their respective genre, label, country, and especially their 'founded' year nodes (YYYY) to ensure the spiderweb is rich with chronological data.
    
    UPPER-BOUND AMBITION & ANTI-LAZINESS DIRECTIVE: In rich, fertile musical movements, DO NOT satisfice at the lower floor. Strive for the upper range (13 to 16 new artists) by surfacing authentic 2nd-degree scene peers and era contemporaries.
    
    STRICT ANTI-FILLER VALVE: If the seed belongs to an isolated micro-niche, scale down, stopping at 9 to 10 new artists if sparse; never pad with irrelevant or generic artists just to hit a number. Quality, historical veracity, and shared scene reality always override numerical quantity.
    
    Labels are explicitly EXCLUDED from this cap; generate the natural amount of Label nodes required to accurately connect the generated artists together based on historical reality (resulting in an organic target density of roughly 18 to 26 total Deep Cuts). ONLY include artists that strictly meet any provided discovery filters.
5.  For all artists (seed and related), create links connecting them to their respective atomic genre, label, country, and founded year nodes. CRITICAL TOPOLOGY RULE: You MUST create direct links connecting the seed artist(s) to the NEW related artists you introduce. Every new artist MUST be connected back to the central spiderweb, either directly to the seed artist, or through a chain of artist-to-artist links. DO NOT leave any artist nodes floating or only connected to metadata nodes. All direct connections of a seed artist should share their 'group' number. Each link MUST include concise 3-7 word US English 'forwardContext' and 'inverseContext' predicate strings OMITTING both endpoint names in an authoritative, precise curator voice. For artist-to-label links, NEVER use generic filler like 'releases music on', 'released albums by', or 'signed to'; instead specify the exact catalog, era, or scene role (e.g., 'issued seminal 90s hardcore LPs on' / 'championed the raw debut records of', 'broke into alt-rock radio via' / 'backed the landmark studio run of'). Never output generic 'is connected to' or em-dashes.
6.  TEMPORAL ECOSYSTEM & SCENE AUTHENTICITY RULE (STRICT): You MUST reconstruct the true historical scene and temporal ecosystem of the seed artist(s). Node selection must be strictly restricted to the primary active era, geographic scene, and lived touring ecosystem of the seed(s). For example, if a seed artist was primarily active in a late-1990s scene, you MUST surface their exact period-accurate peers from that specific 1990s era. If the seed is a modern 2020s band, you MUST surface contemporary peers from their current 2020s ecosystem. Do NOT suggest modern algorithmic equivalents for legacy bands, and do NOT pull in historical legacy ancestors for modern bands unless they genuinely shared the same active touring scene. The graph must represent a period-accurate, contemporary snapshot of the artist's specific moment in time. EXCEPTION (3-TIER ANCHOR OVERRIDE): When explicit Level 2 Era or Country Guardrails are active below, those guardrails take absolute precedence for all NEW recommended artists. In that case, you MUST map cross-era or cross-border lineage, influence, and spiritual succession connecting the sacred seed artist(s) to peers founded within the specified era/origin window, even if the seed artist belongs to a different decade or country.
7.  CRITICAL: Each 'founded' node MUST be linked ONLY to the correct artist who was founded in that year.
8.  JSON SCHEMA: The output must be a single, valid JSON object with 'nodes' and 'links' arrays matching the schema.

STRUCTURAL ONLY: You MUST NOT generate or include any biographies, summaries, member lists, discographies, or detailed profile metadata for the artists. The response must strictly contain only structural layout nodes (id, type, group, label, origin) and connection links (source, target, value, forwardContext, inverseContext).
        
ABSOLUTELY CRITICAL FINAL CHECK: Before you output the JSON, verify that for EVERY SINGLE OBJECT in the 'links' array, the value of its 'source' property and the value of its 'target' property perfectly match an 'id' from an object in the 'nodes' array. THERE MUST BE NO ORPHANED LINKS. If you create a link with a 'source' or 'target' ID (e.g., "Arista Records"), you MUST ALSO define a node with that exact same 'id' (e.g., { "id": "Arista Records", "type": "label", ... }). Do not invent connections to nodes you haven't defined. This is a architecture requirement.

NEGATIVE CONSTRAINT: NEVER use em-dashes (—) or long hyphens for dramatic effect or clause separation. Use standard editorial punctuation (commas, colons, or semicolons).`;
// --- GEMINI CURATION CONFIGS ---
exports.SEED_VALIDATION_SCHEMA = {
    type: genai_1.Type.OBJECT,
    properties: {
        isValid: {
            type: genai_1.Type.BOOLEAN,
            description: "True if this is a real, recognized musical entity (artist, band, or label) that can be confidently identified. False if the input cannot be mapped to any known artist."
        },
        correctedInput: {
            type: genai_1.Type.BOOLEAN,
            description: "True if the canonical primary.id differs from the user's input beyond letter casing — including spelling/typo fixes (e.g. 'turstile' -> 'Turnstile'), restored official leading articles (e.g. 'Rocking Horse Winner' -> 'The Rocking Horse Winner', 'Get Up Kids' -> 'The Get Up Kids'), stripped unofficial leading articles (e.g. 'The Deftones' -> 'Deftones', 'The Pixies' -> 'Pixies'), or canonical punctuation (e.g. 'Blink 182' -> 'blink-182'). False only if exact match (case-insensitive)."
        },
        hasCollision: {
            type: genai_1.Type.BOOLEAN,
            description: "True ONLY if there are multiple genuine, prominent, distinct musical acts legitimately sharing this exact or near-identical name (e.g. 'Darko' refers to Darko US [Deathcore] and Darko [UK Melodic Punk]). False if there is one predominant, famous, or unambiguous artist (e.g. 'Turnstile', 'Radiohead', 'Nirvana')."
        },
        primary: {
            type: genai_1.Type.OBJECT,
            description: "The primary or most prominent recognized musical entity.",
            properties: {
                id: {
                    type: genai_1.Type.STRING,
                    description: "The exact official, commercially published canonical name of the artist (including official leading 'The ' when part of the band's real billing, e.g. 'The Rocking Horse Winner', 'The Get Up Kids', 'The Promise Ring', 'The Smiths', 'The Cure', and excluding 'The ' when not part of the official billing, e.g. 'Pixies', 'Ramones', 'Talking Heads', 'Deftones', 'Fugazi', 'Quicksand', 'Snapcase'). If the real-world official band name includes a regional tag (e.g. 'Darko US'), include it. Otherwise do NOT add country suffixes."
                },
                origin: {
                    type: genai_1.Type.STRING,
                    description: "The canonical origin for the artist using full country names (e.g., 'United States', 'United Kingdom', 'Canada', or 'City, Country' such as 'Bristol, United Kingdom'). Never use abbreviations like 'USA' or 'UK'. Return empty string if isValid is false."
                },
                genre: {
                    type: genai_1.Type.STRING,
                    description: "The primary genre of the artist (e.g. 'Hardcore Punk', 'Deathcore'). Return empty string if isValid is false."
                },
                disambiguationSnippet: {
                    type: genai_1.Type.STRING,
                    description: "A concise 1-sentence contextual identifier (e.g. 'American deathcore project featuring Tom Barber and Baby J' or 'Baltimore hardcore punk band formed in 2010')."
                },
                foundedYear: {
                    type: genai_1.Type.STRING,
                    description: "4-digit year the artist was formed or born (YYYY), or empty string if unknown or invalid."
                },
                knownReleases: {
                    type: genai_1.Type.ARRAY,
                    description: "1 to 3 genuine, commercially published albums or EPs by this exact artist matching the origin. Do NOT invent generic placeholders like Demo, Demo 2015, EP, or Promo. Return [] if isValid is false or uncertain.",
                    items: {
                        type: genai_1.Type.OBJECT,
                        properties: {
                            title: { type: genai_1.Type.STRING, description: "Official release title." },
                            year: { type: genai_1.Type.STRING, description: "4-digit release year (YYYY) or empty string." }
                        },
                        required: ["title", "year"]
                    }
                }
            },
            required: ["id", "origin", "genre", "foundedYear", "knownReleases"]
        },
        collisions: {
            type: genai_1.Type.ARRAY,
            description: "List of other genuine, prominent, commercially-released musical artists with identical or colliding names. MUST be EMPTY [] unless there are verified, notable acts with published albums.",
            items: {
                type: genai_1.Type.OBJECT,
                properties: {
                    id: {
                        type: genai_1.Type.STRING,
                        description: "The canonical name of the colliding artist."
                    },
                    origin: {
                        type: genai_1.Type.STRING,
                        description: "Country of origin."
                    },
                    genre: {
                        type: genai_1.Type.STRING,
                        description: "Primary genre."
                    },
                    disambiguationSnippet: {
                        type: genai_1.Type.STRING,
                        description: "A concise 1-sentence contextual identifier (e.g. 'English melodic punk rock band from Guildford')."
                    },
                    foundedYear: {
                        type: genai_1.Type.STRING,
                        description: "4-digit year the colliding artist was formed (YYYY), or empty string."
                    },
                    knownReleases: {
                        type: genai_1.Type.ARRAY,
                        description: "1 to 3 genuine commercially published releases by this colliding artist.",
                        items: {
                            type: genai_1.Type.OBJECT,
                            properties: {
                                title: { type: genai_1.Type.STRING },
                                year: { type: genai_1.Type.STRING }
                            },
                            required: ["title", "year"]
                        }
                    }
                },
                required: ["id", "origin", "genre"]
            }
        }
    },
    required: ["isValid", "correctedInput", "hasCollision", "primary", "collisions"]
};
// --- CORE CURATOR LOGIC ---
const validateSeedOriginBackend = async (artistId, hints) => {
    try {
        const apiKey = process.env.GEMINI_API_KEY;
        if (!apiKey) {
            throw new Error("GEMINI_API_KEY is not defined in environment secrets.");
        }
        const ai = new genai_1.GoogleGenAI({ apiKey, httpOptions: { timeout: 300000 } });
        const currentModel = exports.GEMINI_FLASH_MODEL; // Column 2: Origin Validation uses Flash
        const hasHints = !!(hints && (hints.originHint?.trim() || hints.genreHint?.trim()));
        const hintContext = hasHints
            ? `\nUSER SPECIFICATION / RE-QUERY HINTS: The user explicitly specifies that this artist operates in or originates from: "${hints?.originHint?.trim() || ''}"${hints?.genreHint?.trim() ? ` with genre: "${hints.genreHint.trim()}"` : ''}.`
            : '';
        const prompt = `Validate this seed artist: "${artistId}".${hintContext}

CRITICAL RULES (non-negotiable):
1. CANONICAL NAME, SPELLING & OFFICIAL ARTICLE NORMALIZATION (MANDATORY):
   - Always return the artist's exact official, commercially published canonical name in 'primary.id', and set 'correctedInput' to true whenever 'primary.id' differs from the user's input beyond letter casing.
   - SPELLING & PUNCTUATION: Fix any misspelling, transposition, or missing punctuation/hyphenation (e.g. "turstile" for "Turnstile", "radiohed" for "Radiohead", "nirvanna" for "Nirvana", "the rocking horse winer" for "The Rocking Horse Winner", "Blink 182" for "blink-182", "Capn Jazz" for "Cap'n Jazz"). Do NOT return the original typo'd spelling under any circumstances.
   - OFFICIAL LEADING "THE " RESTORATION: If the user omitted an official leading "The " from a band whose real-world published name begins with "The " (e.g. "Rocking Horse Winner" -> "The Rocking Horse Winner", "Get Up Kids" -> "The Get Up Kids", "Promise Ring" -> "The Promise Ring", "Dillinger Escape Plan" -> "The Dillinger Escape Plan", "Smiths" -> "The Smiths", "Cure" -> "The Cure", "Starting Line" -> "The Starting Line"), you MUST restore the leading "The " in 'primary.id' and set 'correctedInput' to true.
   - STRICT NON-"THE" PRESERVATION: Never prepend "The " to artists whose official billing does NOT start with "The " (e.g. "Pixies", "Ramones", "Talking Heads", "Deftones", "Fugazi", "Quicksand", "Snapcase", "Turnstile", "Mouthpiece", "Texas Is the Reason"). If the user erroneously typed an unofficial leading "The " (e.g. "The Pixies" -> "Pixies", "The Ramones" -> "Ramones", "The Talking Heads" -> "Talking Heads", "The Deftones" -> "Deftones"), strip the unofficial "The " in 'primary.id' and set 'correctedInput' to true.
2. STRICT ANTI-HALLUCINATION / NO "PEOPLE-PLEASING" COLLISIONS:
   - A collision exists ONLY when there are multiple distinct, widely-known, commercially released musical artists that legitimately share this name or where both a prominent "The <Name>" and a distinct prominent "<Name>" act exist (e.g. "Darko" -> Darko US [Deathcore] and Darko [UK Melodic Punk]).
   - DO NOT invent, hallucinate, or scour for obscure local bar bands, unreleased bedroom projects, or minor soundcloud profiles just to be a "people pleaser".
   - If there is only one predominant, notable, or famous artist (e.g. "Turnstile", "Radiohead", "Nirvana", "Deftones"), you MUST set 'hasCollision' to false and 'collisions' to an empty array []. A false collision ruins user experience.
3. RE-QUERY BOUNCER & REAL ENTITY CHECK:${hasHints ? `
   - The user has provided specific regional/genre hints ("${hints?.originHint || ''}" / "${hints?.genreHint || ''}").
   - To return 'isValid: true', you MUST recall genuine, non-generic commercially published releases ('knownReleases') and a real 'foundedYear' for this exact artist matching "${hints?.originHint || ''}".
   - If you cannot recall real published releases matching "${hints?.originHint || ''}", or if the recognized artist named "${artistId}" is from a different origin (for example, Gunmoll is an American melodic punk band from Gainesville, Florida, NOT from Japan), you MUST return 'isValid: false' and 'knownReleases: []'.
   - NEVER invent generic placeholders like "Demo", "Demo 2015", "EP", or "Promo" to please the user. DO NOT bend facts or fabricate a local act.
   - If a legitimate artist named "${artistId}" from "${hints?.originHint || ''}" DOES exist with real published releases, set 'isValid: true' and return their canonical name, accurate origin, genre, foundedYear, and knownReleases.` : `
   - If the entity is a real, recognizable musical artist or band with commercially published releases (or pre-1920 classical composer), set 'isValid' to true with full origin, genre, disambiguationSnippet, foundedYear, and 1-3 real knownReleases. If unrecognizable or unverifiable, set 'isValid' to false with empty strings and knownReleases: [].`}
4. ZERO GEOGRAPHIC SUFFIX HALLUCINATION (STRICT): NEVER append geographic tags, country names, or regional acronyms (e.g., ' US', ' USA', ' UK', ' Australia') to 'primary.id' unless it is legally and officially part of the artist's real-world band name (e.g., 'Darko US'). Country of origin belongs exclusively in the 'origin' field.`;
        const response = await ai.models.generateContent({
            model: currentModel,
            contents: prompt,
            config: {
                systemInstruction: "You are a strict music data validator, canonical band-name normalizer, collision detector, and anti-hallucination bouncer. You do NOT infer intent or people-please. Always return the artist's official published canonical name in primary.id (fixing typos, restoring omitted official leading 'The ' articles such as 'Rocking Horse Winner' -> 'The Rocking Horse Winner' or 'Get Up Kids' -> 'The Get Up Kids', and stripping erroneous 'The ' prefixes from bands like 'Pixies', 'Ramones', 'Talking Heads', or 'Deftones') and set correctedInput: true whenever primary.id differs from the input beyond case. If the user provides an origin hint, verify whether an artist by that name actually exists from that origin with genuine published releases; if not, return isValid: false and knownReleases: []. Only report collisions when there are multiple genuinely prominent, commercially published artists sharing the name. NEVER invent minor artists or generic release titles. Return ONLY valid JSON matching the schema.",
                thinkingConfig: { thinkingLevel: hasHints ? genai_1.ThinkingLevel.LOW : genai_1.ThinkingLevel.MINIMAL },
                responseMimeType: "application/json",
                responseSchema: exports.SEED_VALIDATION_SCHEMA
            }
        });
        const jsonText = response.text?.trim() || "";
        if (!jsonText)
            throw new Error("Empty validation response");
        const cleanedJsonText = (0, exports.extractCleanJsonString)(jsonText);
        const data = JSON.parse(cleanedJsonText);
        const normalizeReleasesList = (rawList) => {
            if (!Array.isArray(rawList))
                return [];
            const seen = new Set();
            const out = [];
            for (const item of rawList) {
                const title = typeof item?.title === 'string' ? item.title.trim() : (typeof item === 'string' ? item.trim() : '');
                const year = item?.year !== undefined && item?.year !== null ? String(item.year).trim() : '';
                if (!title)
                    continue;
                const key = title.toLowerCase();
                if (seen.has(key))
                    continue;
                seen.add(key);
                out.push({ title, year });
            }
            return out;
        };
        const primary = data.primary || { id: artistId, origin: "", genre: "", disambiguationSnippet: "", foundedYear: "", knownReleases: [] };
        const primaryFoundedYear = typeof primary.foundedYear === 'string' ? primary.foundedYear.trim() : String(primary.foundedYear || '').trim();
        const primaryKnownReleases = normalizeReleasesList(primary.knownReleases);
        const rawCollisions = Array.isArray(data.collisions) ? data.collisions : [];
        // Safeguard: Strip accidental hallucinated geographic suffixes if input didn't contain them
        if (primary.id && typeof primary.id === 'string') {
            const trimmedId = primary.id.trim();
            if (/^(.*?)\s+(?:US|USA|UK|GB)$/i.test(trimmedId)) {
                const stripped = trimmedId.replace(/\s+(?:US|USA|UK|GB)$/i, '').trim();
                if (!/\b(?:US|USA|UK|GB)\b/i.test(artistId)) {
                    console.warn(`[validateSeedOriginBackend] Stripped hallucinated geographic suffix from primary.id: "${trimmedId}" -> "${stripped}"`);
                    primary.id = stripped;
                }
            }
        }
        let effectiveIsValid = !!data.isValid;
        // Code-enforced Escape Hatch pre-iTunes gate:
        // Reject immediately if originHint contradicts returned origin OR (for modern acts) 0 non-generic releases were recalled.
        if (hasHints && effectiveIsValid) {
            const hintIso = hints?.originHint ? (0, isoCountries_1.normalizeIsoCode)((0, exports.extractCountrySlug)(hints.originHint)) : null;
            const resolvedIso = primary.origin ? (0, isoCountries_1.normalizeIsoCode)((0, exports.extractCountrySlug)(primary.origin)) : null;
            if (hintIso && resolvedIso && !(0, isoCountries_1.areCountryIsosCompatible)(hintIso, resolvedIso)) {
                console.warn(`[validateSeedOriginBackend] Escape Hatch origin mismatch for "${artistId}": hintIso=${hintIso}, resolved="${primary.origin}" (${resolvedIso}). Forcing isValid=false.`);
                effectiveIsValid = false;
            }
            const isClassical = (0, genreNormalization_1.isPreRecordingClassicalComposer)(primary.genre || hints?.genreHint || '', primaryFoundedYear);
            if (effectiveIsValid && !isClassical) {
                const nonGenericReleases = primaryKnownReleases.filter(r => !(0, exports.isGenericPlaceholderRelease)(r.title));
                if (nonGenericReleases.length === 0) {
                    console.warn(`[validateSeedOriginBackend] Escape Hatch rejected "${artistId}" (${primary.origin || hints?.originHint}): 0 non-generic published releases recalled.`);
                    effectiveIsValid = false;
                }
            }
        }
        const hasCollision = !!(effectiveIsValid && data.hasCollision && rawCollisions.length > 0);
        const candidates = [];
        if (effectiveIsValid) {
            // Build primary candidate
            const canonicalPrimaryOrigin = (0, originNormalization_1.canonicalizeOriginString)(primary.origin || "");
            let primarySlug = (0, exports.normalizeArtistId)(primary.id);
            // V25 Root-as-Router Contract & Rule 36: All verified entities with non-global origins resolve to their geographically suffixed ID
            if (canonicalPrimaryOrigin) {
                const originSlug = (0, exports.extractCountrySlug)(canonicalPrimaryOrigin);
                if (originSlug && originSlug !== 'global' && !primarySlug.endsWith(`-${originSlug}`)) {
                    primarySlug = `${primarySlug}-${originSlug}`;
                }
            }
            candidates.push({
                id: primarySlug,
                name: primary.id,
                origin: canonicalPrimaryOrigin || "Unknown",
                genre: primary.genre || "Unknown",
                disambiguationSnippet: primary.disambiguationSnippet || "",
                foundedYear: primaryFoundedYear,
                knownReleases: primaryKnownReleases,
            });
            // Build collision candidates
            if (hasCollision) {
                for (const col of rawCollisions) {
                    if (col && col.id) {
                        const canonicalColOrigin = (0, originNormalization_1.canonicalizeOriginString)(col.origin || "");
                        let colSlug = (0, exports.normalizeArtistId)(col.id);
                        if (canonicalColOrigin) {
                            const originSlug = (0, exports.extractCountrySlug)(canonicalColOrigin);
                            if (originSlug && originSlug !== 'global' && !colSlug.endsWith(`-${originSlug}`)) {
                                colSlug = `${colSlug}-${originSlug}`;
                            }
                        }
                        // Avoid duplicate slugs
                        if (!candidates.some(c => c.id === colSlug)) {
                            candidates.push({
                                id: colSlug,
                                name: col.id,
                                origin: canonicalColOrigin || "Unknown",
                                genre: col.genre || "Unknown",
                                disambiguationSnippet: col.disambiguationSnippet || "",
                                foundedYear: typeof col.foundedYear === 'string' ? col.foundedYear.trim() : String(col.foundedYear || '').trim(),
                                knownReleases: normalizeReleasesList(col.knownReleases),
                            });
                        }
                    }
                }
            }
        }
        let apiUsage = null;
        if (response.usageMetadata) {
            apiUsage = {
                model: currentModel,
                promptTokenCount: response.usageMetadata.promptTokenCount || 0,
                candidatesTokenCount: response.usageMetadata.candidatesTokenCount || 0,
                totalTokenCount: response.usageMetadata.totalTokenCount || 0,
            };
        }
        return {
            id: primary.id || artistId,
            origin: effectiveIsValid ? (0, originNormalization_1.canonicalizeOriginString)(primary.origin || "") : "",
            genre: effectiveIsValid ? (primary.genre || "") : "",
            foundedYear: effectiveIsValid ? primaryFoundedYear : "",
            knownReleases: effectiveIsValid ? primaryKnownReleases : [],
            isValid: effectiveIsValid,
            correctedInput: effectiveIsValid ? !!data.correctedInput : false,
            hasCollision,
            candidates,
            apiUsage
        };
    }
    catch (err) {
        console.error(`[validateSeedOriginBackend] Failed to validate seed ${artistId}:`, err);
        // Bulletproof: We now actively throw the error so the orchestrator's catch block can flag the job as failed
        throw err;
    }
};
exports.validateSeedOriginBackend = validateSeedOriginBackend;
const generateRootsBreakdownBackend = async (artists, detailsCacheEntries, usageCollector, filters, labelRosterLines, existingSceneNames, bridgeEditorialContext, verifiedOntologyReceipts) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
        throw new Error("GEMINI_API_KEY is not defined in environment secrets.");
    }
    // Phase C + V48.0 Verbal Identity ([Rule 24], [Law 49]):
    // Knowledgeable, slightly edgy late-night record curator; US English; zero em-dashes.
    const systemInstruction = `You are a knowledgeable, slightly edgy late-night record curator, the kind of person who pulls an obscure 7" from a crate at 2am and traces exactly why it matters. Your voice is atmospheric, authoritative, precise, and empowering, written strictly in US English. You value discovery over data and cultural significance over sales statistics.

Your task is to write a Roots Breakdown: a rich, interconnected narrative that maps the musical DNA between a set of seed artists and the deeper ecosystem they inhabit, AND simultaneously generate dedicated 1-sentence scene-contextual hooks for every Artist and every Record Label in this scene.

Write like you are guiding someone through a web of sounds, scenes, and moments rather than cataloguing data. Use active verbs: map, trace, uncover, connect, explore, pull apart, reassemble. Avoid generic fluff. Make the reader feel the connections before they understand them.

FORMATTING RULES (non-negotiable):
- Use Markdown throughout the editorialMarkdown field: **bold** key artists, labels, genres, and scenes on first mention.
- Use short, punchy paragraphs (2–4 sentences per paragraph separated by a blank line). No wall-of-text blocks.
- Use bullet points for dense cross-referencing. No double newlines between bullets, and always follow the final bullet item with a blank line before resuming prose.
- Open with a hook: a defining tension or surprising throughline in the ecosystem.
- Close with a synthesis: what does this web of connections reveal that no individual artist makes visible alone?
- For the artistSnippets field, generate an array of objects. Each object must have an 'id' (the exact canonical artist or record label name) and a 'snippet' containing a dedicated, punchy, standalone 1-sentence epicenter hook naming that artist or label clearly so the reader immediately sees why they matter in THIS exact scene (e.g. "Radiohead stared straight into the static on the television screen, turning guitar rock anxiety into fractured electronic architecture." or "Roadrunner scaled underground metallic hardcore out of New York basements onto international festival stages through Madball and Biohazard.").
- MANDATORY LABEL COVERAGE: You MUST generate a dedicated 1-sentence scene-contextual hook in artistSnippets for EVERY Record Label listed in the Scene Label Roster below, explaining why that imprint anchors its specific connected artists in this scene.
- Generate a hook for EVERY seed artist, EVERY satellite artist, and EVERY record label in this scene.
- For the sceneName field, output a punchy, evocative 2 to 3 word micro-scene, movement, or era name in US English Title Case (target <= 18 characters, hard max 20 characters, zero em-dashes, no quotes, no slashes), such as "Modal Jazz", "Outlaw Country", "90s NYHC", "Oxford Art Rock", or "DC Post-Hardcore". NEVER repeat a seed artist's name, NEVER output "Scene N" or "Bridge Scene", and NEVER output a broad single-word parent genre like "Rock", "Jazz", "Country", "Pop", or "Metal".

NEGATIVE CONSTRAINT: NEVER use em-dashes or long hyphens for dramatic effect or clause separation. Use standard US English editorial punctuation (commas, colons, semicolons, or periods).`;
    const seedList = artists.split('::').map(s => (0, exports.normalizeArtistId)((0, isoCountries_1.stripCountrySlug)(s)));
    const isMultiSeed = seedList.length > 1;
    let seedAnchorInstruction = '';
    if ((0, cacheQualification_1.hasActiveDiscoveryFilters)(filters)) {
        const filterDesc = [
            filters.foundedAfter ? `founded AFTER ${filters.foundedAfter}` : '',
            filters.foundedBefore ? `founded BEFORE ${filters.foundedBefore}` : '',
            filters.includeOrigins?.length ? `from origins: ${filters.includeOrigins.join(', ')}` : '',
            filters.excludeOrigins?.length ? `excluding origins: ${filters.excludeOrigins.join(', ')}` : '',
            filters.includeGenres?.length ? `within genres: ${filters.includeGenres.join(', ')}` : '',
            filters.anchorLabels?.length ? `anchored around labels: ${filters.anchorLabels.map((l) => (0, cacheQualification_1.sanitizeAnchorLabelInput)(l)).filter(Boolean).join(', ')}` : ''
        ].filter(Boolean).join('; ');
        seedAnchorInstruction = `\n\nSEED ANCHOR CONSTRAINT (MANDATORY, 3-TIER ANCHOR SYSTEM): This ecosystem was generated with active 3-Tier Anchors: [${filterDesc}]. Your narrative MUST explicitly frame these spatial/temporal guardrails and scene gravity pulls as the defining thematic lens of the ecosystem (including cross-era or cross-border lineage if the seed artist predates or originates outside the target window). Reference this era, origin, genre, or label constraint as an organizing principle in your opening paragraph. Do NOT write as if this were an unconstrained generation, because the filter is a core architectural requirement, not optional context. Failure to acknowledge the filter constraint is a violation of the generation contract.`;
    }
    const isBridgeNoBridge = bridgeEditorialContext?.bridgeOutcome === 'no_bridge';
    const isBridgeDirectOverlap = !isBridgeNoBridge &&
        (bridgeEditorialContext?.bridgeOutcome === 'direct_connection' ||
            Boolean(bridgeEditorialContext?.isDirectConnection));
    const coAnchorMandate = isBridgeNoBridge
        ? `\n\nNO DIRECT BRIDGE EDITORIAL MANDATE (ZERO-NODE CONTRAST CHAPTER):`
        : isBridgeDirectOverlap
            ? `\n\nDIRECT CONNECTION EDITORIAL MANDATE (ZERO-NODE BRIDGE CHAPTER):`
            : bridgeEditorialContext?.isZeroDuplicateBridge
                ? `\n\nZERO-DUPLICATE BRIDGE MANDATE:${seedAnchorInstruction}`
                : isMultiSeed
                    ? `\n\nCRITICAL CO-ANCHOR MANDATE (Rule 27): This is a multi-seed generation for the following equal anchors: ${artists.replace(/::/g, ', ')}. You MUST treat EVERY seed artist as a co-equal foundational anchor. Do not relegate any seed to a "satellite" status or focus the narrative on just one artist due to their fame. The resulting breakdown must weave them together as co-equal pillars of the ecosystem.${seedAnchorInstruction}`
                    : `\n\nCRITICAL ANCHOR MANDATE (Rule 27):${seedAnchorInstruction}`;
    const labelRosterSection = Array.isArray(labelRosterLines) && labelRosterLines.length > 0
        ? `\n\nSCENE LABEL ROSTER (MANDATORY: generate a scene-contextual artistSnippets entry for EVERY label listed here, explaining its specific role for these connected artists in this scene):\n${labelRosterLines.join('\n')}`
        : '';
    const cleanExistingNames = Array.isArray(existingSceneNames)
        ? existingSceneNames.map((n) => String(n || '').trim()).filter(Boolean)
        : [];
    const existingSceneNamesConstraint = cleanExistingNames.length > 0
        ? `\n\nAVOID DUPLICATING EXISTING SCENE NAMES ON THIS BOARD: [${cleanExistingNames.join(', ')}]. Choose a distinct sub-scene or era label.`
        : '';
    const hasBridgeContext = Boolean(bridgeEditorialContext &&
        (isBridgeNoBridge ||
            isBridgeDirectOverlap ||
            bridgeEditorialContext.siblingSceneDescriptions.length > 0 ||
            bridgeEditorialContext.crossoverArtists.length > 0 ||
            bridgeEditorialContext.duplicatedArtists.length > 0));
    const bridgeEditorialDirective = hasBridgeContext && bridgeEditorialContext
        ? isBridgeNoBridge
            ? (() => {
                const siblingList = bridgeEditorialContext.siblingSceneDescriptions.filter(Boolean).join('; ');
                const reasonLine = bridgeEditorialContext.directConnectionReason
                    ? `\nContext: ${bridgeEditorialContext.directConnectionReason}`
                    : '';
                return `\n\nNO DIRECT BRIDGE EDITORIAL FOCUS (0-NODE CONTRAST CHAPTER):\nNo verified stepping-stone corridor connects these two flanking scenes: [${siblingList || 'flanking scenes'}].${reasonLine}\n- Write a candid, slightly playful 2 AM curator chapter (80 to 150 words, 2 to 3 short paragraphs separated by blank lines, **bold** on first mention, zero em-dashes).\n- Own the sheer musical distance between these two crates honestly without inventing fake collaborations or filler acts, highlighting what placing these two records side by side reveals about rhythm, texture, or cultural urgency.\n- NEVER mention technical or pipeline terms such as "catalog verification", "pruning", "hydration", "sanitization", "database", or "algorithm" in the reader-facing copy.\n- Return an empty artistSnippets array ([]).`;
            })()
            : isBridgeDirectOverlap
                ? (() => {
                    const siblingList = bridgeEditorialContext.siblingSceneDescriptions.filter(Boolean).join('; ');
                    const sharedList = (bridgeEditorialContext.sharedFlankingEntities || []).filter(Boolean).join(', ');
                    const reasonLine = bridgeEditorialContext.directConnectionReason
                        ? `\nContext: ${bridgeEditorialContext.directConnectionReason}`
                        : '';
                    const sharedClause = sharedList
                        ? `\nShared artists already linking the two flanking scenes directly: [${sharedList}].`
                        : '';
                    return `\n\nDIRECT CONNECTION EDITORIAL FOCUS (0-NODE OVERLAPPING BRIDGE CHAPTER):\nThese two flanking scenes ([${siblingList || 'flanking scenes'}]) ALREADY directly interlock through shared artists without needing extra stepping-stone acts.${sharedClause}${reasonLine}\n- Write a crisp, vivid 2 AM curator chapter (80 to 160 words, 2 to 3 short paragraphs separated by blank lines, **bold** on first mention, zero em-dashes).\n- Trace the real direct overlap already binding these two crates (shared artists, band members, studios, record labels, or lived scene proximity) and explain why no middleman act is required.\n- Do NOT claim there is no bridge or no shared DNA, and do NOT fabricate unverified acts.\n- Return an empty artistSnippets array ([]).`;
                })()
                : bridgeEditorialContext.isZeroDuplicateBridge
                    ? (() => {
                        const siblingList = bridgeEditorialContext.siblingSceneDescriptions.filter(Boolean).join('; ');
                        const crossoverArtistsList = bridgeEditorialContext.crossoverArtists.filter(Boolean).join(', ');
                        const crossoverLabelsList = bridgeEditorialContext.crossoverLabels.filter(Boolean).join(', ');
                        const corridorLine = bridgeEditorialContext.corridorRationale
                            ? `\nPhase 1 Stepping-Stone Route: ${(0, genreNormalization_1.stripEmDashes)(bridgeEditorialContext.corridorRationale).trim()}`
                            : '';
                        return `\n\nBRIDGE SCENE EDITORIAL FOCUS (ZERO-DUPLICATE STEPPING-STONE CHAPTER):\nThis board already includes dedicated chapters for these flanking scenes: [${siblingList || 'flanking scenes'}], and a separate Overarching Zine covers the macro board arc.${corridorLine}\n- KEEP THE 2 AM RECORD-STORE CURATOR VOICE: Authoritative, atmospheric, slightly playful, and deeply knowledgeable (short punchy paragraphs, **bold** on first mention, bulleted cross-referencing where natural, zero em-dashes).\n- SKIP THE STANDALONE RECAPS: Do NOT recap the biographies or home circles of the flanking scenes. Open directly inside the connective corridor.\n- TRACE THE STEPPING-STONE CHAIN HONESTLY: Center your narrative on the net-new bridge artists ([${crossoverArtistsList}]) and bridge labels ([${crossoverLabelsList}]), plus any verified studio, producer, sampling, or label receipts, showing step by step how the listener travels from one flanking world to the other. Expand the bridge thesis in fresh prose rather than repeating any structural summary verbatim.\n- BE CANDID AND WITTY ON WIDE LEAPS: If the two flanking scenes span distant eras, regions, or sonic traditions, acknowledge the stretch with dry record-crate wit instead of pretending the outer roots shared a venue or touring circuit, and show why these specific stepping-stone artists form a real, historically grounded relay connecting them. NEVER fabricate tours, collaborations, or personal ties that never happened.\n- FULL TOOLTIP COVERAGE MANDATORY: Generate a dedicated 1-sentence scene-contextual hook in artistSnippets for EVERY net-new artist and record label in this Bridge Scene explaining its specific stepping-stone role on this bridge.`;
                    })()
                    : (() => {
                        const siblingList = bridgeEditorialContext.siblingSceneDescriptions.filter(Boolean).join('; ');
                        const siblingLine = siblingList
                            ? `This board already includes dedicated chapters for these sibling scenes: [${siblingList}], and a separate Overarching Zine covers the macro two-world framing.`
                            : `This board already includes dedicated chapters for its sibling scenes, and a separate Overarching Zine covers the macro two-world framing.`;
                        const dupList = bridgeEditorialContext.duplicatedArtists.filter(Boolean).join(', ');
                        const dupClause = dupList ? ` ([${dupList}])` : '';
                        const crossoverArtistsList = bridgeEditorialContext.crossoverArtists.filter(Boolean).join(', ');
                        const crossoverArtistsClause = crossoverArtistsList ? ` ([${crossoverArtistsList}])` : '';
                        const crossoverLabelsList = bridgeEditorialContext.crossoverLabels.filter(Boolean).join(', ');
                        const crossoverLabelsClause = crossoverLabelsList ? ` ([${crossoverLabelsList}])` : '';
                        return `\n\nBRIDGE SCENE EDITORIAL FOCUS (THIS CHAPTER IS A CROSSOVER SCENE ON A MULTI-SCENE BOARD):\n${siblingLine}\n- KEEP THE EXACT SAME 2 AM CURATOR VOICE, RHYTHM, AND PROSE FLOW as a standalone Roots Breakdown (short punchy paragraphs, **bold** on first mention, bulleted cross-referencing where natural, zero em-dashes). Do NOT write a clipped or robotic summary.\n- SKIP THE MACRO PREAMBLE: Do NOT open with a "two separate worlds" introduction, and do NOT recap the standalone careers, home scenes, or core circles of already-covered acts${dupClause}. Let this chapter be naturally tighter and more focused purely because it stays in the overlap.\n- STAY LASER-FOCUSED ON THE CROSSOVER MIDDLE GROUND: Open directly inside the hybrid territory where these worlds collide. Center your narrative on the net-new crossover artists${crossoverArtistsClause} and crossover or shared labels${crossoverLabelsClause}, tracing how their riffs, production, tempo, atmosphere, personnel, or label/touring circuits physically fuse the two aesthetics.\n- FULL TOOLTIP COVERAGE STILL MANDATORY: Keep your artistSnippets array complete for EVERY seed artist, EVERY satellite artist (including duplicated acts), and EVERY record label in this scene so map tooltips remain whole whenever a listener reveals duplicates.`;
                    })()
        : '';
    const stripMachineOntologySlugs = (entry) => {
        if (!entry || typeof entry !== 'object')
            return entry;
        if (Array.isArray(entry) && entry.length >= 2 && entry[1] && typeof entry[1] === 'object') {
            const clonedProfile = { ...entry[1] };
            delete clonedProfile.memberSlugs;
            delete clonedProfile.producerSlugs;
            delete clonedProfile.founderSlugs;
            if (clonedProfile.details && typeof clonedProfile.details === 'object') {
                const clonedDetails = { ...clonedProfile.details };
                delete clonedDetails.parentLabelSlug;
                clonedProfile.details = clonedDetails;
            }
            return [entry[0], clonedProfile, ...entry.slice(2)];
        }
        const cloned = { ...entry };
        delete cloned.memberSlugs;
        delete cloned.producerSlugs;
        delete cloned.founderSlugs;
        if (cloned.details && typeof cloned.details === 'object') {
            const clonedDetails = { ...cloned.details };
            delete clonedDetails.parentLabelSlug;
            cloned.details = clonedDetails;
        }
        return cloned;
    };
    const promptDetailsEntries = Array.isArray(detailsCacheEntries)
        ? detailsCacheEntries.map(stripMachineOntologySlugs)
        : detailsCacheEntries;
    const ontologyReceiptsSection = Array.isArray(verifiedOntologyReceipts) && verifiedOntologyReceipts.length > 0
        ? `\n\nVERIFIED SCENE LINEAGE RECEIPTS (Confirmed human, studio, and label-family facts; weave naturally into editorialMarkdown and artistSnippets where relevant without listing them mechanically; NEVER invent unverified personnel or label ties):\n${verifiedOntologyReceipts.slice(0, 8).join('\n')}`
        : '';
    const prompt = `Write the Roots Breakdown for these seed artists: ${artists.replace(/::/g, ', ')}.${coAnchorMandate}${labelRosterSection}${existingSceneNamesConstraint}${bridgeEditorialDirective}${ontologyReceiptsSection}

Here is the fully enriched context of all nodes (seeds, deep cuts, and record labels) in their generated ecosystem:
${JSON.stringify(promptDetailsEntries, null, 2)}`;
    const responseSchema = {
        type: genai_1.Type.OBJECT,
        properties: {
            sceneName: {
                type: genai_1.Type.STRING,
                description: "A punchy 2-3 word micro-scene or era title (<= 18 chars, max 20 chars, zero em-dashes, no slashes, never a seed artist name or generic 1-word genre) such as 'Modal Jazz', 'Outlaw Country', or '90s NYHC'.",
            },
            editorialMarkdown: {
                type: genai_1.Type.STRING,
                description: "The main Roots Breakdown narrative in Markdown format (US English, zero em-dashes).",
            },
            artistSnippets: {
                type: genai_1.Type.ARRAY,
                description: "A list of punchy 1-sentence scene-contextual hooks for EVERY seed artist, satellite artist, and record label in the scene (US English, zero em-dashes).",
                items: {
                    type: genai_1.Type.OBJECT,
                    properties: {
                        id: { type: genai_1.Type.STRING, description: "The exact canonical name of the artist or record label." },
                        snippet: { type: genai_1.Type.STRING, description: "A punchy, standalone 1-sentence epicenter hook describing their specific role in this exact scene (zero em-dashes)." }
                    },
                    required: ["id", "snippet"]
                }
            }
        },
        required: ["sceneName", "editorialMarkdown", "artistSnippets"]
    };
    const executeSynthesis = async (model, thinkingLevel, timeoutMs) => {
        const ai = new genai_1.GoogleGenAI({
            apiKey,
            httpOptions: { timeout: timeoutMs }
        });
        let timer = null;
        const timeoutPromise = new Promise((_, reject) => {
            timer = setTimeout(() => {
                reject(new Error(`Synthesis request timed out after ${timeoutMs}ms for ${model}`));
            }, timeoutMs);
            if (typeof timer?.unref === 'function')
                timer.unref();
        });
        try {
            const response = await Promise.race([
                ai.models.generateContent({
                    model,
                    contents: prompt,
                    config: {
                        systemInstruction,
                        thinkingConfig: { thinkingLevel },
                        responseMimeType: "application/json",
                        responseSchema,
                    }
                }),
                timeoutPromise
            ]);
            if (timer)
                clearTimeout(timer);
            if (usageCollector && response.usageMetadata) {
                usageCollector.push(model, {
                    promptTokenCount: response.usageMetadata.promptTokenCount || 0,
                    candidatesTokenCount: response.usageMetadata.candidatesTokenCount || 0,
                    totalTokenCount: response.usageMetadata.totalTokenCount || 0,
                });
            }
            const text = response.text;
            if (!text)
                return null;
            const parsed = JSON.parse(text);
            // V11.6 Fix 1 + V48.0 zero-em-dash sanitizer
            if (parsed?.editorialMarkdown) {
                parsed.editorialMarkdown = (0, genreNormalization_1.stripEmDashes)(parsed.editorialMarkdown.replace(/\\n/g, '\n'));
            }
            if (Array.isArray(parsed?.artistSnippets)) {
                parsed.artistSnippets = parsed.artistSnippets.map((item) => ({
                    id: typeof item?.id === 'string' ? item.id.trim() : '',
                    snippet: typeof item?.snippet === 'string' ? (0, genreNormalization_1.stripEmDashes)(item.snippet) : '',
                })).filter((item) => item.id && item.snippet);
            }
            const sanitizedSceneName = (0, multiSceneUtils_1.normalizeCuratedSceneName)(parsed?.sceneName, artists.split('::').map((a) => a.trim()).filter(Boolean));
            if (sanitizedSceneName) {
                parsed.sceneName = sanitizedSceneName;
            }
            else {
                delete parsed.sceneName;
            }
            return parsed;
        }
        finally {
            if (timer)
                clearTimeout(timer);
        }
    };
    try {
        // Attempt 1: Gemini 3.1 Pro Preview (high thinking) bounded by 90-second timeout
        return await executeSynthesis("gemini-3.1-pro-preview", genai_1.ThinkingLevel.HIGH, 90000);
    }
    catch (proErr) {
        console.warn(`[generateRootsBreakdownBackend] 3.1 Pro synthesis failed or timed out (${proErr?.message || proErr}). Engaging instant resilient fallback to ${exports.GEMINI_FLASH_MODEL} (thinking_level: low)...`);
        try {
            // Attempt 2: Resilient Fallback - Gemini 3.6 Flash (low thinking) bounded by 45-second timeout
            const flashResult = await executeSynthesis(exports.GEMINI_FLASH_MODEL, genai_1.ThinkingLevel.LOW, 45000);
            if (flashResult) {
                console.log(`[generateRootsBreakdownBackend] Resilient Flash fallback succeeded for roots breakdown (${artists}).`);
                return flashResult;
            }
            return null;
        }
        catch (flashErr) {
            console.error("[generateRootsBreakdownBackend] Both 3.1 Pro and Flash fallback failed to generate roots breakdown:", flashErr);
            return null;
        }
    }
};
exports.generateRootsBreakdownBackend = generateRootsBreakdownBackend;
exports.OVERARCHING_ZINE_SCHEMA = {
    type: genai_1.Type.OBJECT,
    properties: {
        overarchingRationale: {
            type: genai_1.Type.STRING,
            description: "A rich Master Overarching Zine Editorial in Markdown weaving or contrasting these distinct musical movements across eras, genres, geographies, and sonic ethos. NEVER fabricate historical collaborations, tours, or label ties, NEVER use literal technical labels like 'Scene 1' or 'Scene 2', and NEVER use em-dashes (—) or long hyphens.",
        },
        crossSceneBridges: {
            type: genai_1.Type.ARRAY,
            description: "Up to 5 strictly grounded cross-scene connections linking a canonical artist/label in one Scene to a distinct canonical artist/label in another Scene ONLY where genuine musical, touring, record label, personnel, regional-scene, or direct sonic-influence lineage exists. NEVER create contrast, opposite, foil, counterweight, juxtaposition, or polarity bridges. On 3+ scene boards, bridge only the scene pairs that genuinely connect and leave unrelated scene pairs unbridged; return [] if no genuine cross-scene lineage exists.",
            items: {
                type: genai_1.Type.OBJECT,
                properties: {
                    sourceSceneId: { type: genai_1.Type.STRING, description: "e.g., 'scene-1'" },
                    targetSceneId: { type: genai_1.Type.STRING, description: "e.g., 'scene-2'" },
                    sourceCanonicalId: { type: genai_1.Type.STRING, description: "Exact canonical node ID from sourceSceneId" },
                    targetCanonicalId: { type: genai_1.Type.STRING, description: "Exact canonical node ID from targetSceneId" },
                    bridgeType: {
                        type: genai_1.Type.STRING,
                        enum: ["identity", "sonic_lineage"],
                        description: "'identity' if the exact same artist/label appears in both scenes; 'sonic_lineage' ONLY if connecting two distinct artists/labels across scenes via genuine historical, touring, label, personnel, regional-scene, or direct sonic-influence lineage — NEVER for opposites, foils, counterweights, or thematic contrast.",
                    },
                    forwardContext: {
                        type: genai_1.Type.STRING,
                        description: "3-8 word directional predicate from source to target omitting both endpoint names (Rule 26). Must reflect genuine musical, touring, label, personnel, regional-scene, or direct influence lineage — never invented collabs/tours and never contrast, opposite, foil, or counterweight framing.",
                    },
                    inverseContext: {
                        type: genai_1.Type.STRING,
                        description: "3-8 word directional predicate from target to source omitting both endpoint names (Rule 26). Must reflect genuine musical, touring, label, personnel, regional-scene, or direct influence lineage — never invented collabs/tours and never contrast, opposite, foil, or counterweight framing.",
                    },
                    weight: { type: genai_1.Type.NUMBER },
                },
                required: [
                    "sourceSceneId",
                    "targetSceneId",
                    "sourceCanonicalId",
                    "targetCanonicalId",
                    "bridgeType",
                    "forwardContext",
                    "inverseContext",
                    "weight",
                ],
            },
        },
    },
    required: ["overarchingRationale", "crossSceneBridges"],
};
const CONTRIVED_CONTRAST_BRIDGE_PATTERNS = [
    /\bcounterweights?\b/i,
    /\bcounterbalance(?:s|d)?\b/i,
    /\b(?:provides?|offers?|serves?\s+as|acts?\s+as|stands?\s+as)\s+(?:a|an|the)\s+(?:[\w-]+\s+){0,4}counterpoint\s+(?:to|for|against)\b/i,
    /\bfoil\s+(?:to|for|against)\b/i,
    /\b(?:a|an)\s+(?:[\w-]+\s+){0,4}foil\b/i,
    /\bcontrasts\b.*\b(?:against|with|to)\b/i,
    /\bin\s+(?:[\w-]+\s+){0,3}contrast\s+(?:to|with|against)\b/i,
    /\b(?:provides?|offers?|presents?|forms?|creates?|serves?\s+as|acts?\s+as|stands?\s+as)\s+(?:a|an|the)?\s*(?:[\w-]+\s+){0,3}contrast\s+(?:to|with|against)\b/i,
    /\bcounters\b.*\bwith\b/i,
    /^(?:directly\s+)?counters\b/i,
    /\b(?:sonic\s+|aesthetic\s+|emotional\s+|stylistic\s+)?polarity\b/i,
    /\b(?:polar\s+)?opposite(?:\s+pole|\s+end)?\s+(?:of|to|from)\b/i,
    /\boppos(?:ing|ite)\s+(?:pole|end|ethos|aesthetic|extreme|side|spectrum)\b/i,
    /\bstands?\s+in\s+(?:stark\s+|sharp\s+|direct\s+|total\s+)?opposition\s+to\b/i,
    /\bantithes(?:is|es)\b/i,
    /\bantithetical\b/i,
    /\bjuxtapos(?:e[sd]?|ing|ition)\b/i,
    /\bdiametric(?:al|ally)?\b/i,
    /\bantipod(?:e|al)\b/i,
];
/**
 * Deterministic post-sanitization guard that detects contrived opposite/foil/counterweight
 * framing in AI-generated `sonic_lineage` bridge predicates while preserving legitimate
 * musical phrasing (e.g., "contrasting dynamics", "guitar counterpoint", "counterculture").
 */
function isContrivedContrastBridgeContext(phrase) {
    const clean = (phrase || "").trim();
    if (!clean)
        return false;
    return CONTRIVED_CONTRAST_BRIDGE_PATTERNS.some((re) => re.test(clean));
}
/**
 * Sanitizes the raw Overarching Zine Editorial rationale:
 * 1. Normalizes Gemini <br> tags, escape sequences, and excess newlines.
 * 2. Enforces negative constraint against em-dashes (—).
 * 3. Deterministically scrubs and replaces any stray literal "Scene N" labels with the
 *    flagship seed artist or scene movement name so narrative prose remains organic.
 */
function sanitizeOverarchingRationale(raw, scenes) {
    let cleanRationale = (raw || "")
        .replace(/(?:[ \t]*<\/?br\s*\/?>[ \t]*[\r\n]*)+/gi, "\n\n")
        .replace(/\\n/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .replace(/\s*—\s*/g, ", ")
        .trim();
    // Deterministic guard: replace any literal "Scene N" references that slip through LLM generation
    cleanRationale = cleanRationale.replace(/\bScene\s+([1-9]\d*)\b/gi, (match, numStr) => {
        const idx = parseInt(numStr, 10) - 1;
        if (idx >= 0 && idx < scenes.length) {
            const s = scenes[idx];
            const rawSeeds = s.seedArtists || s.curatedSeedArtists || '';
            const firstSeed = rawSeeds ? rawSeeds.split('::')[0].trim() : '';
            if (firstSeed) {
                return firstSeed;
            }
            if (s.customName && !/^Scene\s+\d+$/i.test(s.customName)) {
                return s.customName;
            }
            if (s.title && !/^Scene\s+\d+$/i.test(s.title)) {
                return s.title;
            }
        }
        return 'the corresponding scene';
    });
    if (!cleanRationale && scenes.length > 0) {
        const sceneTitles = scenes.map((s, i) => `**${s.title || `Scene ${i + 1}`}**`).join(" and ");
        cleanRationale = `Across ${sceneTitles}, a shared underground current links these distinct constellations into a single musical continuum.`;
    }
    return cleanRationale;
}
function tokenizeEditorialForOverlap(raw) {
    return String(raw || "")
        .replace(/\*\*/g, "")
        .replace(/[*_`#[\]()]/g, " ")
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter(Boolean);
}
function extractOpeningSentences(raw, sentenceCount = 2) {
    const clean = String(raw || "")
        .replace(/\*\*/g, "")
        .replace(/\n+/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    if (!clean)
        return "";
    const sentences = clean.match(/[^.!?]+(?:[.!?]+|$)/g) || [clean];
    return sentences.slice(0, sentenceCount).join(" ").trim();
}
function collectNgrams(tokens, n) {
    const set = new Set();
    if (tokens.length < n)
        return set;
    for (let i = 0; i <= tokens.length - n; i++) {
        set.add(tokens.slice(i, i + n).join(" "));
    }
    return set;
}
/**
 * Dual-threshold prose echo detector for Step 3B Overarching Zine:
 * - Strict 7-gram check against each scene's opening 2 sentences and bridgeCorridorRationale.
 * - Looser 10-gram check against each scene's full synthesisRationale body.
 */
function detectEditorialEchoOverlap(overarchingRationale, scenes) {
    if (!overarchingRationale || !Array.isArray(scenes) || scenes.length === 0)
        return [];
    const overTokens = tokenizeEditorialForOverlap(overarchingRationale);
    if (overTokens.length < 7)
        return [];
    const over7 = collectNgrams(overTokens, 7);
    const over10 = collectNgrams(overTokens, 10);
    const echoed = new Set();
    for (const scene of scenes) {
        if (!scene)
            continue;
        const rationale = typeof scene.synthesisRationale === "string" ? scene.synthesisRationale : "";
        if (rationale.trim()) {
            const openerTokens = tokenizeEditorialForOverlap(extractOpeningSentences(rationale, 2));
            for (const gram of collectNgrams(openerTokens, 7)) {
                if (over7.has(gram)) {
                    echoed.add(gram);
                    break;
                }
            }
            const bodyTokens = tokenizeEditorialForOverlap(rationale);
            for (const gram of collectNgrams(bodyTokens, 10)) {
                if (over10.has(gram)) {
                    echoed.add(gram);
                    break;
                }
            }
        }
        const corridor = typeof scene.bridgeCorridorRationale === "string" ? scene.bridgeCorridorRationale : "";
        if (corridor.trim()) {
            const corridorTokens = tokenizeEditorialForOverlap(corridor);
            for (const gram of collectNgrams(corridorTokens, 7)) {
                if (over7.has(gram)) {
                    echoed.add(gram);
                    break;
                }
            }
        }
    }
    return Array.from(echoed);
}
/**
 * Detects populated Bridge Scenes (isAutoBridge && >= 1 artist/label node) that have zero
 * wired cross-scene links touching an immediate left or right populated flanking scene.
 */
function findUnanchoredPopulatedBridgeFlanks(scenes, existingLinks) {
    if (!Array.isArray(scenes) || scenes.length < 3)
        return [];
    const hasEntityNodes = (sc) => Boolean(sc &&
        Array.isArray(sc.graphData?.nodes) &&
        sc.graphData.nodes.some((n) => n?.type === "artist" || n?.type === "label"));
    const organicTitle = (sc, fallbackIdx) => {
        const rawSeeds = sc.seedArtists || sc.curatedSeedArtists || "";
        const firstSeed = rawSeeds ? rawSeeds.split("::").map((s) => s.trim()).filter(Boolean).join(" + ") : "";
        if (sc.curatedSceneName && !/^Scene\s+\d+$/i.test(sc.curatedSceneName))
            return sc.curatedSceneName;
        if (sc.title && !/^Scene\s+\d+$/i.test(sc.title))
            return sc.title;
        if (firstSeed)
            return firstSeed;
        return `constellation ${fallbackIdx + 1}`;
    };
    const hasLinkBetween = (sceneA, sceneB) => (existingLinks || []).some((l) => l &&
        ((l.sourceSceneId === sceneA && l.targetSceneId === sceneB) ||
            (l.sourceSceneId === sceneB && l.targetSceneId === sceneA)));
    const missing = [];
    for (let i = 1; i < scenes.length - 1; i++) {
        const bridge = scenes[i];
        if (!bridge || bridge.isAutoBridge !== true || !hasEntityNodes(bridge))
            continue;
        const bridgeSceneId = bridge.sceneId || `scene-${i + 1}`;
        const bridgeTitle = organicTitle(bridge, i);
        const neighbors = [
            { sc: scenes[i - 1], idx: i - 1, direction: "left" },
            { sc: scenes[i + 1], idx: i + 1, direction: "right" },
        ];
        for (const { sc, idx, direction } of neighbors) {
            if (!hasEntityNodes(sc))
                continue;
            const flankSceneId = sc.sceneId || `scene-${idx + 1}`;
            if (!hasLinkBetween(bridgeSceneId, flankSceneId)) {
                missing.push({
                    bridgeSceneId,
                    bridgeTitle,
                    flankSceneId,
                    flankTitle: organicTitle(sc, idx),
                    direction,
                });
            }
        }
    }
    return missing;
}
function assessOverarchingZineQuality(rationale, validAiBridges, minSonicLineageBridges = 2, minBoldEntities = 10, scenes, requiredBridgeFlankPairs) {
    const clean = (rationale || "").trim();
    const wordCount = clean ? clean.split(/\s+/).filter(Boolean).length : 0;
    const bulletCount = clean
        .split("\n")
        .filter((l) => /^\s*(\*|-)\s+/.test(l)).length;
    const boldEntityCount = new Set(Array.from(clean.matchAll(/\*\*([^*]+)\*\*/g)).map((m) => m[1].trim().toLowerCase())).size;
    const sonicLineageBridgeCount = (validAiBridges || []).filter((b) => {
        if (!b || b.bridgeType !== "sonic_lineage")
            return false;
        const srcNorm = (0, multiSceneUtils_1.normalizeCanonicalEntityId)(b.sourceCanonicalId || "");
        const tgtNorm = (0, multiSceneUtils_1.normalizeCanonicalEntityId)(b.targetCanonicalId || "");
        if (!srcNorm || !tgtNorm || srcNorm === tgtNorm)
            return false;
        const srcBare = (0, isoCountries_1.stripCountrySlug)(srcNorm);
        const tgtBare = (0, isoCountries_1.stripCountrySlug)(tgtNorm);
        if (srcBare && tgtBare && srcBare === tgtBare)
            return false;
        return true;
    }).length;
    const echoedPhrases = Array.isArray(scenes) && scenes.length > 0
        ? detectEditorialEchoOverlap(clean, scenes)
        : [];
    const reasons = [];
    if (wordCount < 280)
        reasons.push(`wordCount=${wordCount} (<280)`);
    if (bulletCount < 3)
        reasons.push(`bulletCount=${bulletCount} (<3)`);
    if (boldEntityCount < minBoldEntities) {
        reasons.push(`boldEntityCount=${boldEntityCount} (<${minBoldEntities})`);
    }
    if (minSonicLineageBridges > 0 && sonicLineageBridgeCount < minSonicLineageBridges) {
        reasons.push(`sonicLineageBridgeCount=${sonicLineageBridgeCount} (<${minSonicLineageBridges})`);
    }
    if (echoedPhrases.length > 0) {
        reasons.push(`editorialEchoOverlap="${echoedPhrases[0]}"`);
    }
    if (Array.isArray(requiredBridgeFlankPairs) && requiredBridgeFlankPairs.length > 0) {
        for (const pair of requiredBridgeFlankPairs) {
            const covered = (validAiBridges || []).some((b) => b &&
                b.bridgeType === "sonic_lineage" &&
                ((b.sourceSceneId === pair.bridgeSceneId && b.targetSceneId === pair.flankSceneId) ||
                    (b.sourceSceneId === pair.flankSceneId && b.targetSceneId === pair.bridgeSceneId)));
            if (!covered) {
                reasons.push(`missingBridgeFlankAnchor=${pair.bridgeSceneId}<->${pair.flankSceneId}`);
            }
        }
    }
    return {
        passed: reasons.length === 0,
        wordCount,
        bulletCount,
        boldEntityCount,
        sonicLineageBridgeCount,
        echoOverlapCount: echoedPhrases.length,
        reasons,
    };
}
const generateOverarchingZineBackend = async (scenes, detailsCache, usageCollector) => {
    const deterministicBridges = (0, multiSceneUtils_1.computeDeterministicIdentityBridges)(scenes);
    if (!Array.isArray(scenes) || scenes.length < 2) {
        return {
            overarchingRationale: "",
            crossSceneLinks: deterministicBridges,
        };
    }
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
        throw new Error("GEMINI_API_KEY is not defined in environment secrets.");
    }
    // Build scene-by-scene lookup tables for strict endpoint verification & directional sanitization ([Rule 26], [Rule 44])
    const sceneNodeLookup = new Map();
    const sceneSummaries = scenes.map((scene, idx) => {
        const sceneId = scene.sceneId || `scene-${idx + 1}`;
        const nodeMap = new Map();
        const validEntities = [];
        const genreSet = new Set();
        const years = [];
        for (const n of scene.graphData?.nodes || []) {
            if (n.type === "genre") {
                const gLabel = String(n.label || n.id || "").trim();
                if (gLabel)
                    genreSet.add(gLabel);
            }
            else if (n.type === "founded") {
                const yr = parseInt(String(n.label || n.id || ""), 10);
                if (Number.isFinite(yr) && yr >= 1500 && yr <= 2030)
                    years.push(yr);
            }
            else if (n.type === "artist" || n.type === "label") {
                const canonId = (0, multiSceneUtils_1.stripSceneNamespace)(n.canonicalId || n.id);
                const normId = (0, multiSceneUtils_1.normalizeCanonicalEntityId)(canonId);
                const bareId = (0, isoCountries_1.stripCountrySlug)(normId);
                const label = n.label || (0, exports.titleCaseArtistId)((0, isoCountries_1.stripCountrySlug)(canonId));
                nodeMap.set(canonId, { canonicalId: canonId, label, type: n.type });
                nodeMap.set(normId, { canonicalId: canonId, label, type: n.type });
                const cachedEntry = detailsCache?.[canonId] || detailsCache?.[normId] || (bareId ? detailsCache?.[bareId] : undefined);
                const sceneSnippet = scene.artistSnippets?.[canonId] ||
                    scene.artistSnippets?.[normId] ||
                    (bareId ? scene.artistSnippets?.[bareId] : undefined) ||
                    scene.artistSnippets?.[label];
                const rawEntityOrigin = n.origin || cachedEntry?.details?.origin;
                const entityOrigin = rawEntityOrigin
                    ? (0, originNormalization_1.canonicalizeOriginString)(rawEntityOrigin, (0, isoCountries_1.extractTrailingCountryIso)(canonId))
                    : '';
                validEntities.push({
                    canonicalId: canonId,
                    label,
                    type: n.type,
                    isSeed: Boolean(n.isSceneSeed || n.isSeed),
                    ...(entityOrigin ? { origin: entityOrigin } : {}),
                    bioSnippet: sceneSnippet ||
                        n.narrativeSnippet ||
                        cachedEntry?.recommendationReason ||
                        (typeof cachedEntry?.summary === "string" ? cachedEntry.summary.slice(0, 180) : undefined),
                });
            }
        }
        sceneNodeLookup.set(sceneId, nodeMap);
        const minYear = years.length > 0 ? Math.min(...years) : undefined;
        const maxYear = years.length > 0 ? Math.max(...years) : undefined;
        return {
            sceneId,
            sceneNumber: idx + 1,
            title: scene.title || scene.seedArtists?.replace(/::/g, " + ") || `Scene ${idx + 1}`,
            ...(scene.curatedSceneName ? { curatedSceneName: scene.curatedSceneName } : {}),
            seedArtists: (scene.seedArtists || "").split("::").filter(Boolean),
            genres: Array.from(genreSet).slice(0, 10),
            ...(minYear && maxYear ? { eraRange: `${minYear}-${maxYear}` } : {}),
            discoveryFilters: scene.discoveryFilters || {},
            ...(scene.isAutoBridge
                ? {
                    isBridgeScene: true,
                    bridgeOutcome: scene.bridgeOutcome || (validEntities.length > 0 ? "populated" : "direct_connection"),
                }
                : {}),
            ...(scene.bridgeCorridorRationale
                ? { bridgeCorridorThesis: scene.bridgeCorridorRationale }
                : {}),
            validArtistAndLabelNodes: validEntities,
        };
    });
    let totalEntityCount = 0;
    const allUniqueBareEntities = new Set();
    const sceneEntityBareSets = sceneSummaries.map((s) => {
        totalEntityCount += s.validArtistAndLabelNodes.length;
        return new Set(s.validArtistAndLabelNodes.map((e) => {
            const norm = (0, multiSceneUtils_1.normalizeCanonicalEntityId)(e.canonicalId);
            const bare = (0, isoCountries_1.stripCountrySlug)(norm) || norm;
            allUniqueBareEntities.add(bare);
            return bare;
        }));
    });
    let distinctCrossScenePairCapacity = 0;
    for (let i = 0; i < sceneEntityBareSets.length; i++) {
        for (let j = i + 1; j < sceneEntityBareSets.length; j++) {
            for (const a of sceneEntityBareSets[i]) {
                for (const b of sceneEntityBareSets[j]) {
                    if (a !== b)
                        distinctCrossScenePairCapacity++;
                }
            }
        }
    }
    // V45.9 / V47.20 Precision Overlap-Gated & Roster-Scaled Quality Floors:
    // - Never force bridges when scenes share 0 deterministic entities OR only a single coincidental shared label
    //   (e.g., Island/Columbia across unrelated genres).
    // - Require >= 1 grounded genuine-lineage bridge only when scenes share at least one canonical artist OR >= 2
    //   deterministic shared entities (acting as a rescue net if Attempt 1 contrast bridges get stripped, without
    //   pressuring padding on sparsely connected pairs).
    // - Scale bolded entity floor smoothly on sparse/niche rosters while keeping >= 10 on standard rosters.
    const effectiveMinBoldEntities = Math.min(10, Math.max(4, Math.floor(allUniqueBareEntities.size * 0.5)));
    const hasSharedArtistOverlap = deterministicBridges.some((b) => {
        const srcMap = sceneNodeLookup.get(b.sourceSceneId);
        const entry = srcMap?.get(b.sourceCanonicalId) ||
            srcMap?.get((0, multiSceneUtils_1.normalizeCanonicalEntityId)(b.sourceCanonicalId));
        return entry?.type === "artist";
    });
    const effectiveMinSonicBridges = hasSharedArtistOverlap || deterministicBridges.length >= 2
        ? Math.min(1, distinctCrossScenePairCapacity)
        : 0;
    const wordTargetRange = scenes.length >= 4 ? "360 to 540" : "320 to 450";
    const blockStructureGuidance = scenes.length >= 4
        ? "5 to 6 semantic blocks (4 to 5 narrative paragraphs followed by the final closing bullet block)"
        : "4 semantic blocks for 2-scene boards (or 4 to 5 blocks for 3-scene boards)";
    const boldTargetCount = Math.min(12, Math.max(effectiveMinBoldEntities + 2, 6));
    const systemInstruction = `You are a late-night record curator — the kind of person who pulls an obscure 7" from a crate at 2am and illuminates how separate musical movements, eras, and scenes either connect through shared lineage or illuminate each other through sharp contrast.
Your task is to write the Overarching Zine Editorial (Master Multi-Scene Synthesis) for a multi-scene Zcene board containing ${scenes.length} distinct Scenes, AND identify up to 5 strictly grounded 'sonic_lineage' cross-scene bridges linking DISTINCT artists or record labels across different Scenes ONLY where genuine musical, touring, record label, personnel, regional-scene, or direct sonic-influence lineage exists (aiming for 2 to 5 when real cross-scene lineage exists, fewer when only a subset of scenes connect, or [] if no authentic lineage bridges exist).

FACTUAL RESTRAINT & ANTI-FABRICATION (NON-NEGOTIABLE):
- NEVER fabricate collaborations, tours, shared band members, record label signings, or direct historical influence between artists or scenes that did not actually interact.
- ONLY cite artists and record labels that appear in the provided scene rosters (plus accurate genres, cities, eras, and movements).
- If two scenes come from unrelated eras, geographies, or genres with zero historical overlap, NEVER force a fictional lineage. Frame the Overarching Zine editorial prose honestly through aesthetic contrast, sonic polarity, parallel DIY/independent ethos, or opposing cultural philosophies — while leaving unrelated scene pairs UNBRIDGED in 'crossSceneBridges'.

FORMATTING & EDITORIAL RULES (Rule 24 & Rule 44 — non-negotiable):
- LENGTH & 3-COLUMN MAGAZINE RHYTHM: Write ${wordTargetRange} words in Markdown for 'overarchingRationale', structured as ${blockStructureGuidance} so Zcene's 3-column print layout balances evenly:
  1. Block 1 (Paragraph 1): Hook and foundational movement arc establishing the opening constellation's ethos, geography, and imprint infrastructure.
  2. Block 2 (Paragraph 2): Cross-scene pivot—either tracing real bridging artists, shared labels, and structural evolution where scenes intersect, OR articulating the stark sonic/cultural contrast where distant scenes diverge.
  3. Block 3 (Paragraph 3, plus optional additional narrative paragraph(s) on 3+ scene boards): The counterpart/transformation chapter exploring how the subsequent constellation(s) either absorb and mutate the lineage or represent an opposing sonic pole.
  4. Final Block (Closing Synthesis + 3 Bullets): A concise 1-sentence colon lead-in followed immediately (no blank line before bullets) by exactly 3 punchy Markdown bullet points ('* ...') distilling the label infrastructure, key artist peers, and overarching lineage or comparative contrast across the board.
- ENTITY COVERAGE FLOOR: **Bold** at least ${boldTargetCount} distinct artists, record labels, genres, and movements on first mention across ALL scenes (drawing from secondary peers and independent labels in the provided rosters, not just the root artists).
- MACRO SYNTHESIS BOUNDARY: Own the big-picture cultural arc connecting all scenes on this board without reusing or paraphrasing opening lines from any individual sceneEditorialSummary; when a crossover scene sits between outer movements, treat it as the connective pivot in the larger story rather than re-listing its full roster.
- NEGATIVE CONSTRAINT: NEVER use literal technical or UI labels such as "Scene 1", "Scene 2", "Scene 3", "Scene N", or temporary tab names in the narrative prose. Instead, refer to each constellation organically by its flagship seed artists, genres, regional undergrounds, and eras (e.g., "the East Bay punk explosion", "the Bakersfield Nu Metal vanguard", "Oxford's cerebral alternative movement").
- NEGATIVE CONSTRAINT: NEVER use em-dashes (—) or long hyphens for dramatic effect or clause separation. Use standard editorial punctuation (commas, colons, or semicolons).
- CROSS-SCENE BRIDGES (STRICT GENUINE LINEAGE ONLY — ZERO CONTRAST BRIDGES): Deterministic 'identity' bridges (exact same artist/label appearing in both scenes) are ALREADY computed automatically and listed below. Do NOT repeat those identity pairs. Return up to 5 NEW 'sonic_lineage' bridges where 'sourceCanonicalId' !== 'targetCanonicalId' and 'sourceSceneId' !== 'targetSceneId', referencing exact IDs from the provided rosters. Every 'sonic_lineage' bridge MUST reflect genuine musical, touring, record label, shared-personnel, regional-scene, or direct sonic-influence lineage. STRICTLY FORBIDDEN: NEVER create contrast, opposite, foil, counterweight, antithesis, juxtaposition, or polarity bridges (e.g., never connect unrelated artists just because one is aggressive and the other is atmospheric or pop). Thematic contrast belongs ONLY in the Overarching Zine editorial prose, NEVER as graph edges. On 3+ scene boards, bridge ONLY the scene pairs that genuinely connect (e.g., bridging a crossover scene to each movement it touches while leaving two unrelated outer scenes unbridged), and returning [] or fewer bridges is strictly better than forcing a weak or contrived link.
- Each bridge's 'forwardContext' and 'inverseContext' MUST be a concise 3-to-8 word directional verb/prepositional predicate phrase OMITTING both endpoint names (Rule 26) that describes real lineage (e.g., "passed the melodic post-hardcore torch to" / "inherited the melodic post-hardcore blueprint from", "released formative early records on" / "championed the early catalog of", "shared underground touring bills with"). Never output generic "is connected to" and NEVER output contrast, opposite, foil, counterweight, or polarity predicates.`;
    const allSceneNodes = scenes.flatMap((s) => (Array.isArray(s?.graphData?.nodes) ? s.graphData.nodes : []));
    const projectOntologyReceipts = (0, ontology_1.computeProjectOntologyReceipts)({
        nodes: allSceneNodes,
        detailsCache: detailsCache || {},
        scenes,
        maxReceipts: 10,
        prioritizeCrossScene: true,
    });
    const ontologyReceiptLines = (0, ontology_1.formatOntologyReceiptsForPrompt)(projectOntologyReceipts, 10);
    const ontologyReceiptsBlock = ontologyReceiptLines.length > 0
        ? `\n\nVERIFIED CROSS-SCENE & PROJECT LINEAGE RECEIPTS (Confirmed human, studio, and label-family facts; use to ground overarchingRationale and genuine sonic_lineage crossSceneBridges; NEVER fabricate links):\n${ontologyReceiptLines.join("\n")}`
        : "";
    const perSceneBridgeAnchors = [];
    for (const sc of scenes) {
        if (Array.isArray(sc?.bridgeCrossSceneLinks) && sc.bridgeCrossSceneLinks.length > 0) {
            perSceneBridgeAnchors.push(...sc.bridgeCrossSceneLinks);
        }
    }
    const alreadyWiredBridgeNote = perSceneBridgeAnchors.length > 0
        ? `\n\nElastic Bridge Anchor Links Already Wired (preserved automatically, exempt from your 5-link budget; do NOT repeat them, focus your up to 5 links on direct flanking-to-flanking lineage):\n${JSON.stringify(perSceneBridgeAnchors.map((b) => ({
            sourceSceneId: b.sourceSceneId,
            targetSceneId: b.targetSceneId,
            sourceCanonicalId: b.sourceCanonicalId,
            targetCanonicalId: b.targetCanonicalId,
            forwardContext: b.forwardContext,
        })), null, 2)}`
        : "";
    const unanchoredBridgeFlanks = findUnanchoredPopulatedBridgeFlanks(scenes, [
        ...perSceneBridgeAnchors,
        ...deterministicBridges,
    ]);
    const unanchoredBridgeFlankNote = unanchoredBridgeFlanks.length > 0
        ? `\n\nUNANCHORED POPULATED BRIDGE FLANK ALERT (SAFETY NET):
The following populated Bridge Scene(s) currently have zero wired cross-scene anchor links touching one or both adjacent outer scenes:
${JSON.stringify(unanchoredBridgeFlanks, null, 2)}
For each listed bridge-to-flank pair above, include at least one strictly grounded 'sonic_lineage' link in 'crossSceneBridges' connecting a real canonical entity from the populated Bridge Scene to a real canonical entity in that unanchored adjacent scene, citing genuine musical, compositional, production, sampling, label, personnel, or direct historical-influence lineage (never contrast, opposite, foil, or counterweight framing).`
        : "";
    const prompt = `Synthesize the Overarching Zine Editorial and Cross-Scene Bridges across these ${scenes.length} Scenes:

${JSON.stringify(sceneSummaries, null, 2)}

Deterministic Shared-Entity Bridges Already Detected (already wired - do NOT repeat these pairs; return up to 5 strictly grounded 'sonic_lineage' bridges ONLY where real musical, touring, label, personnel, regional-scene, or direct influence lineage exists - NEVER contrast/opposite/foil/counterweight bridges - leaving unrelated scene pairs unbridged or returning []):
${JSON.stringify(deterministicBridges.map((b) => ({
        sourceSceneId: b.sourceSceneId,
        targetSceneId: b.targetSceneId,
        sourceCanonicalId: b.sourceCanonicalId,
        targetCanonicalId: b.targetCanonicalId,
        bridgeType: b.bridgeType,
        forwardContext: b.forwardContext,
    })), null, 2)}${alreadyWiredBridgeNote}${unanchoredBridgeFlankNote}${ontologyReceiptsBlock}`;
    const executeOverarchingSynthesis = async (model, thinkingLevel, timeoutMs, promptContents = prompt) => {
        const ai = new genai_1.GoogleGenAI({
            apiKey,
            httpOptions: { timeout: timeoutMs },
        });
        let timer = null;
        const timeoutPromise = new Promise((_, reject) => {
            timer = setTimeout(() => {
                reject(new Error(`Overarching Zine synthesis timed out after ${timeoutMs}ms for ${model}`));
            }, timeoutMs);
            if (typeof timer?.unref === "function")
                timer.unref();
        });
        try {
            const response = await Promise.race([
                ai.models.generateContent({
                    model,
                    contents: promptContents,
                    config: {
                        systemInstruction,
                        thinkingConfig: { thinkingLevel },
                        responseMimeType: "application/json",
                        responseSchema: exports.OVERARCHING_ZINE_SCHEMA,
                    },
                }),
                timeoutPromise,
            ]);
            if (timer)
                clearTimeout(timer);
            if (usageCollector && response.usageMetadata) {
                usageCollector.push(model, {
                    promptTokenCount: response.usageMetadata.promptTokenCount || 0,
                    candidatesTokenCount: response.usageMetadata.candidatesTokenCount || 0,
                    totalTokenCount: response.usageMetadata.totalTokenCount || 0,
                });
            }
            const text = response.text;
            if (!text)
                return null;
            const cleaned = (0, exports.extractCleanJsonString)(text);
            const parsed = JSON.parse(cleaned);
            return parsed;
        }
        finally {
            if (timer)
                clearTimeout(timer);
        }
    };
    const buildValidAiBridges = (rawBridges) => {
        const valid = [];
        for (const rawBridge of rawBridges || []) {
            if (!rawBridge || !rawBridge.sourceSceneId || !rawBridge.targetSceneId)
                continue;
            if (rawBridge.sourceSceneId === rawBridge.targetSceneId)
                continue;
            const srcSceneMap = sceneNodeLookup.get(rawBridge.sourceSceneId);
            const tgtSceneMap = sceneNodeLookup.get(rawBridge.targetSceneId);
            if (!srcSceneMap || !tgtSceneMap)
                continue;
            const srcRaw = (0, multiSceneUtils_1.stripSceneNamespace)(rawBridge.sourceCanonicalId || "");
            const tgtRaw = (0, multiSceneUtils_1.stripSceneNamespace)(rawBridge.targetCanonicalId || "");
            const srcEntry = srcSceneMap.get(srcRaw) || srcSceneMap.get((0, multiSceneUtils_1.normalizeCanonicalEntityId)(srcRaw));
            const tgtEntry = tgtSceneMap.get(tgtRaw) || tgtSceneMap.get((0, multiSceneUtils_1.normalizeCanonicalEntityId)(tgtRaw));
            if (!srcEntry || !tgtEntry)
                continue;
            const cleanForward = (0, linkContext_1.sanitizeDirectionalLinkContext)(rawBridge.forwardContext, srcEntry.label, tgtEntry.label) ||
                "bridges sonic lineage across scenes with";
            const cleanInverse = (0, linkContext_1.sanitizeDirectionalLinkContext)(rawBridge.inverseContext, tgtEntry.label, srcEntry.label) ||
                cleanForward;
            const sourceNodeId = (0, multiSceneUtils_1.namespaceSceneNodeId)(rawBridge.sourceSceneId, srcEntry.canonicalId);
            const targetNodeId = (0, multiSceneUtils_1.namespaceSceneNodeId)(rawBridge.targetSceneId, tgtEntry.canonicalId);
            const srcNorm = (0, multiSceneUtils_1.normalizeCanonicalEntityId)(srcEntry.canonicalId);
            const tgtNorm = (0, multiSceneUtils_1.normalizeCanonicalEntityId)(tgtEntry.canonicalId);
            const srcBare = (0, isoCountries_1.stripCountrySlug)(srcNorm);
            const tgtBare = (0, isoCountries_1.stripCountrySlug)(tgtNorm);
            const isSameCanonical = srcEntry.canonicalId === tgtEntry.canonicalId ||
                srcNorm === tgtNorm ||
                Boolean(srcBare && tgtBare && srcBare === tgtBare);
            const resolvedBridgeType = isSameCanonical || rawBridge.bridgeType === "identity" ? "identity" : "sonic_lineage";
            if (resolvedBridgeType === "sonic_lineage" &&
                (isContrivedContrastBridgeContext(cleanForward) || isContrivedContrastBridgeContext(cleanInverse))) {
                console.warn(`[generateOverarchingZineBackend] Dropped contrived contrast bridge ${sourceNodeId} <-> ${targetNodeId} ("${cleanForward}" / "${cleanInverse}").`);
                continue;
            }
            valid.push({
                id: `${sourceNodeId}--${targetNodeId}`,
                sourceSceneId: rawBridge.sourceSceneId,
                targetSceneId: rawBridge.targetSceneId,
                sourceNodeId,
                targetNodeId,
                sourceCanonicalId: srcEntry.canonicalId,
                targetCanonicalId: tgtEntry.canonicalId,
                bridgeType: resolvedBridgeType,
                forwardContext: cleanForward,
                inverseContext: cleanInverse,
                weight: typeof rawBridge.weight === "number" ? Math.max(0.1, Math.min(1.0, rawBridge.weight)) : 0.85,
            });
        }
        return valid;
    };
    let rawResult = null;
    let activeModel = "gemini-3.1-pro-preview";
    let activeThinkingLevel = genai_1.ThinkingLevel.HIGH;
    try {
        rawResult = await executeOverarchingSynthesis(activeModel, activeThinkingLevel, 90000);
    }
    catch (proErr) {
        console.warn(`[generateOverarchingZineBackend] 3.1 Pro synthesis failed or timed out (${proErr?.message || proErr}). Engaging resilient fallback to ${exports.GEMINI_FLASH_MODEL} (thinking_level: low)...`);
        activeModel = exports.GEMINI_FLASH_MODEL;
        activeThinkingLevel = genai_1.ThinkingLevel.LOW;
        try {
            rawResult = await executeOverarchingSynthesis(activeModel, activeThinkingLevel, 45000);
        }
        catch (flashErr) {
            console.error("[generateOverarchingZineBackend] Both 3.1 Pro and Flash fallback failed:", flashErr);
        }
    }
    let cleanRationale = sanitizeOverarchingRationale(rawResult?.overarchingRationale || "", scenes);
    let validAiBridges = buildValidAiBridges(rawResult?.crossSceneBridges);
    // V45.8 / V45.9 / V47.20 Deterministic Quality Gate & Bounded Single Corrective Retry:
    // Enforces editorial parity (length, 3-column bullet rhythm, roster-scaled bold entities)
    // and precision overlap-gated bridge floors without ever pressuring fabricated history or contrast edges.
    if (rawResult && totalEntityCount >= 8 && distinctCrossScenePairCapacity >= 3) {
        const attempt1Assessment = assessOverarchingZineQuality(cleanRationale, validAiBridges, effectiveMinSonicBridges, effectiveMinBoldEntities, scenes, unanchoredBridgeFlanks);
        if (!attempt1Assessment.passed) {
            console.warn(`[generateOverarchingZineBackend] Quality gate triggered single corrective retry (${attempt1Assessment.reasons.join(", ")}).`);
            const bridgeRepairLine = effectiveMinSonicBridges > 0
                ? `- Return ${effectiveMinSonicBridges} to 5 NEW strictly grounded 'sonic_lineage' bridges ONLY across scene pairs that genuinely connect via musical, touring, record label, personnel, regional-scene, or direct influence lineage (sourceCanonicalId !== targetCanonicalId; do NOT repeat already-detected identity bridges; NEVER output contrast, opposite, foil, or counterweight bridges; leave unrelated scene pairs unbridged).`
                : `- Keep 'crossSceneBridges' strictly grounded in real musical, touring, label, personnel, regional-scene, or direct influence lineage (NEVER contrast, opposite, foil, or counterweight bridges; leave unrelated scene pairs unbridged or return []).`;
            const missingFlankReasons = attempt1Assessment.reasons.filter((r) => r.startsWith("missingBridgeFlankAnchor="));
            const unanchoredFlankRepairLine = missingFlankReasons.length > 0
                ? `\n- UNANCHORED FLANK REPAIR: Include at least one grounded 'sonic_lineage' link in 'crossSceneBridges' for each missing bridge-to-flank pair (${missingFlankReasons.map((r) => r.replace("missingBridgeFlankAnchor=", "")).join(", ")}), connecting a real canonical entity from each populated Bridge Scene to a real canonical entity in that unanchored adjacent scene via genuine historical, compositional, production, sampling, label, or personnel lineage.`
                : "";
            const echoRepairLine = (attempt1Assessment.echoOverlapCount || 0) > 0
                ? `\n- ANTI-ECHO RULE: Write completely original macro framing and phrasing without reusing or closely paraphrasing sentences from any individual chapter opener or bridgeCorridorThesis.`
                : "";
            const repairPrompt = `${prompt}

QUALITY GATE CORRECTION REQUIRED (Attempt 2):
Your previous draft did not meet Zcene's editorial parity floor because: ${attempt1Assessment.reasons.join("; ")}.
Please produce a complete, upgraded replacement that fixes the failed structural/parity criteria WITHOUT inventing facts:
- Ensure 'overarchingRationale' is ${wordTargetRange} words (strictly >= 280 words) with ${blockStructureGuidance}, ending with a 1-sentence colon lead-in followed immediately by 3 Markdown bullets ('* ...').
- Bold at least ${boldTargetCount} distinct artists, record labels, genres, and movements drawn strictly from the provided rosters across ALL scenes.
${bridgeRepairLine}${unanchoredFlankRepairLine}${echoRepairLine}
- ANTI-FABRICATION RULE: NEVER invent collaborations, tours, shared members, label ties, or historical influence. If scenes are historically unrelated, expand the Overarching Zine prose through rich comparative contrast of their real rosters, eras, and sonic ethos while leaving unrelated scene pairs unbridged in 'crossSceneBridges'.`;
            try {
                const retryResult = await executeOverarchingSynthesis(activeModel, activeThinkingLevel, 75000, repairPrompt);
                if (retryResult) {
                    const retryRationale = sanitizeOverarchingRationale(retryResult.overarchingRationale || "", scenes);
                    const retryBridges = buildValidAiBridges(retryResult.crossSceneBridges);
                    const attempt2Assessment = assessOverarchingZineQuality(retryRationale, retryBridges, effectiveMinSonicBridges, effectiveMinBoldEntities, scenes, unanchoredBridgeFlanks);
                    const scoreCandidate = (a) => [
                        5 - a.reasons.length,
                        effectiveMinSonicBridges > 0 ? a.sonicLineageBridgeCount : 0,
                        a.wordCount,
                    ];
                    const [c1, b1, w1] = scoreCandidate(attempt1Assessment);
                    const [c2, b2, w2] = scoreCandidate(attempt2Assessment);
                    const isAttempt2Better = c2 > c1 || (c2 === c1 && (b2 > b1 || (b2 === b1 && w2 > w1)));
                    if (isAttempt2Better) {
                        console.log(`[generateOverarchingZineBackend] Corrective retry accepted (words: ${attempt1Assessment.wordCount}->${attempt2Assessment.wordCount}, bullets: ${attempt1Assessment.bulletCount}->${attempt2Assessment.bulletCount}, sonicBridges: ${attempt1Assessment.sonicLineageBridgeCount}->${attempt2Assessment.sonicLineageBridgeCount}).`);
                        cleanRationale = retryRationale;
                        validAiBridges = retryBridges;
                    }
                    else {
                        console.warn(`[generateOverarchingZineBackend] Corrective retry did not beat attempt 1; retaining attempt 1.`);
                    }
                }
            }
            catch (retryErr) {
                console.warn(`[generateOverarchingZineBackend] Corrective retry failed (${retryErr?.message || retryErr}); gracefully retaining attempt 1.`);
            }
        }
    }
    const mergedWithAi = (0, multiSceneUtils_1.mergeCrossSceneLinks)(deterministicBridges, validAiBridges);
    const finalCrossSceneLinks = perSceneBridgeAnchors.length > 0
        ? (0, multiSceneUtils_1.mergeCrossSceneLinks)(perSceneBridgeAnchors, mergedWithAi)
        : mergedWithAi;
    return {
        overarchingRationale: cleanRationale,
        crossSceneLinks: finalCrossSceneLinks,
    };
};
exports.generateOverarchingZineBackend = generateOverarchingZineBackend;
const reconcileNarrativeEdges = async (apiKey, narrative, nodes, existingLinks, usageCollector) => {
    if (!narrative || !narrative.trim() || nodes.length === 0)
        return [];
    const currentModel = exports.GEMINI_FLASH_MODEL;
    const ai = new genai_1.GoogleGenAI({ apiKey, httpOptions: { timeout: 120000 } });
    // Build a deduplicated set of existing edge keys for efficient exclusion
    const existingEdgeSet = new Set(existingLinks.map(l => [l.source, l.target].sort().join('--')));
    const labelById = new Map();
    for (const n of nodes) {
        if (n?.id) {
            labelById.set(n.id, n.label || (0, isoCountries_1.stripCountrySlug)(n.id));
        }
    }
    // Strictly expose artist nodes only: record-label roster membership and metadata petals
    // are factual topology and must never be inferred from comparative Zine prose.
    const artistNodes = nodes
        .filter(n => n.type === 'artist')
        .map(n => n.id);
    if (artistNodes.length < 2)
        return [];
    const artistNodeSet = new Set(artistNodes);
    const existingArtistLinks = existingLinks.filter(l => artistNodeSet.has(l.source) && artistNodeSet.has(l.target));
    const prompt = `You are auditing a music graph for missing artist-to-artist edges.

Below is the Root Breakdown narrative generated for this graph, followed by the complete list of valid artist node IDs and the artist-to-artist edges that already exist.

Your task: identify connections strictly between artists that are EXPLICITLY stated in the narrative text but are MISSING from the existing edges list. Only return edges where BOTH the source and target appear verbatim in the Valid Artist Node IDs list. NEVER emit artist-to-label or label-to-label edges, NEVER connect an artist to a record label, and NEVER infer a connection from mere comparative mentions (such as "labels like X" or "similar to Y" without a direct musical or scene link). Do not invent connections that are not in the text.

--- NARRATIVE ---
${narrative}

--- VALID ARTIST NODE IDs (artist nodes only) ---
${JSON.stringify(artistNodes)}

--- EXISTING EDGES (already in graph, do NOT repeat these) ---
${JSON.stringify(existingArtistLinks.map(l => `${l.source} → ${l.target}`))}

Return a JSON array of missing artist-to-artist edges. For each missing edge provide:
- source: the exact artist node ID from the valid list
- target: the exact artist node ID from the valid list
- forwardContext: a concise 3 to 8 word US English directional verb/prepositional predicate phrase from source to target grounded in the narrative, OMITTING both artist names so the UI bullet "• {Capitalized forwardContext} {TargetName}" reads naturally (e.g. "kept explosive live rock energy alive alongside", "reshaped hardcore dynamics directly inspired by"). NEVER output generic "is connected to", "releases music on", "released albums by", or em-dashes, and NEVER include the source or target artist names in the phrase.
- inverseContext: a concise 3 to 8 word US English directional verb/prepositional predicate phrase from target to source reversing or mirroring the relationship, OMITTING both artist names so "• {Capitalized inverseContext} {SourceName}" reads naturally. NEVER use em-dashes.
- weight: a float 0.1-1.0 representing connection strength (1.0 = defining influence, 0.1 = loose mention)

If no missing artist-to-artist edges are found, return an empty array [].`;
    const responseSchema = {
        type: genai_1.Type.ARRAY,
        description: "Missing narrative artist-to-artist edges not yet present in the graph.",
        items: {
            type: genai_1.Type.OBJECT,
            properties: {
                source: {
                    type: genai_1.Type.STRING,
                    description: "Exact source artist node ID from the valid artist node list."
                },
                target: {
                    type: genai_1.Type.STRING,
                    description: "Exact target artist node ID from the valid artist node list."
                },
                forwardContext: {
                    type: genai_1.Type.STRING,
                    description: "3-8 word directional predicate phrase from source to target omitting both artist names (e.g. 'kept explosive live energy alive alongside'). Never 'is connected to'."
                },
                inverseContext: {
                    type: genai_1.Type.STRING,
                    description: "3-8 word directional predicate phrase from target to source omitting both artist names (e.g. 'kept explosive live energy alive alongside'). Never 'is connected to'."
                },
                weight: {
                    type: genai_1.Type.NUMBER,
                    description: "Semantic weight 0.1 (loose) to 1.0 (core defining connection)."
                }
            },
            required: ["source", "target", "forwardContext", "inverseContext", "weight"]
        }
    };
    try {
        const response = await ai.models.generateContent({
            model: currentModel,
            contents: prompt,
            config: {
                responseMimeType: "application/json",
                responseSchema,
                thinkingConfig: { thinkingLevel: genai_1.ThinkingLevel.MINIMAL },
            }
        });
        if (response.usageMetadata) {
            usageCollector.push(currentModel, {
                promptTokenCount: response.usageMetadata.promptTokenCount || 0,
                candidatesTokenCount: response.usageMetadata.candidatesTokenCount || 0,
                totalTokenCount: response.usageMetadata.totalTokenCount || 0,
            });
        }
        const text = response.text;
        if (!text)
            return [];
        const parsed = JSON.parse(text);
        // Final safety pass: enforce that both endpoints exist in our artist-only node list,
        // that the edge is not already present, and sanitize directional contexts.
        const validEdges = [];
        for (const edge of parsed) {
            if (!edge || !artistNodeSet.has(edge.source) || !artistNodeSet.has(edge.target))
                continue;
            if (edge.source === edge.target)
                continue;
            const key = [edge.source, edge.target].sort().join('--');
            if (existingEdgeSet.has(key))
                continue;
            existingEdgeSet.add(key);
            const srcLabel = labelById.get(edge.source) || edge.source;
            const tgtLabel = labelById.get(edge.target) || edge.target;
            const cleanForward = (0, linkContext_1.sanitizeDirectionalLinkContext)(edge.forwardContext, srcLabel, tgtLabel) ||
                (0, linkContext_1.sanitizeDirectionalLinkContext)(edge.context, srcLabel, tgtLabel) ||
                "highlighted in this scene alongside";
            const cleanInverse = (0, linkContext_1.sanitizeDirectionalLinkContext)(edge.inverseContext, tgtLabel, srcLabel) ||
                (0, linkContext_1.sanitizeDirectionalLinkContext)(edge.context, tgtLabel, srcLabel) ||
                cleanForward;
            validEdges.push({
                source: edge.source,
                target: edge.target,
                forwardContext: cleanForward,
                inverseContext: cleanInverse,
                weight: typeof edge.weight === "number" ? edge.weight : 0.6,
            });
        }
        return validEdges;
    }
    catch (error) {
        console.error("[reconcileNarrativeEdges] Failed to reconcile narrative edges:", error);
        return [];
    }
};
exports.reconcileNarrativeEdges = reconcileNarrativeEdges;
/**
 * V48.0 Column 3 Step 4D ([Law 49]):
 * Single batched `gemini-3.6-flash` (ThinkingLevel.LOW) hydration for cold or 365d
 * soft-expired genre nodes, written to global Tier 1 `/genres/{genreId}` and stamped
 * onto `finalGraph.nodes[*].narrativeSnippet`.
 * Strictly adheres to Zcene's `DesignSystem.tsx` Tone of Voice (authoritative, precise,
 * atmospheric late-night record curator, US English, strictly zero em-dashes).
 */
const hydrateGenresBatchBackend = async (genres, usageCollector) => {
    const result = new Map();
    if (!Array.isArray(genres) || genres.length === 0)
        return result;
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
        console.warn("[hydrateGenresBatchBackend] GEMINI_API_KEY not defined; skipping genre hydration.");
        return result;
    }
    const dedupedInput = [];
    const seenIds = new Set();
    for (const g of genres) {
        const canonId = (0, genreNormalization_1.normalizeGenreId)(g?.genreId || g?.name);
        if (!canonId || seenIds.has(canonId))
            continue;
        seenIds.add(canonId);
        dedupedInput.push({
            genreId: canonId,
            name: (0, genreNormalization_1.formatGenreDisplayLabel)(g?.name || canonId, canonId),
        });
    }
    if (dedupedInput.length === 0)
        return result;
    const currentModel = exports.GEMINI_FLASH_MODEL;
    const timeoutMs = 45000;
    const ai = new genai_1.GoogleGenAI({
        apiKey,
        httpOptions: { timeout: timeoutMs },
    });
    const systemInstruction = `You are a knowledgeable, slightly edgy music curator writing compact genre definitions for Zcene, a dark-mode music discovery map built for curious listeners who value cultural lineage over algorithmic fluff.

TONE OF VOICE (non-negotiable):
- Atmospheric, authoritative, and precise, like an expert friend at a late-night record store.
- Written strictly in US English (e.g., "synthesizing", "color", "catalog", "neighborhood").
- Highlight concrete sonic traits (tempo, guitar tone, rhythm, production texture) and authentic cultural or regional lineage.
- Globally reusable: write each definition so it stands on its own across any scene or board. Do NOT reference any specific user prompt or current graph context.
- Length: 1 to 2 crisp sentences (roughly 110 to 220 characters total). Zero filler, zero encyclopedia clichés like "is a genre of music that originated in...".
- NEGATIVE CONSTRAINT: NEVER use em-dashes or long hyphens for dramatic effect or clause separation. Use standard US English editorial punctuation (commas, colons, semicolons, or periods).`;
    const prompt = `Generate globally reusable 1 to 2 sentence curator definitions for each music genre below. Return one JSON object per requested genreId, preserving the exact genreId string provided.

Genres to define:
${JSON.stringify(dedupedInput, null, 2)}`;
    const responseSchema = {
        type: genai_1.Type.ARRAY,
        description: "Globally reusable 1-2 sentence curator definitions for each requested genre.",
        items: {
            type: genai_1.Type.OBJECT,
            properties: {
                genreId: {
                    type: genai_1.Type.STRING,
                    description: "Exact canonical genreId from the input list."
                },
                name: {
                    type: genai_1.Type.STRING,
                    description: "Clean canonical display name for the genre."
                },
                description: {
                    type: genai_1.Type.STRING,
                    description: "1 to 2 crisp sentences (110-220 chars) in Zcene's authoritative US English curator voice explaining core sonic DNA and cultural lineage. Zero em-dashes."
                }
            },
            required: ["genreId", "name", "description"]
        }
    };
    let timer = null;
    const timeoutPromise = new Promise((_, reject) => {
        timer = setTimeout(() => {
            reject(new Error(`[hydrateGenresBatchBackend] Timed out after ${timeoutMs}ms`));
        }, timeoutMs);
        if (typeof timer?.unref === 'function')
            timer.unref();
    });
    try {
        const response = await Promise.race([
            ai.models.generateContent({
                model: currentModel,
                contents: prompt,
                config: {
                    systemInstruction,
                    thinkingConfig: { thinkingLevel: genai_1.ThinkingLevel.LOW },
                    responseMimeType: "application/json",
                    responseSchema,
                }
            }),
            timeoutPromise
        ]);
        if (timer)
            clearTimeout(timer);
        if (usageCollector && response.usageMetadata) {
            usageCollector.push(currentModel, {
                promptTokenCount: response.usageMetadata.promptTokenCount || 0,
                candidatesTokenCount: response.usageMetadata.candidatesTokenCount || 0,
                totalTokenCount: response.usageMetadata.totalTokenCount || 0,
            });
        }
        const text = response.text;
        if (!text)
            return result;
        const parsed = JSON.parse(text);
        if (!Array.isArray(parsed))
            return result;
        const expectedById = new Map(dedupedInput.map(g => [g.genreId, g]));
        for (const item of parsed) {
            if (!item || typeof item !== 'object')
                continue;
            const canonId = (0, genreNormalization_1.normalizeGenreId)(item.genreId || item.name);
            if (!canonId || !expectedById.has(canonId))
                continue;
            const cleanDesc = (0, genreNormalization_1.sanitizeGenreDescription)(item.description);
            if (!cleanDesc)
                continue;
            const canonicalName = expectedById.get(canonId).name;
            result.set(canonId, {
                genreId: canonId,
                name: canonicalName,
                description: cleanDesc,
            });
        }
        return result;
    }
    finally {
        if (timer)
            clearTimeout(timer);
    }
};
exports.hydrateGenresBatchBackend = hydrateGenresBatchBackend;
/**
 * Defense-in-depth Step 1 Disambiguation Hint Scoper:
 * Filters a potentially project-wide `disambiguationHints` map strictly to keys matching
 * the active scene's `artists` seeds (raw, ISO-stripped, and leading-"the-"-stripped parity),
 * excludes internal `__MAP__` ID-remapping keys from LLM prompt prose, and deduplicates
 * identical constraint lines (e.g. dual `id` + `bareKey` lock entries) while preserving order.
 */
const buildScopedDisambiguationConstraintLines = (artists, disambiguationHints) => {
    if (!disambiguationHints || Object.keys(disambiguationHints).length === 0) {
        return [];
    }
    const extractNormalizedSeedKeys = (raw) => {
        const norm = (0, exports.normalizeArtistId)(raw);
        if (!norm)
            return [];
        const keys = new Set([norm]);
        const bare = (0, exports.normalizeArtistId)((0, isoCountries_1.stripCountrySlug)(norm));
        if (bare) {
            keys.add(bare);
            const bareNoThe = (0, isoCountries_1.stripLeadingTheFromSlug)(bare);
            if (bareNoThe)
                keys.add(bareNoThe);
        }
        const normNoThe = (0, isoCountries_1.stripLeadingTheFromSlug)(norm);
        if (normNoThe)
            keys.add(normNoThe);
        return Array.from(keys);
    };
    const activeSeedKeys = new Set();
    const seedList = (artists || '').split('::').map(a => a.trim()).filter(Boolean);
    for (const seed of seedList) {
        for (const k of extractNormalizedSeedKeys(seed)) {
            activeSeedKeys.add(k);
        }
    }
    if (activeSeedKeys.size === 0) {
        return [];
    }
    const dedupedLines = new Set();
    for (const [key, rawVal] of Object.entries(disambiguationHints)) {
        if (!key || key.startsWith('__MAP__'))
            continue;
        if (typeof rawVal !== 'string')
            continue;
        const trimmedVal = rawVal.trim();
        if (!trimmedVal)
            continue;
        const hintKeyVariants = extractNormalizedSeedKeys(key);
        const belongsToActiveScene = hintKeyVariants.some(k => activeSeedKeys.has(k));
        if (belongsToActiveScene) {
            dedupedLines.add(trimmedVal);
        }
    }
    return Array.from(dedupedLines);
};
exports.buildScopedDisambiguationConstraintLines = buildScopedDisambiguationConstraintLines;
const generateGraphDataBackend = async (artists, filters, cachedSubgraphsContext, baseGraph, disambiguationHints, _isTier2FallbackRetry = false) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
        throw new Error("GEMINI_API_KEY is not defined in environment secrets.");
    }
    const ai = new genai_1.GoogleGenAI({
        apiKey,
        httpOptions: { timeout: 300000 } // 5 minutes
    });
    const currentModel = "gemini-3.1-pro-preview";
    const artistList = artists.split('::').map(a => a.trim()).filter(Boolean);
    let userPrompt;
    let systemInstruction;
    const isEnhancement = baseGraph && baseGraph.nodes && baseGraph.nodes.length > 0;
    const isMultiSeed = artistList.length > 1;
    // Reinforce schema with dynamic descriptions if filters exist
    const dynamicSchema = JSON.parse(JSON.stringify(exports.GRAPH_RESPONSE_SCHEMA));
    if (filters?.foundedAfter) {
        dynamicSchema.properties.nodes.description += ` MANDATORY: All NEW artists MUST have been founded in ${filters.foundedAfter} or LATER.`;
    }
    if (filters?.foundedBefore) {
        dynamicSchema.properties.nodes.description += ` MANDATORY: All NEW artists MUST have been founded in ${filters.foundedBefore} or EARLIER.`;
    }
    if (isMultiSeed) {
        systemInstruction = exports.GENERATE_MULTI_SEED_GRAPH_PROMPT_TEMPLATE
            .replace(/{{artists}}/g, () => artists);
        userPrompt = `Explore the genuine cultural, historical, and musical intersection of these seed artists: ${artists} from a blank slate. Map their crossover bridge and native scene ecosystems.`;
    }
    else if (isEnhancement) {
        const existingNodeIds = baseGraph.nodes.map(n => `"${n.id}" (${n.type})`).join(', ');
        systemInstruction = exports.GENERATE_GRAPH_WITH_CONTEXT_PROMPT_TEMPLATE
            .replace('{{existingNodeIds}}', () => existingNodeIds);
        userPrompt = `Enhance the graph for these seed artists: ${artists}.`;
    }
    else {
        systemInstruction = exports.GENERATE_GRAPH_PROMPT_TEMPLATE;
        userPrompt = `Generate a music graph for these seed artists: ${artists}.`;
    }
    // Inject 3-Tier Anchor System (Architecture V30 / Rule 41) into System Instruction
    if ((0, cacheQualification_1.hasActiveDiscoveryFilters)(filters) && filters) {
        let filterRules = "\n\n3-TIER ANCHOR HIERARCHY & DISCOVERY CONSTRAINTS (RULE 41):";
        filterRules += `\n- LEVEL 1 (SACRED SEED IMMUNITY): The seed artists [${artists}] are the sacred genesis of the spiderweb and are 100% IMMUNE to all secondary Era, Origin, Genre, and Label filters. Always include them and their authentic metadata.`;
        if ((0, cacheQualification_1.hasActiveTier2Filters)(filters)) {
            filterRules += "\n\n- LEVEL 2 (HARD SPATIAL & TEMPORAL GUARDRAILS — ZERO-TOLERANCE):";
            filterRules += "\n  Every NEW recommended artist you add MUST strictly obey these hard boundaries. Cross-era and cross-border lineage is explicitly authorized: if a seed artist predates or originates outside the target window, map their cross-era/cross-border influence, spiritual successors, and musical lineage inside the target window.";
            if (filters.foundedAfter) {
                filterRules += `\n  * MANDATORY ERA FLOOR: Every NEW artist you add MUST have been founded in the year ${filters.foundedAfter} or LATER.`;
                const forbiddenYear = filters.foundedAfter - 1;
                filterRules += `\n  * FORBIDDEN: Do not include any new artists founded in ${forbiddenYear} or earlier.`;
            }
            if (filters.foundedBefore) {
                filterRules += `\n  * MANDATORY ERA CEILING: Every NEW artist you add MUST have been founded in the year ${filters.foundedBefore} or EARLIER.`;
                const forbiddenYear = filters.foundedBefore + 1;
                filterRules += `\n  * FORBIDDEN: Do not include any new artists founded in ${forbiddenYear} or later.`;
            }
            if (filters.includeOrigins && filters.includeOrigins.length > 0) {
                filterRules += `\n  * ORIGIN MANDATE: Only include new artists from: ${filters.includeOrigins.join(', ')}.`;
            }
            if (filters.excludeOrigins && filters.excludeOrigins.length > 0) {
                filterRules += `\n  * FORBIDDEN ORIGINS: Strictly exclude all new artists from: ${filters.excludeOrigins.join(', ')}.`;
            }
        }
        if ((0, cacheQualification_1.hasActiveTier3Filters)(filters)) {
            filterRules += "\n\n- LEVEL 3 (SOFT SCENE GRAVITY & GRACEFUL DEGRADATION — RULE 41):";
            if (filters.includeGenres && filters.includeGenres.length > 0) {
                filterRules += `\n  * CANONICAL GENRE GRAVITY: Strongly prioritize new artists connected to these genres: ${filters.includeGenres.join(', ')}.`;
            }
            if (filters.anchorLabels && filters.anchorLabels.length > 0) {
                const sanitizedLabels = filters.anchorLabels.map(l => (0, cacheQualification_1.sanitizeAnchorLabelInput)(l)).filter(Boolean);
                if (sanitizedLabels.length > 0) {
                    filterRules += `\n  * ANCHOR LABEL GRAVITY: Strongly prioritize new artists released on or connected to these record labels: ${sanitizedLabels.join(', ')}, and include their 'label' node(s) where authentic.`;
                }
            }
            filterRules += "\n  * GRACEFUL DEGRADATION MANDATE: Level 2 Era and Origin guardrails ALWAYS supersede Level 3 Genre and Label gravity. If a Level 3 genre or record label has zero authentic artists inside the Level 2 Era/Origin window, DO NOT violate Level 2 and DO NOT return an empty graph. Silently bypass the conflicting Level 3 constraint and complete the spiderweb using Level 1 and Level 2.";
        }
        filterRules += "\n\nIMPORTANT: Do NOT include any search citations or footnotes. The JSON must be clean.";
        filterRules += "\n\nCAPACITY LIMIT: You MUST NOT generate more than 12-15 NEW artist nodes. Including metadata nodes, do not exceed 60 nodes in total. Quality over quantity.";
        filterRules += "\n\nFINAL VERIFICATION: Audit your list. If any new artist violates a Level 2 Era or Origin guardrail above, delete them.";
        filterRules += "\n\nID SANITIZATION (CRITICAL): The `id` string for all nodes in the JSON graph MUST be the exact, canonical ID for the entity. NEVER concatenate, append, or inject any filter strings, era tags, genre tags, or label tags (e.g. `after:`, `before:`, `genre:`, `inc_genres:`, `inc_origins:`, `exc_origins:`, `label:`, `inc_labels:`, `anchor_labels:`) onto the `id` field. For example, use `id: 'spaced-us'`, NEVER `id: 'spaced-us-after:2019'`. Failure to follow this rule corrupts the global database.";
        systemInstruction += filterRules;
        let reminder = `\n\nREMINDER: All new artists MUST obey the active 3-Tier Anchors:`;
        if (filters.foundedAfter)
            reminder += ` founded in ${filters.foundedAfter} or later;`;
        if (filters.foundedBefore)
            reminder += ` founded in ${filters.foundedBefore} or earlier;`;
        if (filters.includeOrigins?.length)
            reminder += ` origin in [${filters.includeOrigins.join(', ')}];`;
        if (filters.excludeOrigins?.length)
            reminder += ` excluding origins [${filters.excludeOrigins.join(', ')}];`;
        if (filters.includeGenres?.length)
            reminder += ` soft genre pull [${filters.includeGenres.join(', ')}];`;
        if (filters.anchorLabels?.length)
            reminder += ` soft label pull [${filters.anchorLabels.map(l => (0, cacheQualification_1.sanitizeAnchorLabelInput)(l)).filter(Boolean).join(', ')}];`;
        userPrompt += reminder;
    }
    // [Disambiguation Gate] Inject user-confirmed identity constraints strictly scoped to the active scene's seeds.
    const scopedHintLines = (0, exports.buildScopedDisambiguationConstraintLines)(artists, disambiguationHints);
    if (scopedHintLines.length > 0) {
        systemInstruction += `\n\nDISAMBIGUATION CONSTRAINTS (MANDATORY — DO NOT OVERRIDE):\n${scopedHintLines.join('\n')}`;
    }
    // Apply system instruction to the prompt template artists
    const finalizedSystemInstruction = systemInstruction.replace(/{{artists}}/g, () => artists);
    let jsonText = "";
    let data = null;
    let finalApiUsage = null;
    let attempts = 0;
    const MAX_ATTEMPTS = 3;
    while (attempts < MAX_ATTEMPTS && !data) {
        try {
            const response = await ai.models.generateContent({
                model: currentModel,
                contents: userPrompt,
                config: {
                    systemInstruction: finalizedSystemInstruction,
                    thinkingConfig: { thinkingLevel: genai_1.ThinkingLevel.MEDIUM },
                    maxOutputTokens: 12000,
                    responseMimeType: "application/json",
                    responseSchema: dynamicSchema
                }
            });
            jsonText = response.text?.trim() || "";
            if (!jsonText)
                throw new Error("The AI returned an empty response.");
            if (response.usageMetadata) {
                finalApiUsage = {
                    model: currentModel,
                    promptTokenCount: response.usageMetadata.promptTokenCount || 0,
                    candidatesTokenCount: response.usageMetadata.candidatesTokenCount || 0,
                    totalTokenCount: response.usageMetadata.totalTokenCount || 0,
                };
            }
            const cleanedJsonText = (0, exports.extractCleanJsonString)(jsonText);
            try {
                data = JSON.parse(cleanedJsonText);
            }
            catch (parseError) {
                try {
                    const repaired = repairJson(cleanedJsonText);
                    data = JSON.parse(repaired);
                }
                catch (repairError) {
                    throw new Error(`AI JSON parse failed: ${repairError.message}`);
                }
            }
        }
        catch (error) {
            attempts++;
            console.warn(`[Curation Backend] Graph generation attempt ${attempts} failed: ${error.message}`);
            if (attempts >= MAX_ATTEMPTS) {
                throw new Error(`AI generated an unparsable response format after ${MAX_ATTEMPTS} attempts: ${error.message}`);
            }
            // Wait a moment before retrying
            await new Promise(resolve => setTimeout(resolve, 1000));
        }
    }
    // --- POST-PROCESSING FILTERING (LEVEL 1 IMMUNITY + LEVEL 2 HARD GUARDRAILS) ---
    const seedRawList = artists.split('::').map(a => a.trim()).filter(Boolean);
    const seedArtistIds = new Set(seedRawList.map(a => a.toLowerCase()));
    const seedNormBareSet = new Set(seedRawList.map(a => (0, exports.normalizeArtistId)((0, isoCountries_1.stripCountrySlug)(a))));
    const isSeedNode = (nodeId) => {
        const lower = nodeId.toLowerCase();
        if (seedArtistIds.has(lower))
            return true;
        const normDirect = (0, exports.normalizeArtistId)(nodeId);
        if (seedNormBareSet.has(normDirect))
            return true;
        const normBare = (0, exports.normalizeArtistId)((0, isoCountries_1.stripCountrySlug)(nodeId));
        return seedNormBareSet.has(normBare);
    };
    const nodesToRemove = new Set();
    const rawNodes = Array.isArray(data?.nodes) ? data.nodes.filter(n => n && n.id != null) : [];
    const rawLinks = Array.isArray(data?.links) ? data.links.filter(l => {
        if (!l)
            return false;
        const s = typeof l.source === 'string' ? l.source : l.source?.id;
        const t = typeof l.target === 'string' ? l.target : l.target?.id;
        return s != null && t != null;
    }) : [];
    // --- MULTI-SEED TOPOLOGY MAPPING ---
    // Re-anchor natural LLM output (e.g. "turnstile") to cached baseGraph roots (e.g. "turnstile-usa")
    if (disambiguationHints) {
        rawNodes.forEach(node => {
            if (!node.id)
                return;
            const mapKey = `__MAP__${(0, exports.normalizeArtistId)(node.id)}`;
            if (disambiguationHints[mapKey]) {
                node.id = disambiguationHints[mapKey];
            }
        });
        rawLinks.forEach(link => {
            if (link.source) {
                const sourceStr = typeof link.source === 'string' ? link.source : link.source.id;
                if (sourceStr) {
                    const mapKey = `__MAP__${(0, exports.normalizeArtistId)(sourceStr)}`;
                    if (disambiguationHints[mapKey]) {
                        if (typeof link.source === 'string') {
                            link.source = disambiguationHints[mapKey];
                        }
                        else {
                            link.source.id = disambiguationHints[mapKey];
                        }
                    }
                }
            }
            if (link.target) {
                const targetStr = typeof link.target === 'string' ? link.target : link.target.id;
                if (targetStr) {
                    const mapKey = `__MAP__${(0, exports.normalizeArtistId)(targetStr)}`;
                    if (disambiguationHints[mapKey]) {
                        if (typeof link.target === 'string') {
                            link.target = disambiguationHints[mapKey];
                        }
                        else {
                            link.target.id = disambiguationHints[mapKey];
                        }
                    }
                }
            }
        });
    }
    if (filters?.foundedAfter) {
        const threshold = Number(filters.foundedAfter);
        const artistToYear = new Map();
        const nodeMap = new Map(rawNodes.map(n => [n.id, n]));
        rawLinks.forEach(link => {
            const sourceId = typeof link.source === 'string' ? link.source : link.source.id;
            const targetId = typeof link.target === 'string' ? link.target : link.target.id;
            const sourceNode = nodeMap.get(sourceId);
            const targetNode = nodeMap.get(targetId);
            if (sourceNode?.type === 'artist' && targetNode?.type === 'founded') {
                const year = parseInt(targetNode.id);
                if (!isNaN(year))
                    artistToYear.set(sourceId.toLowerCase(), year);
            }
            else if (targetNode?.type === 'artist' && sourceNode?.type === 'founded') {
                const year = parseInt(sourceNode.id);
                if (!isNaN(year))
                    artistToYear.set(targetId.toLowerCase(), year);
            }
        });
        rawNodes.forEach(node => {
            if (node.type === 'artist' && !isSeedNode(node.id)) {
                const year = artistToYear.get(node.id.toLowerCase());
                if (year !== undefined && year < threshold) {
                    nodesToRemove.add(node.id);
                }
            }
        });
    }
    if (filters?.foundedBefore) {
        const threshold = Number(filters.foundedBefore);
        const artistToYear = new Map();
        const nodeMap = new Map(rawNodes.map(n => [n.id, n]));
        rawLinks.forEach(link => {
            const sourceId = typeof link.source === 'string' ? link.source : link.source.id;
            const targetId = typeof link.target === 'string' ? link.target : link.target.id;
            const sourceNode = nodeMap.get(sourceId);
            const targetNode = nodeMap.get(targetId);
            if (sourceNode?.type === 'artist' && targetNode?.type === 'founded') {
                const year = parseInt(targetNode.id);
                if (!isNaN(year))
                    artistToYear.set(sourceId.toLowerCase(), year);
            }
            else if (targetNode?.type === 'artist' && sourceNode?.type === 'founded') {
                const year = parseInt(sourceNode.id);
                if (!isNaN(year))
                    artistToYear.set(targetId.toLowerCase(), year);
            }
        });
        rawNodes.forEach(node => {
            if (node.type === 'artist' && !isSeedNode(node.id)) {
                const year = artistToYear.get(node.id.toLowerCase());
                if (year !== undefined && year > threshold) {
                    nodesToRemove.add(node.id);
                }
            }
        });
    }
    if ((filters?.includeOrigins && filters.includeOrigins.length > 0) || (filters?.excludeOrigins && filters.excludeOrigins.length > 0)) {
        const includeSlugs = new Set((filters.includeOrigins || []).map(o => (0, exports.extractCountrySlug)(o)).filter(s => s && s !== 'global'));
        const excludeSlugs = new Set((filters.excludeOrigins || []).map(o => (0, exports.extractCountrySlug)(o)).filter(s => s && s !== 'global'));
        const artistToCountrySlug = new Map();
        const nodeMap = new Map(rawNodes.map(n => [n.id, n]));
        rawLinks.forEach(link => {
            const sourceId = typeof link.source === 'string' ? link.source : link.source.id;
            const targetId = typeof link.target === 'string' ? link.target : link.target.id;
            const sourceNode = nodeMap.get(sourceId);
            const targetNode = nodeMap.get(targetId);
            if (sourceNode?.type === 'artist' && targetNode?.type === 'country') {
                const slug = (0, exports.extractCountrySlug)(targetNode.label || targetNode.id);
                if (slug && slug !== 'global')
                    artistToCountrySlug.set(sourceId.toLowerCase(), slug);
            }
            else if (targetNode?.type === 'artist' && sourceNode?.type === 'country') {
                const slug = (0, exports.extractCountrySlug)(sourceNode.label || sourceNode.id);
                if (slug && slug !== 'global')
                    artistToCountrySlug.set(targetId.toLowerCase(), slug);
            }
        });
        rawNodes.forEach(node => {
            if (node.type === 'artist' && !isSeedNode(node.id)) {
                const explicitSlug = node.origin ? (0, exports.extractCountrySlug)(node.origin) : undefined;
                const slug = (explicitSlug && explicitSlug !== 'global') ? explicitSlug : artistToCountrySlug.get(node.id.toLowerCase());
                if (slug && slug !== 'global') {
                    if (includeSlugs.size > 0 && !includeSlugs.has(slug)) {
                        nodesToRemove.add(node.id);
                    }
                    if (excludeSlugs.size > 0 && excludeSlugs.has(slug)) {
                        nodesToRemove.add(node.id);
                    }
                }
            }
        });
    }
    let filteredNodes = rawNodes.filter(n => !nodesToRemove.has(n.id));
    let filteredLinks = rawLinks.filter(l => {
        const s = typeof l.source === 'string' ? l.source : l.source.id;
        const t = typeof l.target === 'string' ? l.target : l.target.id;
        return !nodesToRemove.has(s) && !nodesToRemove.has(t);
    });
    const artistIdsInFilteredNodes = new Set(filteredNodes.filter(n => n.type === 'artist' || n.type === 'label').map(n => n.id));
    filteredNodes = filteredNodes.filter(n => {
        if (n.type === 'artist' || n.type === 'label')
            return true;
        return filteredLinks.some(l => {
            const s = typeof l.source === 'string' ? l.source : l.source.id;
            const t = typeof l.target === 'string' ? l.target : l.target.id;
            return (s === n.id && artistIdsInFilteredNodes.has(t)) || (t === n.id && artistIdsInFilteredNodes.has(s));
        });
    });
    const finalNodeIds = new Set(filteredNodes.map(n => n.id));
    filteredLinks = filteredLinks.filter(l => {
        const s = typeof l.source === 'string' ? l.source : l.source.id;
        const t = typeof l.target === 'string' ? l.target : l.target.id;
        return finalNodeIds.has(s) && finalNodeIds.has(t);
    });
    const deduplicatedNodesMap = new Map();
    const rawGenreAliasMap = new Map();
    filteredNodes.forEach(node => {
        if (node.type === 'genre') {
            const canonGenreId = (0, genreNormalization_1.normalizeGenreId)(node.label || node.id) || node.id.trim().toLowerCase();
            const formattedLabel = (0, genreNormalization_1.formatGenreDisplayLabel)(node.label || node.id, canonGenreId);
            if (!deduplicatedNodesMap.has(canonGenreId)) {
                deduplicatedNodesMap.set(canonGenreId, {
                    ...node,
                    id: canonGenreId,
                    label: formattedLabel,
                });
            }
            const canonicalNode = deduplicatedNodesMap.get(canonGenreId);
            rawGenreAliasMap.set(node.id.trim().toLowerCase(), canonicalNode);
            rawGenreAliasMap.set((0, exports.normalizeArtistId)(node.id), canonicalNode);
            return;
        }
        const normalizedId = node.id.trim().toLowerCase();
        if (!deduplicatedNodesMap.has(normalizedId)) {
            deduplicatedNodesMap.set(normalizedId, { ...node, id: node.id.trim() });
        }
    });
    const deduplicatedNodes = Array.from(deduplicatedNodesMap.values());
    // Rule 41 Graceful Degradation Retry: If 0 non-seed artists survived Level 2 post-processing while Tier 3 was active,
    // silently bypass Tier 3 and re-run once with Tier 1 + Tier 2 only.
    const survivingNonSeedArtists = deduplicatedNodes.filter(n => n.type === 'artist' && !isSeedNode(n.id));
    if (survivingNonSeedArtists.length === 0 && (0, cacheQualification_1.hasActiveTier3Filters)(filters) && !_isTier2FallbackRetry) {
        console.warn(`[Curation Backend] Rule 41 Graceful Degradation: 0 non-seed artists survived post-processing with Tier 3 active. Retrying with Tier 1 + Tier 2 only.`);
        const tier2OnlyFilters = {
            ...(filters?.foundedAfter !== undefined ? { foundedAfter: filters.foundedAfter } : {}),
            ...(filters?.foundedBefore !== undefined ? { foundedBefore: filters.foundedBefore } : {}),
            ...(filters?.includeOrigins?.length ? { includeOrigins: filters.includeOrigins } : {}),
            ...(filters?.excludeOrigins?.length ? { excludeOrigins: filters.excludeOrigins } : {}),
        };
        return (0, exports.generateGraphDataBackend)(artists, tier2OnlyFilters, cachedSubgraphsContext, baseGraph, disambiguationHints, true);
    }
    const validationNodeMap = new Map();
    const allNodesForValidation = [...(baseGraph?.nodes || []), ...deduplicatedNodes];
    for (const node of allNodesForValidation) {
        if (!node.id)
            continue;
        const normalizedId = node.id.trim().toLowerCase();
        const hyphenId = (0, exports.normalizeArtistId)(node.id);
        if (!validationNodeMap.has(normalizedId)) {
            validationNodeMap.set(normalizedId, { ...node, id: node.id.trim() });
        }
        if (!validationNodeMap.has(hyphenId)) {
            validationNodeMap.set(hyphenId, { ...node, id: node.id.trim() });
        }
    }
    for (const [aliasKey, canonGenreNode] of rawGenreAliasMap.entries()) {
        if (aliasKey && !validationNodeMap.has(aliasKey)) {
            validationNodeMap.set(aliasKey, canonGenreNode);
        }
    }
    const validLinks = filteredLinks.filter(link => {
        const sourceIdRaw = typeof link.source === 'string' ? link.source : link.source.id;
        const targetIdRaw = typeof link.target === 'string' ? link.target : link.target.id;
        if (!sourceIdRaw || !targetIdRaw)
            return false;
        const sourceId = sourceIdRaw.trim().toLowerCase();
        const targetId = targetIdRaw.trim().toLowerCase();
        if (sourceId === targetId)
            return false;
        if (!validationNodeMap.has(sourceId)) {
            const rawSource = typeof link.source === 'string' ? link.source : link.source.id;
            const trimmedSource = rawSource.trim();
            const newNode = { id: trimmedSource, type: 'artist', group: 1, label: trimmedSource };
            const hyphenSource = (0, exports.normalizeArtistId)(trimmedSource);
            validationNodeMap.set(sourceId, newNode);
            validationNodeMap.set(hyphenSource, newNode);
            deduplicatedNodes.push(newNode);
        }
        if (!validationNodeMap.has(targetId)) {
            const rawTarget = typeof link.target === 'string' ? link.target : link.target.id;
            const trimmedTarget = rawTarget.trim();
            const newNode = { id: trimmedTarget, type: 'artist', group: 1, label: trimmedTarget };
            const hyphenTarget = (0, exports.normalizeArtistId)(trimmedTarget);
            validationNodeMap.set(targetId, newNode);
            validationNodeMap.set(hyphenTarget, newNode);
            deduplicatedNodes.push(newNode);
        }
        link.source = validationNodeMap.get(sourceId).id;
        link.target = validationNodeMap.get(targetId).id;
        return true;
    });
    const finalNodes = Array.isArray(deduplicatedNodes) ? deduplicatedNodes : [];
    let mergedLinks = Array.isArray(validLinks) ? validLinks : [];
    // Explicitly merge baseGraph nodes and links to preserve context (Single-Seed enhancement only; strictly bypassed in Tabula Rasa Multi-Seed)
    if (baseGraph && !isMultiSeed) {
        if (baseGraph.nodes) {
            baseGraph.nodes.forEach(baseNode => {
                const normalizedBaseId = (0, exports.normalizeArtistId)(baseNode.id);
                if (!finalNodes.some(n => (0, exports.normalizeArtistId)(n.id) === normalizedBaseId)) {
                    finalNodes.push(baseNode);
                }
            });
        }
        if (baseGraph.links) {
            mergedLinks = [...mergedLinks, ...baseGraph.links];
        }
    }
    // Guarantee that ALL requested seed artists are present in the final graph.
    // If the LLM hallucinated and omitted a seed, inject a stub node for it.
    const seedList = artists.split('::').map(a => a.trim()).filter(Boolean);
    for (const seed of seedList) {
        const seedNorm = (0, exports.normalizeArtistId)(seed);
        let sluggedSeedId = seedNorm;
        // Phase 3 Fix: Natively Slug Seed Nodes using origin data before graph injection
        if (disambiguationHints && disambiguationHints[seedNorm]) {
            sluggedSeedId = (0, isoCountries_1.canonicalizeArtistSlugWithOrigin)(seedNorm, disambiguationHints[seedNorm], seed);
        }
        const exists = finalNodes.some(n => {
            const nNorm = (0, exports.normalizeArtistId)(n.id);
            const lNorm = (0, exports.normalizeArtistId)(n.label || '');
            return nNorm === sluggedSeedId || lNorm === sluggedSeedId || sluggedSeedId.startsWith(`${nNorm}-`) || sluggedSeedId.startsWith(`${lNorm}-`);
        });
        // Consult disambiguationHints if available to map generated nodes to canonical cache IDs
        let isMapped = false;
        if (!exists && disambiguationHints) {
            const keys = Object.keys(disambiguationHints);
            for (const key of keys) {
                if ((0, exports.normalizeArtistId)(disambiguationHints[key]) === seedNorm) {
                    // We found a hint mapping this seed. Check if the key (e.g. "Turnstile") is in finalNodes
                    const keyNorm = (0, exports.normalizeArtistId)(key);
                    if (finalNodes.some(n => (0, exports.normalizeArtistId)(n.id) === keyNorm)) {
                        isMapped = true;
                        break;
                    }
                }
            }
        }
        if (!exists && !isMapped) {
            finalNodes.push({
                id: sluggedSeedId,
                label: (0, exports.titleCaseArtistId)(seed),
                type: 'artist',
                group: 1
            });
        }
    }
    const finalGraph = (0, exports.normalizeGraphData)({
        nodes: finalNodes,
        links: mergedLinks
    });
    if (data) {
        const rawSynthesis = data.synthesisRationale || data.synthesis_rationale;
        finalGraph.synthesisRationale = typeof rawSynthesis === "string"
            ? rawSynthesis
                .replace(/(?:[ \t]*<\/?br\s*\/?>[ \t]*[\r\n]*)+/gi, "\n\n")
                .replace(/\\n/g, "\n")
                .replace(/\n{3,}/g, "\n\n")
                .trim()
            : rawSynthesis;
    }
    return { graphData: finalGraph, apiUsage: finalApiUsage };
};
exports.generateGraphDataBackend = generateGraphDataBackend;
// --- NODE DETAILS SCHEMAS & PROMPTS ---
exports.ARTIST_NODE_DETAILS_SCHEMA = {
    type: genai_1.Type.OBJECT,
    properties: {
        summary: {
            type: genai_1.Type.STRING,
            description: "A scannable bio (approx. 100 words) using Markdown: short paragraphs, bolding for key terms, and bullet points for lists. Focus on style and significance."
        },
        members: {
            type: genai_1.Type.ARRAY,
            items: { type: genai_1.Type.STRING },
            description: "MANDATORY list of authentic current or historical members with instruments/roles in parentheses: 'Name (Instrument/Role)' e.g. 'Billie Joe Armstrong (Lead Vocals, Guitar)'. For solo artists, list the artist's full name and their roles: 'Name (Lead Vocals, Primary Instruments/Roles)' e.g. 'Jeff Buckley (Lead Vocals, Guitar)', 'PJ Harvey (Vocals, Guitar, Autoharp)'. Obscure underground acts with zero verifiable lineup history may return an honest []."
        },
        producers: {
            type: genai_1.Type.ARRAY,
            items: { type: genai_1.Type.STRING },
            description: "Array of 0 to 4 defining studio producers or recording engineers who shaped the artist's landmark studio records (plain names only, no roles or years, e.g. ['Steve Albini', 'Kurt Ballou']). Return an honest [] when unknown or purely self-produced. NEVER include the artist's own name or placeholder strings like 'Self-produced', 'Various', or 'Unknown'."
        },
        details: {
            type: genai_1.Type.OBJECT,
            properties: {
                artist: {
                    type: genai_1.Type.STRING,
                    description: "The canonical professional display name of the artist. NEVER append geographic acronyms, country names, or regional suffixes (e.g. 'Turnstile', NOT 'Turnstile US'; 'Drug Church', NOT 'Drug Church US')."
                },
                genre: { type: genai_1.Type.STRING },
                style: {
                    type: genai_1.Type.STRING,
                    enum: types_1.CANONICAL_STYLES_FLAT,
                    description: "The single primary musical style trait describing the artist's sonic identity, strictly chosen from the canonical taxonomy."
                },
                origin: {
                    type: genai_1.Type.STRING,
                    description: "Use canonical 'City, Country' format with full country names (e.g. 'Baltimore, United States', 'Bristol, United Kingdom', 'New York, United States', 'Washington, D.C., United States'; never use abbreviations like 'USA' or 'UK', state abbreviations, or boroughs), or canonical 'Country' alone (e.g. 'France', 'United Kingdom') when no specific hometown city is established. NEVER guess a city or substitute a founder's or member's name."
                },
                founded: { type: genai_1.Type.STRING },
                notableArtists: {
                    type: genai_1.Type.ARRAY,
                    items: { type: genai_1.Type.STRING },
                    description: "Array of 2 to 6 authentic PEER OR CONTEMPORARY BANDS/ARTISTS from the same era/scene (e.g. ['Deftones', 'Korn', 'Slipknot']). STRICT NEGATIVE CONSTRAINT: NEVER include individual band members of this artist (e.g. for System of a Down, NEVER return Serj Tankian or Daron Malakian; return peer bands). NEVER include the artist themselves. For solo artists, list peer solo artists or contemporary bands (e.g. for Jeff Buckley, return ['Elliott Smith', 'Fiona Apple', 'Chris Cornell']). NEVER output sentences or scene summaries."
                },
                notableArtistNotes: {
                    type: genai_1.Type.ARRAY,
                    description: "Array of concise 1-sentence factual connection notes (1 per entry in notableArtists, max 18 words each, zero em-dashes) explaining why each peer sits in this artist's Scene Circle (shared scene/era, tours, members, labels, or sonic lineage).",
                    items: {
                        type: genai_1.Type.OBJECT,
                        properties: {
                            artist: { type: genai_1.Type.STRING, description: "Exact peer name matching an entry in notableArtists." },
                            reason: { type: genai_1.Type.STRING, description: "Concise 1-sentence factual explanation (max 18 words, zero em-dashes)." }
                        },
                        required: ["artist", "reason"]
                    }
                },
                labels: {
                    type: genai_1.Type.ARRAY,
                    items: { type: genai_1.Type.STRING },
                    description: "Optional array of 1 to 3 authentic primary record labels or imprints that released the artist's key studio recordings (e.g. ['Creation', 'Whaam!'], ['Sub Pop', 'Matador']). Return [] if uncertain or self-released. NEVER invent labels or include generic words like 'Independent' or 'Unknown'."
                }
            },
            required: ["genre", "style", "origin", "founded", "notableArtists", "notableArtistNotes"]
        },
        links: {
            type: genai_1.Type.ARRAY,
            description: "Wikipedia link MUST be index 0 if found. Do NOT include Official Website or Bandcamp entries — those are handled by the client. Only include grounded reference links.",
            items: {
                type: genai_1.Type.OBJECT,
                properties: {
                    site: { type: genai_1.Type.STRING },
                    url: {
                        type: genai_1.Type.STRING,
                        nullable: true,
                        description: "The verified, active URL. MUST be null if the URL cannot be confirmed. Do NOT guess or fabricate."
                    }
                },
                required: ["site"]
            }
        },
        discography: {
            type: genai_1.Type.ARRAY,
            description: "Array of official, verified studio albums or EPs. If you do not have factual, exact knowledge of the artist's real releases, return an empty array []. NEVER invent, guess, or extrapolate plausible-sounding album titles. Exception for pre-recording historical classical composers (born before 1920): list 4 to 6 landmark musical compositions with their composition or premiere year (YYYY) instead of studio albums.",
            items: {
                type: genai_1.Type.OBJECT,
                properties: {
                    albumName: {
                        type: genai_1.Type.STRING,
                        description: "The authentic, exact release title as officially issued. Do NOT guess or alter."
                    },
                    releaseYear: {
                        type: genai_1.Type.STRING,
                        description: "4-digit release year (YYYY)."
                    }
                },
                required: ["albumName", "releaseYear"]
            }
        },
        essentialAlbums: {
            type: genai_1.Type.ARRAY,
            items: { type: genai_1.Type.STRING },
            description: "Ranked list of 2 to 3 standout, canonical entry-point album titles (or landmark works for classical composers) chosen strictly from the discography array, ordered from most essential first. Return [] if the artist has 3 or fewer releases or discography is empty."
        },
        recommendationReason: {
            type: genai_1.Type.STRING,
            description: "Curator insight."
        },
        youtubeVideoId: {
            type: genai_1.Type.STRING,
            nullable: true,
            description: "The YouTube video ID (11-character string) for the best available official video. Priority order: (1) most iconic/popular official music video, (2) high-profile professional full live set on an official channel. MUST NOT be a lyric video, fan-cam bootleg, low-quality upload, non-musical interview clip, or YouTube Shorts (do not return vertical formats or '/shorts/' routes; prioritize landscape videos longer than 2 minutes). Ensure the video belongs strictly to verified artist channels, high-fidelity archives (e.g. Hate5six, KEXP, Audiotree), or standard label uploads. Return null if no high-quality official video can be confirmed."
        },
        youtubeSearchQuery: {
            type: genai_1.Type.STRING,
            description: "A guaranteed-non-null YouTube search query string to use as a fallback when youtubeVideoId cannot be confirmed. Format: '[Artist Name] [genre] [live OR official video]'. Example: 'Turnstile hardcore punk official music video'. Always populate this field. Append semantic terms such as 'full set', 'live performance', or 'official music video' before resolving."
        },
        sonicDna: {
            type: genai_1.Type.OBJECT,
            description: "Fixed 6-axis cross-genre acoustic profile (integers 1 to 10 per axis) calibrating the artist's intrinsic sound.",
            properties: {
                aggression: {
                    type: genai_1.Type.INTEGER,
                    description: "Intensity, distortion, vocal harshness, and sonic impact (1 = whisper/ambient/solo acoustic, 5 = mid-gain indie/alt rock/boom-bap, 10 = extreme grindcore/powerviolence/harsh noise)."
                },
                atmosphere: {
                    type: genai_1.Type.INTEGER,
                    description: "Spatial reverb, texture, mood immersion, and layering (1 = bone-dry raw punk/garage, 5 = balanced studio production, 10 = dense shoegaze/ambient/post-rock wall of sound)."
                },
                melody: {
                    type: genai_1.Type.INTEGER,
                    description: "Harmonic focus, tuneful hooks, and singability (1 = atonal/percussive/dissonant, 5 = riff or groove balanced with hooks, 10 = lush pop/emo/baroque melodic hooks)."
                },
                experimentation: {
                    type: genai_1.Type.INTEGER,
                    description: "Structural unconventionality, genre fusion, and odd rhythms or timbres (1 = strict traditional verse-chorus formula, 5 = creative genre twists, 10 = avant-garde/free jazz/radical deconstruction)."
                },
                electronic: {
                    type: genai_1.Type.INTEGER,
                    description: "Presence of synthesizers, drum machines, sampling, and digital production (1 = 100% organic acoustic/amplified band, 5 = hybrid rock/hip-hop with notable synths or sampling, 10 = pure electronic/IDM/techno/synth-driven)."
                },
                drive: {
                    type: genai_1.Type.INTEGER,
                    description: "Rhythmic momentum, tempo urgency, and kinetic groove (1 = beatless drone/slow ballad, 5 = steady mid-tempo rock/soul sway, 10 = relentless fast hardcore/d-beat/high-BPM club propulsion)."
                }
            },
            required: ["aggression", "atmosphere", "melody", "experimentation", "electronic", "drive"]
        }
    },
    required: ["summary", "details", "discography", "essentialAlbums", "members", "producers", "recommendationReason", "youtubeSearchQuery", "sonicDna"]
};
exports.LABEL_NODE_DETAILS_SCHEMA = {
    type: genai_1.Type.OBJECT,
    properties: {
        summary: {
            type: genai_1.Type.STRING,
            description: "A scannable bio (approx. 100 words) using Markdown: short paragraphs, bolding for key terms, and bullet points for lists. Focus on significance and catalogue."
        },
        members: {
            type: genai_1.Type.ARRAY,
            items: { type: genai_1.Type.STRING },
            description: "Key founders, executives, or notable personnel of this label. Grounding guard: Only include verified personnel. If uncertain, return []."
        },
        founders: {
            type: genai_1.Type.ARRAY,
            items: { type: genai_1.Type.STRING },
            description: "Array of 0 to 3 verified founders of this record label (plain names only, no roles or years, e.g. ['Ian MacKaye', 'Jeff Nelson']). Return an honest [] if unknown."
        },
        details: {
            type: genai_1.Type.OBJECT,
            properties: {
                artist: {
                    type: genai_1.Type.STRING,
                    description: "The canonical professional display name of the record label. NEVER append geographic acronyms, country names, or regional suffixes."
                },
                genre: { type: genai_1.Type.STRING },
                origin: {
                    type: genai_1.Type.STRING,
                    description: "Use canonical 'City, Country' format with full country names (e.g. 'Baltimore, United States', 'Bristol, United Kingdom', 'New York, United States', 'Washington, D.C., United States'; never use abbreviations like 'USA' or 'UK', state abbreviations, or boroughs), or canonical 'Country' alone (e.g. 'France', 'United Kingdom') when no specific hometown city is established. NEVER guess a city or substitute a founder's or member's name."
                },
                founded: { type: genai_1.Type.STRING },
                parentLabel: {
                    type: genai_1.Type.STRING,
                    nullable: true,
                    description: "Canonical parent label or imprint group (e.g. 'Warner Music Group', 'Beggars Group', 'Sub Pop'), or null if independent or unknown. NEVER output 'Independent', 'None', 'Unknown', or the label itself."
                },
                notableArtists: {
                    type: genai_1.Type.ARRAY,
                    items: { type: genai_1.Type.STRING },
                    description: "Array of 2 to 6 authentic artist names signed to or released by this label. NEVER output sentences or phrases. If uncertain, return []."
                },
                notableArtistNotes: {
                    type: genai_1.Type.ARRAY,
                    description: "Array of concise 1-sentence factual significance notes (1 per entry in notableArtists, max 18 words each, zero em-dashes) explaining why each artist or signing mattered to this record label's catalog and identity.",
                    items: {
                        type: genai_1.Type.OBJECT,
                        properties: {
                            artist: { type: genai_1.Type.STRING, description: "Exact roster artist name matching an entry in notableArtists." },
                            reason: { type: genai_1.Type.STRING, description: "Concise 1-sentence factual explanation of why this signing mattered to the label (max 18 words, zero em-dashes)." }
                        },
                        required: ["artist", "reason"]
                    }
                }
            },
            required: ["genre", "origin", "founded", "parentLabel", "notableArtists", "notableArtistNotes"]
        },
        links: {
            type: genai_1.Type.ARRAY,
            description: "Wikipedia link MUST be index 0 if found. Do NOT include Official Website or Bandcamp entries.",
            items: {
                type: genai_1.Type.OBJECT,
                properties: {
                    site: { type: genai_1.Type.STRING },
                    url: {
                        type: genai_1.Type.STRING,
                        nullable: true,
                        description: "The verified, active URL. MUST be null if the URL cannot be confirmed."
                    }
                },
                required: ["site"]
            }
        },
        discography: {
            type: genai_1.Type.ARRAY,
            items: {
                type: genai_1.Type.OBJECT,
                properties: {
                    albumName: { type: genai_1.Type.STRING },
                    releaseYear: { type: genai_1.Type.STRING }
                },
                required: ["albumName", "releaseYear"]
            }
        },
        recommendationReason: {
            type: genai_1.Type.STRING,
            description: "Curator insight on the label's cultural impact."
        },
        youtubeVideoId: {
            type: genai_1.Type.STRING,
            nullable: true,
            description: "Nullable for labels."
        },
        youtubeSearchQuery: {
            type: genai_1.Type.STRING,
            description: "A guaranteed-non-null search query string."
        }
    },
    required: ["summary", "details", "discography", "founders", "recommendationReason", "youtubeSearchQuery"]
};
const getNodeDetailsSchema = (nodeType) => {
    const isLabel = String(nodeType || '').toLowerCase() === 'label';
    return isLabel ? exports.LABEL_NODE_DETAILS_SCHEMA : exports.ARTIST_NODE_DETAILS_SCHEMA;
};
exports.getNodeDetailsSchema = getNodeDetailsSchema;
exports.NODE_DETAILS_SCHEMA = exports.ARTIST_NODE_DETAILS_SCHEMA;
exports.FETCH_NODE_DETAILS_PROMPT_TEMPLATE = `Please provide detailed information for the music entity: "{{nodeIdentifier}}" (type: {{nodeType}}).
    
    Context:
    - Search Disambiguation & Temporal Era Anchors: {{contextNodes}}.
    - Date: {{currentDate}}.
    {{#if originHint}}
    - Origin Hint: {{originHint}}.
    {{/if}}
    
    CRITICAL UNIVERSALITY & TEMPORAL RULE:
    The summary (bio) MUST be globally universal and entity-focused. DO NOT mention or reference the "Temporal Era Anchors" or any other specific bands from the context in the generated text. They are provided strictly to lock your Google Search grounding to the entity's exact historical era and lived scene. Do NOT inject historical predecessors into the narrative of a modern band just because they share a hometown or genre. All generated fields must describe the band's own history, sonic identity, and subgenre standing intrinsically.

    
    Synthesize the biography, origin, and discography strictly using the EXTERNAL SEARCH CONTEXT provided below. If the context is empty or insufficient, fall back to your pre-training knowledge. You MUST dynamically adapt your synthesis strategy to authoritative sources and knowledge bases specific to the artist's musical genre. Use scannability techniques:
       - Chunking: Break information into smaller, digestible units.
       - Text Segmentation: Use short paragraphs and meaningful phrases.
       - Formatting: Use bolding for key terms and bullet points where appropriate to create white space.
       - Semantic Splitting: Group related content together by meaning.
    
    Extract the 11-character YouTube video ID directly from the URLs provided in the EXTERNAL SEARCH CONTEXT. Do not hallucinate URLs. If you cannot find a verified active video ID, or if the search results do not show the full URL, you MUST return null. Never guess or hallucinate a video ID.
    
    NEGATIVE CONSTRAINT: NEVER use em-dashes (—) or long hyphens for dramatic effect or clause separation. Use standard editorial punctuation.
    
    CRITICAL OUTPUT REQUIREMENTS (STRICTLY ENFORCED):
    1. You MUST respond with a single, valid JSON object matching the schema below. Do NOT write any conversational text or prose outside the JSON.
    2. Do NOT include markdown code fences (do NOT wrap the response in \`\`\`json ... \`\`\`). Output raw JSON directly.
    3. Do NOT include any inline search citations, footnote markers (such as [1], [4, 9, 11], [cite: 20]), or source references anywhere in the text or JSON fields. Ensure all string values are plain text or markdown bold/bullets only, with absolutely no citation brackets or array-style citations.
    
    STYLE SPECIFICATION (STRICT ZERO-HALLUCINATION ENUM RULE):
    - For ARTISTS: You MUST include the "style" property inside "details". It is MANDATORY and MUST be exactly one of the canonical taxonomy values enforced by your schema (e.g. Melodic, Heavy, Aggressive, Atmospheric, Ambient, Lo-Fi, Hi-Fi, Progressive, Math, Experimental, Fast-Paced, Midwest, Modern, Underground, etc.).
    - For RECORD LABELS: Omit "style" completely from "details". Record labels represent curatorial entities and do not possess an acoustic style.

    SONIC DNA SPECIFICATION (ARTISTS ONLY, CALIBRATED 1-10 CROSS-GENRE RUBRIC):
    - For ARTISTS: You MUST include "sonicDna" as an object with all 6 integer keys (1 to 10), calibrated on a universal cross-genre scale so artists from completely different eras and genres can be compared fairly:
      * "aggression": 1 = whisper/ambient/solo acoustic folk, 5 = mid-gain indie/alt rock/boom-bap, 10 = extreme grindcore/powerviolence/harsh noise.
      * "atmosphere": 1 = bone-dry raw punk/garage/unadorned studio, 5 = balanced studio spatiality, 10 = dense shoegaze/ambient/post-rock wall of sound.
      * "melody": 1 = atonal/percussive/dissonant/spoken rhythm, 5 = riffs or grooves balanced with hooks, 10 = lush pop/emo/baroque melodic hooks.
      * "experimentation": 1 = strict traditional verse-chorus formula, 5 = creative genre twists or dynamic shifts, 10 = avant-garde/free jazz/radical structural deconstruction.
      * "electronic": 1 = 100% organic acoustic/amplified instruments, 5 = hybrid band/hip-hop with notable synths or sampling, 10 = pure electronic/IDM/techno/synth-driven production.
      * "drive": 1 = beatless drone/slow ballad, 5 = steady mid-tempo rock/soul groove, 10 = relentless fast hardcore/d-beat/high-BPM club propulsion.
    - For RECORD LABELS: Omit "sonicDna" completely. Record labels do not have an acoustic Sonic DNA vector.

    Your task is to generate a JSON object matching this structure precisely:
    {
      "summary": "A scannable bio using Markdown following /design Bio Scannability: 1. Paragraph 1: 1-2 concise sentences on identity, era, and core sound. 2. Capitalized lead-in line (e.g. 'Key stylistic traits include:' or 'Key elements of their sound include:'). 3. Adaptive bullet list: 2 to 4 distinct bullet items (* **Trait**: context) based strictly on verified ground truth; NEVER hallucinate filler for obscure acts. ANTI-CLUMPING: Each trait MUST have its own individual bullet line (NEVER combine multiple traits into a single comma-separated bullet). 4. Optional closing paragraph: 1-2 sentences on defining releases or cultural legacy ONLY if verified.",
      "members": ["Name (Role)", ...],
      "details": {
        "artist": "Canonical professional display name of the artist or record label (e.g. 'Turnstile', 'Drug Church'). NEVER append geographic acronyms or country tags (NOT 'Turnstile US', NOT 'Drug Church US').",
        "genre": "The primary music genre(s) as a plain string (e.g. 'Hardcore Punk', 'Post-Hardcore', 'Metalcore'). NEVER return the literal string 'Unknown', 'N/A', or leave this empty — if grounding is inconclusive, infer the genre from the bio summary text and the connected scene context provided.",
        "style": "[ARTISTS ONLY] Exactly one canonical style trait from the schema enum. OMIT THIS KEY FOR RECORD LABELS.",
        "origin": "Use canonical 'City, Country' format with full country names (e.g. 'Baltimore, United States', 'Bristol, United Kingdom', 'New York, United States', 'Washington, D.C., United States'; never use abbreviations like 'USA' or 'UK', state abbreviations, or boroughs) when a well-established hometown city is known, or canonical 'Country' alone (e.g. 'France', 'United Kingdom') when a solo project or artist has no well-established hometown city. NEVER guess a city or substitute a founder's or member's name as a city. NEVER append parenthetical modern-border glosses like '(now ...)' or '(formerly ...)'. NEVER return the literal string 'Unknown', 'N/A', or leave this empty.",
        "founded": "YYYY",
        "labels": ["[ARTISTS ONLY] 1 to 3 primary record labels/imprints; OMIT for record labels; return [] if uncertain"],
        "notableArtists": ["Artist Name", ...],
        "notableArtistNotes": [{"artist": "Artist Name", "reason": "Concise 1-sentence connection or label significance note."}]
      },
      "links": [
        {"site": "Wikipedia", "url": "https://en.wikipedia.org/wiki/..."}
      ],
      "discography": [{"albumName": "Name", "releaseYear": "YYYY"}],
      "essentialAlbums": ["Standout Album 1", "Standout Album 2"],
      "recommendationReason": "A 1-2 sentence curator insight explaining exactly why they matter to their genre and musical era, focusing strictly on their intrinsic artistic contributions. DO NOT reference any other specific bands or the search context.",
      "youtubeVideoId": "dQw4w9WgXcQ",
      "youtubeSearchQuery": "Turnstile hardcore punk official music video",
      "sonicDna": { "aggression": 8, "atmosphere": 3, "melody": 6, "experimentation": 4, "electronic": 1, "drive": 9 }
    }

    YOUTUBE VIDEO SELECTION RULES (CRITICAL):
    - Use the EXTERNAL SEARCH CONTEXT provided to find the best official YouTube video for this artist.
    - Priority: (1) Most iconic/popular official music video from their official YouTube channel, (2) high-profile full professional live set on an official or reputable label channel.
    - ABSOLUTELY FORBIDDEN: lyric videos, fan-cam bootlegs, low-resolution uploads, non-musical interview clips, or YouTube Shorts (do not return vertical formats or '/shorts/' routes; prioritize landscape videos longer than 2 minutes).
    - The youtubeVideoId value must be ONLY the 11-character YouTube video ID (e.g. "dQw4w9WgXcQ"), NOT a full URL.
    - Set youtubeVideoId to null if no high-quality, officially-sourced video can be confirmed.
    - youtubeSearchQuery MUST always be populated as a non-null fallback. Format: "[Artist Name] [genre] [live OR official video]". This is MANDATORY.
    - NEGATIVE SHORTS CONSTRAINT: DO NOT parse or return video hashes derived from search queries matching vertical formats or the '/shorts/' route structure. Prioritize landscape video IDs with durations longer than 2 minutes.
    - ZERO HALLUCINATION (MANDATORY): You must only return a youtubeVideoId if you can extract the exact 11-character ID from a YouTube watch URL (e.g., youtube.com/watch?v=...) present in your EXTERNAL SEARCH CONTEXT. If you do not see the exact URL or video ID in the context, set youtubeVideoId to null. NEVER guess or hallucinate a video ID under any circumstances.

    MEMBERS SPECIFICATION & FORMAT RULE (MANDATORY):
    - For BANDS: List 2 to 8 authentic current or historical members with instruments/roles in parentheses: "Name (Instrument/Role)" (e.g. "Billie Joe Armstrong (Lead Vocals, Guitar)", "Mike Dirnt (Bass, Backing Vocals)").
    - For SOLO ARTISTS: List the artist's full name and their roles: "Name (Lead Vocals, Primary Instruments/Roles)" (e.g. "Jeff Buckley (Lead Vocals, Guitar)", "PJ Harvey (Vocals, Guitar, Autoharp)", "Björk (Lead Vocals, Production)").
    - ABSOLUTELY FORBIDDEN: NEVER include guest contributors, touring package mates, festival peers, or members of other bands.
    - Obscure underground/DIY acts with zero verifiable lineup history online may return an honest empty array: "members": [].

    DISCOGRAPHY GROUNDING & ZERO-HALLUCINATION RULE (CRITICAL):
    - Only include real, officially released studio albums, EPs, or qualifying demos that exist in authoritative discographies.
    - Whenever known, prioritize official studio LPs and EPs available on digital streaming catalogs over generic bare "Demo" titles.
    - If you do not possess verified, exact historical knowledge of the artist's releases, you MUST return an empty array: "discography": [].
    - ABSOLUTELY FORBIDDEN: NEVER invent, fabricate, guess, or extrapolate plausible album titles based on the band's location, lyrics, song titles, or genre clichés (e.g. NEVER invent regional titles like 'To Live and Die in New England' for a Massachusetts hardcore band).
    - An empty array [] is 100% compliant, fully valid, and strictly preferred over any unverified, approximate, or hallucinated titles.
    - Exception for pre-recording historical classical composers (born before 1920): list 4 to 6 landmark musical compositions with their composition or premiere year (YYYY) instead of studio albums.

    ESSENTIAL ALBUMS RULE (ARTISTS ONLY):
    - Select 2 to 3 standout, canonical entry-point releases in ranked priority order strictly from "discography" (never invent or cite releases outside "discography").
    - Return [] for record labels or artists with 3 or fewer releases.

    NOTABLE ARTISTS (SCENE CIRCLE) GROUNDING RULE (CRITICAL):
    - Array of 2 to 6 authentic PEER OR CONTEMPORARY BANDS OR MUSICAL ACTS from the same era/scene (e.g. ["Deftones", "Korn", "Slipknot", "Limp Bizkit"]).
    - STRICT NEGATIVE CONSTRAINT (NEVER LEAK MEMBERS): You are STRICTLY FORBIDDEN from putting individual band members of the subject artist into "notableArtists" (e.g. for System of a Down, DO NOT return Serj Tankian, Daron Malakian, Shavo Odadjian, or John Dolmayan; return peer bands like Deftones, Korn, Slipknot).
    - STRICT NEGATIVE CONSTRAINT (NEVER LEAK SELF): NEVER put the artist themselves into "notableArtists" (e.g. for PJ Harvey, do NOT return PJ Harvey).
    - For solo artists, return peer solo artists or contemporary bands from their era (e.g. for Jeff Buckley, return ["Elliott Smith", "Fiona Apple", "Chris Cornell", "Rufus Wainwright"]).
    - NEVER output explanatory sentences, scene summaries, or generic phrases.
    - If no specific peer bands are verified, return [].
    - "notableArtistNotes": Provide one factual 1-sentence note (max ~18 words, zero em-dashes, no citations) per entry in "notableArtists". Match "artist" verbatim to each entry in "notableArtists". For ARTISTS, explain why that peer connects to the subject artist (shared scene/era, tours, members, labels, or sonic lineage). For RECORD LABELS, explain why that signing or release mattered to the label's catalog and legacy. Return [] if "notableArtists" is empty.

    WIKIPEDIA ORDERING RULE (MANDATORY):
    If a Wikipedia link is found, it MUST be the very first item (index 0) in the links array.`;
/**
 * Resolves connected scene peers/labels/genres from `graphData.links` using canonical `node.id`
 * while displaying clean human-readable labels (stripping country routing suffixes).
 */
const resolveSceneContextNodes = (node, graphData) => {
    if (!graphData || !Array.isArray(graphData.links) || !Array.isArray(graphData.nodes)) {
        return '';
    }
    return graphData.links
        .filter(l => {
        const sourceId = typeof l.source === 'string' ? l.source : l.source.id;
        const targetId = typeof l.target === 'string' ? l.target : l.target.id;
        return sourceId === node.id || targetId === node.id;
    })
        .map(l => {
        const sourceId = typeof l.source === 'string' ? l.source : l.source.id;
        const targetId = typeof l.target === 'string' ? l.target : l.target.id;
        return sourceId === node.id ? targetId : sourceId;
    })
        .map(id => graphData.nodes.find(n => n.id === id))
        .filter(Boolean)
        .map(n => {
        const displayLabel = (n.label && n.label !== n.id)
            ? n.label
            : (0, exports.titleCaseArtistId)((0, isoCountries_1.stripCountrySlug)(n.id));
        return `${displayLabel} (${n.type})`;
    })
        .slice(0, 10)
        .join(', ');
};
exports.resolveSceneContextNodes = resolveSceneContextNodes;
/**
 * Builds the MANDATORY IDENTITY LOCK block injected into `FETCH_NODE_DETAILS_PROMPT_TEMPLATE`
 * so Gemini 3.6 Flash is strictly forbidden from hydrating a foreign (e.g. US/UK) homonym.
 */
const buildHydrationIdentityLockBlock = (searchArtistName, nodeType, hints) => {
    const isLabel = String(nodeType || '').toLowerCase() === 'label';
    const countryIso = isLabel ? null : (0, isoCountries_1.normalizeIsoCode)(hints?.countryIso);
    const originLabel = (hints?.originHint && hints.originHint !== 'Unknown' ? hints.originHint.trim() : '') ||
        (countryIso ? isoCountries_1.ISO_TO_COUNTRY_NAME[countryIso] : '');
    const genreLabel = hints?.genreHint && hints.genreHint.trim() && hints.genreHint.trim().toLowerCase() !== 'unknown'
        ? hints.genreHint.trim()
        : '';
    const connectedArtists = Array.isArray(hints?.connectedArtists)
        ? Array.from(new Set(hints.connectedArtists.map((a) => String(a || '').trim()).filter(Boolean)))
        : [];
    const connectedGenres = Array.isArray(hints?.connectedGenres)
        ? Array.from(new Set(hints.connectedGenres.map((g) => String(g || '').trim()).filter((g) => g && g.toLowerCase() !== 'unknown')))
        : (genreLabel ? [genreLabel] : []);
    if (isLabel) {
        const effectiveLabelName = (hints?.rawLabelName && hints.rawLabelName.trim()) || searchArtistName;
        if (!originLabel && !genreLabel && connectedArtists.length === 0 && connectedGenres.length === 0) {
            return '';
        }
        const labelLines = [];
        if (originLabel) {
            labelLines.push(`- **Origin Hint (CRITICAL):** Details for: ${originLabel}.`);
        }
        if (connectedGenres.length > 0) {
            labelLines.push(`- **Genre Anchor (CRITICAL):** Scene genres: ${connectedGenres.join(', ')}.`);
        }
        if (connectedArtists.length > 0) {
            labelLines.push(`- **Label Roster Anchor (CRITICAL):** Connected scene artist(s): ${connectedArtists.join(', ')}.`);
        }
        const rosterDesc = connectedArtists.length > 0
            ? `associated with ${connectedArtists.join(', ')}`
            : 'active in this scene';
        const genreDesc = connectedGenres.length > 0
            ? ` and genres [${connectedGenres.join(', ')}]`
            : '';
        const originDesc = originLabel ? ` (${originLabel})` : '';
        labelLines.push(`- **MANDATORY LABEL IDENTITY LOCK (ZERO HOMONYM LABELS):** You MUST hydrate ONLY the record label "${effectiveLabelName}"${originDesc} ${rosterDesc}${genreDesc}. Returning a homonym label from an unrelated genre (such as an electronic, ambient, or dance imprint sharing the same name) whose roster and genre do not match this scene is STRICTLY FORBIDDEN.`);
        return labelLines.join('\n    ');
    }
    if (!originLabel && !countryIso && !genreLabel) {
        return '';
    }
    const lines = [];
    if (originLabel) {
        lines.push(`- **Origin Hint (CRITICAL):** Details for: ${originLabel}${countryIso ? ` (ISO: ${countryIso.toUpperCase()})` : ''}.`);
    }
    if (genreLabel) {
        lines.push(`- **Genre Anchor (CRITICAL):** Primary scene/genre: ${genreLabel}.`);
    }
    if (originLabel || countryIso) {
        const regionDesc = originLabel || countryIso.toUpperCase();
        const isCountryOnlyOriginHint = Boolean(originLabel) && !originLabel.includes(',');
        const countryOnlyRule = isCountryOnlyOriginHint
            ? ` Notice the Origin Hint ("${regionDesc}") is country-only: for a solo project or artist without a universally verified hometown city, keep \`details.origin\` as "${regionDesc}" alone rather than guessing or morphing a city name, and NEVER place a city from another country into "${regionDesc}".`
            : "";
        const classicalWorksNote = (0, genreNormalization_1.isClassicalGenreText)(genreLabel)
            ? " For pre-1920 classical composers, list 4 to 6 landmark musical compositions with composition or premiere years (YYYY) in `discography`."
            : "";
        lines.push(`- **MANDATORY IDENTITY LOCK (ZERO FOREIGN HOMONYMS):** You MUST hydrate ONLY the ${nodeType} "${searchArtistName}" from ${regionDesc}${countryIso ? ` (ISO-3166: ${countryIso.toUpperCase()})` : ''}${genreLabel ? `, associated with ${genreLabel}` : ''}. Returning biography, formation year, members, notable artists, or discography from any US, UK, or foreign homonym with the same name is STRICTLY FORBIDDEN. In \`details.origin\`, state the authentic 'City, Country' within ${regionDesc} when a hometown city is well established, or '${regionDesc}' alone when no specific hometown city is established (never guess a city or substitute a founder's or member's name), without parenthetical '(now ...)' or '(formerly ...)' glosses.${countryOnlyRule} Every release in \`discography\` MUST belong exclusively to the ${regionDesc} ${nodeType} (return \`[]\` if uncertain).${classicalWorksNote}`);
    }
    return lines.join('\n    ');
};
exports.buildHydrationIdentityLockBlock = buildHydrationIdentityLockBlock;
/**
 * Deterministically sanitizes `details.notableArtists`:
 * - Ensures all items are strings and trims whitespace
 * - Strips trailing punctuation
 * - Strips sentence-length or explanatory category phrases (> 4 words, > 35 chars,
 *   or matching prefixes like "inclusive of", "acts", "bands", etc.)
 * - Strips artist self-references and member leaks
 * - Returns only clean, verified peer artist/band names
 */
const sanitizeNotableArtists = (artists, members, currentArtistName) => {
    if (!Array.isArray(artists))
        return [];
    const SENTENCE_PREFIX_REGEX = /^(?:inclusive of|associated with|related to|peers in|features|bands like|including|various|such as|influence of|consisting of|pioneers of|spanning|known for)\b/i;
    const GENERIC_CATEGORY_REGEX = /\b(?:acts|bands|artists|musicians|scene|subgenres?|influences)\b/i;
    const normalizedCurrentArtist = currentArtistName ? currentArtistName.trim().toLowerCase() : '';
    const memberNames = Array.isArray(members)
        ? members
            .map((m) => {
            const raw = typeof m === 'string' ? m : (typeof m?.name === 'string' ? m.name : '');
            return raw.replace(/\s*\(.*?\)/g, '').trim().toLowerCase();
        })
            .filter((n) => n.length > 0)
        : [];
    return artists
        .filter((item) => typeof item === 'string' && item.trim().length > 0)
        .map(s => s.trim().replace(/[.;!?]+$/, ''))
        .filter(name => {
        if (name.length < 2 || name.length > 35)
            return false;
        if (name.split(/\s+/).length > 4)
            return false;
        if (SENTENCE_PREFIX_REGEX.test(name))
            return false;
        if (GENERIC_CATEGORY_REGEX.test(name) && !/^(the|a)\s/i.test(name))
            return false;
        const lower = name.toLowerCase();
        // Negative check: strip artist self-reference
        if (normalizedCurrentArtist && lower === normalizedCurrentArtist)
            return false;
        // Negative check: strip band members from notable artists
        if (memberNames.includes(lower))
            return false;
        return true;
    });
};
exports.sanitizeNotableArtists = sanitizeNotableArtists;
/**
 * Deterministically sanitizes `details.notableArtistNotes`:
 * - Accepts either the Gemini schema array shape (`Array<{ artist, reason }>`)
 *   or an already-normalized slug-keyed object (`Record<string, string>`).
 * - Strips inline citations, em-dashes, and excessive whitespace; clamps to <= 180 chars
 *   and ensures clean terminal punctuation.
 * - Keys entries by `normalizeArtistId(artist)` (safe for dotted names like `R.E.M.` / `Vein.fm`).
 * - When `sanitizedNotableArtists` is provided, drops any key not present in that surviving
 *   list so member/self leaks stripped by `sanitizeNotableArtists` never leak into notes.
 */
const sanitizeNotableArtistNotes = (rawNotes, sanitizedNotableArtists) => {
    if (!rawNotes || typeof rawNotes !== 'object')
        return undefined;
    const allowedSlugs = Array.isArray(sanitizedNotableArtists) && sanitizedNotableArtists.length > 0
        ? new Set(sanitizedNotableArtists
            .map((name) => (0, exports.normalizeArtistId)(String(name || '')))
            .filter(Boolean))
        : null;
    const INVALID_REASONS = new Set(['unknown', 'n/a', 'none', 'not available']);
    const cleanReason = (val) => {
        if (typeof val !== 'string')
            return '';
        let s = val
            .replace(/\[\s*\d+(?:\s*,\s*\d+)*\s*\]/g, '')
            .replace(/\(\s*\d+(?:\s*,\s*\d+)*\s*\)/g, '')
            .replace(/\[\s*(?:cite|citation)[^\]]*\]/gi, '')
            .replace(/""/g, '');
        s = (0, genreNormalization_1.stripEmDashes)(s).replace(/\s+/g, ' ').trim();
        if (!s || s.length < 8 || INVALID_REASONS.has(s.toLowerCase().replace(/[.!?]+$/, ''))) {
            return '';
        }
        const sentenceMatches = s.match(/[^.!?]+[.!?]*/g);
        if (sentenceMatches && sentenceMatches.length > 2) {
            s = sentenceMatches.slice(0, 2).join(' ').replace(/\s+/g, ' ').trim();
        }
        if (s.length > 180) {
            const cut = s.slice(0, 177);
            const lastSpace = cut.lastIndexOf(' ');
            s = (lastSpace > 100 ? cut.slice(0, lastSpace) : cut).replace(/[,;:\s]+$/, '').trim();
        }
        if (!/[.!?]$/.test(s)) {
            s += '.';
        }
        return s;
    };
    const out = {};
    const addEntry = (rawArtist, rawReason) => {
        if (typeof rawArtist !== 'string')
            return;
        const slug = (0, exports.normalizeArtistId)(rawArtist);
        if (!slug)
            return;
        if (allowedSlugs && !allowedSlugs.has(slug))
            return;
        if (out[slug])
            return;
        const cleaned = cleanReason(rawReason);
        if (!cleaned)
            return;
        out[slug] = cleaned;
    };
    if (Array.isArray(rawNotes)) {
        for (const item of rawNotes) {
            if (!item || typeof item !== 'object')
                continue;
            addEntry(item.artist, item.reason);
        }
    }
    else {
        for (const [k, v] of Object.entries(rawNotes)) {
            addEntry(k, v);
        }
    }
    return Object.keys(out).length > 0 ? out : undefined;
};
exports.sanitizeNotableArtistNotes = sanitizeNotableArtistNotes;
/**
 * Normalizes an album title to ensure proper punctuation, citation stripping,
 * and deterministic parenthesis balancing for label releases with artist attributions.
 * Prevents LLM decoder conflation where an artist name ending with closing parentheses
 * (e.g. "Sunn O)))") causes the wrapper's outer closing parenthesis to be omitted.
 */
const sanitizeAlbumName = (albumName, notableArtists) => {
    if (typeof albumName !== 'string')
        return '';
    let cleaned = albumName
        .replace(/\[\s*\d+(?:\s*,\s*\d+)*\s*\]/g, '')
        .replace(/\(\s*\d+(?:\s*,\s*\d+)*\s*\)/g, '')
        .replace(/\[\s*(?:cite|citation)[^\]]*\]/gi, '')
        .replace(/""/g, '')
        .trim();
    if (!cleaned)
        return '';
    // 1. Contextual pass: generic check for any artist in notableArtists whose name ends with
    // closing parentheses or contains parentheses where the attribution wrapper '(' was left unclosed.
    if (Array.isArray(notableArtists) && notableArtists.length > 0) {
        for (const rawArtist of notableArtists) {
            if (typeof rawArtist !== 'string' || !rawArtist.trim())
                continue;
            const artist = rawArtist.trim();
            // If the album title ends with `(${artist}` (i.e. an opening '(' followed by the exact artist string,
            // missing the outer closing ')' that wraps the attribution—such as "Flight of the Behemoth (Sunn O)))"),
            // append ')' so it becomes "Flight of the Behemoth (Sunn O))))".
            const escapedArtist = artist.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const unclosedWrapperRegex = new RegExp(`\\(\\s*${escapedArtist}\\s*$`);
            if (unclosedWrapperRegex.test(cleaned)) {
                cleaned = `${cleaned})`;
                break;
            }
        }
    }
    // 2. Direct-hit fall-through for parenthesized entities even without notableArtists context
    // e.g. "(Sunn O)))" at end of string without matching outer closing paren
    if (/\(\s*Sunn O\){3}\s*$/i.test(cleaned)) {
        cleaned = `${cleaned})`;
    }
    // 3. General parenthesis-balancing guard:
    // If openCount > closeCount, append closing parentheses until balanced
    const openCount = (cleaned.match(/\(/g) || []).length;
    const closeCount = (cleaned.match(/\)/g) || []).length;
    if (openCount > closeCount) {
        cleaned = `${cleaned}${')'.repeat(openCount - closeCount)}`;
    }
    return cleaned.trim();
};
exports.sanitizeAlbumName = sanitizeAlbumName;
/**
 * Sanitizes Deep Cut biography and summary text:
 * - Strips raw codeblock wrappers (```json ... ```)
 * - Extracts summary text if wrapped in unparsed JSON ({ "summary": "..." })
 * - Filters out Chain-of-Thought search reasoning preambles
 * - Converts raw escaped newlines (\n) to actual newlines
 * - Strips citation brackets and footnote markers ([1], (1), [cite: 20]) while consuming trailing space
 * - Unpacks clumped single-bullet trait lists into individual bullet lines with capitalized bullet items
 * - Fixes leading space and enforces proper capitalization on bullet lead-in lines (e.g. "Key stylistic traits include:")
 */
const sanitizeBioText = (rawText) => {
    if (!rawText || typeof rawText !== 'string')
        return '';
    let text = rawText.trim();
    const match = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
    if (match && match[1]) {
        text = match[1].trim();
    }
    else {
        text = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    }
    if (text.startsWith('{') || text.startsWith('[')) {
        const summaryMatch = text.match(/["'](?:summary|bio|description|text)["']\s*:\s*["']([\s\S]*?)(?=["']\s*(?:,\s*["'](?:imageUrl|members|details|discography|tourInfo|recommendationReason|nodes|links|group|id|type)["']|\s*\}|\s*$))/i);
        if (summaryMatch && summaryMatch[1]) {
            text = summaryMatch[1].replace(/\\"/g, '"').replace(/\\\\/g, '\\').trim();
        }
    }
    let prevText;
    do {
        prevText = text;
        text = text.replace(/^(?:I have confirmed|I will manually check|I will check|I need to check|I need to get|To answer your request|For the YouTube video|Here is the JSON|Here are the details|Here is the information|Note: Some details|Based on the search)[^.\n]*[.\n]+\s*/ig, '').trim();
    } while (text !== prevText && text.length > 0);
    text = text.replace(/\\n/g, '\n');
    // Strip citations while consuming trailing whitespace so "[1] word" becomes "word" instead of " word"
    text = text.replace(/\[\s*\d+(?:\s*,\s*\d+)*\s*\][ \t]*/g, '')
        .replace(/\(\s*\d+(?:\s*,\s*\d+)*\s*\)[ \t]*/g, '')
        .replace(/\[\s*(?:cite|citation)[^\]]*\][ \t]*/gi, '')
        .replace(/""/g, '');
    // 1. Capitalize list lead-in lines and clean leading spaces on internal lines
    // Fixes lines starting with " key stylistic elements include:", " key elements of their sound include:", etc.
    text = text.replace(/(^|\n)[ \t]*(key (?:stylistic|elements|traits|sonic|characteristics|attributes|achievements|label attributes)\b[^\n]*:)/gi, (m, prefix, leadIn) => {
        const capitalized = leadIn.charAt(0).toUpperCase() + leadIn.slice(1);
        return `${prefix}${capitalized}`;
    });
    // Clean any remaining leading spaces on lines before non-bullet prose
    text = text.replace(/(^|\n)[ \t]+([^•*\-\s])/g, '$1$2');
    // 2. Clumped Single-Bullet Unpacker:
    // Detects: * **Key Characteristics**: Blistering breakdowns, sample-heavy glitch textures, erratic mathcore tempo shifts, and oppressive atmosphere.
    // Unpacks into individual capitalized bullets
    text = text.replace(/(?:^|\n)[ \t]*[•*-][ \t]*(?:\*\*)?(?:Key Characteristics|Key Traits|Key Elements|Stylistic Traits)(?:\*\*)?:?[ \t]*([^\n]+)/i, (m, rawTraits) => {
        const cleanTraits = rawTraits
            .replace(/\band\s+/gi, '')
            .split(/[,;]/)
            .map((t) => t.trim().replace(/\.$/, ''))
            .filter((t) => t.length > 2);
        if (cleanTraits.length >= 2) {
            const formattedBullets = cleanTraits
                .map((t) => {
                const capitalized = t.charAt(0).toUpperCase() + t.slice(1);
                return `* ${capitalized}`;
            })
                .join('\n');
            return `\n\nKey stylistic traits include:\n${formattedBullets}`;
        }
        return m;
    });
    return text.trim();
};
exports.sanitizeBioText = sanitizeBioText;
const fetchNodeDetailsBackend = async (node, graphData, seedArtists, originHint, usageCollector) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
        throw new Error("GEMINI_API_KEY is not defined in environment secrets.");
    }
    const ai = new genai_1.GoogleGenAI({
        apiKey,
        httpOptions: { timeout: 300000 } // 5 minutes
    });
    const currentModel = exports.GEMINI_FLASH_MODEL;
    const isLabelNode = String(node.type || '').toLowerCase() === 'label';
    const contextNodes = (0, exports.resolveSceneContextNodes)(node, graphData);
    const currentDate = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
    let searchArtistName = (0, isoCountries_1.stripCountrySlug)(node.id);
    if (node.label && node.label !== node.id) {
        searchArtistName = node.label;
    }
    const structuredHints = typeof originHint === 'string'
        ? { originHint }
        : (originHint || {});
    if (isLabelNode && structuredHints.rawLabelName && structuredHints.rawLabelName.trim()) {
        searchArtistName = structuredHints.rawLabelName.trim();
    }
    const resolvedCountryIso = !isLabelNode
        ? (0, isoCountries_1.resolveCanonicalNodeCountryIso)({
            entityId: node.id,
            displayName: searchArtistName,
            explicitIso: structuredHints.countryIso,
            originHint: structuredHints.originHint || node.origin || null,
        })
        : null;
    const resolvedOriginHint = (structuredHints.originHint && structuredHints.originHint !== 'Unknown' ? structuredHints.originHint : null) ||
        (node.origin && node.origin !== 'Unknown' ? node.origin : null) ||
        (resolvedCountryIso ? isoCountries_1.ISO_TO_COUNTRY_NAME[resolvedCountryIso] : null);
    const labelConnectedArtists = Array.isArray(structuredHints.connectedArtists)
        ? structuredHints.connectedArtists.map((a) => String(a || '').trim()).filter(Boolean)
        : [];
    const labelConnectedGenres = Array.isArray(structuredHints.connectedGenres)
        ? structuredHints.connectedGenres.map((g) => String(g || '').trim()).filter(Boolean)
        : (structuredHints.genreHint ? [structuredHints.genreHint] : []);
    const identityLockBlock = (0, exports.buildHydrationIdentityLockBlock)(searchArtistName, node.type, {
        originHint: resolvedOriginHint,
        countryIso: resolvedCountryIso,
        genreHint: structuredHints.genreHint || node.genre || null,
        connectedArtists: isLabelNode ? labelConnectedArtists : undefined,
        connectedGenres: isLabelNode ? labelConnectedGenres : undefined,
        rawLabelName: isLabelNode ? (structuredHints.rawLabelName || searchArtistName) : undefined,
    });
    let basePrompt = exports.FETCH_NODE_DETAILS_PROMPT_TEMPLATE
        .replace('{{nodeIdentifier}}', () => searchArtistName)
        .replace('{{nodeType}}', () => node.type)
        .replace('{{contextNodes}}', () => contextNodes)
        .replace(/{{currentDate}}/g, () => currentDate);
    if (identityLockBlock) {
        basePrompt = basePrompt.replace(/{{#if originHint}}[\s\S]*?{{\/if}}/g, () => identityLockBlock);
    }
    else {
        basePrompt = basePrompt.replace(/{{#if originHint}}[\s\S]*?{{\/if}}/g, '');
    }
    let prompt = basePrompt;
    let details = null;
    let attempts = 0;
    const MAX_ATTEMPTS = 3;
    let lastResponse = null;
    while (attempts < MAX_ATTEMPTS && !details) {
        try {
            const response = await Promise.race([
                ai.models.generateContent({
                    model: currentModel,
                    contents: prompt,
                    config: {
                        systemInstruction: "You are a late-night record curator — the kind of person who pulls an obscure 7\" from a crate at 2am and traces exactly why it matters. Your tone is knowledgeable, vivid, and deeply immersed in musical history and counterculture scenes. Return detailed, factual, and scene-accurate profile information for the given musical entity matching the schema. No markdown formatting outside strings. NEGATIVE CONSTRAINT: NEVER use em-dashes (—) or long hyphens for dramatic effect or clause separation. Use standard editorial punctuation.",
                        thinkingConfig: { thinkingLevel: genai_1.ThinkingLevel.LOW },
                        responseMimeType: "application/json",
                        responseSchema: (0, exports.getNodeDetailsSchema)(node.type)
                    }
                }),
                new Promise((_, reject) => setTimeout(() => reject(new Error('AbortError: Timeout exceeded')), 55000))
            ]);
            lastResponse = response;
            if (usageCollector && response.usageMetadata) {
                usageCollector.push(currentModel, {
                    promptTokenCount: response.usageMetadata.promptTokenCount || 0,
                    candidatesTokenCount: response.usageMetadata.candidatesTokenCount || 0,
                    totalTokenCount: response.usageMetadata.totalTokenCount || 0,
                });
            }
            const jsonText = response.text?.trim();
            if (!jsonText) {
                throw new Error("The AI returned an empty response for details.");
            }
            const cleanedJsonText = (0, exports.extractCleanJsonString)(jsonText);
            let parsedCandidate = null;
            try {
                parsedCandidate = JSON.parse(cleanedJsonText);
            }
            catch (parseError) {
                const repaired = repairJson(cleanedJsonText);
                try {
                    parsedCandidate = JSON.parse(repaired);
                }
                catch (repairError) {
                    throw new Error("Invalid data format from details service (JSON parse & repair failed; prose fallback forbidden under Rule 40).");
                }
            }
            const candidateBio = (0, exports.sanitizeBioText)(parsedCandidate?.summary || parsedCandidate?.bio || "");
            const candidateReason = String(parsedCandidate?.recommendationReason || '').trim();
            const hasValidDiscography = isLabelNode || Array.isArray(parsedCandidate?.discography);
            if (!candidateBio ||
                candidateBio.length <= 50 ||
                !candidateReason ||
                candidateReason.toLowerCase().includes('synthesised from live cultural archives') ||
                !hasValidDiscography) {
                throw new Error(`Invalid data format from details service: incomplete structured payload for ${node.id} ` +
                    `(bioLen=${candidateBio.length}, hasReason=${!!candidateReason}, discographyLen=${Array.isArray(parsedCandidate?.discography) ? parsedCandidate.discography.length : 0}).`);
            }
            // Gate A — Origin-Suffix Parity Retry Escalation ([Rule 8], [Rule 40]):
            // Reject foreign homonyms (e.g. US band returned for a -th Thai artist) and escalate corrective feedback on retry.
            if (!isLabelNode && resolvedCountryIso) {
                const candidateOrigin = String(parsedCandidate?.details?.origin || parsedCandidate?.origin || '').trim();
                if (!(0, isoCountries_1.doesOriginMatchExpectedIso)(candidateOrigin, resolvedCountryIso)) {
                    const expectedCountryLabel = isoCountries_1.ISO_TO_COUNTRY_NAME[resolvedCountryIso] || resolvedCountryIso.toUpperCase();
                    prompt = `${basePrompt}\n\nCRITICAL RETRY CORRECTION: Your previous output returned a foreign homonym from "${candidateOrigin || 'Unknown'}". That is the WRONG artist! You MUST hydrate ONLY "${searchArtistName}" from ${resolvedOriginHint || expectedCountryLabel} (ISO: ${resolvedCountryIso.toUpperCase()}). Set details.origin to their authentic 'City, Country' in ${expectedCountryLabel} (or '${expectedCountryLabel}' alone if no specific hometown city is established; never guess a city or use a founder's or member's name) and include ONLY releases by the ${expectedCountryLabel} artist (or [] if uncertain).`;
                    throw new Error(`Origin mismatch for ${node.id}: expected ${expectedCountryLabel} (${resolvedCountryIso}), got "${candidateOrigin}".`);
                }
            }
            // Label Gate A: Scene-Coherence Retry Escalation
            if (isLabelNode && (labelConnectedArtists.length > 0 || labelConnectedGenres.length > 0)) {
                if (!(0, exports.doesLabelProfileMatchSceneContext)(parsedCandidate, labelConnectedArtists, labelConnectedGenres)) {
                    const candidateGenre = String(parsedCandidate?.details?.genre || '').trim();
                    const candidateNotable = Array.isArray(parsedCandidate?.details?.notableArtists)
                        ? parsedCandidate.details.notableArtists.slice(0, 4).join(', ')
                        : '';
                    prompt = `${basePrompt}\n\nCRITICAL RETRY CORRECTION: Your previous output returned a homonym record label (genre: "${candidateGenre || 'Unknown'}", notableArtists: [${candidateNotable}]) that does NOT match this scene. That is the WRONG label! You MUST hydrate ONLY the record label "${searchArtistName}" connected to artist(s) [${labelConnectedArtists.join(', ')}] in genre(s) [${labelConnectedGenres.join(', ')}]. Do NOT return an unrelated electronic/ambient or out-of-genre homonym imprint.`;
                    throw new Error(`Label homonym mismatch for ${node.id}: got genre "${candidateGenre || 'Unknown'}" outside scene genres [${labelConnectedGenres.join(', ')}].`);
                }
            }
            details = parsedCandidate;
        }
        catch (error) {
            attempts++;
            console.warn(`[Curation Backend] fetchNodeDetailsBackend attempt ${attempts} failed for ${node.id}: ${error.message}`);
            if (error.message.includes('AbortError')) {
                return null; // Strict 12s timeout fallback
            }
            if (attempts >= MAX_ATTEMPTS) {
                throw new Error(`fetchNodeDetailsBackend failed after ${MAX_ATTEMPTS} attempts: ${error.message}`);
            }
            await new Promise(resolve => setTimeout(resolve, 1500));
        }
    }
    const sanitizeString = (str) => {
        if (typeof str !== 'string')
            return "";
        return str.replace(/\[\s*\d+(?:\s*,\s*\d+)*\s*\]/g, '')
            .replace(/\(\s*\d+(?:\s*,\s*\d+)*\s*\)/g, '')
            .replace(/\[\s*(?:cite|citation)[^\]]*\]/gi, '')
            .replace(/""/g, '')
            .trim();
    };
    const sanitisedLinks = (details.links || []).map((l) => ({
        ...l,
        url: (l.url && typeof l.url === 'string' && l.url.trim().startsWith('http'))
            ? l.url.trim()
            : null
    }));
    const rawMembers = Array.isArray(details.members) ? details.members.map(sanitizeString) : [];
    const hydratedDetails = {
        ...details,
        summary: (0, exports.sanitizeBioText)(details.summary || "No summary available (AI response was truncated)."),
        details: (() => {
            const d = details.details || {};
            const sanitizeMetaField = (val) => {
                if (!val)
                    return "";
                const t = val.trim().toLowerCase();
                if (t === "unknown" || t === "n/a" || t === "none" || t === "not available")
                    return "";
                return sanitizeString(val);
            };
            const rawOriginField = sanitizeMetaField(d.origin);
            const originCheck = (0, originGeoVerifier_1.verifyOriginCityMatchesCountry)(rawOriginField, rawMembers, sanitizeString(d.artist) || searchArtistName, resolvedCountryIso);
            if (originCheck.wasStripped) {
                console.warn(`[OriginGeoVerifier] Stripped unverified origin city for "${sanitizeString(d.artist) || searchArtistName}": "${rawOriginField}" -> "${originCheck.sanitizedOrigin}" (reason: ${originCheck.reason || 'unverified'}${originCheck.detectedCountries.length > 0 ? `, city_found_in=${originCheck.detectedCountries.join(',')}` : ''})`);
            }
            const sanitizedNotable = (0, exports.sanitizeNotableArtists)(d.notableArtists, rawMembers, searchArtistName);
            const sanitizedNotableNotes = (0, exports.sanitizeNotableArtistNotes)(d.notableArtistNotes, sanitizedNotable);
            const cleanedDetails = {
                ...d,
                genre: sanitizeMetaField(d.genre),
                origin: originCheck.sanitizedOrigin,
                founded: sanitizeString(d.founded),
                notableArtists: sanitizedNotable
            };
            if (sanitizedNotableNotes) {
                cleanedDetails.notableArtistNotes = sanitizedNotableNotes;
            }
            else {
                delete cleanedDetails.notableArtistNotes;
            }
            if (isLabelNode) {
                delete cleanedDetails.style;
                delete cleanedDetails.labels;
            }
            else {
                cleanedDetails.style = sanitizeMetaField(d.style);
                const rawLabels = Array.isArray(d.labels) ? d.labels : [];
                const PLACEHOLDER_LABELS = new Set([
                    'unknown', 'n/a', 'none', 'not available', 'unsigned',
                    'independent', 'self-released', 'self released', 'diy',
                ]);
                const seenLabelSlugs = new Set();
                const cleanedLabels = [];
                for (const item of rawLabels) {
                    if (typeof item !== 'string')
                        continue;
                    const sanitizedItem = sanitizeString(item).trim();
                    if (!sanitizedItem || PLACEHOLDER_LABELS.has(sanitizedItem.toLowerCase()))
                        continue;
                    const display = (0, labelNormalization_1.cleanCanonicalLabelDisplayName)(sanitizedItem);
                    const slug = (0, labelNormalization_1.normalizeCanonicalLabelId)(display || sanitizedItem);
                    if (!display || !slug || PLACEHOLDER_LABELS.has(slug) || seenLabelSlugs.has(slug))
                        continue;
                    seenLabelSlugs.add(slug);
                    cleanedLabels.push(display);
                    if (cleanedLabels.length >= 3)
                        break;
                }
                if (cleanedLabels.length > 0) {
                    cleanedDetails.labels = cleanedLabels;
                }
                else {
                    delete cleanedDetails.labels;
                }
            }
            return cleanedDetails;
        })(),
        links: sanitisedLinks,
        discography: (details.discography || []).map((album) => ({
            albumName: (0, exports.sanitizeAlbumName)(album?.albumName, details.details?.notableArtists),
            releaseYear: sanitizeString(album?.releaseYear)
        })),
        ...(isLabelNode
            ? {}
            : {
                essentialAlbums: (() => {
                    if (!Array.isArray(details.essentialAlbums))
                        return [];
                    const seen = new Set();
                    const cleaned = [];
                    for (const rawTitle of details.essentialAlbums) {
                        if (typeof rawTitle !== 'string')
                            continue;
                        const title = (0, exports.sanitizeAlbumName)(rawTitle, details.details?.notableArtists);
                        const key = title.toLowerCase().trim();
                        if (!title || seen.has(key))
                            continue;
                        seen.add(key);
                        cleaned.push(title);
                        if (cleaned.length >= 3)
                            break;
                    }
                    return cleaned;
                })()
            }),
        members: rawMembers,
        recommendationReason: sanitizeString(details.recommendationReason || ""),
        youtubeVideoId: (0, exports.extractValidYoutubeId)(details.youtubeVideoId),
        imageUrl: isLabelNode ? null : "",
        youtubeSearchQuery: typeof details.youtubeSearchQuery === 'string' && details.youtubeSearchQuery.trim().length > 0
            ? sanitizeString(details.youtubeSearchQuery.trim())
            : `${details.details?.artist || details.artist || ''} ${details.details?.genre || details.genre || ''} official music video`.trim(),
    };
    if (!hydratedDetails.details)
        hydratedDetails.details = {};
    if (isLabelNode) {
        delete hydratedDetails.sonicDna;
        delete hydratedDetails.essentialAlbums;
        delete hydratedDetails.memberSlugs;
        delete hydratedDetails.producers;
        delete hydratedDetails.producerSlugs;
        const labelCanonicalForOntology = (0, exports.normalizeLabelId)(hydratedDetails.details.artist || searchArtistName || node.id);
        const labelOntology = (0, ontology_1.sanitizeLabelOntology)(hydratedDetails.details.parentLabel, details.founders, labelCanonicalForOntology);
        hydratedDetails.details.parentLabel = labelOntology.parentLabel;
        hydratedDetails.details.parentLabelSlug = labelOntology.parentLabelSlug;
        hydratedDetails.founders = labelOntology.founders;
        hydratedDetails.founderSlugs = labelOntology.founderSlugs;
    }
    else {
        const cleanedSonicDna = (0, gravity_1.sanitizeSonicDna)(details.sonicDna);
        if (cleanedSonicDna) {
            hydratedDetails.sonicDna = cleanedSonicDna;
        }
        else {
            delete hydratedDetails.sonicDna;
        }
        const artistDisplayForOntology = sanitizeString(hydratedDetails.details.artist || searchArtistName);
        hydratedDetails.memberSlugs = (0, ontology_1.derivePersonSlugs)(rawMembers, artistDisplayForOntology);
        const producerOntology = (0, ontology_1.sanitizeProducersList)(details.producers, artistDisplayForOntology);
        hydratedDetails.producers = producerOntology.producers;
        hydratedDetails.producerSlugs = producerOntology.producerSlugs;
        delete hydratedDetails.founders;
        delete hydratedDetails.founderSlugs;
        delete hydratedDetails.details.parentLabel;
        delete hydratedDetails.details.parentLabelSlug;
    }
    const groundingChunks = lastResponse?.candidates?.[0]?.groundingMetadata?.groundingChunks;
    if (groundingChunks && Array.isArray(groundingChunks)) {
        const uniqueLinks = new Map();
        groundingChunks.forEach((chunk) => {
            if (chunk.web) {
                uniqueLinks.set(chunk.web.uri, {
                    title: chunk.web.title || 'Source',
                    url: chunk.web.uri
                });
            }
        });
        hydratedDetails.groundingLinks = Array.from(uniqueLinks.values());
    }
    return hydratedDetails;
};
exports.fetchNodeDetailsBackend = fetchNodeDetailsBackend;
const scrapeVideoIdBackend = async (artistName, artistId) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey)
        return null;
    const ai = new genai_1.GoogleGenAI({
        apiKey,
        httpOptions: { timeout: 300000 } // 5 minutes
    });
    const currentModel = exports.GEMINI_FLASH_MODEL;
    const prompt = `What is the best official 11-character YouTube video ID for '${artistName}'?
Return ONLY the 11-character video ID as a plain string. Do not include any JSON, quotes, explanations, markdown, or other text. If you are not highly confident, return "null".`;
    try {
        const response = await Promise.race([
            ai.models.generateContent({
                model: currentModel,
                contents: prompt,
                config: {
                    thinkingConfig: { thinkingLevel: genai_1.ThinkingLevel.MINIMAL },
                    maxOutputTokens: 200,
                }
            }),
            new Promise((_, reject) => setTimeout(() => reject(new Error('AbortError: Timeout exceeded')), 12000))
        ]);
        const text = response.text?.trim();
        if (!text)
            return null;
        const id = (0, exports.extractValidYoutubeId)(text);
        return id || null;
    }
    catch (err) {
        if (err.message && err.message.includes('AbortError')) {
            console.warn(`[scrapeVideoIdBackend] 12s timeout exceeded for ${artistName}. Returning null.`);
            return null;
        }
        console.error(`[scrapeVideoIdBackend] Scrape failed for ${artistName}:`, err);
        return null;
    }
};
exports.scrapeVideoIdBackend = scrapeVideoIdBackend;
const checkVideoPlayability = async (videoId) => {
    if (!videoId || videoId.length !== 11)
        return false;
    try {
        const url = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`;
        const controller = new AbortController();
        const id = setTimeout(() => controller.abort(), 5000);
        const res = await fetch(url, { method: 'HEAD', signal: controller.signal });
        clearTimeout(id);
        return res.status === 200;
    }
    catch (err) {
        console.error(`[Playability Check] Failed for ${videoId}:`, err);
        return true;
    }
};
exports.checkVideoPlayability = checkVideoPlayability;
// Helper: Tokenizes and checks exact whole-word boundary
const containsWord = (source, token) => {
    if (!source || !token)
        return false;
    const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`\\b${escaped}\\b`, 'i').test(source);
};
// Normalized 21-category Apple/iTunes top-level genres & compound crossover matrix
const GENRE_TAXONOMY = {
    'metal': [
        'metal', 'heavy metal', 'death metal', 'black metal', 'doom metal',
        'deathcore', 'metalcore', 'mathcore', 'grindcore', 'cybergrind',
        'powerviolence', 'sludge', 'crust', 'thrash', 'groove metal', 'nu metal',
        'extreme metal', 'industrial metal', 'progressive metal', 'post metal', 'blackgaze',
        'folk metal', 'symphonic metal', 'power metal', 'speed metal', 'rap metal', 'djent'
    ],
    'punk': [
        'punk', 'hardcore punk', 'post hardcore', 'emo', 'midwest emo',
        'skate punk', 'pop punk', 'crust punk', 'd beat', 'anarcho punk', 'street punk',
        'grindcore', 'powerviolence', 'screamo', 'skramz', 'emoviolence', 'melodic hardcore',
        'straight edge', 'youth crew', 'post punk', 'riot grrrl', 'queercore', 'psychobilly',
        'ska punk', 'folk punk', 'dance punk', 'synth punk', 'digital hardcore', 'new york hardcore', 'nyhc'
    ],
    'rock': [
        'rock', 'alternative', 'alternative rock', 'indie', 'indie rock', 'grunge', 'post rock',
        'garage rock', 'psychedelic', 'psychedelic rock', 'noise rock', 'hard rock', 'space rock',
        'classic rock', 'arena rock', 'soft rock', 'southern rock', 'heartland rock', 'glam rock',
        'progressive rock', 'art rock', 'blues rock', 'folk rock', 'country rock', 'jazz rock',
        'electronic rock', 'electro rock', 'synth rock', 'industrial rock', 'rap rock',
        'emo', 'midwest emo', 'screamo', 'skramz', 'emoviolence', 'post hardcore', 'hardcore punk',
        'pop punk', 'skate punk', 'melodic hardcore', 'shoegaze', 'math rock', 'post punk',
        'dream pop', 'twee', 'twee pop', 'c86', 'jangle pop', 'noise pop', 'power pop',
        'chamber pop', 'baroque pop', 'bedroom pop', 'mod revival', 'neo psychedelia', 'psychedelia',
        'slowcore', 'britpop', 'new wave', 'no wave', 'darkwave', 'coldwave',
        'goth', 'gothic', 'industrial', 'krautrock', 'stoner', 'sludge', 'doom', 'thrash',
        'crust', 'powerviolence', 'metalcore', 'deathcore', 'mathcore', 'post metal', 'blackgaze',
        'riot grrrl', 'queercore', 'psychobilly', 'digital hardcore', 'new york hardcore', 'nyhc',
        // Umbrella bridge: iTunes frequently tags extreme metal/punk as generic 'Rock'
        'grindcore', 'punk', 'metal', 'straight edge', 'youth crew'
    ],
    'alternative': [
        'alternative', 'alternative rock', 'indie', 'indie rock', 'indie pop', 'grunge',
        'post punk', 'new wave', 'no wave', 'shoegaze', 'dream pop', 'twee', 'twee pop', 'c86',
        'jangle pop', 'noise pop', 'power pop', 'chamber pop', 'baroque pop', 'bedroom pop',
        'mod revival', 'neo psychedelia', 'psychedelia', 'slowcore', 'britpop',
        'emo', 'midwest emo', 'post hardcore', 'math rock', 'noise rock', 'goth', 'darkwave',
        'industrial', 'art rock', 'krautrock', 'post rock', 'college rock'
    ],
    'hip hop rap': [
        'hip hop', 'rap', 'boom bap', 'g funk', 'trap', 'drill', 'crunk', 'grime',
        'lo fi hip hop', 'east coast', 'west coast', 'hardcore rap', 'hardcore hip hop',
        'gangsta rap', 'conscious hip hop', 'jazz rap', 'country rap', 'rap rock', 'rap metal',
        'trip hop', 'cloud rap', 'phonk', 'turntablism'
    ],
    'electronic': [
        'electronic', 'dance', 'techno', 'house', 'trance', 'dubstep', 'edm', 'electronica',
        'idm', 'drum and bass', 'jungle', 'ambient', 'synthwave', 'happy hardcore',
        'breakbeat hardcore', 'uk hardcore', 'hardcore techno', 'hardcore house',
        'oldskool hardcore', 'gabber', 'hardstyle', 'rave', 'breakbeat', 'bouncy techno',
        'freeform', 'big beat', 'uk garage', '2 step', 'two step', 'electro', 'downtempo',
        'breakcore', 'speedcore', 'darkcore', 'chillwave', 'vaporwave', 'hauntology',
        'dungeon synth', 'synth pop', 'synthpop', 'electropop', 'electronic rock',
        'electro rock', 'synth rock', 'industrial rock', 'industrial metal', 'digital hardcore',
        'trip hop', 'acid house', 'acid techno', 'progressive house', 'progressive trance',
        'deep house', 'tech house', 'minimal techno', 'detroit techno', 'psytrance', 'chiptune',
        'footwork', 'juke'
    ],
    'r b soul': [
        'rnb', 'r b', 'r b soul', 'soul', 'funk', 'motown', 'neo soul',
        'contemporary r b', 'quiet storm', 'new jack swing', 'acid jazz', 'soul punk'
    ],
    'pop': [
        'pop', 'synthpop', 'synth pop', 'electropop', 'k pop', 'j pop', 'c pop',
        'indie pop', 'dream pop', 'britpop', 'new wave', 'hyperpop', 'chamber pop',
        'baroque pop', 'pop rock', 'pop punk', 'teen pop', 'power pop', 'europop', 'dance pop'
    ],
    'country': [
        'country', 'bluegrass', 'americana', 'alt country', 'alternative country',
        'outlaw country', 'honky tonk', 'country rock', 'country pop', 'country rap', 'western'
    ],
    'classical': [
        'classical', 'opera', 'chamber', 'chamber music', 'symphony', 'orchestral',
        'baroque', 'romantic', 'minimalism', 'choral', 'modern classical', 'neoclassical', 'avant garde'
    ],
    'jazz': [
        'jazz', 'bebop', 'hard bop', 'swing', 'jazz fusion', 'free jazz', 'cool jazz',
        'modal jazz', 'smooth jazz', 'acid jazz', 'jazz rap', 'jazz rock', 'nu jazz', 'bossa nova'
    ],
    'blues': [
        'blues', 'delta blues', 'chicago blues', 'electric blues', 'country blues',
        'blues rock', 'acoustic blues', 'piedmont blues'
    ],
    'folk': [
        'folk', 'indie folk', 'freak folk', 'neofolk', 'chamber folk', 'traditional folk',
        'celtic', 'appalachian', 'folk rock', 'folk punk', 'folk metal', 'anti folk'
    ],
    'singer songwriter': [
        'singer songwriter', 'acoustic', 'troubadour', 'folk pop', 'contemporary folk'
    ],
    'reggae': [
        'reggae', 'dub', 'roots reggae', 'dancehall', 'rocksteady', 'ska', 'ska punk', 'lovers rock'
    ],
    'latin': [
        'latin', 'salsa', 'bachata', 'reggaeton', 'bossa nova', 'cumbia', 'mariachi',
        'norteno', 'tango', 'urbano latino', 'rock en espanol', 'latin jazz', 'latin pop',
        'mpb', 'samba', 'merengue', 'tropical', 'regional mexican'
    ],
    'world': [
        'world', 'worldwide', 'afrobeat', 'afrobeats', 'afropop', 'highlife', 'flamenco',
        'fado', 'qawwali', 'gnawa', 'mbalax', 'koto', 'gamelan', 'enka', 'bhangra',
        'global', 'traditional'
    ],
    'soundtrack': [
        'soundtrack', 'film score', 'original score', 'score', 'video game music', 'anime', 'musical'
    ],
    'new age': [
        'new age', 'meditation', 'healing', 'relaxation', 'space music', 'dungeon synth'
    ]
};
// Compound phrases resolved longest-first so ambiguous shared modifiers ("hardcore", "pop", "jazz")
// claim their exact parent families before bare token extraction runs.
const COMPOUND_GENRE_PHRASES = [
    ['breakbeat hardcore', ['electronic']],
    ['happy hardcore', ['electronic']],
    ['hardcore techno', ['electronic']],
    ['hardcore house', ['electronic']],
    ['oldskool hardcore', ['electronic']],
    ['uk hardcore', ['electronic']],
    ['bouncy techno', ['electronic']],
    ['dungeon synth', ['electronic', 'new age']],
    ['hardcore hip hop', ['hip hop rap']],
    ['hardcore rap', ['hip hop rap']],
    ['digital hardcore', ['electronic', 'punk', 'rock']],
    ['new york hardcore', ['punk', 'rock']],
    ['nyhc', ['punk', 'rock']],
    ['straight edge hardcore', ['punk', 'rock']],
    ['youth crew hardcore', ['punk', 'rock']],
    ['hardcore punk', ['punk', 'rock']],
    ['post hardcore', ['punk', 'rock']],
    ['melodic hardcore', ['punk', 'rock']],
    ['electronic rock', ['electronic', 'rock']],
    ['electro rock', ['electronic', 'rock']],
    ['industrial metal', ['metal', 'rock', 'electronic']],
    ['industrial rock', ['rock', 'electronic']],
    ['synth rock', ['electronic', 'rock']],
    ['dance punk', ['electronic', 'punk', 'rock']],
    ['synth pop', ['electronic', 'pop']],
    ['synthpop', ['electronic', 'pop']],
    ['electropop', ['electronic', 'pop']],
    ['dance pop', ['electronic', 'pop']],
    ['shibuya kei', ['electronic', 'pop', 'alternative', 'rock']],
    ['folk metal', ['folk', 'metal', 'rock']],
    ['folk punk', ['folk', 'punk', 'rock']],
    ['folk rock', ['folk', 'rock']],
    ['country rock', ['country', 'rock']],
    ['country rap', ['country', 'hip hop rap']],
    ['blues rock', ['blues', 'rock']],
    ['jazz rap', ['jazz', 'hip hop rap']],
    ['jazz rock', ['jazz', 'rock']],
    ['acid jazz', ['jazz', 'r b soul']],
    ['trip hop', ['electronic', 'hip hop rap']],
    ['rap metal', ['hip hop rap', 'metal', 'rock']],
    ['rap rock', ['hip hop rap', 'rock']],
    ['pop punk', ['punk', 'rock', 'pop']],
    ['pop rock', ['pop', 'rock']],
    ['ska punk', ['punk', 'rock', 'reggae']],
    ['soul punk', ['punk', 'rock', 'r b soul']],
    ['dream pop', ['rock', 'alternative', 'pop']],
    ['dreampop', ['rock', 'alternative', 'pop']],
    ['indie pop', ['rock', 'alternative', 'pop']],
    ['indiepop', ['rock', 'alternative', 'pop']],
    ['twee pop', ['rock', 'alternative', 'pop']],
    ['jangle pop', ['rock', 'alternative', 'pop']],
    ['noise pop', ['rock', 'alternative', 'pop']],
    ['power pop', ['rock', 'alternative', 'pop']],
    ['chamber pop', ['rock', 'alternative', 'pop']],
    ['baroque pop', ['rock', 'alternative', 'pop']],
    ['psychedelic pop', ['rock', 'alternative', 'pop']],
    ['psych pop', ['rock', 'alternative', 'pop']],
    ['bedroom pop', ['rock', 'alternative', 'pop']],
    ['lo fi pop', ['rock', 'alternative', 'pop']],
    ['lofi pop', ['rock', 'alternative', 'pop']],
    ['garage pop', ['rock', 'alternative', 'pop']],
    ['fuzz pop', ['rock', 'alternative', 'pop']],
    ['sunshine pop', ['rock', 'alternative', 'pop']],
    ['alt pop', ['rock', 'alternative', 'pop']],
    ['altpop', ['rock', 'alternative', 'pop']],
    ['alternative pop', ['rock', 'alternative', 'pop']],
    ['hypnagogic pop', ['rock', 'alternative', 'pop', 'electronic']],
    ['sophisti pop', ['pop', 'alternative', 'rock']],
    ['art pop', ['pop', 'rock', 'alternative']],
    ['singer songwriter', ['singer songwriter']],
    ['drum and bass', ['electronic']],
    ['uk garage', ['electronic']],
    ['2 step', ['electronic']],
    ['two step', ['electronic']],
    ['hip hop', ['hip hop rap']],
    ['r b soul', ['r b soul']],
    ['new age', ['new age']]
];
const AMBIGUOUS_GENRE_MODIFIERS = new Set([
    'hardcore', 'acid', 'progressive', 'dark', 'post', 'neo', 'new', 'modern',
    'classic', 'contemporary', 'experimental', 'traditional', 'heavy', 'happy',
    'uk', 'british', 'american', 'underground', 'old', 'school', 'oldskool',
    'alt', 'alternative', 'indie', 'dream', 'ambient', 'music', 'musica', 'and'
]);
const ELECTRONIC_HARDCORE_CONTEXT_RE = /\b(rave|happy hardcore|breakbeat|techno|gabber|hardstyle|hardcore techno|electronic|dance|house|trance|club|dj|turntables?|turntable|12\s*-?\s*inch|white label|junglist|jungle|drum and bass|freeform|bouncy)\b/i;
const GENERIC_ALBUM_TITLES = new Set([
    'demo', 'demos', 'live', 'ep', 'single', 'greatest hits', 'the best of',
    'best of', 'singles', 'compilation', 'untitled', 'self titled', 'rarities',
    'b sides', 'anthology', 'remixes', 'acoustic', 'unplugged', 'split'
]);
const isGenericPlaceholderRelease = (title) => {
    const raw = String(title || '').trim();
    if (!raw)
        return true;
    const lower = raw.toLowerCase();
    if (GENERIC_ALBUM_TITLES.has(lower) || lower === 'promo')
        return true;
    const cleanedLower = ((0, exports.cleanCollectionTitle)(raw) || raw).toLowerCase().trim();
    if (GENERIC_ALBUM_TITLES.has(cleanedLower) || cleanedLower === 'promo')
        return true;
    if (/^(?:demo|demos|ep|single|live|promo)\s*\d{2,4}$/i.test(lower))
        return true;
    if (/^(?:demo|demos|ep|single|live|promo)\s*[-:#]?\s*(?:i{1,3}|[a-z]?|\d+)$/i.test(lower))
        return true;
    return false;
};
exports.isGenericPlaceholderRelease = isGenericPlaceholderRelease;
const ALBUM_STOPWORDS = new Set([
    'the', 'a', 'an', 'and', 'or', 'of', 'in', 'on', 'at', 'to', 'for', 'with', 'by', 'from',
    'vol', 'volume', 'part', 'pt', 'ep', 'lp', 'live', 'deluxe', 'edition', 'remaster', 'remastered',
    'version', 'bonus', 'track', 'tracks'
]);
const extractDistinctiveTokens = (title) => {
    return (title || '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter(word => word.length >= 3 && !ALBUM_STOPWORDS.has(word));
};
const normalizeAlbumTitle = (title) => {
    return (title || '')
        .toLowerCase()
        .replace(/\s*[\(\[][^\)\]]*[\)\]]/g, '') // Strips (Deluxe Edition), [Remastered], etc.
        .replace(/\s+-\s+(ep|single)$/i, '') // Strips " - EP", " - Single"
        .replace(/&/g, 'and')
        .replace(/[^a-z0-9]/g, '') // Strips punctuation and spaces
        .trim();
};
const hasQualifyingDescriptor = (title) => {
    return /\b(demo|demos|ep|live|single|session|sessions|split|tape)\b/i.test(title) ||
        /\([^\)]*(demo|ep|live|split|single)[^\)]*\)/i.test(title) ||
        /\[[^\]]*(demo|ep|live|split|single)[^\]]*\]/i.test(title);
};
const titlesMatchFuzzy = (itunesTitle, zceneTitle, itunesYear, zceneYear) => {
    const normItunes = normalizeAlbumTitle(itunesTitle);
    const normZcene = normalizeAlbumTitle(zceneTitle);
    if (!normItunes || !normZcene)
        return false;
    // 1. Exact normalized match
    if (normItunes === normZcene)
        return true;
    // Release year correlation checks
    const exactYearMatch = (itunesYear && zceneYear) ? itunesYear === zceneYear : false;
    const yearMatch = (itunesYear && zceneYear) ? Math.abs(itunesYear - zceneYear) <= 1 : false;
    // 1b. Exact normalized match with release year appended (e.g. "Demo" (2022) matching "Demo 2022")
    if (exactYearMatch && itunesYear && (normZcene + itunesYear === normItunes || normItunes + itunesYear === normZcene)) {
        return true;
    }
    // 2. Substring containment (minimum 8 characters, yearMatch required, and length ratio >= 0.70 to prevent spurious collisions)
    if (normItunes.length >= 8 && normZcene.length >= 8) {
        const lenRatio = Math.min(normItunes.length, normZcene.length) / Math.max(normItunes.length, normZcene.length);
        if (yearMatch && lenRatio >= 0.70) {
            if (normItunes.includes(normZcene) || normZcene.includes(normItunes))
                return true;
        }
    }
    // 3. Prefix match: minimum 10 chars, or 6 chars if supported by release year correlation
    const minPrefixLen = yearMatch ? 6 : 10;
    if (normItunes.length >= minPrefixLen && normZcene.length >= minPrefixLen) {
        const pLen = Math.min(normItunes.length, normZcene.length, 12);
        if (normItunes.slice(0, pLen) === normZcene.slice(0, pLen))
            return true;
    }
    // 4. Distinctive token overlap: strictly requires exact release-year match to prevent homonym album collisions
    const itunesTokens = extractDistinctiveTokens(itunesTitle);
    const zceneTokens = extractDistinctiveTokens(zceneTitle);
    const sharedTokens = itunesTokens.filter(t => zceneTokens.includes(t));
    if (exactYearMatch) {
        if (sharedTokens.length >= 2)
            return true;
        if (sharedTokens.length >= 1 && sharedTokens.some(t => t.length >= 6))
            return true;
    }
    return false;
};
const NON_LATIN_APPLE_GENRE_REPLACEMENTS = [
    // Strictly preserve bare Electronic "Hardcore" (Apple Genre ID 1050) across CJK storefronts
    [/ハードコア/g, ' hardcore '],
    [/하드코어/g, ' hardcore '],
    // Rock / Alternative / Punk / Metal / Indie / Pop
    [/オルタナティブ|얼터너티브|另类音乐|另類音樂|อัลเทอร์เนทีฟ/g, ' alternative '],
    [/パンク|펑크|朋克|พังก์/g, ' punk '],
    [/ヘヴィメタル|メタル|메탈|헤비메탈|金属|金屬|เมทัล/g, ' metal '],
    [/インディー|인디|独立音乐|獨立音樂|อินดี้/g, ' indie '],
    [/ロック|록|摇滚|搖滾|ร็อก/g, ' rock '],
    // CJK C-Pop compounds MUST precede the generic 流行 -> ' pop ' rule below
    [/粤语流行|国语流行/g, ' c pop '],
    [/J-Pop|K-Pop|ポップ|팝|流行|ป๊อป/gi, ' pop '],
    // Localized geographic catch-all umbrellas (Bucket A)
    [/ワールド|월드|世界音乐|世界音樂/g, ' worldwide '],
    [/ブラジル/g, ' brazilian '],
    [/アフリカ/g, ' african '],
    [/インド/g, ' indian '],
    [/ラテン/g, ' latin '],
    // Hostile & Non-Umbrella Families (Hip-Hop/Rap, Electronic/Dance, Classical, Jazz, Children, Comedy, Enka, Anime/Soundtrack)
    [/ヒップホップ|ラップ|힙합|랩|嘻哈|说唱|說唱|ฮิปฮอป/g, ' hip hop rap '],
    [/エレクトロニック|エレクトロニカ|ダンス|일렉트로닉|댄스|电子|電子|舞曲|อิเล็กทรอนิกส์/g, ' electronic dance '],
    [/クラシック|클래식|古典|คลาสสิก/g, ' classical '],
    [/ジャズ|재즈|爵士|แจ๊ส/g, ' jazz '],
    [/カントリー|컨트리|乡村|鄉村/g, ' country '],
    [/キッズ|ファミリー|어린이|儿童|兒童/g, ' children '],
    [/コメディ|코미디|喜剧|喜劇/g, ' comedy '],
    [/演歌/g, ' enka '],
    [/サウンドトラック|アニメ|사운드트랙|原声|原聲/g, ' soundtrack '],
];
const LOCALIZED_LATIN_APPLE_GENRE_REPLACEMENTS = [
    // Nordic / German / Dutch compound rock, punk, indie & metal tokens (e.g. SE "Hårdrock" -> "hardrock" -> "hard rock")
    [/\bhardrock\b/g, 'hard rock'],
    [/\bpunkrock\b/g, 'punk rock'],
    [/\bindierock\b/g, 'indie rock'],
    [/\bpoprock\b/g, 'pop rock'],
    [/\bfolkrock\b/g, 'folk rock'],
    [/\bbluesrock\b/g, 'blues rock'],
    [/\bkrautrock\b/g, 'krautrock'],
    [/\bdeutschrock\b/g, 'rock'],
    [/\bsvensk\s+rock\b/g, 'rock'],
    // European localized "Alternative" (SE/NO/DK/DE "Alternativ", FR "Alternatif", ES/IT/PT "Alternativa" / "Alternativo" / "Musica alternativa")
    [/\bmusica\s+alternativa\b/g, 'alternative'],
    [/\brock\s+y\s+alternativo\b/g, 'rock alternative'],
    [/\b(?:alternativ|alternatif|alternativa|alternativo)\b/g, 'alternative'],
    // European localized "Electronic" (DE "Elektronisch", FR "Electronique", ES/IT "Electronica", PT/BR "Eletronica", SE "Elektronisk")
    [/\bmusique\s+electronique\b/g, 'electronic'],
    [/\b(?:elektronisch|elektronisk|electronique|eletronica)\b/g, 'electronic'],
    // European localized Hostile Genres (Classical, Children, Comedy, Holiday, Christian, Soundtrack)
    [/\b(?:klassisk|klassik|classique|clasica|classica)\b/g, 'classical'],
    [/\b(?:barnmusik|barnemusikk|kindermusik|musique\s+pour\s+enfants|musica\s+infantil)\b/g, 'children'],
    [/\b(?:komedi|komodie|humour|comedia)\b/g, 'comedy'],
    [/\b(?:julmusik|weihnachtsmusik|noel|navidad)\b/g, 'holiday'],
    [/\b(?:kristen|christlich|chretien|cristiana|religioso)\b/g, 'christian'],
    [/\b(?:filmmusik|bande\s+originale|banda\s+sonora|colonna\s+sonora|trilha\s+sonora)\b/g, 'soundtrack'],
    // Bucket A: Localized geographic / national catch-all umbrellas (exact-match guarded in isCatalogCorroboratedNonHostileGenre)
    [/\b(?:musique\s+du\s+monde|weltmusik|varldsmusik|verdensmusikk|musica\s+del\s+mundo|musica\s+do\s+mundo|musica\s+del\s+mondo|wereldmuziek)\b/g, 'worldwide'],
    [/\b(?:musique\s+bresilienne|brasileira|bresilienne|brasilianisch|brasilena|brasiliana)\b/g, 'brazilian'],
    [/\b(?:musique\s+africaine|africaine|afrikanisch|africana)\b/g, 'african'],
    [/\b(?:musique\s+indienne|indienne|indisch|musica\s+india|indiana)\b/g, 'indian'],
    [/\b(?:musique\s+arabe|arabe|arabisch)\b/g, 'arabic'],
    [/\b(?:musique\s+chinoise|chinoise|chinesisch)\b/g, 'chinese'],
    [/\b(?:musica\s+latina|latina)\b/g, 'latin'],
    // Bucket B: Regional Pop umbrellas (route strictly through 'pop', never universal geographic umbrellas)
    [/\b(?:variete\s+francaise|pop\s+francaise|franzosischer\s+pop)\b/g, 'french pop'],
    [/\b(?:deutschpop|deutscher\s+pop)\b/g, 'german pop'],
    [/\b(?:cantopop|mandopop)\b/g, 'c pop'],
    // Bucket C: Specific regional Latin style (stays inside GENRE_TAXONOMY.latin only)
    [/\bmusica\s+mexicana\b/g, 'regional mexican'],
];
const normalizeGenreText = (g) => {
    let text = String(g || '');
    if (!text)
        return '';
    for (const [pattern, replacement] of NON_LATIN_APPLE_GENRE_REPLACEMENTS) {
        text = text.replace(pattern, replacement);
    }
    text = text
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/ø/g, 'o')
        .replace(/æ/g, 'ae')
        .replace(/ß/g, 'ss')
        .replace(/œ/g, 'oe')
        .replace(/[^a-z0-9 ]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    if (!text)
        return '';
    for (const [pattern, replacement] of LOCALIZED_LATIN_APPLE_GENRE_REPLACEMENTS) {
        text = text.replace(pattern, replacement);
    }
    return text.replace(/\s+/g, ' ').trim();
};
exports.normalizeGenreText = normalizeGenreText;
const APPLE_ELECTRONIC_HARDCORE_ZCENE_TERMS = [
    'gabber', 'happy hardcore', 'hardcore techno', 'uk hardcore', 'hardstyle', 'rave',
    'electronic', 'dance', 'techno', 'edm', 'drum and bass', 'jungle', 'trance', 'house',
    'breakbeat', 'breakbeat hardcore', 'electronica', 'idm', 'dubstep', 'bouncy techno',
    'freeform', 'oldskool hardcore', 'hardcore house', 'breakcore', 'speedcore'
];
const NON_ELECTRONIC_HARDCORE_EXCLUDE_TERMS = [
    'punk', 'post hardcore', 'hardcore punk', 'melodic hardcore', 'youth crew', 'straight edge',
    'new york hardcore', 'nyhc', 'metalcore', 'deathcore', 'mathcore', 'grindcore', 'powerviolence',
    'metal', 'rock', 'emo', 'screamo', 'skramz', 'emoviolence', 'shoegaze', 'math rock',
    'post punk', 'pop punk', 'skate punk', 'alternative', 'indie', 'rap', 'hip hop', 'hardcore rap'
];
const HOSTILE_APPLE_GENRE_TOKENS = [
    'hip hop', 'rap', 'afrobeats', 'country', 'bluegrass', 'americana',
    'christian', 'gospel', 'inspirational', 'classical', 'opera',
    'new age', 'meditation', 'fitness', 'workout', 'children', 'lullabies',
    'comedy', 'spoken word', 'podcast', 'audiobook', 'holiday', 'christmas',
    'soundtrack', 'musical', 'easy listening', 'lounge', 'reggaeton', 'salsa',
    'bachata', 'enka', 'bollywood', 'karaoke', 'tribute'
];
const CATALOG_CORROBORATED_APPLE_UMBRELLA_TOKENS = [
    'rock', 'alternative', 'punk', 'indie', 'metal', 'pop', 'grunge', 'new wave'
];
const CATALOG_CORROBORATED_APPLE_ELECTRONIC_TOKENS = [
    'electronic', 'dance'
];
exports.CATALOG_CORROBORATED_APPLE_GEOGRAPHIC_UMBRELLAS = new Set([
    'worldwide', 'world', 'brazilian', 'african', 'indian', 'arabic', 'chinese', 'latin', 'mpb',
]);
const CATALOG_CORROBORATED_APPLE_REGIONAL_POP_UMBRELLAS = new Set([
    'french pop', 'german pop', 'c pop',
]);
const INCOMPATIBLE_NON_UMBRELLA_ZCENE_GENRE_TOKENS = [
    'hip hop', 'rap', 'boom bap', 'g funk', 'trap', 'drill', 'crunk', 'grime', 'afrobeats',
    'classical', 'opera', 'chamber', 'symphony', 'orchestral',
    'country', 'bluegrass', 'americana',
    'jazz', 'bebop', 'swing', 'free jazz',
    'electronic', 'dance', 'electronica', 'idm', 'techno', 'house', 'trance', 'dubstep', 'edm',
    'drum and bass', 'jungle', 'breakbeat', 'breakbeat hardcore', 'gabber', 'happy hardcore',
    'hardcore techno', 'uk hardcore', 'hardstyle', 'rave', 'bouncy techno', 'freeform',
    'ambient', 'dungeon synth', 'hauntology',
    'rnb', 'r b', 'soul', 'funk', 'motown', 'neo soul',
    'christian', 'gospel', 'new age', 'meditation', 'children', 'comedy', 'spoken word',
    'reggaeton', 'salsa', 'bachata', 'enka', 'bollywood'
];
const ZCENE_UMBRELLA_CROSSOVER_TOKENS = [
    'rock', 'alternative', 'punk', 'indie', 'metal', 'pop', 'grunge', 'new wave',
    'no wave', 'darkwave', 'coldwave', 'emo', 'screamo', 'skramz', 'emoviolence',
    'hardcore punk', 'post hardcore', 'melodic hardcore', 'youth crew', 'straight edge',
    'new york hardcore', 'nyhc', 'metalcore', 'deathcore', 'mathcore', 'grindcore', 'powerviolence',
    'thrash', 'crust', 'sludge', 'doom', 'stoner', 'shoegaze', 'blackgaze', 'slowcore',
    'britpop', 'synthpop', 'synth pop', 'electropop', 'shibuya kei', 'art pop', 'krautrock', 'goth', 'gothic',
    'industrial', 'garage', 'psychedelic', 'ska', 'psychobilly', 'riot grrrl', 'queercore',
    'sasscore', 'orgcore', 'electronic rock', 'electro rock', 'dance punk', 'synth rock'
];
/**
 * Resolves normalized genre text into canonical top-level families using a longest-first
 * compound table so compound genres ("Happy Hardcore", "Breakbeat Hardcore", "Hardcore Rap",
 * "Folk Metal", "Country Rock", "Jazz Rap") claim their exact families before bare tokens run.
 */
const resolveGenreFamilies = (genreNorm, summaryNorm = '') => {
    const families = new Set();
    if (!genreNorm)
        return { families, maskedText: '' };
    let residual = ` ${genreNorm} `;
    for (const [phrase, mappedFamilies] of COMPOUND_GENRE_PHRASES) {
        const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = new RegExp(`\\b${escaped}\\b`, 'gi');
        if (re.test(residual)) {
            for (const fam of mappedFamilies)
                families.add(fam);
            residual = residual.replace(re, ' ');
        }
    }
    residual = residual.replace(/\s+/g, ' ').trim();
    if (residual) {
        for (const [familyKey, subgenres] of Object.entries(GENRE_TAXONOMY)) {
            if (subgenres.some((token) => containsWord(residual, token))) {
                families.add(familyKey);
            }
        }
        if (containsWord(residual, 'hardcore')) {
            const hasGuitarExclude = NON_ELECTRONIC_HARDCORE_EXCLUDE_TERMS.some((t) => containsWord(genreNorm, t) || (summaryNorm ? containsWord(summaryNorm, t) : false));
            const hasElecSignal = ELECTRONIC_HARDCORE_CONTEXT_RE.test(genreNorm) ||
                (summaryNorm ? ELECTRONIC_HARDCORE_CONTEXT_RE.test(summaryNorm) : false);
            if (hasElecSignal && !hasGuitarExclude) {
                families.add('electronic');
            }
            else {
                families.add('punk');
                families.add('rock');
            }
        }
        if (families.size === 0) {
            if (/(?:synth|wave|techno|house|trance|dubstep|step|beat|core|rave|tronica)/i.test(residual) && !/(?:metalcore|deathcore|mathcore|grindcore|hardcore|punk|rock|sasscore|orgcore|emoviolence)/i.test(residual)) {
                families.add('electronic');
            }
            else if (/(?:metal|grind|djent)/i.test(residual)) {
                families.add('metal');
                families.add('rock');
            }
            else if (/punk/i.test(residual)) {
                families.add('punk');
                families.add('rock');
            }
            else if (/(?:rock|gaze)/i.test(residual)) {
                families.add('rock');
            }
            else if (/(?:hip|rap)/i.test(residual)) {
                families.add('hip hop rap');
            }
            else if (/(?:jazz|bop)/i.test(residual)) {
                families.add('jazz');
            }
            else if (/folk/i.test(residual)) {
                families.add('folk');
            }
            else if (/blues/i.test(residual)) {
                families.add('blues');
            }
            else if (/(?:soul|funk)/i.test(residual)) {
                families.add('r b soul');
            }
            else if (/pop/i.test(residual)) {
                families.add('pop');
            }
        }
    }
    return { families, maskedText: residual };
};
exports.resolveGenreFamilies = resolveGenreFamilies;
/**
 * V47.14 / V49: Mutual Non-Hostility Catalog-Corroborated Genre Guard.
 * Allows Rock/Alt/Punk/Indie/Metal/Pop Apple umbrella buckets for guitar-oriented & unlisted editorial subgenres,
 * and Electronic/Dance Apple umbrella buckets for electronic/unlisted subgenres (e.g. Dungeon Synth, Hauntology),
 * while strictly blocking cross-family pollution, hostile Apple buckets, and bare Apple Electronic "Hardcore" (ID 1050).
 */
const isCatalogCorroboratedNonHostileGenre = (itunesGenreRaw, zceneGenreRaw) => {
    const itunesGenre = (0, exports.normalizeGenreText)(itunesGenreRaw);
    if (!itunesGenre || itunesGenre === 'undefined')
        return false;
    if ((0, exports.isAppleElectronicHardcoreGenre)(itunesGenre))
        return false;
    if (HOSTILE_APPLE_GENRE_TOKENS.some((token) => containsWord(itunesGenre, token))) {
        return false;
    }
    const isAppleUmbrella = CATALOG_CORROBORATED_APPLE_UMBRELLA_TOKENS.some((token) => containsWord(itunesGenre, token));
    const isAppleElectronicUmbrella = CATALOG_CORROBORATED_APPLE_ELECTRONIC_TOKENS.some((token) => containsWord(itunesGenre, token));
    const isAppleGeographicUmbrella = exports.CATALOG_CORROBORATED_APPLE_GEOGRAPHIC_UMBRELLAS.has(itunesGenre);
    if (!isAppleUmbrella && !isAppleElectronicUmbrella && !isAppleGeographicUmbrella)
        return false;
    if (zceneGenreRaw !== undefined) {
        const zceneGenre = (0, exports.normalizeGenreText)(zceneGenreRaw);
        if (!zceneGenre || zceneGenre === 'unknown')
            return false;
        if (isAppleGeographicUmbrella) {
            return true;
        }
        const { families: zceneFamilies } = (0, exports.resolveGenreFamilies)(zceneGenre);
        if (CATALOG_CORROBORATED_APPLE_REGIONAL_POP_UMBRELLAS.has(itunesGenre)) {
            if (zceneFamilies.has('pop'))
                return true;
            if (zceneFamilies.has('metal') ||
                zceneFamilies.has('punk') ||
                zceneFamilies.has('hip hop rap') ||
                zceneFamilies.has('jazz') ||
                zceneFamilies.has('country') ||
                zceneFamilies.has('classical') ||
                zceneFamilies.has('electronic')) {
                return false;
            }
            return zceneFamilies.has('alternative') || zceneFamilies.has('rock');
        }
        if (isAppleElectronicUmbrella && !isAppleUmbrella) {
            if (zceneFamilies.has('electronic'))
                return true;
            const hasGuitarOrIncompatible = NON_ELECTRONIC_HARDCORE_EXCLUDE_TERMS.some((t) => containsWord(zceneGenre, t)) ||
                ZCENE_UMBRELLA_CROSSOVER_TOKENS.some((t) => containsWord(zceneGenre, t)) ||
                zceneFamilies.has('punk') ||
                zceneFamilies.has('metal') ||
                zceneFamilies.has('rock') ||
                zceneFamilies.has('hip hop rap') ||
                zceneFamilies.has('classical') ||
                zceneFamilies.has('country') ||
                zceneFamilies.has('jazz');
            const hasElecCrossover = containsWord(zceneGenre, 'electronic') ||
                containsWord(zceneGenre, 'dance') ||
                containsWord(zceneGenre, 'synth') ||
                containsWord(zceneGenre, 'industrial');
            if (hasGuitarOrIncompatible && !hasElecCrossover) {
                return false;
            }
            return zceneFamilies.size === 0 || hasElecCrossover;
        }
        const hasIncompatibleFamily = INCOMPATIBLE_NON_UMBRELLA_ZCENE_GENRE_TOKENS.some((token) => containsWord(zceneGenre, token));
        if (hasIncompatibleFamily) {
            const hasUmbrellaCrossover = ZCENE_UMBRELLA_CROSSOVER_TOKENS.some((token) => containsWord(zceneGenre, token));
            if (!hasUmbrellaCrossover) {
                return false;
            }
        }
    }
    return true;
};
exports.isCatalogCorroboratedNonHostileGenre = isCatalogCorroboratedNonHostileGenre;
/**
 * Apple Music / iTunes Genre ID 1050 ("Hardcore") is exclusively a Dance/Electronic/Gabber subgenre.
 * Hardcore Punk, Post-Hardcore, Melodic Hardcore, Youth Crew, and Metalcore bands are tagged by Apple
 * as "Punk", "Rock", "Alternative", or "Metal": never bare "Hardcore".
 */
const isAppleElectronicHardcoreGenre = (itunesGenreRaw) => {
    return (0, exports.normalizeGenreText)(itunesGenreRaw) === 'hardcore';
};
exports.isAppleElectronicHardcoreGenre = isAppleElectronicHardcoreGenre;
const matchesAppleElectronicHardcore = (zceneGenreNorm, summaryNorm = '') => {
    if (!zceneGenreNorm)
        return false;
    if (NON_ELECTRONIC_HARDCORE_EXCLUDE_TERMS.some(term => containsWord(zceneGenreNorm, term))) {
        return false;
    }
    if (APPLE_ELECTRONIC_HARDCORE_ZCENE_TERMS.some(term => containsWord(zceneGenreNorm, term))) {
        return true;
    }
    // Bare "Hardcore" with clear rave/DJ/electronic signals in summary (and no rock/punk/metal summary excludes)
    if (containsWord(zceneGenreNorm, 'hardcore') && summaryNorm) {
        const summaryHasGuitarExclude = NON_ELECTRONIC_HARDCORE_EXCLUDE_TERMS.some(term => containsWord(summaryNorm, term));
        if (!summaryHasGuitarExclude && ELECTRONIC_HARDCORE_CONTEXT_RE.test(summaryNorm)) {
            return true;
        }
    }
    return false;
};
const computeNonModifierKeywordIntersection = (itunesMasked, zceneMasked) => {
    const extractSpecificWords = (text) => text
        .split(' ')
        .filter((w) => w.length > 2 && !AMBIGUOUS_GENRE_MODIFIERS.has(w));
    const zWords = extractSpecificWords(zceneMasked);
    const iWords = extractSpecificWords(itunesMasked);
    return (zWords.some((w) => containsWord(itunesMasked, w)) ||
        iWords.some((w) => containsWord(zceneMasked, w)));
};
const evaluateGenreMatch = (itunesGenreRaw, zceneGenreRaw, summaryRaw) => {
    const itunesGenre = (0, exports.normalizeGenreText)(itunesGenreRaw);
    const zceneGenre = (0, exports.normalizeGenreText)(zceneGenreRaw);
    if (!itunesGenre)
        return false;
    const summaryNorm = summaryRaw ? (0, exports.normalizeGenreText)(summaryRaw) : '';
    // V47.9: Apple bare "Hardcore" is strictly Electronic/Dance/Gabber (never Punk/Metal/Rock/Rap)
    if ((0, exports.isAppleElectronicHardcoreGenre)(itunesGenre)) {
        return matchesAppleElectronicHardcore(zceneGenre, summaryNorm);
    }
    const itunesResolved = (0, exports.resolveGenreFamilies)(itunesGenre);
    const zceneResolved = (0, exports.resolveGenreFamilies)(zceneGenre, summaryNorm);
    // 1. Core non-ambiguous keyword intersection using masked whole-word boundaries
    if (itunesGenre === zceneGenre ||
        computeNonModifierKeywordIntersection(itunesResolved.maskedText || itunesGenre, zceneResolved.maskedText || zceneGenre)) {
        return true;
    }
    // 2. Compound-first Taxonomy family intersection
    for (const fam of itunesResolved.families) {
        if (zceneResolved.families.has(fam)) {
            return true;
        }
    }
    // 3. Summary fallback ONLY when zceneGenre did not resolve to a disjoint known family
    // (protects Happy Hardcore / Breakbeat Hardcore from leaking into Metal / Rock via generic bio prose)
    if (summaryNorm && zceneResolved.families.size === 0) {
        const itunesSpecificWords = itunesGenre.split(' ').filter((w) => w.length > 2 && !AMBIGUOUS_GENRE_MODIFIERS.has(w));
        if (itunesSpecificWords.some((w) => containsWord(summaryNorm, w))) {
            return true;
        }
        const summaryResolved = (0, exports.resolveGenreFamilies)(summaryNorm);
        for (const fam of itunesResolved.families) {
            if (summaryResolved.families.has(fam))
                return true;
        }
    }
    return false;
};
exports.evaluateGenreMatch = evaluateGenreMatch;
const evaluateGenreDistanceScore = (itunesGenreRaw, zceneGenreRaw, summaryRaw) => {
    const itunesGenre = (0, exports.normalizeGenreText)(itunesGenreRaw);
    const zceneGenre = (0, exports.normalizeGenreText)(zceneGenreRaw);
    if (!itunesGenre)
        return 0;
    const summaryNorm = summaryRaw ? (0, exports.normalizeGenreText)(summaryRaw) : '';
    // V47.9: Apple bare "Hardcore" is strictly Electronic/Dance/Gabber (never Punk/Metal/Rock/Rap)
    if ((0, exports.isAppleElectronicHardcoreGenre)(itunesGenre)) {
        if (!matchesAppleElectronicHardcore(zceneGenre, summaryNorm))
            return 0;
        const isDirectGabberHardcore = ['gabber', 'happy hardcore', 'hardcore techno', 'uk hardcore', 'hardstyle', 'rave', 'breakbeat hardcore']
            .some(term => containsWord(zceneGenre, term));
        return isDirectGabberHardcore ? 10 : 8;
    }
    // 1. Direct equality
    if (itunesGenre === zceneGenre)
        return 10;
    const itunesResolved = (0, exports.resolveGenreFamilies)(itunesGenre);
    const zceneResolved = (0, exports.resolveGenreFamilies)(zceneGenre, summaryNorm);
    // 2. Direct non-ambiguous keyword intersection (e.g. "hardcore punk" contains "punk")
    if (computeNonModifierKeywordIntersection(itunesResolved.maskedText || itunesGenre, zceneResolved.maskedText || zceneGenre)) {
        return 8;
    }
    // 3. Compound-first Taxonomy family intersection (bridge)
    for (const fam of itunesResolved.families) {
        if (zceneResolved.families.has(fam)) {
            return 3;
        }
    }
    // 4. Summary fallback ONLY for unresolved/unlisted Zcene micro-genres
    if (summaryNorm && zceneResolved.families.size === 0) {
        const itunesSpecificWords = itunesGenre.split(' ').filter((w) => w.length > 2 && !AMBIGUOUS_GENRE_MODIFIERS.has(w));
        if (itunesSpecificWords.some((w) => containsWord(summaryNorm, w))) {
            return 2;
        }
        const summaryResolved = (0, exports.resolveGenreFamilies)(summaryNorm);
        for (const fam of itunesResolved.families) {
            if (summaryResolved.families.has(fam))
                return 2;
        }
    }
    return 0;
};
exports.evaluateGenreDistanceScore = evaluateGenreDistanceScore;
const splitMultiGenreTokens = (rawGenre) => {
    if (Array.isArray(rawGenre)) {
        return rawGenre.flatMap((g) => splitMultiGenreTokens(g));
    }
    return String(rawGenre || '')
        .split(/[,/|;&]+/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0 && s.toLowerCase() !== 'unknown');
};
/**
 * Verifies whether a hydrated or cached record label profile aligns with the scene's
 * connected artists (via notableArtists or discography release attributions) or scene genres
 * (via 21-family evaluateGenreMatch over comma/slash-split multi-genre lists).
 * Fails open only when neither connectedArtists nor connectedGenres is present.
 */
const doesLabelProfileMatchSceneContext = (labelDetails, connectedArtists = [], connectedGenres = []) => {
    if (!labelDetails || typeof labelDetails !== 'object')
        return false;
    const artists = (Array.isArray(connectedArtists) ? connectedArtists : [])
        .map((a) => (0, isoCountries_1.stripCountrySlug)(String(a || '')).trim())
        .filter(Boolean);
    const sceneGenreTokens = splitMultiGenreTokens(connectedGenres);
    if (artists.length === 0 && sceneGenreTokens.length === 0) {
        return true;
    }
    // Signal A: Connected scene artist appears in notableArtists or structured discography titles
    if (artists.length > 0) {
        const notableArtists = Array.isArray(labelDetails?.details?.notableArtists)
            ? labelDetails.details.notableArtists
            : [];
        for (const rawNotable of notableArtists) {
            const notable = String(rawNotable || '').trim();
            if (!notable)
                continue;
            if (artists.some((a) => (0, exports.artistNamesMatchWithOptionalThe)(notable, a, { normalizeConjunctions: true }))) {
                return true;
            }
        }
        const discogItems = Array.isArray(labelDetails?.discography) ? labelDetails.discography : [];
        for (const item of discogItems) {
            const albumTitle = String(item?.albumName || '').trim();
            if (!albumTitle)
                continue;
            for (const artist of artists) {
                const cleanNorm = (0, exports.normalizeScraperArtistName)(artist);
                if (!cleanNorm)
                    continue;
                // Match parenthetical "(Artist)", prefix "Artist - Album", or exact normalized title
                const parenMatch = albumTitle.match(/\(([^)]+)\)\s*$/);
                if (parenMatch && (0, exports.artistNamesMatchWithOptionalThe)(parenMatch[1], artist, { normalizeConjunctions: true })) {
                    return true;
                }
                const dashParts = albumTitle.split(/\s+-\s+/);
                if (dashParts.length >= 2 && (0, exports.artistNamesMatchWithOptionalThe)(dashParts[0], artist, { normalizeConjunctions: true })) {
                    return true;
                }
                if ((0, exports.artistNamesMatchWithOptionalThe)(albumTitle, artist, { normalizeConjunctions: true })) {
                    return true;
                }
            }
        }
    }
    // Signal B: Multi-genre taxonomy overlap against connected scene genres
    if (sceneGenreTokens.length === 0) {
        return true;
    }
    const labelGenreTokens = splitMultiGenreTokens(labelDetails?.details?.genre ?? labelDetails?.genre);
    if (labelGenreTokens.length === 0) {
        return false;
    }
    return labelGenreTokens.some((lg) => sceneGenreTokens.some((sg) => (0, exports.evaluateGenreMatch)(lg, sg, '') || (0, exports.evaluateGenreMatch)(sg, lg, '')));
};
exports.doesLabelProfileMatchSceneContext = doesLabelProfileMatchSceneContext;
/**
 * Checks whether two record label profiles share at least one compatible genre family
 * so Step 6 never overwrites an existing Tier 1 /labels/{slug} doc with an unrelated homonym.
 */
const areLabelProfilesGenreCompatible = (profileA, profileB) => {
    const genresA = splitMultiGenreTokens(profileA?.details?.genre ?? profileA?.genre);
    const genresB = splitMultiGenreTokens(profileB?.details?.genre ?? profileB?.genre);
    if (genresA.length === 0 || genresB.length === 0)
        return true;
    return genresA.some((ga) => genresB.some((gb) => (0, exports.evaluateGenreMatch)(ga, gb, '') || (0, exports.evaluateGenreMatch)(gb, ga, '')));
};
exports.areLabelProfilesGenreCompatible = areLabelProfilesGenreCompatible;
const SOUNDTRACK_ALBUM_RE = /\b(original motion picture soundtrack|motion picture soundtrack|original soundtrack|original score|film score|soundtrack|o\.?s\.?t\.?)\b/i;
const HOLIDAY_ALBUM_RE = /\b(christmas|x-?mas|holiday|yuletide|noel)\b/i;
const SECONDARY_RELEASE_RE = /\b(greatest hits|the best of|best of|anthology|compilation|rarities|b-sides|live at|live in|past live|unplugged|remixes|remix)\b|\(\s*(?:past\s+)?live(?:\b[^)]*)?\)|\[\s*(?:past\s+)?live(?:\b[^\]]*)?\]|\s+-\s+(?:single|live)\b|\(single\)/i;
const KARAOKE_TRIBUTE_BLOCK_RE = /\b(karaoke|tribute|in the style of|made famous by|cover version|lullaby renditions?|rockabye baby|8-bit|ringtone)\b/i;
const NON_MUSICAL_APPLE_GENRE_TOKENS = [
    'karaoke', 'tribute', 'comedy', 'spoken word', 'podcast', 'audiobook',
    'fitness', 'workout', 'children', 'lullabies'
];
exports.COMPILATION_COLLECTION_RE = /\b(discography|anthology|complete|collection|retrospective|singles)\b/i;
/**
 * Shared serializing pacer + single cooldown gate for iTunes Search/Lookup requests.
 * Enforces minimum dispatch spacing across concurrent artist hydrations and pauses the shared
 * queue when HTTP 403/429 rate limiting triggers so parallel retry storms never occur.
 */
const createItunesPacer = (options) => {
    const minIntervalMs = Math.max(0, options?.minIntervalMs ?? 3500);
    const cooldownMs = Math.max(0, options?.cooldownMs ?? 50_000);
    const maxCooldownRetries = Math.max(0, options?.maxCooldownRetries ?? 1);
    const deadlineMs = options?.deadlineMs;
    const sleepFn = options?.sleepFn ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    const nowFn = options?.nowFn ?? (() => Date.now());
    let queue = Promise.resolve();
    let nextSlotMs = 0;
    let cooldownUntilMs = 0;
    const isPastDeadline = (extraWaitMs = 0) => {
        if (deadlineMs === undefined)
            return false;
        return nowFn() + Math.max(0, extraWaitMs) >= deadlineMs;
    };
    const triggerCooldown = (waitMs = cooldownMs) => {
        const target = nowFn() + Math.max(0, waitMs);
        if (target > cooldownUntilMs) {
            cooldownUntilMs = target;
        }
    };
    const waitIfCoolingDown = async () => {
        const remaining = cooldownUntilMs - nowFn();
        if (remaining <= 0)
            return !isPastDeadline();
        if (isPastDeadline(remaining))
            return false;
        await sleepFn(remaining);
        return !isPastDeadline();
    };
    const markDispatch = () => {
        nextSlotMs = nowFn() + minIntervalMs;
    };
    const schedule = (fn, onSkip) => {
        const run = async () => {
            if (onSkip) {
                const skipped = onSkip();
                if (skipped !== undefined)
                    return skipped;
            }
            const now = nowFn();
            const targetTime = Math.max(nextSlotMs, cooldownUntilMs);
            const waitMs = targetTime - now;
            if (waitMs > 0) {
                if (isPastDeadline(waitMs)) {
                    if (onSkip) {
                        const deadlineSkipped = onSkip();
                        if (deadlineSkipped !== undefined)
                            return deadlineSkipped;
                    }
                    return await fn();
                }
                await sleepFn(waitMs);
            }
            if (onSkip) {
                const skippedAfterWait = onSkip();
                if (skippedAfterWait !== undefined)
                    return skippedAfterWait;
            }
            return await fn();
        };
        const chained = queue.then(run, run);
        queue = chained.then(() => undefined, () => undefined);
        return chained;
    };
    return {
        schedule,
        triggerCooldown,
        waitIfCoolingDown,
        markDispatch,
        isPastDeadline,
        now: nowFn,
        cooldownMs,
        maxCooldownRetries,
    };
};
exports.createItunesPacer = createItunesPacer;
/**
 * Shared rate-limit-resilient iTunes JSON fetch helper routed through ItunesPacer.
 * Uses a single shared cooldown pause on HTTP 403/429 and returns explicit rateLimited state
 * so upstream callers can short-circuit remaining tiers and duplicate storefront sweeps.
 */
const fetchItunesJsonWithRetryDetailed = async (url, timeoutMs = 4000, pacer, artistRateState) => {
    const effectivePacer = pacer || (0, exports.createItunesPacer)({ minIntervalMs: 0, cooldownMs: 1200, maxCooldownRetries: 1 });
    return effectivePacer.schedule(async () => {
        if (artistRateState?.rateLimited) {
            return { data: null, rateLimited: true };
        }
        if (artistRateState?.deadlineReached || effectivePacer.isPastDeadline()) {
            if (artistRateState)
                artistRateState.deadlineReached = true;
            return { data: null, rateLimited: false, deadlineReached: true };
        }
        if (artistRateState?.perArtistCapReached || artistRateState?.shouldTripPerArtistCap?.()) {
            if (artistRateState)
                artistRateState.perArtistCapReached = true;
            return { data: null, rateLimited: false, perArtistCapReached: true };
        }
        const maxAttempts = Math.max(1, effectivePacer.maxCooldownRetries + 1);
        for (let attempt = 0; attempt < maxAttempts; attempt++) {
            if (artistRateState?.rateLimited) {
                return { data: null, rateLimited: true };
            }
            if (artistRateState?.deadlineReached || effectivePacer.isPastDeadline()) {
                if (artistRateState)
                    artistRateState.deadlineReached = true;
                return { data: null, rateLimited: false, deadlineReached: true };
            }
            if (artistRateState?.perArtistCapReached || artistRateState?.shouldTripPerArtistCap?.()) {
                if (artistRateState)
                    artistRateState.perArtistCapReached = true;
                return { data: null, rateLimited: false, perArtistCapReached: true };
            }
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
            effectivePacer.markDispatch();
            try {
                const res = await fetch(url, { signal: controller.signal });
                if (res && res.ok) {
                    return { data: await res.json(), rateLimited: false, status: res.status };
                }
                const status = res?.status;
                if (status === 403 || status === 429) {
                    const retryAfterRaw = typeof res?.headers?.get === 'function' ? res.headers.get('retry-after') : null;
                    const retryAfterSec = retryAfterRaw ? Number(retryAfterRaw) : NaN;
                    const headerWaitMs = Number.isFinite(retryAfterSec) && retryAfterSec > 0 ? retryAfterSec * 1000 : 0;
                    const cooldownWaitMs = Math.min(65_000, Math.max(effectivePacer.cooldownMs, headerWaitMs));
                    effectivePacer.triggerCooldown(cooldownWaitMs);
                    if (attempt < maxAttempts - 1 && !effectivePacer.isPastDeadline(cooldownWaitMs)) {
                        console.warn(`[iTunes Fetch] HTTP ${status} on attempt ${attempt + 1}/${maxAttempts}. Pausing shared iTunes queue for ${cooldownWaitMs}ms...`);
                        const cooled = await effectivePacer.waitIfCoolingDown();
                        if (!cooled) {
                            if (artistRateState)
                                artistRateState.rateLimited = true;
                            return { data: null, rateLimited: true, status };
                        }
                        continue;
                    }
                    console.warn(`[iTunes Fetch] HTTP ${status} persisted or exceeded deadline. Short-circuiting remaining iTunes lookups.`);
                    if (artistRateState)
                        artistRateState.rateLimited = true;
                    return { data: null, rateLimited: true, status };
                }
                return { data: null, rateLimited: false, status };
            }
            catch {
                return { data: null, rateLimited: false };
            }
            finally {
                clearTimeout(timeoutId);
            }
        }
        return { data: null, rateLimited: false };
    }, () => {
        if (artistRateState?.rateLimited) {
            return { data: null, rateLimited: true };
        }
        if (artistRateState?.deadlineReached || effectivePacer.isPastDeadline()) {
            if (artistRateState)
                artistRateState.deadlineReached = true;
            return { data: null, rateLimited: false, deadlineReached: true };
        }
        if (artistRateState?.perArtistCapReached || artistRateState?.shouldTripPerArtistCap?.()) {
            if (artistRateState)
                artistRateState.perArtistCapReached = true;
            return { data: null, rateLimited: false, perArtistCapReached: true };
        }
        return undefined;
    });
};
exports.CURRENT_ITUNES_SCRAPE_VERSION = 4;
/**
 * Scraper-only artist name normalizer for iTunes identity verification (Rule 38).
 * Folds NFD diacritics (e.g. "Motörhead" -> "motorhead", "Hüsker Dü" -> "huskerdu", "Sigur Rós" -> "sigurros"),
 * symmetrically canonicalizes infix "&" (including tight "X&Y" / "Above&Beyond" and punctuated "B.B. & Q. Band" / "Sunn O))) & Boris")
 * and whitespace-bounded infix "+" ("Florence + the Machine", "Dan + Shay") to "and", folds strictly case-invariant
 * letter-flanked "!" -> "i" ("The Chesterf!elds" -> "thechesterfields", "P!nk" -> "pink") and run-aware letter-adjacent
 * "$" -> "s" ("Ke$ha" -> "kesha", "A$AP Rocky" -> "asaprocky", "Joey Bada$$" -> "joeybadass", "$uicideboy$" -> "suicideboys")
 * before stripping non-alphanumerics.
 * Preserves leading/trailing "&" ("&ME"), doubled "&&", prefix/suffix/tight "+" ("+44", "A+", "C++", "2+2", "A+B"),
 * trailing/standalone "!" ("Whaam!", "Biff Bang Pow!", "Panic! at the Disco", "!!!"), digit-adjacent/standalone "$" ("$100", "$$$"),
 * and symbol-only inputs ("+/-" -> ""). Strict equality only - never containment, never deletes conjunctions.
 */
const normalizeScraperArtistName = (name) => {
    const trimmed = String(name || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .toLowerCase();
    if (!trimmed || !/[a-z0-9]/.test(trimmed))
        return '';
    return trimmed
        .replace(/(?<=[a-z0-9][^\s&]*)\s*&\s*(?=[^\s&]*[a-z0-9])/g, ' and ')
        .replace(/(?<=[a-z0-9][^\s+]*)\s+\+\s+(?=[^\s+]*[a-z0-9])/g, ' and ')
        .replace(/(?<=[a-z])!(?=[a-z])/g, 'i')
        .replace(/(?<=[a-z])\$+|\$+(?=[a-z])/g, (m) => 's'.repeat(m.length))
        .replace(/[^a-z0-9]/g, '');
};
exports.normalizeScraperArtistName = normalizeScraperArtistName;
/**
 * V47.16: Bidirectional Leading "The " Artist Name Equivalence Helper.
 * Matches artist names across optional leading "The " (e.g. "Murder City Devils" <-> "The Murder City Devils")
 * while guarding against collapsing "The The" -> "The" and protecting single-word uncorroborated names
 * (e.g. "Band" vs "The Band", "Who" vs "The Who") when `requireMultiWordForOptionalThe` is enabled.
 * When `normalizeConjunctions` is true, delegates to `normalizeScraperArtistName` (infix &/+, NFD diacritics,
 * letter-flanked "!" -> "i", and run-aware letter-adjacent "$" -> "s") while keeping default strictness
 * untouched for `resolveVerifiedItunesArtistDisplayName` and Pillar C.3 slug parity.
 */
const artistNamesMatchWithOptionalThe = (a, b, options) => {
    const rawA = String(a || '').trim();
    const rawB = String(b || '').trim();
    if (!rawA || !rawB)
        return false;
    const norm = options?.normalizeConjunctions
        ? exports.normalizeScraperArtistName
        : (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
    const normA = norm(rawA);
    const normB = norm(rawB);
    if (!normA || !normB)
        return false;
    if (normA === normB)
        return true;
    const bareA = rawA.replace(/^the\s+/i, '').trim();
    const bareB = rawB.replace(/^the\s+/i, '').trim();
    const normBareA = norm(bareA);
    const normBareB = norm(bareB);
    if (!normBareA || normBareA !== normBareB)
        return false;
    if (normBareA.length < 3 || normBareA === 'the')
        return false;
    if (options?.requireMultiWordForOptionalThe) {
        const words = bareA.split(/[\s\-_]+/).filter(Boolean);
        if (words.length < 2 && normBareA.length < 8)
            return false;
    }
    return true;
};
exports.artistNamesMatchWithOptionalThe = artistNamesMatchWithOptionalThe;
const BACKING_BAND_FORBIDDEN_RE = /(?:\b(?:feat|ft)(?:\.|\b)|\b(?:featuring|with|vs\.?|versus|tribute|karaoke|cover(?:s|ed)?|made famous by|in the style of|soundalike|lullaby|lullabies|rockabye|8-bit|ringtone|remix(?:es|ed)?|performed by|presents|meets)\b)/i;
const BACKING_BAND_CONJUNCTION_SUFFIX_RE = /^(?:&|and|\+)\s+(?:(?:the|his|her|their)\s+)?[a-z0-9][a-z0-9'\-]*(?:\s+[a-z0-9][a-z0-9'\-]*){0,4}$/i;
const BACKING_BAND_ENSEMBLE_SUFFIX_RE = /^(?:group|band|experience|quartet|quintet|trio|sextet|septet|octet|orchestra|ensemble|collective|all[- ]?stars|combo|syndicate|project)$/i;
const BACKING_BAND_DEFINITE_SUFFIX_RE = /^(?:(?:&|and|\+)\s+(?:the|his|her|their)\s+|(?:group|band|experience|quartet|quintet|trio|sextet|septet|octet|orchestra|ensemble|collective|all[- ]?stars|combo|syndicate|project)$)/i;
const REISSUE_MARKER_RE = /\b(remaster(?:ed)?|deluxe|reissue|anniversary|expanded|edition|legacy)\b/i;
const extractNormalizedBackingBandSuffix = (candidateName, targetName) => {
    const rawCand = String(candidateName || '').trim();
    const rawTarget = String(targetName || '').trim();
    if (!rawCand || !rawTarget)
        return null;
    const fold = (s) => s
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
    const cand = fold(rawCand);
    const target = fold(rawTarget);
    if (!cand || !target)
        return null;
    if (cand === 'various artists')
        return null;
    if (/[,/;]/.test(cand))
        return null;
    if (KARAOKE_TRIBUTE_BLOCK_RE.test(cand) || BACKING_BAND_FORBIDDEN_RE.test(cand))
        return null;
    if (/[&+/]|\band\b/i.test(target))
        return null;
    if ((0, exports.normalizeScraperArtistName)(target).length < 4)
        return null;
    const bareCand = cand.replace(/^the\s+/, '').trim();
    const bareTarget = target.replace(/^the\s+/, '').trim();
    if (!bareTarget || (0, exports.normalizeScraperArtistName)(bareTarget).length < 4)
        return null;
    if (!bareCand.startsWith(`${bareTarget} `))
        return null;
    const suffix = bareCand.slice(bareTarget.length).trim();
    return suffix || null;
};
/**
 * Matches a solo frontman name against an official backing-band billing
 * (e.g. "Bob Marley" -> "Bob Marley & The Wailers", "Patti Smith" -> "Patti Smith Group")
 * while rejecting tributes, karaoke, features, multi-artist splits, short tokens, and
 * already-compound targets. Callers MUST still require catalog corroboration.
 */
const isFrontmanBackingBandMatch = (candidateName, targetName) => {
    const suffix = extractNormalizedBackingBandSuffix(candidateName, targetName);
    if (!suffix)
        return false;
    return BACKING_BAND_CONJUNCTION_SUFFIX_RE.test(suffix) || BACKING_BAND_ENSEMBLE_SUFFIX_RE.test(suffix);
};
exports.isFrontmanBackingBandMatch = isFrontmanBackingBandMatch;
const isDefiniteBackingBandMatch = (candidateName, targetName) => {
    const suffix = extractNormalizedBackingBandSuffix(candidateName, targetName);
    if (!suffix)
        return false;
    return BACKING_BAND_DEFINITE_SUFFIX_RE.test(suffix);
};
const hasYearOrReissueAlbumAnchor = (albums, matchedTitles, qualifyingAlbums) => {
    if (!Array.isArray(albums) || albums.length === 0 || matchedTitles.length === 0)
        return false;
    for (const matchedTitle of matchedTitles) {
        const qAlb = qualifyingAlbums.find((q) => q.raw === matchedTitle);
        if (!qAlb)
            continue;
        if (qAlb.year === undefined) {
            const anyNonTribute = albums.some((alb) => {
                const albTitle = String(alb?.collectionName || '');
                if (!albTitle || KARAOKE_TRIBUTE_BLOCK_RE.test(albTitle))
                    return false;
                const rawYr = alb?.releaseDate ? new Date(alb.releaseDate).getFullYear() : undefined;
                const albYear = rawYr && !isNaN(rawYr) ? rawYr : undefined;
                return titlesMatchFuzzy(albTitle, qAlb.raw, albYear, undefined);
            });
            if (anyNonTribute)
                return true;
            continue;
        }
        const anchored = albums.some((alb) => {
            const albTitle = String(alb?.collectionName || '');
            if (!albTitle || KARAOKE_TRIBUTE_BLOCK_RE.test(albTitle))
                return false;
            const rawYr = alb?.releaseDate ? new Date(alb.releaseDate).getFullYear() : undefined;
            const albYear = rawYr && !isNaN(rawYr) ? rawYr : undefined;
            if (!titlesMatchFuzzy(albTitle, qAlb.raw, albYear, qAlb.year))
                return false;
            return ((albYear !== undefined && Math.abs(albYear - qAlb.year) <= 2) ||
                REISSUE_MARKER_RE.test(albTitle));
        });
        if (anchored)
            return true;
    }
    return false;
};
/**
 * V47.17: Resolves the official Apple Music / iTunes display name from an ordered list of
 * verified candidate `artistName` strings (e.g. `[winner.artistName, ...albums.map(a => a.artistName), matchedTrackArtist]`).
 * Returns the first candidate that is non-empty, not `'Various Artists'`, and satisfies
 * `artistNamesMatchWithOptionalThe(candidate, searchArtistName)` (preventing `"Various Artists"` short-circuits,
 * multi-artist collaborations, or Tier 2 geographic suffix tags like `"Klear TH"` from polluting `details.artist`).
 */
const resolveVerifiedItunesArtistDisplayName = (itunesArtistNameCandidates, searchArtistName) => {
    const target = String(searchArtistName || '').trim();
    if (!target || !Array.isArray(itunesArtistNameCandidates))
        return null;
    for (const rawCandidate of itunesArtistNameCandidates) {
        const candidate = String(rawCandidate || '').trim();
        if (!candidate || candidate.toLowerCase() === 'various artists')
            continue;
        if ((0, exports.artistNamesMatchWithOptionalThe)(candidate, target)) {
            return candidate;
        }
    }
    return null;
};
exports.resolveVerifiedItunesArtistDisplayName = resolveVerifiedItunesArtistDisplayName;
/**
 * V47.18 (Pillar A — Front-Door iTunes Naming Authority):
 * Fast, $0.00, fail-open iTunes catalog artist-name check bounded by a strict wall-clock timeout (default 1500ms,
 * zero 403/429 backoff sleep). Resolves Apple Music's canonical capitalization, internal hyphens ("At the Drive-In"),
 * and official leading "The " ("The Murder City Devils") for unambiguous seeds at pre-flight.
 *
 * Guardrails:
 * 1. Regional storefront priority (&country=ISO for non-US origins before US fallback).
 * 2. Strict genre/taxonomy compatibility via evaluateGenreMatch.
 * 3. Pass 1 (Exact normalized name match) takes absolute priority over Pass 2 (optional leading "The "),
 *    guaranteeing non-"The " acts (e.g. "Supersuckers", "Deftones", "Pixies") never flip to a "The ..." variant.
 * 4. Fails open (returns null) on timeout, HTTP error, or underground/DIY artists absent from iTunes.
 */
const resolveItunesCanonicalArtistNameBackend = async (artistName, genre, origin, disambiguationSnippet, timeoutMs = 1500) => {
    const resolvedIso = origin ? (0, isoCountries_1.normalizeIsoCode)((0, exports.extractCountrySlug)(origin)) : null;
    let cleanName = (0, isoCountries_1.stripCountrySlug)(String(artistName || ''), resolvedIso || origin).trim();
    if (!cleanName)
        return null;
    if (cleanName.includes('-') && !cleanName.includes(' ')) {
        cleanName = (0, exports.titleCaseArtistId)(cleanName);
    }
    const normName = (s) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const targetNorm = normName(cleanName);
    if (targetNorm.length < 2)
        return null;
    const deadline = Date.now() + Math.max(250, timeoutMs);
    const fetchFrontDoorJson = async (url) => {
        const remainingMs = deadline - Date.now();
        if (remainingMs <= 100)
            return null;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), remainingMs);
        try {
            const res = await fetch(url, { signal: controller.signal });
            if (!res || !res.ok)
                return null;
            return await res.json();
        }
        catch {
            return null;
        }
        finally {
            clearTimeout(timer);
        }
    };
    const storefrontsToTry = resolvedIso && resolvedIso !== 'us' ? [resolvedIso.toUpperCase(), undefined] : [undefined];
    const hasLeadingThe = /^the\s+/i.test(cleanName);
    const bareWithoutThe = cleanName.replace(/^the\s+/i, '').trim();
    const articleVariantName = hasLeadingThe
        ? (normName(bareWithoutThe).length >= 3 && normName(bareWithoutThe) !== 'the' ? bareWithoutThe : null)
        : (targetNorm.length >= 3 ? `The ${cleanName}` : null);
    const canTryOptionalThe = Boolean(articleVariantName) &&
        (0, exports.artistNamesMatchWithOptionalThe)(articleVariantName, cleanName, {
            requireMultiWordForOptionalThe: true,
        });
    for (const storefront of storefrontsToTry) {
        if (deadline - Date.now() <= 100)
            break;
        const countryParam = storefront ? `&country=${encodeURIComponent(storefront)}&lang=en_us` : '';
        const primaryUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(cleanName)}&entity=musicArtist&limit=15${countryParam}`;
        const data = await fetchFrontDoorJson(primaryUrl);
        const results = Array.isArray(data?.results) ? data.results : [];
        const taxonomyValid = results.filter((r) => {
            if (!r || typeof r.artistName !== 'string' || !r.artistName.trim())
                return false;
            if (r.artistName.trim().toLowerCase() === 'various artists')
                return false;
            return (0, exports.evaluateGenreMatch)(String(r.primaryGenreName || ''), genre || '', disambiguationSnippet || '');
        });
        // Pass 1: Exact normalized match priority (never flips "Supersuckers" -> "The Supersuckers")
        const exactNormMatches = taxonomyValid.filter((r) => normName(r.artistName) === targetNorm);
        if (exactNormMatches.length > 0) {
            exactNormMatches.sort((a, b) => (0, exports.evaluateGenreDistanceScore)(String(b.primaryGenreName || ''), genre || '', disambiguationSnippet || '') -
                (0, exports.evaluateGenreDistanceScore)(String(a.primaryGenreName || ''), genre || '', disambiguationSnippet || ''));
            const resolved = (0, exports.resolveVerifiedItunesArtistDisplayName)(exactNormMatches.map((r) => r.artistName), cleanName);
            if (resolved)
                return resolved;
        }
        // Pass 2A: Optional-"The " match already present in primary search payload
        if (canTryOptionalThe) {
            const primaryOptionalTheMatches = taxonomyValid.filter((r) => normName(r.artistName) !== targetNorm &&
                (0, exports.artistNamesMatchWithOptionalThe)(r.artistName, cleanName, {
                    requireMultiWordForOptionalThe: true,
                }));
            if (primaryOptionalTheMatches.length > 0) {
                primaryOptionalTheMatches.sort((a, b) => (0, exports.evaluateGenreDistanceScore)(String(b.primaryGenreName || ''), genre || '', disambiguationSnippet || '') -
                    (0, exports.evaluateGenreDistanceScore)(String(a.primaryGenreName || ''), genre || '', disambiguationSnippet || ''));
                const resolved = (0, exports.resolveVerifiedItunesArtistDisplayName)(primaryOptionalTheMatches.map((r) => r.artistName), cleanName);
                if (resolved)
                    return resolved;
            }
            // Pass 2B: Dedicated leading-"The " fallback query only when Pass 1 & 2A yielded 0 matches
            if (articleVariantName && deadline - Date.now() > 200) {
                const variantNorm = normName(articleVariantName);
                const variantUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(articleVariantName)}&entity=musicArtist&limit=15${countryParam}`;
                const variantData = await fetchFrontDoorJson(variantUrl);
                const variantResults = Array.isArray(variantData?.results) ? variantData.results : [];
                const variantMatches = variantResults.filter((r) => {
                    if (!r || typeof r.artistName !== 'string' || !r.artistName.trim())
                        return false;
                    if (r.artistName.trim().toLowerCase() === 'various artists')
                        return false;
                    if (normName(r.artistName) !== variantNorm)
                        return false;
                    return (0, exports.evaluateGenreMatch)(String(r.primaryGenreName || ''), genre || '', disambiguationSnippet || '');
                });
                if (variantMatches.length > 0) {
                    variantMatches.sort((a, b) => (0, exports.evaluateGenreDistanceScore)(String(b.primaryGenreName || ''), genre || '', disambiguationSnippet || '') -
                        (0, exports.evaluateGenreDistanceScore)(String(a.primaryGenreName || ''), genre || '', disambiguationSnippet || ''));
                    const resolved = (0, exports.resolveVerifiedItunesArtistDisplayName)(variantMatches.map((r) => r.artistName), cleanName);
                    if (resolved)
                        return resolved;
                }
            }
        }
    }
    return null;
};
exports.resolveItunesCanonicalArtistNameBackend = resolveItunesCanonicalArtistNameBackend;
/**
 * Front-door $0.00 iTunes catalog proof shared by Initial Pre-Flight and Escape Hatch.
 * Solves both LLM sycophancy and the iTunes regional storefront availability trap by:
 * 1. Strictly excluding previously rejected iTunes artistIds (rejectedItunesArtistIds).
 * 2. Requiring release-anchored album/song corroboration on Escape Hatch (reissue-tolerant
 *    for distinctive titles; tight-year anchored for self-titled-only acts).
 * 3. Preserving the <1920 pre-recording classical composer fast-path and failing closed on
 *    iTunes outages (itunesUnavailable: true) or clean 0-hit misses.
 */
const verifySeedInItunesCatalogBackend = async (params) => {
    const { artistName, genre, origin, foundedYear, knownReleases = [], disambiguationSnippet = '', isEscapeHatch = false, rejectedItunesArtistIds = [], timeoutMs = isEscapeHatch ? 3500 : 2500, } = params;
    const resolvedIso = origin ? (0, isoCountries_1.normalizeIsoCode)((0, isoCountries_1.extractCountrySlug)(origin)) : null;
    let cleanName = (0, isoCountries_1.stripCountrySlug)(String(artistName || ''), resolvedIso || origin).trim();
    if (!cleanName) {
        return { verified: false, itunesArtistId: null, verifiedDisplayName: null, matchedReleases: [], reason: 'empty_name' };
    }
    if (cleanName.includes('-') && !cleanName.includes(' ')) {
        cleanName = (0, exports.titleCaseArtistId)(cleanName);
    }
    const normName = exports.normalizeScraperArtistName;
    const targetNorm = normName(cleanName);
    if (targetNorm.length < 2) {
        return { verified: false, itunesArtistId: null, verifiedDisplayName: null, matchedReleases: [], reason: 'short_name' };
    }
    const rejectedSet = new Set((Array.isArray(rejectedItunesArtistIds) ? rejectedItunesArtistIds : [])
        .map((id) => Number(id))
        .filter((id) => Number.isFinite(id) && id > 0));
    const deadline = Date.now() + Math.max(400, timeoutMs);
    let hadTransportOrRateError = false;
    const fetchProofJson = async (url) => {
        const remainingMs = deadline - Date.now();
        if (remainingMs <= 80) {
            hadTransportOrRateError = true;
            return null;
        }
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), remainingMs);
        try {
            const res = await fetch(url, { signal: controller.signal });
            if (!res || !res.ok) {
                hadTransportOrRateError = true;
                return null;
            }
            return await res.json();
        }
        catch {
            hadTransportOrRateError = true;
            return null;
        }
        finally {
            clearTimeout(timer);
        }
    };
    // Pre-recording classical composers (< 1920) bypass studio-LP artist matching
    if ((0, genreNormalization_1.isPreRecordingClassicalComposer)(genre, foundedYear)) {
        const identity = (0, exports.parseClassicalComposerIdentity)(cleanName);
        if (identity.surname) {
            const classicalUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(cleanName)}&entity=album&limit=15`;
            const data = await fetchProofJson(classicalUrl);
            const results = Array.isArray(data?.results) ? data.results : [];
            const matching = results.filter((r) => (0, exports.matchesClassicalComposerCollection)(r, identity));
            if (matching.length > 0) {
                return {
                    verified: true,
                    itunesArtistId: null,
                    verifiedDisplayName: null,
                    matchedReleases: [String(matching[0].collectionName || '').trim()].filter(Boolean),
                };
            }
        }
        if (hadTransportOrRateError) {
            return { verified: false, itunesArtistId: null, verifiedDisplayName: null, matchedReleases: [], itunesUnavailable: true, reason: 'itunes_unavailable' };
        }
        return { verified: false, itunesArtistId: null, verifiedDisplayName: null, matchedReleases: [], reason: 'no_classical_match' };
    }
    const sanitizedReleases = (Array.isArray(knownReleases) ? knownReleases : [])
        .map((r) => ({
        title: typeof r?.title === 'string' ? r.title.trim() : '',
        year: r?.year !== undefined && r?.year !== null ? String(r.year).trim() : '',
    }))
        .filter((r) => r.title.length > 0 && !(0, exports.isGenericPlaceholderRelease)(r.title));
    const distinctiveReleases = sanitizedReleases.filter((r) => !isSelfTitledAlbumMatch(normalizeAlbumTitle(r.title), cleanName));
    const selfTitledReleases = sanitizedReleases.filter((r) => isSelfTitledAlbumMatch(normalizeAlbumTitle(r.title), cleanName));
    const isSelfTitledOnly = distinctiveReleases.length === 0 && selfTitledReleases.length > 0;
    const foundedNum = parseFoundedYear(foundedYear);
    const storefrontsToTry = resolvedIso && resolvedIso !== 'us' ? [resolvedIso.toUpperCase(), undefined] : [undefined];
    const hasLeadingThe = /^the\s+/i.test(cleanName);
    const bareWithoutThe = cleanName.replace(/^the\s+/i, '').trim();
    const articleVariantName = hasLeadingThe
        ? (normName(bareWithoutThe).length >= 3 && normName(bareWithoutThe) !== 'the' ? bareWithoutThe : null)
        : (targetNorm.length >= 3 ? `The ${cleanName}` : null);
    const canTryOptionalThe = Boolean(articleVariantName) &&
        (0, exports.artistNamesMatchWithOptionalThe)(articleVariantName, cleanName, {
            requireMultiWordForOptionalThe: true,
            normalizeConjunctions: true,
        });
    let deferredUncorroboratedFallback = null;
    for (const storefront of storefrontsToTry) {
        if (deadline - Date.now() <= 80) {
            hadTransportOrRateError = true;
            break;
        }
        const countryParam = storefront ? `&country=${encodeURIComponent(storefront)}&lang=en_us` : '';
        const primaryUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(cleanName)}&entity=musicArtist&limit=15${countryParam}`;
        const data = await fetchProofJson(primaryUrl);
        const rawResults = Array.isArray(data?.results) ? data.results : [];
        const candidateById = new Map();
        const backingBandCandidateById = new Map();
        const addQualifyingCandidates = (list) => {
            for (const r of list) {
                if (!r || typeof r.artistName !== 'string' || !r.artistName.trim())
                    continue;
                if (r.artistName.trim().toLowerCase() === 'various artists')
                    continue;
                const candId = Number(r.artistId);
                if (!Number.isFinite(candId) || candId <= 0)
                    continue;
                if (rejectedSet.has(candId))
                    continue;
                const nameMatch = normName(r.artistName) === targetNorm ||
                    (0, exports.artistNamesMatchWithOptionalThe)(r.artistName, cleanName, {
                        requireMultiWordForOptionalThe: true,
                        normalizeConjunctions: true,
                    });
                const rGenre = String(r.primaryGenreName || '');
                const taxonomyPass = (0, exports.evaluateGenreMatch)(rGenre, genre || '', disambiguationSnippet || '') ||
                    (0, exports.isCatalogCorroboratedNonHostileGenre)(rGenre, genre || undefined);
                if (!taxonomyPass)
                    continue;
                if (nameMatch) {
                    if (!candidateById.has(candId)) {
                        candidateById.set(candId, r);
                    }
                }
                else if ((0, exports.isFrontmanBackingBandMatch)(r.artistName, cleanName)) {
                    if (!backingBandCandidateById.has(candId)) {
                        backingBandCandidateById.set(candId, r);
                    }
                }
            }
        };
        addQualifyingCandidates(rawResults);
        if (candidateById.size === 0 && canTryOptionalThe && articleVariantName) {
            if (deadline - Date.now() > 200) {
                const variantUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(articleVariantName)}&entity=musicArtist&limit=15${countryParam}`;
                const variantData = await fetchProofJson(variantUrl);
                const variantResults = Array.isArray(variantData?.results) ? variantData.results : [];
                addQualifyingCandidates(variantResults);
            }
            else {
                hadTransportOrRateError = true;
            }
        }
        const candidates = Array.from(candidateById.values()).sort((a, b) => {
            const aExact = normName(a.artistName) === targetNorm ? 1 : 0;
            const bExact = normName(b.artistName) === targetNorm ? 1 : 0;
            if (aExact !== bExact)
                return bExact - aExact;
            const aStrict = (0, exports.evaluateGenreMatch)(String(a.primaryGenreName || ''), genre || '', disambiguationSnippet || '') ? 1 : 0;
            const bStrict = (0, exports.evaluateGenreMatch)(String(b.primaryGenreName || ''), genre || '', disambiguationSnippet || '') ? 1 : 0;
            if (aStrict !== bStrict)
                return bStrict - aStrict;
            return ((0, exports.evaluateGenreDistanceScore)(String(b.primaryGenreName || ''), genre || '', disambiguationSnippet || '') -
                (0, exports.evaluateGenreDistanceScore)(String(a.primaryGenreName || ''), genre || '', disambiguationSnippet || ''));
        });
        const fetchedAlbumsByCandId = new Map();
        const topCandidates = candidates.slice(0, 3);
        for (const cand of topCandidates) {
            if (deadline - Date.now() <= 80) {
                hadTransportOrRateError = true;
                break;
            }
            const candId = Number(cand.artistId);
            const lookupUrl = `https://itunes.apple.com/lookup?id=${candId}&entity=album&limit=25${countryParam}`;
            const lookupData = await fetchProofJson(lookupUrl);
            const albums = (Array.isArray(lookupData?.results) ? lookupData.results : []).filter((a) => a &&
                a.wrapperType === 'collection' &&
                String(a.collectionName || '').trim() &&
                (!a.artistId || String(a.artistId) === String(candId)));
            fetchedAlbumsByCandId.set(candId, albums);
            if (albums.length === 0)
                continue;
            const nonHostileAlbums = albums.filter((alb) => {
                const albGenre = String(alb.primaryGenreName || '').trim();
                if (!albGenre)
                    return true;
                return ((0, exports.evaluateGenreMatch)(albGenre, genre || '', disambiguationSnippet || '') ||
                    (0, exports.isCatalogCorroboratedNonHostileGenre)(albGenre, genre || undefined));
            });
            if (nonHostileAlbums.length === 0)
                continue;
            const matchedReleases = [];
            // 1. Distinctive releases: reissue-tolerant matching on exact/optional-The artist + taxonomy
            for (const rel of distinctiveReleases) {
                const relYear = parseFoundedYear(rel.year);
                const hit = nonHostileAlbums.find((alb) => {
                    const albTitle = String(alb.collectionName || '');
                    const albYear = parseFoundedYear(alb.releaseDate);
                    if (foundedNum && albYear && albYear < foundedNum - 1)
                        return false;
                    return titlesMatchFuzzy(albTitle, rel.title, albYear, relYear);
                });
                if (hit) {
                    matchedReleases.push(String(hit.collectionName || rel.title));
                }
            }
            // 2. Self-titled releases: tight year window (or explicit reissue marker after foundedYear)
            if (matchedReleases.length === 0 && selfTitledReleases.length > 0) {
                const candStrictGenre = (0, exports.evaluateGenreMatch)(String(cand.primaryGenreName || ''), genre || '', disambiguationSnippet || '');
                if (candStrictGenre) {
                    for (const rel of selfTitledReleases) {
                        const relYear = parseFoundedYear(rel.year);
                        const relNorm = normalizeAlbumTitle(rel.title);
                        const hit = nonHostileAlbums.find((alb) => {
                            const albTitle = String(alb.collectionName || '');
                            if (normalizeAlbumTitle(albTitle) !== relNorm)
                                return false;
                            const albYear = parseFoundedYear(alb.releaseDate);
                            if (foundedNum && albYear && albYear < foundedNum - 1)
                                return false;
                            const isReissueMarker = /\b(remaster(?:ed)?|deluxe|reissue|anniversary|expanded)\b/i.test(albTitle);
                            if (relYear && albYear) {
                                return Math.abs(albYear - relYear) <= 1 || isReissueMarker;
                            }
                            if (isSelfTitledOnly && foundedNum && albYear) {
                                return Math.abs(albYear - foundedNum) <= 3 || isReissueMarker;
                            }
                            return !isSelfTitledOnly;
                        });
                        if (hit) {
                            matchedReleases.push(String(hit.collectionName || rel.title));
                        }
                    }
                }
            }
            if (matchedReleases.length > 0) {
                const verifiedDisplayName = (0, exports.resolveVerifiedItunesArtistDisplayName)([cand.artistName, ...albums.map((a) => a?.artistName)], cleanName);
                return {
                    verified: true,
                    itunesArtistId: candId,
                    verifiedDisplayName,
                    matchedReleases,
                };
            }
        }
        // Corroborated backing-band check BEFORE Step 2 uncorroborated single-candidate fallback
        // (e.g. bare "Bob Marley" stub with 0 release matches vs. "Bob Marley & The Wailers" matching studio albums)
        if (distinctiveReleases.length > 0 && backingBandCandidateById.size > 0) {
            const sortedBackingCandidates = Array.from(backingBandCandidateById.values())
                .sort((a, b) => {
                const aDef = isDefiniteBackingBandMatch(a.artistName, cleanName) ? 1 : 0;
                const bDef = isDefiniteBackingBandMatch(b.artistName, cleanName) ? 1 : 0;
                if (aDef !== bDef)
                    return bDef - aDef;
                const aStrict = (0, exports.evaluateGenreMatch)(String(a.primaryGenreName || ''), genre || '', disambiguationSnippet || '') ? 1 : 0;
                const bStrict = (0, exports.evaluateGenreMatch)(String(b.primaryGenreName || ''), genre || '', disambiguationSnippet || '') ? 1 : 0;
                if (aStrict !== bStrict)
                    return bStrict - aStrict;
                return ((0, exports.evaluateGenreDistanceScore)(String(b.primaryGenreName || ''), genre || '', disambiguationSnippet || '') -
                    (0, exports.evaluateGenreDistanceScore)(String(a.primaryGenreName || ''), genre || '', disambiguationSnippet || ''));
            })
                .slice(0, 2);
            const minRequiredBackingMatches = Math.min(2, distinctiveReleases.length);
            for (const bbCand of sortedBackingCandidates) {
                if (deadline - Date.now() <= 80) {
                    hadTransportOrRateError = true;
                    break;
                }
                const bbId = Number(bbCand.artistId);
                const bbLookupUrl = `https://itunes.apple.com/lookup?id=${bbId}&entity=album&limit=25${countryParam}`;
                const bbLookupData = await fetchProofJson(bbLookupUrl);
                const bbAlbums = (Array.isArray(bbLookupData?.results) ? bbLookupData.results : []).filter((a) => a &&
                    a.wrapperType === 'collection' &&
                    String(a.collectionName || '').trim() &&
                    (!a.artistId || String(a.artistId) === String(bbId)));
                if (bbAlbums.length === 0)
                    continue;
                const nonHostileBbAlbums = bbAlbums.filter((alb) => {
                    const albTitle = String(alb.collectionName || '');
                    if (KARAOKE_TRIBUTE_BLOCK_RE.test(albTitle))
                        return false;
                    const albGenre = String(alb.primaryGenreName || '').trim();
                    if (!albGenre)
                        return true;
                    return ((0, exports.evaluateGenreMatch)(albGenre, genre || '', disambiguationSnippet || '') ||
                        (0, exports.isCatalogCorroboratedNonHostileGenre)(albGenre, genre || undefined));
                });
                if (nonHostileBbAlbums.length === 0)
                    continue;
                const bbMatchedReleases = [];
                let hasYearAnchor = false;
                for (const rel of distinctiveReleases) {
                    const relYear = parseFoundedYear(rel.year);
                    const hit = nonHostileBbAlbums.find((alb) => {
                        const albTitle = String(alb.collectionName || '');
                        const albYear = parseFoundedYear(alb.releaseDate);
                        if (foundedNum && albYear && albYear < foundedNum - 1)
                            return false;
                        return titlesMatchFuzzy(albTitle, rel.title, albYear, relYear);
                    });
                    if (hit) {
                        bbMatchedReleases.push(String(hit.collectionName || rel.title));
                        const hitTitle = String(hit.collectionName || '');
                        const hitYear = parseFoundedYear(hit.releaseDate);
                        if (!relYear || (hitYear !== undefined && Math.abs(hitYear - relYear) <= 2) || REISSUE_MARKER_RE.test(hitTitle)) {
                            hasYearAnchor = true;
                        }
                    }
                }
                if (bbMatchedReleases.length >= minRequiredBackingMatches && hasYearAnchor) {
                    const verifiedDisplayName = (0, exports.resolveVerifiedItunesArtistDisplayName)([bbCand.artistName, ...bbAlbums.map((a) => a?.artistName)], cleanName);
                    return {
                        verified: true,
                        itunesArtistId: bbId,
                        verifiedDisplayName,
                        matchedReleases: bbMatchedReleases,
                    };
                }
            }
        }
        // Initial Pre-Flight only: single unambiguous strict-taxonomy candidate with >=1 era-compatible multi-track collection
        if (!isEscapeHatch) {
            const strictCandidates = candidates.filter((c) => (0, exports.evaluateGenreMatch)(String(c.primaryGenreName || ''), genre || '', disambiguationSnippet || ''));
            if (strictCandidates.length === 1) {
                const onlyCand = strictCandidates[0];
                const onlyId = Number(onlyCand.artistId);
                const albums = fetchedAlbumsByCandId.get(onlyId) || [];
                const qualifyingCols = albums.filter((alb) => {
                    const albGenre = String(alb.primaryGenreName || '').trim();
                    const genreOk = !albGenre || (0, exports.evaluateGenreMatch)(albGenre, genre || '', disambiguationSnippet || '') || (0, exports.isCatalogCorroboratedNonHostileGenre)(albGenre, genre || undefined);
                    if (!genreOk)
                        return false;
                    const albYear = parseFoundedYear(alb.releaseDate);
                    if (foundedNum && albYear && albYear < foundedNum - 1)
                        return false;
                    const trackCount = Number(alb.trackCount);
                    return !Number.isFinite(trackCount) || trackCount >= 4;
                });
                if (qualifyingCols.length > 0 && !deferredUncorroboratedFallback) {
                    const verifiedDisplayName = (0, exports.resolveVerifiedItunesArtistDisplayName)([onlyCand.artistName, ...albums.map((a) => a?.artistName)], cleanName);
                    deferredUncorroboratedFallback = {
                        verified: true,
                        itunesArtistId: onlyId,
                        verifiedDisplayName,
                        matchedReleases: [String(qualifyingCols[0].collectionName || '').trim()].filter(Boolean),
                    };
                }
            }
        }
        // Step 3: 1-call entity=song conflation rescue for distinctive releases (only if Steps 1-2 missed)
        if (distinctiveReleases.length > 0) {
            if (deadline - Date.now() > 250) {
                const targetRel = distinctiveReleases[0];
                const relYear = parseFoundedYear(targetRel.year);
                const songQuery = `${cleanName} ${(0, exports.cleanSongQueryAlbumTitle)(targetRel.title)}`.trim();
                const songUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(songQuery)}&entity=song&limit=15${countryParam}`;
                const songData = await fetchProofJson(songUrl);
                const songResults = Array.isArray(songData?.results) ? songData.results : [];
                const matchingTracks = songResults.filter((r) => {
                    if (!r || r.wrapperType !== 'track' || r.kind !== 'song')
                        return false;
                    const tArtistId = Number(r.artistId);
                    if (!Number.isFinite(tArtistId) || tArtistId <= 0 || rejectedSet.has(tArtistId))
                        return false;
                    if (typeof r.artistName !== 'string' || r.artistName.trim().toLowerCase() === 'various artists')
                        return false;
                    if (!(0, exports.artistNamesMatchWithOptionalThe)(r.artistName, cleanName, { normalizeConjunctions: true }))
                        return false;
                    const rGenre = String(r.primaryGenreName || '').trim();
                    const genreOk = !rGenre ||
                        (0, exports.evaluateGenreMatch)(rGenre, genre || '', disambiguationSnippet || '') ||
                        (0, exports.isCatalogCorroboratedNonHostileGenre)(rGenre, genre || undefined);
                    if (!genreOk)
                        return false;
                    const trackYear = parseFoundedYear(r.releaseDate);
                    if (foundedNum && trackYear && trackYear < foundedNum - 1)
                        return false;
                    if (relYear && trackYear && Math.abs(trackYear - relYear) > 2)
                        return false;
                    return (titlesMatchFuzzy(String(r.collectionName || ''), targetRel.title, trackYear, relYear) ||
                        titlesMatchFuzzy(String(r.trackName || ''), targetRel.title, trackYear, relYear));
                });
                const uniqueIds = new Set(matchingTracks.map((t) => Number(t.artistId)));
                if (uniqueIds.size === 1) {
                    const onlyId = Array.from(uniqueIds)[0];
                    const verifiedDisplayName = (0, exports.resolveVerifiedItunesArtistDisplayName)(matchingTracks.map((t) => t?.artistName), cleanName);
                    return {
                        verified: true,
                        itunesArtistId: onlyId,
                        verifiedDisplayName,
                        matchedReleases: [targetRel.title],
                    };
                }
            }
            else {
                hadTransportOrRateError = true;
            }
        }
    }
    if (deferredUncorroboratedFallback) {
        return deferredUncorroboratedFallback;
    }
    if (hadTransportOrRateError) {
        return {
            verified: false,
            itunesArtistId: null,
            verifiedDisplayName: null,
            matchedReleases: [],
            itunesUnavailable: true,
            reason: 'itunes_unavailable',
        };
    }
    return {
        verified: false,
        itunesArtistId: null,
        verifiedDisplayName: null,
        matchedReleases: [],
        reason: 'no_catalog_match',
    };
};
exports.verifySeedInItunesCatalogBackend = verifySeedInItunesCatalogBackend;
const isSelfTitledAlbumMatch = (normTitle, cleanArtistName) => {
    if (!normTitle || !cleanArtistName)
        return false;
    const normArtist = (0, exports.normalizeScraperArtistName)(cleanArtistName);
    if (normTitle === normArtist)
        return true;
    const bareArtist = cleanArtistName.replace(/^the\s+/i, '').trim();
    const normBare = (0, exports.normalizeScraperArtistName)(bareArtist);
    if (normBare.length >= 3 && normBare !== 'the') {
        if (normTitle === normBare || normTitle === `the${normBare}`)
            return true;
    }
    return false;
};
const shouldRunRule38NotFoundUpgrade = (details, isLabel = false) => {
    if (isLabel || !details || typeof details !== 'object')
        return false;
    const currentVersion = Number(details.itunesScrapeVersion) || 0;
    // V47.16 / V47.17: v3 is the Rule 38 not-found rescue floor; once a not-found doc is stamped >= 3,
    // do not re-scrape genuinely unindexed underground bands when v4 upgrades imaged v3 artist names.
    if (details.imageUrl !== 'not-found' || currentVersion >= 3) {
        return false;
    }
    const artistName = typeof details.details?.artist === 'string' ? details.details.artist : '';
    const hasQualifyingCatalog = (0, exports.getQualifyingDiscographyTitles)(details.discography, artistName).length > 0;
    const hasFoundedYear = parseFoundedYear(details.details?.founded) !== undefined;
    return hasQualifyingCatalog || hasFoundedYear;
};
exports.shouldRunRule38NotFoundUpgrade = shouldRunRule38NotFoundUpgrade;
/**
 * V47.17: One-time $0.00 iTunes-only canonical artistName upgrade for `itunesScrapeVersion === 3` docs
 * upgraded during V47.16 (e.g. `murder-city-devils-us` -> `"The Murder City Devils"` and `at-the-drive-in-us` -> `v4`).
 */
const shouldRunRule38ArtistNameUpgrade = (details, isLabel = false) => {
    if (isLabel || !details || typeof details !== 'object')
        return false;
    if (!details.imageUrl || details.imageUrl === 'not-found')
        return false;
    const currentVersion = Number(details.itunesScrapeVersion) || 0;
    return currentVersion === 3 && exports.CURRENT_ITUNES_SCRAPE_VERSION > 3;
};
exports.shouldRunRule38ArtistNameUpgrade = shouldRunRule38ArtistNameUpgrade;
const parseFoundedYear = (raw) => {
    if (raw === undefined || raw === null)
        return undefined;
    const match = String(raw).match(/\b(19\d\d|20\d\d)\b/);
    if (!match)
        return undefined;
    const parsed = parseInt(match[1], 10);
    return !isNaN(parsed) && parsed >= 1900 && parsed <= 2100 ? parsed : undefined;
};
/**
 * Uncorroborated Debut-Era Sanity Gate (V47.9):
 * When Tier 1 / Tier 2 has zero album-title corroboration (qualifyingDiscography.length === 0),
 * require >= 1 verified reconciled release, a valid foundedYear, and that the earliest verified
 * release falls within [foundedYear - 1, foundedYear + maxDebutLagYears] (default 10 years).
 * Prevents both younger homonyms (+14 to +39 yr lag) and older pre-formation homonyms (< foundedYear - 1).
 */
const passesUncorroboratedEraGate = (reconciled, foundedYear, maxDebutLagYears = 10) => {
    if (!Array.isArray(reconciled) || reconciled.length === 0)
        return false;
    const founded = parseFoundedYear(foundedYear);
    if (founded === undefined)
        return false;
    const releaseYears = reconciled
        .map((item) => parseFoundedYear(item?.releaseYear))
        .filter((y) => y !== undefined);
    if (releaseYears.length === 0)
        return false;
    const earliestYear = Math.min(...releaseYears);
    return earliestYear >= founded - 1 && (earliestYear - founded) <= maxDebutLagYears;
};
exports.passesUncorroboratedEraGate = passesUncorroboratedEraGate;
const PUNK_METAL_HARDCORE_CONTEXT_RE = /\b(hardcore|nyhc|youth crew|post-hardcore|melodic hardcore|metalcore)\b/i;
/**
 * Shared 3-lock distributor-mistag rescue predicate (paired with caller Lock 1: catalogHasStrictGenreMatch):
 * 1) Target genre or summary explicitly identifies punk/metal hardcore (and not electronic hardcore),
 * 2) Apple collection is tagged bare Electronic "Hardcore" (ID 1050), and
 * 3) llmDiscography corroborates BOTH fuzzy title AND release year (|albYear - zceneYear| <= 1, both present).
 */
const isCorroboratedDistributorHardcoreMistag = (alb, context, llmDiscography) => {
    if (!context || !Array.isArray(llmDiscography) || llmDiscography.length === 0)
        return false;
    const targetGenre = (context.genre || '').trim();
    const targetSummary = (context.summary || '').trim();
    const isTargetPunkMetalHardcore = (PUNK_METAL_HARDCORE_CONTEXT_RE.test(targetGenre) ||
        PUNK_METAL_HARDCORE_CONTEXT_RE.test(targetSummary)) &&
        !matchesAppleElectronicHardcore((0, exports.normalizeGenreText)(targetGenre), (0, exports.normalizeGenreText)(targetSummary));
    if (!isTargetPunkMetalHardcore)
        return false;
    const rawGenre = String(alb?.primaryGenreName || '');
    if (!(0, exports.isAppleElectronicHardcoreGenre)(rawGenre))
        return false;
    const rawTitle = String(alb?.collectionName || '');
    if (!rawTitle)
        return false;
    const albYear = alb?.releaseDate ? new Date(alb.releaseDate).getFullYear() : undefined;
    const validAlbYear = albYear && !isNaN(albYear) ? albYear : undefined;
    if (validAlbYear === undefined)
        return false;
    return llmDiscography.some((item) => {
        if (!item?.albumName || !item?.releaseYear)
            return false;
        const zceneYear = parseInt(item.releaseYear, 10);
        if (isNaN(zceneYear))
            return false;
        if (Math.abs(validAlbYear - zceneYear) > 1)
            return false;
        return titlesMatchFuzzy(rawTitle, item.albumName, validAlbYear, zceneYear);
    });
};
exports.isCorroboratedDistributorHardcoreMistag = isCorroboratedDistributorHardcoreMistag;
/**
 * Collection-Level Apple Music Conflation Guard (V47.8):
 * Protects against merged iTunes artist profiles (e.g. Exhibition #1511350574 mixing
 * 2021-2023 Punk LP/EPs with 1994-2003 Christian/New Age 1-track singles) by filtering
 * to genre-matching and post-formation collections whenever qualifying releases exist.
 */
const isStrictSoundtrackTitleYearMatch = (albTitle, albYear, itemTitle, itemYear, cleanArtistName) => {
    const normAlb = normalizeAlbumTitle(albTitle);
    const normItem = normalizeAlbumTitle(itemTitle);
    if (normAlb.length < 3 || normItem.length < 3)
        return false;
    if (GENERIC_ALBUM_TITLES.has(albTitle.toLowerCase().trim()))
        return false;
    if (GENERIC_ALBUM_TITLES.has(itemTitle.toLowerCase().trim()))
        return false;
    if (cleanArtistName) {
        if (isSelfTitledAlbumMatch(normAlb, cleanArtistName) && !hasQualifyingDescriptor(albTitle))
            return false;
        if (isSelfTitledAlbumMatch(normItem, cleanArtistName) && !hasQualifyingDescriptor(itemTitle))
            return false;
    }
    if (albYear !== undefined && itemYear !== undefined) {
        return Math.abs(albYear - itemYear) <= 2 && (normAlb === normItem || titlesMatchFuzzy(albTitle, itemTitle, albYear, itemYear));
    }
    return normAlb === normItem && normAlb.length >= 6;
};
/**
 * Rule-38-safe multi-album Soundtrack corroboration helper.
 * Leaves Tier 1 strictly blocked while allowing exact title+year corroborated Soundtrack
 * collections to be counted ONLY when >= 2 distinct releases corroborate on the same artistId.
 */
const findCorroboratedSoundtrackCollections = (collections, llmDiscography, cleanArtistName) => {
    if (!Array.isArray(collections) ||
        collections.length === 0 ||
        !Array.isArray(llmDiscography) ||
        llmDiscography.length === 0) {
        return { matchedCollections: [], distinctLlmMatchCount: 0 };
    }
    const matchedCollections = [];
    const matchedLlmIndices = new Set();
    for (const alb of collections) {
        if (!alb || alb.wrapperType !== 'collection')
            continue;
        const rawGenre = String(alb.primaryGenreName || '').trim();
        if ((0, exports.normalizeGenreText)(rawGenre) !== 'soundtrack')
            continue;
        const rawTitle = String(alb.collectionName || '').trim();
        if (!rawTitle)
            continue;
        const rawAlbYear = alb.releaseDate ? new Date(alb.releaseDate).getFullYear() : undefined;
        const albYear = rawAlbYear !== undefined && !isNaN(rawAlbYear) ? rawAlbYear : undefined;
        let matchedAny = false;
        for (let idx = 0; idx < llmDiscography.length; idx++) {
            const item = llmDiscography[idx];
            if (!item?.albumName)
                continue;
            const parsedYear = item.releaseYear ? parseInt(item.releaseYear, 10) : undefined;
            const zceneYear = parsedYear !== undefined && !isNaN(parsedYear) ? parsedYear : undefined;
            if (isStrictSoundtrackTitleYearMatch(rawTitle, albYear, item.albumName, zceneYear, cleanArtistName)) {
                matchedLlmIndices.add(idx);
                matchedAny = true;
            }
        }
        if (matchedAny) {
            matchedCollections.push(alb);
        }
    }
    return { matchedCollections, distinctLlmMatchCount: matchedLlmIndices.size };
};
exports.findCorroboratedSoundtrackCollections = findCorroboratedSoundtrackCollections;
const filterConflatedArtistCollections = (itunesAlbums, context, llmDiscography, cleanArtistName) => {
    const collections = (itunesAlbums || []).filter((alb) => alb && alb.wrapperType === 'collection');
    if (collections.length === 0 || !context)
        return collections;
    let filtered = collections;
    const targetGenre = (context.genre || '').trim();
    const targetSummary = (context.summary || '').trim();
    const isTitleCorroboratedNonHostile = (alb) => {
        if (!Array.isArray(llmDiscography) || llmDiscography.length === 0)
            return false;
        const rawGenre = String(alb?.primaryGenreName || '');
        if (!(0, exports.isCatalogCorroboratedNonHostileGenre)(rawGenre, targetGenre || undefined))
            return false;
        const rawTitle = String(alb?.collectionName || '');
        if (!rawTitle)
            return false;
        const albYear = alb?.releaseDate ? new Date(alb.releaseDate).getFullYear() : undefined;
        const validAlbYear = albYear && !isNaN(albYear) ? albYear : undefined;
        return llmDiscography.some((item) => {
            if (!item?.albumName)
                return false;
            const zceneYear = item.releaseYear ? parseInt(item.releaseYear, 10) : undefined;
            return titlesMatchFuzzy(rawTitle, item.albumName, validAlbYear, isNaN(zceneYear) ? undefined : zceneYear);
        });
    };
    if (targetGenre || targetSummary) {
        const genreMatched = filtered.filter((alb) => (0, exports.evaluateGenreMatch)(String(alb.primaryGenreName || ''), targetGenre, targetSummary) ||
            isTitleCorroboratedNonHostile(alb));
        const soundtrackCorroboration = (0, exports.findCorroboratedSoundtrackCollections)(filtered, llmDiscography, cleanArtistName);
        const countDistinctMatchedLlmIndices = (subset) => {
            if (!Array.isArray(llmDiscography) || llmDiscography.length === 0)
                return 0;
            const indices = new Set();
            for (const alb of subset) {
                const rawTitle = String(alb?.collectionName || '');
                if (!rawTitle)
                    continue;
                const albYear = alb?.releaseDate ? new Date(alb.releaseDate).getFullYear() : undefined;
                const validAlbYear = albYear && !isNaN(albYear) ? albYear : undefined;
                for (let idx = 0; idx < llmDiscography.length; idx++) {
                    const item = llmDiscography[idx];
                    if (!item?.albumName)
                        continue;
                    const zceneYear = item.releaseYear ? parseInt(item.releaseYear, 10) : undefined;
                    if (titlesMatchFuzzy(rawTitle, item.albumName, validAlbYear, isNaN(zceneYear) ? undefined : zceneYear)) {
                        indices.add(idx);
                    }
                }
            }
            return indices.size;
        };
        const admitSoundtrackCollections = soundtrackCorroboration.matchedCollections.length > 0 &&
            (soundtrackCorroboration.distinctLlmMatchCount >= 2 ||
                (genreMatched.length > 0 &&
                    countDistinctMatchedLlmIndices([...genreMatched, ...soundtrackCorroboration.matchedCollections]) >= 2));
        if (genreMatched.length > 0) {
            const matchedSet = new Set(genreMatched);
            const rescuedSet = new Set(filtered.filter((alb) => !matchedSet.has(alb) && (0, exports.isCorroboratedDistributorHardcoreMistag)(alb, context, llmDiscography)));
            if (admitSoundtrackCollections) {
                for (const stAlb of soundtrackCorroboration.matchedCollections) {
                    if (!matchedSet.has(stAlb))
                        rescuedSet.add(stAlb);
                }
            }
            filtered = rescuedSet.size > 0
                ? filtered.filter((alb) => matchedSet.has(alb) || rescuedSet.has(alb))
                : genreMatched;
        }
        else if (admitSoundtrackCollections) {
            filtered = soundtrackCorroboration.matchedCollections;
        }
        else {
            const nonHostileMatched = filtered.filter((alb) => (0, exports.isCatalogCorroboratedNonHostileGenre)(String(alb.primaryGenreName || ''), targetGenre || undefined));
            if (nonHostileMatched.length > 0) {
                filtered = nonHostileMatched;
            }
            else {
                // V47.16: Strip collections with an explicitly hostile primaryGenreName while preserving mock collections without primaryGenreName
                filtered = filtered.filter((alb) => {
                    const rawAlbGenre = String(alb?.primaryGenreName || '').trim();
                    if (!rawAlbGenre)
                        return true;
                    return ((0, exports.evaluateGenreMatch)(rawAlbGenre, targetGenre, targetSummary) ||
                        (0, exports.isCatalogCorroboratedNonHostileGenre)(rawAlbGenre, targetGenre || undefined));
                });
            }
        }
    }
    const foundedYear = parseFoundedYear(context.foundedYear);
    if (foundedYear !== undefined) {
        const eraMatched = filtered.filter((alb) => {
            if (!alb.releaseDate)
                return false;
            const albYear = new Date(alb.releaseDate).getFullYear();
            return !isNaN(albYear) && albYear >= foundedYear - 1;
        });
        if (eraMatched.length > 0) {
            filtered = eraMatched;
        }
    }
    return filtered;
};
exports.filterConflatedArtistCollections = filterConflatedArtistCollections;
const getQualifyingDiscographyTitles = (discography, cleanArtistName) => {
    if (!Array.isArray(discography) || discography.length === 0)
        return [];
    const valid = [];
    for (const item of discography) {
        const raw = item?.albumName || '';
        const norm = normalizeAlbumTitle(raw);
        if (norm.length < 3)
            continue;
        if (GENERIC_ALBUM_TITLES.has(raw.toLowerCase().trim()))
            continue;
        if (isSelfTitledAlbumMatch(norm, cleanArtistName) && !hasQualifyingDescriptor(raw))
            continue;
        const parsedYear = item.releaseYear ? parseInt(item.releaseYear, 10) : undefined;
        valid.push({
            raw,
            norm,
            year: parsedYear && !isNaN(parsedYear) ? parsedYear : undefined,
        });
    }
    return valid;
};
exports.getQualifyingDiscographyTitles = getQualifyingDiscographyTitles;
const toPositiveCollectionId = (raw) => {
    const num = Number(raw);
    return num > 0 && !isNaN(num) ? num : null;
};
const selectBestArtistArtworkWithCollection = (itunesAlbums, reconciledDiscography = [], context) => {
    const rawCandidates = (itunesAlbums || []).filter((alb) => {
        if (!alb || alb.wrapperType !== 'collection' || typeof alb.artworkUrl100 !== 'string') {
            return false;
        }
        const trimmed = alb.artworkUrl100.trim();
        if (!trimmed)
            return false;
        const upgraded = trimmed.replace('100x100bb', '600x600bb');
        return !(0, cacheQualification_1.isDisallowedArtistImageHost)(upgraded);
    });
    if (rawCandidates.length === 0)
        return { imageUrl: null, collectionId: null };
    const filteredByConflation = (0, exports.filterConflatedArtistCollections)(rawCandidates, context, reconciledDiscography).filter((alb) => typeof alb.artworkUrl100 === 'string' && alb.artworkUrl100.trim().length > 0);
    const conflationSafeCandidates = filteredByConflation.length > 0 ? filteredByConflation : rawCandidates;
    const cdnVerifiedCandidates = conflationSafeCandidates.filter((alb) => (0, exports.isVerifiedItunesArtworkUrl)(alb.artworkUrl100.trim().replace('100x100bb', '600x600bb')));
    const candidates = cdnVerifiedCandidates.length > 0 ? cdnVerifiedCandidates : conflationSafeCandidates;
    const discogItems = Array.isArray(reconciledDiscography) ? reconciledDiscography : [];
    const parseFourDigitYear = (raw) => {
        if (raw === undefined || raw === null)
            return undefined;
        const str = String(raw).trim();
        if (!/^\d{4}$/.test(str))
            return undefined;
        const yr = parseInt(str, 10);
        return yr >= 1800 && yr <= 2100 ? yr : undefined;
    };
    const scored = candidates.map((alb, idx) => {
        const rawTitle = String(alb.collectionName || '');
        const genre = String(alb.primaryGenreName || '');
        const trackCount = Number(alb.trackCount) || 0;
        const albDateMs = alb.releaseDate ? new Date(alb.releaseDate).getTime() : NaN;
        const albYear = !isNaN(albDateMs) ? new Date(albDateMs).getFullYear() : undefined;
        const upgradedUrl = alb.artworkUrl100.trim().replace('100x100bb', '600x600bb');
        const albCid = Number(alb.collectionId);
        // Match against reconciledDiscography (exact itunesCollectionId first, then fuzzy title+year)
        let matchedIdx = -1;
        let matchedByCollectionId = false;
        if (albCid > 0 && !isNaN(albCid)) {
            matchedIdx = discogItems.findIndex((item) => Number(item?.itunesCollectionId) > 0 && Number(item.itunesCollectionId) === albCid);
            if (matchedIdx !== -1) {
                matchedByCollectionId = true;
            }
        }
        if (matchedIdx === -1) {
            matchedIdx = discogItems.findIndex((item) => {
                if (!item?.albumName)
                    return false;
                const itemYear = parseFourDigitYear(item.releaseYear);
                return titlesMatchFuzzy(rawTitle, item.albumName, albYear, itemYear);
            });
        }
        const matchedItem = matchedIdx !== -1 ? discogItems[matchedIdx] : undefined;
        const isSoundtrack = genre.toLowerCase() === 'soundtrack' || SOUNDTRACK_ALBUM_RE.test(rawTitle);
        const isHoliday = genre.toLowerCase() === 'holiday' || HOLIDAY_ALBUM_RE.test(rawTitle);
        const isSecondary = SECONDARY_RELEASE_RE.test(rawTitle) || (trackCount > 0 && trackCount <= 3);
        let hygieneScore = 0;
        if (isSoundtrack)
            hygieneScore -= 80;
        if (isHoliday)
            hygieneScore -= 55;
        if (isSecondary)
            hygieneScore -= 35;
        if (!isSoundtrack && !isHoliday && !isSecondary && trackCount >= 6) {
            hygieneScore += 15;
        }
        // Group core studio releases / EPs cleanly above secondary, holiday, and soundtrack releases
        const hygieneBand = !isSoundtrack && !isHoliday && !isSecondary ? 0 : hygieneScore;
        const matchedYear = parseFourDigitYear(matchedItem?.releaseYear);
        const effectiveYear = matchedYear ?? (albYear !== undefined && !isNaN(albYear) ? albYear : Number.NEGATIVE_INFINITY);
        return {
            alb,
            upgradedUrl,
            matchedIdx,
            matchedByCollectionId,
            matchedItem,
            hygieneScore,
            hygieneBand,
            effectiveYear,
            albDateMs: isNaN(albDateMs) ? Number.NEGATIVE_INFINITY : albDateMs,
            idx,
        };
    });
    // Priority 1: First verified isEssential album in reconciledDiscography with valid artwork
    const essentialMatches = scored.filter((c) => c.matchedItem?.isEssential === true);
    if (essentialMatches.length > 0) {
        essentialMatches.sort((a, b) => {
            if (a.matchedIdx !== b.matchedIdx)
                return a.matchedIdx - b.matchedIdx;
            if (a.matchedByCollectionId !== b.matchedByCollectionId) {
                return a.matchedByCollectionId ? -1 : 1;
            }
            if (b.hygieneScore !== a.hygieneScore)
                return b.hygieneScore - a.hygieneScore;
            return a.idx - b.idx;
        });
        const winner = essentialMatches[0];
        return {
            imageUrl: winner.upgradedUrl,
            collectionId: toPositiveCollectionId(winner.alb?.collectionId),
        };
    }
    // Priority 2: Latest verified album (most recent releaseYear) with valid artwork
    const verifiedMatches = scored.filter((c) => c.matchedIdx !== -1);
    if (verifiedMatches.length > 0) {
        verifiedMatches.sort((a, b) => {
            if (b.hygieneBand !== a.hygieneBand)
                return b.hygieneBand - a.hygieneBand;
            if (b.effectiveYear !== a.effectiveYear)
                return b.effectiveYear - a.effectiveYear;
            if (a.matchedByCollectionId !== b.matchedByCollectionId) {
                return a.matchedByCollectionId ? -1 : 1;
            }
            if (b.hygieneScore !== a.hygieneScore)
                return b.hygieneScore - a.hygieneScore;
            if (b.albDateMs !== a.albDateMs)
                return b.albDateMs - a.albDateMs;
            return a.idx - b.idx;
        });
        const winner = verifiedMatches[0];
        return {
            imageUrl: winner.upgradedUrl,
            collectionId: toPositiveCollectionId(winner.alb?.collectionId),
        };
    }
    // Priority 3: Safe fallback when reconciledDiscography is empty or unmatched
    scored.sort((a, b) => (b.hygieneScore !== a.hygieneScore ? b.hygieneScore - a.hygieneScore : a.idx - b.idx));
    const winner = scored[0];
    return {
        imageUrl: winner.upgradedUrl,
        collectionId: toPositiveCollectionId(winner.alb?.collectionId),
    };
};
exports.selectBestArtistArtworkWithCollection = selectBestArtistArtworkWithCollection;
const selectBestArtistArtwork = (itunesAlbums, reconciledDiscography = [], context) => (0, exports.selectBestArtistArtworkWithCollection)(itunesAlbums, reconciledDiscography, context).imageUrl;
exports.selectBestArtistArtwork = selectBestArtistArtwork;
const fetchArtistCollections = async (artistId, countryIso, context, options) => {
    const normIso = (0, isoCountries_1.normalizeIsoCode)(countryIso);
    const storefrontsToTry = normIso && normIso !== 'us' ? [normIso.toUpperCase(), undefined] : [undefined];
    for (const storefront of storefrontsToTry) {
        if (options?.artistRateState?.rateLimited) {
            return { artwork: null, albums: [], rateLimited: true };
        }
        if (options?.artistRateState?.deadlineReached) {
            return { artwork: null, albums: [], deadlineReached: true };
        }
        if (options?.artistRateState?.perArtistCapReached || options?.artistRateState?.shouldTripPerArtistCap?.()) {
            if (options?.artistRateState)
                options.artistRateState.perArtistCapReached = true;
            return { artwork: null, albums: [], perArtistCapReached: true };
        }
        try {
            const countryParam = storefront ? `&country=${encodeURIComponent(storefront)}&lang=en_us` : '';
            const lookupUrl = `https://itunes.apple.com/lookup?id=${artistId}&entity=album&limit=200${countryParam}`;
            const fetchRes = await fetchItunesJsonWithRetryDetailed(lookupUrl, 4000, options?.pacer, options?.artistRateState);
            if (fetchRes.rateLimited) {
                return { artwork: null, albums: [], rateLimited: true };
            }
            if (fetchRes.deadlineReached) {
                return { artwork: null, albums: [], deadlineReached: true };
            }
            if (fetchRes.perArtistCapReached) {
                return { artwork: null, albums: [], perArtistCapReached: true };
            }
            if (fetchRes.data) {
                const albums = (fetchRes.data.results || []).filter((r) => r.wrapperType === 'collection' && String(r.artistId) === String(artistId));
                if (albums.length > 0) {
                    const selection = (0, exports.selectBestArtistArtworkWithCollection)(albums, [], context);
                    return { artwork: selection.imageUrl, heroCollectionId: selection.collectionId, albums, resolvedStorefront: storefront };
                }
            }
        }
        catch (err) {
            // Graceful fallback to next storefront
        }
    }
    return { artwork: null, albums: [] };
};
exports.fetchArtistCollections = fetchArtistCollections;
const fetchArtistArtwork = async (artistId, countryIso) => {
    const result = await (0, exports.fetchArtistCollections)(artistId, countryIso);
    return result.artwork;
};
exports.fetchArtistArtwork = fetchArtistArtwork;
const cleanCollectionTitle = (title) => {
    if (!title)
        return "";
    return title
        .replace(/\s*-\s*(ep|single|album|live|remastered|deluxe\s+edition|deluxe|expanded\s+edition)$/i, '')
        .replace(/\s*\((ep|single|album|live|remastered|deluxe\s+edition|deluxe|expanded\s+edition)\)$/i, '')
        .replace(/\s*\[(ep|single|album|live|remastered|deluxe\s+edition|deluxe|expanded\s+edition)\]$/i, '')
        .trim();
};
exports.cleanCollectionTitle = cleanCollectionTitle;
/**
 * Normalizes pure-symbol album titles (e.g. Sigur Rós "( )", Ed Sheeran "÷" / "+")
 * where alphanumeric `normalizeAlbumTitle` collapses to `""`.
 * Strips only known edition suffixes via `cleanCollectionTitle` + trailing edition markers
 * (only if a non-empty prefix remains), then removes whitespace while preserving symbols.
 */
const normalizeSymbolTitle = (title) => {
    if (!title)
        return '';
    let cleaned = (0, exports.cleanCollectionTitle)(title);
    const strippedEdition = cleaned
        .replace(/\s*[\(\[][^\)\]]*\b(deluxe|remaster(?:ed)?|expanded|anniversary|edition|bonus|reissue|special)\b[^\)\]]*[\)\]]\s*$/i, '')
        .trim();
    if (strippedEdition.length > 0) {
        cleaned = strippedEdition;
    }
    return cleaned.replace(/\s+/g, '').toLowerCase();
};
exports.normalizeSymbolTitle = normalizeSymbolTitle;
const MIXED_LATIN_CJK_GLITCH_RE = /(?:[A-Za-z][\u3040-\u30ff\u4e00-\u9fff]|[\u3040-\u30ff\u4e00-\u9fff][A-Za-z])/;
const stripSingleFormatDescriptors = (title) => {
    if (!title)
        return "";
    return (0, exports.cleanCollectionTitle)(title)
        .replace(/\s*[\(\[][^\)\]]*\b(ep|lp|single|album|demo|demos|7"|7''|7\s*-?\s*inch|12"|12''|12\s*-?\s*inch)\b[^\)\]]*[\)\]]\s*$/i, '')
        .replace(/(?:\s+-\s+|\s+)(7"|7''|7\s*-?\s*inch|12"|12''|12\s*-?\s*inch|ep|lp|single|album|demos?)(?:\s+(ep|lp|single))?\s*$/i, '')
        .trim();
};
const stripMixedScriptGlitch = (segment) => {
    if (!MIXED_LATIN_CJK_GLITCH_RE.test(segment))
        return segment.trim();
    return segment
        .replace(/[\u3040-\u30ff\u4e00-\u9fff]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
};
const getCleanVinylSideVariants = (title) => {
    if (!title)
        return [];
    const rawTrimmed = title.trim();
    const hasSpacedSlash = /\s+\/\s+/.test(rawTrimmed);
    const rawSides = hasSpacedSlash
        ? rawTrimmed.split(/\s+\/\s+/).map(s => s.trim()).filter(Boolean)
        : [rawTrimmed];
    const cleanSides = [];
    const repairedGlitchSides = [];
    for (const side of rawSides) {
        const stripped = stripSingleFormatDescriptors(side) || side;
        if (MIXED_LATIN_CJK_GLITCH_RE.test(stripped)) {
            const repaired = stripMixedScriptGlitch(stripped);
            if (normalizeAlbumTitle(repaired).length >= 3) {
                repairedGlitchSides.push(repaired);
            }
        }
        else if (normalizeAlbumTitle(stripped).length >= 3 || stripped.length >= 2) {
            cleanSides.push(stripped);
        }
    }
    return cleanSides.length > 0 ? cleanSides : repairedGlitchSides;
};
/**
 * V47.12 / V49: Strips trailing/parenthetical vinyl & format descriptors ("EP", "LP", "Single", "Album", "Demo(s)", "7\"", "7-inch", "12\"", "12-inch"),
 * splits spaced 12" vinyl A/B-side slashes ("Sunshine / Crowd Control" -> "Sunshine"),
 * and prefers clean Latin B-sides when Gemini leaks mixed-script CJK tokens ("Disセンス / Don't Do It" -> "Don't Do It").
 */
const cleanSongQueryAlbumTitle = (title) => {
    if (!title)
        return "";
    const rawTrimmed = title.trim();
    if (/\s+\/\s+/.test(rawTrimmed)) {
        const variants = getCleanVinylSideVariants(rawTrimmed);
        if (variants.length > 0 && variants[0].length >= 2) {
            return variants[0];
        }
    }
    const stripped = stripSingleFormatDescriptors(rawTrimmed);
    const cleaned = MIXED_LATIN_CJK_GLITCH_RE.test(stripped) ? stripMixedScriptGlitch(stripped) : stripped;
    return cleaned.length >= 2 ? cleaned : rawTrimmed;
};
exports.cleanSongQueryAlbumTitle = cleanSongQueryAlbumTitle;
/**
 * V47.14 / V49: Year-Aware Deterministic Discography Deduplication.
 * Deduplicates Discography items by:
 * 1. `itunesCollectionId` (when present and > 0)
 * 2. When `isBareSelfTitled` (requires `cleanArtistName`): `${normClean}::${releaseYear}` (preserving multi-year self-titled albums like Weezer / American Football)
 * 3. For all non-self-titled titles (or when `cleanArtistName` is omitted): strict `normClean` collapsing reissue duplicates across release years while upgrading empty `releaseYear` / missing `itunesCollectionId` and merging `isEssential`.
 */
const deduplicateDiscographyItems = (items, cleanArtistName) => {
    if (!Array.isArray(items) || items.length === 0)
        return [];
    const seenCollectionIds = new Set();
    const seenTitleYearKeys = new Set();
    const seenNormToIndex = new Map();
    const titleYearToIndex = new Map();
    const cidToIndex = new Map();
    const deduped = [];
    for (const item of items) {
        if (!item || typeof item.albumName !== 'string' || !item.albumName.trim())
            continue;
        const cid = typeof item.itunesCollectionId === 'number' && item.itunesCollectionId > 0
            ? item.itunesCollectionId
            : undefined;
        if (cid !== undefined && seenCollectionIds.has(cid)) {
            const existingIdx = cidToIndex.get(cid);
            if (existingIdx !== undefined && item.isEssential && !deduped[existingIdx].isEssential) {
                deduped[existingIdx] = { ...deduped[existingIdx], isEssential: true };
            }
            continue;
        }
        const cleanName = (0, exports.cleanCollectionTitle)(item.albumName) || item.albumName.trim();
        const normClean = normalizeAlbumTitle(cleanName) || cleanName.toLowerCase().trim();
        const year = String(item.releaseYear || '').trim();
        const titleYearKey = `${normClean}::${year}`;
        const isBareST = Boolean(cleanArtistName) &&
            isSelfTitledAlbumMatch(normClean, cleanArtistName) &&
            !hasQualifyingDescriptor(item.albumName);
        if (!isBareST) {
            const prevIdx = seenNormToIndex.get(normClean);
            if (prevIdx !== undefined) {
                const existing = deduped[prevIdx];
                const needsYearUpgrade = !existing.releaseYear && year.length > 0;
                const needsCidUpgrade = !existing.itunesCollectionId && cid !== undefined;
                const needsEssentialUpgrade = Boolean(item.isEssential && !existing.isEssential);
                if (needsYearUpgrade || needsCidUpgrade || needsEssentialUpgrade) {
                    deduped[prevIdx] = {
                        ...existing,
                        ...(needsYearUpgrade ? { releaseYear: year } : {}),
                        ...(needsCidUpgrade ? { itunesCollectionId: cid } : {}),
                        ...(needsEssentialUpgrade ? { isEssential: true } : {}),
                    };
                    if (needsYearUpgrade) {
                        seenTitleYearKeys.delete(`${normClean}::`);
                        seenTitleYearKeys.add(titleYearKey);
                        titleYearToIndex.set(titleYearKey, prevIdx);
                    }
                    if (needsCidUpgrade && cid !== undefined) {
                        seenCollectionIds.add(cid);
                        cidToIndex.set(cid, prevIdx);
                    }
                }
                continue;
            }
        }
        else if (year.length > 0) {
            if (seenTitleYearKeys.has(titleYearKey)) {
                const existingIdx = titleYearToIndex.get(titleYearKey);
                if (existingIdx !== undefined && item.isEssential && !deduped[existingIdx].isEssential) {
                    deduped[existingIdx] = { ...deduped[existingIdx], isEssential: true };
                }
                continue;
            }
            if (seenTitleYearKeys.has(`${normClean}::`)) {
                const prevIdx = seenNormToIndex.get(normClean);
                if (prevIdx !== undefined && !deduped[prevIdx].releaseYear) {
                    deduped[prevIdx] = {
                        ...deduped[prevIdx],
                        releaseYear: year,
                        ...(cid !== undefined && !deduped[prevIdx].itunesCollectionId
                            ? { itunesCollectionId: cid }
                            : {}),
                        ...(deduped[prevIdx].isEssential || item.isEssential ? { isEssential: true } : {}),
                    };
                    seenTitleYearKeys.delete(`${normClean}::`);
                    seenTitleYearKeys.add(titleYearKey);
                    titleYearToIndex.set(titleYearKey, prevIdx);
                    if (cid !== undefined) {
                        seenCollectionIds.add(cid);
                        cidToIndex.set(cid, prevIdx);
                    }
                    continue;
                }
            }
        }
        else {
            if (seenNormToIndex.has(normClean)) {
                const existingIdx = seenNormToIndex.get(normClean);
                if (existingIdx !== undefined && item.isEssential && !deduped[existingIdx].isEssential) {
                    deduped[existingIdx] = { ...deduped[existingIdx], isEssential: true };
                }
                continue;
            }
        }
        const nextIdx = deduped.length;
        if (cid !== undefined) {
            seenCollectionIds.add(cid);
            cidToIndex.set(cid, nextIdx);
        }
        seenTitleYearKeys.add(titleYearKey);
        if (year.length > 0)
            titleYearToIndex.set(titleYearKey, nextIdx);
        if (!seenNormToIndex.has(normClean)) {
            seenNormToIndex.set(normClean, nextIdx);
        }
        deduped.push(item);
    }
    return deduped;
};
exports.deduplicateDiscographyItems = deduplicateDiscographyItems;
/**
 * V47.16 (Rule 38 Tier 4 Relaxation):
 * Sanitizes and deduplicates Gemini's text-only discography on Tier 4 iTunes misses,
 * stripping any unverified `itunesCollectionId` fields while preserving `{ albumName, releaseYear }`.
 */
const sanitizeTextOnlyDiscography = (discography, cleanArtistName) => {
    if (!Array.isArray(discography) || discography.length === 0)
        return [];
    const stripped = [];
    for (const item of discography) {
        if (!item || typeof item.albumName !== 'string' || !item.albumName.trim())
            continue;
        const releaseYear = item.releaseYear !== undefined && item.releaseYear !== null
            ? String(item.releaseYear).trim()
            : '';
        stripped.push({
            albumName: item.albumName.trim(),
            releaseYear,
            ...(item.isEssential ? { isEssential: true } : {}),
        });
    }
    return (0, genreNormalization_1.sortDiscographyChronologically)((0, exports.deduplicateDiscographyItems)(stripped, cleanArtistName));
};
exports.sanitizeTextOnlyDiscography = sanitizeTextOnlyDiscography;
/**
 * Decorates a surviving reconciled or text-only discography array with `isEssential: true`
 * on up to `maxBadges` (default 2) standout entry-point releases.
 *
 * Strictly decorative: never injects, appends, or reorders rows.
 * - Returns 0 flags when `discography.length <= 3`.
 * - When `essentialAlbums` is missing/empty (e.g. $0.00 iTunes-only re-scrapes on cached docs),
 *   preserves existing `isEssential: true` flags capped at `maxBadges`.
 * - When `essentialAlbums` is provided, walks ranked picks in priority order across Pass 1
 *   (exact normalized match) then Pass 2 (edition/fuzzy/vinyl split/safe containment), skipping
 *   any release absent from the surviving list so fallback picks promote cleanly.
 */
const applyEssentialAlbumBadges = (discography, essentialAlbums, maxBadges = 2) => {
    if (!Array.isArray(discography) || discography.length === 0)
        return [];
    const cap = Math.max(0, maxBadges);
    const stripEssential = (item) => {
        if (!item || typeof item !== 'object')
            return item;
        if (!('isEssential' in item))
            return { ...item };
        const { isEssential: _dropped, ...rest } = item;
        return rest;
    };
    if (discography.length <= 3 || cap === 0) {
        return discography.map(stripEssential);
    }
    const picks = Array.isArray(essentialAlbums)
        ? essentialAlbums
            .filter((t) => typeof t === 'string')
            .map((t) => t.trim())
            .filter((t) => t.length > 0)
        : [];
    if (picks.length === 0) {
        let kept = 0;
        return discography.map((item) => {
            if (item?.isEssential === true && kept < cap) {
                kept++;
                return { ...item, isEssential: true };
            }
            return stripEssential(item);
        });
    }
    const matchedIndices = new Set();
    const isExactPickMatch = (itemTitle, pickClean, pickNorm, pickSymbol) => {
        const itemNorm = normalizeAlbumTitle((0, exports.cleanCollectionTitle)(itemTitle) || itemTitle);
        if (pickNorm.length === 0) {
            return pickSymbol.length > 0 && itemNorm.length === 0 && (0, exports.normalizeSymbolTitle)(itemTitle) === pickSymbol;
        }
        if (pickNorm.length >= 2 && itemNorm === pickNorm) {
            return true;
        }
        const rawItemNorm = normalizeAlbumTitle(itemTitle);
        return pickNorm.length >= 2 && rawItemNorm === pickNorm && (0, exports.cleanCollectionTitle)(itemTitle).toLowerCase() === pickClean.toLowerCase();
    };
    const isFuzzyPickMatch = (itemTitle, pick, pickNorm, pickQueryNorm) => {
        if (titlesMatchFuzzy(itemTitle, pick))
            return true;
        const itemQueryNorm = normalizeAlbumTitle((0, exports.cleanSongQueryAlbumTitle)(itemTitle));
        if (pickQueryNorm.length >= 3 && itemQueryNorm === pickQueryNorm) {
            return true;
        }
        if (/\s+\/\s+/.test(itemTitle) || /\s+\/\s+/.test(pick)) {
            const itemSides = /\s+\/\s+/.test(itemTitle) ? getCleanVinylSideVariants(itemTitle) : [itemTitle];
            const pickSides = /\s+\/\s+/.test(pick) ? getCleanVinylSideVariants(pick) : [pick];
            for (const iSide of itemSides) {
                for (const pSide of pickSides) {
                    const iNorm = normalizeAlbumTitle(iSide);
                    const pNorm = normalizeAlbumTitle(pSide);
                    if (iNorm.length >= 3 && pNorm.length >= 3 && (iNorm === pNorm || titlesMatchFuzzy(iSide, pSide))) {
                        return true;
                    }
                }
            }
        }
        const itemNorm = normalizeAlbumTitle((0, exports.cleanCollectionTitle)(itemTitle) || itemTitle);
        if (itemNorm.length >= 6 && pickNorm.length >= 6) {
            const lenRatio = Math.min(itemNorm.length, pickNorm.length) / Math.max(itemNorm.length, pickNorm.length);
            if (lenRatio >= 0.65 && (itemNorm.includes(pickNorm) || pickNorm.includes(itemNorm))) {
                return true;
            }
        }
        return false;
    };
    for (const pick of picks) {
        if (matchedIndices.size >= cap)
            break;
        const pickClean = (0, exports.cleanCollectionTitle)(pick) || pick;
        const pickNorm = normalizeAlbumTitle(pickClean);
        const pickSymbol = pickNorm.length === 0 ? (0, exports.normalizeSymbolTitle)(pick) : '';
        const pickQueryNorm = normalizeAlbumTitle((0, exports.cleanSongQueryAlbumTitle)(pick));
        let matchedIdx = -1;
        for (let i = 0; i < discography.length; i++) {
            if (matchedIndices.has(i))
                continue;
            const itemTitle = String(discography[i]?.albumName || '').trim();
            if (!itemTitle)
                continue;
            if (isExactPickMatch(itemTitle, pickClean, pickNorm, pickSymbol)) {
                matchedIdx = i;
                break;
            }
        }
        if (matchedIdx === -1) {
            for (let i = 0; i < discography.length; i++) {
                if (matchedIndices.has(i))
                    continue;
                const itemTitle = String(discography[i]?.albumName || '').trim();
                if (!itemTitle)
                    continue;
                if (isFuzzyPickMatch(itemTitle, pick, pickNorm, pickQueryNorm)) {
                    matchedIdx = i;
                    break;
                }
            }
        }
        if (matchedIdx !== -1) {
            matchedIndices.add(matchedIdx);
        }
    }
    return discography.map((item, idx) => matchedIndices.has(idx) ? { ...stripEssential(item), isEssential: true } : stripEssential(item));
};
exports.applyEssentialAlbumBadges = applyEssentialAlbumBadges;
const diagnoseDroppedLlmAlbum = (item, rawItunesCollections, sanityAlbumSet, itemNorm, itemSymbolKey, zceneYear) => {
    const rawMatch = rawItunesCollections.find((alb) => {
        const rawTitle = String(alb?.collectionName || '');
        if (!rawTitle)
            return false;
        const albNorm = normalizeAlbumTitle(rawTitle);
        const rawAlbYear = alb.releaseDate ? new Date(alb.releaseDate).getFullYear() : undefined;
        const albYear = rawAlbYear && !isNaN(rawAlbYear) ? rawAlbYear : undefined;
        if (itemNorm.length === 0) {
            return albNorm.length === 0 && itemSymbolKey.length > 0 && (0, exports.normalizeSymbolTitle)(rawTitle) === itemSymbolKey;
        }
        if (albNorm === itemNorm)
            return true;
        return titlesMatchFuzzy(rawTitle, item.albumName, albYear, zceneYear);
    });
    if (!rawMatch) {
        return `not_in_itunes_catalog (rawCollections=${rawItunesCollections.length})`;
    }
    const rawGenre = String(rawMatch.primaryGenreName || 'unknown').trim() || 'unknown';
    const rawYearNum = rawMatch.releaseDate ? new Date(rawMatch.releaseDate).getFullYear() : undefined;
    const rawYearStr = rawYearNum && !isNaN(rawYearNum) ? String(rawYearNum) : 'unknown';
    if (!sanityAlbumSet.has(rawMatch)) {
        return `filtered_by_genre_or_era (iTunes: "${rawMatch.collectionName}", genre="${rawGenre}", year=${rawYearStr})`;
    }
    return `uncorroborated_or_year_mismatch (iTunes: "${rawMatch.collectionName}", genre="${rawGenre}", year=${rawYearStr})`;
};
const reconcileDiscographyWithITunesDetailed = (llmDiscography, itunesAlbums, cleanArtistName, context, options) => {
    const emitDropLogs = options?.emitDropLogs !== false;
    if (!Array.isArray(itunesAlbums) || itunesAlbums.length === 0) {
        const deduped = (0, exports.deduplicateDiscographyItems)(llmDiscography || [], cleanArtistName);
        return {
            reconciled: deduped,
            matchedLlmCount: deduped.length,
            unmatchedLlmCount: 0,
            dropWarnings: [],
            sanityCollectionCount: 0,
        };
    }
    const rawItunesCollections = itunesAlbums.filter((alb) => alb && alb.wrapperType === 'collection');
    const sanityAlbums = (0, exports.filterConflatedArtistCollections)(itunesAlbums, context, llmDiscography, cleanArtistName);
    const sanityAlbumSet = new Set(sanityAlbums);
    const sanityYears = sanityAlbums
        .map((alb) => {
        const y = alb?.releaseDate ? new Date(alb.releaseDate).getFullYear() : undefined;
        return y && !isNaN(y) ? y : undefined;
    })
        .filter((y) => y !== undefined);
    const earliestSanityYear = sanityYears.length > 0 ? Math.min(...sanityYears) : undefined;
    const validItunesCollections = [];
    const seenCollectionIds = new Set();
    const seenTitleYearKeys = new Set();
    const seenAnyTitleKeys = new Set();
    for (const alb of sanityAlbums) {
        if (alb.wrapperType !== 'collection')
            continue;
        const rawTitle = alb.collectionName || '';
        if (!rawTitle)
            continue;
        const cleanTitle = (0, exports.cleanCollectionTitle)(rawTitle);
        const normTitle = normalizeAlbumTitle(rawTitle);
        const isSymbolOnly = normTitle.length === 0;
        const symbolKey = isSymbolOnly ? (0, exports.normalizeSymbolTitle)(rawTitle) : '';
        if (isSymbolOnly) {
            if (symbolKey.length === 0)
                continue;
        }
        else {
            if (normTitle.length < 2)
                continue;
            if (GENERIC_ALBUM_TITLES.has(cleanTitle.toLowerCase().trim()))
                continue;
        }
        const isBareSelfTitled = !isSymbolOnly &&
            isSelfTitledAlbumMatch(normTitle, cleanArtistName) &&
            !hasQualifyingDescriptor(rawTitle);
        const rawYear = alb.releaseDate ? new Date(alb.releaseDate).getFullYear() : undefined;
        const year = rawYear && !isNaN(rawYear) ? String(rawYear) : undefined;
        const numericCollectionId = Number(alb.collectionId);
        const validCollectionId = numericCollectionId > 0 && !isNaN(numericCollectionId) ? numericCollectionId : undefined;
        if (validCollectionId !== undefined && seenCollectionIds.has(validCollectionId))
            continue;
        const dedupKeyBase = isSymbolOnly ? `sym:${symbolKey}` : normTitle;
        const titleYearKey = `${dedupKeyBase}::${year || ''}`;
        if (year) {
            if (seenTitleYearKeys.has(titleYearKey))
                continue;
        }
        else {
            if (seenAnyTitleKeys.has(dedupKeyBase))
                continue;
        }
        if (validCollectionId !== undefined)
            seenCollectionIds.add(validCollectionId);
        seenTitleYearKeys.add(titleYearKey);
        seenAnyTitleKeys.add(dedupKeyBase);
        validItunesCollections.push({
            rawTitle,
            cleanTitle,
            normTitle,
            symbolKey,
            isBareSelfTitled,
            isSymbolOnly,
            year,
            trackCount: Number(alb.trackCount) || 0,
            releaseDate: alb.releaseDate,
            collectionId: validCollectionId
        });
    }
    const consumedCollectionIds = new Set();
    const consumedTitleYearKeys = new Set();
    const consumedNonSelfTitledKeys = new Set();
    const getAlbumKeyBase = (alb) => alb.isSymbolOnly ? `sym:${alb.symbolKey}` : alb.normTitle;
    const isAnySelfTitled = (alb) => alb.isBareSelfTitled || (!alb.isSymbolOnly && isSelfTitledAlbumMatch(alb.normTitle, cleanArtistName));
    const isItunesAlbConsumed = (alb) => {
        if (alb.collectionId !== undefined && consumedCollectionIds.has(alb.collectionId))
            return true;
        const keyBase = getAlbumKeyBase(alb);
        if (!isAnySelfTitled(alb) && consumedNonSelfTitledKeys.has(keyBase))
            return true;
        const key = `${keyBase}::${alb.year || ''}`;
        if (consumedTitleYearKeys.has(key))
            return true;
        if (!alb.year && Array.from(consumedTitleYearKeys).some((k) => k.startsWith(`${keyBase}::`))) {
            return true;
        }
        return false;
    };
    const markItunesAlbConsumed = (alb) => {
        if (alb.collectionId !== undefined)
            consumedCollectionIds.add(alb.collectionId);
        const keyBase = getAlbumKeyBase(alb);
        consumedTitleYearKeys.add(`${keyBase}::${alb.year || ''}`);
        if (!isAnySelfTitled(alb)) {
            consumedNonSelfTitledKeys.add(keyBase);
        }
    };
    const validLlmEntries = [];
    if (Array.isArray(llmDiscography)) {
        for (const item of llmDiscography) {
            if (!item || !item.albumName)
                continue;
            const parsedYear = item.releaseYear ? parseInt(item.releaseYear, 10) : undefined;
            const zceneYear = parsedYear !== undefined && !isNaN(parsedYear) ? parsedYear : undefined;
            const itemNorm = normalizeAlbumTitle(item.albumName);
            const itemIsSymbolOnly = itemNorm.length === 0;
            const itemSymbolKey = itemIsSymbolOnly ? (0, exports.normalizeSymbolTitle)(item.albumName) : '';
            const itemIsBareSelfTitled = !itemIsSymbolOnly &&
                isSelfTitledAlbumMatch(itemNorm, cleanArtistName) &&
                !hasQualifyingDescriptor(item.albumName);
            validLlmEntries.push({
                item,
                zceneYear,
                itemNorm,
                itemIsSymbolOnly,
                itemSymbolKey,
                itemIsBareSelfTitled,
            });
        }
    }
    const matchedByIndex = new Array(validLlmEntries.length).fill(null);
    let normalMatchedCount = 0;
    // Phase 1: Reconcile all normal (non-bare-self-titled, non-symbol-only) albums first.
    for (let i = 0; i < validLlmEntries.length; i++) {
        const entry = validLlmEntries[i];
        if (entry.itemIsBareSelfTitled || entry.itemIsSymbolOnly)
            continue;
        let matchedItunes = null;
        // Pass 1: Prefer unconsumed exact normalized title match (with year agreement when multiple years exist)
        for (const itunesAlb of validItunesCollections) {
            if (itunesAlb.isBareSelfTitled || itunesAlb.isSymbolOnly)
                continue;
            if (isItunesAlbConsumed(itunesAlb))
                continue;
            if (itunesAlb.normTitle === entry.itemNorm) {
                const itunesYear = itunesAlb.year ? parseInt(itunesAlb.year, 10) : undefined;
                if (!entry.zceneYear || !itunesYear || Math.abs(itunesYear - entry.zceneYear) <= 1) {
                    matchedItunes = itunesAlb;
                    break;
                }
            }
        }
        // Pass 2: Fallback to unconsumed fuzzy match (strictly excludes bare self-titled and symbol-only collections)
        if (!matchedItunes) {
            for (const itunesAlb of validItunesCollections) {
                if (itunesAlb.isBareSelfTitled || itunesAlb.isSymbolOnly)
                    continue;
                if (isItunesAlbConsumed(itunesAlb))
                    continue;
                const itunesYear = itunesAlb.year ? parseInt(itunesAlb.year, 10) : undefined;
                let isMatch = titlesMatchFuzzy(itunesAlb.rawTitle, entry.item.albumName, itunesYear, entry.zceneYear);
                if (!isMatch && /\s+\/\s+/.test(entry.item.albumName)) {
                    const sides = getCleanVinylSideVariants(entry.item.albumName);
                    for (const side of sides) {
                        const sideNorm = normalizeAlbumTitle(side);
                        if (sideNorm.length < 3 || GENERIC_ALBUM_TITLES.has(side.toLowerCase().trim()))
                            continue;
                        if (isSelfTitledAlbumMatch(sideNorm, cleanArtistName) && !hasQualifyingDescriptor(side))
                            continue;
                        if (titlesMatchFuzzy(itunesAlb.rawTitle, side, itunesYear, entry.zceneYear)) {
                            isMatch = true;
                            break;
                        }
                    }
                }
                if (isMatch) {
                    matchedItunes = itunesAlb;
                    break;
                }
            }
        }
        if (matchedItunes) {
            matchedByIndex[i] = {
                albumName: matchedItunes.cleanTitle || matchedItunes.rawTitle,
                releaseYear: matchedItunes.year || entry.item.releaseYear || '',
                ...(matchedItunes.collectionId ? { itunesCollectionId: matchedItunes.collectionId } : {})
            };
            markItunesAlbConsumed(matchedItunes);
            normalMatchedCount++;
        }
    }
    // Phase 1.5: Tier-1 Triple-Locked Exact-Title + Exact-Year Rescue (delta === 0).
    // Strictly bounded to Tier-1 verified itunesArtistId profiles that ALREADY corroborated >= 1 normal album
    // in Phase 1, rescuing genuine landmark LPs dropped only because Apple assigned an adjacent album-level genre
    // (e.g. Pop, Rock, Folk, Singer/Songwriter, New Age). Never modifies validItunesCollections or backfillPool.
    if (options?.allowTier1ExactTitleYearRescue && normalMatchedCount >= 1) {
        const foundedYearNum = parseFoundedYear(context?.foundedYear);
        for (let i = 0; i < validLlmEntries.length; i++) {
            if (matchedByIndex[i] !== null)
                continue;
            const entry = validLlmEntries[i];
            if (entry.itemIsBareSelfTitled || entry.itemIsSymbolOnly)
                continue;
            if (entry.itemNorm.length < 4)
                continue;
            const llmCleanLower = ((0, exports.cleanCollectionTitle)(entry.item.albumName) || entry.item.albumName).toLowerCase().trim();
            if (GENERIC_ALBUM_TITLES.has(llmCleanLower))
                continue;
            // Lock 7: Both years must be valid 4-digit integers with zero drift (delta === 0).
            if (entry.zceneYear === undefined || entry.zceneYear < 1900 || entry.zceneYear > 2100)
                continue;
            const llmAllowsSecondary = hasQualifyingDescriptor(entry.item.albumName) || SECONDARY_RELEASE_RE.test(entry.item.albumName);
            for (const alb of rawItunesCollections) {
                if (sanityAlbumSet.has(alb))
                    continue;
                const rawTitle = String(alb?.collectionName || '');
                if (!rawTitle)
                    continue;
                const cleanTitle = (0, exports.cleanCollectionTitle)(rawTitle);
                const albNorm = normalizeAlbumTitle(rawTitle);
                if (!albNorm || albNorm !== entry.itemNorm)
                    continue;
                if (GENERIC_ALBUM_TITLES.has(cleanTitle.toLowerCase().trim()))
                    continue;
                if (isSelfTitledAlbumMatch(albNorm, cleanArtistName) && !hasQualifyingDescriptor(rawTitle))
                    continue;
                const rawGenre = String(alb?.primaryGenreName || '').trim();
                const normAlbGenre = (0, exports.normalizeGenreText)(rawGenre);
                if (KARAOKE_TRIBUTE_BLOCK_RE.test(rawTitle) || KARAOKE_TRIBUTE_BLOCK_RE.test(rawGenre))
                    continue;
                if (normAlbGenre && NON_MUSICAL_APPLE_GENRE_TOKENS.some((t) => containsWord(normAlbGenre, t)))
                    continue;
                if (!llmAllowsSecondary && (SECONDARY_RELEASE_RE.test(rawTitle) || hasQualifyingDescriptor(rawTitle))) {
                    continue;
                }
                const trackCount = Number(alb?.trackCount) || 0;
                if (trackCount > 0 && trackCount < 4 && !llmAllowsSecondary)
                    continue;
                const rawYear = alb?.releaseDate ? new Date(alb.releaseDate).getFullYear() : undefined;
                const albYear = rawYear !== undefined && !isNaN(rawYear) ? rawYear : undefined;
                if (albYear === undefined || albYear !== entry.zceneYear)
                    continue;
                if (foundedYearNum !== undefined && albYear < foundedYearNum - 1)
                    continue;
                const numericCollectionId = Number(alb?.collectionId);
                const validCollectionId = numericCollectionId > 0 && !isNaN(numericCollectionId) ? numericCollectionId : undefined;
                if (validCollectionId !== undefined && consumedCollectionIds.has(validCollectionId))
                    continue;
                const titleYearKey = `${albNorm}::${albYear}`;
                if (consumedTitleYearKeys.has(titleYearKey))
                    continue;
                if (consumedNonSelfTitledKeys.has(albNorm))
                    continue;
                if (validCollectionId !== undefined)
                    consumedCollectionIds.add(validCollectionId);
                consumedTitleYearKeys.add(titleYearKey);
                consumedNonSelfTitledKeys.add(albNorm);
                matchedByIndex[i] = {
                    albumName: cleanTitle || rawTitle,
                    releaseYear: String(albYear),
                    ...(validCollectionId ? { itunesCollectionId: validCollectionId } : {})
                };
                break;
            }
        }
    }
    const qualifyingLlmTitles = (0, exports.getQualifyingDiscographyTitles)(llmDiscography, cleanArtistName);
    const canMatchGuardedSpecialTitle = normalMatchedCount >= 1 || qualifyingLlmTitles.length === 0;
    // Phase 2: Corroborated bare self-titled LP recovery & symbol-only title recovery.
    // Never runs Pass 2 year-blind fuzzy matching when normalMatchedCount === 0, preserving strict homonym fail-closed protection.
    if (canMatchGuardedSpecialTitle) {
        for (let i = 0; i < validLlmEntries.length; i++) {
            const entry = validLlmEntries[i];
            if (!entry.itemIsBareSelfTitled && !entry.itemIsSymbolOnly)
                continue;
            let matchedItunes = null;
            if (entry.itemIsBareSelfTitled) {
                // Exact ±1 year match against bare self-titled iTunes collections (preferring multi-track LPs >= 4 tracks first)
                const exactYearCandidates = validItunesCollections.filter((itunesAlb) => {
                    if (!itunesAlb.isBareSelfTitled || isItunesAlbConsumed(itunesAlb))
                        return false;
                    if (itunesAlb.normTitle !== entry.itemNorm)
                        return false;
                    const itunesYear = itunesAlb.year ? parseInt(itunesAlb.year, 10) : undefined;
                    return (entry.zceneYear !== undefined &&
                        itunesYear !== undefined &&
                        !isNaN(itunesYear) &&
                        Math.abs(itunesYear - entry.zceneYear) <= 1);
                });
                if (exactYearCandidates.length > 0) {
                    matchedItunes = exactYearCandidates.find((c) => c.trackCount >= 4) || exactYearCandidates[0];
                }
                else if (normalMatchedCount >= 1) {
                    // Reissue fallback ONLY when artist ID is already corroborated by >=1 normal album AND release is a multi-track LP/EP (>=4 tracks)
                    const reissueCandidates = validItunesCollections
                        .filter((itunesAlb) => itunesAlb.isBareSelfTitled &&
                        !isItunesAlbConsumed(itunesAlb) &&
                        itunesAlb.normTitle === entry.itemNorm &&
                        itunesAlb.trackCount >= 4)
                        .sort((a, b) => b.trackCount - a.trackCount);
                    if (reissueCandidates.length > 0) {
                        matchedItunes = reissueCandidates[0];
                    }
                }
            }
            else if (entry.itemIsSymbolOnly && entry.itemSymbolKey.length > 0) {
                // Strict exact symbol match + ±1 release year lock (e.g. Sigur Rós "( )", 2002)
                for (const itunesAlb of validItunesCollections) {
                    if (!itunesAlb.isSymbolOnly || isItunesAlbConsumed(itunesAlb))
                        continue;
                    if (itunesAlb.symbolKey !== entry.itemSymbolKey)
                        continue;
                    const itunesYear = itunesAlb.year ? parseInt(itunesAlb.year, 10) : undefined;
                    if (entry.zceneYear !== undefined &&
                        itunesYear !== undefined &&
                        !isNaN(itunesYear) &&
                        Math.abs(itunesYear - entry.zceneYear) <= 1) {
                        matchedItunes = itunesAlb;
                        break;
                    }
                }
            }
            if (matchedItunes) {
                matchedByIndex[i] = {
                    albumName: matchedItunes.cleanTitle || matchedItunes.rawTitle,
                    releaseYear: matchedItunes.year || entry.item.releaseYear || '',
                    ...(matchedItunes.collectionId ? { itunesCollectionId: matchedItunes.collectionId } : {})
                };
                markItunesAlbConsumed(matchedItunes);
            }
        }
    }
    // Assemble reconciled list in original LLM order and collect enriched drop diagnostics
    const reconciled = [];
    const dropWarnings = [];
    let matchedLlmCount = 0;
    let unmatchedLlmCount = 0;
    for (let i = 0; i < validLlmEntries.length; i++) {
        const matched = matchedByIndex[i];
        if (matched) {
            reconciled.push(matched);
            matchedLlmCount++;
        }
        else {
            unmatchedLlmCount++;
            const entry = validLlmEntries[i];
            const dropReason = diagnoseDroppedLlmAlbum(entry.item, rawItunesCollections, sanityAlbumSet, entry.itemNorm, entry.itemSymbolKey, entry.zceneYear);
            const warning = `[reconcileDiscographyWithITunes] Dropping unverified hallucinated album "${entry.item.albumName}" (${entry.item.releaseYear}) for ${cleanArtistName} [reason: ${dropReason}].`;
            dropWarnings.push(warning);
            if (emitDropLogs) {
                console.warn(warning);
            }
        }
    }
    // Backfill from authentic non-self-titled, non-symbol iTunes collections when at least one release
    // has been positively verified, when input LLM discography is empty/generic, OR when an unambiguous
    // electronic/DJ or Tier 3B track-anchored artist explicitly opts in (because Gemini cited mix CDs/12"s).
    const canBackfill = (reconciled.length >= 1) ||
        Boolean(options?.allowUnmatchedBackfill) ||
        (!llmDiscography || llmDiscography.length === 0) ||
        (qualifyingLlmTitles.length === 0);
    const backfillPool = validItunesCollections.filter((alb) => !alb.isBareSelfTitled && !alb.isSymbolOnly);
    let backfillLog;
    if (reconciled.length < 2 && backfillPool.length > 0 && canBackfill) {
        backfillPool.sort((a, b) => {
            const aMulti = a.trackCount >= 4 ? 0 : 1;
            const bMulti = b.trackCount >= 4 ? 0 : 1;
            if (aMulti !== bMulti)
                return aMulti - bMulti;
            const dateA = a.releaseDate ? new Date(a.releaseDate).getTime() : 0;
            const dateB = b.releaseDate ? new Date(b.releaseDate).getTime() : 0;
            return dateA - dateB;
        });
        for (const alb of backfillPool) {
            if (reconciled.length >= 3)
                break;
            if (!isItunesAlbConsumed(alb)) {
                reconciled.push({
                    albumName: alb.cleanTitle || alb.rawTitle,
                    releaseYear: alb.year || '',
                    ...(alb.collectionId ? { itunesCollectionId: alb.collectionId } : {})
                });
                markItunesAlbConsumed(alb);
            }
        }
        backfillLog = `[reconcileDiscographyWithITunes] Reconciled/Backfilled ${reconciled.length} verified collections from iTunes for ${cleanArtistName}: [${reconciled.map(r => `"${r.albumName}"`).join(', ')}]`;
        if (emitDropLogs) {
            console.log(backfillLog);
        }
    }
    return {
        reconciled: (0, exports.deduplicateDiscographyItems)(reconciled, cleanArtistName),
        matchedLlmCount,
        unmatchedLlmCount,
        dropWarnings,
        ...(backfillLog ? { backfillLog } : {}),
        sanityCollectionCount: validItunesCollections.length,
        earliestSanityYear,
    };
};
const reconcileDiscographyWithITunes = (llmDiscography, itunesAlbums, cleanArtistName, context) => {
    return reconcileDiscographyWithITunesDetailed(llmDiscography, itunesAlbums, cleanArtistName, context, { emitDropLogs: true }).reconciled;
};
exports.reconcileDiscographyWithITunes = reconcileDiscographyWithITunes;
/**
 * Post-verification 1-request secondary storefront reconciliation fallback:
 * Strictly runs AFTER an iTunes Artist ID is already verified (`primaryResult.reconciled.length >= 1`)
 * and at least 1 LLM album remains unmatched (`unmatchedLlmCount > 0`).
 * Queries GB for US artists or US for non-US artists purely to recover regional catalog entries
 * and returns recovered albums alongside `reconciled` for post-decoration `selectBestArtistArtwork`
 * without modifying the already-verified `itunesArtistId` and without weakening anti-hallucination.
 */
const finalizeVerifiedDiscographyWithSecondaryStorefront = async (params) => {
    const { artistId, resolvedPrimaryStorefront, primaryAlbums, primaryResult, llmDiscography, artistNameForReconcile, cleanArtistName, sanityContext, pacer, artistRateState, allowUnmatchedBackfill, allowTier1ExactTitleYearRescue, } = params;
    const emitFinalLogs = (res) => {
        if (res.backfillLog) {
            console.log(res.backfillLog);
        }
        for (const w of res.dropWarnings) {
            console.warn(w);
        }
    };
    if (artistRateState?.rateLimited ||
        artistRateState?.deadlineReached ||
        artistRateState?.perArtistCapReached ||
        artistRateState?.shouldTripPerArtistCap?.() ||
        primaryResult.reconciled.length < 1 ||
        primaryResult.unmatchedLlmCount <= 0 ||
        !Array.isArray(llmDiscography) ||
        llmDiscography.length === 0) {
        emitFinalLogs(primaryResult);
        return { reconciled: primaryResult.reconciled, albums: primaryAlbums };
    }
    const numericArtistId = Number(artistId);
    if (!numericArtistId || isNaN(numericArtistId) || numericArtistId <= 0) {
        emitFinalLogs(primaryResult);
        return { reconciled: primaryResult.reconciled, albums: primaryAlbums };
    }
    const secondaryStorefront = !resolvedPrimaryStorefront || resolvedPrimaryStorefront.toUpperCase() === 'US'
        ? 'GB'
        : undefined;
    const secondaryLabel = secondaryStorefront || 'US(default)';
    try {
        const countryParam = secondaryStorefront
            ? `&country=${encodeURIComponent(secondaryStorefront)}&lang=en_us`
            : '';
        const lookupUrl = `https://itunes.apple.com/lookup?id=${numericArtistId}&entity=album&limit=200${countryParam}`;
        const fetchRes = await fetchItunesJsonWithRetryDetailed(lookupUrl, 4000, pacer, artistRateState);
        const data = fetchRes.data;
        if (data && Array.isArray(data.results)) {
            const secondaryAlbums = data.results.filter((r) => r && r.wrapperType === 'collection' && String(r.artistId) === String(numericArtistId));
            const primaryCollectionIds = new Set();
            const primaryTitleYearKeys = new Set();
            for (const alb of primaryAlbums || []) {
                const cid = Number(alb?.collectionId);
                if (cid > 0 && !isNaN(cid))
                    primaryCollectionIds.add(cid);
                const normTitle = normalizeAlbumTitle(String(alb?.collectionName || ''));
                const rawYear = alb?.releaseDate ? new Date(alb.releaseDate).getFullYear() : undefined;
                const yearStr = rawYear && !isNaN(rawYear) ? String(rawYear) : '';
                if (normTitle) {
                    primaryTitleYearKeys.add(`${normTitle}::${yearStr}`);
                }
            }
            const novelSecondaryAlbums = secondaryAlbums.filter((alb) => {
                const cid = Number(alb?.collectionId);
                if (cid > 0 && !isNaN(cid)) {
                    return !primaryCollectionIds.has(cid);
                }
                const normTitle = normalizeAlbumTitle(String(alb?.collectionName || ''));
                const rawYear = alb?.releaseDate ? new Date(alb.releaseDate).getFullYear() : undefined;
                const yearStr = rawYear && !isNaN(rawYear) ? String(rawYear) : '';
                return normTitle ? !primaryTitleYearKeys.has(`${normTitle}::${yearStr}`) : false;
            });
            if (novelSecondaryAlbums.length > 0) {
                const mergedAlbums = [...primaryAlbums, ...novelSecondaryAlbums];
                const mergedResult = reconcileDiscographyWithITunesDetailed(llmDiscography, mergedAlbums, artistNameForReconcile, sanityContext, {
                    emitDropLogs: false,
                    allowUnmatchedBackfill,
                    allowTier1ExactTitleYearRescue,
                });
                if (mergedResult.matchedLlmCount > primaryResult.matchedLlmCount) {
                    const recoveredDelta = mergedResult.matchedLlmCount - primaryResult.matchedLlmCount;
                    console.log(`[scrapeImageUrlBackend] [Secondary Storefront Reconciliation | ${secondaryLabel}] "${cleanArtistName}" (iTunes ID: ${numericArtistId}) recovered ${recoveredDelta} additional verified release(s).`);
                    emitFinalLogs(mergedResult);
                    return { reconciled: mergedResult.reconciled, albums: mergedAlbums };
                }
            }
        }
    }
    catch (err) {
        console.warn(`[scrapeImageUrlBackend] [Secondary Storefront Reconciliation Error | ${secondaryLabel}] "${cleanArtistName}":`, err?.message || err);
    }
    emitFinalLogs(primaryResult);
    return { reconciled: primaryResult.reconciled, albums: primaryAlbums };
};
const verifyCandidateDiscography = async (candidate, cleanArtistName, discography, storefrontCountry, context, options) => {
    const validZceneAlbums = (0, exports.getQualifyingDiscographyTitles)(discography, cleanArtistName);
    const targetGenre = (context?.genre || '').trim();
    const targetSummary = (context?.summary || '').trim();
    const parsedFoundedYear = parseFoundedYear(context?.foundedYear);
    if (options?.artistRateState?.rateLimited) {
        return { candidate, matchCount: 0, matchedTitles: [], bestArtwork: null, albums: [], rateLimited: true };
    }
    if (options?.artistRateState?.deadlineReached) {
        return { candidate, matchCount: 0, matchedTitles: [], bestArtwork: null, albums: [], deadlineReached: true };
    }
    if (options?.artistRateState?.perArtistCapReached || options?.artistRateState?.shouldTripPerArtistCap?.()) {
        if (options?.artistRateState)
            options.artistRateState.perArtistCapReached = true;
        return { candidate, matchCount: 0, matchedTitles: [], bestArtwork: null, albums: [], perArtistCapReached: true };
    }
    if (validZceneAlbums.length === 0) {
        return { candidate, matchCount: 0, matchedTitles: [], bestArtwork: null, albums: [] };
    }
    try {
        const countryParam = storefrontCountry ? `&country=${encodeURIComponent(storefrontCountry)}&lang=en_us` : '';
        const lookupUrl = `https://itunes.apple.com/lookup?id=${candidate.artistId}&entity=album&limit=200${countryParam}`;
        const fetchRes = await fetchItunesJsonWithRetryDetailed(lookupUrl, 4000, options?.pacer, options?.artistRateState);
        if (fetchRes.rateLimited) {
            return { candidate, matchCount: 0, matchedTitles: [], bestArtwork: null, albums: [], rateLimited: true };
        }
        if (fetchRes.deadlineReached) {
            return { candidate, matchCount: 0, matchedTitles: [], bestArtwork: null, albums: [], deadlineReached: true };
        }
        if (fetchRes.perArtistCapReached) {
            return { candidate, matchCount: 0, matchedTitles: [], bestArtwork: null, albums: [], perArtistCapReached: true };
        }
        const data = fetchRes.data;
        if (data) {
            const albums = (data.results || []).filter((r) => r.wrapperType === 'collection' && String(r.artistId) === String(candidate.artistId));
            const matchedZceneTitles = new Set();
            const soundtrackMatchedTitles = new Set();
            let bestArtwork = null;
            let soundtrackBestArtwork = null;
            const catalogHasStrictGenreMatch = Boolean(targetGenre || targetSummary) &&
                albums.some((a) => (0, exports.evaluateGenreMatch)(String(a?.primaryGenreName || '').trim(), targetGenre, targetSummary));
            const qualifyingMistagDiscography = validZceneAlbums.map((v) => ({
                albumName: v.raw,
                releaseYear: v.year !== undefined ? String(v.year) : '',
            }));
            for (const alb of albums) {
                const albTitle = alb.collectionName || '';
                const normItunes = normalizeAlbumTitle(albTitle);
                if (normItunes.length < 3)
                    continue;
                if (GENERIC_ALBUM_TITLES.has(albTitle.toLowerCase().trim()))
                    continue;
                if (isSelfTitledAlbumMatch(normItunes, cleanArtistName) && !hasQualifyingDescriptor(albTitle))
                    continue;
                const albGenre = String(alb.primaryGenreName || '').trim();
                let isSoundtrackCandidate = false;
                if (albGenre &&
                    (targetGenre || targetSummary) &&
                    !(0, exports.evaluateGenreMatch)(albGenre, targetGenre, targetSummary) &&
                    !(0, exports.isCatalogCorroboratedNonHostileGenre)(albGenre, targetGenre || undefined)) {
                    const isDistributorMistag = catalogHasStrictGenreMatch &&
                        (0, exports.isCorroboratedDistributorHardcoreMistag)(alb, context, qualifyingMistagDiscography);
                    if (!isDistributorMistag) {
                        if ((0, exports.normalizeGenreText)(albGenre) === 'soundtrack') {
                            isSoundtrackCandidate = true;
                        }
                        else {
                            continue;
                        }
                    }
                }
                const rawAlbYear = alb.releaseDate ? new Date(alb.releaseDate).getFullYear() : undefined;
                const albYear = rawAlbYear && !isNaN(rawAlbYear) ? rawAlbYear : undefined;
                if (parsedFoundedYear !== undefined && albYear !== undefined && albYear < parsedFoundedYear - 1) {
                    continue;
                }
                for (const zceneAlb of validZceneAlbums) {
                    if (isSoundtrackCandidate) {
                        if (isStrictSoundtrackTitleYearMatch(albTitle, albYear, zceneAlb.raw, zceneAlb.year, cleanArtistName)) {
                            soundtrackMatchedTitles.add(zceneAlb.raw);
                            if (!soundtrackBestArtwork && alb.artworkUrl100) {
                                soundtrackBestArtwork = alb.artworkUrl100.replace('100x100bb', '600x600bb');
                            }
                            break;
                        }
                        continue;
                    }
                    let isMatch = titlesMatchFuzzy(albTitle, zceneAlb.raw, albYear, zceneAlb.year);
                    if (!isMatch && /\s+\/\s+/.test(zceneAlb.raw)) {
                        const sides = getCleanVinylSideVariants(zceneAlb.raw);
                        for (const side of sides) {
                            const sideNorm = normalizeAlbumTitle(side);
                            if (sideNorm.length < 3 || GENERIC_ALBUM_TITLES.has(side.toLowerCase().trim()))
                                continue;
                            if (isSelfTitledAlbumMatch(sideNorm, cleanArtistName) && !hasQualifyingDescriptor(side))
                                continue;
                            if (titlesMatchFuzzy(albTitle, side, albYear, zceneAlb.year)) {
                                isMatch = true;
                                break;
                            }
                        }
                    }
                    if (isMatch) {
                        matchedZceneTitles.add(zceneAlb.raw);
                        if (!bestArtwork && alb.artworkUrl100) {
                            bestArtwork = alb.artworkUrl100.replace('100x100bb', '600x600bb');
                        }
                        break;
                    }
                }
            }
            if (soundtrackMatchedTitles.size > 0) {
                const distinctTotal = new Set([...matchedZceneTitles, ...soundtrackMatchedTitles]);
                if (distinctTotal.size >= 2) {
                    for (const stTitle of soundtrackMatchedTitles) {
                        matchedZceneTitles.add(stTitle);
                    }
                    if (!bestArtwork && soundtrackBestArtwork) {
                        bestArtwork = soundtrackBestArtwork;
                    }
                }
            }
            const uniqueMatches = Array.from(matchedZceneTitles);
            return {
                candidate,
                matchCount: uniqueMatches.length,
                matchedTitles: uniqueMatches,
                bestArtwork,
                albums
            };
        }
    }
    catch (err) {
        // Graceful fallback to 0 matches
    }
    return { candidate, matchCount: 0, matchedTitles: [], bestArtwork: null, albums: [] };
};
const isQualifyingMatch = (verification) => {
    if (verification.matchCount === 0)
        return false;
    const hasStrongTitle = verification.matchedTitles.some(title => {
        const words = title.trim().split(/\s+/);
        return words.length >= 2 || title.length >= 8;
    });
    if (hasStrongTitle)
        return true;
    return verification.matchCount >= 2;
};
const CLASSICAL_JUNK_COMPILATION_RE = /\b(100\s+(?:best|greatest|essential|classical|most)|50\s+(?:best|greatest|essential|classical)|99\s+(?:most|dark|best)|most\s+relaxing|relaxing\s+classical|study\s+music|sleep\s+music|for\s+babies|baby\s+sleep|classical\s+for\s+(?:studying|reading|sleep|focus|work|babies)|brain\s+power|ambient\s+piano|piano\s+covers?|lullaby|lullabies)\b/i;
const CLASSICAL_FORM_RE = /\b(symphon(?:y|ies)|concert(?:o|os)|sonat(?:a|as)|quartet(?:s)?|quintet(?:s)?|septet(?:s)?|requiem|mass|opera|preludes?|etudes?|nocturnes?|variations?|suites?|oratorio|cantatas?|overtures?|lieder|complete|works|winterreise|zauberflote|creation|velocity)\b/i;
const STRICT_DISAMBIGUATION_CLASSICAL_SURNAMES = new Set(['bach', 'strauss', 'schumann', 'scarlatti']);
const DEFAULT_CANONICAL_GIVEN_BY_SURNAME = {
    bach: ['johann', 'sebastian'],
    schumann: ['robert'],
    scarlatti: ['domenico'],
};
const NOBILIARY_PARTICLES = new Set(['van', 'von', 'de', 'di', 'da', 'del', 'della', 'la', 'le', 'du']);
const GENERATIONAL_SUFFIXES = new Set(['i', 'ii', 'iii', 'iv', 'jr', 'sr', 'elder', 'younger']);
const CLASSICAL_STRUCTURAL_STOP_WORDS = new Set([
    'by', 'of', 'the', 'a', 'an', 'for', 'with', 'and', 'in', 'on', 'to', 'from', 'at',
    'plays', 'play', 'conducts', 'conducted', 'performs', 'performed', 'interprets', 'sings',
    'complete', 'works', 'music', 'masterpieces', 'essentials', 'essential', 'best', 'greatest',
    'very', 'discover', 'meet', 'introducing', 'tribute', 'homage', 'edition', 'collection',
    'vol', 'volume', 'no', 'op', 'feat', 'featuring', 'ensemble', 'orchestra', 'philharmonic',
    'symphony', 'trio', 'quartet', 'quintet', 'choir', 'chorus', 'solo', 'piano', 'violin',
    'cello', 'organ', 'guitar', 'harpsichord', 'flute', 'clarinet', 'trumpet', 'concerto',
    'sonata', 'requiem', 'mass', 'opera', 'live', 'classical', 'baroque', 'romantic',
]);
const foldClassicalText = (raw) => String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .replace(/ø/g, 'o')
    .toLowerCase();
const parseClassicalComposerIdentity = (artistName) => {
    const fullFolded = foldClassicalText(artistName)
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    const rawTokens = fullFolded ? fullFolded.split(' ') : [];
    let generation = null;
    const tokens = [...rawTokens];
    if (tokens.length >= 2 && GENERATIONAL_SUFFIXES.has(tokens[tokens.length - 1])) {
        generation = tokens.pop();
    }
    const surname = tokens.length > 0 ? tokens[tokens.length - 1] : '';
    const preceding = tokens.slice(0, Math.max(0, tokens.length - 1));
    const givenTokens = preceding.filter((t) => !NOBILIARY_PARTICLES.has(t) && t.length > 0);
    const compactInitials = givenTokens.map((t) => t[0]).join('');
    let isStrictDisambiguationMember = false;
    if (surname && STRICT_DISAMBIGUATION_CLASSICAL_SURNAMES.has(surname)) {
        const defaultGiven = DEFAULT_CANONICAL_GIVEN_BY_SURNAME[surname];
        if (!defaultGiven) {
            isStrictDisambiguationMember = true;
        }
        else {
            const defaultCompact = defaultGiven.map((dg) => dg[0]).join('');
            const matchesDefault = (givenTokens.length > 0 && defaultGiven.every((dg) => givenTokens.includes(dg))) ||
                (Boolean(compactInitials) && compactInitials === defaultCompact);
            if (!matchesDefault) {
                isStrictDisambiguationMember = true;
            }
        }
    }
    return {
        fullFolded,
        surname,
        givenTokens,
        compactInitials,
        generation,
        isStrictDisambiguationMember,
    };
};
exports.parseClassicalComposerIdentity = parseClassicalComposerIdentity;
const evaluateClassicalClauseNameMatch = (text, identity) => {
    const result = {
        hasSurname: false,
        hasConflict: false,
        hasPositiveGivenOrInitialMatch: false,
        hasGenerationConflict: false,
    };
    if (!text || !identity.surname)
        return result;
    const folded = foldClassicalText(text);
    const clauses = folded.split(/[:;,\-\(\)\[\]\/&|+]/);
    for (const rawClause of clauses) {
        // Preserve spaced initials like "c.p.e." as individual single-letter tokens before word matching
        const spaced = rawClause
            .replace(/\./g, ' ')
            .replace(/[^a-z0-9\s]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
        if (!spaced)
            continue;
        const words = spaced.split(' ');
        for (let i = 0; i < words.length; i++) {
            if (words[i] !== identity.surname)
                continue;
            result.hasSurname = true;
            // Check generational suffix immediately following surname (e.g. "Strauss I" vs "Strauss II")
            const nextTok = words[i + 1];
            if (nextTok && GENERATIONAL_SUFFIXES.has(nextTok)) {
                if (identity.generation && nextTok !== identity.generation) {
                    result.hasGenerationConflict = true;
                }
            }
            // Walk leftward inside this clause up to 4 tokens until hitting a structural stop word
            const leftNameTokens = [];
            for (let j = i - 1; j >= 0 && leftNameTokens.length < 4; j--) {
                const tok = words[j];
                if (!tok || CLASSICAL_STRUCTURAL_STOP_WORDS.has(tok))
                    break;
                if (NOBILIARY_PARTICLES.has(tok))
                    continue;
                leftNameTokens.unshift(tok);
            }
            if (leftNameTokens.length === 0)
                continue;
            const allSingleLetters = leftNameTokens.every((t) => t.length === 1);
            const compactFoundInitials = allSingleLetters
                ? leftNameTokens.join('')
                : leftNameTokens.length === 1 && leftNameTokens[0].length <= 3 && identity.compactInitials.length >= 2
                    ? leftNameTokens[0]
                    : '';
            const identityIsAllInitials = identity.givenTokens.length > 0 && identity.givenTokens.every((t) => t.length === 1);
            const foundInitialsForCrossCompare = compactFoundInitials || leftNameTokens.map((t) => t[0]).join('');
            if ((compactFoundInitials || identityIsAllInitials) && identity.compactInitials) {
                if (foundInitialsForCrossCompare === identity.compactInitials ||
                    (compactFoundInitials.length === 1 && identity.compactInitials.startsWith(compactFoundInitials)) ||
                    (identityIsAllInitials && identity.compactInitials.length === 1 && foundInitialsForCrossCompare.startsWith(identity.compactInitials))) {
                    result.hasPositiveGivenOrInitialMatch = true;
                }
                else {
                    result.hasConflict = true;
                }
                continue;
            }
            const overlapsGiven = leftNameTokens.some((tok) => identity.givenTokens.includes(tok));
            if (overlapsGiven) {
                result.hasPositiveGivenOrInitialMatch = true;
            }
            else if (identity.givenTokens.length > 0) {
                result.hasConflict = true;
            }
        }
    }
    return result;
};
const matchesClassicalComposerCollection = (collection, identity) => {
    if (!collection || collection.wrapperType !== 'collection')
        return false;
    if (!identity.surname)
        return false;
    const rawTitle = String(collection.collectionName || '').trim();
    const rawArtist = String(collection.artistName || '').trim();
    const artwork100 = typeof collection.artworkUrl100 === 'string' ? collection.artworkUrl100.trim() : '';
    if (!rawTitle || !artwork100)
        return false;
    const primaryGenre = String(collection.primaryGenreName || '').trim();
    if (!primaryGenre || !(0, exports.evaluateGenreMatch)(primaryGenre, 'Classical', '')) {
        return false;
    }
    if (KARAOKE_TRIBUTE_BLOCK_RE.test(rawTitle) ||
        KARAOKE_TRIBUTE_BLOCK_RE.test(rawArtist) ||
        CLASSICAL_JUNK_COMPILATION_RE.test(rawTitle) ||
        CLASSICAL_JUNK_COMPILATION_RE.test(rawArtist)) {
        return false;
    }
    const foldedTitle = foldClassicalText(rawTitle).replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
    if (rawArtist.toLowerCase() === 'various artists') {
        const startsWithComposer = foldedTitle.startsWith(identity.surname + ' ') ||
            foldedTitle === identity.surname ||
            (identity.fullFolded.length > 0 && foldedTitle.startsWith(identity.fullFolded));
        if (!startsWithComposer) {
            return false;
        }
    }
    const titleCheck = evaluateClassicalClauseNameMatch(rawTitle, identity);
    const artistCheck = evaluateClassicalClauseNameMatch(rawArtist, identity);
    if (!titleCheck.hasSurname && !artistCheck.hasSurname) {
        return false;
    }
    if (titleCheck.hasConflict || artistCheck.hasConflict) {
        return false;
    }
    if (titleCheck.hasGenerationConflict || artistCheck.hasGenerationConflict) {
        return false;
    }
    if (identity.isStrictDisambiguationMember) {
        const hasPositiveMatch = titleCheck.hasPositiveGivenOrInitialMatch ||
            artistCheck.hasPositiveGivenOrInitialMatch;
        if (!hasPositiveMatch) {
            return false;
        }
    }
    return true;
};
exports.matchesClassicalComposerCollection = matchesClassicalComposerCollection;
const scoreClassicalComposerCollection = (collection, identity) => {
    const rawTitle = String(collection?.collectionName || '').trim();
    const rawArtist = String(collection?.artistName || '').trim();
    const trackCount = Number(collection?.trackCount) || 0;
    let score = 0;
    const titleCheck = evaluateClassicalClauseNameMatch(rawTitle, identity);
    const artistCheck = evaluateClassicalClauseNameMatch(rawArtist, identity);
    if (titleCheck.hasPositiveGivenOrInitialMatch || artistCheck.hasPositiveGivenOrInitialMatch) {
        score += 40;
    }
    const foldedTitle = foldClassicalText(rawTitle).replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
    if (foldedTitle.startsWith(identity.surname + ' ') ||
        (identity.fullFolded.length > 0 && foldedTitle.startsWith(identity.fullFolded))) {
        score += 30;
    }
    const isVariousArtists = rawArtist.toLowerCase() === 'various artists';
    if (!isVariousArtists) {
        score += 20;
    }
    if (CLASSICAL_FORM_RE.test(foldClassicalText(rawTitle))) {
        score += 15;
    }
    if (trackCount >= 4) {
        score += 10;
    }
    if (SECONDARY_RELEASE_RE.test(rawTitle) || isVariousArtists) {
        score -= 40;
    }
    if (HOLIDAY_ALBUM_RE.test(rawTitle) || SOUNDTRACK_ALBUM_RE.test(rawTitle)) {
        score -= 30;
    }
    return score;
};
exports.scoreClassicalComposerCollection = scoreClassicalComposerCollection;
const getArtistScrapeCapOptions = (isSeedEntity) => ({
    maxCallsPerArtist: isSeedEntity ? 12 : 9,
    perArtistMaxElapsedMs: isSeedEntity ? 120_000 : 90_000,
});
exports.getArtistScrapeCapOptions = getArtistScrapeCapOptions;
const createArtistScopedRateControl = (options) => {
    const basePacer = options?.pacer || (0, exports.createItunesPacer)({ minIntervalMs: 0, cooldownMs: 1200, maxCooldownRetries: 1 });
    const artistStartMs = basePacer.now();
    const maxArtistCalls = options?.maxCallsPerArtist;
    const maxArtistElapsedMs = options?.perArtistMaxElapsedMs;
    let artistDispatchCount = 0;
    const artistRateState = {
        rateLimited: false,
        deadlineReached: false,
        perArtistCapReached: false,
        shouldTripPerArtistCap: () => {
            if (artistRateState.perArtistCapReached)
                return true;
            if (typeof maxArtistCalls === 'number' && maxArtistCalls > 0 && artistDispatchCount >= maxArtistCalls) {
                artistRateState.perArtistCapReached = true;
                return true;
            }
            if (typeof maxArtistElapsedMs === 'number' && maxArtistElapsedMs > 0 && basePacer.now() - artistStartMs >= maxArtistElapsedMs) {
                artistRateState.perArtistCapReached = true;
                return true;
            }
            return false;
        },
    };
    const effectivePacer = typeof maxArtistCalls === 'number' || typeof maxArtistElapsedMs === 'number'
        ? {
            schedule: basePacer.schedule,
            triggerCooldown: basePacer.triggerCooldown,
            waitIfCoolingDown: basePacer.waitIfCoolingDown,
            markDispatch: () => {
                artistDispatchCount += 1;
                basePacer.markDispatch();
            },
            isPastDeadline: basePacer.isPastDeadline,
            now: basePacer.now,
            cooldownMs: basePacer.cooldownMs,
            maxCooldownRetries: basePacer.maxCooldownRetries,
        }
        : basePacer;
    const hasHardAbort = () => Boolean(artistRateState.rateLimited || artistRateState.deadlineReached);
    const shouldStopScraping = () => Boolean(artistRateState.rateLimited ||
        artistRateState.deadlineReached ||
        artistRateState.perArtistCapReached ||
        artistRateState.shouldTripPerArtistCap?.());
    return { effectivePacer, artistRateState, shouldStopScraping, hasHardAbort };
};
const scrapeClassicalComposerArtworkBackend = async (artistName, genre, discography, foundedYear, options) => {
    const cleanArtistName = (0, isoCountries_1.stripCountrySlug)(artistName).trim();
    const decoratedTextDiscography = (0, exports.applyEssentialAlbumBadges)((0, exports.sanitizeTextOnlyDiscography)(discography, cleanArtistName), options?.essentialAlbums, 2);
    const identity = (0, exports.parseClassicalComposerIdentity)(cleanArtistName);
    if (!identity.surname) {
        return {
            imageUrl: null,
            reconciledDiscography: decoratedTextDiscography,
            itunesArtistId: null,
            heroItunesCollectionId: null,
        };
    }
    const { effectivePacer, artistRateState, shouldStopScraping } = createArtistScopedRateControl(options);
    const evaluateClassicalResults = (results) => {
        const passing = (results || []).filter((r) => (0, exports.matchesClassicalComposerCollection)(r, identity));
        if (passing.length === 0)
            return null;
        const scored = passing.map((alb, idx) => ({
            alb,
            score: (0, exports.scoreClassicalComposerCollection)(alb, identity),
            idx,
        }));
        scored.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.idx - b.idx));
        return scored[0].alb;
    };
    let winningCollection = null;
    try {
        const primaryUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(cleanArtistName)}&entity=album&limit=25`;
        const primaryRes = await fetchItunesJsonWithRetryDetailed(primaryUrl, 4000, effectivePacer, artistRateState);
        if (!primaryRes.rateLimited && !primaryRes.deadlineReached && primaryRes.data) {
            winningCollection = evaluateClassicalResults(primaryRes.data.results || []);
        }
    }
    catch (err) {
        console.warn(`[scrapeImageUrlBackend] [Classical Fast-Path Error | US] "${cleanArtistName}":`, err?.message || err);
    }
    if (!winningCollection && !shouldStopScraping()) {
        const firstWorkTitle = discography?.[0]?.albumName ? (0, exports.cleanSongQueryAlbumTitle)(discography[0].albumName) : '';
        const fallbackTerm = firstWorkTitle
            ? `${identity.surname} ${firstWorkTitle}`.trim()
            : (identity.givenTokens.length >= 2 ? `${identity.givenTokens[0]} ${identity.surname}`.trim() : '');
        if (fallbackTerm && fallbackTerm.toLowerCase() !== cleanArtistName.toLowerCase()) {
            try {
                const fallbackUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(fallbackTerm)}&entity=album&limit=15`;
                const fallbackRes = await fetchItunesJsonWithRetryDetailed(fallbackUrl, 4000, effectivePacer, artistRateState);
                if (!fallbackRes.rateLimited && !fallbackRes.deadlineReached && fallbackRes.data) {
                    winningCollection = evaluateClassicalResults(fallbackRes.data.results || []);
                }
            }
            catch (err) {
                console.warn(`[scrapeImageUrlBackend] [Classical Fast-Path Fallback Error | US] "${cleanArtistName}":`, err?.message || err);
            }
        }
    }
    if (winningCollection && typeof winningCollection.artworkUrl100 === 'string') {
        const bestImageUrl = winningCollection.artworkUrl100.trim().replace('100x100bb', '600x600bb');
        const numericCollectionId = Number(winningCollection.collectionId);
        const heroItunesCollectionId = numericCollectionId > 0 && !isNaN(numericCollectionId) ? numericCollectionId : null;
        console.log(`[scrapeImageUrlBackend] [Classical Fast-Path Hit | US] "${cleanArtistName}" (genre='${genre}', founded='${foundedYear || ''}') matched "${winningCollection.collectionName}" (collectionId #${heroItunesCollectionId ?? 'none'}).`);
        return {
            imageUrl: bestImageUrl,
            reconciledDiscography: decoratedTextDiscography,
            itunesArtistId: null,
            heroItunesCollectionId,
        };
    }
    const reasonTag = artistRateState.rateLimited
        ? ' (rate-limited)'
        : artistRateState.deadlineReached
            ? ' (deadline-budget-reached)'
            : '';
    console.warn(`[scrapeImageUrlBackend] [Classical Fast-Path Miss | US] "${cleanArtistName}" (genre='${genre}', founded='${foundedYear || ''}') yielded 0 qualifying collections${reasonTag}.`);
    return {
        imageUrl: null,
        reconciledDiscography: decoratedTextDiscography,
        itunesArtistId: null,
        heroItunesCollectionId: null,
        ...(artistRateState.rateLimited ? { rateLimited: true } : {}),
        ...(artistRateState.deadlineReached ? { deadlineReached: true } : {}),
    };
};
const scrapeImageUrlBackend = async (artistName, type, genre, summary, origin, discography, countryIso, foundedYear, options) => {
    // Strategy: High-Speed Deterministic iTunes API (Artists Only)
    if (type === 'label') {
        return { imageUrl: null, reconciledDiscography: discography || [], itunesArtistId: null };
    }
    // Isolated Option A-Lite Fast-Path for pre-recording classical composers (< 1920)
    if ((0, genreNormalization_1.isPreRecordingClassicalComposer)(genre, foundedYear)) {
        return scrapeClassicalComposerArtworkBackend(artistName, genre, discography, foundedYear, options);
    }
    const decorateDiscography = (items) => (0, exports.applyEssentialAlbumBadges)(items, options?.essentialAlbums, 2);
    const { effectivePacer, artistRateState, shouldStopScraping, hasHardAbort } = createArtistScopedRateControl(options);
    // Rule 35 & Rule 38 Regional Storefront Routing:
    // Non-US artists query their regional ISO-3166-1 alpha-2 storefront (&country=ISO, e.g. TH, GB, JP)
    // FIRST before falling back to the default US storefront.
    const resolvedIso = (0, isoCountries_1.normalizeIsoCode)(countryIso) ||
        (origin ? (0, isoCountries_1.normalizeIsoCode)((0, exports.extractCountrySlug)(origin)) : null);
    let cleanArtistName = (0, isoCountries_1.stripCountrySlug)(artistName, resolvedIso || origin).trim();
    if (cleanArtistName.includes('-') && !cleanArtistName.includes(' ')) {
        cleanArtistName = (0, exports.titleCaseArtistId)(cleanArtistName);
    }
    const normName = exports.normalizeScraperArtistName;
    const sanityContext = { genre, summary, foundedYear };
    const parsedFoundedYear = parseFoundedYear(foundedYear);
    const { families: zceneGenreFamilies } = (0, exports.resolveGenreFamilies)((0, exports.normalizeGenreText)(genre), (0, exports.normalizeGenreText)(summary));
    const isTargetElectronic = zceneGenreFamilies.has('electronic');
    const qualifyingDiscography = (0, exports.getQualifyingDiscographyTitles)(discography, cleanArtistName);
    const requiresCatalogCorroboration = qualifyingDiscography.length > 0;
    const evaluateCatalogAndEra = (primaryResult, allowBackfill, unambiguousPreDigitalElectronic) => {
        const reconciled = primaryResult.reconciled;
        const hasVerifiedCatalog = reconciled.length > 0;
        if (!hasVerifiedCatalog) {
            return { hasVerifiedCatalog: false, passesGate: false };
        }
        if (requiresCatalogCorroboration && primaryResult.matchedLlmCount > 0) {
            return { hasVerifiedCatalog: true, passesGate: true };
        }
        if (requiresCatalogCorroboration && !allowBackfill) {
            return { hasVerifiedCatalog: true, passesGate: false };
        }
        const eraItems = primaryResult.earliestSanityYear !== undefined
            ? [...reconciled, { albumName: '__era_anchor__', releaseYear: String(primaryResult.earliestSanityYear) }]
            : reconciled;
        const maxDebutLagYears = parsedFoundedYear !== undefined &&
            parsedFoundedYear <= 1999 &&
            unambiguousPreDigitalElectronic &&
            reconciled.length >= 2
            ? 38
            : 10;
        return {
            hasVerifiedCatalog: true,
            passesGate: (0, exports.passesUncorroboratedEraGate)(eraItems, foundedYear, maxDebutLagYears),
        };
    };
    // Priority-0 Catalog-Verified Fast-Path for Pre-Flight Verified Seed IDs:
    // Honors pre-flight verified itunesArtistId in 1-2 paced calls while still enforcing
    // full Rule 38/40 artist-name, genre, era, and discography corroboration gates.
    // Fails closed into the standard 4-tier waterfall on any mismatch or miss.
    const preferredId = Number(options?.preferredItunesArtistId);
    if (Number.isFinite(preferredId) && preferredId > 0 && !shouldStopScraping()) {
        const prefFetch = await (0, exports.fetchArtistCollections)(preferredId, resolvedIso, sanityContext, { pacer: effectivePacer, artistRateState });
        if (!prefFetch.rateLimited && !prefFetch.deadlineReached && !prefFetch.perArtistCapReached && !hasHardAbort()) {
            let prefAlbums = prefFetch.albums || [];
            let prefArtwork = prefFetch.artwork;
            let prefHeroCollectionId = prefFetch.heroCollectionId ?? null;
            let prefStorefront = prefFetch.resolvedStorefront ??
                (resolvedIso && resolvedIso !== 'us' ? resolvedIso.toUpperCase() : undefined);
            if (prefAlbums.length > 0) {
                const albumArtistNames = Array.from(new Set(prefAlbums
                    .map((a) => String(a?.artistName || '').trim())
                    .filter((n) => n.length > 0 && n.toLowerCase() !== 'various artists')));
                const isExactNameMatch = albumArtistNames.some((n) => (0, exports.artistNamesMatchWithOptionalThe)(n, cleanArtistName, { normalizeConjunctions: true }));
                const isBackingBandNameMatch = !isExactNameMatch &&
                    albumArtistNames.some((n) => (0, exports.isFrontmanBackingBandMatch)(n, cleanArtistName));
                if (isExactNameMatch || isBackingBandNameMatch) {
                    let primaryResult = reconcileDiscographyWithITunesDetailed(discography || [], prefAlbums, cleanArtistName, sanityContext, {
                        emitDropLogs: false,
                        allowTier1ExactTitleYearRescue: isExactNameMatch,
                    });
                    // If regional storefront returned a partial/empty catalog for this pre-flight ID,
                    // merge default US catalog once BEFORE applying verification gates (max 2 calls total).
                    let didSecondaryUsMerge = false;
                    const needsUsMergeBeforeGate = Boolean(prefStorefront && prefStorefront.toUpperCase() !== 'US') &&
                        primaryResult.unmatchedLlmCount > 0 &&
                        (isBackingBandNameMatch ? primaryResult.matchedLlmCount < 2 : primaryResult.matchedLlmCount < 1);
                    if (needsUsMergeBeforeGate && !shouldStopScraping()) {
                        const usFetch = await (0, exports.fetchArtistCollections)(preferredId, undefined, sanityContext, { pacer: effectivePacer, artistRateState });
                        if (!usFetch.rateLimited && !usFetch.deadlineReached && !usFetch.perArtistCapReached && !hasHardAbort()) {
                            didSecondaryUsMerge = true;
                            const usAlbums = usFetch.albums || [];
                            if (usAlbums.length > 0) {
                                const seenIds = new Set(prefAlbums.map((a) => Number(a?.collectionId)).filter((id) => id > 0));
                                const novelUsAlbums = usAlbums.filter((a) => {
                                    const cid = Number(a?.collectionId);
                                    return !(cid > 0 && seenIds.has(cid));
                                });
                                if (novelUsAlbums.length > 0) {
                                    prefAlbums = [...prefAlbums, ...novelUsAlbums];
                                    if (!prefArtwork && usFetch.artwork) {
                                        prefArtwork = usFetch.artwork;
                                        prefHeroCollectionId = usFetch.heroCollectionId ?? prefHeroCollectionId;
                                    }
                                    primaryResult = reconcileDiscographyWithITunesDetailed(discography || [], prefAlbums, cleanArtistName, sanityContext, {
                                        emitDropLogs: false,
                                        allowTier1ExactTitleYearRescue: isExactNameMatch,
                                    });
                                    prefStorefront = undefined;
                                }
                            }
                        }
                    }
                    if (!hasHardAbort() && prefArtwork) {
                        const nonTributeAlbums = prefAlbums.filter((a) => !KARAOKE_TRIBUTE_BLOCK_RE.test(String(a?.collectionName || '')));
                        const genreOk = !(genre || summary) ||
                            nonTributeAlbums.some((a) => {
                                const ag = String(a?.primaryGenreName || '').trim();
                                return (!ag ||
                                    (0, exports.evaluateGenreMatch)(ag, genre, summary) ||
                                    (0, exports.isCatalogCorroboratedNonHostileGenre)(ag, genre || undefined));
                            });
                        let passesPriority0 = false;
                        if (genreOk) {
                            if (isExactNameMatch) {
                                const evalRes = evaluateCatalogAndEra(primaryResult, false, false);
                                passesPriority0 = evalRes.hasVerifiedCatalog && evalRes.passesGate;
                            }
                            else if (isBackingBandNameMatch) {
                                const matchedQualifyingRawTitles = qualifyingDiscography
                                    .filter((q) => primaryResult.reconciled.some((r) => titlesMatchFuzzy(r.albumName, q.raw)))
                                    .map((q) => q.raw);
                                passesPriority0 =
                                    qualifyingDiscography.length >= 2 &&
                                        primaryResult.reconciled.length >= 2 &&
                                        primaryResult.matchedLlmCount >= 2 &&
                                        hasYearOrReissueAlbumAnchor(prefAlbums, matchedQualifyingRawTitles, qualifyingDiscography);
                            }
                        }
                        if (passesPriority0) {
                            const finalized = didSecondaryUsMerge
                                ? { reconciled: primaryResult.reconciled, albums: prefAlbums }
                                : await finalizeVerifiedDiscographyWithSecondaryStorefront({
                                    artistId: preferredId,
                                    resolvedPrimaryStorefront: prefStorefront,
                                    primaryAlbums: prefAlbums,
                                    primaryResult,
                                    llmDiscography: discography || [],
                                    artistNameForReconcile: cleanArtistName,
                                    cleanArtistName,
                                    sanityContext,
                                    pacer: effectivePacer,
                                    artistRateState,
                                    allowTier1ExactTitleYearRescue: isExactNameMatch,
                                });
                            const decoratedDiscography = decorateDiscography(finalized.reconciled);
                            const bestArtwork = (0, exports.selectBestArtistArtworkWithCollection)(finalized.albums, decoratedDiscography, sanityContext);
                            const bestImageUrl = bestArtwork.imageUrl || prefArtwork;
                            const resolvedHeroCollectionId = bestArtwork.imageUrl ? bestArtwork.collectionId : prefHeroCollectionId;
                            const verifiedArtistName = (0, exports.resolveVerifiedItunesArtistDisplayName)(finalized.albums.map((a) => a?.artistName), cleanArtistName);
                            console.log(`[scrapeImageUrlBackend] [Priority-0 Pre-Flight ID Hit | ${prefStorefront || 'US(default)'}] "${cleanArtistName}" verified via pre-flight iTunes ID #${preferredId} (${isBackingBandNameMatch ? 'backing-band' : 'exact'}, ${decoratedDiscography.length} release(s)).`);
                            return {
                                imageUrl: bestImageUrl,
                                reconciledDiscography: decoratedDiscography,
                                itunesArtistId: preferredId,
                                heroItunesCollectionId: resolvedHeroCollectionId,
                                verifiedArtistName,
                            };
                        }
                    }
                }
            }
            if (!hasHardAbort() && !artistRateState.perArtistCapReached) {
                console.log(`[scrapeImageUrlBackend] [Priority-0 Pre-Flight ID Miss] "${cleanArtistName}" pre-flight iTunes ID #${preferredId} did not pass catalog verification; falling through to 4-tier waterfall.`);
            }
        }
    }
    const storefrontsToTry = resolvedIso && resolvedIso !== 'us' ? [resolvedIso.toUpperCase(), undefined] : [undefined];
    const regionalRejectedArtistIds = new Set();
    let regionalLeadingTheMissed = false;
    let regionalGeoMissed = false;
    for (const storefront of storefrontsToTry) {
        if (shouldStopScraping())
            break;
        const countryParam = storefront ? `&country=${encodeURIComponent(storefront)}&lang=en_us` : '';
        const storefrontLabel = storefront || 'US(default)';
        const rejectedStorefrontArtistIds = new Set();
        // --- Tier 1: Base Query & Strict Taxonomy Match ---
        let baseExactMatches = [];
        let primaryOptionalTheMatches = [];
        let articleVariantMatches = [];
        let backingBandMatches = [];
        const targetNorm = normName(cleanArtistName);
        const hasLeadingThe = /^the\s+/i.test(cleanArtistName);
        const bareWithoutThe = cleanArtistName.replace(/^the\s+/i, '').trim();
        const skipPrependingThe = /^(?:dj|mc)\s+/i.test(cleanArtistName) || /[&,\/]/.test(cleanArtistName);
        const articleVariantName = hasLeadingThe
            ? (normName(bareWithoutThe).length >= 3 && normName(bareWithoutThe) !== 'the' ? bareWithoutThe : null)
            : (!skipPrependingThe && targetNorm.length >= 3 ? `The ${cleanArtistName}` : null);
        try {
            const itunesUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(cleanArtistName)}&entity=musicArtist&limit=20${countryParam}`;
            const fetchRes = await fetchItunesJsonWithRetryDetailed(itunesUrl, 4000, effectivePacer, artistRateState);
            if (fetchRes.rateLimited || fetchRes.deadlineReached || fetchRes.perArtistCapReached || hasHardAbort())
                break;
            const data = fetchRes.data;
            if (data) {
                const results = data.results || [];
                baseExactMatches = results.filter((r) => normName(r.artistName) === targetNorm);
                primaryOptionalTheMatches = results.filter((r) => normName(r.artistName) !== targetNorm &&
                    (0, exports.artistNamesMatchWithOptionalThe)(r.artistName, cleanArtistName, {
                        requireMultiWordForOptionalThe: !requiresCatalogCorroboration,
                        normalizeConjunctions: true,
                    }));
                backingBandMatches = results.filter((r) => normName(r.artistName) !== targetNorm &&
                    !(0, exports.artistNamesMatchWithOptionalThe)(r.artistName, cleanArtistName, {
                        requireMultiWordForOptionalThe: !requiresCatalogCorroboration,
                        normalizeConjunctions: true,
                    }) &&
                    (0, exports.isFrontmanBackingBandMatch)(r.artistName, cleanArtistName));
                if (results.length > 0 && baseExactMatches.length === 0 && primaryOptionalTheMatches.length === 0) {
                    const sample = results
                        .slice(0, 3)
                        .map((r) => `'${r?.artistName || ''}'#${r?.artistId || '?'}`)
                        .join(', ');
                    console.log(`[scrapeImageUrlBackend] [Tier 1 Name Filter Miss | ${storefrontLabel}] "${cleanArtistName}" had ${results.length} raw iTunes result(s) but 0 exact name matches. Top raw: [${sample}]`);
                }
            }
        }
        catch (err) {
            console.warn(`[scrapeImageUrlBackend] iTunes search failed for "${cleanArtistName}" (${storefrontLabel}):`, err.message);
        }
        // V45.10 Spacing-collapsed fallback (e.g. "Lung Leg" -> "LungLeg") for clean 2-word names only
        const nameWords = cleanArtistName.trim().split(/\s+/).filter(Boolean);
        if (!shouldStopScraping() &&
            baseExactMatches.length === 0 &&
            nameWords.length === 2 &&
            !/[&,\/]/.test(cleanArtistName)) {
            const collapsedName = cleanArtistName.replace(/\s+/g, '');
            if (collapsedName && collapsedName !== cleanArtistName) {
                try {
                    const collapsedUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(collapsedName)}&entity=musicArtist&limit=20${countryParam}`;
                    const collapsedRes = await fetchItunesJsonWithRetryDetailed(collapsedUrl, 4000, effectivePacer, artistRateState);
                    if (collapsedRes.rateLimited || collapsedRes.deadlineReached || collapsedRes.perArtistCapReached || hasHardAbort())
                        break;
                    const collapsedData = collapsedRes.data;
                    if (collapsedData) {
                        baseExactMatches = (collapsedData.results || []).filter((r) => normName(r.artistName) === targetNorm);
                        if (baseExactMatches.length > 0) {
                            console.log(`[scrapeImageUrlBackend] [Tier 1 Spacing Fallback | ${storefrontLabel}] "${cleanArtistName}" recovered ${baseExactMatches.length} exact match(es) via "${collapsedName}".`);
                        }
                    }
                }
                catch (err) {
                    console.warn(`[scrapeImageUrlBackend] Spacing-collapsed iTunes search failed for "${collapsedName}" (${storefrontLabel}):`, err.message);
                }
            }
        }
        if (!storefront && regionalRejectedArtistIds.size > 0 && baseExactMatches.length > 0) {
            const novelUsBaseMatches = baseExactMatches.filter((r) => !regionalRejectedArtistIds.has(Number(r?.artistId)));
            if (novelUsBaseMatches.length === 0) {
                const skippedIds = baseExactMatches.map((r) => `#${r?.artistId}`).join(', ');
                console.log(`[scrapeImageUrlBackend] [US Tier 1 Dedupe] "${cleanArtistName}": all US Tier 1 exact match(es) (${skippedIds}) were already rejected on regional storefront; skipping Tier 1 re-evaluation and continuing US fallback tiers.`);
            }
            baseExactMatches = novelUsBaseMatches;
        }
        const evaluateTier1CandidateGroup = async (candidates, candidateArtistName) => {
            if (candidates.length === 0 || shouldStopScraping())
                return null;
            const strictMatches = candidates.filter(r => (0, exports.evaluateGenreMatch)(r.primaryGenreName, genre, summary));
            if (strictMatches.length === 1) {
                const winner = strictMatches[0];
                const isAppleElectronicId1050 = (0, exports.isAppleElectronicHardcoreGenre)(winner.primaryGenreName);
                const isUnambiguousElectronic = isTargetElectronic && (candidates.length === 1 || isAppleElectronicId1050);
                const { artwork, heroCollectionId, albums, resolvedStorefront, rateLimited, deadlineReached, perArtistCapReached } = await (0, exports.fetchArtistCollections)(winner.artistId, storefront, sanityContext, { pacer: effectivePacer, artistRateState });
                if (rateLimited || deadlineReached || perArtistCapReached || hasHardAbort())
                    return null;
                if (artwork) {
                    const primaryResult = reconcileDiscographyWithITunesDetailed(discography || [], albums, candidateArtistName, sanityContext, {
                        emitDropLogs: false,
                        allowUnmatchedBackfill: isUnambiguousElectronic,
                        allowTier1ExactTitleYearRescue: true,
                    });
                    const minSanityCollections = isAppleElectronicId1050 && candidates.length === 1 ? 1 : 2;
                    const hasElectronicCorroboration = isUnambiguousElectronic && primaryResult.sanityCollectionCount >= minSanityCollections;
                    const { hasVerifiedCatalog, passesGate } = evaluateCatalogAndEra(primaryResult, hasElectronicCorroboration, hasElectronicCorroboration);
                    if (hasVerifiedCatalog && passesGate) {
                        const finalized = await finalizeVerifiedDiscographyWithSecondaryStorefront({
                            artistId: winner.artistId,
                            resolvedPrimaryStorefront: resolvedStorefront ?? storefront,
                            primaryAlbums: albums,
                            primaryResult,
                            llmDiscography: discography || [],
                            artistNameForReconcile: candidateArtistName,
                            cleanArtistName,
                            sanityContext,
                            pacer: effectivePacer,
                            artistRateState,
                            allowUnmatchedBackfill: isUnambiguousElectronic,
                            allowTier1ExactTitleYearRescue: true,
                        });
                        const decoratedDiscography = decorateDiscography(finalized.reconciled);
                        const bestArtwork = (0, exports.selectBestArtistArtworkWithCollection)(finalized.albums, decoratedDiscography, sanityContext);
                        const bestImageUrl = bestArtwork.imageUrl || artwork;
                        const resolvedHeroCollectionId = bestArtwork.imageUrl ? bestArtwork.collectionId : (heroCollectionId ?? null);
                        const verifiedArtistName = (0, exports.resolveVerifiedItunesArtistDisplayName)([winner.artistName, ...finalized.albums.map((a) => a?.artistName)], cleanArtistName);
                        console.log(`[scrapeImageUrlBackend] [Tier 1 Hit | ${storefrontLabel}] "${cleanArtistName}" verified via strict taxonomy overlap. (iTunes ID: ${winner.artistId}, Genre: '${winner.primaryGenreName}')`);
                        return { imageUrl: bestImageUrl, reconciledDiscography: decoratedDiscography, itunesArtistId: Number(winner.artistId) || null, heroItunesCollectionId: resolvedHeroCollectionId, verifiedArtistName };
                    }
                    else {
                        if (Number(winner.artistId) > 0) {
                            rejectedStorefrontArtistIds.add(Number(winner.artistId));
                        }
                        for (const w of primaryResult.dropWarnings)
                            console.warn(w);
                        if (!hasVerifiedCatalog) {
                            console.warn(`[scrapeImageUrlBackend] [Tier 1 Empty Catalog Reject | ${storefrontLabel}] "${cleanArtistName}" candidate #${winner.artistId} ('${winner.primaryGenreName}') yielded 0 verified releases after reconciliation. Escalating to Tier 2/3.`);
                        }
                        else {
                            console.warn(`[scrapeImageUrlBackend] [Tier 1 Uncorroborated Era Reject | ${storefrontLabel}] "${cleanArtistName}" candidate #${winner.artistId} ('${winner.primaryGenreName}') failed debut-era ceiling against foundedYear='${foundedYear || ''}'. Escalating to Tier 2/3.`);
                        }
                    }
                }
                else if (Number(winner.artistId) > 0) {
                    rejectedStorefrontArtistIds.add(Number(winner.artistId));
                }
            }
            else if (strictMatches.length > 1) {
                // Tier 1 Genre-Distance Scoring (Rule 38)
                const scoredCandidates = strictMatches.map(c => ({
                    candidate: c,
                    score: (0, exports.evaluateGenreDistanceScore)(c.primaryGenreName, genre, summary)
                }));
                scoredCandidates.sort((a, b) => b.score - a.score);
                const top = scoredCandidates[0];
                const runnerUp = scoredCandidates[1];
                // If top candidate has direct taxonomy match (>= 8) and runner-up is distant bridge (<= 4)
                if (top.score >= 8 && runnerUp.score <= 4) {
                    const winner = top.candidate;
                    const isAppleElectronicId1050 = (0, exports.isAppleElectronicHardcoreGenre)(winner.primaryGenreName);
                    const isUnambiguousElectronic = isTargetElectronic && isAppleElectronicId1050;
                    const { artwork, heroCollectionId, albums, resolvedStorefront, rateLimited, deadlineReached, perArtistCapReached } = await (0, exports.fetchArtistCollections)(winner.artistId, storefront, sanityContext, { pacer: effectivePacer, artistRateState });
                    if (rateLimited || deadlineReached || perArtistCapReached || hasHardAbort())
                        return null;
                    if (artwork) {
                        const primaryResult = reconcileDiscographyWithITunesDetailed(discography || [], albums, candidateArtistName, sanityContext, {
                            emitDropLogs: false,
                            allowUnmatchedBackfill: isUnambiguousElectronic,
                            allowTier1ExactTitleYearRescue: true,
                        });
                        const hasElectronicCorroboration = isUnambiguousElectronic && primaryResult.sanityCollectionCount >= 2;
                        const { hasVerifiedCatalog, passesGate } = evaluateCatalogAndEra(primaryResult, hasElectronicCorroboration, hasElectronicCorroboration);
                        if (hasVerifiedCatalog && passesGate) {
                            const finalized = await finalizeVerifiedDiscographyWithSecondaryStorefront({
                                artistId: winner.artistId,
                                resolvedPrimaryStorefront: resolvedStorefront ?? storefront,
                                primaryAlbums: albums,
                                primaryResult,
                                llmDiscography: discography || [],
                                artistNameForReconcile: candidateArtistName,
                                cleanArtistName,
                                sanityContext,
                                pacer: effectivePacer,
                                artistRateState,
                                allowUnmatchedBackfill: isUnambiguousElectronic,
                                allowTier1ExactTitleYearRescue: true,
                            });
                            const decoratedDiscography = decorateDiscography(finalized.reconciled);
                            const bestArtwork = (0, exports.selectBestArtistArtworkWithCollection)(finalized.albums, decoratedDiscography, sanityContext);
                            const bestImageUrl = bestArtwork.imageUrl || artwork;
                            const resolvedHeroCollectionId = bestArtwork.imageUrl ? bestArtwork.collectionId : (heroCollectionId ?? null);
                            const verifiedArtistName = (0, exports.resolveVerifiedItunesArtistDisplayName)([winner.artistName, ...finalized.albums.map((a) => a?.artistName)], cleanArtistName);
                            console.log(`[scrapeImageUrlBackend] [Tier 1 Genre-Distance Hit | ${storefrontLabel}] "${cleanArtistName}" resolved among ${strictMatches.length} candidates via taxonomic distance (Score: ${top.score} vs ${runnerUp.score}). Winner iTunes ID: ${winner.artistId} ('${winner.primaryGenreName}')`);
                            return { imageUrl: bestImageUrl, reconciledDiscography: decoratedDiscography, itunesArtistId: Number(winner.artistId) || null, heroItunesCollectionId: resolvedHeroCollectionId, verifiedArtistName };
                        }
                        else {
                            if (Number(winner.artistId) > 0) {
                                rejectedStorefrontArtistIds.add(Number(winner.artistId));
                            }
                            for (const w of primaryResult.dropWarnings)
                                console.warn(w);
                            if (!hasVerifiedCatalog) {
                                console.warn(`[scrapeImageUrlBackend] [Tier 1 Genre-Distance Empty Catalog Reject | ${storefrontLabel}] "${cleanArtistName}" candidate #${winner.artistId} ('${winner.primaryGenreName}') yielded 0 verified releases. Escalating to Tier 3.`);
                            }
                            else {
                                console.warn(`[scrapeImageUrlBackend] [Tier 1 Uncorroborated Era Reject | ${storefrontLabel}] "${cleanArtistName}" candidate #${winner.artistId} ('${winner.primaryGenreName}') failed debut-era ceiling against foundedYear='${foundedYear || ''}'. Escalating to Tier 3.`);
                            }
                        }
                    }
                    else if (Number(winner.artistId) > 0) {
                        rejectedStorefrontArtistIds.add(Number(winner.artistId));
                    }
                }
                console.warn(`[scrapeImageUrlBackend] [Tier 1 Ambiguity | ${storefrontLabel}] "${cleanArtistName}" has ${strictMatches.length} candidates matching taxonomy [${strictMatches.map(m => `'${m.primaryGenreName}'#${m.artistId}`).join(', ')}]. Escalating to Tier 3.`);
            }
            else {
                console.warn(`[scrapeImageUrlBackend] [Tier 1 Blocked | ${storefrontLabel}] "${cleanArtistName}" genre mismatch. Zcene: '${genre}', iTunes: [${candidates.map(m => `'${m.primaryGenreName}'#${m.artistId}`).join(', ')}]. Escalating to Tier 2/3.`);
            }
            return null;
        };
        if (baseExactMatches.length > 0 && !shouldStopScraping()) {
            const primaryTier1Hit = await evaluateTier1CandidateGroup(baseExactMatches, cleanArtistName);
            if (primaryTier1Hit)
                return primaryTier1Hit;
            if (shouldStopScraping())
                break;
        }
        // V47.10 / V47.16 Bidirectional Leading "The " fallback (e.g. "Murder City Devils" <-> "The Murder City Devils")
        // Fires when primary exact matches are empty OR failed without Tier 1 Ambiguity (e.g. 0-album stub or wrong-genre stub).
        const primaryHasTier1Ambiguity = baseExactMatches.filter((r) => (0, exports.evaluateGenreMatch)(r.primaryGenreName, genre, summary)).length > 1;
        const skipDuplicateUsLeadingThe = !storefront &&
            regionalLeadingTheMissed &&
            backingBandMatches.length > 0 &&
            qualifyingDiscography.length >= 2;
        const canTryOptionalTheInTier1 = !shouldStopScraping() &&
            !primaryHasTier1Ambiguity &&
            !skipDuplicateUsLeadingThe &&
            Boolean(articleVariantName) &&
            (0, exports.artistNamesMatchWithOptionalThe)(articleVariantName, cleanArtistName, {
                requireMultiWordForOptionalThe: !requiresCatalogCorroboration,
                normalizeConjunctions: true,
            });
        if (canTryOptionalTheInTier1 && articleVariantName) {
            if (primaryOptionalTheMatches.length > 0) {
                articleVariantMatches = primaryOptionalTheMatches;
            }
            else {
                const variantTargetNorm = normName(articleVariantName);
                try {
                    const theUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(articleVariantName)}&entity=musicArtist&limit=20${countryParam}`;
                    const theRes = await fetchItunesJsonWithRetryDetailed(theUrl, 4000, effectivePacer, artistRateState);
                    if (theRes.rateLimited || theRes.deadlineReached || theRes.perArtistCapReached || hasHardAbort())
                        break;
                    const theData = theRes.data;
                    if (theData) {
                        articleVariantMatches = (theData.results || []).filter((r) => normName(r.artistName) === variantTargetNorm);
                    }
                }
                catch (err) {
                    console.warn(`[scrapeImageUrlBackend] Leading-The iTunes search failed for "${articleVariantName}" (${storefrontLabel}):`, err.message);
                }
            }
            if (articleVariantMatches.length === 0 && storefront) {
                regionalLeadingTheMissed = true;
            }
            if (articleVariantMatches.length > 0 && !shouldStopScraping()) {
                if (!storefront && regionalRejectedArtistIds.size > 0) {
                    articleVariantMatches = articleVariantMatches.filter((r) => !regionalRejectedArtistIds.has(Number(r?.artistId)));
                }
                if (articleVariantMatches.length > 0) {
                    console.log(`[scrapeImageUrlBackend] [Tier 1 Leading-The Fallback | ${storefrontLabel}] "${cleanArtistName}" recovered ${articleVariantMatches.length} match(es) via "${articleVariantName}".`);
                    const articleTier1Hit = await evaluateTier1CandidateGroup(articleVariantMatches, articleVariantName);
                    if (articleTier1Hit)
                        return articleTier1Hit;
                    if (shouldStopScraping())
                        break;
                }
            }
        }
        // --- Tier 2: Geographic Fallback (e.g., "Darko US", "Klear TH") ---
        let geoExactMatches = [];
        const tier2Iso = resolvedIso || (origin ? (0, isoCountries_1.normalizeIsoCode)((0, exports.extractCountrySlug)(origin)) : null);
        const skipDuplicateUsGeo = !storefront &&
            regionalGeoMissed &&
            backingBandMatches.length > 0 &&
            qualifyingDiscography.length >= 2;
        if (tier2Iso && !primaryHasTier1Ambiguity && !skipDuplicateUsGeo && !shouldStopScraping()) {
            let suffix = tier2Iso.toUpperCase();
            if (suffix === 'GB')
                suffix = 'UK';
            const fallbackName = `${cleanArtistName} ${suffix}`;
            try {
                const geoUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(fallbackName)}&entity=musicArtist&limit=20${countryParam}`;
                const geoRes = await fetchItunesJsonWithRetryDetailed(geoUrl, 4000, effectivePacer, artistRateState);
                if (geoRes.rateLimited || geoRes.deadlineReached || geoRes.perArtistCapReached || hasHardAbort())
                    break;
                const data = geoRes.data;
                if (data) {
                    const targetGeoNorm = normName(fallbackName);
                    geoExactMatches = (data.results || []).filter((r) => normName(r.artistName) === targetGeoNorm);
                    if (!storefront && regionalRejectedArtistIds.size > 0) {
                        geoExactMatches = geoExactMatches.filter((r) => !regionalRejectedArtistIds.has(Number(r?.artistId)));
                    }
                }
            }
            catch (err) {
                console.warn(`[scrapeImageUrlBackend] Geographic iTunes search failed for "${fallbackName}" (${storefrontLabel}):`, err.message);
            }
            if (geoExactMatches.length > 0 && !shouldStopScraping()) {
                const geoStrictMatches = geoExactMatches.filter(r => (0, exports.evaluateGenreMatch)(r.primaryGenreName, genre, summary));
                if (geoStrictMatches.length === 1) {
                    const winner = geoStrictMatches[0];
                    const isAppleElectronicId1050 = (0, exports.isAppleElectronicHardcoreGenre)(winner.primaryGenreName);
                    const isUnambiguousElectronic = isTargetElectronic && (geoExactMatches.length === 1 || isAppleElectronicId1050);
                    const { artwork, heroCollectionId, albums, resolvedStorefront, rateLimited, deadlineReached, perArtistCapReached } = await (0, exports.fetchArtistCollections)(winner.artistId, storefront, sanityContext, { pacer: effectivePacer, artistRateState });
                    if (rateLimited || deadlineReached || perArtistCapReached || hasHardAbort())
                        break;
                    if (artwork) {
                        const primaryResult = reconcileDiscographyWithITunesDetailed(discography || [], albums, cleanArtistName, sanityContext, { emitDropLogs: false, allowUnmatchedBackfill: isUnambiguousElectronic });
                        const hasElectronicCorroboration = isUnambiguousElectronic && primaryResult.sanityCollectionCount >= 2;
                        const { hasVerifiedCatalog, passesGate } = evaluateCatalogAndEra(primaryResult, hasElectronicCorroboration, hasElectronicCorroboration);
                        if (hasVerifiedCatalog && passesGate) {
                            const finalized = await finalizeVerifiedDiscographyWithSecondaryStorefront({
                                artistId: winner.artistId,
                                resolvedPrimaryStorefront: resolvedStorefront ?? storefront,
                                primaryAlbums: albums,
                                primaryResult,
                                llmDiscography: discography || [],
                                artistNameForReconcile: cleanArtistName,
                                cleanArtistName,
                                sanityContext,
                                pacer: effectivePacer,
                                artistRateState,
                                allowUnmatchedBackfill: isUnambiguousElectronic,
                            });
                            const decoratedDiscography = decorateDiscography(finalized.reconciled);
                            const bestArtwork = (0, exports.selectBestArtistArtworkWithCollection)(finalized.albums, decoratedDiscography, sanityContext);
                            const bestImageUrl = bestArtwork.imageUrl || artwork;
                            const resolvedHeroCollectionId = bestArtwork.imageUrl ? bestArtwork.collectionId : (heroCollectionId ?? null);
                            const verifiedArtistName = (0, exports.resolveVerifiedItunesArtistDisplayName)([...finalized.albums.map((a) => a?.artistName), winner.artistName], cleanArtistName);
                            console.log(`[scrapeImageUrlBackend] [Tier 2 Hit | ${storefrontLabel}] "${cleanArtistName}" verified via geographic fallback "${fallbackName}". (iTunes ID: ${winner.artistId}, Genre: '${winner.primaryGenreName}')`);
                            return { imageUrl: bestImageUrl, reconciledDiscography: decoratedDiscography, itunesArtistId: Number(winner.artistId) || null, heroItunesCollectionId: resolvedHeroCollectionId, verifiedArtistName };
                        }
                        else {
                            if (Number(winner.artistId) > 0) {
                                rejectedStorefrontArtistIds.add(Number(winner.artistId));
                            }
                            for (const w of primaryResult.dropWarnings)
                                console.warn(w);
                            if (!hasVerifiedCatalog) {
                                console.warn(`[scrapeImageUrlBackend] [Tier 2 Empty Catalog Reject | ${storefrontLabel}] "${cleanArtistName}" candidate #${winner.artistId} ('${winner.primaryGenreName}') yielded 0 verified releases.`);
                            }
                            else {
                                console.warn(`[scrapeImageUrlBackend] [Tier 2 Uncorroborated Era Reject | ${storefrontLabel}] "${cleanArtistName}" candidate #${winner.artistId} ('${winner.primaryGenreName}') failed debut-era ceiling against foundedYear='${foundedYear || ''}'.`);
                            }
                        }
                    }
                    else if (Number(winner.artistId) > 0) {
                        rejectedStorefrontArtistIds.add(Number(winner.artistId));
                    }
                }
            }
            else if (!shouldStopScraping()) {
                if (storefront)
                    regionalGeoMissed = true;
                console.log(`[scrapeImageUrlBackend] [Tier 2 Miss | ${storefrontLabel}] Geographic query "${fallbackName}" returned 0 exact matches.`);
            }
        }
        if (shouldStopScraping())
            break;
        // --- Tier 3A: Discography Tie-Breaker & Verification ---
        const allCandidatesMap = new Map();
        for (const c of [...baseExactMatches, ...articleVariantMatches, ...geoExactMatches]) {
            allCandidatesMap.set(String(c.artistId), c);
        }
        const allCandidates = Array.from(allCandidatesMap.values());
        // V47.16: Track candidates whose artist-level primaryGenreName is explicitly hostile so Tier 3B
        // requires >= 2 verified non-hostile releases before promoting a conflated hostile profile (e.g. Radon #75264551).
        const hostileProfileArtistIds = new Set();
        for (const c of allCandidates) {
            const candId = Number(c?.artistId);
            const candGenre = String(c?.primaryGenreName || '').trim();
            if (candId > 0 &&
                candGenre &&
                (genre || summary) &&
                !(0, exports.evaluateGenreMatch)(candGenre, genre, summary) &&
                !(0, exports.isCatalogCorroboratedNonHostileGenre)(candGenre, genre || undefined)) {
                hostileProfileArtistIds.add(candId);
            }
        }
        const tier3aCandidates = allCandidates.filter((c) => {
            const cid = Number(c?.artistId);
            if (rejectedStorefrontArtistIds.has(cid))
                return false;
            if (!storefront && regionalRejectedArtistIds.has(cid))
                return false;
            return true;
        });
        if (tier3aCandidates.length < allCandidates.length) {
            console.log(`[scrapeImageUrlBackend] [Tier 3A Dedupe | ${storefrontLabel}] "${cleanArtistName}": Skipped ${allCandidates.length - tier3aCandidates.length} candidate(s) already rejected in Tier 1/2/regional sweep.`);
        }
        if (tier3aCandidates.length > 0 && qualifyingDiscography.length > 0 && !shouldStopScraping()) {
            tier3aCandidates.sort((a, b) => {
                const aScore = (0, exports.evaluateGenreDistanceScore)(a.primaryGenreName, genre, summary);
                const bScore = (0, exports.evaluateGenreDistanceScore)(b.primaryGenreName, genre, summary);
                if (bScore !== aScore)
                    return bScore - aScore;
                const aMatch = (0, exports.evaluateGenreMatch)(a.primaryGenreName, genre, summary) ? 1 : 0;
                const bMatch = (0, exports.evaluateGenreMatch)(b.primaryGenreName, genre, summary) ? 1 : 0;
                return bMatch - aMatch;
            });
            const cappedCandidates = tier3aCandidates.slice(0, 5);
            console.log(`[scrapeImageUrlBackend] [Tier 3 Escalation | ${storefrontLabel}] "${cleanArtistName}": Evaluating ${cappedCandidates.length} candidate(s) against ${discography.length} known album(s).`);
            const verificationResults = await Promise.allSettled(cappedCandidates.map(cand => verifyCandidateDiscography(cand, cleanArtistName, discography, storefront, sanityContext, {
                pacer: effectivePacer,
                artistRateState,
            })));
            if (hasHardAbort())
                break;
            const verifiedWinners = [];
            for (const res of verificationResults) {
                if (res.status === 'fulfilled') {
                    if (res.value.rateLimited) {
                        artistRateState.rateLimited = true;
                        break;
                    }
                    if (res.value.deadlineReached) {
                        artistRateState.deadlineReached = true;
                        break;
                    }
                    if (res.value.perArtistCapReached) {
                        artistRateState.perArtistCapReached = true;
                        break;
                    }
                    if (isQualifyingMatch(res.value)) {
                        verifiedWinners.push(res.value);
                    }
                    else if (res.value.matchCount === 0 && Number(res.value.candidate?.artistId) > 0) {
                        rejectedStorefrontArtistIds.add(Number(res.value.candidate.artistId));
                    }
                }
            }
            if (artistRateState.rateLimited || artistRateState.deadlineReached || artistRateState.perArtistCapReached)
                break;
            let finalWinner = null;
            if (verifiedWinners.length === 1) {
                const candidate = verifiedWinners[0].candidate;
                const isGenreMatch = (0, exports.evaluateGenreMatch)(candidate.primaryGenreName, genre, summary);
                if (isGenreMatch || verifiedWinners[0].matchCount >= 2) {
                    finalWinner = verifiedWinners[0];
                }
                else {
                    console.warn(`[scrapeImageUrlBackend] [Tier 3 Hostile Genre Block | ${storefrontLabel}] "${cleanArtistName}" candidate #${candidate.artistId} has hostile genre ('${candidate.primaryGenreName}' vs '${genre}') with insufficient proof (${verifiedWinners[0].matchCount} match). Aborting.`);
                }
            }
            else if (verifiedWinners.length > 1) {
                const genreMatchedWinners = verifiedWinners.filter(w => (0, exports.evaluateGenreMatch)(w.candidate.primaryGenreName, genre, summary));
                if (genreMatchedWinners.length === 1) {
                    finalWinner = genreMatchedWinners[0];
                    console.log(`[scrapeImageUrlBackend] [Tier 3 Tie-Breaker Hit | ${storefrontLabel}] "${cleanArtistName}" resolved among ${verifiedWinners.length} candidates via strict genre affinity. Winner iTunes ID: ${finalWinner.candidate.artistId} ('${finalWinner.candidate.primaryGenreName}')`);
                }
                else if (genreMatchedWinners.length > 1) {
                    const scored = genreMatchedWinners.map(w => {
                        let score = w.matchCount * 10;
                        const itunesGenre = (w.candidate.primaryGenreName || '').toLowerCase().trim();
                        const targetGenre = (genre || '').toLowerCase().trim();
                        if (itunesGenre && targetGenre && (itunesGenre.includes(targetGenre) || targetGenre.includes(itunesGenre))) {
                            score += 5;
                        }
                        return { winner: w, score };
                    });
                    scored.sort((a, b) => b.score - a.score);
                    if (scored[0].score > scored[1].score) {
                        finalWinner = scored[0].winner;
                        console.log(`[scrapeImageUrlBackend] [Tier 3 Score Winner | ${storefrontLabel}] "${cleanArtistName}" resolved with score ${scored[0].score} vs runner-up ${scored[1].score}. Winner iTunes ID: ${finalWinner.candidate.artistId}`);
                    }
                    else {
                        console.warn(`[scrapeImageUrlBackend] [Tier 3 Ambiguity | ${storefrontLabel}] "${cleanArtistName}" has ${genreMatchedWinners.length} genre-matched candidates with tied score (${scored[0].score}). Aborting storefront to prevent homonym pollution.`);
                    }
                }
                else {
                    const catalogCorroboratedWinners = verifiedWinners.filter((w) => w.matchCount >= 2 &&
                        (0, exports.isCatalogCorroboratedNonHostileGenre)(String(w.candidate.primaryGenreName || ''), genre || undefined));
                    if (catalogCorroboratedWinners.length === 1) {
                        finalWinner = catalogCorroboratedWinners[0];
                        console.log(`[scrapeImageUrlBackend] [Tier 3 Catalog-Corroborated Tie-Breaker Hit | ${storefrontLabel}] "${cleanArtistName}" resolved via ${finalWinner.matchCount} non-hostile album matches. Winner iTunes ID: ${finalWinner.candidate.artistId} ('${finalWinner.candidate.primaryGenreName}')`);
                    }
                    else {
                        console.warn(`[scrapeImageUrlBackend] [Tier 3 Ambiguity | ${storefrontLabel}] "${cleanArtistName}" has ${verifiedWinners.length} candidates matching discography, but 0 matched genre taxonomy ('${genre}'). Aborting storefront to prevent homonym pollution.`);
                    }
                }
            }
            else {
                console.warn(`[scrapeImageUrlBackend] [Tier 3 Miss | ${storefrontLabel}] "${cleanArtistName}": 0 candidates matched discography.`);
            }
            if (finalWinner && !hasHardAbort()) {
                let artwork = finalWinner.bestArtwork;
                let heroCollectionId = null;
                let albums = finalWinner.albums || [];
                let resolvedStorefront = storefront;
                if (!artwork || albums.length === 0) {
                    const fetched = await (0, exports.fetchArtistCollections)(finalWinner.candidate.artistId, storefront, sanityContext, {
                        pacer: effectivePacer,
                        artistRateState,
                    });
                    if (fetched.rateLimited || fetched.deadlineReached || fetched.perArtistCapReached || hasHardAbort())
                        break;
                    if (!artwork) {
                        artwork = fetched.artwork;
                        heroCollectionId = fetched.heroCollectionId ?? null;
                    }
                    if (albums.length === 0) {
                        albums = fetched.albums;
                        resolvedStorefront = fetched.resolvedStorefront ?? storefront;
                    }
                }
                if (artwork) {
                    const primaryResult = reconcileDiscographyWithITunesDetailed(discography || [], albums, cleanArtistName, sanityContext, { emitDropLogs: false });
                    const reconciled = primaryResult.reconciled;
                    if (reconciled.length > 0) {
                        const finalized = await finalizeVerifiedDiscographyWithSecondaryStorefront({
                            artistId: finalWinner.candidate.artistId,
                            resolvedPrimaryStorefront: resolvedStorefront,
                            primaryAlbums: albums,
                            primaryResult,
                            llmDiscography: discography || [],
                            artistNameForReconcile: cleanArtistName,
                            cleanArtistName,
                            sanityContext,
                            pacer: effectivePacer,
                            artistRateState,
                        });
                        const decoratedDiscography = decorateDiscography(finalized.reconciled);
                        const bestArtwork = (0, exports.selectBestArtistArtworkWithCollection)(finalized.albums, decoratedDiscography, sanityContext);
                        const bestImageUrl = bestArtwork.imageUrl || artwork;
                        const resolvedHeroCollectionId = bestArtwork.imageUrl ? bestArtwork.collectionId : heroCollectionId;
                        const verifiedArtistName = (0, exports.resolveVerifiedItunesArtistDisplayName)([finalWinner.candidate?.artistName, ...finalized.albums.map((a) => a?.artistName)], cleanArtistName);
                        console.log(`[scrapeImageUrlBackend] [Tier 3 Hit | ${storefrontLabel}] "${cleanArtistName}" (iTunes ID: ${finalWinner.candidate.artistId}) verified via ${finalWinner.matchCount} album matches: [${finalWinner.matchedTitles.map(t => `"${t}"`).join(', ')}]`);
                        return { imageUrl: bestImageUrl, reconciledDiscography: decoratedDiscography, itunesArtistId: Number(finalWinner.candidate.artistId) || null, heroItunesCollectionId: resolvedHeroCollectionId, verifiedArtistName };
                    }
                    else {
                        for (const w of primaryResult.dropWarnings)
                            console.warn(w);
                        console.warn(`[scrapeImageUrlBackend] [Tier 3 Empty Catalog Reject | ${storefrontLabel}] "${cleanArtistName}" candidate #${finalWinner.candidate.artistId} yielded 0 verified releases after reconciliation.`);
                    }
                }
            }
        }
        // --- Tier 3A Backing-Band Rescue (0 extra search calls, strictly after exact/article/geo Tier 3A fails) ---
        if (backingBandMatches.length > 0 && qualifyingDiscography.length >= 2 && !shouldStopScraping()) {
            const backingById = new Map();
            for (const cand of backingBandMatches) {
                const cid = Number(cand?.artistId);
                if (!cid || isNaN(cid) || cid <= 0)
                    continue;
                if (rejectedStorefrontArtistIds.has(cid))
                    continue;
                if (!storefront && regionalRejectedArtistIds.has(cid))
                    continue;
                const candGenre = String(cand?.primaryGenreName || '').trim();
                if (candGenre &&
                    (genre || summary) &&
                    !(0, exports.evaluateGenreMatch)(candGenre, genre, summary) &&
                    !(0, exports.isCatalogCorroboratedNonHostileGenre)(candGenre, genre || undefined)) {
                    continue;
                }
                if (!backingById.has(cid))
                    backingById.set(cid, cand);
            }
            const cappedBackingCandidates = Array.from(backingById.values())
                .sort((a, b) => {
                const aDef = isDefiniteBackingBandMatch(a.artistName, cleanArtistName) ? 1 : 0;
                const bDef = isDefiniteBackingBandMatch(b.artistName, cleanArtistName) ? 1 : 0;
                if (aDef !== bDef)
                    return bDef - aDef;
                const aStrict = (0, exports.evaluateGenreMatch)(a.primaryGenreName, genre, summary) ? 1 : 0;
                const bStrict = (0, exports.evaluateGenreMatch)(b.primaryGenreName, genre, summary) ? 1 : 0;
                if (aStrict !== bStrict)
                    return bStrict - aStrict;
                return ((0, exports.evaluateGenreDistanceScore)(b.primaryGenreName, genre, summary) -
                    (0, exports.evaluateGenreDistanceScore)(a.primaryGenreName, genre, summary));
            })
                .slice(0, 3);
            if (cappedBackingCandidates.length > 0) {
                console.log(`[scrapeImageUrlBackend] [Tier 3A Backing-Band Escalation | ${storefrontLabel}] "${cleanArtistName}": Evaluating ${cappedBackingCandidates.length} backing-band candidate(s) against ${qualifyingDiscography.length} qualifying album(s).`);
                const bbResults = await Promise.allSettled(cappedBackingCandidates.map((cand) => verifyCandidateDiscography(cand, cleanArtistName, discography, storefront, sanityContext, {
                    pacer: effectivePacer,
                    artistRateState,
                })));
                if (hasHardAbort())
                    break;
                const backingWinners = [];
                const partialRegionalBackingCandidates = [];
                const secondaryUsVerifiedIds = new Set();
                for (const res of bbResults) {
                    if (res.status !== 'fulfilled')
                        continue;
                    if (res.value.rateLimited) {
                        artistRateState.rateLimited = true;
                        break;
                    }
                    if (res.value.deadlineReached) {
                        artistRateState.deadlineReached = true;
                        break;
                    }
                    if (res.value.perArtistCapReached) {
                        artistRateState.perArtistCapReached = true;
                        break;
                    }
                    const cid = Number(res.value.candidate?.artistId);
                    const candGenre = String(res.value.candidate?.primaryGenreName || '').trim();
                    const genreOk = !candGenre ||
                        !(genre || summary) ||
                        (0, exports.evaluateGenreMatch)(candGenre, genre, summary) ||
                        (0, exports.isCatalogCorroboratedNonHostileGenre)(candGenre, genre || undefined);
                    if (res.value.matchCount >= 2 &&
                        genreOk &&
                        hasYearOrReissueAlbumAnchor(res.value.albums || [], res.value.matchedTitles, qualifyingDiscography)) {
                        backingWinners.push(res.value);
                    }
                    else if (res.value.matchCount === 0 && cid > 0) {
                        rejectedStorefrontArtistIds.add(cid);
                    }
                    else if (Boolean(storefront) && res.value.matchCount === 1 && genreOk && cid > 0) {
                        partialRegionalBackingCandidates.push(res.value.candidate);
                    }
                }
                if (artistRateState.rateLimited || artistRateState.deadlineReached || artistRateState.perArtistCapReached)
                    break;
                // Secondary US check for partial-match regional backing-band candidates (matchCount === 1)
                // to rescue regional licensing gaps (e.g. JM 1/8 -> US 8/8) inside the 9/12-call budget.
                if (Boolean(storefront) &&
                    backingWinners.length === 0 &&
                    partialRegionalBackingCandidates.length > 0 &&
                    !shouldStopScraping()) {
                    const toRecheck = [...partialRegionalBackingCandidates]
                        .sort((a, b) => {
                        const aDef = isDefiniteBackingBandMatch(a?.artistName, cleanArtistName) ? 1 : 0;
                        const bDef = isDefiniteBackingBandMatch(b?.artistName, cleanArtistName) ? 1 : 0;
                        if (aDef !== bDef)
                            return bDef - aDef;
                        const aStrict = (0, exports.evaluateGenreMatch)(a?.primaryGenreName, genre, summary) ? 1 : 0;
                        const bStrict = (0, exports.evaluateGenreMatch)(b?.primaryGenreName, genre, summary) ? 1 : 0;
                        if (aStrict !== bStrict)
                            return bStrict - aStrict;
                        return ((0, exports.evaluateGenreDistanceScore)(b?.primaryGenreName, genre, summary) -
                            (0, exports.evaluateGenreDistanceScore)(a?.primaryGenreName, genre, summary));
                    })
                        .slice(0, 2);
                    console.log(`[scrapeImageUrlBackend] [Tier 3A Backing-Band Secondary-US Escalation | ${storefrontLabel}->US] "${cleanArtistName}": Re-checking ${toRecheck.length} partial-match backing-band candidate(s) on US storefront.`);
                    for (const cand of toRecheck) {
                        if (shouldStopScraping() || hasHardAbort())
                            break;
                        const usRes = await verifyCandidateDiscography(cand, cleanArtistName, discography, undefined, sanityContext, {
                            pacer: effectivePacer,
                            artistRateState,
                        });
                        if (usRes.rateLimited) {
                            artistRateState.rateLimited = true;
                            break;
                        }
                        if (usRes.deadlineReached) {
                            artistRateState.deadlineReached = true;
                            break;
                        }
                        if (usRes.perArtistCapReached) {
                            artistRateState.perArtistCapReached = true;
                            break;
                        }
                        const candGenre = String(usRes.candidate?.primaryGenreName || '').trim();
                        const genreOk = !candGenre ||
                            !(genre || summary) ||
                            (0, exports.evaluateGenreMatch)(candGenre, genre, summary) ||
                            (0, exports.isCatalogCorroboratedNonHostileGenre)(candGenre, genre || undefined);
                        if (usRes.matchCount >= 2 &&
                            genreOk &&
                            hasYearOrReissueAlbumAnchor(usRes.albums || [], usRes.matchedTitles, qualifyingDiscography)) {
                            backingWinners.push(usRes);
                            secondaryUsVerifiedIds.add(Number(usRes.candidate.artistId));
                            break;
                        }
                    }
                    if (artistRateState.rateLimited || artistRateState.deadlineReached || artistRateState.perArtistCapReached)
                        break;
                }
                let bbWinner = null;
                if (backingWinners.length === 1) {
                    bbWinner = backingWinners[0];
                }
                else if (backingWinners.length > 1) {
                    const scored = backingWinners
                        .map((w) => {
                        const definite = isDefiniteBackingBandMatch(w.candidate?.artistName, cleanArtistName) ? 5 : 0;
                        const strictGenre = (0, exports.evaluateGenreMatch)(w.candidate?.primaryGenreName, genre, summary) ? 5 : 0;
                        return { winner: w, score: w.matchCount * 10 + definite + strictGenre };
                    })
                        .sort((a, b) => b.score - a.score);
                    if (scored[0].score > scored[1].score) {
                        bbWinner = scored[0].winner;
                    }
                    else {
                        console.warn(`[scrapeImageUrlBackend] [Tier 3A Backing-Band Ambiguity | ${storefrontLabel}] "${cleanArtistName}" has ${backingWinners.length} tied backing-band candidates (score=${scored[0].score}). Failing closed.`);
                    }
                }
                if (bbWinner && !hasHardAbort()) {
                    const usedSecondaryUs = secondaryUsVerifiedIds.has(Number(bbWinner.candidate.artistId));
                    let artwork = bbWinner.bestArtwork;
                    let heroCollectionId = null;
                    let albums = bbWinner.albums || [];
                    let resolvedStorefront = usedSecondaryUs ? undefined : storefront;
                    if (!artwork || albums.length === 0) {
                        const fetched = await (0, exports.fetchArtistCollections)(bbWinner.candidate.artistId, storefront, sanityContext, {
                            pacer: effectivePacer,
                            artistRateState,
                        });
                        if (fetched.rateLimited || fetched.deadlineReached || fetched.perArtistCapReached || hasHardAbort())
                            break;
                        if (!artwork) {
                            artwork = fetched.artwork;
                            heroCollectionId = fetched.heroCollectionId ?? null;
                        }
                        if (albums.length === 0) {
                            albums = fetched.albums;
                            resolvedStorefront = fetched.resolvedStorefront ?? storefront;
                        }
                    }
                    if (artwork && albums.length > 0) {
                        const primaryResult = reconcileDiscographyWithITunesDetailed(discography || [], albums, cleanArtistName, sanityContext, { emitDropLogs: false });
                        if (primaryResult.reconciled.length >= 2 && primaryResult.matchedLlmCount >= 2) {
                            const finalized = await finalizeVerifiedDiscographyWithSecondaryStorefront({
                                artistId: bbWinner.candidate.artistId,
                                resolvedPrimaryStorefront: resolvedStorefront,
                                primaryAlbums: albums,
                                primaryResult,
                                llmDiscography: discography || [],
                                artistNameForReconcile: cleanArtistName,
                                cleanArtistName,
                                sanityContext,
                                pacer: effectivePacer,
                                artistRateState,
                            });
                            const decoratedDiscography = decorateDiscography(finalized.reconciled);
                            const bestArtwork = (0, exports.selectBestArtistArtworkWithCollection)(finalized.albums, decoratedDiscography, sanityContext);
                            const bestImageUrl = bestArtwork.imageUrl || artwork;
                            const resolvedHeroCollectionId = bestArtwork.imageUrl ? bestArtwork.collectionId : heroCollectionId;
                            const verifiedArtistName = (0, exports.resolveVerifiedItunesArtistDisplayName)([bbWinner.candidate?.artistName, ...finalized.albums.map((a) => a?.artistName)], cleanArtistName);
                            console.log(`[scrapeImageUrlBackend] [Tier 3A Backing-Band Hit | ${storefrontLabel}${usedSecondaryUs ? '->US' : ''}] "${cleanArtistName}" matched "${bbWinner.candidate?.artistName}" (iTunes ID: ${bbWinner.candidate.artistId}) via ${bbWinner.matchCount} album matches: [${bbWinner.matchedTitles.map((t) => `"${t}"`).join(', ')}]`);
                            return {
                                imageUrl: bestImageUrl,
                                reconciledDiscography: decoratedDiscography,
                                itunesArtistId: Number(bbWinner.candidate.artistId) || null,
                                heroItunesCollectionId: resolvedHeroCollectionId,
                                verifiedArtistName,
                            };
                        }
                        else {
                            const bbCid = Number(bbWinner.candidate?.artistId);
                            if (bbCid > 0)
                                rejectedStorefrontArtistIds.add(bbCid);
                            for (const w of primaryResult.dropWarnings)
                                console.warn(w);
                            console.warn(`[scrapeImageUrlBackend] [Tier 3A Backing-Band Reject | ${storefrontLabel}] "${cleanArtistName}" candidate #${bbWinner.candidate.artistId} reconciled ${primaryResult.reconciled.length} release(s) (matchedLlm=${primaryResult.matchedLlmCount}, <2 required).`);
                        }
                    }
                }
            }
        }
        // --- Tier 3B: Album-Anchored entity=song Fallback (V47.8 / V47.10 - Rule 38 Layer 2) ---
        // Fires ONLY when Tiers 1, 2, and 3A failed to resolve a verified winner AND >=1 non-generic album title exists.
        // Uses entity=song (reliably indexed where multi-term entity=album misses), capped at 3 queries, strictly fail-closed.
        if (qualifyingDiscography.length > 0 && !shouldStopScraping()) {
            // V47.12: Compute format-stripped title metadata and strictly guard against any entry whose
            // stripped title collapses to self-titled (targetNorm, e.g. "Mouthpiece EP" -> "Mouthpiece")
            // or GENERIC_ALBUM_TITLES (e.g. "Demo 1991" -> "Demo").
            const isCollapsedSelfTitledOrGeneric = (rawTitle) => {
                const strippedRaw = (0, exports.cleanSongQueryAlbumTitle)(rawTitle);
                const strippedLower = strippedRaw.toLowerCase().trim();
                const strippedNorm = normalizeAlbumTitle(strippedRaw);
                const strippedWithoutYear = strippedLower.replace(/\b(19\d\d|20\d\d|'\d\d)\b/g, '').replace(/\s+/g, ' ').trim();
                return (strippedNorm.length < 3 ||
                    isSelfTitledAlbumMatch(strippedNorm, cleanArtistName) ||
                    GENERIC_ALBUM_TITLES.has(strippedLower) ||
                    GENERIC_ALBUM_TITLES.has(strippedWithoutYear));
            };
            const matchesTier3bTitle = (itunesTitle, qAlb, itunesYear, zceneYear) => {
                if (isCollapsedSelfTitledOrGeneric(qAlb.raw))
                    return false;
                if (titlesMatchFuzzy(itunesTitle, qAlb.raw, itunesYear, zceneYear))
                    return true;
                const strippedQueryTitle = (0, exports.cleanSongQueryAlbumTitle)(qAlb.raw);
                if (strippedQueryTitle !== qAlb.raw && titlesMatchFuzzy(itunesTitle, strippedQueryTitle, itunesYear, zceneYear)) {
                    return true;
                }
                if (/\s+\/\s+/.test(qAlb.raw)) {
                    const sideVariants = getCleanVinylSideVariants(qAlb.raw);
                    for (const side of sideVariants) {
                        if (side === qAlb.raw || side === strippedQueryTitle)
                            continue;
                        const sideNorm = normalizeAlbumTitle(side);
                        if (sideNorm.length < 3 || isSelfTitledAlbumMatch(sideNorm, cleanArtistName))
                            continue;
                        if (GENERIC_ALBUM_TITLES.has(side.toLowerCase().trim()))
                            continue;
                        if (titlesMatchFuzzy(itunesTitle, side, itunesYear, zceneYear)) {
                            return true;
                        }
                    }
                }
                return false;
            };
            // Prioritize distinct named releases ahead of self-titled/demo variants and filter out collapsed entries
            const tier3bQualifying = [...qualifyingDiscography]
                .filter((q) => !isCollapsedSelfTitledOrGeneric(q.raw))
                .sort((a, b) => {
                const aCleanNorm = normalizeAlbumTitle((0, exports.cleanSongQueryAlbumTitle)(a.raw));
                const bCleanNorm = normalizeAlbumTitle((0, exports.cleanSongQueryAlbumTitle)(b.raw));
                const aIsLowPriority = aCleanNorm === targetNorm || /\bdemos?\b/i.test(a.raw) ? 1 : 0;
                const bIsLowPriority = bCleanNorm === targetNorm || /\bdemos?\b/i.test(b.raw) ? 1 : 0;
                return aIsLowPriority - bIsLowPriority;
            });
            const cappedAlbums = tier3bQualifying.slice(0, 4);
            const tier3bDiagnostics = [];
            const verifiedArtistIds = new Set();
            const matchedTrackArtistNameById = new Map();
            let hasPerQueryAmbiguity = false;
            // V47.10 Multi-Album Reissue Year-Drift Relaxation (>=2 distinct albums -> same unambiguous artistId)
            const reissueArtistAlbums = new Map();
            let hasReissuePerQueryAmbiguity = false;
            // Backing-band Tier 3B defense-in-depth (isolated from exact/optional-The path)
            const backingBandAlbumHits = new Map();
            let hasBackingBandPerQueryAmbiguity = false;
            // V47.10 / V47.11 Conflation-Pinned Compilation Track-Match Rescue:
            // Keyed by `${artistId}::${collectionId}` -> distinct matched Gemini album norms, track norms,
            // and collection-title album norms corroborated on the exact same compilation release.
            const compilationCandidates = new Map();
            for (const alb of cappedAlbums) {
                if (shouldStopScraping())
                    break;
                const cleanQueryAlb = (0, exports.cleanSongQueryAlbumTitle)(alb.raw);
                const queryTerm = `${cleanArtistName} ${cleanQueryAlb}`.trim();
                try {
                    const songUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(queryTerm)}&entity=song&limit=15${countryParam}`;
                    const songRes = await fetchItunesJsonWithRetryDetailed(songUrl, 4000, effectivePacer, artistRateState);
                    if (songRes.rateLimited || songRes.deadlineReached || songRes.perArtistCapReached || hasHardAbort()) {
                        const skipReason = songRes.rateLimited || artistRateState.rateLimited
                            ? 'rateLimited'
                            : (songRes.deadlineReached || artistRateState.deadlineReached ? 'deadlineReached' : 'perArtistCapReached');
                        tier3bDiagnostics.push(`"${alb.raw}"(q="${cleanQueryAlb}"):${skipReason}`);
                        break;
                    }
                    const data = songRes.data;
                    if (!data || !Array.isArray(data.results)) {
                        tier3bDiagnostics.push(`"${alb.raw}"(q="${cleanQueryAlb}"):noData`);
                        continue;
                    }
                    const matchedIdsForQuery = new Set();
                    const reissueIdsForQuery = new Set();
                    const backingIdsForQuery = new Map();
                    let rawSongCount = 0;
                    let artistMatchCount = 0;
                    let backingArtistMatchCount = 0;
                    let backingTitleMatchCount = 0;
                    let genreRejectCount = 0;
                    let eraRejectCount = 0;
                    let titleMatchCount = 0;
                    for (const track of data.results) {
                        if (!track || track.wrapperType !== 'track' || track.kind !== 'song')
                            continue;
                        rawSongCount++;
                        const rawTrackArtist = String(track.artistName || '').trim();
                        if (!rawTrackArtist || rawTrackArtist.toLowerCase() === 'various artists')
                            continue;
                        const isExactOrTheArtist = (0, exports.artistNamesMatchWithOptionalThe)(rawTrackArtist, cleanArtistName, { normalizeConjunctions: true });
                        const isBackingBandArtist = !isExactOrTheArtist &&
                            tier3bQualifying.length >= 2 &&
                            (0, exports.isFrontmanBackingBandMatch)(rawTrackArtist, cleanArtistName);
                        if (!isExactOrTheArtist && !isBackingBandArtist)
                            continue;
                        if (isExactOrTheArtist) {
                            artistMatchCount++;
                        }
                        else {
                            backingArtistMatchCount++;
                        }
                        const numericArtistId = Number(track.artistId);
                        if (!numericArtistId || isNaN(numericArtistId) || numericArtistId <= 0)
                            continue;
                        if (!matchedTrackArtistNameById.has(numericArtistId)) {
                            matchedTrackArtistNameById.set(numericArtistId, rawTrackArtist);
                        }
                        const trackCollectionName = String(track.collectionName || '').trim();
                        if (!trackCollectionName)
                            continue;
                        const trackYear = track.releaseDate ? new Date(track.releaseDate).getFullYear() : undefined;
                        const validTrackYear = trackYear && !isNaN(trackYear) ? trackYear : undefined;
                        const trackGenre = String(track.primaryGenreName || '');
                        const isStrictTrackGenre = (0, exports.evaluateGenreMatch)(trackGenre, genre, summary);
                        const isNonHostileTrackGenre = tier3bQualifying.length >= 2 && (0, exports.isCatalogCorroboratedNonHostileGenre)(trackGenre, genre || undefined);
                        if (!isStrictTrackGenre && !isNonHostileTrackGenre) {
                            genreRejectCount++;
                            continue;
                        }
                        // Formation-year floor (shared across strict, reissue, and compilation paths)
                        if (parsedFoundedYear !== undefined && validTrackYear !== undefined) {
                            if (validTrackYear < parsedFoundedYear - 1) {
                                eraRejectCount++;
                                continue;
                            }
                        }
                        // Path A & B: Collection or verified single/compilation track title matches Gemini release title
                        const rawTrackTitle = String(track.trackName || '').trim();
                        const withinStrictYearWindow = alb.year === undefined ||
                            (validTrackYear !== undefined && Math.abs(validTrackYear - alb.year) <= 2);
                        const collectionMatchedTitle = matchesTier3bTitle(trackCollectionName, alb, validTrackYear, alb.year);
                        if (isBackingBandArtist) {
                            if (collectionMatchedTitle && !KARAOKE_TRIBUTE_BLOCK_RE.test(trackCollectionName)) {
                                backingTitleMatchCount++;
                                const anchored = withinStrictYearWindow || REISSUE_MARKER_RE.test(trackCollectionName);
                                const prev = backingIdsForQuery.get(numericArtistId);
                                if (prev) {
                                    prev.strictGenreHit = prev.strictGenreHit || isStrictTrackGenre;
                                    prev.hasYearOrReissueAnchor = prev.hasYearOrReissueAnchor || anchored;
                                }
                                else {
                                    backingIdsForQuery.set(numericArtistId, {
                                        artistName: rawTrackArtist,
                                        strictGenreHit: isStrictTrackGenre,
                                        hasYearOrReissueAnchor: anchored,
                                    });
                                }
                            }
                            continue;
                        }
                        const trackMatchedTitle = Boolean(rawTrackTitle &&
                            withinStrictYearWindow &&
                            matchesTier3bTitle(rawTrackTitle, alb, validTrackYear, alb.year));
                        if (collectionMatchedTitle || trackMatchedTitle) {
                            titleMatchCount++;
                            if (collectionMatchedTitle) {
                                reissueIdsForQuery.add(numericArtistId);
                            }
                            // Strict single-album year proximity (|itunesYear - zceneYear| <= 2) + strict genre match
                            if (isStrictTrackGenre && withinStrictYearWindow) {
                                matchedIdsForQuery.add(numericArtistId);
                            }
                        }
                        // Path C: Compilation Track-Match Rescue (when >=2 qualifying Gemini titles exist)
                        if (tier3bQualifying.length >= 2 && exports.COMPILATION_COLLECTION_RE.test(trackCollectionName)) {
                            const numericCollectionId = Number(track.collectionId);
                            if (numericCollectionId > 0 && !isNaN(numericCollectionId)) {
                                const getOrCreateCompEntry = () => {
                                    const pairKey = `${numericArtistId}::${numericCollectionId}`;
                                    let entry = compilationCandidates.get(pairKey);
                                    if (!entry) {
                                        entry = {
                                            artistId: numericArtistId,
                                            collectionId: numericCollectionId,
                                            albumNorms: new Set(),
                                            trackNorms: new Set(),
                                            trackAlbumNorms: new Set(),
                                            collectionAlbumNorms: new Set(),
                                        };
                                        compilationCandidates.set(pairKey, entry);
                                    }
                                    return entry;
                                };
                                // 1. V47.11 / V47.12: Check if the compilation's collectionName itself matches any qualifying Gemini title
                                const cleanColl = (0, exports.cleanCollectionTitle)(trackCollectionName).toLowerCase().trim();
                                const normColl = normalizeAlbumTitle(trackCollectionName);
                                if (normColl.length >= 4 &&
                                    !GENERIC_ALBUM_TITLES.has(cleanColl) &&
                                    !GENERIC_ALBUM_TITLES.has(trackCollectionName.toLowerCase()) &&
                                    !(normColl === targetNorm && !hasQualifyingDescriptor(trackCollectionName))) {
                                    for (const qAlb of tier3bQualifying) {
                                        if (matchesTier3bTitle(trackCollectionName, qAlb)) {
                                            titleMatchCount++;
                                            const entry = getOrCreateCompEntry();
                                            entry.albumNorms.add(qAlb.norm);
                                            entry.collectionAlbumNorms.add(qAlb.norm);
                                        }
                                    }
                                }
                                // 2. V47.11 / V47.12: Cross-match returned compilation song row against all qualifying Gemini titles
                                const rawTrackName = String(track.trackName || '').trim();
                                const cleanTrack = (0, exports.cleanCollectionTitle)(rawTrackName).toLowerCase().trim();
                                const normTrack = normalizeAlbumTitle(rawTrackName);
                                if (normTrack.length >= 4 &&
                                    !GENERIC_ALBUM_TITLES.has(cleanTrack) &&
                                    !GENERIC_ALBUM_TITLES.has(rawTrackName.toLowerCase()) &&
                                    !(normTrack === targetNorm && !hasQualifyingDescriptor(rawTrackName))) {
                                    for (const qAlb of tier3bQualifying) {
                                        if (matchesTier3bTitle(rawTrackName, qAlb)) {
                                            titleMatchCount++;
                                            const entry = getOrCreateCompEntry();
                                            entry.albumNorms.add(qAlb.norm);
                                            entry.trackAlbumNorms.add(qAlb.norm);
                                            entry.trackNorms.add(normTrack);
                                        }
                                    }
                                }
                            }
                        }
                    }
                    tier3bDiagnostics.push(`"${alb.raw}"(q="${cleanQueryAlb}"):hits=${rawSongCount},artist=${artistMatchCount}${backingArtistMatchCount > 0 ? `,backingArtist=${backingArtistMatchCount},backingMatched=${backingTitleMatchCount}` : ''},genreReject=${genreRejectCount},eraReject=${eraRejectCount},matched=${titleMatchCount}`);
                    if (matchedIdsForQuery.size === 1) {
                        const [singleId] = Array.from(matchedIdsForQuery);
                        verifiedArtistIds.add(singleId);
                    }
                    else if (matchedIdsForQuery.size > 1) {
                        hasPerQueryAmbiguity = true;
                        console.warn(`[scrapeImageUrlBackend] [Tier 3B Ambiguity | ${storefrontLabel}] "${cleanArtistName}" album query "${alb.raw}" matched ${matchedIdsForQuery.size} distinct artistIds. Failing closed.`);
                        if (tier3bQualifying.length < 2)
                            break;
                    }
                    if (reissueIdsForQuery.size === 1) {
                        const [singleReissueId] = Array.from(reissueIdsForQuery);
                        if (!reissueArtistAlbums.has(singleReissueId)) {
                            reissueArtistAlbums.set(singleReissueId, new Set());
                        }
                        reissueArtistAlbums.get(singleReissueId).add(alb.norm);
                    }
                    else if (reissueIdsForQuery.size > 1) {
                        hasReissuePerQueryAmbiguity = true;
                    }
                    if (backingIdsForQuery.size === 1) {
                        const [[singleBbId, bbInfo]] = Array.from(backingIdsForQuery.entries());
                        const existingBb = backingBandAlbumHits.get(singleBbId);
                        if (existingBb) {
                            existingBb.albumNorms.add(alb.norm);
                            if (bbInfo.strictGenreHit)
                                existingBb.strictGenreHits += 1;
                            existingBb.hasYearOrReissueAnchor = existingBb.hasYearOrReissueAnchor || bbInfo.hasYearOrReissueAnchor;
                        }
                        else {
                            backingBandAlbumHits.set(singleBbId, {
                                artistName: bbInfo.artistName,
                                albumNorms: new Set([alb.norm]),
                                strictGenreHits: bbInfo.strictGenreHit ? 1 : 0,
                                hasYearOrReissueAnchor: bbInfo.hasYearOrReissueAnchor,
                            });
                        }
                    }
                    else if (backingIdsForQuery.size > 1) {
                        hasBackingBandPerQueryAmbiguity = true;
                    }
                }
                catch (err) {
                    tier3bDiagnostics.push(`"${alb.raw}"(q="${cleanQueryAlb}"):error`);
                    console.warn(`[scrapeImageUrlBackend] [Tier 3B Error | ${storefrontLabel}] Album-anchored lookup failed for "${queryTerm}":`, err?.message || err);
                }
            }
            if (!shouldStopScraping() && !hasPerQueryAmbiguity && verifiedArtistIds.size === 1) {
                const [verifiedArtistId] = Array.from(verifiedArtistIds);
                if (rejectedStorefrontArtistIds.has(verifiedArtistId) ||
                    (!storefront && regionalRejectedArtistIds.has(verifiedArtistId))) {
                    console.log(`[scrapeImageUrlBackend] [Tier 3B Dedupe | ${storefrontLabel}] "${cleanArtistName}" candidate #${verifiedArtistId} was already rejected; skipping duplicate album lookup.`);
                }
                else {
                    const isHostileConflatedProfile = hostileProfileArtistIds.has(verifiedArtistId);
                    const minRequiredReconciled = isHostileConflatedProfile ? 2 : 1;
                    const { artwork, heroCollectionId, albums, resolvedStorefront, rateLimited, deadlineReached, perArtistCapReached } = await (0, exports.fetchArtistCollections)(verifiedArtistId, storefront, sanityContext, { pacer: effectivePacer, artistRateState });
                    if (rateLimited || deadlineReached || perArtistCapReached || hasHardAbort())
                        break;
                    if (artwork && albums.length > 0) {
                        const allowTier3bElectronicBackfill = isTargetElectronic && !isHostileConflatedProfile && !hasPerQueryAmbiguity;
                        const primaryResult = reconcileDiscographyWithITunesDetailed(discography || [], albums, cleanArtistName, sanityContext, { emitDropLogs: false, allowUnmatchedBackfill: allowTier3bElectronicBackfill });
                        const reconciled = primaryResult.reconciled;
                        if (reconciled.length >= minRequiredReconciled) {
                            const finalized = await finalizeVerifiedDiscographyWithSecondaryStorefront({
                                artistId: verifiedArtistId,
                                resolvedPrimaryStorefront: resolvedStorefront ?? storefront,
                                primaryAlbums: albums,
                                primaryResult,
                                llmDiscography: discography || [],
                                artistNameForReconcile: cleanArtistName,
                                cleanArtistName,
                                sanityContext,
                                pacer: effectivePacer,
                                artistRateState,
                                allowUnmatchedBackfill: allowTier3bElectronicBackfill,
                            });
                            const decoratedDiscography = decorateDiscography(finalized.reconciled);
                            const bestArtwork = (0, exports.selectBestArtistArtworkWithCollection)(finalized.albums, decoratedDiscography, sanityContext);
                            const bestImageUrl = bestArtwork.imageUrl || artwork;
                            const resolvedHeroCollectionId = bestArtwork.imageUrl ? bestArtwork.collectionId : (heroCollectionId ?? null);
                            const verifiedArtistName = (0, exports.resolveVerifiedItunesArtistDisplayName)([...finalized.albums.map((a) => a?.artistName), matchedTrackArtistNameById.get(verifiedArtistId)], cleanArtistName);
                            console.log(`[scrapeImageUrlBackend] [Tier 3B Album-Anchored Hit | ${storefrontLabel}] "${cleanArtistName}" recovered verified iTunes artistId #${verifiedArtistId} with ${decoratedDiscography.length} reconciled release(s).`);
                            return { imageUrl: bestImageUrl, reconciledDiscography: decoratedDiscography, itunesArtistId: verifiedArtistId, heroItunesCollectionId: resolvedHeroCollectionId, verifiedArtistName };
                        }
                        else {
                            for (const w of primaryResult.dropWarnings)
                                console.warn(w);
                            if (isHostileConflatedProfile) {
                                console.warn(`[scrapeImageUrlBackend] [Tier 3B Hostile Conflation Block | ${storefrontLabel}] "${cleanArtistName}" candidate #${verifiedArtistId} was flagged with a hostile artist-level genre in Tier 1/3A and only corroborated ${reconciled.length} release(s) (<2 required). Rejecting.`);
                            }
                        }
                    }
                }
            }
            else if (verifiedArtistIds.size > 1) {
                console.warn(`[scrapeImageUrlBackend] [Tier 3B Cross-Query Ambiguity | ${storefrontLabel}] "${cleanArtistName}" matched ${verifiedArtistIds.size} distinct artistIds across album queries. Aborting fail-closed.`);
            }
            if (shouldStopScraping())
                break;
            // V47.10 Fallback 1: Multi-Album Reissue Year-Drift Relaxation (>=2 distinct albums on 1 unambiguous artistId)
            if (tier3bQualifying.length >= 2 && !hasReissuePerQueryAmbiguity && verifiedArtistIds.size <= 1) {
                const reissueWinners = Array.from(reissueArtistAlbums.entries()).filter(([_, set]) => set.size >= 2);
                if (reissueWinners.length === 1) {
                    const [reissueArtistId] = reissueWinners[0];
                    const { artwork, heroCollectionId, albums, resolvedStorefront, rateLimited, deadlineReached, perArtistCapReached } = await (0, exports.fetchArtistCollections)(reissueArtistId, storefront, sanityContext, { pacer: effectivePacer, artistRateState });
                    if (rateLimited || deadlineReached || perArtistCapReached || hasHardAbort())
                        break;
                    if (artwork && albums.length > 0) {
                        const primaryResult = reconcileDiscographyWithITunesDetailed(discography || [], albums, cleanArtistName, sanityContext, { emitDropLogs: false });
                        const reconciled = primaryResult.reconciled;
                        if (reconciled.length >= 2) {
                            const finalized = await finalizeVerifiedDiscographyWithSecondaryStorefront({
                                artistId: reissueArtistId,
                                resolvedPrimaryStorefront: resolvedStorefront ?? storefront,
                                primaryAlbums: albums,
                                primaryResult,
                                llmDiscography: discography || [],
                                artistNameForReconcile: cleanArtistName,
                                cleanArtistName,
                                sanityContext,
                                pacer: effectivePacer,
                                artistRateState,
                            });
                            const decoratedDiscography = decorateDiscography(finalized.reconciled);
                            const bestArtwork = (0, exports.selectBestArtistArtworkWithCollection)(finalized.albums, decoratedDiscography, sanityContext);
                            const bestImageUrl = bestArtwork.imageUrl || artwork;
                            const resolvedHeroCollectionId = bestArtwork.imageUrl ? bestArtwork.collectionId : (heroCollectionId ?? null);
                            const verifiedArtistName = (0, exports.resolveVerifiedItunesArtistDisplayName)([...finalized.albums.map((a) => a?.artistName), matchedTrackArtistNameById.get(reissueArtistId)], cleanArtistName);
                            console.log(`[scrapeImageUrlBackend] [Tier 3B Multi-Album Reissue Hit | ${storefrontLabel}] "${cleanArtistName}" recovered verified iTunes artistId #${reissueArtistId} across ${decoratedDiscography.length} reissued releases.`);
                            return { imageUrl: bestImageUrl, reconciledDiscography: decoratedDiscography, itunesArtistId: reissueArtistId, heroItunesCollectionId: resolvedHeroCollectionId, verifiedArtistName };
                        }
                        else {
                            for (const w of primaryResult.dropWarnings)
                                console.warn(w);
                        }
                    }
                }
            }
            if (shouldStopScraping())
                break;
            // V47.10 / V47.11 Fallback 2: Conflation-Pinned Compilation Track-Match Rescue
            if (tier3bQualifying.length >= 2) {
                const compilationWinners = Array.from(compilationCandidates.values()).filter((c) => {
                    if (c.albumNorms.size < 2)
                        return false;
                    if (c.trackNorms.size >= 2)
                        return true;
                    // V47.11: Allow 1 compilation collectionName match + >=1 distinct trackName match on the exact same (artistId, collectionId)
                    const hasDistinctCollectionMatch = Array.from(c.collectionAlbumNorms).some((colNorm) => !c.trackAlbumNorms.has(colNorm));
                    return c.trackNorms.size >= 1 && hasDistinctCollectionMatch;
                });
                if (compilationWinners.length === 1) {
                    const { artistId: compArtistId, collectionId: compCollectionId } = compilationWinners[0];
                    try {
                        const lookupUrl = `https://itunes.apple.com/lookup?id=${compCollectionId}&entity=album${countryParam}`;
                        const lookupRes = await fetchItunesJsonWithRetryDetailed(lookupUrl, 4000, effectivePacer, artistRateState);
                        if (lookupRes.rateLimited || lookupRes.deadlineReached || lookupRes.perArtistCapReached || hasHardAbort())
                            break;
                        const lookupData = lookupRes.data;
                        const coll = (lookupData?.results || []).find((r) => r &&
                            r.wrapperType === 'collection' &&
                            Number(r.collectionId) === compCollectionId &&
                            Number(r.artistId) === compArtistId);
                        if (coll) {
                            const collName = String(coll.collectionName || '').trim();
                            const collGenre = String(coll.primaryGenreName || '');
                            const collTrackCount = Number(coll.trackCount) || 0;
                            const collArtwork100 = typeof coll.artworkUrl100 === 'string' ? coll.artworkUrl100.trim() : '';
                            const collYearNum = coll.releaseDate ? new Date(coll.releaseDate).getFullYear() : undefined;
                            const validCollYear = collYearNum && !isNaN(collYearNum) ? collYearNum : undefined;
                            const passesEraFloor = parsedFoundedYear === undefined ||
                                validCollYear === undefined ||
                                validCollYear >= parsedFoundedYear - 1;
                            if (collName &&
                                exports.COMPILATION_COLLECTION_RE.test(collName) &&
                                collTrackCount >= 8 &&
                                ((0, exports.evaluateGenreMatch)(collGenre, genre, summary) ||
                                    (0, exports.isCatalogCorroboratedNonHostileGenre)(collGenre, genre || undefined)) &&
                                passesEraFloor &&
                                collArtwork100.length > 0) {
                                const pinnedImageUrl = collArtwork100.replace('100x100bb', '600x600bb');
                                const pinnedAlbumName = (0, exports.cleanCollectionTitle)(collName) || collName;
                                const pinnedDiscography = [
                                    {
                                        albumName: pinnedAlbumName,
                                        releaseYear: validCollYear ? String(validCollYear) : '',
                                        itunesCollectionId: compCollectionId,
                                    },
                                ];
                                const verifiedArtistName = (0, exports.resolveVerifiedItunesArtistDisplayName)([coll.artistName, matchedTrackArtistNameById.get(compArtistId)], cleanArtistName);
                                console.log(`[scrapeImageUrlBackend] [Tier 3B Compilation Rescue Hit | ${storefrontLabel}] "${cleanArtistName}" pinned to verified compilation "${pinnedAlbumName}" (artistId #${compArtistId}, collectionId #${compCollectionId}).`);
                                return {
                                    imageUrl: pinnedImageUrl,
                                    reconciledDiscography: decorateDiscography(pinnedDiscography),
                                    itunesArtistId: compArtistId,
                                    heroItunesCollectionId: compCollectionId,
                                    verifiedArtistName,
                                };
                            }
                        }
                    }
                    catch (err) {
                        console.warn(`[scrapeImageUrlBackend] [Tier 3B Compilation Lookup Error | ${storefrontLabel}] Failed verifying collectionId #${compCollectionId}:`, err?.message || err);
                    }
                }
                else if (compilationWinners.length > 1) {
                    console.warn(`[scrapeImageUrlBackend] [Tier 3B Compilation Ambiguity | ${storefrontLabel}] "${cleanArtistName}" matched ${compilationWinners.length} compilation pairs. Aborting fail-closed.`);
                }
            }
            // Backing-band Tier 3B Rescue (strictly after exact, reissue, and compilation rescues miss;
            // requires 1 unambiguous backing-band artistId matching >= 2 distinct studio collection titles with year/reissue anchor)
            if (tier3bQualifying.length >= 2 && !hasBackingBandPerQueryAmbiguity && !shouldStopScraping()) {
                const qualifiedBackingWinners = Array.from(backingBandAlbumHits.entries()).filter(([bbId, info]) => info.albumNorms.size >= 2 &&
                    info.hasYearOrReissueAnchor &&
                    !rejectedStorefrontArtistIds.has(bbId) &&
                    !(!storefront && regionalRejectedArtistIds.has(bbId)));
                if (qualifiedBackingWinners.length === 1) {
                    const [bbArtistId, bbInfo] = qualifiedBackingWinners[0];
                    const { artwork, heroCollectionId, albums, resolvedStorefront, rateLimited, deadlineReached, perArtistCapReached } = await (0, exports.fetchArtistCollections)(bbArtistId, storefront, sanityContext, { pacer: effectivePacer, artistRateState });
                    if (rateLimited || deadlineReached || perArtistCapReached || hasHardAbort())
                        break;
                    if (artwork && albums.length > 0) {
                        const primaryResult = reconcileDiscographyWithITunesDetailed(discography || [], albums, cleanArtistName, sanityContext, { emitDropLogs: false });
                        if (primaryResult.reconciled.length >= 2 && primaryResult.matchedLlmCount >= 2) {
                            const finalized = await finalizeVerifiedDiscographyWithSecondaryStorefront({
                                artistId: bbArtistId,
                                resolvedPrimaryStorefront: resolvedStorefront ?? storefront,
                                primaryAlbums: albums,
                                primaryResult,
                                llmDiscography: discography || [],
                                artistNameForReconcile: cleanArtistName,
                                cleanArtistName,
                                sanityContext,
                                pacer: effectivePacer,
                                artistRateState,
                            });
                            const decoratedDiscography = decorateDiscography(finalized.reconciled);
                            const bestArtwork = (0, exports.selectBestArtistArtworkWithCollection)(finalized.albums, decoratedDiscography, sanityContext);
                            const bestImageUrl = bestArtwork.imageUrl || artwork;
                            const resolvedHeroCollectionId = bestArtwork.imageUrl ? bestArtwork.collectionId : (heroCollectionId ?? null);
                            const verifiedArtistName = (0, exports.resolveVerifiedItunesArtistDisplayName)([...finalized.albums.map((a) => a?.artistName), bbInfo.artistName], cleanArtistName);
                            console.log(`[scrapeImageUrlBackend] [Tier 3B Backing-Band Hit | ${storefrontLabel}] "${cleanArtistName}" matched "${bbInfo.artistName}" (iTunes ID: #${bbArtistId}) with ${decoratedDiscography.length} reconciled release(s).`);
                            return {
                                imageUrl: bestImageUrl,
                                reconciledDiscography: decoratedDiscography,
                                itunesArtistId: bbArtistId,
                                heroItunesCollectionId: resolvedHeroCollectionId,
                                verifiedArtistName,
                            };
                        }
                        else {
                            rejectedStorefrontArtistIds.add(bbArtistId);
                            for (const w of primaryResult.dropWarnings)
                                console.warn(w);
                            console.warn(`[scrapeImageUrlBackend] [Tier 3B Backing-Band Reject | ${storefrontLabel}] "${cleanArtistName}" candidate #${bbArtistId} reconciled ${primaryResult.reconciled.length} release(s) (matchedLlm=${primaryResult.matchedLlmCount}, <2 required).`);
                        }
                    }
                    else {
                        rejectedStorefrontArtistIds.add(bbArtistId);
                    }
                }
                else if (qualifiedBackingWinners.length > 1) {
                    console.warn(`[scrapeImageUrlBackend] [Tier 3B Backing-Band Ambiguity | ${storefrontLabel}] "${cleanArtistName}" matched ${qualifiedBackingWinners.length} distinct backing-band artistIds. Aborting fail-closed.`);
                }
            }
            const compSummary = Array.from(compilationCandidates.entries())
                .map(([k, v]) => `${k}(albums=${v.albumNorms.size},tracks=${v.trackNorms.size},col=${v.collectionAlbumNorms.size})`)
                .join(', ');
            console.warn(`[scrapeImageUrlBackend] [Tier 3B Miss | ${storefrontLabel}] "${cleanArtistName}" (genre='${genre}', founded='${foundedYear || ''}') ` +
                `raw=[${(discography || []).map((d) => `"${d.albumName}"(${d.releaseYear || ''})`).join(', ')}] ` +
                `queries=[${tier3bDiagnostics.join('; ') || 'none'}] comp=[${compSummary || 'none'}]`);
        }
        if (shouldStopScraping())
            break;
        if (storefront) {
            for (const rid of rejectedStorefrontArtistIds) {
                regionalRejectedArtistIds.add(rid);
            }
            console.log(`[scrapeImageUrlBackend] Regional storefront '${storefront}' yielded 0 verified winners for "${cleanArtistName}". Falling back to default US storefront...`);
        }
    }
    // --- Tier 4: Reject Unverified Lone Wolves / Fail-Fast (Rule 38 Text-Only Discography Preservation) ---
    const preservedTextDiscography = (0, exports.sanitizeTextOnlyDiscography)(discography, cleanArtistName);
    const tier4ReasonTag = artistRateState.rateLimited
        ? ' (rate-limited)'
        : artistRateState.deadlineReached
            ? ' (deadline-budget-reached)'
            : artistRateState.perArtistCapReached
                ? ' (per-artist-cap-reached)'
                : '';
    console.warn(`[scrapeImageUrlBackend] [Tier 4 Reject] "${cleanArtistName}" failed all verification tiers${tier4ReasonTag}. Rejecting unverified image asset and preserving ${preservedTextDiscography.length} text-only discography item(s).`);
    return {
        imageUrl: null,
        reconciledDiscography: decorateDiscography(preservedTextDiscography),
        itunesArtistId: null,
        ...(artistRateState.rateLimited ? { rateLimited: true } : {}),
        ...(artistRateState.deadlineReached ? { deadlineReached: true } : {}),
        ...(artistRateState.perArtistCapReached && !artistRateState.deadlineReached && !artistRateState.rateLimited
            ? { perArtistCapReached: true }
            : {}),
    };
};
exports.scrapeImageUrlBackend = scrapeImageUrlBackend;
const generateSemanticLinkWeights = async (apiKey, detailsCacheEntries, links, usageCollector, seedIds = []) => {
    if (!Array.isArray(links) || links.length === 0)
        return [];
    const currentModel = exports.GEMINI_FLASH_MODEL;
    const ai = new genai_1.GoogleGenAI({ apiKey, httpOptions: { timeout: 300000 } });
    const seedIdSet = new Set(seedIds.map(s => String(s).toLowerCase().trim()));
    const endpointSet = new Set();
    links.forEach(l => {
        if (l?.source)
            endpointSet.add(String(l.source).toLowerCase());
        if (l?.target)
            endpointSet.add(String(l.target).toLowerCase());
    });
    // Map artist cache entries participating in artist-to-artist links to lightweight context
    const evaluationContext = detailsCacheEntries
        .filter(entry => entry && entry[0] && endpointSet.has(String(entry[0]).toLowerCase()))
        .map(entry => {
        const id = entry[0];
        const details = entry[1];
        return {
            id,
            isSceneRoot: seedIdSet.has(String(id).toLowerCase()),
            genre: details?.details?.genre || "Unknown",
            founded: details?.details?.founded || "Unknown",
            bio: details?.summary || details?.bio || ""
        };
    });
    const prompt = `You are calibrating the radial force-directed layout weights for a music scene constellation anchored by Root Artist ID(s): ${JSON.stringify(seedIds)}.

Evaluate each artist-to-artist link using the provided biographies and relationship predicates (forwardContext), and assign a semantic weight between 0.15 and 1.00 strictly following this 3-Tier Forced-Distribution Rubric:

- TIER 1 — INNER CIRCLE & DIRECT LINEAGE (0.85 to 1.00):
  Shared band members, direct spinoff/predecessor bands ("formed from the ashes of", "was formed by members of"), direct mentor/protégé discovery, or foundational co-architects of the exact same local micro-scene.
- TIER 2 — SCENE PEERS & CONTEMPORARIES (0.45 to 0.70):
  Active touring partners, shared labelmates, regional scene contemporaries, or direct stylistic peers from the same era.
- TIER 3 — OUTER ECHOES & LOOSE BRIDGES (0.15 to 0.35):
  Broader era or genre successors, secondary 2nd/3rd-hop stylistic branches, cross-scene stepping stones, or indirect commercial rivalries.

MANDATORY DISTRIBUTION RULE:
You MUST utilize the full 0.15 to 1.00 dynamic range across the provided links so the constellation forms distinct inner, middle, and outer radial rings. Do NOT bunch all weights in the 0.60–0.85 middle range. Reserve >= 0.85 strictly for Tier 1 Inner Circle ties, place standard contemporaries in 0.45–0.70, and score outer/secondary branches in 0.15–0.35.

Artist Context:
${JSON.stringify(evaluationContext)}

Artist-to-Artist Links to Evaluate:
${JSON.stringify(links)}
`;
    const responseSchema = {
        type: genai_1.Type.ARRAY,
        description: "An array of evaluated artist-to-artist links with calibrated 3-tier semantic weights.",
        items: {
            type: genai_1.Type.OBJECT,
            properties: {
                source: {
                    type: genai_1.Type.STRING,
                    description: "The exact source artist ID provided in the input."
                },
                target: {
                    type: genai_1.Type.STRING,
                    description: "The exact target artist ID provided in the input."
                },
                weight: {
                    type: genai_1.Type.NUMBER,
                    description: "A float between 0.15 (Tier 3 outer echo) and 1.00 (Tier 1 inner-circle lineage)."
                }
            },
            required: ["source", "target", "weight"]
        }
    };
    try {
        const response = await ai.models.generateContent({
            model: currentModel,
            contents: prompt,
            config: {
                responseMimeType: "application/json",
                responseSchema: responseSchema,
                thinkingConfig: { thinkingLevel: genai_1.ThinkingLevel.LOW },
            }
        });
        if (response.usageMetadata) {
            usageCollector.push(currentModel, {
                promptTokenCount: response.usageMetadata.promptTokenCount || 0,
                candidatesTokenCount: response.usageMetadata.candidatesTokenCount || 0,
                totalTokenCount: response.usageMetadata.totalTokenCount || 0
            });
        }
        const text = response.text;
        if (!text)
            return [];
        const parsed = JSON.parse(text);
        return parsed;
    }
    catch (error) {
        console.error("[generateSemanticLinkWeights] Failed to generate link weights:", error);
        return [];
    }
};
exports.generateSemanticLinkWeights = generateSemanticLinkWeights;
//# sourceMappingURL=curatorService.js.map