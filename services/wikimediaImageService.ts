/**
 * Backend-free, $0.00 Wikimedia Commons & Wikipedia free-license photo lookup
 * for the Zine Editorial Image Picker.
 *
 * Uses direct browser CORS (`origin=*`) with zero custom request headers
 * (zero CORS preflight) and always persists exact MediaWiki `thumburl` values
 * returned by the API (never hand-rewriting thumbnail widths).
 *
 * Tier 1 Immutability: Candidates returned here are strictly for Tier 3 Zine
 * editorial image slots (`overarchingZineImages` / `scene.zineImages`).
 * They must never be written to `/artists`, `/labels`, `detailsCache`, or
 * `seedImageUrls`.
 */
import { validateZineImageUrl } from '../shared/multiSceneUtils';

export interface WikimediaPhotoCandidate {
  url: string;
  thumbUrl: string;
  title: string;
  width: number;
  height: number;
  attribution?: string;
  credit?: string;
  license?: string;
  source: 'wikipedia' | 'commons';
}

const MAX_WIKIMEDIA_CANDIDATES = 5;
const MIN_PHOTO_WIDTH = 500;
const MIN_PHOTO_HEIGHT = 300;
const MIN_ASPECT_RATIO = 0.75;
const MAX_ASPECT_RATIO = 2.6;
const TARGET_LANDSCAPE_RATIO = 1.6;
const FETCH_TIMEOUT_MS = 5000;
const AUTO_SEED_MIN_WIDTH = 600;
const AUTO_SEED_MIN_HEIGHT = 300;
const AUTO_SEED_MIN_LANDSCAPE_RATIO = 1.15;
const AUTO_SEED_MAX_LANDSCAPE_RATIO = 2.2;
const DISALLOWED_WIKIDATA_P31_IDS = new Set([
  'Q4167410', // Wikimedia disambiguation page
  'Q482994',  // Album
  'Q134556',  // Single
  'Q7302866', // Musical work / composition
  'Q105543609', // Release
]);

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/webp', 'image/png']);
const DISALLOWED_EXT_RE = /\.(svg|gif|tiff?|ogv|webm|pdf|djvu|ogg|mp3|wav|flac|mid|midi)(?:[?#]|$)/i;
const DENYLIST_META_RE =
  /\b(logo|wordmark|icon|flag|map|locator|coat[_ -]of[_ -]arms|signature|autograph|stub|symbol|diagram|chart|timeline|poster|flyer|ticket|vinyl|cover|sleeve|album[_ -]art|commons-logo|wikiquote|ambox|question[_ -]book|crystal[_ -]clear)\b/i;
const EDITORIAL_LIVE_RE =
  /\b(live|concert|festival|performing|stage|band|musician|guitar|vocals|vocalist|singer|drummer|bassist|studio|tour|press|show|gig)\b/i;
const P373_MEMORABILIA_DENYLIST_RE =
  /\b(cassette|tape|cd|disc|compact[_ -]disc|shirt|t-shirt|camisa|merch|merchandise|guitar|amp|amplifier|pedal|pedalboard|drumkit|setlist|tree|statue|plaque|grave|tombstone|building|house|street|sign|collage|montage|composite|newspaper|book|magazine|jacket|single)\b/i;
const P373_LIVE_PERF_RE =
  /\b(live|concert|festival|performing|onstage|on\s+stage|stage|tour|arena|stadium|gig|show)\b/i;
const PUBLIC_DOMAIN_OR_CC0_RE = /\b(?:cc0|public\s+domain)\b|^pd(?:-[a-z0-9-]+)?$/i;

interface VerifiedWikidataPhotoResult {
  photo: WikimediaPhotoCandidate | null;
  transientError: boolean;
}

const photoSearchCache = new Map<string, WikimediaPhotoCandidate[]>();
const photoSearchInFlight = new Map<string, Promise<WikimediaPhotoCandidate[]>>();
const wikidataP2850PhotoCache = new Map<string, WikimediaPhotoCandidate | null>();
const wikidataP2850InFlight = new Map<string, Promise<VerifiedWikidataPhotoResult>>();

/**
 * Strips HTML tags, decodes common entities, replaces em-dashes, and collapses whitespace.
 */
export function stripHtmlToPlainText(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\u2014/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

const normalizeTokens = (raw: string): string[] =>
  (raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && t !== 'the' && t !== 'and');

const getFilenameDedupKey = (title: string, url: string): string => {
  const cleanTitle = (title || '').replace(/^file:/i, '').trim().toLowerCase();
  if (cleanTitle) {
    return cleanTitle.replace(/[_ ]+/g, ' ');
  }
  try {
    const pathname = new URL(url).pathname;
    const base = pathname.split('/').pop() || pathname;
    return decodeURIComponent(base).replace(/^\d+px-/i, '').replace(/[_ ]+/g, ' ').toLowerCase();
  } catch {
    return url.toLowerCase();
  }
};

const cleanDisplayTitle = (rawTitle: string): string => {
  const withoutPrefix = (rawTitle || '').replace(/^File:/i, '').replace(/\.[a-z0-9]+$/i, '');
  return withoutPrefix.replace(/_/g, ' ').replace(/\u2014/g, '-').replace(/\s+/g, ' ').trim();
};

const sanitizeWikimediaAuthor = (artistRaw?: string): string => {
  let clean = stripHtmlToPlainText(artistRaw || '');
  if (!clean) return '';
  let prev = '';
  while (clean !== prev) {
    prev = clean;
    clean = clean
      .replace(/^the\s+original\s+uploader\s+was\s+/i, '')
      .replace(/^original\s+uploader\s+was\s+/i, '')
      .replace(/^user\s*:\s*/i, '')
      .replace(/^photo(?:graph)?\s+by\s+/i, '')
      .replace(/^by\s+/i, '')
      .replace(/\s+at\s+(?:[a-z]+\s+)?wikipedia\.?\s*$/i, '')
      .replace(/\s+(?:on|from)\s+wikimedia\s+commons\.?\s*$/i, '')
      .replace(/\s*\([^)]*(?:wikimedia|wikipedia)[^)]*\)\s*$/i, '')
      .replace(/[\s.,;:]+$/, '')
      .replace(/\u2014/g, '-')
      .replace(/\s+/g, ' ')
      .trim();
  }
  if (/^(?:unknown(?:\s+author)?|anonymous|none|n\/a)$/i.test(clean)) {
    return '';
  }
  return clean;
};

/**
 * Formats a compact, sanitized micro-credit for Wikimedia Commons images
 * (e.g. "Angular · CC BY 2.0"). Returns undefined for Public Domain / CC0 photos.
 */
export function formatWikimediaCredit(artistRaw?: string, licenseRaw?: string): string | undefined {
  const cleanLicense = stripHtmlToPlainText(licenseRaw || '').replace(/\u2014/g, '-').slice(0, 40);
  if (cleanLicense && PUBLIC_DOMAIN_OR_CC0_RE.test(cleanLicense)) {
    return undefined;
  }
  const cleanAuthor = sanitizeWikimediaAuthor(artistRaw).slice(0, 70);
  if (cleanAuthor && cleanLicense) {
    return `${cleanAuthor} · ${cleanLicense}`;
  }
  if (cleanLicense) {
    return cleanLicense;
  }
  if (cleanAuthor) {
    return cleanAuthor;
  }
  return undefined;
}

const formatAttribution = (artistRaw?: string, licenseRaw?: string): { attribution?: string; credit?: string; license?: string } => {
  const cleanArtist = sanitizeWikimediaAuthor(artistRaw).slice(0, 80);
  const cleanLicense = stripHtmlToPlainText(licenseRaw || '').slice(0, 40);
  const credit = formatWikimediaCredit(artistRaw, licenseRaw);
  if (cleanArtist && cleanLicense) {
    return {
      attribution: `${cleanArtist} (${cleanLicense})`,
      ...(credit ? { credit } : {}),
      license: cleanLicense,
    };
  }
  if (cleanArtist) {
    return {
      attribution: cleanArtist,
      ...(credit ? { credit } : {}),
    };
  }
  if (cleanLicense) {
    return {
      attribution: cleanLicense,
      ...(credit ? { credit } : {}),
      license: cleanLicense,
    };
  }
  return {};
};

const doesWikipediaTitleMatchArtist = (pageTitle: string, artistName: string): boolean => {
  const pageTokens = normalizeTokens(pageTitle);
  const artistTokens = normalizeTokens(artistName);
  if (artistTokens.length === 0 || pageTokens.length === 0) return false;
  const pageText = pageTokens.join(' ');
  const artistText = artistTokens.join(' ');
  if (pageText === artistText || pageText.includes(artistText)) return true;
  const matchedCount = artistTokens.filter((t) => pageTokens.includes(t)).length;
  return matchedCount === artistTokens.length;
};

/**
 * Strict relevance gate for Wikimedia Commons candidates:
 * Requires the filename/display title or clean description (not broad categories alone)
 * to match the artist's normalized name phrase or all normalized artist tokens as whole words.
 */
export function doesCommonsCandidateMatchArtist(
  meta: { title?: string; description?: string },
  artistName: string
): boolean {
  const titleText = cleanDisplayTitle(meta.title || '');
  const descText = stripHtmlToPlainText(meta.description || '');
  const combinedRaw = `${titleText} ${descText}`.trim();
  if (!combinedRaw) return false;

  const combinedNormalized = combinedRaw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!combinedNormalized) return false;

  const artistTokens = normalizeTokens(artistName);
  if (artistTokens.length === 0) {
    const fallbackAlphaNum = (artistName || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!fallbackAlphaNum) return false;
    const words = combinedNormalized.split(' ');
    return words.includes(fallbackAlphaNum);
  }

  const artistPhrase = artistTokens.join(' ');
  const paddedCombined = ` ${combinedNormalized} `;
  if (paddedCombined.includes(` ${artistPhrase} `)) return true;

  const wordSet = new Set(combinedNormalized.split(' '));
  return artistTokens.every((token) => wordSet.has(token));
}

/**
 * Evaluates whether a Wikimedia photo meets MIME, resolution, aspect-ratio,
 * and anti-logo/icon editorial quality requirements.
 */
export function isQualifyingWikimediaPhoto(meta: {
  url?: string;
  width?: number;
  height?: number;
  mime?: string;
  title?: string;
  categories?: string;
  description?: string;
}): boolean {
  const validUrl = validateZineImageUrl(meta.url);
  if (!validUrl) return false;

  if (DISALLOWED_EXT_RE.test(validUrl)) return false;
  if (meta.title && DISALLOWED_EXT_RE.test(meta.title)) return false;

  if (meta.mime) {
    const lowerMime = meta.mime.toLowerCase().trim();
    if (!ALLOWED_MIME_TYPES.has(lowerMime)) return false;
  }

  const width = Number(meta.width) || 0;
  const height = Number(meta.height) || 0;
  if (width < MIN_PHOTO_WIDTH || height < MIN_PHOTO_HEIGHT) return false;

  const ratio = width / height;
  if (!Number.isFinite(ratio) || ratio < MIN_ASPECT_RATIO || ratio > MAX_ASPECT_RATIO) {
    return false;
  }

  const combinedText = `${meta.title || ''} ${meta.categories || ''}`;
  if (DENYLIST_META_RE.test(combinedText)) return false;

  return true;
}

/**
 * Ranks qualifying candidates, strongly favoring landscape photos near 16:10
 * that match the artist name and show live/editorial context.
 */
export function scoreWikimediaPhotoCandidate(
  meta: {
    width: number;
    height: number;
    title: string;
    categories?: string;
    description?: string;
    source: 'wikipedia' | 'commons';
  },
  artistName: string
): number {
  const width = Number(meta.width) || 0;
  const height = Number(meta.height) || 1;
  const ratio = width / height;

  let score = 0;

  if (ratio >= 1.15 && ratio <= 2.2) {
    score += 40 + Math.max(0, 20 - Math.abs(ratio - TARGET_LANDSCAPE_RATIO) * 20);
  } else if (ratio >= MIN_ASPECT_RATIO && ratio < 1.15) {
    score -= 15;
  }

  const searchable = `${meta.title || ''} ${meta.description || ''} ${meta.categories || ''}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  const artistTokens = normalizeTokens(artistName);
  if (artistTokens.length > 0) {
    const matched = artistTokens.filter((token) => searchable.includes(token)).length;
    if (matched === artistTokens.length) {
      score += 25;
    } else if (matched > 0) {
      score += Math.round((matched / artistTokens.length) * 15);
    }
  }

  if (EDITORIAL_LIVE_RE.test(searchable)) {
    score += 15;
  }

  if (meta.source === 'wikipedia' && ratio >= 1.15 && ratio <= 2.2) {
    score += 10;
  }

  return score;
}

async function fetchMediaWikiJson(url: string, signal?: AbortSignal): Promise<any | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const combinedSignal = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
    const res = await fetch(url, { signal: combinedSignal });
    if (!res.ok) return null;
    return await res.json();
  } catch (err: any) {
    if (err?.name === 'AbortError' || signal?.aborted) {
      return null;
    }
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

interface InternalScoredCandidate extends WikimediaPhotoCandidate {
  score: number;
  dedupKey: string;
}

function parseWikipediaCandidates(data: any, artistName: string): InternalScoredCandidate[] {
  const pagesObj = data?.query?.pages;
  if (!pagesObj || typeof pagesObj !== 'object') return [];
  const results: InternalScoredCandidate[] = [];

  for (const page of Object.values(pagesObj) as any[]) {
    const pageTitle = String(page?.title || '');
    if (!doesWikipediaTitleMatchArtist(pageTitle, artistName)) continue;

    const thumbUrl = validateZineImageUrl(page?.thumbnail?.source);
    const width = Number(page?.original?.width) || Number(page?.thumbnail?.width) || 0;
    const height = Number(page?.original?.height) || Number(page?.thumbnail?.height) || 0;
    const pageImageName = String(page?.pageimage || pageTitle);

    if (!thumbUrl) continue;
    if (
      !isQualifyingWikimediaPhoto({
        url: thumbUrl,
        width,
        height,
        title: pageImageName,
      })
    ) {
      continue;
    }

    const displayTitle = cleanDisplayTitle(pageImageName);
    results.push({
      url: thumbUrl,
      thumbUrl,
      title: displayTitle || artistName,
      width,
      height,
      source: 'wikipedia',
      score: scoreWikimediaPhotoCandidate(
        { width, height, title: displayTitle, source: 'wikipedia' },
        artistName
      ),
      dedupKey: getFilenameDedupKey(pageImageName, thumbUrl),
    });
  }

  return results;
}

function parseCommonsCandidates(data: any, artistName: string): InternalScoredCandidate[] {
  const pagesObj = data?.query?.pages;
  if (!pagesObj || typeof pagesObj !== 'object') return [];
  const results: InternalScoredCandidate[] = [];

  for (const page of Object.values(pagesObj) as any[]) {
    const rawTitle = String(page?.title || '');
    const info = Array.isArray(page?.imageinfo) ? page.imageinfo[0] : null;
    if (!info) continue;

    const thumbUrl = validateZineImageUrl(info.thumburl || info.url);
    const width = Number(info.width) || Number(info.thumbwidth) || 0;
    const height = Number(info.height) || Number(info.thumbheight) || 0;
    const mime = typeof info.mime === 'string' ? info.mime : undefined;
    const ext = info.extmetadata || {};
    const categories = stripHtmlToPlainText(ext.Categories?.value || '');
    const description = stripHtmlToPlainText(ext.ImageDescription?.value || '');

    if (!thumbUrl) continue;
    if (
      !isQualifyingWikimediaPhoto({
        url: thumbUrl,
        width,
        height,
        mime,
        title: rawTitle,
        categories,
        description,
      })
    ) {
      continue;
    }

    const { attribution, credit, license } = formatAttribution(
      ext.Artist?.value,
      ext.LicenseShortName?.value
    );
    const displayTitle = cleanDisplayTitle(rawTitle) || artistName;

    if (!doesCommonsCandidateMatchArtist({ title: rawTitle, description }, artistName)) {
      continue;
    }

    results.push({
      url: thumbUrl,
      thumbUrl,
      title: displayTitle,
      width,
      height,
      ...(attribution ? { attribution } : {}),
      ...(credit ? { credit } : {}),
      ...(license ? { license } : {}),
      source: 'commons',
      score: scoreWikimediaPhotoCandidate(
        { width, height, title: displayTitle, categories, description, source: 'commons' },
        artistName
      ),
      dedupKey: getFilenameDedupKey(rawTitle, thumbUrl),
    });
  }

  return results;
}

function finalizeCandidates(candidates: InternalScoredCandidate[]): WikimediaPhotoCandidate[] {
  const byKey = new Map<string, InternalScoredCandidate>();
  for (const cand of candidates) {
    const existing = byKey.get(cand.dedupKey);
    if (!existing || cand.score > existing.score) {
      byKey.set(cand.dedupKey, cand);
    }
  }

  return Array.from(byKey.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_WIKIMEDIA_CANDIDATES)
    .map(({ score: _score, dedupKey: _dedupKey, ...publicCand }) => publicCand);
}

/**
 * Queries Wikipedia free lead images and Wikimedia Commons in parallel via direct
 * browser CORS (`origin=*`), returning up to 5 ranked landscape photo candidates.
 */
export async function searchWikimediaEditorialPhotos(
  artistName: string,
  genre?: string | null,
  signal?: AbortSignal
): Promise<WikimediaPhotoCandidate[]> {
  const cleanArtist = (artistName || '').trim();
  if (!cleanArtist) return [];

  const cleanGenre = (genre || '').trim();
  const cacheKey = `${cleanArtist.toLowerCase()}::${cleanGenre.toLowerCase()}`;

  if (photoSearchCache.has(cacheKey)) {
    return photoSearchCache.get(cacheKey)!;
  }

  if (photoSearchInFlight.has(cacheKey)) {
    return photoSearchInFlight.get(cacheKey)!;
  }

  const runPromise = (async (): Promise<WikimediaPhotoCandidate[]> => {
    const wikiQuery = `${cleanArtist} band ${cleanGenre}`.replace(/\s+/g, ' ').trim();
    const commonsQuery = `"${cleanArtist}"${cleanGenre ? ` ${cleanGenre}` : ''}`.trim();

    const wikipediaUrl =
      `https://en.wikipedia.org/w/api.php?action=query&generator=search` +
      `&gsrsearch=${encodeURIComponent(wikiQuery)}&gsrlimit=3` +
      `&prop=pageimages&piprop=thumbnail|original|name&pithumbsize=800&pilicense=free` +
      `&format=json&origin=*`;

    const commonsUrl =
      `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6` +
      `&gsrlimit=18&gsrsearch=${encodeURIComponent(commonsQuery)}` +
      `&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=800` +
      `&format=json&origin=*`;

    const [wikiData, commonsData] = await Promise.all([
      fetchMediaWikiJson(wikipediaUrl, signal),
      fetchMediaWikiJson(commonsUrl, signal),
    ]);

    if (signal?.aborted) return [];

    const combined: InternalScoredCandidate[] = [
      ...parseWikipediaCandidates(wikiData, cleanArtist),
      ...parseCommonsCandidates(commonsData, cleanArtist),
    ];

    const stage1Final = finalizeCandidates(combined);
    if (stage1Final.length < 3 && !signal?.aborted) {
      const relaxedQuery = `"${cleanArtist}" (live OR concert OR band)`.trim();
      const relaxedUrl =
        `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6` +
        `&gsrlimit=15&gsrsearch=${encodeURIComponent(relaxedQuery)}` +
        `&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=800` +
        `&format=json&origin=*`;

      const relaxedData = await fetchMediaWikiJson(relaxedUrl, signal);
      if (signal?.aborted) return [];
      combined.push(...parseCommonsCandidates(relaxedData, cleanArtist));
    }

    const finalResults = finalizeCandidates(combined);
    if (!signal?.aborted && (wikiData !== null || commonsData !== null)) {
      photoSearchCache.set(cacheKey, finalResults);
    }
    return finalResults;
  })().finally(() => {
    photoSearchInFlight.delete(cacheKey);
  });

  photoSearchInFlight.set(cacheKey, runPromise);
  return runPromise;
}

/**
 * Builds a clean, editable artist-name caption for auto-seeded Zine photos (max 140 chars).
 * License attribution is persisted separately on `slot.credit`.
 */
export function formatAutoSeededZineCaption(artistName: string, _attribution?: string): string {
  const cleanArtist = stripHtmlToPlainText(artistName || '').replace(/\u2014/g, '-').trim();
  return cleanArtist.slice(0, 140);
}

const normalizeCommonsFileKey = (raw: string): string =>
  String(raw || '').replace(/^File:/i, '').replace(/_/g, ' ').trim().toLowerCase();

async function verifyCommonsP18Filenames(
  filenames: string[],
  artistName: string,
  signal?: AbortSignal
): Promise<VerifiedWikidataPhotoResult> {
  if (filenames.length === 0) {
    return { photo: null, transientError: false };
  }

  const titlesParam = filenames.map((f) => `File:${f}`).join('|');
  const commonsUrl =
    `https://commons.wikimedia.org/w/api.php?action=query` +
    `&titles=${encodeURIComponent(titlesParam)}` +
    `&redirects=1&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=800` +
    `&format=json&origin=*`;

  const commonsData = await fetchMediaWikiJson(commonsUrl, signal);
  if (signal?.aborted) {
    return { photo: null, transientError: false };
  }
  if (commonsData === null) {
    return { photo: null, transientError: true };
  }

  const pagesObj = commonsData?.query?.pages;
  if (!pagesObj || typeof pagesObj !== 'object') {
    return { photo: null, transientError: false };
  }

  const redirectMap = new Map<string, string>();
  const redirectsList = Array.isArray(commonsData?.query?.redirects) ? commonsData.query.redirects : [];
  for (const r of redirectsList) {
    const fromKey = normalizeCommonsFileKey(r?.from);
    const toKey = normalizeCommonsFileKey(r?.to);
    if (fromKey && toKey) {
      redirectMap.set(fromKey, toKey);
    }
  }

  const pagesByNormTitle = new Map<string, any>();
  for (const page of Object.values(pagesObj) as any[]) {
    const pageTitle = normalizeCommonsFileKey(page?.title);
    if (pageTitle) {
      pagesByNormTitle.set(pageTitle, page);
    }
  }

  for (const filename of filenames) {
    let normName = normalizeCommonsFileKey(filename);
    let page = pagesByNormTitle.get(normName);
    let hops = 0;
    while (!page && redirectMap.has(normName) && hops < 5) {
      normName = redirectMap.get(normName)!;
      page = pagesByNormTitle.get(normName);
      hops += 1;
    }
    if (!page) continue;

    const rawTitle = String(page?.title || `File:${filename}`);
    const info = Array.isArray(page?.imageinfo) ? page.imageinfo[0] : null;
    if (!info) continue;

    const mime = typeof info.mime === 'string' ? info.mime.toLowerCase().trim() : '';
    if (mime !== 'image/jpeg') continue;

    const width = Number(info.width) || 0;
    const height = Number(info.height) || 0;
    if (width < AUTO_SEED_MIN_WIDTH || height < AUTO_SEED_MIN_HEIGHT) continue;

    const ratio = width / height;
    if (!Number.isFinite(ratio) || ratio < AUTO_SEED_MIN_LANDSCAPE_RATIO || ratio > AUTO_SEED_MAX_LANDSCAPE_RATIO) {
      continue;
    }

    const validUrl = validateZineImageUrl(info.thumburl || info.url);
    if (!validUrl) continue;
    if (DISALLOWED_EXT_RE.test(validUrl) || DISALLOWED_EXT_RE.test(rawTitle)) continue;

    const ext = info.extmetadata || {};
    const categories = stripHtmlToPlainText(ext.Categories?.value || '');
    const description = stripHtmlToPlainText(ext.ImageDescription?.value || '');
    if (DENYLIST_META_RE.test(`${rawTitle} ${categories} ${description}`)) continue;

    const { attribution, credit, license } = formatAttribution(
      ext.Artist?.value,
      ext.LicenseShortName?.value
    );

    const winner: WikimediaPhotoCandidate = {
      url: validUrl,
      thumbUrl: validUrl,
      title: cleanDisplayTitle(rawTitle) || artistName,
      width,
      height,
      ...(attribution ? { attribution } : {}),
      ...(credit ? { credit } : {}),
      ...(license ? { license } : {}),
      source: 'commons',
    };
    return { photo: winner, transientError: false };
  }

  return { photo: null, transientError: false };
}

/**
 * Strict Gold-Lock Wikidata P2850 -> P18 (with P2850-locked sitelinks.enwiki fallback)
 * -> Commons JPEG landscape verifier for unattended one-time lazy Zine auto-seeding.
 * Never guesses by name or falls back to raw Commons text search.
 */
export async function fetchVerifiedWikidataArtistPhoto(
  artistName: string,
  itunesArtistId: number | null | undefined,
  signal?: AbortSignal,
  options?: { onTransientError?: () => void }
): Promise<WikimediaPhotoCandidate | null> {
  const numericId = Number(itunesArtistId);
  if (!Number.isInteger(numericId) || numericId <= 0) return null;

  const cacheKey = String(numericId);
  if (wikidataP2850PhotoCache.has(cacheKey)) {
    return wikidataP2850PhotoCache.get(cacheKey) ?? null;
  }
  if (wikidataP2850InFlight.has(cacheKey)) {
    const sharedRes = await wikidataP2850InFlight.get(cacheKey)!;
    if (sharedRes.transientError && !signal?.aborted) {
      options?.onTransientError?.();
    }
    return sharedRes.photo;
  }

  const runPromise = (async (): Promise<VerifiedWikidataPhotoResult> => {
    // Step A: Exact Wikidata P2850 (Apple Music / iTunes Artist ID) lookup
    const searchUrl =
      `https://www.wikidata.org/w/api.php?action=query&list=search` +
      `&srsearch=${encodeURIComponent(`haswbstatement:P2850=${numericId}`)}` +
      `&srlimit=3&format=json&origin=*`;

    const searchData = await fetchMediaWikiJson(searchUrl, signal);
    if (signal?.aborted) {
      return { photo: null, transientError: false };
    }
    if (searchData === null) {
      return { photo: null, transientError: true };
    }

    const searchHits = Array.isArray(searchData?.query?.search) ? searchData.query.search : [];
    const qids: string[] = searchHits
      .map((hit: any) => String(hit?.title || '').trim())
      .filter((title: string) => /^Q\d+$/.test(title))
      .slice(0, 3);

    if (qids.length === 0) {
      wikidataP2850PhotoCache.set(cacheKey, null);
      return { photo: null, transientError: false };
    }

    // Step B: Verify P2850 claim equality, reject disallowed P31 types, pull curated P18 filenames and enwiki sitelink
    const entitiesUrl =
      `https://www.wikidata.org/w/api.php?action=wbgetentities` +
      `&ids=${encodeURIComponent(qids.join('|'))}&props=claims|sitelinks&sitefilter=enwiki&format=json&origin=*`;

    const entitiesData = await fetchMediaWikiJson(entitiesUrl, signal);
    if (signal?.aborted) {
      return { photo: null, transientError: false };
    }
    if (entitiesData === null) {
      return { photo: null, transientError: true };
    }

    const entities = entitiesData?.entities && typeof entitiesData.entities === 'object' ? entitiesData.entities : {};
    const orderedFilenames: string[] = [];
    const seenFilenames = new Set<string>();
    let enwikiTitle = '';
    let p373Category = '';

    for (const qid of qids) {
      const entity = entities[qid];
      const claims = entity?.claims;
      if (!claims || typeof claims !== 'object') continue;

      const p2850Claims = Array.isArray(claims.P2850) ? claims.P2850 : [];
      const hasExactP2850 = p2850Claims.some(
        (stmt: any) =>
          stmt?.rank !== 'deprecated' &&
          String(stmt?.mainsnak?.datavalue?.value ?? '').trim() === String(numericId)
      );
      if (!hasExactP2850) continue;

      const p31Claims = Array.isArray(claims.P31) ? claims.P31 : [];
      const hasDisallowedType = p31Claims.some((stmt: any) => {
        if (stmt?.rank === 'deprecated') return false;
        const typeId = String(stmt?.mainsnak?.datavalue?.value?.id ?? '').trim();
        return DISALLOWED_WIKIDATA_P31_IDS.has(typeId);
      });
      if (hasDisallowedType) continue;

      if (!enwikiTitle) {
        const rawEnwikiTitle = entity?.sitelinks?.enwiki?.title;
        if (typeof rawEnwikiTitle === 'string' && rawEnwikiTitle.trim().length > 0) {
          enwikiTitle = rawEnwikiTitle.trim();
        }
      }

      if (!p373Category) {
        const p373Claims = Array.isArray(claims.P373) ? claims.P373 : [];
        const validP373 = p373Claims.filter(
          (stmt: any) =>
            stmt?.rank !== 'deprecated' &&
            typeof stmt?.mainsnak?.datavalue?.value === 'string' &&
            stmt.mainsnak.datavalue.value.trim().length > 0
        );
        validP373.sort((a: any, b: any) => {
          const aPref = a?.rank === 'preferred' ? 0 : 1;
          const bPref = b?.rank === 'preferred' ? 0 : 1;
          return aPref - bPref;
        });
        if (validP373.length > 0) {
          const rawCategory = String(validP373[0].mainsnak.datavalue.value)
            .replace(/^Category:/i, '')
            .trim();
          if (rawCategory) {
            p373Category = rawCategory;
          }
        }
      }

      const p18Claims = Array.isArray(claims.P18) ? claims.P18 : [];
      const validP18 = p18Claims.filter(
        (stmt: any) =>
          stmt?.rank !== 'deprecated' &&
          typeof stmt?.mainsnak?.datavalue?.value === 'string' &&
          stmt.mainsnak.datavalue.value.trim().length > 0
      );

      // Sort preferred rank ahead of normal rank
      validP18.sort((a: any, b: any) => {
        const aPref = a?.rank === 'preferred' ? 0 : 1;
        const bPref = b?.rank === 'preferred' ? 0 : 1;
        return aPref - bPref;
      });

      for (const stmt of validP18) {
        const rawFile = String(stmt.mainsnak.datavalue.value).trim();
        const normKey = normalizeCommonsFileKey(rawFile);
        if (!normKey || seenFilenames.has(normKey)) continue;
        seenFilenames.add(normKey);
        orderedFilenames.push(rawFile.replace(/^File:/i, ''));
        if (orderedFilenames.length >= 2) break;
      }

      if (orderedFilenames.length > 0) break;
    }

    if (orderedFilenames.length === 0 && !enwikiTitle && !p373Category) {
      wikidataP2850PhotoCache.set(cacheKey, null);
      return { photo: null, transientError: false };
    }

    // Step C: Verify each P18 candidate via Commons imageinfo (strict JPEG + landscape >= 600px + denylist)
    let hadTransientError = false;
    if (orderedFilenames.length > 0) {
      const p18Result = await verifyCommonsP18Filenames(orderedFilenames, artistName, signal);
      if (signal?.aborted) {
        return { photo: null, transientError: false };
      }
      if (p18Result.photo) {
        wikidataP2850PhotoCache.set(cacheKey, p18Result.photo);
        return { photo: p18Result.photo, transientError: false };
      }
      if (p18Result.transientError) {
        hadTransientError = true;
      }
    }

    // Step B2: P2850-locked sitelinks.enwiki free lead pageimage fallback (only when P18 is missing or fails Step C)
    if (!signal?.aborted && enwikiTitle) {
      const enwikiUrl =
        `https://en.wikipedia.org/w/api.php?action=query` +
        `&titles=${encodeURIComponent(enwikiTitle)}` +
        `&redirects=1&prop=pageimages&piprop=name&pilicense=free&format=json&origin=*`;

      const enwikiData = await fetchMediaWikiJson(enwikiUrl, signal);
      if (signal?.aborted) {
        return { photo: null, transientError: false };
      }
      if (enwikiData === null) {
        hadTransientError = true;
      } else {
        const pagesObj = enwikiData?.query?.pages;
        if (pagesObj && typeof pagesObj === 'object') {
          for (const page of Object.values(pagesObj) as any[]) {
            const rawPageImage = typeof page?.pageimage === 'string' ? page.pageimage.trim() : '';
            if (!rawPageImage) continue;
            const enwikiFilename = rawPageImage.replace(/^File:/i, '').trim();
            const enwikiNormKey = normalizeCommonsFileKey(enwikiFilename);
            if (!enwikiNormKey || seenFilenames.has(enwikiNormKey)) continue;
            seenFilenames.add(enwikiNormKey);

            const enwikiCommonsResult = await verifyCommonsP18Filenames([enwikiFilename], artistName, signal);
            if (signal?.aborted) {
              return { photo: null, transientError: false };
            }
            if (enwikiCommonsResult.photo) {
              wikidataP2850PhotoCache.set(cacheKey, enwikiCommonsResult.photo);
              return { photo: enwikiCommonsResult.photo, transientError: false };
            }
            if (enwikiCommonsResult.transientError) {
              hadTransientError = true;
            }
          }
        }
      }
    }

    // Step B3: P2850-locked P373 Commons category live-concert fallback (only when P18 and enwiki fail Step C)
    if (!signal?.aborted && p373Category) {
      const cleanP373 = p373Category.replace(/"/g, ' ').replace(/\s+/g, ' ').trim();
      const cleanArtist = (artistName || '').replace(/"/g, ' ').replace(/\s+/g, ' ').trim();
      if (cleanP373 && cleanArtist) {
        const p373Query = `deepcat:"${cleanP373}" "${cleanArtist}" (live OR concert OR festival OR performing OR stage)`;
        const p373Url =
          `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6` +
          `&gsrlimit=12&gsrsearch=${encodeURIComponent(p373Query)}` +
          `&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=800` +
          `&format=json&origin=*`;

        const p373Data = await fetchMediaWikiJson(p373Url, signal);
        if (signal?.aborted) {
          return { photo: null, transientError: false };
        }
        if (p373Data === null) {
          hadTransientError = true;
        } else {
          const pagesObj = p373Data?.query?.pages;
          if (pagesObj && typeof pagesObj === 'object') {
            let bestCandidate: { photo: WikimediaPhotoCandidate; score: number; width: number } | null = null;
            for (const page of Object.values(pagesObj) as any[]) {
              const rawTitle = String(page?.title || '');
              const info = Array.isArray(page?.imageinfo) ? page.imageinfo[0] : null;
              if (!info) continue;

              const mime = typeof info.mime === 'string' ? info.mime.toLowerCase().trim() : '';
              if (mime !== 'image/jpeg') continue;

              const width = Number(info.width) || 0;
              const height = Number(info.height) || 0;
              if (width < AUTO_SEED_MIN_WIDTH || height < AUTO_SEED_MIN_HEIGHT) continue;

              const ratio = width / height;
              if (!Number.isFinite(ratio) || ratio < AUTO_SEED_MIN_LANDSCAPE_RATIO || ratio > AUTO_SEED_MAX_LANDSCAPE_RATIO) {
                continue;
              }

              const validUrl = validateZineImageUrl(info.thumburl || info.url);
              if (!validUrl) continue;
              if (DISALLOWED_EXT_RE.test(validUrl) || DISALLOWED_EXT_RE.test(rawTitle)) continue;

              const ext = info.extmetadata || {};
              const categories = stripHtmlToPlainText(ext.Categories?.value || '');
              const description = stripHtmlToPlainText(ext.ImageDescription?.value || '');
              const combined = `${rawTitle} ${categories} ${description}`;
              if (DENYLIST_META_RE.test(combined) || P373_MEMORABILIA_DENYLIST_RE.test(combined)) continue;
              if (!doesCommonsCandidateMatchArtist({ title: rawTitle, description }, artistName)) continue;
              if (!P373_LIVE_PERF_RE.test(combined)) continue;

              const score = Math.max(0, 20 - Math.abs(ratio - TARGET_LANDSCAPE_RATIO) * 20) + (width >= 1000 ? 2 : 0);
              if (!bestCandidate || score > bestCandidate.score || (score === bestCandidate.score && width > bestCandidate.width)) {
                const { attribution, credit, license } = formatAttribution(
                  ext.Artist?.value,
                  ext.LicenseShortName?.value
                );
                bestCandidate = {
                  photo: {
                    url: validUrl,
                    thumbUrl: validUrl,
                    title: cleanDisplayTitle(rawTitle) || artistName,
                    width,
                    height,
                    ...(attribution ? { attribution } : {}),
                    ...(credit ? { credit } : {}),
                    ...(license ? { license } : {}),
                    source: 'commons',
                  },
                  score,
                  width,
                };
              }
            }

            if (bestCandidate) {
              wikidataP2850PhotoCache.set(cacheKey, bestCandidate.photo);
              return { photo: bestCandidate.photo, transientError: false };
            }
          }
        }
      }
    }

    if (!hadTransientError && !signal?.aborted) {
      wikidataP2850PhotoCache.set(cacheKey, null);
    }
    return { photo: null, transientError: hadTransientError };
  })().finally(() => {
    wikidataP2850InFlight.delete(cacheKey);
  });

  wikidataP2850InFlight.set(cacheKey, runPromise);
  const res = await runPromise;
  if (res.transientError && !signal?.aborted) {
    options?.onTransientError?.();
  }
  return res.photo;
}

/**
 * Clears session cache and in-flight maps between unit tests.
 */
export function clearWikimediaPhotoCacheForTests(): void {
  photoSearchCache.clear();
  photoSearchInFlight.clear();
  wikidataP2850PhotoCache.clear();
  wikidataP2850InFlight.clear();
}
