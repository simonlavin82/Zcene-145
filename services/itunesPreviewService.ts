/**
 * Architecture V40 / V42: Clean Slate Zero-Token iTunes Audio Preview Service
 *
 * Exclusively accepts an itunesArtistId captured deterministically by the backend Rule 38 scraper.
 * Non-US artists query their regional ISO-3166-1 alpha-2 storefront (&country=ISO) first before
 * falling back to the default US storefront.
 */
import { normalizeIsoCode } from '../shared/isoCountries';
import { isDisallowedArtistImageHost } from './cacheQualification';
import { sortDiscographyChronologically } from '../shared/genreNormalization';
import type { NodeDetails } from '../types';

const HERO_SOUNDTRACK_ALBUM_RE =
  /\b(original motion picture soundtrack|motion picture soundtrack|original soundtrack|original score|film score|soundtrack|o\.?s\.?t\.?)\b/i;
const HERO_HOLIDAY_ALBUM_RE =
  /\b(christmas|x-?mas|holiday|yuletide|noel)\b/i;
const HERO_SECONDARY_RELEASE_RE =
  /\b(greatest hits|the best of|best of|anthology|compilation|rarities|b-sides|live at|live in|past live|unplugged|remixes|remix)\b|\(\s*(?:past\s+)?live(?:\b[^)]*)?\)|\[\s*(?:past\s+)?live(?:\b[^\]]*)?\]|\s+-\s+(?:single|live)\b|\(single\)/i;

const parseStrictFourDigitYear = (raw?: string | number | null): number | undefined => {
  if (raw === undefined || raw === null) return undefined;
  const str = String(raw).trim();
  if (!/^\d{4}$/.test(str)) return undefined;
  const yr = parseInt(str, 10);
  return yr >= 1800 && yr <= 2100 ? yr : undefined;
};

/**
 * Resolves the authoritative hero album collectionId and title for audio preview playback
 * in strict parity with backend `selectBestArtistArtwork`:
 * 1. Explicit `details.heroItunesCollectionId` (> 0)
 * 2. Priority 1: first verified `isEssential === true` album in `discography`
 * 3. Priority 2/3: latest verified studio album by 4-digit `releaseYear`
 *    (deprioritizing soundtrack/holiday/secondary releases behind core studio releases)
 */
export const resolveHeroPreviewTarget = (
  details?: NodeDetails | null
): { collectionId?: number; albumName?: string } => {
  const discog = Array.isArray(details?.discography) ? details.discography : [];
  const explicitCollectionId =
    typeof details?.heroItunesCollectionId === 'number' && details.heroItunesCollectionId > 0
      ? details.heroItunesCollectionId
      : undefined;

  if (explicitCollectionId) {
    const matched = discog.find(
      (alb) => typeof alb?.itunesCollectionId === 'number' && alb.itunesCollectionId === explicitCollectionId
    );
    return {
      collectionId: explicitCollectionId,
      albumName: matched?.albumName,
    };
  }

  const stampedDiscog = discog.filter(
    (alb) => typeof alb?.itunesCollectionId === 'number' && alb.itunesCollectionId > 0
  );
  if (stampedDiscog.length === 0) {
    return {};
  }

  const essentialMatch = stampedDiscog.find((alb) => alb?.isEssential === true);
  if (essentialMatch) {
    return {
      collectionId: essentialMatch.itunesCollectionId,
      albumName: essentialMatch.albumName,
    };
  }

  const ranked = stampedDiscog.map((alb, idx) => {
    const title = alb.albumName || '';
    const isSoundtrack = HERO_SOUNDTRACK_ALBUM_RE.test(title);
    const isHoliday = HERO_HOLIDAY_ALBUM_RE.test(title);
    const isSecondary = HERO_SECONDARY_RELEASE_RE.test(title);
    let hygieneScore = 0;
    if (isSoundtrack) hygieneScore -= 80;
    if (isHoliday) hygieneScore -= 55;
    if (isSecondary) hygieneScore -= 35;
    const hygieneBand = !isSoundtrack && !isHoliday && !isSecondary ? 0 : hygieneScore;
    const effectiveYear = parseStrictFourDigitYear(alb.releaseYear) ?? Number.NEGATIVE_INFINITY;
    return { alb, idx, hygieneBand, effectiveYear };
  });

  ranked.sort((a, b) => {
    if (b.hygieneBand !== a.hygieneBand) return b.hygieneBand - a.hygieneBand;
    if (b.effectiveYear !== a.effectiveYear) return b.effectiveYear - a.effectiveYear;
    return a.idx - b.idx;
  });

  return {
    collectionId: ranked[0].alb.itunesCollectionId,
    albumName: ranked[0].alb.albumName,
  };
};

export interface AudioPreviewResult {
  previewUrl: string;
  previewTrackName: string;
  collectionName?: string;
  itunesArtistId: number;
  itunesCollectionId?: number;
  trackViewUrl?: string;
}

export interface ResolveAlbumAudioPreviewParams {
  nodeId?: string;
  artistName: string;
  albumName: string;
  itunesArtistId?: number | null;
  itunesCollectionId?: number | null;
  signal?: AbortSignal;
  countryIso?: string | null;
  forceRefresh?: boolean;
}

// In-memory session cache (persists for lifetime of the page)
const previewMemoryCache = new Map<number, AudioPreviewResult | null>();
// Deduplication for concurrent in-flight requests
const inFlightRequests = new Map<number, Promise<AudioPreviewResult | null>>();

export interface VerifiedArtistAlbumCover {
  collectionId: number;
  collectionName: string;
  cleanTitle: string;
  releaseYear: string;
  artworkUrl300: string;
  artworkUrl600: string;
  primaryGenreName?: string;
  trackCount?: number;
  isEssential?: boolean;
  isInDiscography?: boolean;
}

export interface EnrichedDiscographyItem {
  albumName: string;
  releaseYear: string;
  itunesCollectionId?: number;
  previewUrl?: string | null;
  isEssential?: boolean;
  artworkUrl100?: string;
  isBackfilled?: boolean;
}

export interface CachedArtistCatalogEntry {
  normName: string;
  rawName: string;
  collectionId: number;
  artistName?: string;
  artworkUrl100?: string;
  releaseDate?: string;
  primaryGenreName?: string;
  trackCount?: number;
  collectionType?: string;
}

export const ARTIST_CATALOG_STORAGE_KEY = 'zcene_artist_catalog_v1';
export const ARTIST_CATALOG_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const ARTIST_CATALOG_MAX_STORED_ENTRIES = 150;

export type CatalogFetchPriority = 'high' | 'background';

interface StoredCatalogRecord {
  entries: CachedArtistCatalogEntry[];
  savedAt: number;
  lastAccessedAt: number;
}

interface StoredCatalogMap {
  v: 1;
  items: Record<string, StoredCatalogRecord>;
}

const getSafeLocalStorage = (): Storage | null => {
  try {
    if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
      return null;
    }
    return window.localStorage;
  } catch {
    return null;
  }
};

const compactCatalogEntries = (entries: CachedArtistCatalogEntry[]): CachedArtistCatalogEntry[] =>
  entries.map((entry) => {
    const compacted: CachedArtistCatalogEntry = {
      normName: entry.normName,
      rawName: entry.rawName,
      collectionId: entry.collectionId,
    };
    if (entry.artistName) compacted.artistName = entry.artistName;
    if (entry.artworkUrl100) compacted.artworkUrl100 = entry.artworkUrl100;
    if (entry.releaseDate) compacted.releaseDate = entry.releaseDate;
    if (entry.primaryGenreName) compacted.primaryGenreName = entry.primaryGenreName;
    if (typeof entry.trackCount === 'number') compacted.trackCount = entry.trackCount;
    if (entry.collectionType) compacted.collectionType = entry.collectionType;
    return compacted;
  });

const readCatalogStorageMap = (nowMs: number = Date.now()): StoredCatalogMap => {
  const storage = getSafeLocalStorage();
  if (!storage) return { v: 1, items: {} };
  try {
    const raw = storage.getItem(ARTIST_CATALOG_STORAGE_KEY);
    if (!raw) return { v: 1, items: {} };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || parsed.v !== 1 || !parsed.items || typeof parsed.items !== 'object') {
      return { v: 1, items: {} };
    }
    const items: Record<string, StoredCatalogRecord> = {};
    for (const [k, rec] of Object.entries(parsed.items as Record<string, any>)) {
      if (!rec || !Array.isArray(rec.entries) || typeof rec.savedAt !== 'number') continue;
      if (nowMs - rec.savedAt > ARTIST_CATALOG_TTL_MS) continue;
      items[k] = {
        entries: rec.entries,
        savedAt: rec.savedAt,
        lastAccessedAt: typeof rec.lastAccessedAt === 'number' ? rec.lastAccessedAt : rec.savedAt,
      };
    }
    return { v: 1, items };
  } catch {
    return { v: 1, items: {} };
  }
};

const pruneStorageMapToLimit = (map: StoredCatalogMap, maxEntries: number): StoredCatalogMap => {
  const entries = Object.entries(map.items);
  if (entries.length <= maxEntries) return map;
  entries.sort((a, b) => b[1].lastAccessedAt - a[1].lastAccessedAt);
  const kept: Record<string, StoredCatalogRecord> = {};
  for (const [k, v] of entries.slice(0, maxEntries)) {
    kept[k] = v;
  }
  return { v: 1, items: kept };
};

const writeCatalogStorageMap = (map: StoredCatalogMap): void => {
  const storage = getSafeLocalStorage();
  if (!storage) return;
  const bounded = pruneStorageMapToLimit(map, ARTIST_CATALOG_MAX_STORED_ENTRIES);
  try {
    storage.setItem(ARTIST_CATALOG_STORAGE_KEY, JSON.stringify(bounded));
  } catch {
    // Handle storage quota overflow by pruning half the oldest LRU entries once
    try {
      const halfLimit = Math.max(10, Math.floor(Object.keys(bounded.items).length / 2));
      const trimmed = pruneStorageMapToLimit(bounded, halfLimit);
      storage.setItem(ARTIST_CATALOG_STORAGE_KEY, JSON.stringify(trimmed));
    } catch {
      // Fail silently if storage is disabled or full
    }
  }
};

const readPersistedArtistCatalog = (catalogKey: string, nowMs: number = Date.now()): CachedArtistCatalogEntry[] | null => {
  const storage = getSafeLocalStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(ARTIST_CATALOG_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || parsed.v !== 1 || !parsed.items || typeof parsed.items !== 'object') {
      return null;
    }
    const record = parsed.items[catalogKey];
    if (!record || !Array.isArray(record.entries) || typeof record.savedAt !== 'number') {
      return null;
    }
    if (nowMs - record.savedAt > ARTIST_CATALOG_TTL_MS) {
      const map = readCatalogStorageMap(nowMs);
      delete map.items[catalogKey];
      writeCatalogStorageMap(map);
      return null;
    }
    const entries = record.entries as CachedArtistCatalogEntry[];
    artistAlbumCatalogCache.set(catalogKey, entries);
    record.lastAccessedAt = nowMs;
    try {
      storage.setItem(ARTIST_CATALOG_STORAGE_KEY, JSON.stringify(parsed));
    } catch {
      // Best-effort LRU touch
    }
    return entries;
  } catch {
    return null;
  }
};

const persistArtistCatalog = (
  catalogKey: string,
  entries: CachedArtistCatalogEntry[],
  nowMs: number = Date.now()
): void => {
  const map = readCatalogStorageMap(nowMs);
  map.items[catalogKey] = {
    entries: compactCatalogEntries(entries),
    savedAt: nowMs,
    lastAccessedAt: nowMs,
  };
  writeCatalogStorageMap(map);
};

// Per-album JIT preview session cache & deduplication (V45.17)
const albumPreviewCache = new Map<string, AudioPreviewResult | null>();
const albumInFlightRequests = new Map<string, Promise<AudioPreviewResult | null>>();
// Lazy per-artist album catalog cache (shared by Path 2B audio preview lookup, Artwork Switcher, and Selected Works)
const artistAlbumCatalogCache = new Map<string, CachedArtistCatalogEntry[]>();
const artistAlbumCatalogInFlight = new Map<string, Promise<CachedArtistCatalogEntry[] | null>>();
const artistCatalogSubscribers = new Map<number, Set<() => void>>();
const previewCacheSubscribers = new Set<() => void>();

const notifyPreviewCacheSubscribers = (): void => {
  if (previewCacheSubscribers.size === 0) return;
  previewCacheSubscribers.forEach((fn) => {
    try {
      fn();
    } catch {
      // Ignore subscriber errors
    }
  });
};

/**
 * Subscribes mounted audio surfaces (Map Snippet, Deep Cuts Hero, Selected Works)
 * to session preview cache commits (both positive hits and confirmed unavailable misses).
 */
export function subscribePreviewCacheUpdates(listener: () => void): () => void {
  previewCacheSubscribers.add(listener);
  return () => {
    previewCacheSubscribers.delete(listener);
  };
}

const notifyArtistCatalogSubscribers = (numericArtistId: number): void => {
  const subs = artistCatalogSubscribers.get(numericArtistId);
  if (!subs || subs.size === 0) return;
  subs.forEach((fn) => {
    try {
      fn();
    } catch {
      // Ignore subscriber errors
    }
  });
};

/**
 * Subscribes a mounted card to catalog cache commits for a specific `itunesArtistId`
 * so background Zine pre-warming refreshes sleeves without re-rendering unrelated cards.
 */
export function subscribeArtistCatalogUpdates(
  itunesArtistId: number,
  listener: () => void
): () => void {
  const numericId = Number(itunesArtistId);
  if (!numericId || isNaN(numericId) || numericId <= 0) {
    return () => {};
  }
  let set = artistCatalogSubscribers.get(numericId);
  if (!set) {
    set = new Set();
    artistCatalogSubscribers.set(numericId, set);
  }
  set.add(listener);
  return () => {
    const current = artistCatalogSubscribers.get(numericId);
    if (!current) return;
    current.delete(listener);
    if (current.size === 0) {
      artistCatalogSubscribers.delete(numericId);
    }
  };
}

// Per-session rate-limit circuit breaker for background pre-warming (trips on HTTP 403 or 429)
let catalogPrewarmCircuitOpen = false;

export function isCatalogPrewarmCircuitOpen(): boolean {
  return catalogPrewarmCircuitOpen;
}

// Lightweight client-side two-lane priority concurrency limiter for uncached entity=album catalog lookups
const CATALOG_MAX_CONCURRENT = 2;
const CATALOG_STAGGER_MS = 120;
let catalogActiveCount = 0;
let catalogLastDispatchMs = 0;
interface CatalogQueueItem {
  priority: CatalogFetchPriority;
  run: () => void;
  cancel: () => void;
  signal?: AbortSignal;
  onAbort?: () => void;
}
const catalogQueue: CatalogQueueItem[] = [];

const cancelQueuedBackgroundCatalogTasks = (): void => {
  for (let i = catalogQueue.length - 1; i >= 0; i--) {
    const item = catalogQueue[i];
    if (item.priority === 'background') {
      catalogQueue.splice(i, 1);
      if (item.signal && item.onAbort) {
        item.signal.removeEventListener('abort', item.onAbort);
      }
      item.cancel();
    }
  }
};

const enqueueCatalogItem = (item: CatalogQueueItem): void => {
  if (item.priority === 'high') {
    const firstBgIdx = catalogQueue.findIndex((q) => q.priority === 'background');
    if (firstBgIdx === -1) {
      catalogQueue.push(item);
    } else {
      catalogQueue.splice(firstBgIdx, 0, item);
    }
  } else {
    catalogQueue.push(item);
  }
};

const pumpCatalogQueue = (): void => {
  while (catalogActiveCount < CATALOG_MAX_CONCURRENT && catalogQueue.length > 0) {
    const next = catalogQueue.shift()!;
    if (next.signal?.aborted || (next.priority === 'background' && catalogPrewarmCircuitOpen)) {
      if (next.signal && next.onAbort) {
        next.signal.removeEventListener('abort', next.onAbort);
      }
      next.cancel();
      continue;
    }
    if (next.signal && next.onAbort) {
      next.signal.removeEventListener('abort', next.onAbort);
    }
    catalogActiveCount++;
    catalogLastDispatchMs = Date.now();
    next.run();
  }
};

const runWithCatalogLimiter = <T>(
  task: () => Promise<T>,
  signal?: AbortSignal,
  priority: CatalogFetchPriority = 'high'
): Promise<T | null> => {
  if (signal?.aborted) return Promise.resolve(null);
  if (priority === 'background' && catalogPrewarmCircuitOpen) return Promise.resolve(null);

  return new Promise<T | null>((resolve) => {
    let settled = false;
    let staggerTimer: ReturnType<typeof setTimeout> | null = null;

    const finish = (value: T | null) => {
      if (settled) return;
      settled = true;
      if (staggerTimer !== null) {
        clearTimeout(staggerTimer);
        staggerTimer = null;
      }
      if (signal && onAbort) {
        signal.removeEventListener('abort', onAbort);
      }
      resolve(value);
    };

    const startTask = () => {
      if (signal?.aborted || (priority === 'background' && catalogPrewarmCircuitOpen)) {
        catalogActiveCount = Math.max(0, catalogActiveCount - 1);
        finish(null);
        pumpCatalogQueue();
        return;
      }
      const now = Date.now();
      const elapsed = catalogLastDispatchMs > 0 ? now - catalogLastDispatchMs : CATALOG_STAGGER_MS;
      const waitMs = catalogActiveCount === 1 && catalogQueue.length === 0 && catalogLastDispatchMs === 0
        ? 0
        : Math.max(0, CATALOG_STAGGER_MS - elapsed);

      const exec = () => {
        catalogLastDispatchMs = Date.now();
        Promise.resolve()
          .then(task)
          .then(
            (res) => {
              catalogActiveCount = Math.max(0, catalogActiveCount - 1);
              finish(res);
              pumpCatalogQueue();
            },
            () => {
              catalogActiveCount = Math.max(0, catalogActiveCount - 1);
              finish(null);
              pumpCatalogQueue();
            }
          );
      };

      if (waitMs > 0) {
        staggerTimer = setTimeout(exec, waitMs);
      } else {
        exec();
      }
    };

    const onAbort = () => {
      const idx = catalogQueue.indexOf(queueItem);
      if (idx !== -1) {
        catalogQueue.splice(idx, 1);
      }
      finish(null);
    };

    const queueItem: CatalogQueueItem = {
      priority,
      run: startTask,
      cancel: () => finish(null),
      signal,
      onAbort,
    };

    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }

    if (catalogActiveCount < CATALOG_MAX_CONCURRENT && catalogQueue.length === 0) {
      const isIdleFirst = catalogActiveCount === 0 && catalogLastDispatchMs === 0;
      catalogActiveCount++;
      if (isIdleFirst) {
        catalogLastDispatchMs = Date.now();
        Promise.resolve()
          .then(task)
          .then(
            (res) => {
              catalogActiveCount = Math.max(0, catalogActiveCount - 1);
              finish(res);
              pumpCatalogQueue();
            },
            () => {
              catalogActiveCount = Math.max(0, catalogActiveCount - 1);
              finish(null);
              pumpCatalogQueue();
            }
          );
      } else {
        startTask();
      }
    } else {
      enqueueCatalogItem(queueItem);
    }
  });
};

const normalizeForAlbumMatch = (raw: string): string =>
  (raw || '')
    .toLowerCase()
    .replace(/\s*[\(\[][^\)\]]*[\)\]]/g, '')
    .replace(/\s+-\s+(ep|single|album|live|remastered|deluxe\s+edition|deluxe|expanded\s+edition)$/i, '')
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]/g, '')
    .trim();

const normalizeArtistForMatch = (raw: string): string =>
  (raw || '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]/g, '')
    .trim();

const doesCollectionTitleMatch = (candidateTitle: string, targetAlbumTitle: string): boolean => {
  const normCand = normalizeForAlbumMatch(candidateTitle);
  const normTarget = normalizeForAlbumMatch(targetAlbumTitle);
  if (!normCand || !normTarget) return false;
  if (normCand === normTarget) return true;
  if (normCand.length >= 4 && normTarget.length >= 4) {
    if (normCand.includes(normTarget) || normTarget.includes(normCand)) {
      const ratio = Math.min(normCand.length, normTarget.length) / Math.max(normCand.length, normTarget.length);
      if (ratio >= 0.65) return true;
    }
  }
  return false;
};

const buildAlbumPreviewCacheKey = (params: {
  nodeId?: string;
  artistName: string;
  albumName: string;
  itunesCollectionId?: number | null;
  countryIso?: string | null;
}): string => {
  const normIso = normalizeIsoCode(params.countryIso) || 'us';
  const numericCollectionId = Number(params.itunesCollectionId);
  if (numericCollectionId > 0 && !isNaN(numericCollectionId)) {
    return `col:${numericCollectionId}:${normIso}`;
  }
  const artistScope = (params.nodeId || normalizeArtistForMatch(params.artistName)).toLowerCase().trim();
  const normAlbum = normalizeForAlbumMatch(params.albumName);
  return `alb:${artistScope}::${normAlbum}:${normIso}`;
};

const fetchItunesJson = async (
  url: string,
  signal?: AbortSignal,
  timeoutMs: number = 3500
): Promise<{ ok: boolean; status: number; data: any | null; aborted: boolean }> => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const combinedSignal = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
    const res = await fetch(url, { signal: combinedSignal });
    if (res.ok) {
      const data = await res.json();
      return { ok: true, status: res.status, data, aborted: false };
    }
    return { ok: false, status: res.status, data: null, aborted: false };
  } catch (err: any) {
    if (err?.name === 'AbortError' || signal?.aborted) {
      return { ok: false, status: 0, data: null, aborted: true };
    }
    return { ok: false, status: 0, data: null, aborted: false };
  } finally {
    clearTimeout(timeout);
  }
};

const fetchArtistAlbumCatalog = async (
  numericArtistId: number,
  storefront: string | undefined,
  signal?: AbortSignal,
  priority: CatalogFetchPriority = 'high'
): Promise<{ entries: CachedArtistCatalogEntry[] | null; ok: boolean; aborted: boolean; rateLimited?: boolean }> => {
  const catalogKey = `${numericArtistId}::${storefront || 'US'}`;
  if (artistAlbumCatalogCache.has(catalogKey)) {
    return { entries: artistAlbumCatalogCache.get(catalogKey)!, ok: true, aborted: false };
  }
  const persisted = readPersistedArtistCatalog(catalogKey);
  if (persisted !== null) {
    return { entries: persisted, ok: true, aborted: false };
  }
  if (priority === 'background' && catalogPrewarmCircuitOpen) {
    return { entries: null, ok: false, aborted: false, rateLimited: true };
  }
  if (artistAlbumCatalogInFlight.has(catalogKey)) {
    const entries = await artistAlbumCatalogInFlight.get(catalogKey)!;
    return { entries, ok: entries !== null, aborted: Boolean(signal?.aborted) };
  }

  const countryParam = storefront ? `&country=${encodeURIComponent(storefront)}` : '';
  const url = `https://itunes.apple.com/lookup?id=${numericArtistId}&entity=album&limit=200${countryParam}`;

  let lastOk = false;
  let lastAborted = false;
  let lastRateLimited = false;
  const promise = (async () => {
    try {
      const res = await runWithCatalogLimiter(() => fetchItunesJson(url, signal, 3500), signal, priority);
      if (!res) {
        lastOk = false;
        lastAborted = Boolean(signal?.aborted);
        return null;
      }
      lastOk = res.ok;
      lastAborted = res.aborted;
      if (res.status === 403 || res.status === 429) {
        lastRateLimited = true;
        catalogPrewarmCircuitOpen = true;
        cancelQueuedBackgroundCatalogTasks();
        return null;
      }
      if (!res.ok || !res.data) return null;
      const entries: CachedArtistCatalogEntry[] = [];
      for (const item of res.data.results || []) {
        if (item?.wrapperType !== 'collection') continue;
        if (String(item.artistId) !== String(numericArtistId)) continue;
        const colId = Number(item.collectionId);
        const rawName = String(item.collectionName || '');
        const normName = normalizeForAlbumMatch(rawName);
        const artistName = typeof item.artistName === 'string' ? item.artistName.trim() : undefined;
        if (colId > 0 && !isNaN(colId) && normName) {
          entries.push({
            normName,
            rawName,
            collectionId: colId,
            ...(artistName ? { artistName } : {}),
            artworkUrl100: typeof item.artworkUrl100 === 'string' ? item.artworkUrl100.trim() : undefined,
            releaseDate: typeof item.releaseDate === 'string' ? item.releaseDate : undefined,
            primaryGenreName: typeof item.primaryGenreName === 'string' ? item.primaryGenreName : undefined,
            trackCount: typeof item.trackCount === 'number' ? item.trackCount : undefined,
            collectionType: typeof item.collectionType === 'string' ? item.collectionType : undefined,
          });
        }
      }
      artistAlbumCatalogCache.set(catalogKey, entries);
      persistArtistCatalog(catalogKey, entries);
      notifyArtistCatalogSubscribers(numericArtistId);
      return entries;
    } finally {
      artistAlbumCatalogInFlight.delete(catalogKey);
    }
  })();

  artistAlbumCatalogInFlight.set(catalogKey, promise);
  const entries = await promise;
  return { entries, ok: lastOk, aborted: lastAborted, rateLimited: lastRateLimited };
};

const SECONDARY_SWITCHER_ALBUM_RE =
  /\b(soundtrack|score|holiday|christmas|xmas|greatest hits|best of|anthology|compilation|live at|live in|live from)\b|\(\s*live\s*\)|\[\s*live\s*\]|-\s*live\b/i;

const EXPLICIT_SINGLE_RE =
  /\s+-\s+single\b|\(\s*single\s*\)|\[\s*single\s*\]|\bmaxi[- ]?single\b|\b7["']?\s*inch\b/i;

const EXPLICIT_EP_RE =
  /\s+-\s+ep\b|\(\s*ep\s*\)|\[\s*ep\s*\]|\bep$/i;

const EXPLICIT_DEMO_RE = /\bdemo\b/i;

const DISCOGRAPHY_BACKFILL_EXCLUDE_RE =
  /\b(live at|live in|live from|live recordings?|past live|unplugged|bbc sessions|peel sessions|audiotree|daytrotter|tiny desk|from the basement|in concert|mtv|itunes\s+(?:session|sessions|originals|festival|live)|apple\s+music\s+(?:session|sessions|home\s+session|originals|live)|spotify\s+(?:session|sessions|singles)|amazon\s+(?:music\s+)?originals|deezer\s+sessions?|siriusxm\s+sessions?|live\s+lounge|kexp|dj\s+mix|mixed\s+by|dub\s+mix(?:es)?|play\s+it\s+forward|promo\s+(?:single|ep|mix)|late\s+night\s+tales|dj-?kicks|fabriclive|back\s+to\s+mine|essential\s+mix|boiler\s+room|remix|remixes|rmx|instrumental|instrumentals|acoustic|commentary|karaoke|tribute|in the style of|made famous by|lullaby|8-bit|ringtone|greatest hits|best of|anthology|compilation|rarities|b-sides|box set|complete recordings|complete collection|the singles|soundtrack|original score|film score|christmas|holiday|xmas|anniversary|deluxe|expanded|super deluxe|collector'?s edition|special edition|remastered|bonus track|reissue|legacy edition|oknotok|disk\s*2|disc\s*2)\b|\(\s*live\b[^)]*\)|\[\s*live\b[^\]]*\]|-\s*live\b|:\s*live(?:\s*$|\s+(?:at|in|from|on|recording|recordings|album|ep|session|sessions|concert|tour|\d{4})\b)/i;

const NON_MUSICAL_APPLE_GENRE_TOKENS = [
  'karaoke',
  'tribute',
  'comedy',
  'spoken word',
  'podcast',
  'audiobook',
  'fitness',
  'workout',
  'children',
  'lullabies',
];

const REISSUE_SUFFIX_TOKEN_RE =
  /^(?:oknotok|anniversary|deluxe|expanded|remaster(?:ed)?|reissue|special|collector|bonus|edition|legacy|redux|archive|demos?|sessions?|live|b-?sides?|rarities|\d{4})+$/i;

const SEQUEL_SUFFIX_RE =
  /^(?:ii|iii|iv|v|vi|vii|viii|ix|x|\d|vol\d+|volume\d+|part\d+|pt\d+)$/i;

const MAX_BACKFILL_EPS = 6;
const ADAPTIVE_LP_THRESHOLD = 6;
const ARCHIVAL_BOX_MIN_TRACKS = 28;

const EDITION_PAREN_RE =
  /\s*\((?:(?:deluxe|expanded|remaster(?:ed)?|special|standard|international|collector'?s|super\s+deluxe|legacy|bonus\s+track(?:s)?|anniversary|reissue|apple\s+digital\s+master)\b[^)]*|(?:uk|us|japan(?:ese)?)\s+(?:version|edition|release|bonus|import)\b[^)]*|(?:explicit|clean)(?:\s+(?:version|edition))?|\d{4}\s+remaster(?:ed)?\b[^)]*|\d+(?:st|nd|rd|th)\s+anniversary\b[^)]*)\)/gi;
const EDITION_BRACKET_RE =
  /\s*\[(?:(?:deluxe|expanded|remaster(?:ed)?|special|standard|international|collector'?s|super\s+deluxe|legacy|bonus\s+track(?:s)?|anniversary|reissue|apple\s+digital\s+master)\b[^\]]*|(?:uk|us|japan(?:ese)?)\s+(?:version|edition|release|bonus|import)\b[^\]]*|(?:explicit|clean)(?:\s+(?:version|edition))?|\d{4}\s+remaster(?:ed)?\b[^\]]*|\d+(?:st|nd|rd|th)\s+anniversary\b[^\]]*)\]/gi;

export const cleanAlbumDisplayTitle = (raw: string): string => {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const cleaned = trimmed
    .replace(/\s+-\s+(ep|single)$/i, '')
    .replace(EDITION_PAREN_RE, '')
    .replace(EDITION_BRACKET_RE, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || trimmed;
};

const parseFourDigitYear = (raw?: string | null): number | null => {
  if (!raw || typeof raw !== 'string') return null;
  const match = raw.match(/\b(19\d{2}|20\d{2})\b/);
  if (!match) return null;
  const yr = parseInt(match[1], 10);
  return yr >= 1900 && yr <= 2100 ? yr : null;
};

const upgradeItunesArtworkUrl = (rawUrl: string | undefined, size: 100 | 300 | 600): string | null => {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed.startsWith('https://')) return null;
  const upgraded = /\d+x\d+bb/i.test(trimmed)
    ? trimmed.replace(/\d+x\d+bb/i, `${size}x${size}bb`)
    : trimmed;
  if (isDisallowedArtistImageHost(upgraded)) return null;
  return upgraded;
};

const getStorefrontsForIso = (countryIso?: string | null): Array<string | undefined> => {
  const normIso = normalizeIsoCode(countryIso);
  return normIso && normIso !== 'us' ? [normIso.toUpperCase(), undefined] : [undefined];
};

const isNonMusicalAppleGenre = (primaryGenreName?: string): boolean => {
  if (!primaryGenreName) return false;
  const lower = primaryGenreName.toLowerCase();
  return NON_MUSICAL_APPLE_GENRE_TOKENS.some((tok) => lower.includes(tok));
};

const isBareSelfTitledEntry = (normTitle: string, rawTitle: string, artistName?: string): boolean => {
  if (!artistName || !normTitle) return false;
  const normArtist = normalizeArtistForMatch(artistName);
  if (!normArtist || normTitle !== normArtist) return false;
  return !/\b(ep|demo|live|deluxe|remaster|anniversary|edition|expanded|sessions?)\b/i.test(rawTitle);
};

const isReissueVariantOfSpine = (candidateNorm: string, spineNorms: Set<string>): boolean => {
  if (!candidateNorm) return false;
  for (const spineNorm of spineNorms) {
    if (spineNorm.length < 5) continue;
    if (!candidateNorm.startsWith(spineNorm) || candidateNorm === spineNorm) continue;
    const remainder = candidateNorm.slice(spineNorm.length);
    if (!remainder || SEQUEL_SUFFIX_RE.test(remainder)) continue;
    if (REISSUE_SUFFIX_TOKEN_RE.test(remainder)) return true;
  }
  return false;
};

/**
 * Synchronous cache peek into `artistAlbumCatalogCache` for instant Frame 1 rendering
 * when an artist's catalog was already loaded by Cover Art Switcher, Selected Works, or audio preview lookup.
 */
export function getCachedArtistCatalogEntries(
  itunesArtistId?: number | null,
  countryIso?: string | null
): CachedArtistCatalogEntry[] | null {
  const numericArtistId = Number(itunesArtistId);
  if (!numericArtistId || isNaN(numericArtistId) || numericArtistId <= 0) {
    return null;
  }

  const storefronts = getStorefrontsForIso(countryIso);
  const merged: CachedArtistCatalogEntry[] = [];
  const seenIds = new Set<number>();
  let foundAny = false;

  for (const storefront of storefronts) {
    const key = `${numericArtistId}::${storefront || 'US'}`;
    let entries: CachedArtistCatalogEntry[] | null = artistAlbumCatalogCache.has(key)
      ? artistAlbumCatalogCache.get(key)!
      : readPersistedArtistCatalog(key);
    if (entries === null) continue;
    foundAny = true;
    for (const entry of entries) {
      if (!seenIds.has(entry.collectionId)) {
        seenIds.add(entry.collectionId);
        merged.push(entry);
      }
    }
  }

  return foundAny ? merged : null;
}

/**
 * Shared verified catalog loader backed by `artistAlbumCatalogCache`, 7-day `localStorage`,
 * and the two-lane client priority limiter.
 * Reused across Cover Art Switcher, unified visual Selected Works rows, and Zine pre-warming.
 */
export async function loadVerifiedArtistCatalogEntries(params: {
  itunesArtistId?: number | null;
  countryIso?: string | null;
  signal?: AbortSignal;
  priority?: CatalogFetchPriority;
}): Promise<CachedArtistCatalogEntry[]> {
  const numericArtistId = Number(params.itunesArtistId);
  if (!numericArtistId || isNaN(numericArtistId) || numericArtistId <= 0) {
    return [];
  }

  const priority: CatalogFetchPriority = params.priority || 'high';
  const storefrontsToTry = getStorefrontsForIso(params.countryIso);
  let chosenEntries: CachedArtistCatalogEntry[] = [];

  for (const storefront of storefrontsToTry) {
    if (params.signal?.aborted) return [];
    if (priority === 'background' && catalogPrewarmCircuitOpen) return [];
    const catalog = await fetchArtistAlbumCatalog(numericArtistId, storefront, params.signal, priority);
    if (catalog.aborted) return [];
    if (catalog.rateLimited) break;
    if (catalog.ok && Array.isArray(catalog.entries) && catalog.entries.length > 0) {
      if (chosenEntries.length === 0) {
        chosenEntries = [...catalog.entries];
      } else {
        const seenIds = new Set(chosenEntries.map((e) => e.collectionId));
        for (const entry of catalog.entries) {
          if (!seenIds.has(entry.collectionId)) {
            seenIds.add(entry.collectionId);
            chosenEntries.push(entry);
          }
        }
      }
      const multiTrackCount = chosenEntries.filter((e) => (e.trackCount ?? 0) >= 4).length;
      if (multiTrackCount >= 2 || storefrontsToTry.length === 1) {
        break;
      }
    }
  }

  return chosenEntries;
}

const waitAbortable = (ms: number, signal?: AbortSignal): Promise<boolean> => {
  if (ms <= 0) return Promise.resolve(!signal?.aborted);
  if (signal?.aborted) return Promise.resolve(false);
  return new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => {
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve(true);
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }
  });
};

/**
 * Gently pre-warms uncached artist catalogs sequentially (1 at a time with spacing)
 * while Zine View is open, capped to stay safely under per-IP rate limits and
 * immediately aborted by the session-wide HTTP 403/429 circuit breaker.
 */
export async function prewarmArtistCatalogsInBackground(params: {
  artists: Array<{ itunesArtistId: number; countryIso?: string | null }>;
  maxUncached?: number;
  initialDelayMs?: number;
  spacingMs?: number;
  signal?: AbortSignal;
}): Promise<{ fetchedCount: number; stoppedByCircuitBreaker: boolean }> {
  if (catalogPrewarmCircuitOpen) {
    return { fetchedCount: 0, stoppedByCircuitBreaker: true };
  }
  if (params.signal?.aborted) {
    return { fetchedCount: 0, stoppedByCircuitBreaker: false };
  }

  const maxUncached = params.maxUncached ?? 12;
  const initialDelayMs = params.initialDelayMs ?? 700;
  const spacingMs = params.spacingMs ?? 700;

  const seenArtistIds = new Set<number>();
  const pending: Array<{ itunesArtistId: number; countryIso?: string | null }> = [];
  for (const item of params.artists || []) {
    const numericId = Number(item?.itunesArtistId);
    if (!numericId || isNaN(numericId) || numericId <= 0) continue;
    if (seenArtistIds.has(numericId)) continue;
    seenArtistIds.add(numericId);
    if (getCachedArtistCatalogEntries(numericId, item.countryIso) !== null) continue;
    pending.push({ itunesArtistId: numericId, countryIso: item.countryIso });
    if (pending.length >= maxUncached) break;
  }

  if (pending.length === 0) {
    return { fetchedCount: 0, stoppedByCircuitBreaker: false };
  }

  const canProceed = await waitAbortable(initialDelayMs, params.signal);
  if (!canProceed || catalogPrewarmCircuitOpen) {
    return { fetchedCount: 0, stoppedByCircuitBreaker: catalogPrewarmCircuitOpen };
  }

  let fetchedCount = 0;
  for (let i = 0; i < pending.length; i++) {
    if (params.signal?.aborted || catalogPrewarmCircuitOpen) {
      return { fetchedCount, stoppedByCircuitBreaker: catalogPrewarmCircuitOpen };
    }
    const target = pending[i];
    if (getCachedArtistCatalogEntries(target.itunesArtistId, target.countryIso) !== null) {
      continue;
    }

    await loadVerifiedArtistCatalogEntries({
      itunesArtistId: target.itunesArtistId,
      countryIso: target.countryIso,
      signal: params.signal,
      priority: 'background',
    });
    fetchedCount++;

    if (catalogPrewarmCircuitOpen) {
      return { fetchedCount, stoppedByCircuitBreaker: true };
    }

    if (i < pending.length - 1) {
      const ok = await waitAbortable(spacingMs, params.signal);
      if (!ok) {
        return { fetchedCount, stoppedByCircuitBreaker: catalogPrewarmCircuitOpen };
      }
    }
  }

  return { fetchedCount, stoppedByCircuitBreaker: catalogPrewarmCircuitOpen };
}

const stripDiacritics = (raw: string): string =>
  (raw || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');

const normalizeArtistIdentity = (raw: string): string =>
  stripDiacritics(raw)
    .toLowerCase()
    .replace(/^\s*the\s+/, '')
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]/g, '')
    .trim();

const extractArtistIdentityTokens = (raw: string): string[] =>
  stripDiacritics(raw)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((tok) => tok.length >= 2 && tok !== 'the' && tok !== 'and');

const doesCatalogArtistMatchTarget = (catalogArtistName: string, targetArtistName: string): boolean => {
  const normCat = normalizeArtistIdentity(catalogArtistName);
  const normTarget = normalizeArtistIdentity(targetArtistName);
  if (!normCat || !normTarget) return true;
  if (normCat === normTarget) return true;
  if (normTarget.length >= 3 && (normCat.includes(normTarget) || normTarget.includes(normCat))) {
    return true;
  }
  const targetTokens = extractArtistIdentityTokens(targetArtistName);
  const catTokens = new Set(extractArtistIdentityTokens(catalogArtistName));
  if (targetTokens.length === 0 || catTokens.size === 0) return false;
  if (targetTokens.every((t) => catTokens.has(t))) return true;
  const sharedTokens = targetTokens.filter((t) => catTokens.has(t));
  if (targetTokens.length >= 2 && (sharedTokens.length >= 2 || sharedTokens.some((t) => t.length >= 5))) {
    return true;
  }
  return false;
};

const isCatalogArtistMismatchedForTarget = (
  catalogEntries: CachedArtistCatalogEntry[],
  artistName: string | undefined,
  matchedCount: number
): boolean => {
  const cleanTarget = (artistName || '').trim();
  if (!cleanTarget || matchedCount > 0) return false;
  const namedEntries = catalogEntries.filter(
    (entry) => typeof entry.artistName === 'string' && entry.artistName.trim().length > 0
  );
  if (namedEntries.length === 0) return false;
  return !namedEntries.some((entry) => doesCatalogArtistMatchTarget(entry.artistName!, cleanTarget));
};

/**
 * Pure merger building a single unified, chronologically sorted `Selected Works` list:
 * - Preserves 100% of Gemini's curated `discography` spine (`isEssential`, titles, years).
 * - Attaches verified `100x100bb` artwork and backfills missing `itunesCollectionId` on matched spine rows.
 * - Filters out singles, live sessions, remixes, compilations, karaoke/tribute, and reissue duplicates from backfill.
 * - Always backfills core LPs (`trackCount >= 7`, non-EP/demo, archival box guard when spine >= 6).
 * - Adaptively backfills EPs (`trackCount >= 4`) and explicit demos (`\bdemo\b`, `trackCount >= 3`) only when
 *   core studio count (`spine + LP backfills`) < 6.
 */
export function buildUnifiedDiscographyWithCatalog(params: {
  discography?: Array<{
    albumName: string;
    releaseYear?: string;
    itunesCollectionId?: number;
    previewUrl?: string | null;
    isEssential?: boolean;
  }>;
  catalogEntries: CachedArtistCatalogEntry[];
  artistName?: string;
  founded?: string | null;
}): EnrichedDiscographyItem[] {
  const spine = Array.isArray(params.discography) ? params.discography.filter((item) => Boolean(item?.albumName)) : [];
  const rawCatalog = Array.isArray(params.catalogEntries) ? params.catalogEntries : [];

  if (rawCatalog.length === 0) {
    return sortDiscographyChronologically(
      spine.map((item) => ({
        albumName: cleanAlbumDisplayTitle(item.albumName) || item.albumName,
        releaseYear: item.releaseYear || '',
        ...(typeof item.itunesCollectionId === 'number' && item.itunesCollectionId > 0
          ? { itunesCollectionId: item.itunesCollectionId }
          : {}),
        ...(item.previewUrl !== undefined ? { previewUrl: item.previewUrl } : {}),
        ...(item.isEssential ? { isEssential: true } : {}),
      }))
    );
  }

  const foundedYear = parseFourDigitYear(params.founded);
  let filteredCatalog = rawCatalog;
  if (foundedYear !== null) {
    const postFormation = rawCatalog.filter((e) => {
      const releaseYr = parseFourDigitYear(e.releaseDate);
      return releaseYr !== null && releaseYr >= foundedYear - 1;
    });
    if (postFormation.length > 0) {
      filteredCatalog = postFormation;
    }
  }

  const pickBestCatalogMatch = (candidates: CachedArtistCatalogEntry[], targetYear?: number | null): CachedArtistCatalogEntry | undefined => {
    if (candidates.length === 0) return undefined;
    if (candidates.length === 1) return candidates[0];
    return [...candidates].sort((a, b) => {
      if (targetYear !== null && targetYear !== undefined) {
        const aYrMatch = parseFourDigitYear(a.releaseDate) === targetYear ? 0 : 1;
        const bYrMatch = parseFourDigitYear(b.releaseDate) === targetYear ? 0 : 1;
        if (aYrMatch !== bYrMatch) return aYrMatch - bYrMatch;
      }
      const aSec = DISCOGRAPHY_BACKFILL_EXCLUDE_RE.test(a.rawName) || EXPLICIT_SINGLE_RE.test(a.rawName) ? 1 : 0;
      const bSec = DISCOGRAPHY_BACKFILL_EXCLUDE_RE.test(b.rawName) || EXPLICIT_SINGLE_RE.test(b.rawName) ? 1 : 0;
      if (aSec !== bSec) return aSec - bSec;
      const aTracks = a.trackCount ?? 0;
      const bTracks = b.trackCount ?? 0;
      if (bTracks !== aTracks) return bTracks - aTracks;
      return (parseFourDigitYear(a.releaseDate) ?? 9999) - (parseFourDigitYear(b.releaseDate) ?? 9999);
    })[0];
  };

  const consumedCollectionIds = new Set<number>();
  const consumedSpineNorms = new Set<string>();
  const consumedSelfTitledYearKeys = new Set<string>();

  // Step A: Spine-first enrichment
  const enrichedSpine: EnrichedDiscographyItem[] = spine.map((item) => {
    const spineNorm = normalizeForAlbumMatch(item.albumName);
    const spineYear = parseFourDigitYear(item.releaseYear);
    if (spineNorm) {
      consumedSpineNorms.add(spineNorm);
      if (spineYear !== null && isBareSelfTitledEntry(spineNorm, item.albumName, params.artistName)) {
        consumedSelfTitledYearKeys.add(`${spineNorm}::${spineYear}`);
      }
    }

    let matched: CachedArtistCatalogEntry | undefined;

    // 1. Exact collectionId match
    if (typeof item.itunesCollectionId === 'number' && item.itunesCollectionId > 0) {
      matched = filteredCatalog.find((e) => e.collectionId === item.itunesCollectionId)
        || rawCatalog.find((e) => e.collectionId === item.itunesCollectionId);
    }

    // 2. Exact normalized title match
    if (!matched && spineNorm) {
      const exactMatches = filteredCatalog.filter((e) => e.normName === spineNorm);
      matched = pickBestCatalogMatch(exactMatches, spineYear);
    }

    // 3. Fuzzy title match
    if (!matched && spineNorm) {
      const fuzzyMatches = filteredCatalog.filter((e) => doesCollectionTitleMatch(e.rawName, item.albumName));
      matched = pickBestCatalogMatch(fuzzyMatches, spineYear);
    }

    const artworkUrl100 = matched ? upgradeItunesArtworkUrl(matched.artworkUrl100, 100) : null;
    if (matched) {
      consumedCollectionIds.add(matched.collectionId);
      consumedSpineNorms.add(matched.normName);
      const matchedYr = parseFourDigitYear(matched.releaseDate);
      if (matchedYr !== null && isBareSelfTitledEntry(matched.normName, matched.rawName, params.artistName)) {
        consumedSelfTitledYearKeys.add(`${matched.normName}::${matchedYr}`);
      }
    }

    const resolvedColId =
      typeof item.itunesCollectionId === 'number' && item.itunesCollectionId > 0
        ? item.itunesCollectionId
        : matched?.collectionId;

    return {
      albumName: cleanAlbumDisplayTitle(item.albumName) || item.albumName,
      releaseYear: item.releaseYear || (matched ? String(parseFourDigitYear(matched.releaseDate) || '') : ''),
      ...(resolvedColId && resolvedColId > 0 ? { itunesCollectionId: resolvedColId } : {}),
      ...(item.previewUrl !== undefined ? { previewUrl: item.previewUrl } : {}),
      ...(item.isEssential ? { isEssential: true } : {}),
      ...(artworkUrl100 ? { artworkUrl100 } : {}),
    };
  });

  // Guard against corrupted/wrong-artist catalogs: if zero spine items matched and no catalog
  // entry loosely matches the target artistName, skip backfill and keep the curated spine clean.
  if (isCatalogArtistMismatchedForTarget(rawCatalog, params.artistName, consumedCollectionIds.size)) {
    return sortDiscographyChronologically(enrichedSpine);
  }

  // Step B: Universal backfill filtering & deduplication on unmatched catalog entries
  const dedupedBackfill = new Map<string, CachedArtistCatalogEntry>();

  for (const entry of filteredCatalog) {
    if (consumedCollectionIds.has(entry.collectionId)) continue;
    const artworkUrl100 = upgradeItunesArtworkUrl(entry.artworkUrl100, 100);
    if (!artworkUrl100) continue;
    if (isNonMusicalAppleGenre(entry.primaryGenreName)) continue;
    if (EXPLICIT_SINGLE_RE.test(entry.rawName)) continue;
    if (DISCOGRAPHY_BACKFILL_EXCLUDE_RE.test(entry.rawName)) continue;

    const entryYear = parseFourDigitYear(entry.releaseDate);
    const isBareST = isBareSelfTitledEntry(entry.normName, entry.rawName, params.artistName);
    const dedupKey = isBareST && entryYear !== null ? `${entry.normName}::${entryYear}` : entry.normName;

    if (isBareST && entryYear !== null) {
      if (consumedSelfTitledYearKeys.has(dedupKey)) continue;
    } else if (consumedSpineNorms.has(entry.normName)) {
      continue;
    }

    if (!isBareST) {
      let matchesSpine = false;
      for (const spineItem of spine) {
        if (doesCollectionTitleMatch(entry.rawName, spineItem.albumName)) {
          matchesSpine = true;
          break;
        }
      }
      if (matchesSpine) continue;
      if (isReissueVariantOfSpine(entry.normName, consumedSpineNorms)) continue;
    }

    const existing = dedupedBackfill.get(dedupKey);
    if (!existing) {
      dedupedBackfill.set(dedupKey, entry);
      continue;
    }

    const entryTracks = entry.trackCount ?? 0;
    const existingTracks = existing.trackCount ?? 0;
    const existingYear = parseFourDigitYear(existing.releaseDate) ?? 9999;
    const candYear = entryYear ?? 9999;
    if (entryTracks > existingTracks || (entryTracks === existingTracks && candYear < existingYear)) {
      dedupedBackfill.set(dedupKey, entry);
    }
  }

  // Step C: Adaptive < 6 LP density gate + explicit \bdemo\b >= 3 track safeguard
  const coreLpCandidates: CachedArtistCatalogEntry[] = [];
  const epOrDemoCandidates: CachedArtistCatalogEntry[] = [];

  for (const entry of dedupedBackfill.values()) {
    const trackCount = entry.trackCount ?? 0;
    const isExplicitEp = EXPLICIT_EP_RE.test(entry.rawName);
    const isExplicitDemo = EXPLICIT_DEMO_RE.test(entry.rawName);

    if (trackCount >= 7 && !isExplicitEp && !isExplicitDemo) {
      if (spine.length >= ADAPTIVE_LP_THRESHOLD && trackCount >= ARCHIVAL_BOX_MIN_TRACKS) {
        continue;
      }
      coreLpCandidates.push(entry);
    } else if (trackCount >= 4 || (isExplicitDemo && trackCount >= 3)) {
      epOrDemoCandidates.push(entry);
    }
  }

  const toEnrichedBackfill = (entry: CachedArtistCatalogEntry): EnrichedDiscographyItem => {
    const yr = parseFourDigitYear(entry.releaseDate);
    const artworkUrl100 = upgradeItunesArtworkUrl(entry.artworkUrl100, 100);
    return {
      albumName: cleanAlbumDisplayTitle(entry.rawName) || entry.rawName,
      releaseYear: yr !== null ? String(yr) : '',
      itunesCollectionId: entry.collectionId,
      ...(artworkUrl100 ? { artworkUrl100 } : {}),
      isBackfilled: true,
    };
  };

  const merged: EnrichedDiscographyItem[] = [
    ...enrichedSpine,
    ...coreLpCandidates.map(toEnrichedBackfill),
  ];

  const coreStudioCount = spine.length + coreLpCandidates.length;
  if (coreStudioCount < ADAPTIVE_LP_THRESHOLD && epOrDemoCandidates.length > 0) {
    epOrDemoCandidates.sort((a, b) => {
      const aYr = parseFourDigitYear(a.releaseDate) ?? 9999;
      const bYr = parseFourDigitYear(b.releaseDate) ?? 9999;
      if (aYr !== bYr) return aYr - bYr;
      return (cleanAlbumDisplayTitle(a.rawName) || a.rawName).localeCompare(
        cleanAlbumDisplayTitle(b.rawName) || b.rawName
      );
    });
    for (const ep of epOrDemoCandidates.slice(0, MAX_BACKFILL_EPS)) {
      merged.push(toEnrichedBackfill(ep));
    }
  }

  // Step D: Strictly oldest-first chronological sort
  return sortDiscographyChronologically(merged);
}

/**
 * Fetches verified catalog entries (reusing `artistAlbumCatalogCache`) and returns
 * the unified chronologically sorted `Selected Works` list with sleeve thumbnails.
 */
export async function fetchEnrichedDiscographyForArtist(params: {
  itunesArtistId?: number | null;
  countryIso?: string | null;
  artistName?: string;
  founded?: string | null;
  discography?: Array<{
    albumName: string;
    releaseYear?: string;
    itunesCollectionId?: number;
    previewUrl?: string | null;
    isEssential?: boolean;
  }>;
  signal?: AbortSignal;
}): Promise<EnrichedDiscographyItem[]> {
  const catalogEntries = await loadVerifiedArtistCatalogEntries({
    itunesArtistId: params.itunesArtistId,
    countryIso: params.countryIso,
    signal: params.signal,
  });
  return buildUnifiedDiscographyWithCatalog({
    discography: params.discography,
    catalogEntries,
    artistName: params.artistName,
    founded: params.founded,
  });
}

const normalizeArtworkDedupKey = (url?: string | null): string => {
  if (!url || typeof url !== 'string') return '';
  return url
    .trim()
    .split(/[?#]/)[0]
    .replace(/\/\d+x\d+bb[^/]*$/i, '')
    .toLowerCase();
};

const MAX_SWITCHER_COVERS = 36;

/**
 * Fetches verified cover art strictly scoped to `itunesArtistId` (homonym-proof)
 * for the Tier 3 Deep Cut 1-Tap Cover Art Switcher, sharing 1:1 curation parity
 * with `Selected Works` via `buildUnifiedDiscographyWithCatalog`.
 * Always preserves the currently active cover and falls back to clean singles
 * only for sparse artists with fewer than 2 core covers.
 */
export async function fetchVerifiedArtistAlbumsForArtworkSwitcher(params: {
  artistName?: string;
  itunesArtistId?: number | null;
  countryIso?: string | null;
  founded?: string | null;
  discography?: Array<{
    albumName: string;
    releaseYear?: string;
    itunesCollectionId?: number;
    isEssential?: boolean;
  }>;
  currentCollectionId?: number | null;
  currentImageUrl?: string | null;
  signal?: AbortSignal;
}): Promise<VerifiedArtistAlbumCover[]> {
  const chosenEntries = await loadVerifiedArtistCatalogEntries({
    itunesArtistId: params.itunesArtistId,
    countryIso: params.countryIso,
    signal: params.signal,
  });

  if (chosenEntries.length === 0) return [];

  const catalogById = new Map<number, CachedArtistCatalogEntry>();
  const validArtworkEntries: CachedArtistCatalogEntry[] = [];
  for (const entry of chosenEntries) {
    catalogById.set(entry.collectionId, entry);
    if (upgradeItunesArtworkUrl(entry.artworkUrl100, 600)) {
      validArtworkEntries.push(entry);
    }
  }

  if (validArtworkEntries.length === 0) return [];

  const foundedYear = parseFourDigitYear(params.founded);
  let postFormationEntries = validArtworkEntries;
  if (foundedYear !== null) {
    const postFormation = validArtworkEntries.filter((e) => {
      const releaseYr = parseFourDigitYear(e.releaseDate);
      return releaseYr !== null && releaseYr >= foundedYear - 1;
    });
    if (postFormation.length > 0) {
      postFormationEntries = postFormation;
    }
  }

  const discog = Array.isArray(params.discography) ? params.discography : [];
  const discogByColId = new Map<number, { isEssential?: boolean }>();
  const discogByNormTitle = new Map<string, { isEssential?: boolean }>();
  for (const item of discog) {
    if (!item) continue;
    if (typeof item.itunesCollectionId === 'number' && item.itunesCollectionId > 0) {
      discogByColId.set(item.itunesCollectionId, { isEssential: item.isEssential });
    }
    const normTitle = normalizeForAlbumMatch(item.albumName || '');
    if (normTitle) {
      const prev = discogByNormTitle.get(normTitle);
      discogByNormTitle.set(normTitle, { isEssential: Boolean(prev?.isEssential || item.isEssential) });
    }
  }

  const activeCollectionId = Number(params.currentCollectionId) > 0 ? Number(params.currentCollectionId) : null;
  const activeImageUrl = typeof params.currentImageUrl === 'string' ? params.currentImageUrl.trim() : '';
  const activeArtworkKey = normalizeArtworkDedupKey(activeImageUrl);

  const isActiveCoverMatch = (collectionId: number, artworkUrl600: string): boolean => {
    if (activeCollectionId !== null && collectionId === activeCollectionId) return true;
    const artKey = normalizeArtworkDedupKey(artworkUrl600);
    return Boolean(activeArtworkKey && artKey && artKey === activeArtworkKey);
  };

  type RankedCover = VerifiedArtistAlbumCover & { yearNum: number; artworkKey: string };

  const buildCover = (
    entry: CachedArtistCatalogEntry,
    overrides?: { cleanTitle?: string; releaseYear?: string; isEssential?: boolean; isInDiscography?: boolean }
  ): RankedCover | null => {
    const artworkUrl300 = upgradeItunesArtworkUrl(entry.artworkUrl100, 300);
    const artworkUrl600 = upgradeItunesArtworkUrl(entry.artworkUrl100, 600);
    if (!artworkUrl300 || !artworkUrl600) return null;
    const entryYearNum = parseFourDigitYear(entry.releaseDate) ?? 0;
    const overrideYearNum = parseFourDigitYear(overrides?.releaseYear) ?? 0;
    const yearNum = overrideYearNum > 0 ? overrideYearNum : entryYearNum;
    const releaseYear = yearNum > 0 ? String(yearNum) : '';
    const discogMatch = discogByColId.get(entry.collectionId) || discogByNormTitle.get(entry.normName);
    const isInDiscography = overrides?.isInDiscography ?? Boolean(discogMatch);
    const isEssential = overrides?.isEssential ?? Boolean(discogMatch?.isEssential);
    const artworkKey = normalizeArtworkDedupKey(artworkUrl600);

    return {
      collectionId: entry.collectionId,
      collectionName: entry.rawName,
      cleanTitle: overrides?.cleanTitle || cleanAlbumDisplayTitle(entry.rawName) || entry.rawName,
      releaseYear,
      artworkUrl300,
      artworkUrl600,
      ...(entry.primaryGenreName ? { primaryGenreName: entry.primaryGenreName } : {}),
      ...(entry.trackCount !== undefined ? { trackCount: entry.trackCount } : {}),
      ...(isEssential ? { isEssential: true } : {}),
      ...(isInDiscography ? { isInDiscography: true } : {}),
      yearNum,
      artworkKey,
    };
  };

  const unified = buildUnifiedDiscographyWithCatalog({
    discography: params.discography,
    catalogEntries: chosenEntries,
    artistName: params.artistName,
    founded: params.founded,
  });

  const covers: RankedCover[] = [];
  const seenCollectionIds = new Set<number>();
  const artworkKeyToIndex = new Map<string, number>();
  const seenNormNames = new Set<string>();

  const addOrReplaceCover = (cover: RankedCover, replaceSameArtworkIfActive: boolean) => {
    if (seenCollectionIds.has(cover.collectionId)) return;
    if (cover.artworkKey && artworkKeyToIndex.has(cover.artworkKey)) {
      const existingIdx = artworkKeyToIndex.get(cover.artworkKey)!;
      const existing = covers[existingIdx];
      const coverIsActive = isActiveCoverMatch(cover.collectionId, cover.artworkUrl600);
      const existingIsActive = isActiveCoverMatch(existing.collectionId, existing.artworkUrl600);
      if (replaceSameArtworkIfActive && coverIsActive && !existingIsActive) {
        seenCollectionIds.delete(existing.collectionId);
        covers[existingIdx] = cover;
        seenCollectionIds.add(cover.collectionId);
        const entry = catalogById.get(cover.collectionId);
        if (entry?.normName) seenNormNames.add(entry.normName);
      }
      return;
    }
    artworkKeyToIndex.set(cover.artworkKey, covers.length);
    covers.push(cover);
    seenCollectionIds.add(cover.collectionId);
    const entry = catalogById.get(cover.collectionId);
    if (entry?.normName) seenNormNames.add(entry.normName);
  };

  // 1. Project unified Selected Works core releases
  for (const item of unified) {
    const colId = typeof item.itunesCollectionId === 'number' && item.itunesCollectionId > 0
      ? item.itunesCollectionId
      : undefined;
    if (!colId) continue;
    const entry = catalogById.get(colId);
    if (!entry) continue;
    const built = buildCover(entry, {
      cleanTitle: item.albumName,
      releaseYear: item.releaseYear,
      isEssential: Boolean(item.isEssential),
      isInDiscography: !item.isBackfilled,
    });
    if (!built) continue;
    addOrReplaceCover(built, true);
  }

  // 2. Safeguard 1: Always preserve the currently active cover so the ACTIVE badge never vanishes
  const hasActiveCover = covers.some((c) => isActiveCoverMatch(c.collectionId, c.artworkUrl600));
  if (!hasActiveCover && (activeCollectionId !== null || activeArtworkKey)) {
    const activeEntry =
      (activeCollectionId !== null ? catalogById.get(activeCollectionId) : undefined) ||
      validArtworkEntries.find((e) => {
        const art600 = upgradeItunesArtworkUrl(e.artworkUrl100, 600);
        return Boolean(activeArtworkKey && normalizeArtworkDedupKey(art600) === activeArtworkKey);
      });
    if (activeEntry) {
      const builtActive = buildCover(activeEntry);
      if (builtActive) {
        addOrReplaceCover(builtActive, true);
      }
    }
  }

  // 3. Safeguard 2: Sparse / single-only artist fallback (< 2 core covers) -> allow clean singles
  if (covers.length < 2 && !isCatalogArtistMismatchedForTarget(chosenEntries, params.artistName, covers.length)) {
    for (const entry of postFormationEntries) {
      if (seenCollectionIds.has(entry.collectionId)) continue;
      if (seenNormNames.has(entry.normName)) continue;
      if (isNonMusicalAppleGenre(entry.primaryGenreName)) continue;
      if (DISCOGRAPHY_BACKFILL_EXCLUDE_RE.test(entry.rawName)) continue;
      const built = buildCover(entry);
      if (!built) continue;
      addOrReplaceCover(built, false);
    }
  }

  covers.sort((a, b) => {
    const aHasYear = a.yearNum > 0 ? 0 : 1;
    const bHasYear = b.yearNum > 0 ? 0 : 1;
    if (aHasYear !== bHasYear) return aHasYear - bHasYear;
    if (a.yearNum !== b.yearNum) return a.yearNum - b.yearNum;
    return a.cleanTitle.localeCompare(b.cleanTitle);
  });

  return covers.slice(0, MAX_SWITCHER_COVERS).map(({ yearNum: _yn, artworkKey: _ak, ...pub }) => pub);
}

/**
 * Resolves an instant 30-second audio preview for an artist via verified iTunes Artist ID.
 * Returns null immediately if itunesArtistId is missing (e.g. for record labels or unverified underground bands).
 */
export async function resolveArtistAudioPreview(
  itunesArtistId?: number | null,
  signal?: AbortSignal,
  countryIso?: string | null,
  forceRefresh: boolean = false
): Promise<AudioPreviewResult | null> {
  const numericId = Number(itunesArtistId);
  if (!numericId || isNaN(numericId) || numericId <= 0) {
    return null;
  }

  if (forceRefresh) {
    previewMemoryCache.delete(numericId);
    inFlightRequests.delete(numericId);
  } else if (previewMemoryCache.has(numericId)) {
    return previewMemoryCache.get(numericId) ?? null;
  }

  if (inFlightRequests.has(numericId)) {
    return inFlightRequests.get(numericId)!;
  }

  const normIso = normalizeIsoCode(countryIso);
  const storefrontsToTry: Array<string | undefined> =
    normIso && normIso !== 'us' ? [normIso.toUpperCase(), undefined] : [undefined];

  const fetchPromise = (async (): Promise<AudioPreviewResult | null> => {
    try {
      let anySucceededWithoutTrack = false;
      let hadTransientError = false;

      for (const storefront of storefrontsToTry) {
        if (signal?.aborted) return null;
        const countryParam = storefront ? `&country=${encodeURIComponent(storefront)}` : '';
        const lookupUrl = `https://itunes.apple.com/lookup?id=${numericId}&entity=song&limit=1${countryParam}`;
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 3500);

        try {
          const res = await fetch(lookupUrl, {
            signal: signal ? AbortSignal.any([signal, controller.signal]) : controller.signal,
          });

          if (res.ok) {
            anySucceededWithoutTrack = true;
            const data = await res.json();
            const track = (data.results || []).find(
              (r: any) => r.wrapperType === 'track' && r.kind === 'song' && r.previewUrl
            );
            if (track && track.previewUrl) {
              const result: AudioPreviewResult = {
                previewUrl: track.previewUrl,
                previewTrackName: track.trackName || 'Preview',
                collectionName: track.collectionName,
                itunesArtistId: numericId,
                ...(Number(track.collectionId) > 0 ? { itunesCollectionId: Number(track.collectionId) } : {}),
                trackViewUrl: track.trackViewUrl,
              };
              previewMemoryCache.set(numericId, result);
              notifyPreviewCacheSubscribers();
              return result;
            }
          } else {
            hadTransientError = true;
          }
        } catch (innerErr: any) {
          if (innerErr?.name === 'AbortError' || signal?.aborted) {
            return null;
          }
          hadTransientError = true;
        } finally {
          clearTimeout(timeout);
        }
      }

      if (anySucceededWithoutTrack && !hadTransientError && !signal?.aborted) {
        // Verified empty response across attempted storefronts
        previewMemoryCache.set(numericId, null);
        notifyPreviewCacheSubscribers();
      }
      return null;
    } catch (err: any) {
      if (err.name !== 'AbortError') {
        console.warn(`[iTunes Preview] Error looking up artist ID ${numericId}:`, err.message || err);
      }
      return null;
    } finally {
      inFlightRequests.delete(numericId);
    }
  })();

  inFlightRequests.set(numericId, fetchPromise);
  return fetchPromise;
}

/**
 * Manually prime the preview cache (e.g. when hydrated from detailsCache).
 */
export function primePreviewCache(
  itunesArtistId: number,
  preview: AudioPreviewResult
): void {
  const numericId = Number(itunesArtistId);
  if (numericId > 0) {
    previewMemoryCache.set(numericId, preview);
    notifyPreviewCacheSubscribers();
  }
}

/**
 * Synchronous peek into `previewMemoryCache` for an artist-level preview.
 * Returns `undefined` when uncached, `null` when confirmed unavailable, or the cached result.
 */
export function getCachedArtistAudioPreview(
  itunesArtistId?: number | null
): AudioPreviewResult | null | undefined {
  const numericId = Number(itunesArtistId);
  if (!numericId || isNaN(numericId) || numericId <= 0) {
    return undefined;
  }
  return previewMemoryCache.has(numericId) ? previewMemoryCache.get(numericId) ?? null : undefined;
}

/**
 * Returns true strictly when a prior HTTP 200 lookup confirmed that this artist has no playable preview.
 */
export function isArtistPreviewConfirmedUnavailable(itunesArtistId?: number | null): boolean {
  const numericId = Number(itunesArtistId);
  if (!numericId || isNaN(numericId) || numericId <= 0) {
    return false;
  }
  return previewMemoryCache.has(numericId) && previewMemoryCache.get(numericId) === null;
}

/**
 * Strictly on-click JIT 30-second audio preview resolver for an Essential Listening album (V45.17).
 *
 * Path 1 (Exact): Uses `lookup?id=${itunesCollectionId}&entity=song&limit=5` when stamped by Rule 38.
 * Path 2 (Legacy fallback): Queries `search?entity=song&limit=15` with strict artistId + normalized
 * collectionName matching, then lazily consults the session-cached per-artist `entity=album` catalog
 * when `itunesArtistId > 0` to locate the exact `collectionId`.
 *
 * Negative-caches `null` ONLY on confirmed HTTP 200 responses with 0 playable tracks (never on 403/429/timeout/abort).
 */
export async function resolveAlbumAudioPreview(
  params: ResolveAlbumAudioPreviewParams
): Promise<AudioPreviewResult | null> {
  const {
    nodeId,
    artistName,
    albumName,
    itunesArtistId,
    itunesCollectionId,
    signal,
    countryIso,
    forceRefresh = false,
  } = params;

  const cleanAlbum = (albumName || '').trim();
  const cleanArtist = (artistName || '').trim();
  const numericCollectionId = Number(itunesCollectionId);
  const hasCollectionId = numericCollectionId > 0 && !isNaN(numericCollectionId);
  const numericArtistId = Number(itunesArtistId);
  const hasArtistId = numericArtistId > 0 && !isNaN(numericArtistId);

  if (!hasCollectionId && (!cleanAlbum || !cleanArtist)) {
    return null;
  }

  const cacheKey = buildAlbumPreviewCacheKey({
    nodeId,
    artistName: cleanArtist,
    albumName: cleanAlbum,
    itunesCollectionId: hasCollectionId ? numericCollectionId : undefined,
    countryIso,
  });

  if (forceRefresh) {
    albumPreviewCache.delete(cacheKey);
    albumInFlightRequests.delete(cacheKey);
  } else if (albumPreviewCache.has(cacheKey)) {
    return albumPreviewCache.get(cacheKey) ?? null;
  }

  if (albumInFlightRequests.has(cacheKey)) {
    return albumInFlightRequests.get(cacheKey)!;
  }

  const normIso = normalizeIsoCode(countryIso);
  const storefrontsToTry: Array<string | undefined> =
    normIso && normIso !== 'us' ? [normIso.toUpperCase(), undefined] : [undefined];
  const normArtistTarget = normalizeArtistForMatch(cleanArtist);

  const buildTrackResult = (
    track: any,
    fallbackCollectionId?: number,
    collectionArtistId?: number
  ): AudioPreviewResult => {
    const ownerArtistId =
      hasArtistId
        ? numericArtistId
        : (collectionArtistId && collectionArtistId > 0 ? collectionArtistId : 0);
    const resolvedArtistId = ownerArtistId > 0 ? ownerArtistId : (Number(track.artistId) || 0);
    const resolvedCollectionId = Number(track.collectionId) || fallbackCollectionId;
    return {
      previewUrl: track.previewUrl,
      previewTrackName: track.trackName || cleanAlbum || 'Preview',
      collectionName: track.collectionName || cleanAlbum,
      itunesArtistId: resolvedArtistId,
      ...(resolvedCollectionId && resolvedCollectionId > 0 ? { itunesCollectionId: resolvedCollectionId } : {}),
      trackViewUrl: track.trackViewUrl,
    };
  };

  const lookupByCollectionId = async (
    colId: number,
    storefront: string | undefined
  ): Promise<{ result: AudioPreviewResult | null; ok: boolean; aborted: boolean }> => {
    const countryParam = storefront ? `&country=${encodeURIComponent(storefront)}` : '';
    const lookupUrl = `https://itunes.apple.com/lookup?id=${colId}&entity=song&limit=5${countryParam}`;
    const res = await fetchItunesJson(lookupUrl, signal, 3500);
    if (!res.ok || !res.data) {
      return { result: null, ok: false, aborted: res.aborted };
    }
    const results = Array.isArray(res.data.results) ? res.data.results : [];
    const collectionRow = results.find((r: any) => r?.wrapperType === 'collection');
    const collectionArtistId = Number(collectionRow?.artistId) || 0;
    const playableTracks = results.filter(
      (r: any) => r?.wrapperType === 'track' && r?.kind === 'song' && typeof r?.previewUrl === 'string' && r.previewUrl.length > 0
    );
    const preferredArtistId = hasArtistId ? numericArtistId : collectionArtistId;
    const track =
      (preferredArtistId > 0
        ? playableTracks.find((r: any) => Number(r.artistId) === preferredArtistId)
        : undefined) || playableTracks[0];
    if (track) {
      return { result: buildTrackResult(track, colId, collectionArtistId), ok: true, aborted: false };
    }
    return { result: null, ok: true, aborted: false };
  };

  const fetchPromise = (async (): Promise<AudioPreviewResult | null> => {
    try {
      let anySucceededWithoutTrack = false;
      let hadTransientError = false;

      // Path 1: Exact collectionId lookup
      if (hasCollectionId) {
        for (const storefront of storefrontsToTry) {
          if (signal?.aborted) return null;
          const lookup = await lookupByCollectionId(numericCollectionId, storefront);
          if (lookup.aborted) return null;
          if (lookup.result) {
            albumPreviewCache.set(cacheKey, lookup.result);
            notifyPreviewCacheSubscribers();
            return lookup.result;
          }
          if (lookup.ok) {
            anySucceededWithoutTrack = true;
          } else {
            hadTransientError = true;
          }
        }

        if (anySucceededWithoutTrack && !hadTransientError && !signal?.aborted) {
          albumPreviewCache.set(cacheKey, null);
          notifyPreviewCacheSubscribers();
        }
        return null;
      }

      // Path 2A: Legacy fallback direct search with strict artistId + normalized collectionName verification
      const albumTitleCandidates = /\s+\/\s+/.test(cleanAlbum)
        ? Array.from(
            new Set([
              cleanAlbum,
              ...cleanAlbum
                .split(/\s+\/\s+/)
                .map((s) => s.trim())
                .filter((s) => s.length >= 2),
            ])
          )
        : [cleanAlbum];
      const primaryQueryAlbum =
        /\s+\/\s+/.test(cleanAlbum) && albumTitleCandidates.length > 1
          ? albumTitleCandidates[1]
          : cleanAlbum;
      const term = encodeURIComponent(`${cleanArtist} ${primaryQueryAlbum}`);
      for (const storefront of storefrontsToTry) {
        if (signal?.aborted) return null;
        const countryParam = storefront ? `&country=${encodeURIComponent(storefront)}` : '';
        const searchUrl = `https://itunes.apple.com/search?term=${term}&entity=song&limit=15${countryParam}`;
        const res = await fetchItunesJson(searchUrl, signal, 3500);
        if (res.aborted) return null;
        if (res.ok && res.data) {
          anySucceededWithoutTrack = true;
          const matchedTrack = (res.data.results || []).find((r: any) => {
            if (!r || r.wrapperType !== 'track' || r.kind !== 'song' || !r.previewUrl) return false;
            const artistMatches = hasArtistId
              ? Number(r.artistId) === numericArtistId
              : normalizeArtistForMatch(String(r.artistName || '')) === normArtistTarget;
            if (!artistMatches) return false;
            const colName = String(r.collectionName || '');
            const trkName = String(r.trackName || '');
            return albumTitleCandidates.some(
              (cand) => doesCollectionTitleMatch(colName, cand) || (/\s+\/\s+/.test(cleanAlbum) && doesCollectionTitleMatch(trkName, cand))
            );
          });
          if (matchedTrack) {
            const result = buildTrackResult(matchedTrack);
            albumPreviewCache.set(cacheKey, result);
            notifyPreviewCacheSubscribers();
            return result;
          }
        } else {
          hadTransientError = true;
        }
      }

      // Path 2B: Lazy session-cached per-artist entity=album catalog lookup when itunesArtistId > 0
      if (hasArtistId) {
        const normAlbumTarget = normalizeForAlbumMatch(cleanAlbum);
        for (const storefront of storefrontsToTry) {
          if (signal?.aborted) return null;
          const catalog = await fetchArtistAlbumCatalog(numericArtistId, storefront, signal);
          if (catalog.aborted) return null;
          if (!catalog.ok || !catalog.entries) {
            hadTransientError = true;
            continue;
          }
          anySucceededWithoutTrack = true;
          const matchedEntry =
            catalog.entries.find((e) => e.normName === normAlbumTarget) ||
            catalog.entries.find((e) =>
              albumTitleCandidates.some((cand) => doesCollectionTitleMatch(e.rawName, cand))
            );

          if (matchedEntry) {
            const lookup = await lookupByCollectionId(matchedEntry.collectionId, storefront);
            if (lookup.aborted) return null;
            if (lookup.result) {
              albumPreviewCache.set(cacheKey, lookup.result);
              notifyPreviewCacheSubscribers();
              return lookup.result;
            }
            if (!lookup.ok) {
              hadTransientError = true;
            }
          }
        }
      }

      if (anySucceededWithoutTrack && !hadTransientError && !signal?.aborted) {
        albumPreviewCache.set(cacheKey, null);
        notifyPreviewCacheSubscribers();
      }
      return null;
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        console.warn(`[iTunes Album Preview] Error looking up "${cleanArtist} - ${cleanAlbum}":`, err?.message || err);
      }
      return null;
    } finally {
      albumInFlightRequests.delete(cacheKey);
    }
  })();

  albumInFlightRequests.set(cacheKey, fetchPromise);
  return fetchPromise;
}

/**
 * Synchronous peek into `albumPreviewCache` for a specific album/collection.
 * Returns `undefined` when uncached, `null` when confirmed unavailable, or the cached result.
 */
export function getCachedAlbumAudioPreview(params: {
  nodeId?: string;
  artistName: string;
  albumName: string;
  itunesCollectionId?: number | null;
  countryIso?: string | null;
}): AudioPreviewResult | null | undefined {
  const cacheKey = buildAlbumPreviewCacheKey(params);
  return albumPreviewCache.has(cacheKey) ? albumPreviewCache.get(cacheKey) ?? null : undefined;
}

/**
 * Returns true strictly when a prior HTTP 200 lookup confirmed that this album has no playable preview.
 * Returns false for uncached albums or transient network / HTTP 403 / 429 failures.
 */
export function isAlbumPreviewConfirmedUnavailable(params: {
  nodeId?: string;
  artistName: string;
  albumName: string;
  itunesCollectionId?: number | null;
  countryIso?: string | null;
}): boolean {
  const cacheKey = buildAlbumPreviewCacheKey(params);
  return albumPreviewCache.has(cacheKey) && albumPreviewCache.get(cacheKey) === null;
}

/**
 * Returns true strictly when every available anchor for a Hero/Map Snippet target
 * (`heroCollectionId` and `itunesArtistId`) has been confirmed unavailable via HTTP 200.
 */
export function isHeroPreviewConfirmedUnavailable(params: {
  nodeId?: string;
  artistName?: string;
  heroCollectionId?: number | null;
  heroAlbumName?: string | null;
  itunesArtistId?: number | null;
  countryIso?: string | null;
}): boolean {
  const numericHeroColId = Number(params.heroCollectionId);
  const hasCol = numericHeroColId > 0 && !isNaN(numericHeroColId);
  const numericArtistId = Number(params.itunesArtistId);
  const hasArtist = numericArtistId > 0 && !isNaN(numericArtistId);
  if (!hasCol && !hasArtist) {
    return false;
  }
  const colUnavailable = hasCol
    ? isAlbumPreviewConfirmedUnavailable({
        nodeId: params.nodeId,
        artistName: params.artistName || '',
        albumName: params.heroAlbumName || '',
        itunesCollectionId: numericHeroColId,
        countryIso: params.countryIso,
      })
    : true;
  const artistUnavailable = hasArtist
    ? isArtistPreviewConfirmedUnavailable(numericArtistId)
    : true;
  return colUnavailable && artistUnavailable;
}

/**
 * Test helper to reset in-memory preview caches between isolated storefront unit tests.
 */
export function clearPreviewMemoryCacheForTests(): void {
  previewMemoryCache.clear();
  inFlightRequests.clear();
  albumPreviewCache.clear();
  albumInFlightRequests.clear();
  artistAlbumCatalogCache.clear();
  artistAlbumCatalogInFlight.clear();
  artistCatalogSubscribers.clear();
  previewCacheSubscribers.clear();
  while (catalogQueue.length > 0) {
    const item = catalogQueue.shift();
    item?.cancel();
  }
  catalogActiveCount = 0;
  catalogLastDispatchMs = 0;
  catalogPrewarmCircuitOpen = false;
  const storage = getSafeLocalStorage();
  if (storage) {
    try {
      storage.removeItem(ARTIST_CATALOG_STORAGE_KEY);
    } catch {
      // Ignore storage cleanup errors
    }
  }
}

/**
 * Test helper to simulate a page reload by clearing only the in-memory artist catalog map
 * while preserving persisted `localStorage` entries.
 */
export function clearArtistCatalogMemoryOnlyForTests(): void {
  artistAlbumCatalogCache.clear();
  artistAlbumCatalogInFlight.clear();
}
