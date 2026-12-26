// V49.13: Pure, client-side word-prefix matching for the Root Artist autocomplete.
// Every typed word must match the start of a distinct word in the artist name.

const DOTTED_INITIALISM_RE = /(^|[^a-z0-9])((?:[a-z]\.\s*)+[a-z]\.?)(?![a-z0-9])/g;
const DOTTED_INITIALISM_TEST_RE = /(^|[^a-z0-9])(?:[a-z]\.\s*)+[a-z]\.?(?![a-z0-9])/;

const normalizeBaseArtistText = (raw: string): string =>
  raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['\u2019\u2018`]/g, '');

const collapseDottedInitialisms = (normalized: string): string =>
  normalized.replace(DOTTED_INITIALISM_RE, (_, lead: string, seq: string) =>
    `${lead}${seq.replace(/[.\s]+/g, '')}`
  );

export const normalizeArtistWords = (raw?: string | null): string[] => {
  if (!raw) return [];
  return collapseDottedInitialisms(normalizeBaseArtistText(raw))
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
};

export const hasDottedInitialism = (raw?: string | null): boolean => {
  if (!raw) return false;
  return DOTTED_INITIALISM_TEST_RE.test(normalizeBaseArtistText(raw));
};

export const stripFeaturedArtistCredit = (raw?: string | null): string => {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  return trimmed
    .replace(/\s*[\(\[]\s*(?:feat\.?|ft\.?|featuring)\s+[^\)\]]+[\)\]]/gi, '')
    .replace(/\s+(?:feat\.?|ft\.?|featuring)\s+.+$/i, '')
    .trim();
};

export const getCanonicalArtistSuggestionKey = (raw?: string | null): string =>
  normalizeArtistWords(stripFeaturedArtistCredit(raw)).join(' ');

export type ArtistMatchRank = 0 | 1 | 2;

/**
 * Returns a rank, or null when the name does not match.
 * 0 = exact match, 1 = start-of-name prefix (ignoring a leading "the"), 2 = later-word prefix.
 * A leading "the" stays searchable ("the beatles" matches "The Beatles").
 */
export const getArtistWordPrefixRank = (name: string, query: string): ArtistMatchRank | null => {
  const nameWords = normalizeArtistWords(name);
  const queryWords = normalizeArtistWords(query);
  if (nameWords.length === 0 || queryWords.length === 0) return null;

  // Each query word must prefix-match a distinct name word.
  const used = new Set<number>();
  for (const qw of queryWords) {
    let found = -1;
    for (let i = 0; i < nameWords.length; i++) {
      if (!used.has(i) && nameWords[i].startsWith(qw)) {
        found = i;
        break;
      }
    }
    if (found === -1) return null;
    used.add(found);
  }

  if (nameWords.join(' ') === queryWords.join(' ')) return 0;

  const stripThe = (words: string[]) => (words.length > 1 && words[0] === 'the' ? words.slice(1) : words);
  const nameNoThe = stripThe(nameWords);
  const queryNoThe = stripThe(queryWords);
  if (nameNoThe.join(' ') === queryNoThe.join(' ')) return 0;

  // Rank 1: the query words prefix-match the leading words of the name, in order.
  const leading = (words: string[], q: string[]) =>
    q.length <= words.length && q.every((qw, i) => words[i].startsWith(qw));
  if (leading(nameWords, queryWords) || leading(nameNoThe, queryNoThe)) return 1;

  return 2;
};

export const matchesArtistWordPrefix = (name: string, query: string): boolean =>
  getArtistWordPrefixRank(name, query) !== null;

/** Filters and ranks items by name: exact, start-of-name prefix, then later-word prefix; ties A-Z. */
export const rankArtistsByWordPrefix = <T>(
  items: T[],
  query: string,
  getName: (item: T) => string
): T[] => {
  const ranked: { item: T; rank: ArtistMatchRank; name: string }[] = [];
  for (const item of items) {
    const name = getName(item);
    const rank = getArtistWordPrefixRank(name, query);
    if (rank !== null) ranked.push({ item, rank, name });
  }
  ranked.sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));
  return ranked.map(r => r.item);
};
