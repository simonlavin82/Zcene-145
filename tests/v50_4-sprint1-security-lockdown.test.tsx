import fs from 'fs';
import path from 'path';
import { describe, it, expect } from 'vitest';
import {
  GEMINI_PROXY_MAX_BODY_BYTES,
  GEMINI_PROXY_MAX_OUTPUT_TOKENS,
  escapeHtmlAttr,
  isValidDocumentId,
  isAllowedOgImageUrl,
  isAllowedApiOrigin,
  isAllowedGeminiProxyPath,
  sanitizeGeminiProxyBody,
} from '../shared/serverSecurity.js';

const readRepoFile = (rel: string) => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

describe('Sprint 1 Security Lockdown: server.js, firestore.rules & DetailsPanel XSS', () => {
  describe('shared/serverSecurity.js helpers', () => {
    it('HTML-escapes all attribute breakout characters in OG metadata', () => {
      const payload = `" /><script>alert('xss')</script>&<meta name="x">`;
      const escaped = escapeHtmlAttr(payload);
      expect(escaped).not.toContain('"');
      expect(escaped).not.toContain("'");
      expect(escaped).not.toContain('<');
      expect(escaped).not.toContain('>');
      expect(escaped).toBe('&quot; /&gt;&lt;script&gt;alert(&#39;xss&#39;)&lt;/script&gt;&amp;&lt;meta name=&quot;x&quot;&gt;');
    });

    it('validates Firestore document IDs strictly', () => {
      expect(isValidDocumentId('abc_123-XYZ')).toBe(true);
      expect(isValidDocumentId('')).toBe(false);
      expect(isValidDocumentId('../secret')).toBe(false);
      expect(isValidDocumentId('a'.repeat(129))).toBe(false);
      expect(isValidDocumentId('id"onclick=alert(1)')).toBe(false);
    });

    it('enforces strict HTTPS allowlist for OG image fetches and redirects (blocking SSRF & firebasestorage)', () => {
      expect(isAllowedOgImageUrl('https://is1-ssl.mzstatic.com/image/thumb/Music123/v4/a.jpg')).toBe(true);
      expect(isAllowedOgImageUrl('https://storage.googleapis.com/zcene-prod-assets/Zcene%20general%20background.jpeg')).toBe(true);
      expect(isAllowedOgImageUrl('https://upload.wikimedia.org/wikipedia/commons/a/ab/Photo.jpg')).toBe(true);
      expect(isAllowedOgImageUrl('https://zcene.online/api/og/card/abc123')).toBe(true);

      expect(isAllowedOgImageUrl('http://is1-ssl.mzstatic.com/image.jpg')).toBe(false);
      expect(isAllowedOgImageUrl('https://169.254.169.254/latest/meta-data/')).toBe(false);
      expect(isAllowedOgImageUrl('https://127.0.0.1/secret.png')).toBe(false);
      expect(isAllowedOgImageUrl('https://localhost/admin')).toBe(false);
      expect(isAllowedOgImageUrl('https://evil.example.com/a.jpg')).toBe(false);
      expect(isAllowedOgImageUrl('https://storage.googleapis.com/other-bucket/a.jpg')).toBe(false);
      expect(isAllowedOgImageUrl('https://firebasestorage.googleapis.com/v0/b/zcene-production/o/file.jpg')).toBe(false);
      expect(isAllowedOgImageUrl('https://user:pass@is1-ssl.mzstatic.com/a.jpg')).toBe(false);
      expect(isAllowedOgImageUrl('https://is1-ssl.mzstatic.com:8443/a.jpg')).toBe(false);
      expect(isAllowedOgImageUrl('javascript:alert(1)')).toBe(false);
    });

    it('allowlists only intended API origins and Gemini Flash endpoints', () => {
      expect(isAllowedApiOrigin(undefined, false)).toBe(true);
      expect(isAllowedApiOrigin('https://zcene.online', false)).toBe(true);
      expect(isAllowedApiOrigin('https://www.zcene.online', false)).toBe(true);
      expect(isAllowedApiOrigin('http://localhost:3000', false)).toBe(false);
      expect(isAllowedApiOrigin('http://localhost:3000', true)).toBe(true);
      expect(isAllowedApiOrigin('https://attacker.example.com', true)).toBe(false);

      expect(isAllowedGeminiProxyPath('/v1beta/models/gemini-3.6-flash:streamGenerateContent?alt=sse', 'gemini-3.6-flash')).toBe(true);
      expect(isAllowedGeminiProxyPath('/v1beta/models/gemini-3.6-flash:generateContent', 'gemini-3.6-flash')).toBe(true);
      expect(isAllowedGeminiProxyPath('/v1beta/models/gemini-3.1-pro:generateContent', 'gemini-3.6-flash')).toBe(false);
      expect(isAllowedGeminiProxyPath('/v1beta/files', 'gemini-3.6-flash')).toBe(false);
      expect(isAllowedGeminiProxyPath('/v1beta/cachedContents', 'gemini-3.6-flash')).toBe(false);
    });

    it('sanitizes /api/gemini body, clamps maxOutputTokens to <= 4096, and enforces 128 KB body limit constant', () => {
      expect(GEMINI_PROXY_MAX_BODY_BYTES).toBe(128 * 1024);
      expect(GEMINI_PROXY_MAX_OUTPUT_TOKENS).toBe(4096);

      const cleaned = JSON.parse(
        sanitizeGeminiProxyBody(
          JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: 'hello' }] }],
            systemInstruction: { parts: [{ text: 'be concise' }] },
            tools: [{ googleSearch: {} }, { functionDeclarations: [{ name: 'bad' }] }],
            cachedContent: 'cachedContents/evil',
            generationConfig: { temperature: 0.4, maxOutputTokens: 65536 },
          })
        )
      );

      expect(cleaned.cachedContent).toBeUndefined();
      expect(cleaned.tools).toEqual([{ googleSearch: {} }]);
      expect(cleaned.generationConfig.maxOutputTokens).toBe(4096);
      expect(cleaned.generationConfig.temperature).toBe(0.4);

      const defaulted = JSON.parse(sanitizeGeminiProxyBody(JSON.stringify({ contents: [] })));
      expect(defaulted.generationConfig.maxOutputTokens).toBe(4096);

      expect(() => sanitizeGeminiProxyBody('{not-json')).toThrow(/JSON/i);
    });
  });

  describe('server.js hardening checks', () => {
    const serverSrc = readRepoFile('server.js');

    it('enforces POST-only /api/gemini/*, 128 KB cap, Flash model allowlist, and body sanitization before lease debit', () => {
      expect(serverSrc).toContain("if (req.method !== 'POST')");
      expect(serverSrc).toContain('isAllowedGeminiProxyPath(targetPath, ALLOWED_FLASH_MODEL)');
      expect(serverSrc).toContain('GEMINI_PROXY_MAX_BODY_BYTES');
      expect(serverSrc).toContain('sanitizeGeminiProxyBody(requestBodyString)');
      expect(serverSrc).toContain('err.status = 413');
      expect(serverSrc).toContain('PAYLOAD_TOO_LARGE');
      expect(serverSrc.indexOf('sanitizeGeminiProxyBody(requestBodyString)')).toBeLessThan(
        serverSrc.indexOf('remainingMessages: remaining - 1')
      );
    });

    it('removes triggerReSynthesis completely and requires admin (403) on /api/artist/scrape-video-id', () => {
      expect(serverSrc).not.toContain('triggerReSynthesis');
      expect(serverSrc).toContain('ADMIN_REQUIRED');
      expect(serverSrc).toContain('redirect: \'error\'');
      expect(serverSrc).toContain('escapeHtmlAttr(imageUrl)');
      expect(serverSrc).toContain('legacySnap.data()?.isPublic === true');
    });
  });

  describe('firestore.rules and DetailsPanel link sanitization', () => {
    it('locks /artists, /labels, and /jitDailyUsage and hardens isValidSharedZcene', () => {
      const rulesSrc = readRepoFile('firestore.rules');
      expect(rulesSrc).toContain('match /jitDailyUsage/{userId}');
      expect(rulesSrc).toContain("seedImageUrl.matches('^https://.*')");
      expect(rulesSrc).toContain('seedImageUrls.size() <= 10');
      expect(rulesSrc).toContain('data.name.size() <= 200');
    });

    it('filters javascript:, data:, and http: URLs from DetailsPanel details.links and removes non-admin /artists updateDoc fallback', () => {
      const detailsSrc = readRepoFile('components/DetailsPanel.tsx');
      const appSrc = readRepoFile('App.tsx');
      expect(detailsSrc).toContain("parsed.protocol === 'https:' && Boolean(parsed.hostname)");
      expect(detailsSrc).toContain('isSafeHttpsUrl(l.url)');
      expect(detailsSrc).not.toContain("import { doc, updateDoc } from 'firebase/firestore'");
      const evictStart = appSrc.indexOf('// 5. Evict from global Firestore cache');
      const evictSlice = appSrc.slice(evictStart, evictStart + 450);
      expect(evictSlice).toContain('if (isAdmin) {');
      expect(evictSlice).not.toContain("updateDoc(doc(db, 'artists'");
      expect(evictSlice).not.toContain('detailsCache: null');
    });
  });
});
