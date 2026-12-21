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

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/webp', 'image/png']);
const DISALLOWED_EXT_RE = /\.(svg|gif|tiff?|ogv|webm|pdf|djvu|ogg|mp3|wav|flac|mid|midi)(?:[?#]|$)/i;
const DENYLIST_META_RE =
  /\b(logo|wordmark|icon|flag|map|locator|coat[_ -]of[_ -]arms|signature|autograph|stub|symbol|diagram|chart|timeline|poster|flyer|ticket|vinyl|cover|sleeve|album[_ -]art|commons-logo|wikiquote|ambox|question[_ -]book|crystal[_ -]clear)\b/i;
const EDITORIAL_LIVE_RE =
  /\b(live|concert|festival|performing|stage|band|musician|guitar|vocals|vocalist|singer|drummer|bassist|studio|tour|press|show|gig)\b/i;

const photoSearchCache = new Map<string, WikimediaPhotoCandidate[]>();
const photoSearchInFlight = new Map<string, Promise<WikimediaPhotoCandidate[]>>();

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

const formatAttribution = (artistRaw?: string, licenseRaw?: string): { attribution?: string; license?: string } => {
  const cleanArtist = stripHtmlToPlainText(artistRaw || '').slice(0, 80);
  const cleanLicense = stripHtmlToPlainText(licenseRaw || '').slice(0, 40);
  if (cleanArtist && cleanLicense) {
    return { attribution: `${cleanArtist} (${cleanLicense})`, license: cleanLicense };
  }
  if (cleanArtist) {
    return { attribution: cleanArtist };
  }
  if (cleanLicense) {
    return { attribution: cleanLicense, license: cleanLicense };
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

    const { attribution, license } = formatAttribution(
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
 * Clears session cache and in-flight maps between unit tests.
 */
export function clearWikimediaPhotoCacheForTests(): void {
  photoSearchCache.clear();
  photoSearchInFlight.clear();
}
