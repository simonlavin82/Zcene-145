"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.CANONICAL_LABEL_SLUG_ALIASES = void 0;
exports.resolveLeadingTheLabelCounterpart = resolveLeadingTheLabelCounterpart;
exports.normalizeCanonicalLabelId = normalizeCanonicalLabelId;
exports.cleanCanonicalLabelDisplayName = cleanCanonicalLabelDisplayName;
exports.extractSiblingSceneLabelEdges = extractSiblingSceneLabelEdges;
exports.reconcileSceneLabelLinks = reconcileSceneLabelLinks;
exports.reconcileMultiSceneLabelLinks = reconcileMultiSceneLabelLinks;
const labelRules_json_1 = __importDefault(require("./labelRules.json"));
const isoCountries_1 = require("./isoCountries");
exports.CANONICAL_LABEL_SLUG_ALIASES = {
    ...labelRules_json_1.default.aliases,
};
const MIN_ROOT_LENGTH = Number(labelRules_json_1.default.minRootLength) || 2;
const STOPWORD_ROOTS = new Set((labelRules_json_1.default.stopwordRoots || []).map((s) => String(s).toLowerCase()));
const SORTED_SLUG_SUFFIXES = [...(labelRules_json_1.default.slugSuffixes || [])]
    .map((s) => String(s).toLowerCase())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
const SLUG_SUFFIX_SET = new Set(SORTED_SLUG_SUFFIXES);
const SORTED_DISPLAY_SUFFIXES = [...(labelRules_json_1.default.displaySuffixes || [])]
    .map((s) => String(s).toLowerCase())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
const SCENE_NAMESPACE_PREFIX_RE = /^scene-\d+::/i;
function stripSceneNamespaceLocal(raw) {
    return raw.replace(SCENE_NAMESPACE_PREFIX_RE, '').trim();
}
function toAsciiKebabSlug(raw) {
    return stripSceneNamespaceLocal(raw)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/['’]/g, '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .substring(0, 256);
}
function titleCaseSlug(value) {
    const spaced = value.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!spaced)
        return '';
    return spaced
        .split(' ')
        .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : ''))
        .join(' ');
}
function isValidLabelRootSlug(candidateSlug) {
    if (!candidateSlug)
        return false;
    if (candidateSlug.length < MIN_ROOT_LENGTH)
        return false;
    if (STOPWORD_ROOTS.has(candidateSlug))
        return false;
    if (SLUG_SUFFIX_SET.has(candidateSlug))
        return false;
    return true;
}
/**
 * Returns the leading-`"the-"` counterpart slug for a canonical label ID
 * (e.g. `"the-pink"` -> `"pink"`, `"flenser"` -> `"the-flenser"`), while returning
 * `null` for protected/stopword/short roots (`"the-records"`, `"the-label"`, `"the-x"`, `"the-the"`, `"xl"`).
 * Keeps `normalizeCanonicalLabelId` lossless so genuine `"The X"` vs. `"X"` homonyms remain isolated.
 */
function resolveLeadingTheLabelCounterpart(slug) {
    if (!slug || typeof slug !== 'string')
        return null;
    const clean = toAsciiKebabSlug(slug);
    if (!clean)
        return null;
    if (clean.startsWith('the-')) {
        const rest = (0, isoCountries_1.stripLeadingTheFromSlug)(clean);
        return rest && rest !== clean && isValidLabelRootSlug(rest) ? rest : null;
    }
    return clean.length >= 3 && isValidLabelRootSlug(clean) ? `the-${clean}` : null;
}
function getLabelMatchKeyForReconciliation(rawOrCanon) {
    const canon = normalizeCanonicalLabelId(rawOrCanon);
    if (!canon)
        return '';
    if (canon.startsWith('the-')) {
        const rest = (0, isoCountries_1.stripLeadingTheFromSlug)(canon);
        if (rest && rest !== canon && isValidLabelRootSlug(rest)) {
            return rest;
        }
    }
    return canon;
}
function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
/**
 * Single-source canonical label slug normalizer shared across frontend, client cache,
 * backend curation ([Law 49]), and Cloud Run proxy (via shared/labelRules.json).
 * Collapses diacritics, apostrophes, trailing structural/imprint suffixes ONLY when a
 * valid non-stopword root of length >= minRootLength remains, and exact corporate aliases.
 */
function normalizeCanonicalLabelId(name) {
    if (!name || typeof name !== 'string')
        return '';
    let id = toAsciiKebabSlug(name);
    if (!id)
        return '';
    let strippedAny = true;
    while (strippedAny) {
        strippedAny = false;
        for (const suffix of SORTED_SLUG_SUFFIXES) {
            const token = `-${suffix}`;
            if (id.endsWith(token)) {
                const next = id.slice(0, -token.length);
                if (isValidLabelRootSlug(next)) {
                    id = next;
                    strippedAny = true;
                    break;
                }
                // Stop stripping once hitting a suffix that would violate root guardrails
                return Object.prototype.hasOwnProperty.call(exports.CANONICAL_LABEL_SLUG_ALIASES, id)
                    ? exports.CANONICAL_LABEL_SLUG_ALIASES[id]
                    : id;
            }
        }
    }
    if (Object.prototype.hasOwnProperty.call(exports.CANONICAL_LABEL_SLUG_ALIASES, id)) {
        return exports.CANONICAL_LABEL_SLUG_ALIASES[id];
    }
    return id;
}
/**
 * Normalizes a label display name by stripping trailing structural/imprint suffixes
 * (`Recording Company`, `Recording Co.`, `Record Company`, `Record Co.`, `Records`,
 * `Recordings`, `Inc.`, `Ltd.`, `LLC`, etc.) ONLY when a valid root remains,
 * and guaranteeing title casing for database slugs.
 */
function cleanCanonicalLabelDisplayName(rawIdOrName) {
    if (!rawIdOrName || typeof rawIdOrName !== 'string')
        return '';
    const unquoted = stripSceneNamespaceLocal(rawIdOrName)
        .replace(/^["']+|["']+$/g, '')
        .trim();
    if (!unquoted)
        return '';
    let candidate = unquoted;
    let strippedAny = true;
    while (strippedAny) {
        strippedAny = false;
        for (const suffix of SORTED_DISPLAY_SUFFIXES) {
            const suffixPattern = suffix
                .split(/\s+/)
                .map((part) => escapeRegExp(part))
                .join('[-_\\s]+');
            const re = new RegExp(`(?:[-_\\s]+${suffixPattern})\\.?\\s*$`, 'i');
            if (re.test(candidate)) {
                const next = candidate.replace(re, '').trim();
                const nextSlug = toAsciiKebabSlug(next);
                if (isValidLabelRootSlug(nextSlug)) {
                    candidate = next;
                    strippedAny = true;
                    break;
                }
            }
        }
    }
    const finalCandidate = candidate.trim() || unquoted;
    if (/^[a-z0-9\s-_]+$/.test(finalCandidate) && !/[A-Z]/.test(finalCandidate)) {
        return titleCaseSlug(finalCandidate);
    }
    if (finalCandidate.includes('-') || finalCandidate.includes('_')) {
        return titleCaseSlug(finalCandidate);
    }
    return finalCandidate;
}
const DEFAULT_ARTIST_TO_LABEL_CONTEXT = 'released catalog recordings via';
const DEFAULT_LABEL_TO_ARTIST_CONTEXT = 'issued key releases for';
function getLinkEndpointId(ep) {
    if (!ep)
        return '';
    if (typeof ep === 'string')
        return ep;
    if (typeof ep === 'object' && typeof ep.id === 'string')
        return ep.id;
    return String(ep.id ?? '');
}
function normalizeArtistNameKeyForExactMatch(raw) {
    if (!raw || typeof raw !== 'string')
        return '';
    const cleaned = stripSceneNamespaceLocal(raw)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/&/g, ' and ')
        .replace(/['’]/g, '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
    if (!cleaned)
        return '';
    return (0, isoCountries_1.stripLeadingTheFromSlug)(cleaned) || cleaned;
}
function getArtistMatchKeys(node) {
    const rawCanon = stripSceneNamespaceLocal(String(node?.canonicalId || node?.id || ''));
    const artistCanonSlug = toAsciiKebabSlug(rawCanon);
    const artistIso = (0, isoCountries_1.extractTrailingCountryIso)(artistCanonSlug);
    const artistBare = artistIso
        ? (0, isoCountries_1.stripCountrySlug)(artistCanonSlug, artistIso)
        : (0, isoCountries_1.stripCountrySlug)(artistCanonSlug);
    const artistBareNoThe = (0, isoCountries_1.stripLeadingTheFromSlug)(artistBare) || artistBare;
    const nameKeys = new Set();
    const addExactKey = (val) => {
        if (!val || typeof val !== 'string')
            return;
        const k = normalizeArtistNameKeyForExactMatch(val);
        if (k)
            nameKeys.add(k);
    };
    // Use already-stripped artistBare / artistBareNoThe so band names ending in ISO codes (e.g. "end-it")
    // are NEVER double-stripped to "end".
    addExactKey(artistBare);
    addExactKey(artistBareNoThe);
    addExactKey(node?.label);
    return {
        artistCanon: rawCanon,
        artistIso,
        artistBareNoThe,
        nameKeys,
    };
}
function getLabelCanonicalKey(node) {
    return normalizeCanonicalLabelId(String(node?.label || node?.canonicalId || node?.id || ''));
}
function makeUndirectedPairKey(idA, idB) {
    return [String(idA).toLowerCase(), String(idB).toLowerCase()].sort().join('--');
}
function extractExplicitLabelTokensFromArtist(artistProfile, artistNode) {
    const rawSources = [
        artistProfile?.details?.labels,
        artistProfile?.details?.label,
        artistNode?.recordLabel,
        artistNode?.labels,
    ];
    const out = [];
    for (const src of rawSources) {
        if (!src)
            continue;
        if (Array.isArray(src)) {
            for (const item of src) {
                if (typeof item === 'string' && item.trim()) {
                    out.push(item.trim());
                }
            }
        }
        else if (typeof src === 'string' && src.trim()) {
            for (const part of src.split(/[,;/]/)) {
                const trimmed = part.trim();
                if (trimmed)
                    out.push(trimmed);
            }
        }
    }
    return out;
}
function extractStructuredDiscographyArtists(labelProfile) {
    const discog = Array.isArray(labelProfile?.discography) ? labelProfile.discography : [];
    const extracted = [];
    for (const item of discog) {
        const albumTitle = String(item?.albumName || '').trim();
        if (!albumTitle)
            continue;
        const parenMatch = albumTitle.match(/\(([^)]+)\)\s*$/);
        if (parenMatch && parenMatch[1]?.trim()) {
            extracted.push(parenMatch[1].trim());
        }
        const dashParts = albumTitle.split(/\s+-\s+/);
        if (dashParts.length >= 2 && dashParts[0]?.trim()) {
            extracted.push(dashParts[0].trim());
        }
    }
    return extracted;
}
/**
 * Extracts all existing intra-scene artist <-> label edges across populated scenes
 * keyed by `${artistBareNoThe}::${canonicalLabelId}` with ISO metadata so homonyms
 * with disjoint countries never cross-pollinate.
 */
function extractSiblingSceneLabelEdges(scenes) {
    const map = new Map();
    if (!Array.isArray(scenes) || scenes.length === 0)
        return map;
    for (const scene of scenes) {
        const nodes = Array.isArray(scene?.graphData?.nodes) ? scene.graphData.nodes : [];
        const links = Array.isArray(scene?.graphData?.links) ? scene.graphData.links : [];
        if (nodes.length === 0 || links.length === 0)
            continue;
        const nodeById = new Map();
        for (const n of nodes) {
            if (n?.id)
                nodeById.set(String(n.id).toLowerCase(), n);
        }
        for (const link of links) {
            if (!link || link.isCrossSceneBridge)
                continue;
            const sId = getLinkEndpointId(link.source);
            const tId = getLinkEndpointId(link.target);
            if (!sId || !tId)
                continue;
            const sNode = nodeById.get(sId.toLowerCase());
            const tNode = nodeById.get(tId.toLowerCase());
            if (!sNode || !tNode)
                continue;
            const sType = String(sNode.type || 'artist').toLowerCase();
            const tType = String(tNode.type || 'artist').toLowerCase();
            let artistNode = null;
            let labelNode = null;
            let sourceIsArtist = true;
            if (sType === 'artist' && tType === 'label') {
                artistNode = sNode;
                labelNode = tNode;
                sourceIsArtist = true;
            }
            else if (sType === 'label' && tType === 'artist') {
                artistNode = tNode;
                labelNode = sNode;
                sourceIsArtist = false;
            }
            else {
                continue;
            }
            const { artistIso, artistBareNoThe } = getArtistMatchKeys(artistNode);
            const labelCanon = getLabelMatchKeyForReconciliation(String(labelNode?.label || labelNode?.canonicalId || labelNode?.id || ''));
            if (!artistBareNoThe || !labelCanon)
                continue;
            const key = `${artistBareNoThe}::${labelCanon}`;
            const forwardContext = sourceIsArtist
                ? (typeof link.forwardContext === 'string' && link.forwardContext.trim() ? link.forwardContext.trim() : undefined)
                : (typeof link.inverseContext === 'string' && link.inverseContext.trim() ? link.inverseContext.trim() : undefined);
            const inverseContext = sourceIsArtist
                ? (typeof link.inverseContext === 'string' && link.inverseContext.trim() ? link.inverseContext.trim() : undefined)
                : (typeof link.forwardContext === 'string' && link.forwardContext.trim() ? link.forwardContext.trim() : undefined);
            const list = map.get(key) || [];
            const existing = list.find((e) => e.artistIso === artistIso &&
                ((e.forwardContext || '') === (forwardContext || '')) &&
                ((e.inverseContext || '') === (inverseContext || '')));
            if (!existing) {
                list.push({
                    artistIso,
                    ...(forwardContext ? { forwardContext } : {}),
                    ...(inverseContext ? { inverseContext } : {}),
                });
                map.set(key, list);
            }
        }
    }
    return map;
}
/**
 * Deterministic, $0-AI-cost multi-label edge reconciliation for a single scene.
 *
 * STRICT ZERO-NEW-NODES CONTRACT:
 *   - NEVER mutates, adds, or removes any entry in `nodes`.
 *   - ONLY connects existing `artist` nodes to existing `label` nodes already in `nodes`.
 *
 * High-precision signals (priority order, NO free-text `artist.summary` scanning):
 *   1. Cross-scene sibling label edges (inheriting Column 2 directional context, ISO-guarded)
 *   2. Explicit artist label metadata (`details.label`, `node.recordLabel`, `node.labels`)
 *   3. Hydrated Label roster corroboration (`details.notableArtists` & structured `discography`)
 */
function reconcileSceneLabelLinks(params) {
    const { nodes, links, detailsLookup, siblingSceneLabelEdges } = params;
    if (!Array.isArray(nodes) || !Array.isArray(links) || nodes.length === 0) {
        return { addedCount: 0, addedLinks: [] };
    }
    const artistNodes = nodes.filter((n) => n && n.id && String(n.type || 'artist').toLowerCase() === 'artist');
    const labelNodes = nodes.filter((n) => n && n.id && String(n.type || '').toLowerCase() === 'label');
    if (artistNodes.length === 0 || labelNodes.length === 0) {
        return { addedCount: 0, addedLinks: [] };
    }
    const existingPairKeys = new Set();
    for (const link of links) {
        if (!link)
            continue;
        const sId = getLinkEndpointId(link.source);
        const tId = getLinkEndpointId(link.target);
        if (sId && tId) {
            existingPairKeys.add(makeUndirectedPairKey(sId, tId));
        }
    }
    // Pre-compute label canonical keys and roster match sets once per label
    const labelEntries = labelNodes.map((labelNode) => {
        const labelCanon = getLabelCanonicalKey(labelNode);
        const rawId = stripSceneNamespaceLocal(String(labelNode.id));
        const labelProfile = detailsLookup
            ? (detailsLookup(labelCanon, true) || detailsLookup(rawId, true) || detailsLookup(String(labelNode.id), true))
            : null;
        const rosterNameKeys = new Set();
        if (labelProfile && typeof labelProfile === 'object') {
            const notableArtists = Array.isArray(labelProfile?.details?.notableArtists)
                ? labelProfile.details.notableArtists
                : [];
            for (const rawNotable of notableArtists) {
                if (typeof rawNotable === 'string' && rawNotable.trim()) {
                    const k = normalizeArtistNameKeyForExactMatch(rawNotable);
                    if (k)
                        rosterNameKeys.add(k);
                }
            }
            for (const discogArtist of extractStructuredDiscographyArtists(labelProfile)) {
                const k = normalizeArtistNameKeyForExactMatch(discogArtist);
                if (k)
                    rosterNameKeys.add(k);
            }
        }
        return {
            node: labelNode,
            labelCanon,
            labelMatchKey: getLabelMatchKeyForReconciliation(labelCanon),
            rosterNameKeys,
        };
    });
    const addedLinks = [];
    for (const artistNode of artistNodes) {
        const artistKeys = getArtistMatchKeys(artistNode);
        const artistProfile = detailsLookup
            ? (detailsLookup(artistKeys.artistCanon, false) ||
                detailsLookup(String(artistNode.id), false) ||
                detailsLookup(artistKeys.artistBareNoThe, false))
            : null;
        const explicitLabelSlugs = new Set();
        for (const token of extractExplicitLabelTokensFromArtist(artistProfile, artistNode)) {
            const slug = getLabelMatchKeyForReconciliation(token);
            if (slug)
                explicitLabelSlugs.add(slug);
        }
        for (const labelEntry of labelEntries) {
            if (!labelEntry.labelCanon)
                continue;
            const pairKey = makeUndirectedPairKey(String(artistNode.id), String(labelEntry.node.id));
            if (existingPairKeys.has(pairKey))
                continue;
            let matched = false;
            let forwardContext;
            let inverseContext;
            // Signal 1: Cross-scene sibling label edges (ISO-compatible)
            if (siblingSceneLabelEdges && artistKeys.artistBareNoThe) {
                const siblingKey = `${artistKeys.artistBareNoThe}::${labelEntry.labelMatchKey}`;
                const siblingEntries = siblingSceneLabelEdges.get(siblingKey);
                if (siblingEntries && siblingEntries.length > 0) {
                    const compatibleEntry = siblingEntries.find((e) => (0, isoCountries_1.areCountryIsosCompatible)(artistKeys.artistIso, e.artistIso) &&
                        Boolean(e.forwardContext || e.inverseContext)) ||
                        siblingEntries.find((e) => (0, isoCountries_1.areCountryIsosCompatible)(artistKeys.artistIso, e.artistIso));
                    if (compatibleEntry) {
                        matched = true;
                        forwardContext = compatibleEntry.forwardContext;
                        inverseContext = compatibleEntry.inverseContext;
                    }
                }
            }
            // Signal 2: Explicit artist label metadata
            if (!matched && explicitLabelSlugs.has(labelEntry.labelMatchKey)) {
                matched = true;
            }
            // Signal 3: Hydrated Label roster corroboration (notableArtists / structured discography)
            if (!matched && labelEntry.rosterNameKeys.size > 0) {
                for (const aKey of artistKeys.nameKeys) {
                    if (labelEntry.rosterNameKeys.has(aKey)) {
                        matched = true;
                        break;
                    }
                }
            }
            if (!matched)
                continue;
            const newLink = {
                source: artistNode.id,
                target: labelEntry.node.id,
                value: 1,
                weight: 0.7,
                forwardContext: forwardContext || DEFAULT_ARTIST_TO_LABEL_CONTEXT,
                inverseContext: inverseContext || DEFAULT_LABEL_TO_ARTIST_CONTEXT,
            };
            links.push(newLink);
            addedLinks.push(newLink);
            existingPairKeys.add(pairKey);
        }
    }
    return {
        addedCount: addedLinks.length,
        addedLinks,
    };
}
function buildDetailsLookupFromSource(detailsSource) {
    if (!detailsSource)
        return undefined;
    const getRaw = (key) => {
        if (!key)
            return undefined;
        if (detailsSource instanceof Map) {
            return detailsSource.get(key);
        }
        return Object.prototype.hasOwnProperty.call(detailsSource, key)
            ? detailsSource[key]
            : undefined;
    };
    return (id, isLabel) => {
        if (!id)
            return undefined;
        const stripped = stripSceneNamespaceLocal(id);
        const lower = stripped.toLowerCase();
        const candidates = isLabel
            ? [id, stripped, lower, normalizeCanonicalLabelId(stripped)]
            : [id, stripped, lower, (0, isoCountries_1.stripCountrySlug)(lower), toAsciiKebabSlug(stripped)];
        for (const c of candidates) {
            if (!c)
                continue;
            const val = getRaw(c);
            if (val && typeof val === 'object') {
                if (isLabel) {
                    // Guard against artist profile collision when looking up a label
                    const hasArtistMarkers = Boolean(val.sonicDna ||
                        (typeof val.details?.style === 'string' && val.details.style.trim().length > 0) ||
                        (typeof val.imageUrl === 'string' && val.imageUrl.trim().length > 0));
                    if (hasArtistMarkers)
                        continue;
                }
                return val;
            }
        }
        return undefined;
    };
}
/**
 * Runs deterministic multi-label edge reconciliation across all populated scenes on a board
 * (used during Final Hop / Step 3B assembly so earlier hops inherit sibling label edges
 * discovered in later hops, e.g., Hop 2 Scene 3 inheriting from Hop 3 Bridge Scene 2).
 * NEVER spawns new nodes and NEVER modifies node coordinates.
 */
function reconcileMultiSceneLabelLinks(scenes, detailsSource) {
    if (!Array.isArray(scenes) || scenes.length === 0)
        return 0;
    const siblingSceneLabelEdges = extractSiblingSceneLabelEdges(scenes);
    const detailsLookup = buildDetailsLookupFromSource(detailsSource);
    let totalAdded = 0;
    for (const scene of scenes) {
        const nodes = scene?.graphData?.nodes;
        const links = scene?.graphData?.links;
        if (!Array.isArray(nodes) || !Array.isArray(links) || nodes.length === 0)
            continue;
        const res = reconcileSceneLabelLinks({
            nodes,
            links,
            detailsLookup,
            siblingSceneLabelEdges,
        });
        totalAdded += res.addedCount;
    }
    return totalAdded;
}
//# sourceMappingURL=labelNormalization.js.map