import express from 'express';
import { createProxyMiddleware } from 'http-proxy-middleware';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import sharp from 'sharp';
import admin from 'firebase-admin';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

// Emulator bindings have been explicitly removed to ensure the proxy connects to the live production database.

// Initialize Firebase Admin SDK
let db;
try {
  admin.initializeApp({
    projectId: process.env.GOOGLE_CLOUD_PROJECT || process.env.GCLOUD_PROJECT || 'zcene-production',
  });
  db = getFirestore();
  console.log("Firebase Admin initialized successfully.");
} catch (error) {
  console.error("Firebase Admin initialization error (check local credentials):", error);
  // Fallback mock database for local development without credentials
  db = {
    collection: () => ({
      doc: () => ({
        get: async () => ({ exists: false, data: () => null }),
        set: async () => {}
      })
    })
  };
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 8080;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

if (!GEMINI_API_KEY) {
  console.warn("WARNING: GEMINI_API_KEY is not set in the environment. The API proxy will likely fail.");
}

const extractCleanJsonString = (rawText) => {
  if (!rawText || typeof rawText !== 'string') return "";
  let text = rawText.trim();
  if (!text) return "";

  const match = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (match && match[1]) {
    text = match[1].trim();
  } else {
    text = text.replace(/^```(?:json)?\n?/i, '').replace(/```$/i, '').trim();
  }

  const startIdx = text.search(/[{[]/);
  if (startIdx === -1) return text;
  text = text.substring(startIdx);

  let stack = [];
  let inString = false;
  let escaped = false;
  let endIdx = -1;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (char === '\\') {
      escaped = true;
      continue;
    }
    if (char === '"') {
      inString = !inString;
      continue;
    }
    if (!inString) {
      if (char === '{' || char === '[') {
        stack.push(char);
      } else if (char === '}' || char === ']') {
        if (stack.length > 0) {
          const last = stack[stack.length - 1];
          if ((char === '}' && last === '{') || (char === ']' && last === '[')) {
            stack.pop();
            if (stack.length === 0) {
              endIdx = i;
              break;
            }
          }
        }
      }
    }
  }

  if (endIdx !== -1) {
    text = text.substring(0, endIdx + 1);
  }

  return text.trim();
};

const ADMIN_EMAIL = 'zcene.online@gmail.com';
const ADMIN_UID = '9FBuWDALnNfUAjxV0pRe3RnKwJy1';

// Proxy all requests starting with /api/gemini/ to the Google GenAI API
// Rule 43: Verified via Firebase Bearer ID Token + deepWebSessions lease (Admin zcene.online@gmail.com bypassed)
app.all('/api/gemini/*wildcard', async (req, res) => {
  const customIdTokenRaw = (req.headers['x-zcene-id-token'] || '').toString().trim();
  const forwardedAuthHeader = (req.headers['x-forwarded-authorization'] || '').toString().trim();
  const authHeader = (req.headers['authorization'] || req.headers['Authorization'] || '').toString().trim();
  const deepWebSessionId = (req.headers['x-zcene-deepweb-session'] || '').toString().trim();

  const extractBearer = (val) => {
    if (!val) return '';
    const match = val.match(/^Bearer\s+(.+)$/i);
    return match && match[1] ? match[1].trim() : val.trim();
  };

  const candidateToken =
    extractBearer(customIdTokenRaw) ||
    extractBearer(forwardedAuthHeader) ||
    extractBearer(authHeader);

  let decodedToken = null;
  if (candidateToken) {
    try {
      decodedToken = await getAuth().verifyIdToken(candidateToken);
    } catch (verifyErr) {
      console.warn("[Gemini Proxy] Invalid Firebase ID token:", verifyErr?.message || verifyErr);
    }
  }

  // Phase 1 / Rule 43: Enforce strict Firebase Auth Bearer token verification on all proxy calls.
  // Deep Web session leases cannot bypass auth.
  if (!decodedToken) {
    return res.status(401).json({
      code: candidateToken ? "AUTH_TOKEN_INVALID" : "AUTH_TOKEN_MISSING",
      error: candidateToken ? "Invalid or expired authentication token." : "Missing Firebase Authorization Bearer token.",
    });
  }

  const callerEmail = (decodedToken?.email || '').trim().toLowerCase();
  const isCallerAdmin =
    decodedToken.uid === ADMIN_UID &&
    callerEmail === ADMIN_EMAIL &&
    decodedToken.email_verified === true;
  let decrementedSessionRef = null;
  let activeSessionData = null;

  const refundDecrementedSessionSlot = async (reason) => {
    if (!decrementedSessionRef) return;
    const refToRefund = decrementedSessionRef;
    decrementedSessionRef = null;
    try {
      await refToRefund.update({
        remainingMessages: FieldValue.increment(1),
        updatedAt: FieldValue.serverTimestamp(),
      });
      console.log(`[Gemini Proxy] Refunded 1 message slot to Deep Web session (${reason})`);
    } catch (refundErr) {
      console.error("[Gemini Proxy] Failed to refund Deep Web session slot:", refundErr);
    }
  };

  if (!deepWebSessionId && !isCallerAdmin) {
    return res.status(403).json({
      code: "DEEP_WEB_SESSION_REQUIRED",
      error: "DEEP_WEB_SESSION_REQUIRED: Unlock a 3-message Deep Connections session to continue.",
    });
  }

  if (deepWebSessionId) {
    try {
      const sessionRef = db.collection('deepWebSessions').doc(deepWebSessionId);
      await db.runTransaction(async (tx) => {
        const snap = await tx.get(sessionRef);
        if (!snap.exists) {
          throw new Error("INVALID_SESSION");
        }
        const sData = snap.data() || {};
        activeSessionData = sData;
        // Phase 1 / Rule 43: Enforce strict UID ownership verification ({uid}_global_deepweb_pass / sData.uid)
        if (!sData.uid || sData.uid !== decodedToken.uid) {
          throw new Error("SESSION_OWNER_MISMATCH");
        }
        // V38.4: Zero time expiry, session remains valid until remainingMessages reaches 0
        const remaining = Math.max(0, Math.floor(Number(sData.remainingMessages) || 0));
        if (remaining <= 0) {
          throw new Error("SESSION_EXHAUSTED");
        }
        tx.update(sessionRef, {
          remainingMessages: remaining - 1,
          updatedAt: FieldValue.serverTimestamp(),
        });
      });
      decrementedSessionRef = sessionRef;
    } catch (leaseErr) {
      const code = leaseErr?.message || 'LEASE_ERROR';
      console.warn(`[Gemini Proxy] Deep Web lease rejected (${code}) for session=${deepWebSessionId}`);
      return res.status(403).json({ code, error: code });
    }
  }

  const headers = { ...req.headers };
  // Extract custom Zcene headers for telemetry before cleansing
  const headerNodeId = (req.headers['x-zcene-node-id'] || '').toString().trim();
  const headerNodeName = decodeURIComponent((req.headers['x-zcene-node-name'] || '').toString().trim());
  const headerProjectName = decodeURIComponent((req.headers['x-zcene-project-name'] || '').toString().trim());
  const headerProjectId = (req.headers['x-zcene-project-id'] || '').toString().trim();

  // Cleanse credentials & custom headers before forwarding upstream
  delete headers['x-zcene-password'];
  delete headers['x-zcene-deepweb-session'];
  delete headers['x-zcene-id-token'];
  delete headers['x-zcene-project-id'];
  delete headers['x-zcene-project-name'];
  delete headers['x-zcene-node-id'];
  delete headers['x-zcene-node-name'];
  Object.keys(headers).forEach(k => {
    if (k.toLowerCase().startsWith('x-zcene-')) {
      delete headers[k];
    }
  });
  delete headers['x-forwarded-authorization'];
  delete headers['authorization'];
  delete headers['Authorization'];
  delete headers['cookie'];
  delete headers['Cookie'];
  delete headers['host'];
  delete headers['connection'];
  delete headers['content-length'];

  if (GEMINI_API_KEY) {
    headers['x-goog-api-key'] = GEMINI_API_KEY;
  }

  const targetPath = req.originalUrl.replace(/^\/api\/gemini/, '');
  const targetUrl = `https://generativelanguage.googleapis.com${targetPath}`;

  // Read request body stream entirely (for mock interception and forwarding)
  let requestBodyString = '';
  if (['POST', 'PUT', 'PATCH'].includes(req.method)) {
    requestBodyString = await new Promise((resolve, reject) => {
      let bodyData = '';
      req.on('data', chunk => bodyData += chunk.toString());
      req.on('end', () => resolve(bodyData));
      req.on('error', reject);
    });
  }

  console.log(`[Gemini Proxy] Forwarding ${req.method} ${req.originalUrl} -> ${targetUrl}`);

  try {
    const fetchOptions = {
      method: req.method,
      headers: headers
    };

    if (['POST', 'PUT', 'PATCH'].includes(req.method)) {
      fetchOptions.body = requestBodyString;
    }

    const response = await fetch(targetUrl, fetchOptions);
    console.log(`[Gemini Proxy Response] Status: ${response.status} from Google for: ${targetPath}`);

    if (!response.ok) {
      await refundDecrementedSessionSlot(`upstream_status_${response.status}`);
    }

    res.status(response.status);
    response.headers.forEach((value, key) => {
      const lowerKey = key.toLowerCase();
      // Node fetch auto-decompresses the body, so we must strip encoding/length headers
      // to prevent ERR_CONTENT_DECODING_FAILED in the browser.
      if (lowerKey !== 'transfer-encoding' && lowerKey !== 'content-encoding' && lowerKey !== 'content-length') {
        res.setHeader(key, value);
      }
    });

    const sseDecoder = new TextDecoder('utf-8');
    let sseTextBuffer = '';

    if (response.body) {
      const reader = response.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        res.write(value);
        if (value) {
          try {
            sseTextBuffer += sseDecoder.decode(value, { stream: true });
          } catch (_) {}
        }
      }
    }
    res.end();

    if (deepWebSessionId && response.ok && sseTextBuffer) {
      try {
        let promptTokens = 0;
        let candidatesTokens = 0;
        let totalTokens = 0;

        const lines = sseTextBuffer.split('\n');
        for (const line of lines) {
          const trimmed = line.trim();
          if (trimmed.startsWith('data:')) {
            try {
              const parsed = JSON.parse(trimmed.slice(5).trim());
              if (parsed.usageMetadata) {
                promptTokens = Number(parsed.usageMetadata.promptTokenCount) || 0;
                candidatesTokens = Number(parsed.usageMetadata.candidatesTokenCount) || 0;
                totalTokens = Number(parsed.usageMetadata.totalTokenCount) || (promptTokens + candidatesTokens);
              }
            } catch (_) {}
          }
        }

        if (totalTokens > 0 || promptTokens > 0 || candidatesTokens > 0) {
          const targetUid = decodedToken?.uid || activeSessionData?.uid;
          const targetProjectId = headerProjectId || activeSessionData?.projectId || null;
          const modelMatch = targetPath.match(/models\/([^:]+)/);
          const modelKey = modelMatch && modelMatch[1] ? modelMatch[1] : 'gemini-3.6-flash';

          console.log(`[Deep Web Telemetry] uid=${targetUid} project=${targetProjectId || 'none'} model=${modelKey} prompt=${promptTokens} candidates=${candidatesTokens} total=${totalTokens}`);

          if (targetUid) {
            let queryQuestion = '';
            try {
              if (requestBodyString) {
                const parsedBody = JSON.parse(requestBodyString);
                if (Array.isArray(parsedBody?.contents)) {
                  const userParts = parsedBody.contents.filter(c => c.role === 'user');
                  const lastUserPart = userParts[userParts.length - 1];
                  if (lastUserPart && Array.isArray(lastUserPart.parts)) {
                    queryQuestion = lastUserPart.parts.map(p => p.text).filter(Boolean).join(' ').trim();
                  }
                }
              }
            } catch (parseQErr) {
              console.warn('[Gemini Proxy] Failed to parse query text from requestBodyString:', parseQErr);
            }

            let queryCostUsd = 0;
            if (modelKey.includes('gemini-3.1-pro') || modelKey.includes('gemini-1.5-pro')) {
              queryCostUsd += (promptTokens / 1_000_000) * 3.50;
              queryCostUsd += (candidatesTokens / 1_000_000) * 10.50;
            } else {
              queryCostUsd += (promptTokens / 1_000_000) * 1.50;
              queryCostUsd += (candidatesTokens / 1_000_000) * 7.50;
            }

            const resolvedNodeId = headerNodeId || activeSessionData?.lastNodeId || activeSessionData?.nodeId || null;
            const resolvedNodeName = headerNodeName || activeSessionData?.lastNodeName || activeSessionData?.nodeName || null;
            const resolvedProjectName = headerProjectName || activeSessionData?.projectName || null;

            const writes = [];
            const userRef = db.collection('users').doc(targetUid);
            const queryDocRef = userRef.collection('deepWebQueries').doc();

            writes.push(
              queryDocRef.set({
                id: queryDocRef.id,
                uid: targetUid,
                userEmail: callerEmail || activeSessionData?.email || '',
                projectId: targetProjectId || null,
                projectName: resolvedProjectName,
                nodeId: resolvedNodeId,
                nodeName: resolvedNodeName,
                question: queryQuestion.slice(0, 500),
                model: modelKey,
                promptTokens,
                candidatesTokens,
                totalTokens,
                costUsd: queryCostUsd,
                timestamp: FieldValue.serverTimestamp(),
              })
            );

            writes.push(
              userRef.set({
                deepWebApiUsage: {
                  [modelKey]: {
                    prompt: FieldValue.increment(promptTokens),
                    candidates: FieldValue.increment(candidatesTokens),
                    total: FieldValue.increment(totalTokens),
                    calls: FieldValue.increment(1),
                  }
                },
                updatedAt: FieldValue.serverTimestamp(),
              }, { merge: true })
            );

            if (targetProjectId) {
              const projectRef = db.collection('users').doc(targetUid).collection('projects').doc(targetProjectId);
              writes.push(
                projectRef.set({
                  deepWebApiUsage: {
                    [modelKey]: {
                      prompt: FieldValue.increment(promptTokens),
                      candidates: FieldValue.increment(candidatesTokens),
                      total: FieldValue.increment(totalTokens),
                      calls: FieldValue.increment(1),
                    }
                  },
                  updatedAt: FieldValue.serverTimestamp(),
                }, { merge: true })
              );
            }

            await Promise.allSettled(writes);
          }
        }
      } catch (telemetryErr) {
        console.warn('[Gemini Proxy] Failed to persist Deep Web telemetry:', telemetryErr?.message || telemetryErr);
      }
    }
  } catch (error) {
    await refundDecrementedSessionSlot(`upstream_exception_${error?.message || 'unknown'}`);
    console.error(`[Gemini Proxy Error] Failed to forward request to ${targetUrl}:`, error);
    if (!res.headersSent) {
      res.status(500).json({ error: error.message });
    }
  }
});

// Proxy Firebase Authentication handlers to bypass cross-origin/unauthorized domain restrictions
app.use(
  '/__/auth',
  createProxyMiddleware({
    target: 'https://zcene-production.firebaseapp.com',
    changeOrigin: true,
  })
);

// --- YOUTUBE PLAYABILITY PROXY & RE-SYNTHESIS ENGINE ---

const FETCH_NODE_DETAILS_PROMPT_TEMPLATE = `Please provide detailed information for the music entity: "{{nodeIdentifier}}" (type: {{nodeType}}).
    
    Context:
    - Search Disambiguation (Genres/Origins): {{contextNodes}}.
    - Date: {{currentDate}}.
    {{#if originHint}}
    - Origin Hint: {{originHint}}.
    {{/if}}
    
    CRITICAL UNIVERSALITY RULE:
    The summary (bio) MUST be globally universal and entity-focused. DO NOT mention or reference the "Search Disambiguation (Genres/Origins)" in the generated text. They are provided strictly to help you disambiguate the entity during your Google Search. The biography must stand alone and remain accurate regardless of the user's project context.
    
    USE GOOGLE SEARCH to find:
    1. The most accurate bio and cultural significance. You MUST dynamically adapt your search strategy to target authoritative sources and knowledge bases specific to the artist's musical genre (e.g., Resident Advisor/Beatport for electronic, DownBeat/Blue Note archives for jazz, Gramophone/publisher databases for classical, or Bandcamp/Discogs/AllMusic for independent rock/punk). Avoid single-genre biases or rigid source hierarchies. Use scannability techniques:
       - Chunking: Break information into smaller, digestible units.
       - Text Segmentation: Use short paragraphs and meaningful phrases.
       - Formatting: Use bolding for key terms and bullet points where appropriate to create white space.
       - Semantic Splitting: Group related content together by meaning.
    2. A high-quality, direct HTTPS image URL representing the artist or label. Under the Contextual Image Trust Rule, if you verify and extract biographical copy from a credible source within that genre's ecosystem, the accompanying contextual image asset is trusted by default (e.g., from Wikimedia Commons, Wikipedia, Bandcamp, Discogs, Spotify, Last.fm, or genre-specific archives). Return the full, direct HTTPS image URL without truncation.
    3. Confirmed top 3 studio albums.
    4. A verified, active YouTube video for the artist. You MUST run a dedicated search query like "[Artist Name] official music video site:youtube.com" or "[Artist Name] live performance site:youtube.com" to find a real, active video URL. Extract the 11-character video ID (e.g. from watch?v=XXXXXXXXXXX) only from verified Search results. If you cannot find a verified active video ID, or if the search results do not show the full URL, you MUST return null. Never guess or hallucinate a video ID.
    
    CRITICAL OUTPUT REQUIREMENTS (STRICTLY ENFORCED):
    1. You MUST respond with a single, valid JSON object matching the schema below. Do NOT write any conversational text or prose outside the JSON.
    2. Do NOT include markdown code fences (do NOT wrap the response in \`\`\`json ... \`\`\`). Output raw JSON directly.
    3. Do NOT include any inline search citations, footnote markers (such as [1], [2], [3], etc.), or source references anywhere in the text or JSON fields. Ensure all string values are plain text or markdown bold/bullets only, with absolutely no citation brackets.
    
    Your task is to generate a JSON object matching this structure precisely:
    {
      "summary": "A scannable bio (approx. 100 words) using Markdown: short paragraphs, bolding for key terms, and bullet points for lists. Focus on style and significance.",
      "imageUrl": "https://upload.wikimedia.org/... OR https://f4.bcbits.com/...",
      "members": ["Name (Role)", ...],
      "details": {
        "genre": "The primary music genre(s) as a plain string (e.g. 'Hardcore Punk', 'Post-Hardcore', 'Metalcore'). NEVER return the literal string 'Unknown', 'N/A', or leave this empty — if grounding is inconclusive, infer the genre from the bio summary text and the connected scene context provided.",
        "origin": "City, Country format (e.g. 'Baltimore, USA'). NEVER return the literal string 'Unknown', 'N/A', or leave this empty — if grounding is inconclusive, infer the origin from the bio summary text or the band's known regional scene.",
        "founded": "YYYY",
        "notableArtists": ["Artist Name", ...]
      },
      "links": [
        {"site": "Wikipedia", "url": "https://en.wikipedia.org/wiki/..."}
      ],
      "discography": [{"albumName": "Name", "releaseYear": "YYYY"}],
      "recommendationReason": "Curator insight about their role in this scene.",
      "youtubeVideoId": "dQw4w9WgXcQ",
      "youtubeSearchQuery": "Turnstile hardcore punk official music video"
    }

    YOUTUBE VIDEO SELECTION RULES (CRITICAL):
    - Use Google Search to find the best official YouTube video for this artist.
    - Priority: (1) Most iconic/popular official music video from their official YouTube channel, (2) high-profile full professional live set on an official or reputable label channel.
    - ABSOLUTELY FORBIDDEN: lyric videos, fan-cam bootlegs, low-resolution uploads, non-musical interview clips, or unofficial re-uploads.
    - The youtubeVideoId value must be ONLY the 11-character YouTube video ID (e.g. "dQw4w9WgXcQ"), NOT a full URL.
    - Set youtubeVideoId to null if no high-quality, officially-sourced video can be confirmed via search.
    - youtubeSearchQuery MUST always be populated as a non-null fallback. Format: "[Artist Name] [genre] [live OR official video]". This is MANDATORY.
    - QUERY MODIFICATION: Append semantic terms such as "full set", "live performance", or "official music video" to your search queries before resolving an asset hash.
    - NEGATIVE SHORTS CONSTRAINT: DO NOT parse or return video hashes derived from search queries matching vertical formats or the '/shorts/' route structure. Prioritize landscape video IDs with durations longer than 2 minutes.
    - ENTITY VALIDATION: Ensure the chosen video belongs strictly to verified artist channels, high-fidelity archive channels (e.g., Hate5six, KEXP, Audiotree), or standard label uploads (e.g., Relapse Records, Epitaph Records).
    - ZERO HALLUCINATION (MANDATORY): You must only return a youtubeVideoId if you can extract the exact 11-character ID from a YouTube watch URL (e.g., youtube.com/watch?v=...) present in your Google Search results. If you do not see the exact URL or video ID in the search results, set youtubeVideoId to null. NEVER guess or hallucinate a video ID under any circumstances.
    - AMBIGUITY RESOLUTION: For bands with common or ambiguous names (such as "Cave In"), make sure your search query includes qualifiers (e.g. "Cave In band" or "Cave In post-hardcore") to avoid generic results.

    WIKIPEDIA ORDERING RULE (MANDATORY):
    If a Wikipedia link is found, it MUST be the very first item (index 0) in the links array.

    OFFICIAL WEBSITE RULE:
    Do NOT include an "Official Website" entry in your links array. The client application handles Official Website routing independently and safely.

    BANDCAMP RULE:
    Do NOT include a "Bandcamp" entry in your links array. The client application handles Bandcamp routing independently.

    WIKIPEDIA / OTHER INFO LINKS:
    Include grounded Wikipedia or other reference links if confirmed by Google Search results. Wikipedia MUST be index 0.

    CURATOR TONE & VARIETY (CRITICAL):
    - BREVITY: Max 25 words. Use exactly ONE snappy, high-impact sentence.
    - NO LINGUISTIC RUTS: Avoid getting stuck on single recurring metaphors like "bridge," "waypoint," "nexus," or "link." 
    - UNIQUE HOOKS: Each insight must feel like a bespoke entry. Do not use a fixed list of "cool" words.
    - GENRE-SPECIFIC DICTION: Use the artist's own sub-culture vocabulary (e.g., "grit," "hi-fi," "analog-warmth").
    - DYNAMIC SENTENCE STRUCTURE: Avoid repetitive structural patterns like "Between X and Y..." or "Representing the...".
    - PERSONA: Sophisticated music historian (Pitchfork/Resident Advisor style). Focus on cultural positioning.

    The entire response must be ONLY the raw JSON object.`;

const NODE_DETAILS_SCHEMA_SERVER = {
  type: "OBJECT",
  properties: {
    summary: {
      type: "STRING",
      description: "A scannable bio (approx. 100 words) using Markdown: short paragraphs, bolding for key terms, and bullet points for lists. Focus on style and significance."
    },
    imageUrl: {
      type: "STRING",
      description: "A direct HTTPS image URL representing the artist or label, extracted from the authoritative genre-appropriate biographical source context (e.g., Wikimedia Commons, Wikipedia, Bandcamp, Discogs, Spotify, or genre-specific archives). Under the Contextual Image Trust Rule, valid images from verified biographical sources are trusted by default."
    },
    members: {
      type: "ARRAY",
      items: { type: "STRING" },
      description: "List of members and their roles."
    },
    details: {
      type: "OBJECT",
      properties: {
        genre: { type: "STRING" },
        origin: { type: "STRING" },
        founded: { type: "STRING" },
        notableArtists: {
          type: "ARRAY",
          items: { type: "STRING" }
        }
      },
      required: ["genre", "origin", "founded", "notableArtists"]
    },
    links: {
      type: "ARRAY",
      description: "Wikipedia link MUST be index 0 if found. Do NOT include Official Website or Bandcamp entries — those are handled by the client. Only include grounded reference links.",
      items: {
        type: "OBJECT",
        properties: {
          site: { type: "STRING" },
          url: {
            type: "STRING",
            nullable: true,
            description: "The verified, active URL. MUST be null if the URL cannot be confirmed. Do NOT guess or fabricate."
          }
        },
        required: ["site"]
      }
    },
    discography: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          albumName: { type: "STRING" },
          releaseYear: { type: "STRING" }
        },
        required: ["albumName", "releaseYear"]
      }
    },
    recommendationReason: {
      type: "STRING",
      description: "Curator insight."
    },
    youtubeVideoId: {
      type: "STRING",
      nullable: true,
      description: "The YouTube video ID (11-character string) for the best available official video. Priority order: (1) most iconic/popular official music video, (2) high-profile professional full live set on an official channel. MUST NOT be a lyric video, fan-cam bootleg, low-quality upload, non-musical interview clip, or YouTube Shorts (do not return vertical formats or '/shorts/' routes; prioritize landscape videos longer than 2 minutes). Ensure the video belongs strictly to verified artist channels, high-fidelity archives (e.g. Hate5six, KEXP, Audiotree), or standard label uploads. Return null if no high-quality official video can be confirmed."
    },
    youtubeSearchQuery: {
      type: "STRING",
      description: "A guaranteed-non-null YouTube search query string to use as a fallback when youtubeVideoId cannot be confirmed. Format: '[Artist Name] [genre] [live OR official video]'. Example: 'Turnstile hardcore punk official music video'. Always populate this field. Append semantic terms such as 'full set', 'live performance', or 'official music video' before resolving."
    }
  },
  required: ["summary", "details", "discography", "recommendationReason", "youtubeSearchQuery"]
};

/**
 * Produces a stable, Firestore-safe document ID for a single artist name.
 */
function normalizeArtistId(name) {
  if (!name) return "";
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’]/g, "") // Strip straight and curly apostrophes
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .substring(0, 256);
}

// Single source of truth for canonical label normalization (shared with frontend & Cloud Functions)
const LABEL_RULES = JSON.parse(
  fs.readFileSync(new URL('./shared/labelRules.json', import.meta.url), 'utf8')
);
const LABEL_MIN_ROOT_LENGTH = Number(LABEL_RULES.minRootLength) || 2;
const LABEL_STOPWORD_ROOTS = new Set((LABEL_RULES.stopwordRoots || []).map((s) => String(s).toLowerCase()));
const LABEL_SLUG_SUFFIXES = [...(LABEL_RULES.slugSuffixes || [])]
  .map((s) => String(s).toLowerCase())
  .filter(Boolean)
  .sort((a, b) => b.length - a.length);
const LABEL_SLUG_SUFFIX_SET = new Set(LABEL_SLUG_SUFFIXES);
const LABEL_ALIASES = LABEL_RULES.aliases || {};

function isValidLabelRootSlug(candidate) {
  if (!candidate) return false;
  if (candidate.length < LABEL_MIN_ROOT_LENGTH) return false;
  if (LABEL_STOPWORD_ROOTS.has(candidate)) return false;
  if (LABEL_SLUG_SUFFIX_SET.has(candidate)) return false;
  return true;
}

function normalizeCanonicalLabelId(name) {
  if (!name || typeof name !== 'string') return '';
  let id = name
    .replace(/^scene-\d+::/i, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .substring(0, 256);
  if (!id) return '';

  let strippedAny = true;
  while (strippedAny) {
    strippedAny = false;
    for (const suffix of LABEL_SLUG_SUFFIXES) {
      const token = `-${suffix}`;
      if (id.endsWith(token)) {
        const next = id.slice(0, -token.length);
        if (isValidLabelRootSlug(next)) {
          id = next;
          strippedAny = true;
          break;
        }
        return Object.prototype.hasOwnProperty.call(LABEL_ALIASES, id)
          ? LABEL_ALIASES[id]
          : id;
      }
    }
  }

  return Object.prototype.hasOwnProperty.call(LABEL_ALIASES, id)
    ? LABEL_ALIASES[id]
    : id;
}

/**
 * Enforces schema validation for artist documents written to Firestore.
 * Ensures detailsCache is valid, non-empty, and contains biography/summary and discography to prevent data rot.
 */
function enforceArtistCacheSchemaServer(payload) {
  if (!payload) return;
  if (payload.redirectTo) return;

  const isDeep = payload.isDeep === true;

  if (isDeep || payload.detailsCache) {
    try {
      const detailsCacheRaw = payload.detailsCache;
      if (!detailsCacheRaw) {
        return;
      }

      let parsed = typeof detailsCacheRaw === 'string' ? JSON.parse(detailsCacheRaw) : detailsCacheRaw;
      
      if (!parsed) {
        throw new Error("[Schema Enforcement] Parsed detailsCache is null or empty.");
      }
      
      // Check for biography or summary
      const bio = parsed.summary || parsed.bio || parsed.description || parsed.text;
      if (!bio || typeof bio !== 'string' || bio.trim().length < 2) {
        throw new Error("[Schema Enforcement] detailsCache is missing biography/summary text.");
      }
      
      // Check details object
      if (!parsed.details || typeof parsed.details !== 'object') {
        throw new Error("[Schema Enforcement] detailsCache is missing or has invalid details object.");
      }
      const { genre, origin, founded, notableArtists } = parsed.details;
      if (genre === undefined || genre === null || typeof genre !== 'string') {
        throw new Error("[Schema Enforcement] detailsCache.details is missing genre.");
      }
      if (origin === undefined || origin === null || typeof origin !== 'string') {
        throw new Error("[Schema Enforcement] detailsCache.details is missing origin.");
      }
      if (founded === undefined || founded === null || typeof founded !== 'string') {
        throw new Error("[Schema Enforcement] detailsCache.details is missing founded year.");
      }
      if (notableArtists && !Array.isArray(notableArtists)) {
        throw new Error("[Schema Enforcement] detailsCache.details has invalid notableArtists array.");
      }

      // Check for discography array
      if (parsed.discography && !Array.isArray(parsed.discography)) {
        throw new Error("[Schema Enforcement] detailsCache has invalid discography array.");
      }
      if (Array.isArray(parsed.discography)) {
        for (let i = 0; i < parsed.discography.length; i++) {
          const item = parsed.discography[i];
          if (!item || typeof item !== 'object' || !item.albumName || !item.releaseYear) {
            throw new Error(`[Schema Enforcement] discography item at index ${i} is missing albumName or releaseYear.`);
          }
        }
      }

      // Check recommendationReason (allow empty string for primary seeds)
      if (parsed.recommendationReason === undefined || parsed.recommendationReason === null || typeof parsed.recommendationReason !== 'string') {
        throw new Error("[Schema Enforcement] detailsCache is missing recommendationReason.");
      }

      // Check youtubeSearchQuery (allow empty string)
      if (parsed.youtubeSearchQuery === undefined || parsed.youtubeSearchQuery === null || typeof parsed.youtubeSearchQuery !== 'string') {
        throw new Error("[Schema Enforcement] detailsCache is missing youtubeSearchQuery.");
      }
    } catch (err) {
      console.error("[Schema Enforcement] Server Validation failed for payload:", JSON.stringify(payload, null, 2));
      throw err;
    }
  }
}

// Playability memory cache (videoId -> { playable: boolean, expiresAt: number })
const playabilityCache = new Map();

/**
 * Checks YouTube video playability via oEmbed API.
 * Caches results for 24 hours.
 */
async function checkVideoPlayability(videoId) {
  if (!videoId || videoId.length !== 11) return false;
  
  const cached = playabilityCache.get(videoId);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.playable;
  }

  try {
    const url = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`;
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(url, { method: 'HEAD', signal: controller.signal });
    clearTimeout(id);
    const playable = res.status === 200; // oEmbed returns 200 OK for valid playable embeds
    
    // Cache validation state for 24 hours
    playabilityCache.set(videoId, {
      playable,
      expiresAt: Date.now() + 24 * 60 * 60 * 1000
    });
    
    console.log(`[Playability Cache] Set status for ${videoId}: ${playable ? 'PLAYABLE' : 'UNPLAYABLE'}`);
    return playable;
  } catch (err) {
    console.error(`[Playability] Check failed for ${videoId}:`, err);
    // On network failure or timeout, return true to avoid false-positive pruning
    return true;
  }
}

/**
 * Asynchronously heals a document by re-synthesizing details via Gemini
 * and updating the Firestore record with the new dataset.
 */
async function triggerReSynthesis(artistId, originalData, collectionName = 'artists') {
  if (!GEMINI_API_KEY) {
    console.error(`[Re-Synthesis] Failed: GEMINI_API_KEY is not defined.`);
    return;
  }

  // Invariant: Never re-synthesize an ambiguous routing stub
  if (originalData && originalData._isStub && (originalData.isAmbiguous || (Array.isArray(originalData.candidates) && originalData.candidates.length > 1))) {
    console.log(`[Re-Synthesis] Skipping ambiguous routing stub: ${artistId}`);
    return;
  }
  
  // Parse detailsCache
  let details = null;
  if (originalData && originalData.detailsCache) {
    try {
      let parsed = typeof originalData.detailsCache === 'string' ? JSON.parse(originalData.detailsCache) : originalData.detailsCache;
      if (Array.isArray(parsed) && parsed.length > 0) {
        parsed = Array.isArray(parsed[0]) ? parsed[0][1] : parsed[0];
      }
      if (typeof parsed === 'string') {
        try {
          parsed = JSON.parse(parsed);
        } catch (e) {
          console.warn(`[Re-Synthesis] Failed to parse double-stringified detailsCache:`, e.message);
        }
      }
      details = parsed;
    } catch (e) {
      console.warn(`[Re-Synthesis] Failed to parse detailsCache:`, e.message);
    }
  }

  const isLabelCollection = collectionName === 'labels';
  const artistName = details?.details?.artist || originalData.seedArtists || artistId;
  const canonicalId = isLabelCollection
    ? (normalizeCanonicalLabelId(originalData.cacheKey || originalData.labelId || artistName) || artistId)
    : (originalData.cacheKey || originalData.artistId || normalizeArtistId(artistName));
  const isAlias = canonicalId !== artistId;
  const genre = details?.details?.genre || '';
  const seedArtists = artistName;
  const contextNodes = '';
  const currentDate = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });

  const prompt = FETCH_NODE_DETAILS_PROMPT_TEMPLATE
    .replace('{{nodeIdentifier}}', () => artistName)
    .replace('{{nodeType}}', 'artist')
    .replace('{{contextNodes}}', () => contextNodes)
    .replace(/{{currentDate}}/g, () => currentDate)
    .replace(/{{#if originHint}}[\s\S]*?{{\/if}}/g, ''); // strip origin hint

  const requestBody = {
    contents: [
      {
        role: "user",
        parts: [
          {
            text: prompt
          }
        ]
      }
    ],
    generationConfig: {
      maxOutputTokens: 4000,
    }
  };

  const isLocal = !GEMINI_API_KEY || (process.env.NODE_ENV === 'development' && process.env.VITE_USE_MOCKS !== 'false');
  if (isLocal) {
    console.log(`[Re-Synthesis] Sandbox Mode: Simulating mock details healing for ${artistId}`);
    
    const isGaye = artistName.toLowerCase().includes('gaye');
    const cleanArtistName = isGaye ? 'Marvin Gaye' : artistName;
    const cleanCanonicalId = isGaye ? 'marvin-gaye' : canonicalId;
    const cleanIsAlias = cleanCanonicalId !== artistId;

    const updatedDetails = {
      summary: `${cleanArtistName} is a legendary music artist known for pioneering contributions.`,
      imageUrl: `https://en.wikipedia.org/wiki/Special:FilePath/${encodeURIComponent(cleanArtistName)}.jpg`,
      members: [],
      details: {
        artist: cleanArtistName,
        genre: "Soul / R&B",
        origin: "United States",
        founded: "1959",
        notableArtists: []
      },
      discography: [],
      recommendationReason: "Mock curator insight.",
      youtubeSearchQuery: `Mock youtube search query for ${cleanArtistName}`,
      youtubeVideoId: "hFi7XZw1OYk", // Marvin Gaye - What's Going On
    };

    const finalPayload = {
      ...originalData,
      artistId: cleanCanonicalId,
      cacheKey: cleanCanonicalId,
      seedArtists: cleanArtistName,
      detailsCache: updatedDetails,
      cachedAt: FieldValue.serverTimestamp(),
      cacheVersion: 2
    };

    try {
      enforceArtistCacheSchemaServer(finalPayload);
      await db.collection(collectionName).doc(cleanCanonicalId).set(finalPayload, { merge: true });
      console.log(`[Re-Synthesis] Mock healed profile for canonical entity (${collectionName}): ${cleanCanonicalId}`);

      if (cleanIsAlias) {
        await db.collection(collectionName).doc(artistId).set({
          cacheKey: artistId,
          artistId: artistId,
          seedArtists: originalData.seedArtists || artistId,
          cacheVersion: 2,
          cachedAt: FieldValue.serverTimestamp(),
          redirectTo: cleanCanonicalId
        });
        console.log(`[Re-Synthesis] Mock Created Alias Redirect: ${artistId} -> ${cleanCanonicalId}`);
      }
    } catch (dbErr) {
      console.error(`[Re-Synthesis] Mock database set failed for document: ${cleanCanonicalId}. Error:`, dbErr.message);
      console.error(`[Re-Synthesis] Contaminated Payload Dump:`, JSON.stringify(finalPayload, null, 2));
    }
    return;
  }

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${GEMINI_API_KEY}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(requestBody)
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Gemini API returned status ${response.status}: ${errText}`);
    }

    const resJson = await response.json();
    const candidateText = resJson.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!candidateText) {
      throw new Error("No text candidate returned from Gemini");
    }

    const cleanText = extractCleanJsonString(candidateText);
    const synthesizedDetails = JSON.parse(cleanText);
    
    const sanitizeString = (str) => {
      if (typeof str !== 'string') return "";
      return str.replace(/\[\d+\]/g, '').replace(/\(\d+\)/g, '').trim();
    };

    if (synthesizedDetails) {
      if (synthesizedDetails.summary) {
        synthesizedDetails.summary = sanitizeString(synthesizedDetails.summary);
      }
      if (synthesizedDetails.recommendationReason) {
        synthesizedDetails.recommendationReason = sanitizeString(synthesizedDetails.recommendationReason);
      }
      if (synthesizedDetails.details) {
        const det = synthesizedDetails.details;
        if (det.genre) det.genre = sanitizeString(det.genre);
        if (det.origin) det.origin = sanitizeString(det.origin);
        if (det.founded) det.founded = sanitizeString(det.founded);
        if (det.notableArtists) {
          det.notableArtists = det.notableArtists.map(sanitizeString);
        }
      }
      if (synthesizedDetails.discography) {
        synthesizedDetails.discography = synthesizedDetails.discography.map(album => ({
          albumName: sanitizeString(album?.albumName),
          releaseYear: sanitizeString(album?.releaseYear)
        }));
      }
      if (synthesizedDetails.members) {
        synthesizedDetails.members = synthesizedDetails.members.map(sanitizeString);
      }
      if (synthesizedDetails.youtubeSearchQuery) {
        synthesizedDetails.youtubeSearchQuery = sanitizeString(synthesizedDetails.youtubeSearchQuery);
      }
    }
    
    // Check if new youtubeVideoId is playable
    let isPlayable = false;
    if (synthesizedDetails.youtubeVideoId) {
      isPlayable = await checkVideoPlayability(synthesizedDetails.youtubeVideoId);
    }
    
    // Construct database payload inside detailsCache object
    const updatedDetails = {
      ...details,
      ...synthesizedDetails,
      youtubeVideoId: isPlayable ? synthesizedDetails.youtubeVideoId : null,
    };

    const idFieldKey = isLabelCollection ? 'labelId' : 'artistId';
    const finalPayload = {
      ...originalData, // preserve original properties
      [idFieldKey]: canonicalId,
      cacheKey: canonicalId,
      seedArtists: artistName,
      detailsCache: updatedDetails,
      cachedAt: FieldValue.serverTimestamp(),
      cacheVersion: 2 // Match standard cacheVersion
    };

    // Update Firestore at canonicalId using Admin SDK
    try {
      enforceArtistCacheSchemaServer(finalPayload);
      await db.collection(collectionName).doc(canonicalId).set(finalPayload, { merge: true });
      console.log(`[Re-Synthesis] Successfully healed profile for canonical entity (${collectionName}): ${canonicalId}`);

      if (isAlias) {
        // Write alias redirect doc
        await db.collection(collectionName).doc(artistId).set({
          cacheKey: artistId,
          [idFieldKey]: artistId,
          seedArtists: originalData.seedArtists || artistId,
          cacheVersion: 2,
          cachedAt: FieldValue.serverTimestamp(),
          redirectTo: canonicalId
        });
        console.log(`[Re-Synthesis] Created Alias Redirect: ${artistId} -> ${canonicalId}`);
      }
    } catch (dbErr) {
      console.error(`[Re-Synthesis] Firestore set() failed for document: ${canonicalId}. Error:`, dbErr.message);
      console.error(`[Re-Synthesis] Contaminated Payload Dump:`, JSON.stringify(finalPayload, null, 2));
      throw dbErr;
    }

  } catch (error) {
    console.error(`[Re-Synthesis] Failed for artist ${artistId}:`, error);
  }
}

// Shared helper to retrieve entity cache from proxy with playability check
async function handleEntityGet(req, res, collectionName = 'artists') {
  const rawEntityId = req.params.id;
  const isLabelCollection = collectionName === 'labels';
  const entityId = isLabelCollection
    ? (normalizeCanonicalLabelId(rawEntityId) || rawEntityId)
    : rawEntityId;
  try {
    const docRef = db.collection(collectionName).doc(entityId);
    const docSnap = await docRef.get();
    
    if (!docSnap.exists) {
      if (isLabelCollection) {
        try {
          const labelQuerySnap = await db.collection('labels')
            .where('labelId', '==', entityId)
            .limit(1)
            .get();
          if (!labelQuerySnap.empty) {
            const altData = labelQuerySnap.docs[0].data();
            if (altData && !altData._isStub && !altData.isAmbiguous && altData.detailsCache) {
              console.log(`[Proxy Label Lookup] ${rawEntityId} (${entityId}) resolved via labelId query: ${labelQuerySnap.docs[0].id}`);
              return res.json(altData);
            }
          }
        } catch (queryErr) {
          console.warn(`[Proxy Label Lookup] Query for labelId=${entityId} failed:`, queryErr.message);
        }
        res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
        return res.status(200).json({ found: false });
      }

      // Fuzzy Fallback (artists only): If the exact ID doesn't exist (e.g. 'slam-coke-at'),
      // strip any country suffix (full name or ISO 2-letter code) and query for
      // any document whose artistId matches the bare slug.
      const suffixStripMatch = entityId.match(
        /^(.+)-(?:usa|uk|united-states|united-kingdom|canada|australia|germany|france|sweden|norway|italy|spain|brazil|mexico|japan|south-korea|[a-z]{2})$/i
      );
      if (suffixStripMatch) {
        const bareId = suffixStripMatch[1];
        try {
          const querySnap = await db.collection(collectionName)
            .where('artistId', '==', bareId)
            .limit(1)
            .get();
          if (!querySnap.empty) {
            const altData = querySnap.docs[0].data();
            // Invariant: Do not serve ambiguous routing stubs as fuzzy entity matches
            if (altData && !altData._isStub && !altData.isAmbiguous && altData.detailsCache) {
              console.log(`[Proxy Fuzzy Fallback] ${entityId} not found — served via artistId query: ${querySnap.docs[0].id}`);
              return res.json(altData);
            }
          }
        } catch (queryErr) {
          console.warn(`[Proxy Fuzzy Fallback] Query for artistId=${bareId} failed:`, queryErr.message);
        }
      }
      res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
      return res.status(200).json({ found: false });
    }

    
    const data = docSnap.data();

    // Evolved Stub Gatekeeper: Return ambiguous stub payload directly so client can disambiguate
    if (data && data._isStub && (data.isAmbiguous || (Array.isArray(data.candidates) && data.candidates.length > 1))) {
      console.log(`[Proxy] Returning ambiguous stub without redirecting (${collectionName}): ${entityId}`);
      res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
      return res.status(200).json(data);
    }
    
    // Resolve redirect if present (up to 3 redirects)
    if (data && typeof data.redirectTo === 'string' && data.redirectTo.trim().length > 0) {
      let canonicalId = data.redirectTo.trim();
      const match = canonicalId.match(/^([a-z0-9\-]+-(?:united-states|united-kingdom|canada|australia|germany|france|sweden|norway|italy|spain|brazil|mexico|japan|south-korea))-.+$/i);
      if (match) {
        console.log(`[Proxy Redirect Suffix Cleaner] Normalized redirect: ${canonicalId} -> ${match[1]}`);
        canonicalId = match[1];
      }
      console.log(`[Proxy] Redirecting read (${collectionName}): ${entityId} -> ${canonicalId}`);
      let currentId = canonicalId;
      let depth = 0;
      let currentSnap = docSnap;
      while (depth < 3) {
        const canonicalRef = db.collection(collectionName).doc(currentId);
        const nextSnap = await canonicalRef.get();
        if (!nextSnap.exists) break;
        currentSnap = nextSnap;
        const nextData = nextSnap.data();
        if (nextData && typeof nextData.redirectTo === 'string' && nextData.redirectTo.trim().length > 0) {
          let nextRedirectId = nextData.redirectTo.trim();
          const innerMatch = nextRedirectId.match(/^([a-z0-9\-]+-(?:united-states|united-kingdom|canada|australia|germany|france|sweden|norway|italy|spain|brazil|mexico|japan|south-korea))-.+$/i);
          if (innerMatch) {
            nextRedirectId = innerMatch[1];
          }
          currentId = nextRedirectId;
          depth++;
        } else {
          break;
        }
      }
      return res.json(currentSnap.data());
    }

    // Evaluate youtube video ID playability
    let details = null;
    if (data && typeof data.detailsCache === 'string' && data.detailsCache.trim().length > 0) {
      try {
        details = JSON.parse(data.detailsCache);
      } catch (e) {
        console.warn(`[Proxy] Failed to parse detailsCache JSON for ${entityId}:`, e.message);
      }
    }

    const videoId = details?.youtubeVideoId || data.youtubeVideoId;
    if (videoId) {
      const playable = await checkVideoPlayability(videoId);
      if (!playable) {
        console.warn(`[Edge Proxy] Unplayable YouTube Video ID: "${videoId}" for entity "${entityId}" (${collectionName}). Pruning and triggering re-synthesis...`);
        // Prune the video ID on-the-fly from the payload returned to the client
        if (details) {
          details.youtubeVideoId = null;
          data.detailsCache = JSON.stringify(details);
        }
        if (data.youtubeVideoId) {
          data.youtubeVideoId = null;
        }
        
        // Trigger async re-synthesis task (non-blocking)
        triggerReSynthesis(entityId, data, collectionName).catch(err => {
          console.error(`[Edge Proxy] Background re-synthesis trigger failed:`, err);
        });
      }
    }
    
    return res.json(data);
  } catch (error) {
    console.error(`[Proxy] Error retrieving entity ${entityId} from ${collectionName}:`, error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

app.get('/api/artist/:id', (req, res) => handleEntityGet(req, res, 'artists'));
app.get('/api/label/:id', (req, res) => handleEntityGet(req, res, 'labels'));

// REST route to check video playability for client JIT verification
app.get('/api/artist/validate-video/:videoId', async (req, res) => {
  const videoId = req.params.videoId;
  if (!videoId || videoId.length !== 11) {
    return res.json({ playable: false });
  }
  try {
    const playable = await checkVideoPlayability(videoId);
    return res.json({ playable });
  } catch (err) {
    console.error(`[Proxy] Error validating video ${videoId}:`, err);
    return res.json({ playable: false });
  }
});

app.get('/api/label/validate-video/:videoId', async (req, res) => {
  const videoId = req.params.videoId;
  if (!videoId || videoId.length !== 11) {
    return res.json({ playable: false });
  }
  try {
    const playable = await checkVideoPlayability(videoId);
    return res.json({ playable });
  } catch (err) {
    console.error(`[Proxy] Error validating video ${videoId}:`, err);
    return res.json({ playable: false });
  }
});

// Dedicated backend validation endpoint to execute an isolated web crawl task for video asset IDs.
app.post('/api/artist/scrape-video-id', express.json(), async (req, res) => {
  const customIdTokenRaw = (req.headers['x-zcene-id-token'] || '').toString().trim();
  const forwardedAuthHeader = (req.headers['x-forwarded-authorization'] || '').toString().trim();
  const authHeader = (req.headers['authorization'] || req.headers['Authorization'] || '').toString().trim();
  const extractBearer = (val) => {
    if (!val) return '';
    const match = val.match(/^Bearer\s+(.+)$/i);
    return match && match[1] ? match[1].trim() : val.trim();
  };
  const candidateToken =
    extractBearer(customIdTokenRaw) ||
    extractBearer(forwardedAuthHeader) ||
    extractBearer(authHeader);

  let decodedToken = null;
  if (candidateToken) {
    try {
      decodedToken = await getAuth().verifyIdToken(candidateToken);
    } catch (verifyErr) {
      console.warn('[Scraper API] Invalid Firebase ID token:', verifyErr?.message || verifyErr);
    }
  }
  if (!decodedToken) {
    return res.status(401).json({
      code: candidateToken ? 'AUTH_TOKEN_INVALID' : 'AUTH_TOKEN_MISSING',
      error: candidateToken ? 'Invalid or expired authentication token.' : 'Missing Firebase Authorization Bearer token.',
    });
  }

  const { artistName, artistId } = req.body;
  if (!artistName || !artistId) {
    return res.status(400).json({ error: 'artistName and artistId are required' });
  }

  if (!GEMINI_API_KEY) {
    console.error(`[Scraper API] GEMINI_API_KEY is not defined.`);
    return res.json({ youtubeVideoId: null });
  }

  console.log(`[Scraper API] Running isolated search for artist: "${artistName}" (${artistId})`);

  const prompt = `Perform a Google Search for: '${artistName} official music video youtube'. 
Look at the very first organic YouTube result on the page. 
What is the exact 11-character YouTube video ID (the string after v=) for that top video?
Return your answer in this strict JSON format:
{
  "youtubeVideoId": "11-character-id"
}
If you cannot find a clear YouTube video ID for this artist, return null for the value.`;

  const requestBody = {
    contents: [
      {
        role: "user",
        parts: [{ text: prompt }]
      }
    ],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: {
        type: "OBJECT",
        properties: {
          youtubeVideoId: {
            type: "STRING",
            nullable: true,
            description: "The 11-character YouTube video ID parsed from the search results, or null if none is found."
          }
        },
        required: ["youtubeVideoId"]
      },
      maxOutputTokens: 200,
    }
  };

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${GEMINI_API_KEY}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(requestBody)
    });

    if (!response.ok) {
      const errText = await response.text();
      console.error(`[Scraper API] Gemini API returned status ${response.status}: ${errText}`);
      return res.json({ youtubeVideoId: null });
    }

    const resJson = await response.json();
    const candidateText = resJson.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!candidateText) {
      console.error("[Scraper API] No text candidate returned from Gemini");
      return res.json({ youtubeVideoId: null });
    }

    const cleanCandidateText = extractCleanJsonString(candidateText);
    const scraped = JSON.parse(cleanCandidateText);
    let videoId = scraped.youtubeVideoId;
    if (typeof videoId === 'string') {
      const cleaned = videoId.replace(/['"`]/g, '').trim();
      const vMatch = cleaned.match(/[?&]v=([a-zA-Z0-9_-]{11})/);
      const shortMatch = cleaned.match(/youtu\.be\/([a-zA-Z0-9_-]{11})/);
      const embedMatch = cleaned.match(/embed\/([a-zA-Z0-9_-]{11})/);
      if (vMatch) videoId = vMatch[1];
      else if (shortMatch) videoId = shortMatch[1];
      else if (embedMatch) videoId = embedMatch[1];
      else if (!/^[a-zA-Z0-9_-]{11}$/.test(cleaned)) {
        const anyMatch = cleaned.match(/(?:v=|youtu\.be\/|embed\/|^)([a-zA-Z0-9_-]{11})(?:[&/?]|$)|\b([a-zA-Z0-9_-]{11})\b/);
        videoId = anyMatch ? (anyMatch[1] || anyMatch[2]) : null;
      } else {
        videoId = cleaned;
      }
    }

    // Resolve redirect if present (up to 3 redirects)
    let targetId = artistId;
    let docRef = db.collection('artists').doc(targetId);
    let docSnap = await docRef.get();
    let docData = null;

    if (docSnap.exists) {
      docData = docSnap.data();
      if (docData && !docData.isAmbiguous && typeof docData.redirectTo === 'string' && docData.redirectTo.trim().length > 0) {
        let currentId = docData.redirectTo.trim();
        let depth = 0;
        while (depth < 3) {
          const canonicalRef = db.collection('artists').doc(currentId);
          const nextSnap = await canonicalRef.get();
          if (!nextSnap.exists) break;
          targetId = currentId;
          docRef = canonicalRef;
          docSnap = nextSnap;
          docData = nextSnap.data();
          if (docData && !docData.isAmbiguous && typeof docData.redirectTo === 'string' && docData.redirectTo.trim().length > 0) {
            currentId = docData.redirectTo.trim();
            depth++;
          } else {
            break;
          }
        }
      }
    }

    if (videoId && videoId.length === 11) {
      console.log(`[Scraper API] Found video ID "${videoId}" for artist "${artistName}". Updating Firestore...`);

      if (docSnap.exists && (!docData || (!docData.isAmbiguous && !docData._isStub))) {
        let details = {};
        if (docData && docData.detailsCache) {
          try {
            let parsed = typeof docData.detailsCache === 'string' ? JSON.parse(docData.detailsCache) : docData.detailsCache;
            if (Array.isArray(parsed) && parsed.length > 0) {
              parsed = Array.isArray(parsed[0]) ? parsed[0][1] : parsed[0];
            }
            if (typeof parsed === 'string') {
              try {
                parsed = JSON.parse(parsed);
              } catch (e) {
                console.warn(`[Scraper API] Failed to parse double-stringified detailsCache:`, e.message);
              }
            }
            details = parsed || {};
          } catch (e) {
            console.warn(`[Scraper API] Failed to parse detailsCache:`, e.message);
          }
        }
        details.youtubeVideoId = videoId;
        
        const updatePayload = {
          ...docData,
          youtubeVideoId: videoId,
          detailsCache: details,
          cachedAt: FieldValue.serverTimestamp()
        };
        enforceArtistCacheSchemaServer(updatePayload);
        await docRef.set(updatePayload, { merge: true });
        console.log(`[Scraper API] Successfully updated Firestore doc "${targetId}" with video ID "${videoId}"`);
      } else {
        console.log(`[Scraper API] Document does not exist for "${targetId}". Skipping skeleton creation.`);
      }

      return res.json({ youtubeVideoId: videoId });
    } else {
      console.log(`[Scraper API] No video ID found for artist "${artistName}".`);
      
      if (docSnap.exists) {
        let details = {};
        if (docData && docData.detailsCache) {
          try {
            let parsed = typeof docData.detailsCache === 'string' ? JSON.parse(docData.detailsCache) : docData.detailsCache;
            if (Array.isArray(parsed) && parsed.length > 0) {
              parsed = Array.isArray(parsed[0]) ? parsed[0][1] : parsed[0];
            }
            if (typeof parsed === 'string') {
              try {
                parsed = JSON.parse(parsed);
              } catch (e) {
                console.warn(`[Scraper API] Failed to parse double-stringified detailsCache:`, e.message);
              }
            }
            details = parsed || {};
          } catch (e) {
            console.warn(`[Scraper API] Failed to parse detailsCache:`, e.message);
          }
        }
        details.youtubeVideoId = null;
        
        const updatePayload = {
          ...docData,
          youtubeVideoId: null,
          detailsCache: details,
          cachedAt: FieldValue.serverTimestamp()
        };
        enforceArtistCacheSchemaServer(updatePayload);
        await docRef.set(updatePayload, { merge: true });
        console.log(`[Scraper API] Updated Firestore doc "${targetId}" with youtubeVideoId = null`);
      }

      return res.json({ youtubeVideoId: null });
    }

  } catch (error) {
    console.error(`[Scraper API] Error scraping video ID for ${artistName}:`, error);
    return res.json({ youtubeVideoId: null });
  }
});


// Serve the static files from the React/Vite build output
app.use('/assets', express.static(path.join(__dirname, 'dist/assets')));
app.use('/app/assets', express.static(path.join(__dirname, 'dist/assets')));
app.use(express.static(path.join(__dirname, 'dist')));

function formatArtistName(name) {
  if (!name) return "";
  let clean = name.toLowerCase();
  
  // Strip common location suffixes that get appended to slugs
  const suffixes = [
    '-united-states', '-us', '-uk', '-australia', '-canada', '-ireland',
    ' (us)', ' (uk)', ' (australia)', ' (canada)', ' (ireland)'
  ];
  for (const suffix of suffixes) {
    if (clean.endsWith(suffix)) {
      clean = clean.substring(0, clean.length - suffix.length);
      break;
    }
  }

  // Replace hyphens with spaces
  clean = clean.replace(/-/g, ' ');

  // Convert to Title Case
  return clean.split(' ').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ').trim();
}

// --- DYNAMIC SPA TEMPLATE & OPEN GRAPH COMPOSER ---

let cachedIndexHtml = null;
let cachedIndexHtmlTime = 0;
const HTML_CACHE_TTL_MS = 60 * 1000; // 60s cache to stay in sync with Firebase Hosting CDN

async function getIndexHtmlTemplate() {
  const indexPath = path.join(__dirname, 'dist', 'index.html');

  if (cachedIndexHtml && (Date.now() - cachedIndexHtmlTime < HTML_CACHE_TTL_MS)) {
    return cachedIndexHtml;
  }

  // Attempt to fetch fresh index.html from Firebase Hosting CDN to eliminate bundle hash desynchronization
  try {
    const liveResp = await fetch('https://zcene-production.web.app/index.html', {
      signal: AbortSignal.timeout(3000),
      headers: { 'Cache-Control': 'no-cache' }
    });
    if (liveResp.ok) {
      const text = await liveResp.text();
      if (text && text.includes('<div id="root">')) {
        cachedIndexHtml = text;
        cachedIndexHtmlTime = Date.now();
        console.log('[SPA Handler] Successfully synchronized index.html with live Firebase Hosting CDN.');
        return text;
      }
    }
  } catch (fetchErr) {
    console.warn('[SPA Handler] Live index.html fetch failed (falling back to disk):', fetchErr.message);
  }

  // Fallback to local container disk copy
  try {
    const diskText = fs.readFileSync(indexPath, 'utf8');
    cachedIndexHtml = diskText;
    cachedIndexHtmlTime = Date.now();
    return diskText;
  } catch (fsErr) {
    console.error('[SPA Handler] Failed to read dist/index.html from disk:', fsErr);
    throw fsErr;
  }
}

// In-memory cache for composed OG images (URL pair -> { buffer, timestamp })
const ogImageCache = new Map();
const OG_IMAGE_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

async function composeSplitOgImage(url1, url2) {
  const cacheKey = `${url1}:::${url2}`;
  const cached = ogImageCache.get(cacheKey);
  if (cached && (Date.now() - cached.timestamp < OG_IMAGE_CACHE_TTL_MS)) {
    return cached.buffer;
  }

  const width = 1200;
  const height = 630;

  const fetchBuffer = async (url) => {
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
    return Buffer.from(await res.arrayBuffer());
  };

  const [buf1, buf2] = await Promise.all([
    fetchBuffer(url1),
    fetchBuffer(url2)
  ]);

  const [img1Buffer, img2Buffer] = await Promise.all([
    sharp(buf1).resize(width, height, { fit: 'cover', position: 'left' }).toBuffer(),
    sharp(buf2).resize(width, height, { fit: 'cover', position: 'right' }).toBuffer()
  ]);

  const base64Img1 = `data:image/jpeg;base64,${img1Buffer.toString('base64')}`;
  const base64Img2 = `data:image/jpeg;base64,${img2Buffer.toString('base64')}`;

  // Mirror DashboardProjectCard.tsx split mask & scrim layout
  const svgComposite = `
  <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="mask-left-grad" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="30%" stop-color="#ffffff" stop-opacity="1" />
        <stop offset="75%" stop-color="#ffffff" stop-opacity="0" />
      </linearGradient>
      <mask id="mask-left">
        <rect width="${width}" height="${height}" fill="url(#mask-left-grad)" />
      </mask>

      <linearGradient id="mask-right-grad" x1="100%" y1="0%" x2="0%" y2="0%">
        <stop offset="30%" stop-color="#ffffff" stop-opacity="1" />
        <stop offset="75%" stop-color="#ffffff" stop-opacity="0" />
      </linearGradient>
      <mask id="mask-right">
        <rect width="${width}" height="${height}" fill="url(#mask-right-grad)" />
      </mask>
    </defs>

    <!-- Base background (zinc-950) -->
    <rect width="${width}" height="${height}" fill="#09090b" />

    <!-- Left artist with 30%-75% cross-fade mask -->
    <image href="${base64Img1}" width="${width}" height="${height}" preserveAspectRatio="xMinYMid slice" mask="url(#mask-left)" />

    <!-- Right artist with 30%-75% cross-fade mask -->
    <image href="${base64Img2}" width="${width}" height="${height}" preserveAspectRatio="xMaxYMid slice" mask="url(#mask-right)" />

    <!-- Uniform Scrim: rgba(9, 9, 11, 0.55) -->
    <rect width="${width}" height="${height}" fill="#09090b" fill-opacity="0.55" />
  </svg>
  `;

  const outputBuffer = await sharp(Buffer.from(svgComposite))
    .jpeg({ quality: 90 })
    .toBuffer();

  ogImageCache.set(cacheKey, { buffer: outputBuffer, timestamp: Date.now() });
  return outputBuffer;
}

// Dedicated endpoint serving 2-artist split composite images for multi-seed OG tags
app.get('/api/og/card/:id', async (req, res) => {
  const projectId = req.params.id;
  try {
    let projectSnap = await db.collection('sharedZcenes').doc(projectId).get();
    if (!projectSnap.exists) {
      projectSnap = await db.collection('projects').doc(projectId).get();
    }
    if (!projectSnap.exists) {
      return res.redirect(302, "https://storage.googleapis.com/zcene-prod-assets/Zcene%20general%20background.jpeg");
    }

    const projectData = projectSnap.data();
    const validSeedImages = (projectData.seedImageUrls && Array.isArray(projectData.seedImageUrls))
      ? projectData.seedImageUrls.filter(url => url && typeof url === 'string' && url.trim().length > 0 && url !== 'not-found')
      : (projectData.seedImageUrl && projectData.seedImageUrl !== 'not-found' ? [projectData.seedImageUrl] : []);

    if (validSeedImages.length >= 2) {
      try {
        const compositeJpeg = await composeSplitOgImage(validSeedImages[0], validSeedImages[1]);
        res.set({
          'Content-Type': 'image/jpeg',
          'Cache-Control': 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400'
        });
        return res.send(compositeJpeg);
      } catch (composeErr) {
        console.error(`[OG Composer] Failed to compose split image for ${projectId}:`, composeErr);
        return res.redirect(302, validSeedImages[0]);
      }
    } else if (validSeedImages.length === 1) {
      return res.redirect(302, validSeedImages[0]);
    } else {
      return res.redirect(302, "https://storage.googleapis.com/zcene-prod-assets/Zcene%20general%20background.jpeg");
    }
  } catch (err) {
    console.error(`[OG Composer Error]`, err);
    return res.redirect(302, "https://storage.googleapis.com/zcene-prod-assets/Zcene%20general%20background.jpeg");
  }
});

// Fallback for SPA (React Router) with Dynamic Open Graph Metadata Injection
app.use(async (req, res) => {
  const indexPath = path.join(__dirname, 'dist', 'index.html');
  
  // Only inject if it's a GET request for an HTML page
  if (req.method !== 'GET') {
    return res.sendFile(indexPath);
  }

  try {
    let html = await getIndexHtmlTemplate();

    // Force absolute paths for Vite assets to prevent relative routing failures on nested paths
    html = html.split('src="assets/').join('src="/assets/');
    html = html.split('src="index').join('src="/assets/index');
    html = html.split('href="assets/').join('href="/assets/');
    html = html.split('href="index').join('href="/assets/index');

    // Regex specifically targeting vite chunk formats if they missed the assets folder entirely
    html = html.replace(/src=["'](?:.\/)?(index-[^"']+\.js)["']/g, 'src="/assets/$1"');
    html = html.replace(/href=["'](?:.\/)?(index-[^"']+\.css)["']/g, 'href="/assets/$1"');

    console.log("[OG Debug] req.path:", req.path, "req.query:", JSON.stringify(req.query));
    // Handle dynamic OG tags for shared Zcenes
    let projectId = null;
    if (req.path.startsWith('/z/')) {
      projectId = req.path.split('/z/')[1]?.split('?')[0]; // Strip query params
    } else if (req.path === '/app' && req.query && req.query.shareId) {
      projectId = req.query.shareId;
    }
    
    if (projectId) {
        let projectSnap = await db.collection('sharedZcenes').doc(projectId).get();
        if (!projectSnap.exists) {
          projectSnap = await db.collection('projects').doc(projectId).get();
        }
        
        if (projectSnap.exists) {
          const projectData = projectSnap.data();
          const seedList = projectData.seedArtists ? projectData.seedArtists.split('::').filter(Boolean) : [];
          const cleanSeeds = seedList.map(formatArtistName);
          
          let title = projectData.name || (cleanSeeds.length > 0 ? `${cleanSeeds[0]} - Zcene` : "Untitled Zcene");
          if (projectData.name) {
            title = projectData.name;
          }
          
          let imageUrl = "https://storage.googleapis.com/zcene-prod-assets/Zcene%20general%20background.jpeg";
          let imageWidth = 1200;
          let imageHeight = 630;
          let description = cleanSeeds.length > 0 
            ? `Explore this Zcene seeded by ${cleanSeeds.join(', ')}. Own music discovery.`
            : `Explore customized music maps and discover underground artists on Zcene.`;

          // ARCHITECTURE: Deterministic Open Graph Routing (Multi-Seed Aware)
          const validSeedImages = (projectData.seedImageUrls && Array.isArray(projectData.seedImageUrls))
            ? projectData.seedImageUrls.filter(url => url && typeof url === 'string' && url.trim().length > 0 && url !== 'not-found')
            : (projectData.seedImageUrl && projectData.seedImageUrl !== 'not-found' ? [projectData.seedImageUrl] : []);

          if (validSeedImages.length >= 2) {
            // Multi-seed split composer route (mirrors DashboardProjectCard 2-artist split)
            imageUrl = `https://zcene.online/api/og/card/${projectId}`;
            imageWidth = 1200;
            imageHeight = 630;
            console.log(`[OG Injection] Routing multi-seed sharing for ${projectId} to split-image composer (${validSeedImages.length} seeds)`);
          } else if (validSeedImages.length === 1) {
            imageUrl = validSeedImages[0];
            imageWidth = 600;
            imageHeight = 600;
            console.log(`[OG Injection] Using single seedImageUrl for ${projectId}`);
          } else if (seedList.length > 0) {
            // Legacy fallback: look up artist image from the global artists collection.
            const primarySeedId = normalizeArtistId(seedList[0]);
            try {
              const artistSnap = await db.collection('artists').doc(primarySeedId).get();
              if (artistSnap.exists) {
                const artistData = artistSnap.data();
                if (artistData.detailsCache) {
                  const parsedDetails = typeof artistData.detailsCache === 'string' ? JSON.parse(artistData.detailsCache) : artistData.detailsCache;
                  if (parsedDetails.imageUrl) {
                    imageUrl = parsedDetails.imageUrl;
                    imageWidth = 600;
                    imageHeight = 600;
                    console.log(`[OG Injection] Legacy fallback: resolved image from artists/${primarySeedId}`);
                  }
                }
              }
            } catch (artistErr) {
              console.error(`[OG Injection] Failed to fetch artist image for ${primarySeedId}:`, artistErr);
            }
          }

          const ogTags = `
    <!-- Dynamic Open Graph Tags -->
    <meta property="og:title" content="${title.replace(/"/g, '&quot;')}" />
    <meta property="og:description" content="${description.replace(/"/g, '&quot;')}" />
    <meta property="og:image" content="${imageUrl}" />
    <meta property="og:image:width" content="${imageWidth}" />
    <meta property="og:image:height" content="${imageHeight}" />
    <meta property="og:type" content="website" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${title.replace(/"/g, '&quot;')}" />
    <meta name="twitter:description" content="${description.replace(/"/g, '&quot;')}" />
    <meta name="twitter:image" content="${imageUrl}" />
  `;
          html = html.replace('</head>', () => `${ogTags}</head>`);
        }
      }
    
    // Ensure Cloud CDN and Firebase Hosting cache the dynamically injected social tags
    res.set('Cache-Control', 'public, max-age=3600, s-maxage=86400');
    res.send(html);
  } catch (err) {
    console.error("[OG Injection Error] Failed to serve index.html:", err);
    res.sendFile(indexPath);
  }
});

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`Zcene Server listening on port ${PORT}`);
});

// server.keepAliveTimeout = 60000;
// server.headersTimeout = 61000;
// server.setTimeout(60000);

setInterval(() => {}, 1000 * 60 * 60); // Keep event loop alive

