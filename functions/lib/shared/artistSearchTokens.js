"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.rankGlobalArtistSuggestions = exports.scoreArtistSuggestionMatch = exports.matchesAllArtistQueryWords = exports.pickPrimarySearchToken = exports.buildArtistSearchTokens = exports.extractArtistSearchWords = exports.normalizeArtistSearchSlug = exports.MAX_ARTIST_SEARCH_TOKENS = void 0;
const isoCountries_1 = require("./isoCountries");
exports.MAX_ARTIST_SEARCH_TOKENS = 80;
const MIN_EDGE_PREFIX_LEN = 2;
const MAX_EDGE_PREFIX_LEN = 16;
/**
 * Normalizes an artist name or slug into a lowercase hyphenated slug matching normalizeArtistId parity
 * (strips scene namespaces, NFD diacritics, straight/curly apostrophes, and collapses punctuation/dots).
 */
const normalizeArtistSearchSlug = (raw) => {
    if (!raw || typeof raw !== 'string')
        return '';
    const clean = raw.includes('::') ? (raw.split('::').pop() || '') : raw;
    return clean
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/['\u2019]/g, '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .substring(0, 256);
};
exports.normalizeArtistSearchSlug = normalizeArtistSearchSlug;
/**
 * Extracts normalized search words from an artist display name or slug, collapsing consecutive
 * single-character segments (e.g. "R.E.M." -> ["r","e","m","rem"], "J. S. Bach" -> ["j","s","js","bach"]).
 */
const extractArtistSearchWords = (rawNameOrSlug, stripIsoSuffix = true) => {
    if (!rawNameOrSlug || typeof rawNameOrSlug !== 'string')
        return [];
    const trimmed = rawNameOrSlug.trim();
    if (!trimmed)
        return [];
    const base = stripIsoSuffix ? ((0, isoCountries_1.stripCountrySlug)(trimmed) || trimmed) : trimmed;
    const slug = (0, exports.normalizeArtistSearchSlug)(base);
    if (!slug)
        return [];
    const parts = slug.split('-').filter(Boolean);
    const words = [];
    const seen = new Set();
    const pushWord = (w) => {
        if (w && !seen.has(w)) {
            seen.add(w);
            words.push(w);
        }
    };
    let singleCharRun = [];
    const flushRun = () => {
        if (singleCharRun.length >= 2) {
            pushWord(singleCharRun.join(''));
        }
        singleCharRun = [];
    };
    for (const part of parts) {
        pushWord(part);
        if (part.length === 1) {
            singleCharRun.push(part);
        }
        else {
            flushRun();
        }
    }
    flushRun();
    return words;
};
exports.extractArtistSearchWords = extractArtistSearchWords;
/**
 * Builds bounded word edge-prefix tokens (length 2..16 per word) for Firestore array-contains search.
 * Skips "th" stopword prefix bloat for standalone "the" (emitting only "the"), while preserving
 * "th" prefixes for real words like "thrice" or "thursday".
 */
const buildArtistSearchTokens = (names) => {
    const words = [];
    const seenWords = new Set();
    for (const raw of names) {
        for (const word of (0, exports.extractArtistSearchWords)(raw, true)) {
            if (!seenWords.has(word)) {
                seenWords.add(word);
                words.push(word);
            }
        }
    }
    const tokens = [];
    const seenTokens = new Set();
    const addToken = (tok) => {
        if (tok && !seenTokens.has(tok) && tokens.length < exports.MAX_ARTIST_SEARCH_TOKENS) {
            seenTokens.add(tok);
            tokens.push(tok);
        }
    };
    for (const word of words) {
        if (word.length < MIN_EDGE_PREFIX_LEN)
            continue;
        if (word === 'the') {
            addToken('the');
            continue;
        }
        const maxLen = Math.min(word.length, MAX_EDGE_PREFIX_LEN);
        for (let len = MIN_EDGE_PREFIX_LEN; len <= maxLen; len++) {
            addToken(word.slice(0, len));
        }
        if (word.length > MAX_EDGE_PREFIX_LEN) {
            addToken(word);
        }
    }
    return tokens;
};
exports.buildArtistSearchTokens = buildArtistSearchTokens;
/**
 * Picks the strongest index token for a Firestore array-contains lookup and returns normalized
 * queryWords for client-side multi-word filtering.
 */
const pickPrimarySearchToken = (queryStr) => {
    const slug = (0, exports.normalizeArtistSearchSlug)(queryStr);
    if (!slug)
        return { primaryToken: null, queryWords: [] };
    const rawWords = slug.split('-').filter(Boolean);
    if (rawWords.length === 0)
        return { primaryToken: null, queryWords: [] };
    const allSingleChars = rawWords.length >= 2 && rawWords.every((w) => w.length === 1);
    const queryWords = allSingleChars ? [rawWords.join('')] : rawWords;
    const eligibleWords = [];
    let singleCharRun = [];
    const flushRun = () => {
        if (singleCharRun.length >= 2) {
            eligibleWords.push(singleCharRun.join(''));
        }
        singleCharRun = [];
    };
    for (const w of queryWords) {
        if (w.length >= MIN_EDGE_PREFIX_LEN) {
            flushRun();
            eligibleWords.push(w);
        }
        else if (w.length === 1) {
            singleCharRun.push(w);
        }
    }
    flushRun();
    if (eligibleWords.length === 0) {
        return { primaryToken: null, queryWords };
    }
    const nonStopwordWords = eligibleWords.filter((w) => w !== 'the');
    let chosen = null;
    if (nonStopwordWords.length > 0) {
        chosen = nonStopwordWords[0];
        for (let i = 1; i < nonStopwordWords.length; i++) {
            if (nonStopwordWords[i].length >= chosen.length) {
                chosen = nonStopwordWords[i];
            }
        }
    }
    else if (queryWords.length === 1 && queryWords[0] === 'the') {
        chosen = 'the';
    }
    if (chosen && chosen.length > MAX_EDGE_PREFIX_LEN) {
        // Word edge-prefixes include full >16-char words on exact match, but query prefixes >16 chars
        // can safely query the 16-char edge prefix and filter full words client-side.
        chosen = chosen.slice(0, MAX_EDGE_PREFIX_LEN);
    }
    return { primaryToken: chosen, queryWords };
};
exports.pickPrimarySearchToken = pickPrimarySearchToken;
/**
 * Verifies every normalized query word matches a word prefix on the candidate artist name or slug.
 */
const matchesAllArtistQueryWords = (candidateNameOrSlug, queryWords = []) => {
    if (!queryWords || queryWords.length === 0)
        return true;
    const candidateWords = (0, exports.extractArtistSearchWords)(candidateNameOrSlug, true);
    if (candidateWords.length === 0)
        return false;
    return queryWords.every((qw) => candidateWords.some((cw) => cw.startsWith(qw)));
};
exports.matchesAllArtistQueryWords = matchesAllArtistQueryWords;
/**
 * Computes deterministic match priority for Global Archive dropdown sorting (lower = better).
 */
const scoreArtistSuggestionMatch = (candidateName, queryStr) => {
    const normQuery = (0, exports.normalizeArtistSearchSlug)(queryStr);
    if (!normQuery)
        return 4;
    const { primaryToken, queryWords } = (0, exports.pickPrimarySearchToken)(queryStr);
    const compactQuery = queryWords.join('-');
    const normCandidate = (0, exports.normalizeArtistSearchSlug)((0, isoCountries_1.stripCountrySlug)(candidateName) || candidateName);
    const words = (0, exports.extractArtistSearchWords)(candidateName, true);
    if (normCandidate === normQuery ||
        normCandidate === compactQuery ||
        (queryWords.length === 1 && words.includes(queryWords[0]) && words.length === 1)) {
        return 0;
    }
    if (normCandidate.startsWith(normQuery) || (compactQuery && normCandidate.startsWith(compactQuery))) {
        return 1;
    }
    const noTheCandidate = normCandidate.startsWith('the-') ? normCandidate.slice(4) : normCandidate;
    if (noTheCandidate.startsWith(normQuery) || (compactQuery && noTheCandidate.startsWith(compactQuery))) {
        return 2;
    }
    const wordTarget = primaryToken || queryWords[0] || normQuery;
    if (words.some((w) => w.startsWith(wordTarget))) {
        return 3;
    }
    return 4;
};
exports.scoreArtistSuggestionMatch = scoreArtistSuggestionMatch;
/**
 * Ranks Global Archive suggestions by match precision (exact -> prefix -> no-"The" prefix -> surname/word),
 * breaking ties alphabetically.
 */
const rankGlobalArtistSuggestions = (items, queryStr) => {
    return [...items].sort((a, b) => {
        const scoreDiff = (0, exports.scoreArtistSuggestionMatch)(a.name, queryStr) -
            (0, exports.scoreArtistSuggestionMatch)(b.name, queryStr);
        if (scoreDiff !== 0)
            return scoreDiff;
        return a.name.localeCompare(b.name);
    });
};
exports.rankGlobalArtistSuggestions = rankGlobalArtistSuggestions;
//# sourceMappingURL=artistSearchTokens.js.map