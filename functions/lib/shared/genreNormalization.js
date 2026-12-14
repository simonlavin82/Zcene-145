"use strict";
/**
 * shared/genreNormalization.ts
 *
 * Original, zero-dependency genre canonicalizer for Zcene V48.0 ([Law 49]).
 * Collapses spacing, diacritic, ampersand, slash-compound, and unambiguous
 * orthographic/shorthand variants into a single canonical `/genres/{genreId}`
 * key while strictly preserving distinct subgenres (e.g. `hardcore-punk`,
 * `post-hardcore`, `melodic-hardcore`, `crossover-thrash`, `new-york-hardcore`)
 * and letting any unrecognized or emerging genre pass through cleanly so
 * `/genres/{genreId}` self-grows organically via Column 3 Step 4D.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.isPreRecordingClassicalComposer = exports.isClassicalGenreText = exports.sortDiscographyChronologically = exports.parseHistoricalFoundedYear = exports.isGenreDocSoftExpired = exports.sanitizeGenreDescription = exports.stripEmDashes = exports.formatGenreDisplayLabel = exports.normalizeGenreId = exports.GENRE_CANONICAL_DISPLAY_LABELS = exports.GENRE_CANONICAL_ALIASES = exports.GENRE_SOFT_TTL_MS = void 0;
exports.GENRE_SOFT_TTL_MS = 365 * 24 * 60 * 60 * 1000;
/**
 * Curated orthographic and shorthand alias table.
 * Deliberately excludes ambiguous bare shorthand like `prog` or `psych`
 * so distinct subgenres (e.g. Progressive Metal vs. Progressive House,
 * Psychedelic Folk vs. Psychedelic Soul) never mis-map.
 */
exports.GENRE_CANONICAL_ALIASES = {
    // Closed vs. hyphenated compound spellings
    posthardcore: 'post-hardcore',
    postpunk: 'post-punk',
    postrock: 'post-rock',
    postmetal: 'post-metal',
    protopunk: 'proto-punk',
    poppunk: 'pop-punk',
    artpunk: 'art-punk',
    artrock: 'art-rock',
    mathrock: 'math-rock',
    noiserock: 'noise-rock',
    folkrock: 'folk-rock',
    progrock: 'progressive-rock',
    'prog-rock': 'progressive-rock',
    progmetal: 'progressive-metal',
    'prog-metal': 'progressive-metal',
    psychrock: 'psychedelic-rock',
    'psych-rock': 'psychedelic-rock',
    psychpop: 'psychedelic-pop',
    'psych-pop': 'psychedelic-pop',
    'kraut-rock': 'krautrock',
    'shoe-gaze': 'shoegaze',
    shoegazing: 'shoegaze',
    dreampop: 'dream-pop',
    synthpop: 'synth-pop',
    'electro-pop': 'electropop',
    'hyper-pop': 'hyperpop',
    'brit-pop': 'britpop',
    'chill-wave': 'chillwave',
    'vapor-wave': 'vaporwave',
    'dark-wave': 'darkwave',
    'cold-wave': 'coldwave',
    newwave: 'new-wave',
    nowave: 'no-wave',
    triphop: 'trip-hop',
    hiphop: 'hip-hop',
    boombap: 'boom-bap',
    lofi: 'lo-fi',
    'lofi-hip-hop': 'lo-fi-hip-hop',
    'lo-fi-hiphop': 'lo-fi-hip-hop',
    'lofi-hiphop': 'lo-fi-hip-hop',
    numetal: 'nu-metal',
    'new-metal': 'nu-metal',
    'black-gaze': 'blackgaze',
    'metal-core': 'metalcore',
    'death-core': 'deathcore',
    'grind-core': 'grindcore',
    'math-core': 'mathcore',
    'power-violence': 'powerviolence',
    dbeat: 'd-beat',
    'goth-rock': 'gothic-rock',
    gothrock: 'gothic-rock',
    kpop: 'k-pop',
    jpop: 'j-pop',
    jrock: 'j-rock',
    shibuyakei: 'shibuya-kei',
    bossanova: 'bossa-nova',
    'afro-beat': 'afrobeat',
    '2step': '2-step',
    'two-step': '2-step',
    skapunk: 'ska-punk',
    'cyber-punk': 'cyberpunk',
    // Unambiguous abbreviations and exact synonyms
    nyhc: 'new-york-hardcore',
    'hc-punk': 'hardcore-punk',
    'alt-rock': 'alternative-rock',
    altrock: 'alternative-rock',
    'alt-metal': 'alternative-metal',
    altmetal: 'alternative-metal',
    'alt-pop': 'alternative-pop',
    altpop: 'alternative-pop',
    'alt-country': 'alternative-country',
    altcountry: 'alternative-country',
    'alt-rnb': 'alternative-rnb',
    'alt-r-b': 'alternative-rnb',
    'alternative-r-b': 'alternative-rnb',
    'contemporary-r-b': 'contemporary-rnb',
    'r-b': 'rnb',
    'r-and-b': 'rnb',
    'rhythm-and-blues': 'rnb',
    dnb: 'drum-and-bass',
    'd-b': 'drum-and-bass',
    'd-and-b': 'drum-and-bass',
    'drum-n-bass': 'drum-and-bass',
    'drum-bass': 'drum-and-bass',
    'rock-n-roll': 'rock-and-roll',
    'rock-roll': 'rock-and-roll',
    'intelligent-dance-music': 'idm',
    'electronic-dance-music': 'edm',
    'electronic-body-music': 'ebm',
    punk: 'punk-rock',
    'emo-rock': 'emo',
    rap: 'hip-hop',
    ost: 'soundtrack',
};
/**
 * Canonical stylized display labels for acronyms, ampersands, and hyphenated genres
 * so canvas labels and tooltips never lose proper typography.
 */
exports.GENRE_CANONICAL_DISPLAY_LABELS = {
    rnb: 'R&B',
    'alternative-rnb': 'Alternative R&B',
    'contemporary-rnb': 'Contemporary R&B',
    'drum-and-bass': 'Drum & Bass',
    'rock-and-roll': 'Rock & Roll',
    idm: 'IDM',
    edm: 'EDM',
    ebm: 'EBM',
    'uk-garage': 'UK Garage',
    'uk-drill': 'UK Drill',
    'uk-bass': 'UK Bass',
    'uk-punk': 'UK Punk',
    'k-pop': 'K-Pop',
    'j-pop': 'J-Pop',
    'j-rock': 'J-Rock',
    'shibuya-kei': 'Shibuya-kei',
    'lo-fi': 'Lo-Fi',
    'lo-fi-hip-hop': 'Lo-Fi Hip-Hop',
    'd-beat': 'D-Beat',
    '2-step': '2-Step',
    'hip-hop': 'Hip-Hop',
    'trip-hop': 'Trip-Hop',
    'boom-bap': 'Boom-Bap',
    'alternative-country': 'Alt-Country',
    'new-york-hardcore': 'New York Hardcore',
    'post-hardcore': 'Post-Hardcore',
    'post-punk': 'Post-Punk',
    'post-rock': 'Post-Rock',
    'post-metal': 'Post-Metal',
    'proto-punk': 'Proto-Punk',
    'pop-punk': 'Pop-Punk',
    'art-punk': 'Art-Punk',
    'art-rock': 'Art-Rock',
    'nu-metal': 'Nu-Metal',
    'synth-pop': 'Synth-Pop',
    'dream-pop': 'Dream Pop',
    'hardcore-punk': 'Hardcore Punk',
    'punk-rock': 'Punk Rock',
    'new-wave': 'New Wave',
    'no-wave': 'No Wave',
    'bossa-nova': 'Bossa Nova',
};
const LOWERCASE_SMALL_WORDS = new Set(['and', 'of', 'the', 'in', 'on', 'to', 'for']);
const HYPHENATED_PREFIXES = new Set(['post', 'proto', 'alt', 'neo', 'nu', 'lo', 'hi', 'co', 'pre', 'anti', 'non', 'electro', 'synth']);
/**
 * Strips any `scene-N::` namespace prefix and normalizes a raw genre label or slug
 * into a single canonical `/genres/{genreId}` document key.
 */
const normalizeGenreId = (raw) => {
    if (!raw || typeof raw !== 'string')
        return '';
    // 1. Strip scene namespace prefix (e.g. "scene-1::Hardcore Punk")
    let clean = raw.replace(/^(?:scene-\d+(?:::|-))+/i, '').trim();
    if (!clean)
        return '';
    // 2. If slash-compound slipped through (e.g. "Emo / Post-Hardcore"), take primary atomic genre
    if (clean.includes('/')) {
        const firstSegment = clean.split('/').map(s => s.trim()).find(Boolean);
        if (firstSegment)
            clean = firstSegment;
    }
    // 3. Fold Unicode diacritics and normalize typography
    clean = clean
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[–—−]/g, '-')
        .replace(/['’‘`]/g, '')
        .toLowerCase()
        .trim();
    if (!clean)
        return '';
    // 4. Pre-normalize compact ampersand / 'n' forms before general `&` -> `and` expansion
    clean = clean
        .replace(/\br\s*&\s*b\b/g, 'rnb')
        .replace(/\br\s+n\s+b\b/g, 'rnb')
        .replace(/\brhythm\s*(?:&|and)\s*blues\b/g, 'rnb')
        .replace(/\bd\s*&\s*b\b/g, 'drum-and-bass')
        .replace(/\bdrum\s*(?:&|and|n)\s*bass\b/g, 'drum-and-bass')
        .replace(/\brock\s*(?:&|and|n)\s*roll\b/g, 'rock-and-roll')
        .replace(/\s*[&+]\s*/g, '-and-');
    // 5. Kebab-case slugification
    let slug = clean
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/-{2,}/g, '-')
        .replace(/^-+|-+$/g, '')
        .substring(0, 128);
    if (!slug)
        return '';
    // 6. Apply safe orthographic/shorthand alias dictionary
    if (Object.prototype.hasOwnProperty.call(exports.GENRE_CANONICAL_ALIASES, slug)) {
        slug = exports.GENRE_CANONICAL_ALIASES[slug];
    }
    return slug;
};
exports.normalizeGenreId = normalizeGenreId;
/**
 * Formats a clean, canonical human display label for a genre node.
 * Preserves stylized acronyms (R&B, IDM, EDM, K-Pop, Lo-Fi) and atomic primary labels
 * while avoiding mangling by artist-slug title-casers.
 */
const formatGenreDisplayLabel = (rawLabel, canonicalId) => {
    const canon = canonicalId || (0, exports.normalizeGenreId)(rawLabel);
    if (canon && Object.prototype.hasOwnProperty.call(exports.GENRE_CANONICAL_DISPLAY_LABELS, canon)) {
        return exports.GENRE_CANONICAL_DISPLAY_LABELS[canon];
    }
    const strippedRaw = typeof rawLabel === 'string'
        ? rawLabel.replace(/^(?:scene-\d+(?:::|-))+/i, '').trim()
        : '';
    const primaryRaw = strippedRaw.includes('/')
        ? (strippedRaw.split('/').map(s => s.trim()).find(Boolean) || strippedRaw)
        : strippedRaw;
    // If raw label already carries deliberate mixed-case typography (not a bare lowercase slug), preserve it
    if (primaryRaw &&
        /[A-Z]/.test(primaryRaw) &&
        !/^[a-z0-9-]+$/.test(primaryRaw) &&
        !primaryRaw.includes('_')) {
        return primaryRaw.replace(/\s+/g, ' ').trim();
    }
    // Otherwise derive readable Title Case from canonical slug
    const sourceSlug = canon || primaryRaw.toLowerCase();
    if (!sourceSlug)
        return '';
    const tokens = sourceSlug.split('-').filter(Boolean);
    if (tokens.length === 0)
        return '';
    const formattedTokens = tokens.map((tok, idx) => {
        if (idx > 0 && LOWERCASE_SMALL_WORDS.has(tok))
            return tok;
        return tok.charAt(0).toUpperCase() + tok.slice(1);
    });
    // Preserve hyphen after recognized prefixes (e.g. "Post-Brexit", "Neo-Soul", "Proto-Metal")
    let result = '';
    for (let i = 0; i < formattedTokens.length; i++) {
        if (i === 0) {
            result = formattedTokens[i];
        }
        else if (HYPHENATED_PREFIXES.has(tokens[i - 1])) {
            result += `-${formattedTokens[i]}`;
        }
        else {
            result += ` ${formattedTokens[i]}`;
        }
    }
    return result;
};
exports.formatGenreDisplayLabel = formatGenreDisplayLabel;
/**
 * Removes em-dashes and spaced en-dash clause separators to strictly enforce
 * Zcene's zero-em-dash editorial punctuation rule ([Rule 24], [Law 49]).
 */
const stripEmDashes = (text) => {
    if (!text || typeof text !== 'string')
        return '';
    return text
        .replace(/\r\n/g, '\n')
        .replace(/[ \t]*[—][ \t]*/g, ', ')
        .replace(/[ \t]+[–][ \t]+/g, ', ')
        .replace(/,[ \t]*,/g, ',')
        .replace(/[ \t]{2,}/g, ' ')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
};
exports.stripEmDashes = stripEmDashes;
/**
 * Sanitizes a Tier 1 `/genres/{genreId}` description generated by Gemini:
 * removes markdown wrappers, inline search citations, and em-dashes, and enforces
 * minimum/maximum length guardrails.
 */
const sanitizeGenreDescription = (raw) => {
    if (!raw || typeof raw !== 'string')
        return '';
    let cleaned = raw
        .replace(/\[\d+(?:\s*,\s*\d+)*\]/g, '')
        .replace(/\[cite:[^\]]*\]/gi, '')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/\*([^*]+)\*/g, '$1')
        .replace(/^["'“”]+|["'“”]+$/g, '')
        .replace(/\r?\n+/g, ' ')
        .trim();
    cleaned = (0, exports.stripEmDashes)(cleaned);
    if (cleaned.length < 20)
        return '';
    if (cleaned.length > 320) {
        const sliced = cleaned.slice(0, 320);
        const lastPeriod = sliced.lastIndexOf('.');
        if (lastPeriod >= 100) {
            cleaned = sliced.slice(0, lastPeriod + 1).trim();
        }
        else {
            const lastSpace = sliced.lastIndexOf(' ');
            cleaned = (lastSpace >= 100 ? sliced.slice(0, lastSpace) : sliced).replace(/[,;:\s]+$/, '').trim() + '.';
        }
    }
    return cleaned;
};
exports.sanitizeGenreDescription = sanitizeGenreDescription;
/**
 * Evaluates Tier 1 365-day soft-expiry strictly from immutable `createdAt` ([Rule 28], [Law 49]).
 */
const isGenreDocSoftExpired = (docData, nowMs = Date.now()) => {
    if (!docData || typeof docData !== 'object')
        return true;
    const rawCreated = docData.createdAt;
    if (!rawCreated)
        return true;
    let createdMs = null;
    if (typeof rawCreated === 'number' && Number.isFinite(rawCreated)) {
        createdMs = rawCreated;
    }
    else if (typeof rawCreated === 'string') {
        const parsed = Date.parse(rawCreated);
        if (Number.isFinite(parsed))
            createdMs = parsed;
    }
    else if (typeof rawCreated.toMillis === 'function') {
        createdMs = rawCreated.toMillis();
    }
    else if (typeof rawCreated.seconds === 'number') {
        createdMs = rawCreated.seconds * 1000;
    }
    else if (typeof rawCreated._seconds === 'number') {
        createdMs = rawCreated._seconds * 1000;
    }
    if (createdMs === null)
        return true;
    return nowMs - createdMs > exports.GENRE_SOFT_TTL_MS;
};
exports.isGenreDocSoftExpired = isGenreDocSoftExpired;
/**
 * Extracts a 4-digit historical formation or birth year in 1400..2100.
 * Kept separate from modern `parseFoundedYear` (1900..2100) so modern
 * era gates remain strictly untouched.
 */
const parseHistoricalFoundedYear = (raw) => {
    if (raw === undefined || raw === null)
        return undefined;
    const match = String(raw).match(/\b(1[4-9]\d\d|20\d\d)\b/);
    if (!match)
        return undefined;
    const parsed = parseInt(match[1], 10);
    return !isNaN(parsed) && parsed >= 1400 && parsed <= 2100 ? parsed : undefined;
};
exports.parseHistoricalFoundedYear = parseHistoricalFoundedYear;
/**
 * Deterministically sorts discography/composition items ascending by 4-digit
 * release or composition year (via `parseHistoricalFoundedYear`), placing undated
 * or invalid-year entries last with stable original-index tie-breaking and
 * returning a non-mutating shallow copy.
 */
const sortDiscographyChronologically = (items) => {
    if (!Array.isArray(items) || items.length === 0)
        return [];
    return items
        .map((item, idx) => ({
        item,
        idx,
        year: (0, exports.parseHistoricalFoundedYear)(item?.releaseYear) ?? Number.POSITIVE_INFINITY,
    }))
        .sort((a, b) => (a.year !== b.year ? a.year - b.year : a.idx - b.idx))
        .map((entry) => ({ ...entry.item }));
};
exports.sortDiscographyChronologically = sortDiscographyChronologically;
const CLASSICAL_CROSSOVER_HYBRID_RE = /\b(?:baroque\s+pop|chamber\s+pop|chamber\s+folk|symphonic\s+(?:metal|rock|black\s+metal)|neoclassical\s+metal|rock\s+opera|metal\s+opera|opera\s+metal)\b/gi;
const CLASSICAL_FAMILY_TOKEN_RE = /\b(?:classical|baroque|romantic|opera|chamber|chamber\s+music|symphony|symphonic|orchestral|choral|early\s+music|renaissance|medieval|neoclassical|modern\s+classical|impressionist)\b/;
/**
 * Evaluates whether a genre string identifies classical/art-music lineage while
 * excluding modern crossover rock/metal/pop hybrids (e.g. Baroque Pop, Symphonic Metal).
 */
const isClassicalGenreText = (genre) => {
    if (!genre || typeof genre !== 'string')
        return false;
    const normalized = genre
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    if (!normalized)
        return false;
    const strippedCrossovers = normalized
        .replace(CLASSICAL_CROSSOVER_HYBRID_RE, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    if (!strippedCrossovers)
        return false;
    return CLASSICAL_FAMILY_TOKEN_RE.test(strippedCrossovers);
};
exports.isClassicalGenreText = isClassicalGenreText;
/**
 * Identifies pre-recording historical classical composers (born/active before 1920
 * with classical genre lineage), leaving modern neoclassical artists (e.g. Max Richter)
 * and all modern genres strictly false.
 */
const isPreRecordingClassicalComposer = (genre, founded) => {
    const year = (0, exports.parseHistoricalFoundedYear)(founded);
    if (year === undefined || year >= 1920)
        return false;
    return (0, exports.isClassicalGenreText)(genre);
};
exports.isPreRecordingClassicalComposer = isPreRecordingClassicalComposer;
//# sourceMappingURL=genreNormalization.js.map