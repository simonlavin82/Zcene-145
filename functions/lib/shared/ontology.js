"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAJOR_UMBRELLA_PARENTS = void 0;
exports.extractPersonDisplayName = extractPersonDisplayName;
exports.normalizePersonSlug = normalizePersonSlug;
exports.isCrossEntityMatchablePersonSlug = isCrossEntityMatchablePersonSlug;
exports.derivePersonSlugs = derivePersonSlugs;
exports.sanitizeProducersList = sanitizeProducersList;
exports.sanitizeLabelOntology = sanitizeLabelOntology;
exports.computeProjectOntologyReceipts = computeProjectOntologyReceipts;
exports.filterReceiptsForEntity = filterReceiptsForEntity;
exports.findReceiptsBetweenEntities = findReceiptsBetweenEntities;
exports.formatOntologyReceiptsForPrompt = formatOntologyReceiptsForPrompt;
exports.evaluateMarkerOntologyMatch = evaluateMarkerOntologyMatch;
exports.computeBoardSharedMembersIndex = computeBoardSharedMembersIndex;
const labelNormalization_1 = require("./labelNormalization");
const isoCountries_1 = require("./isoCountries");
const SCENE_NAMESPACE_PREFIX_RE = /^scene-\d+::/i;
const MAX_ERA_SPAN_FOR_PERSON_MATCH = 55;
const PERSON_PLACEHOLDER_STOPWORDS = new Set([
    'self',
    'self-produced',
    'various',
    'various-artists',
    'unknown',
    'none',
    'n-a',
    'anonymous',
    'session-musicians',
    'session-musician',
    'touring-members',
    'touring-member',
    'backing-band',
    'live-band',
    'studio-band',
    'multiple-producers',
    'co-produced',
    'the-band',
    'lead-vocals',
    'vocals',
    'guitar',
    'bass',
    'drums',
    'producer',
    'co-founder',
    'founder',
    'executive',
    'independent',
    'unsigned',
    'diy',
    'uncredited',
    'tbd',
    'misc',
]);
const GENERIC_MULTIWORD_STOPWORDS = new Set([
    'self-produced',
    'various-artists',
    'session-musicians',
    'session-musician',
    'touring-members',
    'touring-member',
    'backing-band',
    'live-band',
    'studio-band',
    'multiple-producers',
    'co-produced',
    'the-band',
    'lead-vocals',
    'backing-vocals',
    'rhythm-guitar',
    'lead-guitar',
    'bass-guitar',
    'drum-machine',
    'co-founder',
    'record-producer',
    'executive-producer',
    'additional-musicians',
    'guest-musicians',
    'studio-musicians',
    'full-band',
    'the-artist',
    'not-available',
    'not-applicable',
    'no-producer',
    'unknown-producer',
    'unknown-artist',
    'unknown-founder',
    'original-lineup',
    'current-lineup',
    'past-members',
    'former-members',
]);
const LABEL_PLACEHOLDER_STOPWORDS = new Set([
    'independent',
    'self-released',
    'self released',
    'none',
    'unknown',
    'n/a',
    'na',
    'unsigned',
    'diy',
    'various',
    'not available',
    'not applicable',
    'private',
    'own label',
    'self',
]);
/**
 * Major conglomerate umbrella parents: direct parent/sub-imprint links are allowed
 * when the parent label itself is on the map, but sibling-label links under these
 * umbrellas are suppressed to prevent noisy false positives across unrelated genres.
 */
exports.MAJOR_UMBRELLA_PARENTS = new Set([
    'universal-music-group',
    'universal',
    'sony-music',
    'sony',
    'sony-bmg',
    'warner-music-group',
    'warner-bros',
    'warner-brothers',
    'warner',
    'emi',
    'bmg',
    'polygram',
]);
function stripSceneNamespaceLocal(raw) {
    return String(raw || '').replace(SCENE_NAMESPACE_PREFIX_RE, '').trim();
}
function toAsciiSlug(raw) {
    return String(raw || '')
        .replace(/[ðđ]/g, 'd')
        .replace(/[ÐĐ]/g, 'D')
        .replace(/[ø]/g, 'o')
        .replace(/[Ø]/g, 'O')
        .replace(/[ł]/g, 'l')
        .replace(/[Ł]/g, 'L')
        .replace(/[ß]/g, 'ss')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/['’‘"`]/g, '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
}
function titleCaseFromSlug(slug) {
    return slug
        .split('-')
        .filter(Boolean)
        .map((part) => (part.length === 1 ? part.toUpperCase() : part.charAt(0).toUpperCase() + part.slice(1)))
        .join(' ');
}
function extractRawString(entry) {
    if (typeof entry === 'string')
        return entry;
    if (entry && typeof entry === 'object' && typeof entry.name === 'string') {
        return entry.name;
    }
    return '';
}
/**
 * Strips parenthetical roles/dates, citation markers, and trailing role clauses
 * from a raw member, producer, or founder string.
 */
function extractPersonDisplayName(raw) {
    if (typeof raw !== 'string')
        return '';
    return raw
        .replace(/\[\s*\d+(?:\s*,\s*\d+)*\s*\]/g, '')
        .replace(/\[\s*(?:cite|citation)[^\]]*\]/gi, '')
        .replace(/\s*\([^)]*\)/g, '')
        .replace(/\s*[-:]\s*(?:vocals?|lead vocals?|backing vocals?|guitar|lead guitar|rhythm guitar|bass|drums?|percussion|keys?|keyboards?|synths?|synthesizers?|producer|co-producer|engineer|founder|co-founder|executive|owner|manager|a&r|dj|mc|rapper|composer|songwriter|multi-instrumentalist).*$/i, '')
        .replace(/^["'\s,.;:]+|["'\s,.;:]+$/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}
/**
 * Deterministically normalizes a person display string to a kebab-case slug.
 * Returns null when empty, too short (< 4 chars), or matching placeholder stopwords.
 */
function normalizePersonSlug(raw) {
    const display = extractPersonDisplayName(raw);
    if (!display)
        return null;
    const slug = toAsciiSlug(display);
    if (!slug || slug.length < 4)
        return null;
    if (PERSON_PLACEHOLDER_STOPWORDS.has(slug))
        return null;
    if (GENERIC_MULTIWORD_STOPWORDS.has(slug))
        return null;
    return slug;
}
/**
 * Strict multi-token anti-homonym guard for cross-entity person intersections.
 * Requires at least 2 hyphen-separated tokens (allows initials like "j-robbins" or "j-dilla"),
 * total length >= 5, last token length >= 2, and exclusion from generic/role stopwords.
 */
function isCrossEntityMatchablePersonSlug(slug) {
    if (!slug || typeof slug !== 'string')
        return false;
    const clean = slug.trim().toLowerCase();
    if (clean.length < 5)
        return false;
    if (PERSON_PLACEHOLDER_STOPWORDS.has(clean) || GENERIC_MULTIWORD_STOPWORDS.has(clean)) {
        return false;
    }
    const parts = clean.split('-').filter(Boolean);
    if (parts.length < 2)
        return false;
    const first = parts[0];
    const last = parts[parts.length - 1];
    if (first.length < 1 || last.length < 2)
        return false;
    if (parts.every((p) => /^\d+$/.test(p)))
        return false;
    return true;
}
/**
 * Derives deduplicated normalized person slugs from an array of member/producer/founder entries.
 */
function derivePersonSlugs(rawList, excludeSelfName) {
    if (!Array.isArray(rawList))
        return [];
    const selfSlug = excludeSelfName ? normalizePersonSlug(excludeSelfName) : null;
    const seen = new Set();
    const out = [];
    for (const item of rawList) {
        const rawStr = extractRawString(item);
        if (!rawStr)
            continue;
        const slug = normalizePersonSlug(rawStr);
        if (!slug)
            continue;
        if (selfSlug && slug === selfSlug)
            continue;
        if (seen.has(slug))
            continue;
        seen.add(slug);
        out.push(slug);
    }
    return out;
}
/**
 * Sanitizes artist producers (capped at 4), removing placeholders, duplicates,
 * and self-band references, returning parallel `producers` and `producerSlugs`.
 */
function sanitizeProducersList(rawList, artistName) {
    if (!Array.isArray(rawList)) {
        return { producers: [], producerSlugs: [] };
    }
    const selfSlug = artistName ? normalizePersonSlug(artistName) : null;
    const selfRawSlug = artistName ? toAsciiSlug(artistName) : null;
    const seen = new Set();
    const producers = [];
    const producerSlugs = [];
    for (const item of rawList) {
        const display = extractPersonDisplayName(extractRawString(item));
        if (!display)
            continue;
        const slug = normalizePersonSlug(display);
        if (!slug)
            continue;
        if ((selfSlug && slug === selfSlug) || (selfRawSlug && slug === selfRawSlug))
            continue;
        if (seen.has(slug))
            continue;
        seen.add(slug);
        producers.push(display);
        producerSlugs.push(slug);
        if (producers.length >= 4)
            break;
    }
    return { producers, producerSlugs };
}
/**
 * Sanitizes label ontology fields (`parentLabel`, `parentLabelSlug`, `founders`, `founderSlugs`).
 * Rejects placeholders and self-parenting, capping founders at 3.
 */
function sanitizeLabelOntology(rawParent, rawFounders, labelCanonicalId) {
    const selfLabelSlug = (0, labelNormalization_1.normalizeCanonicalLabelId)(labelCanonicalId || '');
    let parentLabel = null;
    let parentLabelSlug = null;
    if (typeof rawParent === 'string') {
        const trimmed = rawParent
            .replace(/\[\s*\d+(?:\s*,\s*\d+)*\s*\]/g, '')
            .replace(/^["'\s]+|["'\s]+$/g, '')
            .replace(/\s+/g, ' ')
            .trim();
        if (trimmed && !LABEL_PLACEHOLDER_STOPWORDS.has(trimmed.toLowerCase())) {
            const display = (0, labelNormalization_1.cleanCanonicalLabelDisplayName)(trimmed);
            const slug = (0, labelNormalization_1.normalizeCanonicalLabelId)(display || trimmed);
            if (display &&
                slug &&
                !LABEL_PLACEHOLDER_STOPWORDS.has(slug) &&
                (!selfLabelSlug || slug !== selfLabelSlug)) {
                parentLabel = display;
                parentLabelSlug = slug;
            }
        }
    }
    const founders = [];
    const founderSlugs = [];
    const seen = new Set();
    if (Array.isArray(rawFounders)) {
        for (const item of rawFounders) {
            const display = extractPersonDisplayName(extractRawString(item));
            if (!display)
                continue;
            const slug = normalizePersonSlug(display);
            if (!slug)
                continue;
            if (selfLabelSlug && slug === selfLabelSlug)
                continue;
            if (seen.has(slug))
                continue;
            seen.add(slug);
            founders.push(display);
            founderSlugs.push(slug);
            if (founders.length >= 3)
                break;
        }
    }
    return { parentLabel, parentLabelSlug, founders, founderSlugs };
}
function buildLookupMapFromDetailsCache(detailsCache) {
    const lookup = new Map();
    if (!detailsCache)
        return lookup;
    const registerEntry = (rawKey, val) => {
        if (!val || typeof val !== 'object')
            return;
        const key = stripSceneNamespaceLocal(String(rawKey || ''));
        if (!key)
            return;
        if (!lookup.has(key))
            lookup.set(key, val);
        const lower = key.toLowerCase();
        if (!lookup.has(lower))
            lookup.set(lower, val);
        const slug = toAsciiSlug(key);
        if (slug && !lookup.has(slug))
            lookup.set(slug, val);
        const bare = (0, isoCountries_1.stripCountrySlug)(slug);
        if (bare && !lookup.has(bare))
            lookup.set(bare, val);
        const lblSlug = (0, labelNormalization_1.normalizeCanonicalLabelId)(key);
        if (lblSlug && !lookup.has(`label:${lblSlug}`))
            lookup.set(`label:${lblSlug}`, val);
        const artistName = typeof val?.details?.artist === 'string' ? val.details.artist.trim() : '';
        if (artistName) {
            const aSlug = toAsciiSlug(artistName);
            if (aSlug && !lookup.has(aSlug))
                lookup.set(aSlug, val);
            const aLblSlug = (0, labelNormalization_1.normalizeCanonicalLabelId)(artistName);
            if (aLblSlug && !lookup.has(`label:${aLblSlug}`))
                lookup.set(`label:${aLblSlug}`, val);
        }
    };
    if (detailsCache instanceof Map) {
        detailsCache.forEach((v, k) => registerEntry(String(k), v));
    }
    else if (Array.isArray(detailsCache)) {
        for (const entry of detailsCache) {
            if (Array.isArray(entry) && entry.length >= 2) {
                registerEntry(String(entry[0]), entry[1]);
            }
        }
    }
    else if (typeof detailsCache === 'object') {
        for (const [k, v] of Object.entries(detailsCache)) {
            registerEntry(k, v);
        }
    }
    return lookup;
}
function resolveEntityDetails(lookup, canonicalId, displayName, type) {
    const cleanId = stripSceneNamespaceLocal(canonicalId);
    const slug = toAsciiSlug(cleanId);
    if (type === 'label') {
        const lblSlug = (0, labelNormalization_1.normalizeCanonicalLabelId)(cleanId || displayName);
        const dispLblSlug = (0, labelNormalization_1.normalizeCanonicalLabelId)(displayName);
        return (lookup.get(`label:${lblSlug}`) ||
            (dispLblSlug ? lookup.get(`label:${dispLblSlug}`) : undefined) ||
            lookup.get(cleanId) ||
            lookup.get(cleanId.toLowerCase()) ||
            lookup.get(slug) ||
            null);
    }
    const bare = (0, isoCountries_1.stripCountrySlug)(slug);
    const dispSlug = toAsciiSlug(displayName);
    return (lookup.get(cleanId) ||
        lookup.get(cleanId.toLowerCase()) ||
        lookup.get(slug) ||
        (bare ? lookup.get(bare) : undefined) ||
        (dispSlug ? lookup.get(dispSlug) : undefined) ||
        null);
}
function parseFoundedYear(details) {
    const raw = details?.details?.founded ?? details?.founded;
    if (raw === undefined || raw === null)
        return null;
    const match = String(raw).match(/\b(1[89]\d{2}|20\d{2})\b/);
    return match ? parseInt(match[0], 10) : null;
}
function passesEraSpanGuard(yearA, yearB) {
    if (yearA === null || yearB === null)
        return true;
    return Math.abs(yearA - yearB) <= MAX_ERA_SPAN_FOR_PERSON_MATCH;
}
function areDistinctEntities(a, b) {
    if (a.type !== b.type)
        return true;
    if (a.canonicalId === b.canonicalId)
        return false;
    if (a.type === 'label') {
        return (0, labelNormalization_1.normalizeCanonicalLabelId)(a.canonicalId) !== (0, labelNormalization_1.normalizeCanonicalLabelId)(b.canonicalId);
    }
    if (a.bareId && b.bareId && a.bareId === b.bareId) {
        return false;
    }
    return true;
}
function checkIsCrossScene(scenesA, scenesB) {
    if (scenesA.size === 0 || scenesB.size === 0)
        return false;
    for (const sA of scenesA) {
        if (scenesB.has(sA)) {
            return false;
        }
    }
    return true;
}
function buildPersonSlugToNameMap(rawDisplayList, rawSlugList) {
    const map = new Map();
    if (Array.isArray(rawDisplayList)) {
        for (const item of rawDisplayList) {
            const display = extractPersonDisplayName(extractRawString(item));
            if (!display)
                continue;
            const slug = normalizePersonSlug(display);
            if (slug && !map.has(slug)) {
                map.set(slug, display);
            }
        }
    }
    if (Array.isArray(rawSlugList)) {
        for (const item of rawSlugList) {
            if (typeof item !== 'string')
                continue;
            const slug = item.trim().toLowerCase();
            if (slug && !map.has(slug)) {
                map.set(slug, titleCaseFromSlug(slug));
            }
        }
    }
    return map;
}
function extractNodeSceneId(node, fallbackSceneId) {
    if (typeof node?.sceneId === 'string' && node.sceneId.trim()) {
        return node.sceneId.trim().toLowerCase();
    }
    const rawId = String(node?.id || '');
    const match = rawId.match(/^(scene-\d+)::/i);
    if (match)
        return match[1].toLowerCase();
    return fallbackSceneId ? fallbackSceneId.toLowerCase() : null;
}
/**
 * Computes deterministic, deduplicated, priority-ranked project-level ontology receipts
 * by intersecting `memberSlugs`, `producerSlugs`, `founderSlugs`, and `parentLabelSlug`
 * across hydrated nodes. Zero LLM calls, zero Firestore writes.
 */
function computeProjectOntologyReceipts(params) {
    const { nodes = [], detailsCache, scenes = [], maxReceipts, prioritizeCrossScene = false, } = params;
    const lookup = buildLookupMapFromDetailsCache(detailsCache);
    const entityMap = new Map();
    const registerNode = (node, fallbackSceneId) => {
        if (!node)
            return;
        const rawType = String(node.type || '').toLowerCase();
        if (rawType !== 'artist' && rawType !== 'label')
            return;
        const type = rawType === 'label' ? 'label' : 'artist';
        const rawCanon = stripSceneNamespaceLocal(String(node.canonicalId || node.id || ''));
        if (!rawCanon)
            return;
        const normId = type === 'label' ? (0, labelNormalization_1.normalizeCanonicalLabelId)(rawCanon) : toAsciiSlug(rawCanon);
        if (!normId)
            return;
        const key = `${type}:${normId}`;
        const sceneId = extractNodeSceneId(node, fallbackSceneId);
        const existing = entityMap.get(key);
        if (existing) {
            if (sceneId)
                existing.scenes.add(sceneId);
            return;
        }
        const rawDisplay = (typeof node.label === 'string' && node.label.trim()) ||
            titleCaseFromSlug((0, isoCountries_1.stripCountrySlug)(normId));
        const details = resolveEntityDetails(lookup, rawCanon, rawDisplay, type);
        const displayName = (typeof details?.details?.artist === 'string' && details.details.artist.trim()) ||
            (type === 'label' ? (0, labelNormalization_1.cleanCanonicalLabelDisplayName)(rawDisplay) || rawDisplay : rawDisplay);
        const memberMap = type === 'artist'
            ? buildPersonSlugToNameMap(details?.members, details?.memberSlugs)
            : new Map();
        const producerMap = type === 'artist'
            ? buildPersonSlugToNameMap(details?.producers, details?.producerSlugs)
            : new Map();
        const founderMap = type === 'label'
            ? buildPersonSlugToNameMap(details?.founders, details?.founderSlugs)
            : new Map();
        let parentLabel = null;
        let parentLabelSlug = null;
        if (type === 'label') {
            const rawParent = details?.details?.parentLabel;
            const rawParentSlug = details?.details?.parentLabelSlug;
            if (typeof rawParent === 'string' && rawParent.trim()) {
                const cleanParent = (0, labelNormalization_1.cleanCanonicalLabelDisplayName)(rawParent.trim());
                const pSlug = (typeof rawParentSlug === 'string' && rawParentSlug.trim())
                    ? (0, labelNormalization_1.normalizeCanonicalLabelId)(rawParentSlug)
                    : (0, labelNormalization_1.normalizeCanonicalLabelId)(cleanParent);
                if (cleanParent && pSlug && pSlug !== normId && !LABEL_PLACEHOLDER_STOPWORDS.has(pSlug)) {
                    parentLabel = cleanParent;
                    parentLabelSlug = pSlug;
                }
            }
        }
        const entityScenes = new Set();
        if (sceneId)
            entityScenes.add(sceneId);
        entityMap.set(key, {
            canonicalId: normId,
            bareId: type === 'artist' ? (0, isoCountries_1.stripCountrySlug)(normId) : normId,
            displayName,
            type,
            details,
            foundedYear: parseFoundedYear(details),
            scenes: entityScenes,
            memberMap,
            producerMap,
            founderMap,
            parentLabel,
            parentLabelSlug,
        });
    };
    for (const n of nodes || []) {
        registerNode(n);
    }
    for (const scene of scenes || []) {
        const sId = scene?.sceneId || scene?.id;
        const sNodes = scene?.graphData?.nodes;
        if (Array.isArray(sNodes)) {
            for (const n of sNodes) {
                registerNode(n, sId);
            }
        }
    }
    const artists = Array.from(entityMap.values())
        .filter((e) => e.type === 'artist')
        .sort((a, b) => a.canonicalId.localeCompare(b.canonicalId));
    const labels = Array.from(entityMap.values())
        .filter((e) => e.type === 'label')
        .sort((a, b) => a.canonicalId.localeCompare(b.canonicalId));
    const receiptMap = new Map();
    const addReceipt = (receipt) => {
        if (!receiptMap.has(receipt.id)) {
            receiptMap.set(receipt.id, receipt);
        }
    };
    // 1. shared_member (priority 1) & 4. shared_producer (priority 4)
    for (let i = 0; i < artists.length; i++) {
        const a = artists[i];
        for (let j = i + 1; j < artists.length; j++) {
            const b = artists[j];
            if (!areDistinctEntities(a, b))
                continue;
            if (!passesEraSpanGuard(a.foundedYear, b.foundedYear))
                continue;
            const isCrossScene = checkIsCrossScene(a.scenes, b.scenes);
            for (const [slug, label] of a.memberMap.entries()) {
                if (!isCrossEntityMatchablePersonSlug(slug))
                    continue;
                if (!b.memberMap.has(slug))
                    continue;
                const id = `shared_member::${a.canonicalId}::${b.canonicalId}::${slug}`;
                addReceipt({
                    id,
                    type: 'shared_member',
                    priority: 1,
                    entityAId: a.canonicalId,
                    entityAName: a.displayName,
                    entityAType: 'artist',
                    entityBId: b.canonicalId,
                    entityBName: b.displayName,
                    entityBType: 'artist',
                    viaSlug: slug,
                    viaLabel: label,
                    isCrossScene,
                    summary: `Shared member: ${label} (${a.displayName} and ${b.displayName})`,
                });
            }
            for (const [slug, label] of a.producerMap.entries()) {
                if (!isCrossEntityMatchablePersonSlug(slug))
                    continue;
                if (!b.producerMap.has(slug))
                    continue;
                const id = `shared_producer::${a.canonicalId}::${b.canonicalId}::${slug}`;
                addReceipt({
                    id,
                    type: 'shared_producer',
                    priority: 4,
                    entityAId: a.canonicalId,
                    entityAName: a.displayName,
                    entityAType: 'artist',
                    entityBId: b.canonicalId,
                    entityBName: b.displayName,
                    entityBType: 'artist',
                    viaSlug: slug,
                    viaLabel: label,
                    isCrossScene,
                    summary: `Shared producer: ${label} (${a.displayName} and ${b.displayName})`,
                });
            }
        }
    }
    // 2. artist_founded_label (priority 2)
    for (const artist of artists) {
        for (const labelEntity of labels) {
            const isCrossScene = checkIsCrossScene(artist.scenes, labelEntity.scenes);
            for (const [slug, personName] of artist.memberMap.entries()) {
                if (!isCrossEntityMatchablePersonSlug(slug))
                    continue;
                if (!labelEntity.founderMap.has(slug))
                    continue;
                const id = `artist_founded_label::${artist.canonicalId}::${labelEntity.canonicalId}::${slug}`;
                addReceipt({
                    id,
                    type: 'artist_founded_label',
                    priority: 2,
                    entityAId: artist.canonicalId,
                    entityAName: artist.displayName,
                    entityAType: 'artist',
                    entityBId: labelEntity.canonicalId,
                    entityBName: labelEntity.displayName,
                    entityBType: 'label',
                    viaSlug: slug,
                    viaLabel: personName,
                    isCrossScene,
                    summary: `Artist-founded label: ${personName} of ${artist.displayName} founded ${labelEntity.displayName}`,
                });
            }
        }
    }
    // 3. member_produced_artist (priority 3)
    for (const band of artists) {
        for (const produced of artists) {
            if (!areDistinctEntities(band, produced))
                continue;
            if (!passesEraSpanGuard(band.foundedYear, produced.foundedYear))
                continue;
            const isCrossScene = checkIsCrossScene(band.scenes, produced.scenes);
            for (const [slug, personName] of band.memberMap.entries()) {
                if (!isCrossEntityMatchablePersonSlug(slug))
                    continue;
                if (!produced.producerMap.has(slug))
                    continue;
                // Skip if same person is already a shared member of the target band to keep receipts crisp
                if (produced.memberMap.has(slug))
                    continue;
                const id = `member_produced_artist::${band.canonicalId}::${produced.canonicalId}::${slug}`;
                addReceipt({
                    id,
                    type: 'member_produced_artist',
                    priority: 3,
                    entityAId: band.canonicalId,
                    entityAName: band.displayName,
                    entityAType: 'artist',
                    entityBId: produced.canonicalId,
                    entityBName: produced.displayName,
                    entityBType: 'artist',
                    viaSlug: slug,
                    viaLabel: personName,
                    isCrossScene,
                    summary: `Studio production link: ${personName} of ${band.displayName} produced ${produced.displayName}`,
                });
            }
        }
    }
    // 5. label_family (priority 5): direct parent/sub-imprint OR non-conglomerate sibling imprints
    for (let i = 0; i < labels.length; i++) {
        const a = labels[i];
        for (let j = i + 1; j < labels.length; j++) {
            const b = labels[j];
            if (!areDistinctEntities(a, b))
                continue;
            const isCrossScene = checkIsCrossScene(a.scenes, b.scenes);
            if (a.parentLabelSlug && a.parentLabelSlug === b.canonicalId) {
                const id = `label_family::parent::${a.canonicalId}::${b.canonicalId}`;
                addReceipt({
                    id,
                    type: 'label_family',
                    priority: 5,
                    entityAId: a.canonicalId,
                    entityAName: a.displayName,
                    entityAType: 'label',
                    entityBId: b.canonicalId,
                    entityBName: b.displayName,
                    entityBType: 'label',
                    viaSlug: b.canonicalId,
                    viaLabel: b.displayName,
                    isCrossScene,
                    summary: `Label family: ${a.displayName} is an imprint of ${b.displayName}`,
                });
            }
            else if (b.parentLabelSlug && b.parentLabelSlug === a.canonicalId) {
                const id = `label_family::parent::${b.canonicalId}::${a.canonicalId}`;
                addReceipt({
                    id,
                    type: 'label_family',
                    priority: 5,
                    entityAId: b.canonicalId,
                    entityAName: b.displayName,
                    entityAType: 'label',
                    entityBId: a.canonicalId,
                    entityBName: a.displayName,
                    entityBType: 'label',
                    viaSlug: a.canonicalId,
                    viaLabel: a.displayName,
                    isCrossScene,
                    summary: `Label family: ${b.displayName} is an imprint of ${a.displayName}`,
                });
            }
            else if (a.parentLabelSlug &&
                b.parentLabelSlug &&
                a.parentLabelSlug === b.parentLabelSlug &&
                !exports.MAJOR_UMBRELLA_PARENTS.has(a.parentLabelSlug)) {
                const parentDisplay = a.parentLabel || b.parentLabel || titleCaseFromSlug(a.parentLabelSlug);
                const id = `label_family::sibling::${a.canonicalId}::${b.canonicalId}::${a.parentLabelSlug}`;
                addReceipt({
                    id,
                    type: 'label_family',
                    priority: 5,
                    entityAId: a.canonicalId,
                    entityAName: a.displayName,
                    entityAType: 'label',
                    entityBId: b.canonicalId,
                    entityBName: b.displayName,
                    entityBType: 'label',
                    viaSlug: a.parentLabelSlug,
                    viaLabel: parentDisplay,
                    isCrossScene,
                    summary: `Label family: ${a.displayName} and ${b.displayName} operate under ${parentDisplay}`,
                });
            }
        }
    }
    const sorted = Array.from(receiptMap.values()).sort((x, y) => {
        if (prioritizeCrossScene && x.isCrossScene !== y.isCrossScene) {
            return x.isCrossScene ? -1 : 1;
        }
        if (x.priority !== y.priority)
            return x.priority - y.priority;
        return x.id.localeCompare(y.id);
    });
    return typeof maxReceipts === 'number' && maxReceipts >= 0
        ? sorted.slice(0, maxReceipts)
        : sorted;
}
function matchesEntityId(candidateId, targetRaw) {
    const cleanTarget = stripSceneNamespaceLocal(targetRaw);
    const tSlug = toAsciiSlug(cleanTarget);
    const tBare = (0, isoCountries_1.stripCountrySlug)(tSlug);
    const tLabel = (0, labelNormalization_1.normalizeCanonicalLabelId)(cleanTarget);
    if (!tSlug && !tLabel)
        return false;
    if (candidateId === tSlug || candidateId === tLabel)
        return true;
    const cBare = (0, isoCountries_1.stripCountrySlug)(candidateId);
    return Boolean(tBare && cBare && cBare === tBare);
}
/**
 * Returns ontology receipts involving the specified entity.
 */
function filterReceiptsForEntity(receipts, canonicalId, maxCount) {
    if (!Array.isArray(receipts) || !canonicalId)
        return [];
    const filtered = receipts.filter((r) => matchesEntityId(r.entityAId, canonicalId) || matchesEntityId(r.entityBId, canonicalId));
    return typeof maxCount === 'number' && maxCount >= 0
        ? filtered.slice(0, maxCount)
        : filtered;
}
/**
 * Returns ontology receipts directly connecting two distinct entities.
 */
function findReceiptsBetweenEntities(receipts, canonicalIdA, canonicalIdB) {
    if (!Array.isArray(receipts) || !canonicalIdA || !canonicalIdB)
        return [];
    return receipts.filter((r) => (matchesEntityId(r.entityAId, canonicalIdA) && matchesEntityId(r.entityBId, canonicalIdB)) ||
        (matchesEntityId(r.entityAId, canonicalIdB) && matchesEntityId(r.entityBId, canonicalIdA)));
}
/**
 * Formats verified ontology receipts into concise 1-line strings for LLM prompts.
 */
function formatOntologyReceiptsForPrompt(receipts, maxCount = 8) {
    if (!Array.isArray(receipts) || receipts.length === 0)
        return [];
    return receipts.slice(0, Math.max(0, maxCount)).map((r) => `- ${r.summary}`);
}
/**
 * Evaluates Marker Slot #1 (LABEL) with label-family awareness AND checks verified
 * human lineage hits (`shared_member`, `shared_producer`, `member_produced_artist`,
 * `artist_founded_label`) against a saved Marker.
 */
function evaluateMarkerOntologyMatch(params) {
    const { profile, currentNodeId, currentNodeName, currentDetails, connectedLabelNames, detailsCache, graphNodes = [], } = params;
    const lookup = buildLookupMapFromDetailsCache(detailsCache);
    const currentCleanId = stripSceneNamespaceLocal(currentNodeId);
    const currentSlug = toAsciiSlug(currentCleanId);
    const currentBare = (0, isoCountries_1.stripCountrySlug)(currentSlug);
    const currentNameSlug = currentNodeName ? toAsciiSlug(currentNodeName) : '';
    const currentFounded = parseFoundedYear(currentDetails);
    // 1. Slot #1 LABEL (direct canonical match OR parent/sub-imprint OR non-Big-3 sibling family)
    const favLabelRaw = (profile?.favoriteLabel || '').trim();
    const labelMatch = { matched: false, isFamilyMatch: false };
    if (favLabelRaw) {
        const favLabelSlug = (0, labelNormalization_1.normalizeCanonicalLabelId)(favLabelRaw);
        const favLabelDetails = resolveEntityDetails(lookup, favLabelSlug, favLabelRaw, 'label');
        const favParentSlug = favLabelDetails?.details?.parentLabelSlug
            ? (0, labelNormalization_1.normalizeCanonicalLabelId)(favLabelDetails.details.parentLabelSlug)
            : (typeof favLabelDetails?.details?.parentLabel === 'string'
                ? (0, labelNormalization_1.normalizeCanonicalLabelId)(favLabelDetails.details.parentLabel)
                : null);
        const favParentDisplay = typeof favLabelDetails?.details?.parentLabel === 'string'
            ? (0, labelNormalization_1.cleanCanonicalLabelDisplayName)(favLabelDetails.details.parentLabel) || favLabelDetails.details.parentLabel
            : '';
        const candidateLabels = connectedLabelNames
            .map((name) => name.trim())
            .filter(Boolean);
        // Direct match pass first
        for (const lblName of candidateLabels) {
            const lblSlug = (0, labelNormalization_1.normalizeCanonicalLabelId)(lblName);
            const lblLower = lblName.toLowerCase();
            const favLower = favLabelRaw.toLowerCase();
            if ((favLabelSlug && lblSlug && lblSlug === favLabelSlug) ||
                lblLower.includes(favLower) ||
                favLower.includes(lblLower)) {
                labelMatch.matched = true;
                labelMatch.isFamilyMatch = false;
                labelMatch.matchedLabelName = lblName;
                labelMatch.tooltip = favLabelRaw;
                break;
            }
        }
        // Label-family pass if no direct match
        if (!labelMatch.matched && favLabelSlug) {
            for (const lblName of candidateLabels) {
                const lblSlug = (0, labelNormalization_1.normalizeCanonicalLabelId)(lblName);
                if (!lblSlug)
                    continue;
                const lblDetails = resolveEntityDetails(lookup, lblSlug, lblName, 'label');
                const lblParentSlug = lblDetails?.details?.parentLabelSlug
                    ? (0, labelNormalization_1.normalizeCanonicalLabelId)(lblDetails.details.parentLabelSlug)
                    : (typeof lblDetails?.details?.parentLabel === 'string'
                        ? (0, labelNormalization_1.normalizeCanonicalLabelId)(lblDetails.details.parentLabel)
                        : null);
                const lblParentDisplay = typeof lblDetails?.details?.parentLabel === 'string'
                    ? (0, labelNormalization_1.cleanCanonicalLabelDisplayName)(lblDetails.details.parentLabel) || lblDetails.details.parentLabel
                    : '';
                if (lblParentSlug && lblParentSlug === favLabelSlug) {
                    labelMatch.matched = true;
                    labelMatch.isFamilyMatch = true;
                    labelMatch.matchedLabelName = lblName;
                    labelMatch.viaParentName = favLabelRaw;
                    labelMatch.tooltip = `${lblName} (via ${favLabelRaw})`;
                    break;
                }
                if (favParentSlug && favParentSlug === lblSlug) {
                    labelMatch.matched = true;
                    labelMatch.isFamilyMatch = true;
                    labelMatch.matchedLabelName = lblName;
                    labelMatch.viaParentName = lblName;
                    labelMatch.tooltip = `${lblName} (parent of ${favLabelRaw})`;
                    break;
                }
                if (lblParentSlug &&
                    favParentSlug &&
                    lblParentSlug === favParentSlug &&
                    !exports.MAJOR_UMBRELLA_PARENTS.has(lblParentSlug)) {
                    const viaName = lblParentDisplay || favParentDisplay || titleCaseFromSlug(lblParentSlug);
                    labelMatch.matched = true;
                    labelMatch.isFamilyMatch = true;
                    labelMatch.matchedLabelName = lblName;
                    labelMatch.viaParentName = viaName;
                    labelMatch.tooltip = `${lblName} (via ${viaName})`;
                    break;
                }
            }
        }
    }
    // 2. Human Lineage Hits (shared_member, shared_producer, member_produced_artist, artist_founded_label)
    const lineageHits = [];
    const seenHitKeys = new Set();
    const addHit = (hit) => {
        const key = `${hit.type}::${hit.viaSlug}`;
        if (seenHitKeys.has(key))
            return;
        seenHitKeys.add(key);
        lineageHits.push(hit);
    };
    // Prevent self-matching a Marker created from this exact artist
    const seedArtistIdClean = profile?.seedArtistId
        ? stripSceneNamespaceLocal(profile.seedArtistId)
        : '';
    const seedSlug = seedArtistIdClean ? toAsciiSlug(seedArtistIdClean) : '';
    const seedBare = seedSlug ? (0, isoCountries_1.stripCountrySlug)(seedSlug) : '';
    const profileNameSlug = profile?.name ? toAsciiSlug(profile.name) : '';
    const isSelfArtist = Boolean((seedSlug && (seedSlug === currentSlug || (seedBare && currentBare && seedBare === currentBare))) ||
        (!seedSlug && profileNameSlug && (profileNameSlug === currentNameSlug || profileNameSlug === currentBare)));
    if (!isSelfArtist && currentDetails) {
        const currentMemberMap = buildPersonSlugToNameMap(currentDetails?.members, currentDetails?.memberSlugs);
        const currentProducerMap = buildPersonSlugToNameMap(currentDetails?.producers, currentDetails?.producerSlugs);
        const markerMemberMap = new Map();
        const markerProducerMap = new Map();
        let markerFounded = null;
        let hasExplicitMarkerLineage = false;
        if (Array.isArray(profile?.lineageMembers) && profile.lineageMembers.length > 0) {
            hasExplicitMarkerLineage = true;
            for (const m of profile.lineageMembers) {
                if (m?.slug && isCrossEntityMatchablePersonSlug(m.slug)) {
                    markerMemberMap.set(m.slug.toLowerCase(), m.name || titleCaseFromSlug(m.slug));
                }
            }
        }
        if (Array.isArray(profile?.lineageProducers) && profile.lineageProducers.length > 0) {
            hasExplicitMarkerLineage = true;
            for (const p of profile.lineageProducers) {
                if (p?.slug && isCrossEntityMatchablePersonSlug(p.slug)) {
                    markerProducerMap.set(p.slug.toLowerCase(), p.name || titleCaseFromSlug(p.slug));
                }
            }
        }
        // Legacy Marker without stamped lineage fields: opportunistically check detailsCache for profile.name / seedArtistId
        if (!hasExplicitMarkerLineage && (seedArtistIdClean || profileNameSlug)) {
            const refDetails = resolveEntityDetails(lookup, seedArtistIdClean || profileNameSlug, profile?.name || '', 'artist');
            if (refDetails) {
                markerFounded = parseFoundedYear(refDetails);
                const refMembers = buildPersonSlugToNameMap(refDetails?.members, refDetails?.memberSlugs);
                const refProducers = buildPersonSlugToNameMap(refDetails?.producers, refDetails?.producerSlugs);
                refMembers.forEach((name, slug) => {
                    if (isCrossEntityMatchablePersonSlug(slug))
                        markerMemberMap.set(slug, name);
                });
                refProducers.forEach((name, slug) => {
                    if (isCrossEntityMatchablePersonSlug(slug))
                        markerProducerMap.set(slug, name);
                });
            }
        }
        else if (seedArtistIdClean) {
            const refDetails = resolveEntityDetails(lookup, seedArtistIdClean, profile?.name || '', 'artist');
            if (refDetails) {
                markerFounded = parseFoundedYear(refDetails);
            }
        }
        if (passesEraSpanGuard(currentFounded, markerFounded)) {
            // Shared members
            for (const [slug, name] of currentMemberMap.entries()) {
                if (!isCrossEntityMatchablePersonSlug(slug))
                    continue;
                if (markerMemberMap.has(slug)) {
                    addHit({
                        type: 'shared_member',
                        viaSlug: slug,
                        viaName: name,
                        label: `Shared member: ${name}`,
                    });
                }
            }
            // Member produced Marker artist or Marker member produced current artist
            for (const [slug, name] of currentProducerMap.entries()) {
                if (!isCrossEntityMatchablePersonSlug(slug))
                    continue;
                if (markerMemberMap.has(slug) && !currentMemberMap.has(slug)) {
                    addHit({
                        type: 'member_produced_artist',
                        viaSlug: slug,
                        viaName: name,
                        label: `Produced by ${name}`,
                    });
                }
            }
            for (const [slug, name] of currentMemberMap.entries()) {
                if (!isCrossEntityMatchablePersonSlug(slug))
                    continue;
                if (markerProducerMap.has(slug) && !markerMemberMap.has(slug)) {
                    addHit({
                        type: 'member_produced_artist',
                        viaSlug: slug,
                        viaName: name,
                        label: `${name} produced ${profile?.name || 'Marker'}`,
                    });
                }
            }
            // Shared producers
            for (const [slug, name] of currentProducerMap.entries()) {
                if (!isCrossEntityMatchablePersonSlug(slug))
                    continue;
                if (markerProducerMap.has(slug)) {
                    addHit({
                        type: 'shared_producer',
                        viaSlug: slug,
                        viaName: name,
                        label: `Shared producer: ${name}`,
                    });
                }
            }
        }
        // Artist-founded Marker favorite label
        if (favLabelRaw) {
            const favLabelSlug = (0, labelNormalization_1.normalizeCanonicalLabelId)(favLabelRaw);
            const favLabelDetails = resolveEntityDetails(lookup, favLabelSlug, favLabelRaw, 'label');
            const favFounders = buildPersonSlugToNameMap(favLabelDetails?.founders, favLabelDetails?.founderSlugs);
            for (const [slug, name] of currentMemberMap.entries()) {
                if (!isCrossEntityMatchablePersonSlug(slug))
                    continue;
                if (favFounders.has(slug)) {
                    addHit({
                        type: 'artist_founded_label',
                        viaSlug: slug,
                        viaName: name,
                        label: `Founded ${favLabelRaw} (${name})`,
                    });
                }
            }
        }
        else if (connectedLabelNames.length > 0 && markerMemberMap.size > 0) {
            for (const lblName of connectedLabelNames) {
                const lblSlug = (0, labelNormalization_1.normalizeCanonicalLabelId)(lblName);
                if (!lblSlug)
                    continue;
                const lblDetails = resolveEntityDetails(lookup, lblSlug, lblName, 'label');
                const lblFounders = buildPersonSlugToNameMap(lblDetails?.founders, lblDetails?.founderSlugs);
                for (const [slug, name] of markerMemberMap.entries()) {
                    if (lblFounders.has(slug)) {
                        addHit({
                            type: 'artist_founded_label',
                            viaSlug: slug,
                            viaName: name,
                            label: `Label founded by ${name}`,
                        });
                    }
                }
            }
        }
    }
    // Silence unused parameter warning while keeping API explicit for callers
    void graphNodes;
    return {
        labelMatch,
        lineageHits,
    };
}
/**
 * Computes a deterministic, board-level index mapping each normalized band member
 * slug to the distinct on-board artist nodes sharing that musician.
 *
 * Works independently of Markers ($0.00 AI cost, zero Firestore writes), reuses
 * all anti-homonym and 55-year era-span guards, collapses multi-scene identity
 * twins into a single navigable peer (preferring activeSceneId), and excludes self.
 */
function computeBoardSharedMembersIndex(params) {
    const { nodes = [], detailsCache, scenes = [], activeSceneId } = params;
    const preferredSceneId = activeSceneId ? activeSceneId.trim().toLowerCase() : null;
    const lookup = buildLookupMapFromDetailsCache(detailsCache);
    const artistMap = new Map();
    const registerArtistNode = (node, fallbackSceneId, allowPrimaryNode = true) => {
        if (!node)
            return;
        const rawType = String(node.type || '').toLowerCase();
        if (rawType !== 'artist')
            return;
        const rawCanon = stripSceneNamespaceLocal(String(node.canonicalId || node.id || ''));
        if (!rawCanon)
            return;
        const normId = toAsciiSlug(rawCanon);
        if (!normId)
            return;
        const sceneId = extractNodeSceneId(node, fallbackSceneId);
        const existing = artistMap.get(normId);
        if (existing) {
            if (sceneId)
                existing.sceneIds.add(sceneId);
            if (allowPrimaryNode &&
                preferredSceneId &&
                sceneId === preferredSceneId &&
                existing.nodeSceneId !== preferredSceneId) {
                existing.node = node;
                existing.nodeSceneId = sceneId;
            }
            return;
        }
        const rawDisplay = (typeof node.label === 'string' && node.label.trim()) ||
            titleCaseFromSlug((0, isoCountries_1.stripCountrySlug)(normId));
        const details = resolveEntityDetails(lookup, rawCanon, rawDisplay, 'artist');
        const displayName = (typeof details?.details?.artist === 'string' && details.details.artist.trim()) ||
            rawDisplay;
        const memberMap = buildPersonSlugToNameMap(details?.members, details?.memberSlugs);
        const memberSlugs = new Set();
        memberMap.forEach((_name, slug) => {
            if (isCrossEntityMatchablePersonSlug(slug)) {
                memberSlugs.add(slug);
            }
        });
        const sceneIds = new Set();
        if (sceneId)
            sceneIds.add(sceneId);
        artistMap.set(normId, {
            canonicalId: normId,
            bareId: (0, isoCountries_1.stripCountrySlug)(normId),
            displayName,
            type: 'artist',
            node,
            nodeSceneId: sceneId,
            foundedYear: parseFoundedYear(details),
            sceneIds,
            memberSlugs,
        });
    };
    for (const n of nodes || []) {
        registerArtistNode(n, undefined, true);
    }
    for (const scene of scenes || []) {
        const sId = scene?.sceneId || scene?.id;
        const sNodes = scene?.graphData?.nodes;
        if (Array.isArray(sNodes)) {
            for (const n of sNodes) {
                registerArtistNode(n, sId, false);
            }
        }
    }
    const slugIndex = new Map();
    artistMap.forEach((artist) => {
        artist.memberSlugs.forEach((slug) => {
            const bucket = slugIndex.get(slug);
            if (bucket) {
                bucket.push(artist);
            }
            else {
                slugIndex.set(slug, [artist]);
            }
        });
    });
    const getSharedPeersForMember = (currentArtistId, rawMemberEntry) => {
        if (!currentArtistId || !rawMemberEntry)
            return [];
        const personSlug = normalizePersonSlug(rawMemberEntry);
        if (!personSlug || !isCrossEntityMatchablePersonSlug(personSlug))
            return [];
        const bucket = slugIndex.get(personSlug);
        if (!bucket || bucket.length < 2)
            return [];
        const cleanCurrent = stripSceneNamespaceLocal(currentArtistId);
        const currentNormId = toAsciiSlug(cleanCurrent);
        if (!currentNormId)
            return [];
        const currentEntry = artistMap.get(currentNormId);
        const currentComparable = {
            canonicalId: currentEntry?.canonicalId || currentNormId,
            bareId: currentEntry?.bareId || (0, isoCountries_1.stripCountrySlug)(currentNormId),
            type: 'artist',
        };
        const currentDetails = currentEntry
            ? null
            : resolveEntityDetails(lookup, cleanCurrent, '', 'artist');
        const currentFoundedYear = currentEntry?.foundedYear ?? parseFoundedYear(currentDetails);
        const peers = [];
        for (const candidate of bucket) {
            if (!areDistinctEntities(currentComparable, candidate))
                continue;
            if (!passesEraSpanGuard(currentFoundedYear, candidate.foundedYear))
                continue;
            peers.push({
                canonicalId: candidate.canonicalId,
                displayName: candidate.displayName,
                node: candidate.node,
                sceneIds: Array.from(candidate.sceneIds).sort(),
            });
        }
        peers.sort((a, b) => {
            if (preferredSceneId) {
                const aInActive = a.sceneIds.includes(preferredSceneId);
                const bInActive = b.sceneIds.includes(preferredSceneId);
                if (aInActive !== bInActive)
                    return aInActive ? -1 : 1;
            }
            return a.displayName.localeCompare(b.displayName);
        });
        return peers;
    };
    return { getSharedPeersForMember };
}
//# sourceMappingURL=ontology.js.map