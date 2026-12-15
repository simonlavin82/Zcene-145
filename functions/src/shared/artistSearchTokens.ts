import { stripCountrySlug } from './isoCountries';

export const MAX_ARTIST_SEARCH_TOKENS = 80;
const MIN_EDGE_PREFIX_LEN = 2;
const MAX_EDGE_PREFIX_LEN = 16;

/**
 * Normalizes an artist name or slug into a lowercase hyphenated slug matching normalizeArtistId parity
 * (strips scene namespaces, NFD diacritics, straight/curly apostrophes, and collapses punctuation/dots).
 */
export const normalizeArtistSearchSlug = (raw?: string | null): string => {
  if (!raw || typeof raw !== 'string') return '';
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

/**
 * Extracts normalized search words from an artist display name or slug, collapsing consecutive
 * single-character segments (e.g. "R.E.M." -> ["r","e","m","rem"], "J. S. Bach" -> ["j","s","js","bach"]).
 */
export const extractArtistSearchWords = (
  rawNameOrSlug?: string | null,
  stripIsoSuffix = true
): string[] => {
  if (!rawNameOrSlug || typeof rawNameOrSlug !== 'string') return [];
  const trimmed = rawNameOrSlug.trim();
  if (!trimmed) return [];

  const base = stripIsoSuffix ? (stripCountrySlug(trimmed) || trimmed) : trimmed;
  const slug = normalizeArtistSearchSlug(base);
  if (!slug) return [];

  const parts = slug.split('-').filter(Boolean);
  const words: string[] = [];
  const seen = new Set<string>();
  const pushWord = (w: string) => {
    if (w && !seen.has(w)) {
      seen.add(w);
      words.push(w);
    }
  };

  let singleCharRun: string[] = [];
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
    } else {
      flushRun();
    }
  }
  flushRun();

  return words;
};

/**
 * Builds bounded word edge-prefix tokens (length 2..16 per word) for Firestore array-contains search.
 * Skips "th" stopword prefix bloat for standalone "the" (emitting only "the"), while preserving
 * "th" prefixes for real words like "thrice" or "thursday".
 */
export const buildArtistSearchTokens = (
  names: Array<string | null | undefined>
): string[] => {
  const words: string[] = [];
  const seenWords = new Set<string>();

  for (const raw of names) {
    for (const word of extractArtistSearchWords(raw, true)) {
      if (!seenWords.has(word)) {
        seenWords.add(word);
        words.push(word);
      }
    }
  }

  const tokens: string[] = [];
  const seenTokens = new Set<string>();
  const addToken = (tok: string) => {
    if (tok && !seenTokens.has(tok) && tokens.length < MAX_ARTIST_SEARCH_TOKENS) {
      seenTokens.add(tok);
      tokens.push(tok);
    }
  };

  for (const word of words) {
    if (word.length < MIN_EDGE_PREFIX_LEN) continue;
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

/**
 * Picks the strongest index token for a Firestore array-contains lookup and returns normalized
 * queryWords for client-side multi-word filtering.
 */
export const pickPrimarySearchToken = (
  queryStr?: string | null
): { primaryToken: string | null; queryWords: string[] } => {
  const slug = normalizeArtistSearchSlug(queryStr);
  if (!slug) return { primaryToken: null, queryWords: [] };

  const rawWords = slug.split('-').filter(Boolean);
  if (rawWords.length === 0) return { primaryToken: null, queryWords: [] };

  const allSingleChars = rawWords.length >= 2 && rawWords.every((w) => w.length === 1);
  const queryWords = allSingleChars ? [rawWords.join('')] : rawWords;

  const eligibleWords: string[] = [];
  let singleCharRun: string[] = [];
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
    } else if (w.length === 1) {
      singleCharRun.push(w);
    }
  }
  flushRun();

  if (eligibleWords.length === 0) {
    return { primaryToken: null, queryWords };
  }

  const nonStopwordWords = eligibleWords.filter((w) => w !== 'the');
  let chosen: string | null = null;

  if (nonStopwordWords.length > 0) {
    chosen = nonStopwordWords[0];
    for (let i = 1; i < nonStopwordWords.length; i++) {
      if (nonStopwordWords[i].length >= chosen.length) {
        chosen = nonStopwordWords[i];
      }
    }
  } else if (queryWords.length === 1 && queryWords[0] === 'the') {
    chosen = 'the';
  }

  if (chosen && chosen.length > MAX_EDGE_PREFIX_LEN) {
    // Word edge-prefixes include full >16-char words on exact match, but query prefixes >16 chars
    // can safely query the 16-char edge prefix and filter full words client-side.
    chosen = chosen.slice(0, MAX_EDGE_PREFIX_LEN);
  }

  return { primaryToken: chosen, queryWords };
};

/**
 * Verifies every normalized query word matches a word prefix on the candidate artist name or slug.
 */
export const matchesAllArtistQueryWords = (
  candidateNameOrSlug?: string | null,
  queryWords: string[] = []
): boolean => {
  if (!queryWords || queryWords.length === 0) return true;
  const candidateWords = extractArtistSearchWords(candidateNameOrSlug, true);
  if (candidateWords.length === 0) return false;
  return queryWords.every((qw) => candidateWords.some((cw) => cw.startsWith(qw)));
};

/**
 * Computes deterministic match priority for Global Archive dropdown sorting (lower = better).
 */
export const scoreArtistSuggestionMatch = (
  candidateName: string,
  queryStr: string
): number => {
  const normQuery = normalizeArtistSearchSlug(queryStr);
  if (!normQuery) return 4;

  const { primaryToken, queryWords } = pickPrimarySearchToken(queryStr);
  const compactQuery = queryWords.join('-');
  const normCandidate = normalizeArtistSearchSlug(stripCountrySlug(candidateName) || candidateName);
  const words = extractArtistSearchWords(candidateName, true);

  if (
    normCandidate === normQuery ||
    normCandidate === compactQuery ||
    (queryWords.length === 1 && words.includes(queryWords[0]) && words.length === 1)
  ) {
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

/**
 * Ranks Global Archive suggestions by match precision (exact -> prefix -> no-"The" prefix -> surname/word),
 * breaking ties alphabetically.
 */
export const rankGlobalArtistSuggestions = <T extends { name: string }>(
  items: T[],
  queryStr: string
): T[] => {
  return [...items].sort((a, b) => {
    const scoreDiff =
      scoreArtistSuggestionMatch(a.name, queryStr) -
      scoreArtistSuggestionMatch(b.name, queryStr);
    if (scoreDiff !== 0) return scoreDiff;
    return a.name.localeCompare(b.name);
  });
};
