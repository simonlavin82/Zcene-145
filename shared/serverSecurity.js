/**
 * Pure security validation and sanitization helpers shared by server.js
 * and offline Vitest security regression suites.
 */

export const GEMINI_PROXY_MAX_BODY_BYTES = 128 * 1024; // 128 KB
export const GEMINI_PROXY_MAX_OUTPUT_TOKENS = 4096;
export const OG_IMAGE_MAX_BYTES = 5 * 1024 * 1024; // 5 MB

export const CONTENT_SECURITY_POLICY =
  "default-src 'self'; " +
  "script-src 'self' 'unsafe-inline' https://www.googletagmanager.com https://www.google.com https://www.gstatic.com https://www.recaptcha.net https://apis.google.com https://*.firebaseapp.com; " +
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
  "font-src 'self' https://fonts.gstatic.com data:; " +
  "img-src 'self' data: blob: https:; " +
  "media-src 'self' blob: https://firebasestorage.googleapis.com https://storage.googleapis.com https://*.mzstatic.com https://audio-ssl.itunes.apple.com; " +
  "connect-src 'self' https://*.googleapis.com https://*.cloudfunctions.net https://*.firebaseio.com wss://*.firebaseio.com https://*.run.app https://www.google-analytics.com https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com https://itunes.apple.com https://*.mzstatic.com https://en.wikipedia.org https://commons.wikimedia.org https://www.wikidata.org https://www.google.com https://www.gstatic.com https://www.recaptcha.net https://api.stripe.com; " +
  "frame-src 'self' https://zcene-production.firebaseapp.com https://zcene.online https://www.zcene.online https://accounts.google.com https://www.google.com https://www.recaptcha.net https://js.stripe.com https://checkout.stripe.com; " +
  "worker-src 'self' blob: https://www.google.com https://www.gstatic.com https://www.recaptcha.net; " +
  "object-src 'none'; " +
  "base-uri 'self'; " +
  "form-action 'self' https://checkout.stripe.com; " +
  "frame-ancestors 'none'; " +
  "upgrade-insecure-requests";

export const SECURITY_HEADERS = Object.freeze({
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), geolocation=(), usb=(), payment=(self), microphone=(self)',
  'Content-Security-Policy': CONTENT_SECURITY_POLICY,
});

export const DEFAULT_ALLOWED_API_ORIGINS = Object.freeze([
  'https://zcene.online',
  'https://www.zcene.online',
]);

const DEV_ALLOWED_API_ORIGINS = Object.freeze([
  'http://localhost:3000',
  'http://127.0.0.1:3000',
]);

const IPV4_LITERAL_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/;

function escapeRegExp(raw) {
  return String(raw || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Escapes untrusted strings for safe interpolation inside HTML attribute values.
 */
export function escapeHtmlAttr(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Validates Firestore document IDs used in URL routes (/z/:id, /api/og/card/:id).
 */
export function isValidDocumentId(raw) {
  return typeof raw === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(raw);
}

/**
 * Strictly validates OG image URLs before server-side fetch (SSRF defense)
 * or 302 redirect (open-redirect defense).
 */
export function isAllowedOgImageUrl(raw) {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return false;

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;
  if (parsed.port) return false;

  const hostname = parsed.hostname.toLowerCase();
  if (!hostname) return false;
  if (hostname === 'localhost' || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    return false;
  }
  if (hostname.includes(':') || hostname.startsWith('[') || IPV4_LITERAL_RE.test(hostname)) {
    return false;
  }

  const pathname = parsed.pathname || '/';

  if (hostname === 'mzstatic.com' || hostname.endsWith('.mzstatic.com')) {
    return true;
  }
  if (hostname === 'storage.googleapis.com' && pathname.startsWith('/zcene-prod-assets/')) {
    return true;
  }
  if (hostname === 'upload.wikimedia.org') {
    return true;
  }
  if ((hostname === 'zcene.online' || hostname === 'www.zcene.online') && pathname.startsWith('/api/og/card/')) {
    return true;
  }

  return false;
}

/**
 * Validates request Origin header for /api/* routes.
 * Empty/missing origin is permitted for same-origin or non-browser callers.
 */
export function isAllowedApiOrigin(origin, isDev = false) {
  if (!origin || typeof origin !== 'string') return true;
  const trimmed = origin.trim().replace(/\/+$/, '');
  if (!trimmed) return true;
  if (DEFAULT_ALLOWED_API_ORIGINS.includes(trimmed)) return true;
  if (isDev && DEV_ALLOWED_API_ORIGINS.includes(trimmed)) return true;
  return false;
}

/**
 * Allowlists only the intended Gemini Flash generate/stream endpoints.
 */
export function isAllowedGeminiProxyPath(targetPath, allowedFlashModel = 'gemini-3.6-flash') {
  if (typeof targetPath !== 'string' || !targetPath) return false;
  const model = String(allowedFlashModel || 'gemini-3.6-flash').trim();
  if (!model || !/^[a-zA-Z0-9._-]+$/.test(model)) return false;
  const pattern = new RegExp(
    `^/v1beta/models/${escapeRegExp(model)}:(?:streamGenerateContent|generateContent)(?:\\?alt=sse)?$`
  );
  return pattern.test(targetPath);
}

/**
 * Validates and clamps a /api/gemini/* JSON payload before forwarding upstream.
 * Keeps only allowlisted keys, limits tools strictly to googleSearch, and clamps
 * generationConfig.maxOutputTokens to <= GEMINI_PROXY_MAX_OUTPUT_TOKENS (4096).
 */
export function sanitizeGeminiProxyBody(rawBodyString) {
  let parsed;
  try {
    parsed = JSON.parse(rawBodyString);
  } catch {
    const err = new Error('Request body must be valid JSON.');
    err.status = 400;
    err.code = 'INVALID_JSON';
    throw err;
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    const err = new Error('Request body must be a JSON object.');
    err.status = 400;
    err.code = 'INVALID_JSON';
    throw err;
  }

  const sanitized = {};

  if (parsed.contents !== undefined) {
    if (!Array.isArray(parsed.contents)) {
      const err = new Error('contents must be an array.');
      err.status = 400;
      err.code = 'INVALID_BODY';
      throw err;
    }
    sanitized.contents = parsed.contents;
  }

  if (parsed.systemInstruction !== undefined) {
    sanitized.systemInstruction = parsed.systemInstruction;
  }

  if (Array.isArray(parsed.tools)) {
    const safeTools = parsed.tools.filter(
      (tool) =>
        tool &&
        typeof tool === 'object' &&
        !Array.isArray(tool) &&
        Object.keys(tool).length === 1 &&
        Object.prototype.hasOwnProperty.call(tool, 'googleSearch') &&
        tool.googleSearch &&
        typeof tool.googleSearch === 'object' &&
        !Array.isArray(tool.googleSearch) &&
        Object.keys(tool.googleSearch).length === 0
    );
    if (safeTools.length > 0) {
      sanitized.tools = safeTools.map(() => ({ googleSearch: {} }));
    }
  }

  const incomingConfig =
    parsed.generationConfig &&
    typeof parsed.generationConfig === 'object' &&
    !Array.isArray(parsed.generationConfig)
      ? parsed.generationConfig
      : {};

  const safeConfig = {};
  const allowedScalarKeys = [
    'temperature',
    'topP',
    'topK',
    'candidateCount',
    'responseMimeType',
  ];
  for (const key of allowedScalarKeys) {
    if (incomingConfig[key] !== undefined) {
      safeConfig[key] = incomingConfig[key];
    }
  }
  if (incomingConfig.thinkingConfig && typeof incomingConfig.thinkingConfig === 'object' && !Array.isArray(incomingConfig.thinkingConfig)) {
    safeConfig.thinkingConfig = incomingConfig.thinkingConfig;
  }

  const rawMaxTokens = incomingConfig.maxOutputTokens;
  const parsedMaxTokens = Number(rawMaxTokens);
  safeConfig.maxOutputTokens =
    rawMaxTokens !== undefined && Number.isFinite(parsedMaxTokens) && parsedMaxTokens > 0
      ? Math.min(Math.floor(parsedMaxTokens), GEMINI_PROXY_MAX_OUTPUT_TOKENS)
      : GEMINI_PROXY_MAX_OUTPUT_TOKENS;

  sanitized.generationConfig = safeConfig;

  return JSON.stringify(sanitized);
}

const OG_ISO_ALIASES = Object.freeze({
  uk: 'gb',
  eng: 'gb',
  sco: 'gb',
  wal: 'gb',
  nir: 'gb',
  gbr: 'gb',
  usa: 'us',
  can: 'ca',
  aus: 'au',
  deu: 'de',
  fra: 'fr',
  jpn: 'jp',
  swe: 'se',
  irl: 'ie',
  nld: 'nl',
  esp: 'es',
  ita: 'it',
  bra: 'br',
  mex: 'mx',
  nzl: 'nz',
});

function ogStripSceneNamespace(nodeId) {
  if (!nodeId || typeof nodeId !== 'string') return '';
  return nodeId.replace(/^(?:scene-\d+(?:::|-))+/i, '').trim();
}

function ogNormalizeEntityId(id) {
  const stripped = ogStripSceneNamespace(id);
  return stripped
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function ogToSeedArray(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    const out = [];
    for (const item of raw) {
      if (typeof item === 'string') {
        for (const part of item.split('::')) {
          const trimmed = part.trim();
          if (trimmed) out.push(trimmed);
        }
      }
    }
    return out;
  }
  if (typeof raw === 'string') {
    return raw
      .split('::')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

function ogNormalizeIso(code) {
  if (!code || typeof code !== 'string') return null;
  const clean = code.toLowerCase().trim();
  if (!clean || clean === 'global') return null;
  if (OG_ISO_ALIASES[clean]) return OG_ISO_ALIASES[clean];
  return /^[a-z]{2}$/.test(clean) ? clean : null;
}

function ogExtractTrailingIso(id) {
  if (!id || typeof id !== 'string') return null;
  const trimmed = id.trim();
  if (!trimmed || trimmed !== trimmed.toLowerCase()) return null;
  if (trimmed.endsWith('-global')) return null;
  const threeMatch = trimmed.match(/^.+[-_]([a-z]{3})$/);
  if (threeMatch && OG_ISO_ALIASES[threeMatch[1]]) {
    return OG_ISO_ALIASES[threeMatch[1]];
  }
  const twoMatch = trimmed.match(/^.+[-_]([a-z]{2})$/);
  if (twoMatch) {
    return ogNormalizeIso(twoMatch[1]);
  }
  return null;
}

function ogStripCountrySlug(slug) {
  if (!slug || typeof slug !== 'string') return '';
  const clean = slug.trim();
  if (!clean) return '';
  const lower = clean.toLowerCase();
  if (lower.endsWith('-global') || lower.endsWith('_global')) {
    return clean.slice(0, -7);
  }
  const threeMatch = lower.match(/^(.+)[-_]([a-z]{3})$/);
  if (threeMatch && OG_ISO_ALIASES[threeMatch[2]]) {
    return clean.slice(0, threeMatch[1].length);
  }
  const twoMatch = lower.match(/^(.+)[-_]([a-z]{2})$/);
  if (twoMatch && ogNormalizeIso(twoMatch[2])) {
    return clean.slice(0, twoMatch[1].length);
  }
  return clean;
}

function ogStripLeadingThe(slug) {
  if (!slug || typeof slug !== 'string') return '';
  const trimmed = slug.trim();
  if (!trimmed.toLowerCase().startsWith('the-')) return trimmed;
  const rest = trimmed.slice(4);
  return rest.length >= 3 && rest.toLowerCase() !== 'the' ? rest : trimmed;
}

function ogAreIsosCompatible(a, b) {
  const normA = ogNormalizeIso(a);
  const normB = ogNormalizeIso(b);
  if (!normA || !normB) return true;
  return normA === normB;
}

function ogIsCanonicalSeedMatch(target, seedList) {
  if (!target || !Array.isArray(seedList) || seedList.length === 0) return false;
  const cleanTarget = ogStripSceneNamespace(String(target)).trim();
  const targetNorm = ogNormalizeEntityId(cleanTarget);
  const targetBare = ogNormalizeEntityId(ogStripCountrySlug(targetNorm));
  const targetNormNoThe = ogStripLeadingThe(targetNorm);
  const targetBareNoThe = ogStripLeadingThe(targetBare);
  const targetIso = ogExtractTrailingIso(cleanTarget);
  if (!targetNorm) return false;

  return seedList.some((seed) => {
    if (!seed) return false;
    const cleanSeed = ogStripSceneNamespace(String(seed)).trim();
    const seedNorm = ogNormalizeEntityId(cleanSeed);
    const seedBare = ogNormalizeEntityId(ogStripCountrySlug(seedNorm));
    const seedNormNoThe = ogStripLeadingThe(seedNorm);
    const seedBareNoThe = ogStripLeadingThe(seedBare);
    const seedIso = ogExtractTrailingIso(cleanSeed);
    if (!seedNorm) return false;
    if (targetNorm === seedNorm) return true;
    if (
      (targetBare && targetBare === seedNorm && targetNorm.length > seedNorm.length) ||
      (seedBare && seedBare === targetNorm && seedNorm.length > targetNorm.length) ||
      (targetBareNoThe && targetBareNoThe === seedNormNoThe && targetNormNoThe.length > seedNormNoThe.length) ||
      (seedBareNoThe && seedBareNoThe === targetNormNoThe && seedNormNoThe.length > targetNormNoThe.length)
    ) {
      return true;
    }
    if (targetIso && seedIso && !ogAreIsosCompatible(targetIso, seedIso)) {
      return false;
    }
    if (targetBare && seedBare && targetBare === seedBare) {
      return true;
    }
    return Boolean(targetBareNoThe && seedBareNoThe && targetBareNoThe === seedBareNoThe);
  });
}

function ogGetGraphNodes(rawGraph) {
  if (!rawGraph) return [];
  if (typeof rawGraph === 'string') {
    try {
      const parsed = JSON.parse(rawGraph);
      return Array.isArray(parsed?.nodes) ? parsed.nodes : [];
    } catch {
      return [];
    }
  }
  return Array.isArray(rawGraph?.nodes) ? rawGraph.nodes : [];
}

function ogResolveSceneSeeds(scene) {
  const curatedSeeds = scene?.curatedSeedArtists ? ogToSeedArray(scene.curatedSeedArtists) : [];
  const candidateIds =
    Array.isArray(scene?.seedIds) && scene.seedIds.length > 0
      ? scene.seedIds
      : Array.isArray(scene?.seedArtistIds) && scene.seedArtistIds.length > 0
        ? scene.seedArtistIds
        : [];
  const isConsistent =
    curatedSeeds.length > 0 &&
    candidateIds.length > 0 &&
    candidateIds.every((id) => ogIsCanonicalSeedMatch(id, curatedSeeds)) &&
    curatedSeeds.every((seed) => ogIsCanonicalSeedMatch(seed, candidateIds));
  if (isConsistent) return candidateIds;
  if (curatedSeeds.length > 0) return curatedSeeds;
  if (candidateIds.length > 0) return candidateIds;
  return ogToSeedArray(scene?.seedArtists);
}

function ogResolveDeduplicatedSceneSeeds(scene) {
  const raw = ogResolveSceneSeeds(scene);
  const unique = [];
  for (const seed of raw) {
    const trimmed = typeof seed === 'string' ? seed.trim() : '';
    if (!trimmed) continue;
    if (!ogIsCanonicalSeedMatch(trimmed, unique)) {
      unique.push(trimmed);
    }
  }
  return unique;
}

function ogIsSceneCuratedOrCompleted(scene) {
  if (!scene) return false;
  if (ogGetGraphNodes(scene.graphData).length > 0) return true;
  return scene.isAutoBridge === true && (scene.status === 'completed' || scene.status === 'ready');
}

function ogIsCrossoverSceneOnBoard(scene, allScenes) {
  if (!scene || !Array.isArray(allScenes)) return false;
  if (scene.isAutoBridge === true) {
    const completedCount = allScenes.filter(ogIsSceneCuratedOrCompleted).length;
    if (completedCount >= 2) return true;
  }
  const curated = allScenes.filter((s) => ogGetGraphNodes(s?.graphData).length > 0);
  if (curated.length < 2) return false;

  const targetSeeds = ogResolveDeduplicatedSceneSeeds(scene);
  if (targetSeeds.length < 2) return false;

  const targetKey = scene.sceneId || scene.id || '';
  let matchedSiblingCount = 0;
  let isStrictSupersetOfSibling = false;

  for (const sibling of curated) {
    if (sibling === scene) continue;
    const siblingKey = sibling.sceneId || sibling.id || '';
    if (targetKey && siblingKey && siblingKey === targetKey) continue;

    const siblingSeeds = ogResolveDeduplicatedSceneSeeds(sibling);
    if (siblingSeeds.length === 0) continue;

    const isProperSubsetOfSibling =
      siblingSeeds.length > targetSeeds.length &&
      targetSeeds.every((seed) => ogIsCanonicalSeedMatch(seed, siblingSeeds));
    if (isProperSubsetOfSibling) return false;

    if (targetSeeds.some((seed) => ogIsCanonicalSeedMatch(seed, siblingSeeds))) {
      matchedSiblingCount += 1;
    }

    const isStrictSuperset =
      targetSeeds.length > siblingSeeds.length &&
      siblingSeeds.every((seed) => ogIsCanonicalSeedMatch(seed, targetSeeds));
    if (isStrictSuperset) {
      isStrictSupersetOfSibling = true;
    }
  }

  return matchedSiblingCount >= 2 || isStrictSupersetOfSibling;
}

/**
 * Mirrors resolveProjectBookendCoverUrls (shared/multiSceneUtils.ts) for /z/:id OG cards,
 * enforcing strict SSRF/allowlist validation via isAllowedOgImageUrl on every candidate URL.
 */
export function resolveOgBookendImageUrls(projectData) {
  if (!projectData || typeof projectData !== 'object') return [];

  const sanitizeOgUrl = (raw) => {
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!trimmed || trimmed === 'not-found') return null;
    return isAllowedOgImageUrl(trimmed) ? trimmed : null;
  };

  const finalize = (urls) => {
    const valid = urls.filter(Boolean);
    if (valid.length >= 2 && valid[0] === valid[1]) {
      return [valid[0]];
    }
    return valid.slice(0, 2);
  };

  let parsedScenes = [];
  if (typeof projectData.scenes === 'string') {
    try {
      const p = JSON.parse(projectData.scenes);
      if (Array.isArray(p)) parsedScenes = p;
    } catch {
      parsedScenes = [];
    }
  } else if (Array.isArray(projectData.scenes)) {
    parsedScenes = projectData.scenes;
  }

  const sortedScenes = [...parsedScenes]
    .map((scene, idx) => ({
      scene,
      sortIdx:
        typeof scene?.sceneIndex === 'number' && Number.isFinite(scene.sceneIndex)
          ? scene.sceneIndex
          : idx,
      origIdx: idx,
    }))
    .sort((a, b) => a.sortIdx - b.sortIdx || a.origIdx - b.origIdx)
    .map((entry) => entry.scene);

  const hasSceneRoots = (scene) => {
    if (!scene) return false;
    if (ogToSeedArray(scene.curatedSeedArtists || scene.seedArtists).length > 0) return true;
    if (Array.isArray(scene.seedIds) && scene.seedIds.some((id) => Boolean(String(id || '').trim()))) return true;
    if (Array.isArray(scene.seedArtistIds) && scene.seedArtistIds.some((id) => Boolean(String(id || '').trim()))) return true;
    return false;
  };

  const isBridgeScene = (scene) => {
    if (!scene) return false;
    if (scene.isAutoBridge === true || scene.isBridgeScene === true) return true;
    return ogIsCrossoverSceneOnBoard(scene, sortedScenes);
  };

  const coreScenes = sortedScenes.filter((scene) => scene && !isBridgeScene(scene) && hasSceneRoots(scene));

  let cacheMapResolved = false;
  let cacheMap = null;
  const getCacheMap = () => {
    if (cacheMapResolved) return cacheMap;
    cacheMapResolved = true;
    const raw = projectData.detailsCache;
    if (!raw) {
      cacheMap = null;
    } else if (raw instanceof Map) {
      cacheMap = raw;
    } else if (Array.isArray(raw)) {
      cacheMap = new Map(raw);
    } else if (typeof raw === 'string') {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) cacheMap = new Map(parsed);
        else if (parsed && typeof parsed === 'object') cacheMap = new Map(Object.entries(parsed));
      } catch {
        cacheMap = null;
      }
    } else if (typeof raw === 'object') {
      cacheMap = new Map(Object.entries(raw));
    }
    return cacheMap;
  };

  let topGraphNodes = null;
  const getTopGraphNodes = () => {
    if (topGraphNodes === null) topGraphNodes = ogGetGraphNodes(projectData.graphData);
    return topGraphNodes;
  };

  const seedImageUrls = Array.isArray(projectData.seedImageUrls) ? projectData.seedImageUrls : null;
  const flatSeedNames = ogToSeedArray(projectData.seedArtists);
  const flatSeedIds = Array.isArray(projectData.seedArtistIds)
    ? projectData.seedArtistIds.map((id) => ogStripSceneNamespace(String(id || '')).trim())
    : [];
  const hasAlignedSeedIds =
    Array.isArray(seedImageUrls) &&
    flatSeedIds.length > 0 &&
    seedImageUrls.length === flatSeedIds.length;
  const hasAlignedSeedNames =
    Array.isArray(seedImageUrls) &&
    flatSeedNames.length > 0 &&
    seedImageUrls.length === flatSeedNames.length;

  const extractSceneRootAt = (scene, rootIndex) => {
    const names = ogToSeedArray(scene.curatedSeedArtists || scene.seedArtists);
    const rawIds =
      Array.isArray(scene.seedIds) && scene.seedIds.length > 0
        ? scene.seedIds
        : Array.isArray(scene.seedArtistIds)
          ? scene.seedArtistIds
          : [];
    const ids = rawIds.map((s) => ogStripSceneNamespace(String(s || '')).trim()).filter(Boolean);
    if (rootIndex >= names.length && rootIndex >= ids.length) return null;
    const name = names[rootIndex] || ids[rootIndex] || '';
    let canonicalId = '';
    if (ids[rootIndex] && (!names[rootIndex] || ogIsCanonicalSeedMatch(ids[rootIndex], [names[rootIndex]]))) {
      canonicalId = ids[rootIndex];
    } else if (names[rootIndex]) {
      canonicalId = ids.find((id) => ogIsCanonicalSeedMatch(id, [names[rootIndex]])) || '';
    }
    return { name, canonicalId };
  };

  const findEntryImageInCache = (root) => {
    const map = getCacheMap();
    if (!map || map.size === 0) return null;

    const normCanonical = root.canonicalId ? ogNormalizeEntityId(root.canonicalId) : '';
    const normName = root.name ? ogNormalizeEntityId(root.name) : '';
    const bareName = normName ? ogNormalizeEntityId(ogStripCountrySlug(normName)) : '';
    const targetIso = ogExtractTrailingIso(root.canonicalId || root.name);
    const extractUrl = (entry) => sanitizeOgUrl(entry?.imageUrl || entry?.details?.imageUrl);

    if (normCanonical) {
      const exactCanonical = map.get(normCanonical) || map.get(root.canonicalId.toLowerCase());
      if (exactCanonical) {
        const url = extractUrl(exactCanonical);
        if (url) return url;
      }
    }

    if (normName) {
      const directKeys = [normName, root.name.toLowerCase(), bareName].filter(Boolean);
      for (const key of directKeys) {
        const keyIso = ogExtractTrailingIso(key);
        if (targetIso && keyIso && !ogAreIsosCompatible(targetIso, keyIso)) continue;
        const entry = map.get(key);
        if (entry) {
          const url = extractUrl(entry);
          if (url) return url;
        }
      }
    }

    const bareTarget = bareName || (normCanonical ? ogNormalizeEntityId(ogStripCountrySlug(normCanonical)) : '');
    if (bareTarget) {
      for (const [rawKey, entry] of map.entries()) {
        const kStr = ogStripSceneNamespace(String(rawKey || '')).trim();
        const kNorm = ogNormalizeEntityId(kStr);
        if (!kNorm) continue;
        const kIso = ogExtractTrailingIso(kStr);
        if (targetIso && kIso && !ogAreIsosCompatible(targetIso, kIso)) continue;
        const kBare = ogNormalizeEntityId(ogStripCountrySlug(kNorm));
        if (
          (normCanonical && (kNorm === normCanonical || kNorm.startsWith(`${normCanonical}-`))) ||
          kBare === bareTarget ||
          kNorm.startsWith(`${bareTarget}-`)
        ) {
          const url = extractUrl(entry);
          if (url) return url;
        }
      }
    }

    return null;
  };

  const findImageInGraphNodes = (nodes, root) => {
    if (!Array.isArray(nodes) || nodes.length === 0) return null;
    const normCanonical = root.canonicalId ? ogNormalizeEntityId(root.canonicalId) : '';
    const targetIso = ogExtractTrailingIso(root.canonicalId || root.name);
    const matchTarget = root.canonicalId || root.name;

    const match = nodes.find((fn) => {
      if (!fn) return false;
      const fnRawId = ogStripSceneNamespace(String(fn.canonicalId || fn.id || '')).trim();
      const fnNormId = ogNormalizeEntityId(fnRawId);
      const fnIso = ogExtractTrailingIso(fnRawId);
      if (targetIso && fnIso && !ogAreIsosCompatible(targetIso, fnIso)) return false;
      if (normCanonical && fnNormId === normCanonical) return true;
      if (matchTarget && fnRawId && ogIsCanonicalSeedMatch(fnRawId, [matchTarget])) return true;
      if (root.name && fn.label && ogIsCanonicalSeedMatch(String(fn.label), [root.name])) return true;
      return false;
    });
    return match ? sanitizeOgUrl(match.imageUrl) : null;
  };

  const resolveExactRootUrl = (root, opts) => {
    const normCanonical = root.canonicalId ? ogNormalizeEntityId(root.canonicalId) : '';
    let matchedAlignedCanonicalSlot = false;
    let matchedAlignedNameSlot = false;

    if (hasAlignedSeedIds && normCanonical && Array.isArray(seedImageUrls)) {
      const start = opts.fromEnd ? flatSeedIds.length - 1 : 0;
      const end = opts.fromEnd ? -1 : flatSeedIds.length;
      const step = opts.fromEnd ? -1 : 1;
      for (let i = start; i !== end; i += step) {
        if (ogNormalizeEntityId(flatSeedIds[i]) === normCanonical) {
          matchedAlignedCanonicalSlot = true;
          const url = sanitizeOgUrl(seedImageUrls[i]);
          if (url) return url;
          break;
        }
      }
    }

    const cacheUrl = findEntryImageInCache(root);
    if (cacheUrl) return cacheUrl;

    if (!matchedAlignedCanonicalSlot && hasAlignedSeedNames && Array.isArray(seedImageUrls)) {
      const start = opts.fromEnd ? flatSeedNames.length - 1 : 0;
      const end = opts.fromEnd ? -1 : flatSeedNames.length;
      const step = opts.fromEnd ? -1 : 1;
      for (let i = start; i !== end; i += step) {
        const candidateName = flatSeedNames[i];
        const isMatch =
          (root.canonicalId && ogIsCanonicalSeedMatch(candidateName, [root.canonicalId])) ||
          (root.name && ogIsCanonicalSeedMatch(candidateName, [root.name]));
        if (isMatch) {
          matchedAlignedNameSlot = true;
          const url = sanitizeOgUrl(seedImageUrls[i]);
          if (url) return url;
          break;
        }
      }
    }

    if (opts.targetScene?.graphData) {
      const sceneNodeUrl = findImageInGraphNodes(ogGetGraphNodes(opts.targetScene.graphData), root);
      if (sceneNodeUrl) return sceneNodeUrl;
    }
    const topNodeUrl = findImageInGraphNodes(getTopGraphNodes(), root);
    if (topNodeUrl) return topNodeUrl;

    if (opts.isLeftPrimary && !matchedAlignedCanonicalSlot && !matchedAlignedNameSlot) {
      const legacyUrl = sanitizeOgUrl(projectData.seedImageUrl);
      if (legacyUrl) return legacyUrl;
    }

    return null;
  };

  if (coreScenes.length >= 2) {
    const firstCore = coreScenes[0];
    const lastCore = coreScenes[coreScenes.length - 1];
    const leftRoot = extractSceneRootAt(firstCore, 0);
    const rightRoot = extractSceneRootAt(lastCore, 0);
    const leftUrl = leftRoot
      ? resolveExactRootUrl(leftRoot, { fromEnd: false, isLeftPrimary: true, targetScene: firstCore })
      : null;
    const rightUrl = rightRoot
      ? resolveExactRootUrl(rightRoot, { fromEnd: true, isLeftPrimary: false, targetScene: lastCore })
      : null;
    return finalize([leftUrl, rightUrl]);
  }

  if (Array.isArray(seedImageUrls) && seedImageUrls.length > 0) {
    const slot0 = sanitizeOgUrl(seedImageUrls[0]);
    const slot1 = seedImageUrls.length >= 2 ? sanitizeOgUrl(seedImageUrls[1]) : null;
    if (slot0 || slot1) {
      return finalize([slot0, slot1]);
    }
  }

  const singleScene = coreScenes[0];
  const singleRoots = [];
  if (singleScene) {
    const r0 = extractSceneRootAt(singleScene, 0);
    const r1 = extractSceneRootAt(singleScene, 1);
    if (r0) singleRoots.push(r0);
    if (r1) singleRoots.push(r1);
  } else {
    flatSeedNames.slice(0, 2).forEach((name, idx) => {
      singleRoots.push({ name, canonicalId: flatSeedIds[idx] || '' });
    });
  }

  if (singleRoots.length === 0) {
    const legacyOnly = sanitizeOgUrl(projectData.seedImageUrl);
    return legacyOnly ? [legacyOnly] : [];
  }

  const resolvedSingle = singleRoots.map((root, idx) =>
    resolveExactRootUrl(root, {
      fromEnd: false,
      isLeftPrimary: idx === 0,
      targetScene: singleScene,
    })
  );
  return finalize(resolvedSingle);
}
