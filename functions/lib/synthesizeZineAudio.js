"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.synthesizeZineAudio = exports.DAILY_TTS_SYNTHESIS_CAP = void 0;
exports.getUtcDateKey = getUtcDateKey;
exports.stripLeadingId3v2 = stripLeadingId3v2;
exports.concatMp3Buffers = concatMp3Buffers;
exports.extractFirstDownloadToken = extractFirstDownloadToken;
exports.buildFirebaseStorageDownloadUrl = buildFirebaseStorageDownloadUrl;
exports.executeSynthesizeZineAudio = executeSynthesizeZineAudio;
const crypto_1 = __importDefault(require("crypto"));
const https_1 = require("firebase-functions/v2/https");
const app_1 = require("firebase-admin/app");
const firestore_1 = require("firebase-admin/firestore");
const storage_1 = require("firebase-admin/storage");
const text_to_speech_1 = require("@google-cloud/text-to-speech");
const tokenWallet_1 = require("./tokenWallet");
const zineAudioText_1 = require("./shared/zineAudioText");
exports.DAILY_TTS_SYNTHESIS_CAP = 15;
const VALID_DOC_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
if ((0, app_1.getApps)().length === 0) {
    (0, app_1.initializeApp)();
}
const defaultDb = (0, firestore_1.getFirestore)();
try {
    defaultDb.settings({ ignoreUndefinedProperties: true });
}
catch {
    // Ignore if already configured
}
let cachedTtsClient = null;
function getDefaultTtsClient() {
    if (!cachedTtsClient) {
        cachedTtsClient = new text_to_speech_1.TextToSpeechClient();
    }
    return cachedTtsClient;
}
function getUtcDateKey(nowMs = Date.now()) {
    return new Date(nowMs).toISOString().slice(0, 10);
}
/**
 * Removes a leading ID3v2 tag header (if present) so concatenated MP3 chunks
 * play cleanly without mid-stream metadata frames.
 */
function stripLeadingId3v2(buffer) {
    if (buffer.length >= 10 &&
        buffer[0] === 0x49 && // I
        buffer[1] === 0x44 && // D
        buffer[2] === 0x33 // 3
    ) {
        const syncsafeSize = ((buffer[6] & 0x7f) << 21) |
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
function concatMp3Buffers(buffers) {
    if (buffers.length === 0)
        return Buffer.alloc(0);
    if (buffers.length === 1)
        return buffers[0];
    const parts = buffers.map((buf, idx) => (idx === 0 ? buf : stripLeadingId3v2(buf)));
    return Buffer.concat(parts);
}
function extractFirstDownloadToken(rawTokens) {
    if (typeof rawTokens !== "string")
        return null;
    const first = rawTokens
        .split(",")
        .map((t) => t.trim())
        .find(Boolean);
    return first || null;
}
function buildFirebaseStorageDownloadUrl(bucketName, storagePath, downloadToken) {
    return `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(bucketName)}/o/${encodeURIComponent(storagePath)}?alt=media&token=${encodeURIComponent(downloadToken)}`;
}
async function executeSynthesizeZineAudio(request, deps = {}) {
    const caller = (0, tokenWallet_1.requireAuthenticatedCaller)(request);
    const requestedVoiceRaw = typeof request.data?.voiceId === "string" && request.data.voiceId.trim()
        ? request.data.voiceId.trim()
        : zineAudioText_1.ZINE_AUDIO_VOICE_ID;
    if (!(0, zineAudioText_1.isAllowedZineVoice)(requestedVoiceRaw)) {
        throw new https_1.HttpsError("invalid-argument", "Unsupported narration voice requested.");
    }
    const voiceId = requestedVoiceRaw;
    const rawText = typeof request.data?.text === "string" ? request.data.text : "";
    const cleanedText = (0, zineAudioText_1.prepareZineNarrationText)(rawText);
    if (cleanedText.length < zineAudioText_1.MIN_ZINE_NARRATION_CHARS) {
        throw new https_1.HttpsError("invalid-argument", "Chapter text is too short to narrate.");
    }
    if ((0, zineAudioText_1.utf8ByteLength)(cleanedText) > zineAudioText_1.MAX_ZINE_NARRATION_INPUT_BYTES) {
        throw new https_1.HttpsError("invalid-argument", "Chapter text exceeds the maximum narration length.");
    }
    const db = deps.db || defaultDb;
    const bucket = deps.bucket || (0, storage_1.getStorage)().bucket();
    const nowMs = typeof deps.nowMs === "number" ? deps.nowMs : Date.now();
    const generateToken = deps.generateToken || (() => crypto_1.default.randomUUID());
    const hash = crypto_1.default
        .createHash("sha256")
        .update((0, zineAudioText_1.buildZineAudioHashInput)(cleanedText, voiceId), "utf8")
        .digest("hex");
    const storagePath = (0, zineAudioText_1.buildZineAudioStoragePath)(hash, voiceId);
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
        throw new https_1.HttpsError("unavailable", "Audio narration is temporarily unavailable.");
    }
    // 2b. Anti-rinsing gates for non-admin cold Chirp 3: HD synthesis
    // (cached /z/:id Storage playback already short-circuited in Step 1 above).
    if (!caller.isAdmin) {
        const userSnap = await db.collection("users").doc(caller.uid).get();
        if (!userSnap.exists || !(0, tokenWallet_1.hasPaidAccountEligibility)(userSnap.data())) {
            throw new https_1.HttpsError("failed-precondition", "TTS_ELIGIBILITY_REQUIRED: Audio narration generation is available once you have curated a Zcene or topped up tokens.");
        }
        const rawProjectId = typeof request.data?.projectId === "string" ? request.data.projectId.trim() : "";
        const rawShareId = typeof request.data?.shareId === "string" ? request.data.shareId.trim() : "";
        let sourceSnap = null;
        if (rawProjectId && VALID_DOC_ID_RE.test(rawProjectId)) {
            sourceSnap = await db
                .collection("users")
                .doc(caller.uid)
                .collection("projects")
                .doc(rawProjectId)
                .get();
        }
        else if (rawShareId && VALID_DOC_ID_RE.test(rawShareId)) {
            sourceSnap = await db.collection("sharedZcenes").doc(rawShareId).get();
        }
        if (!sourceSnap || !sourceSnap.exists) {
            throw new https_1.HttpsError("permission-denied", "TTS_SOURCE_NOT_VERIFIED: Could not verify curated Zine chapter for narration.");
        }
        const allowedTexts = (0, zineAudioText_1.extractAllowedZineNarrationTextsFromDoc)(sourceSnap.data());
        if (!allowedTexts.has(cleanedText)) {
            throw new https_1.HttpsError("permission-denied", "TTS_SOURCE_NOT_VERIFIED: Audio narration is restricted to curated Zine chapters.");
        }
    }
    // 3. Atomic daily cold-synthesis quota cap (Admin exempt)
    const dateKey = getUtcDateKey(nowMs);
    const usageRef = db.collection("ttsDailyUsage").doc(caller.uid);
    let reservedQuota = false;
    if (!caller.isAdmin) {
        await db.runTransaction(async (tx) => {
            const usageSnap = await tx.get(usageRef);
            const data = usageSnap.exists ? usageSnap.data() || {} : {};
            const sameDay = data.dateKey === dateKey;
            const currentCount = sameDay ? Math.max(0, Math.floor(Number(data.count) || 0)) : 0;
            if (currentCount >= exports.DAILY_TTS_SYNTHESIS_CAP) {
                throw new https_1.HttpsError("resource-exhausted", "TTS_DAILY_LIMIT_REACHED: Daily audio narration limit reached. Already-cached chapters remain free to play.");
            }
            tx.set(usageRef, {
                dateKey,
                count: currentCount + 1,
                updatedAt: firestore_1.FieldValue.serverTimestamp(),
            }, { merge: true });
        });
        reservedQuota = true;
    }
    const rollbackReservedQuota = async () => {
        if (!reservedQuota)
            return;
        reservedQuota = false;
        try {
            await db.runTransaction(async (tx) => {
                const usageSnap = await tx.get(usageRef);
                if (!usageSnap.exists)
                    return;
                const data = usageSnap.data() || {};
                if (data.dateKey !== dateKey)
                    return;
                const currentCount = Math.max(0, Math.floor(Number(data.count) || 0));
                tx.set(usageRef, {
                    dateKey,
                    count: Math.max(0, currentCount - 1),
                    updatedAt: firestore_1.FieldValue.serverTimestamp(),
                }, { merge: true });
            });
        }
        catch (rollbackErr) {
            console.warn("[synthesizeZineAudio] Failed to roll back daily quota slot:", rollbackErr);
        }
    };
    // 4. Synthesize chunked MP3 via Google Cloud Text-to-Speech Chirp 3: HD
    const chunks = (0, zineAudioText_1.chunkNarrationText)(cleanedText);
    if (chunks.length === 0) {
        await rollbackReservedQuota();
        throw new https_1.HttpsError("invalid-argument", "Chapter text is empty after normalization.");
    }
    let mp3Buffer;
    const downloadToken = generateToken();
    try {
        const ttsClient = deps.ttsClient || getDefaultTtsClient();
        const audioBuffers = [];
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
            const chunkBuf = typeof content === "string"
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
    }
    catch (err) {
        await rollbackReservedQuota();
        if (err instanceof https_1.HttpsError)
            throw err;
        console.error("[synthesizeZineAudio] Synthesis or Storage upload failed:", err?.message || err);
        throw new https_1.HttpsError("internal", "Unable to generate audio narration right now. Please try again.");
    }
    // 5. Record zero-PII cold-synthesis telemetry receipt for Admin Discovery Ledger P&L
    // (non-blocking: a telemetry write failure never breaks or fails audio playback)
    try {
        const generateEventId = deps.generateEventId || (() => crypto_1.default.randomUUID());
        const eventId = generateEventId();
        const characterCount = (0, zineAudioText_1.countTtsBilledCharacters)(chunks);
        const costUsd = (0, zineAudioText_1.computeChirp3HdCostUsd)(characterCount);
        await db
            .collection("adminLedger")
            .doc("system")
            .collection("ttsSyntheses")
            .doc(eventId)
            .set({
            createdAt: firestore_1.FieldValue.serverTimestamp(),
            createdAtMs: nowMs,
            voiceId,
            characterCount,
            chunkCount: chunks.length,
            byteLength: mp3Buffer.length,
            costUsd,
            isAdmin: Boolean(caller.isAdmin),
            audioHashPrefix: hash.slice(0, 12),
        });
    }
    catch (telemetryErr) {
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
exports.synthesizeZineAudio = (0, https_1.onCall)({
    timeoutSeconds: 60,
    memory: "512MiB",
    maxInstances: 10,
    cors: tokenWallet_1.ALLOWED_CORS_ORIGINS,
    enforceAppCheck: tokenWallet_1.ENFORCE_APP_CHECK,
}, async (request) => executeSynthesizeZineAudio(request));
//# sourceMappingURL=synthesizeZineAudio.js.map