import crypto from "crypto";
import { onCall, HttpsError, CallableRequest } from "firebase-functions/v2/https";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { TextToSpeechClient } from "@google-cloud/text-to-speech";
import {
  ALLOWED_CORS_ORIGINS,
  ENFORCE_APP_CHECK,
  hasPaidAccountEligibility,
  requireAuthenticatedCaller,
} from "./tokenWallet";
import {
  ZINE_AUDIO_VOICE_ID,
  MIN_ZINE_NARRATION_CHARS,
  MAX_ZINE_NARRATION_INPUT_BYTES,
  utf8ByteLength,
  isAllowedZineVoice,
  prepareZineNarrationText,
  extractAllowedZineNarrationTextsFromDoc,
  chunkNarrationText,
  buildZineAudioHashInput,
  buildZineAudioStoragePath,
  countTtsBilledCharacters,
  computeChirp3HdCostUsd,
} from "./shared/zineAudioText";

export const DAILY_TTS_SYNTHESIS_CAP = 15;
const VALID_DOC_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

if (getApps().length === 0) {
  initializeApp();
}

const defaultDb = getFirestore();
try {
  defaultDb.settings({ ignoreUndefinedProperties: true });
} catch {
  // Ignore if already configured
}

let cachedTtsClient: TextToSpeechClient | null = null;
function getDefaultTtsClient(): TextToSpeechClient {
  if (!cachedTtsClient) {
    cachedTtsClient = new TextToSpeechClient();
  }
  return cachedTtsClient;
}

export function getUtcDateKey(nowMs: number = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

/**
 * Removes a leading ID3v2 tag header (if present) so concatenated MP3 chunks
 * play cleanly without mid-stream metadata frames.
 */
export function stripLeadingId3v2(buffer: Buffer): Buffer {
  if (
    buffer.length >= 10 &&
    buffer[0] === 0x49 && // I
    buffer[1] === 0x44 && // D
    buffer[2] === 0x33 // 3
  ) {
    const syncsafeSize =
      ((buffer[6] & 0x7f) << 21) |
      ((buffer[7] & 0x7f) << 14) |
      ((buffer[8] & 0x7f) << 7) |
      (buffer[9] & 0x7f);
    const totalHeaderBytes = 10 + syncsafeSize;
    if (totalHeaderBytes < buffer.length) {
      return buffer.subarray(totalHeaderBytes);
    }
  }
  return buffer;
}

export function concatMp3Buffers(buffers: Buffer[]): Buffer {
  if (buffers.length === 0) return Buffer.alloc(0);
  if (buffers.length === 1) return buffers[0];
  const parts = buffers.map((buf, idx) => (idx === 0 ? buf : stripLeadingId3v2(buf)));
  return Buffer.concat(parts);
}

export function extractFirstDownloadToken(rawTokens: unknown): string | null {
  if (typeof rawTokens !== "string") return null;
  const first = rawTokens
    .split(",")
    .map((t) => t.trim())
    .find(Boolean);
  return first || null;
}

export function buildFirebaseStorageDownloadUrl(
  bucketName: string,
  storagePath: string,
  downloadToken: string
): string {
  return `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(
    bucketName
  )}/o/${encodeURIComponent(storagePath)}?alt=media&token=${encodeURIComponent(downloadToken)}`;
}

export interface StorageFileLike {
  exists: () => Promise<[boolean]>;
  getMetadata: () => Promise<[Record<string, any>]>;
  setMetadata: (metadata: Record<string, any>) => Promise<any>;
  save: (data: Buffer, options?: Record<string, any>) => Promise<any>;
}

export interface StorageBucketLike {
  name: string;
  file: (path: string) => StorageFileLike;
}

export interface TtsClientLike {
  synthesizeSpeech: (request: {
    input: { text: string };
    voice: { languageCode: string; name: string };
    audioConfig: { audioEncoding: "MP3" };
  }) => Promise<[{ audioContent?: Uint8Array | string | null }, ...any[]]>;
}

export interface SynthesizeZineAudioDeps {
  db?: any;
  bucket?: StorageBucketLike;
  ttsClient?: TtsClientLike;
  nowMs?: number;
  generateToken?: () => string;
  generateEventId?: () => string;
}

export interface SynthesizeZineAudioResult {
  audioUrl: string;
  hash: string;
  voiceId: string;
  cached: boolean;
  byteLength: number;
}

export async function executeSynthesizeZineAudio(
  request: CallableRequest<any>,
  deps: SynthesizeZineAudioDeps = {}
): Promise<SynthesizeZineAudioResult> {
  const caller = requireAuthenticatedCaller(request);

  const requestedVoiceRaw =
    typeof request.data?.voiceId === "string" && request.data.voiceId.trim()
      ? request.data.voiceId.trim()
      : ZINE_AUDIO_VOICE_ID;
  if (!isAllowedZineVoice(requestedVoiceRaw)) {
    throw new HttpsError(
      "invalid-argument",
      "Unsupported narration voice requested."
    );
  }
  const voiceId = requestedVoiceRaw;

  const rawText = typeof request.data?.text === "string" ? request.data.text : "";
  const cleanedText = prepareZineNarrationText(rawText);
  if (cleanedText.length < MIN_ZINE_NARRATION_CHARS) {
    throw new HttpsError(
      "invalid-argument",
      "Chapter text is too short to narrate."
    );
  }
  if (utf8ByteLength(cleanedText) > MAX_ZINE_NARRATION_INPUT_BYTES) {
    throw new HttpsError(
      "invalid-argument",
      "Chapter text exceeds the maximum narration length."
    );
  }

  const db = deps.db || defaultDb;
  const bucket: StorageBucketLike = deps.bucket || (getStorage().bucket() as unknown as StorageBucketLike);
  const nowMs = typeof deps.nowMs === "number" ? deps.nowMs : Date.now();
  const generateToken = deps.generateToken || (() => crypto.randomUUID());

  const hash = crypto
    .createHash("sha256")
    .update(buildZineAudioHashInput(cleanedText, voiceId), "utf8")
    .digest("hex");
  const storagePath = buildZineAudioStoragePath(hash, voiceId);
  const file = bucket.file(storagePath);

  // 1. Cache-hit short-circuit with resilient download-token backfill
  const [exists] = await file.exists();
  if (exists) {
    const [meta] = await file.getMetadata();
    const customMeta = meta?.metadata && typeof meta.metadata === "object" ? meta.metadata : {};
    let downloadToken = extractFirstDownloadToken(customMeta.firebaseStorageDownloadTokens);

    if (!downloadToken) {
      downloadToken = generateToken();
      await file.setMetadata({
        metadata: {
          ...customMeta,
          firebaseStorageDownloadTokens: downloadToken,
        },
      });
    }

    return {
      audioUrl: buildFirebaseStorageDownloadUrl(bucket.name, storagePath, downloadToken),
      hash,
      voiceId,
      cached: true,
      byteLength: Number(meta?.size) || 0,
    };
  }

  // 2. Optional master kill switch via adminLedger/system
  const systemSnap = await db.collection("adminLedger").doc("system").get();
  if (systemSnap.exists && systemSnap.data()?.ttsEnabled === false) {
    throw new HttpsError("unavailable", "Audio narration is temporarily unavailable.");
  }

  // 2b. Anti-rinsing gates for non-admin cold Chirp 3: HD synthesis
  // (cached /z/:id Storage playback already short-circuited in Step 1 above).
  if (!caller.isAdmin) {
    const userSnap = await db.collection("users").doc(caller.uid).get();
    if (!userSnap.exists || !hasPaidAccountEligibility(userSnap.data())) {
      throw new HttpsError(
        "failed-precondition",
        "TTS_ELIGIBILITY_REQUIRED: Audio narration generation is available once you have curated a Zcene or topped up tokens."
      );
    }

    const rawProjectId =
      typeof request.data?.projectId === "string" ? request.data.projectId.trim() : "";
    const rawShareId =
      typeof request.data?.shareId === "string" ? request.data.shareId.trim() : "";

    let sourceSnap: any = null;
    if (rawProjectId && VALID_DOC_ID_RE.test(rawProjectId)) {
      sourceSnap = await db
        .collection("users")
        .doc(caller.uid)
        .collection("projects")
        .doc(rawProjectId)
        .get();
    } else if (rawShareId && VALID_DOC_ID_RE.test(rawShareId)) {
      sourceSnap = await db.collection("sharedZcenes").doc(rawShareId).get();
    }

    if (!sourceSnap || !sourceSnap.exists) {
      throw new HttpsError(
        "permission-denied",
        "TTS_SOURCE_NOT_VERIFIED: Could not verify curated Zine chapter for narration."
      );
    }

    const allowedTexts = extractAllowedZineNarrationTextsFromDoc(sourceSnap.data());
    if (!allowedTexts.has(cleanedText)) {
      throw new HttpsError(
        "permission-denied",
        "TTS_SOURCE_NOT_VERIFIED: Audio narration is restricted to curated Zine chapters."
      );
    }
  }

  // 3. Atomic daily cold-synthesis quota cap (Admin exempt)
  const dateKey = getUtcDateKey(nowMs);
  const usageRef = db.collection("ttsDailyUsage").doc(caller.uid);
  let reservedQuota = false;

  if (!caller.isAdmin) {
    await db.runTransaction(async (tx: any) => {
      const usageSnap = await tx.get(usageRef);
      const data = usageSnap.exists ? usageSnap.data() || {} : {};
      const sameDay = data.dateKey === dateKey;
      const currentCount = sameDay ? Math.max(0, Math.floor(Number(data.count) || 0)) : 0;

      if (currentCount >= DAILY_TTS_SYNTHESIS_CAP) {
        throw new HttpsError(
          "resource-exhausted",
          "TTS_DAILY_LIMIT_REACHED: Daily audio narration limit reached. Already-cached chapters remain free to play."
        );
      }

      tx.set(
        usageRef,
        {
          dateKey,
          count: currentCount + 1,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    });
    reservedQuota = true;
  }

  const rollbackReservedQuota = async () => {
    if (!reservedQuota) return;
    reservedQuota = false;
    try {
      await db.runTransaction(async (tx: any) => {
        const usageSnap = await tx.get(usageRef);
        if (!usageSnap.exists) return;
        const data = usageSnap.data() || {};
        if (data.dateKey !== dateKey) return;
        const currentCount = Math.max(0, Math.floor(Number(data.count) || 0));
        tx.set(
          usageRef,
          {
            dateKey,
            count: Math.max(0, currentCount - 1),
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      });
    } catch (rollbackErr) {
      console.warn("[synthesizeZineAudio] Failed to roll back daily quota slot:", rollbackErr);
    }
  };

  // 4. Synthesize chunked MP3 via Google Cloud Text-to-Speech Chirp 3: HD
  const chunks = chunkNarrationText(cleanedText);
  if (chunks.length === 0) {
    await rollbackReservedQuota();
    throw new HttpsError("invalid-argument", "Chapter text is empty after normalization.");
  }

  let mp3Buffer: Buffer;
  const downloadToken = generateToken();

  try {
    const ttsClient = deps.ttsClient || getDefaultTtsClient();
    const audioBuffers: Buffer[] = [];

    for (const chunk of chunks) {
      const [response] = await ttsClient.synthesizeSpeech({
        input: { text: chunk },
        voice: {
          languageCode: "en-US",
          name: voiceId,
        },
        audioConfig: {
          audioEncoding: "MP3",
        },
      });
      const content = response?.audioContent;
      if (!content) {
        throw new Error("Empty audioContent returned by Text-to-Speech API.");
      }
      const chunkBuf =
        typeof content === "string"
          ? Buffer.from(content, "base64")
          : Buffer.from(content);
      audioBuffers.push(chunkBuf);
    }

    mp3Buffer = concatMp3Buffers(audioBuffers);
    if (mp3Buffer.length === 0) {
      throw new Error("Synthesized MP3 buffer was empty.");
    }

    await file.save(mp3Buffer, {
      resumable: false,
      metadata: {
        contentType: "audio/mpeg",
        cacheControl: "public, max-age=31536000, immutable",
        metadata: {
          firebaseStorageDownloadTokens: downloadToken,
          voiceId,
          sha256: hash,
        },
      },
    });
  } catch (err: any) {
    await rollbackReservedQuota();
    if (err instanceof HttpsError) throw err;
    console.error("[synthesizeZineAudio] Synthesis or Storage upload failed:", err?.message || err);
    throw new HttpsError(
      "internal",
      "Unable to generate audio narration right now. Please try again."
    );
  }

  // 5. Record zero-PII cold-synthesis telemetry receipt for Admin Discovery Ledger P&L
  // (non-blocking: a telemetry write failure never breaks or fails audio playback)
  try {
    const generateEventId = deps.generateEventId || (() => crypto.randomUUID());
    const eventId = generateEventId();
    const characterCount = countTtsBilledCharacters(chunks);
    const costUsd = computeChirp3HdCostUsd(characterCount);

    await db
      .collection("adminLedger")
      .doc("system")
      .collection("ttsSyntheses")
      .doc(eventId)
      .set({
        createdAt: FieldValue.serverTimestamp(),
        createdAtMs: nowMs,
        voiceId,
        characterCount,
        chunkCount: chunks.length,
        byteLength: mp3Buffer.length,
        costUsd,
        isAdmin: Boolean(caller.isAdmin),
        audioHashPrefix: hash.slice(0, 12),
      });
  } catch (telemetryErr) {
    console.warn("[synthesizeZineAudio] Failed to record TTS telemetry receipt:", telemetryErr);
  }

  return {
    audioUrl: buildFirebaseStorageDownloadUrl(bucket.name, storagePath, downloadToken),
    hash,
    voiceId,
    cached: false,
    byteLength: mp3Buffer.length,
  };
}

export const synthesizeZineAudio = onCall(
  {
    timeoutSeconds: 60,
    memory: "512MiB",
    maxInstances: 10,
    cors: ALLOWED_CORS_ORIGINS,
    enforceAppCheck: ENFORCE_APP_CHECK,
  },
  async (request) => executeSynthesizeZineAudio(request)
);
