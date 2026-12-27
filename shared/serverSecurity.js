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
