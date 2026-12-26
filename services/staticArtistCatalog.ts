// V49.13: Lazy client-side fetcher for the pre-populated static Wikidata artist directory
// sharded by 2-character normalized word prefix under /catalog/v1/{xx}.json.

import { normalizeArtistWords } from '../shared/artistWordPrefixMatch';

// Keep strictly identical to scripts/buildArtistCatalog.mjs
export const STATIC_CATALOG_STOP_WORDS = [
  'the',
  'of',
  'and',
  'van',
  'von',
  'de',
  'la',
  'le',
  'les',
  'el',
  'los',
  'las',
  'in',
  'on',
  'at',
  'to',
  'for',
  'by',
  'with',
  'der',
  'den',
  'das',
  'an',
] as const;

const STOP_WORD_SET = new Set<string>(STATIC_CATALOG_STOP_WORDS);
const PREFIX_PATTERN = /^[a-z0-9]{2}$/;
export const CATALOG_SHARD_REVISION = '2';

const shardCache = new Map<string, Promise<string[]>>();

/**
 * Picks the 2-character shard prefix from the longest significant typed word.
 * Falls back to any >= 2-char token if all typed words are stop words.
 */
export const pickStaticCatalogPrefix = (query: string): string | null => {
  const tokens = normalizeArtistWords(query);
  const significant = tokens.filter((t) => t.length >= 2 && !STOP_WORD_SET.has(t));
  const pool = significant.length > 0 ? significant : tokens.filter((t) => t.length >= 2);
  if (pool.length === 0) return null;

  let longest = pool[0];
  for (let i = 1; i < pool.length; i++) {
    if (pool[i].length > longest.length) {
      longest = pool[i];
    }
  }

  const prefix = longest.slice(0, 2);
  return PREFIX_PATTERN.test(prefix) ? prefix : null;
};

export const clearStaticArtistCatalogCache = (): void => {
  shardCache.clear();
};

/**
 * Lazily fetches /catalog/v1/{prefix}.json once per prefix per session.
 * Caches [] on 404 or non-JSON SPA-rewrite misses, but evicts from cache on
 * thrown network errors so transient offline blips can recover on retry.
 */
export const searchStaticArtistCatalog = (query: string): Promise<string[]> => {
  const prefix = pickStaticCatalogPrefix(query);
  if (!prefix) return Promise.resolve([]);

  const cached = shardCache.get(prefix);
  if (cached) return cached;

  const pending = (async (): Promise<string[]> => {
    try {
      const res = await fetch(`/catalog/v1/${prefix}.json?v=${CATALOG_SHARD_REVISION}`);
      if (!res.ok) return [];
      const contentType = res.headers?.get?.('content-type') || '';
      if (!contentType.toLowerCase().includes('application/json')) return [];
      const data = await res.json();
      if (!Array.isArray(data)) return [];
      return data.filter((entry): entry is string => typeof entry === 'string');
    } catch {
      shardCache.delete(prefix);
      return [];
    }
  })();

  shardCache.set(prefix, pending);
  return pending;
};
