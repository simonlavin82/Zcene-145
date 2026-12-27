import crypto from "crypto";
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  ZINE_AUDIO_VOICE_ID,
  MAX_ZINE_NARRATION_INPUT_BYTES,
  TTS_MAX_CHUNK_BYTES,
  CHIRP3_HD_USD_PER_MILLION_CHARS,
  CHIRP3_HD_USD_PER_CHAR,
  countUnicodeCodePoints,
  countTtsBilledCharacters,
  computeChirp3HdCostUsd,
  prepareZineNarrationText,
  chunkNarrationText,
  utf8ByteLength,
  buildZineAudioHashInput,
  buildZineAudioStoragePath,
  sha256HexBrowser,
} from "../../shared/zineAudioText";
import {
  DAILY_TTS_SYNTHESIS_CAP,
  executeSynthesizeZineAudio,
  stripLeadingId3v2,
  concatMp3Buffers,
  buildFirebaseStorageDownloadUrl,
  type StorageBucketLike,
  type TtsClientLike,
} from "../src/synthesizeZineAudio";
import { executeDeleteUserAccount } from "../src/deleteUserAccount";

function makeInMemoryDb(initial: Record<string, Record<string, any>> = {}) {
  const store = new Map<string, Record<string, any>>();
  for (const [k, v] of Object.entries(initial)) {
    store.set(k, { ...v });
  }

  const makeDocRef = (path: string) => ({
    path,
    id: path.split("/").pop() || "",
    get: async () => {
      const data = store.get(path);
      return {
        exists: data !== undefined,
        data: () => (data ? { ...data } : undefined),
        ref: makeDocRef(path),
      };
    },
    set: async (payload: Record<string, any>, opts?: { merge?: boolean }) => {
      const existing = opts?.merge ? store.get(path) || {} : {};
      store.set(path, { ...existing, ...payload });
    },
    delete: async () => {
      store.delete(path);
    },
  });

  const makeCollection = (prefix: string) => ({
    doc: (id: string) => makeDocRef(`${prefix}/${id}`),
    where: () => ({
      get: async () => ({ docs: [] }),
    }),
    get: async () => ({ docs: [] }),
  });

  const db = {
    collection: (name: string) => {
      const base = makeCollection(name);
      return {
        ...base,
        doc: (id: string) => {
          const ref = makeDocRef(`${name}/${id}`);
          return {
            ...ref,
            collection: (sub: string) => makeCollection(`${name}/${id}/${sub}`),
          };
        },
      };
    },
    runTransaction: async (fn: (tx: any) => Promise<any>) => {
      const tx = {
        get: async (ref: any) => ref.get(),
        set: (ref: any, payload: Record<string, any>, opts?: { merge?: boolean }) => {
          const existing = opts?.merge ? store.get(ref.path) || {} : {};
          store.set(ref.path, { ...existing, ...payload });
        },
      };
      return fn(tx);
    },
    batch: () => {
      const ops: Array<() => void> = [];
      return {
        delete: (ref: any) => ops.push(() => store.delete(ref.path)),
        update: (ref: any, payload: Record<string, any>) =>
          ops.push(() => {
            const existing = store.get(ref.path) || {};
            store.set(ref.path, { ...existing, ...payload });
          }),
        commit: async () => {
          ops.forEach((op) => op());
        },
      };
    },
    _store: store,
  };

  return db;
}

function makeInMemoryBucket(name = "zcene-production.firebasestorage.app") {
  const files = new Map<string, { data: Buffer; metadata: Record<string, any> }>();

  const bucket: StorageBucketLike & { _files: typeof files } = {
    name,
    _files: files,
    file: (filePath: string) => ({
      exists: async () => [files.has(filePath)],
      getMetadata: async () => {
        const entry = files.get(filePath);
        return [
          entry
            ? { ...entry.metadata, size: String(entry.data.length) }
            : {},
        ];
      },
      setMetadata: async (nextMeta: Record<string, any>) => {
        const entry = files.get(filePath);
        if (!entry) throw new Error("Object not found");
        entry.metadata = {
          ...entry.metadata,
          ...nextMeta,
          metadata: {
            ...(entry.metadata.metadata || {}),
            ...(nextMeta.metadata || {}),
          },
        };
        return [entry.metadata];
      },
      save: async (data: Buffer, options?: Record<string, any>) => {
        files.set(filePath, {
          data: Buffer.from(data),
          metadata: options?.metadata ? { ...options.metadata } : {},
        });
      },
    }),
  };

  return bucket;
}

describe("Zine Editorial Audio Narration (Chirp 3: HD + Content-Hashed Storage Cache)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("Shared Text Sanitizer, Chunking & Hashing", () => {
    it("strips markdown, converts bullets into spaced sentences, and normalizes legacy em-dashes", () => {
      const raw = [
        "## Pacific Northwest Underground",
        "",
        "**Sunny Day Real Estate** \u2014 anchored on [Sub Pop](https://subpop.com) \u2014 forged a dynamic *mid-90s* sound.",
        "",
        "- **Mineral** extended the Austin blueprint",
        "* **Cap'n Jazz** brought chaotic Midwestern energy!",
        "• **Dischord** set the DIY standard.",
      ].join("\n");

      const cleaned = prepareZineNarrationText(raw);
      expect(cleaned).not.toContain("**");
      expect(cleaned).not.toContain("##");
      expect(cleaned).not.toContain("https://subpop.com");
      expect(cleaned).not.toContain("\u2014");
      expect(cleaned).toContain("Pacific Northwest Underground.");
      expect(cleaned).toContain("Sub Pop");
      expect(cleaned).toContain("Mineral extended the Austin blueprint.");
      expect(cleaned).toContain("Cap'n Jazz brought chaotic Midwestern energy!");
      expect(cleaned).toContain("Dischord set the DIY standard.");
      // Blank-line breaks preserve natural TTS pauses between bullets
      expect(cleaned).toContain("\n\nMineral extended the Austin blueprint.\n\nCap'n Jazz");
    });

    it("produces byte-for-byte identical SHA-256 digests between Web Crypto and Node crypto", async () => {
      const cleaned = prepareZineNarrationText(
        "**Glassjaw** bridged Long Island hardcore and expansive post-hardcore textures."
      );
      const hashInput = buildZineAudioHashInput(cleaned, ZINE_AUDIO_VOICE_ID);
      const webHash = await sha256HexBrowser(hashInput);
      const nodeHash = crypto.createHash("sha256").update(hashInput, "utf8").digest("hex");
      expect(webHash).toBe(nodeHash);
      expect(buildZineAudioStoragePath(webHash)).toBe(
        `zine-audio/${ZINE_AUDIO_VOICE_ID}/${nodeHash}.mp3`
      );
    });

    it("splits long essays strictly along <= 4500 UTF-8 byte chunks without dropping text", () => {
      const sentence = "Independent record labels sustained touring networks across regional underground scenes. ";
      const longEssay = Array.from({ length: 10 }, () => sentence.repeat(10)).join("\n\n");
      expect(utf8ByteLength(longEssay)).toBeGreaterThan(TTS_MAX_CHUNK_BYTES);

      const chunks = chunkNarrationText(longEssay, TTS_MAX_CHUNK_BYTES);
      expect(chunks.length).toBeGreaterThan(1);
      for (const chunk of chunks) {
        expect(utf8ByteLength(chunk)).toBeLessThanOrEqual(TTS_MAX_CHUNK_BYTES);
      }
      expect(chunks.join(" ").replace(/\s+/g, " ").trim()).toBe(
        longEssay.replace(/\s+/g, " ").trim()
      );
    });

    it("strips duplicate leading ID3v2 headers when concatenating multi-chunk MP3 buffers", () => {
      const id3Header = Buffer.from([
        0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x04,
        0x01, 0x02, 0x03, 0x04,
      ]);
      const frame1 = Buffer.from([0xff, 0xfb, 0x90, 0x64]);
      const frame2 = Buffer.from([0xff, 0xfb, 0x90, 0x68]);
      const chunk1 = Buffer.concat([id3Header, frame1]);
      const chunk2 = Buffer.concat([id3Header, frame2]);

      expect(stripLeadingId3v2(chunk2).equals(frame2)).toBe(true);
      const merged = concatMp3Buffers([chunk1, chunk2]);
      expect(merged.equals(Buffer.concat([chunk1, frame2]))).toBe(true);
    });
  });

  describe("executeSynthesizeZineAudio Callable", () => {
    const sampleMarkdown =
      "**Sunny Day Real Estate** emerged from Seattle's early-90s underground with towering dynamics and **Sub Pop** backing.";

    it("rejects unauthenticated callers and disallowed voice IDs", async () => {
      const db = makeInMemoryDb();
      const bucket = makeInMemoryBucket();
      const ttsClient: TtsClientLike = { synthesizeSpeech: vi.fn() };

      await expect(
        executeSynthesizeZineAudio(
          { auth: undefined, data: { text: sampleMarkdown } } as any,
          { db, bucket, ttsClient }
        )
      ).rejects.toThrow(/sign in/i);

      await expect(
        executeSynthesizeZineAudio(
          {
            auth: { uid: "u-1", token: { email: "user@example.com" } },
            data: { text: sampleMarkdown, voiceId: "../evil-voice" },
          } as any,
          { db, bucket, ttsClient }
        )
      ).rejects.toThrow(/unsupported narration voice/i);

      expect(ttsClient.synthesizeSpeech).not.toHaveBeenCalled();
    });

    it("rejects text that is too short or exceeds max narration byte length", async () => {
      const db = makeInMemoryDb();
      const bucket = makeInMemoryBucket();
      const ttsClient: TtsClientLike = { synthesizeSpeech: vi.fn() };

      await expect(
        executeSynthesizeZineAudio(
          { auth: { uid: "u-1", token: {} }, data: { text: "Too short." } } as any,
          { db, bucket, ttsClient }
        )
      ).rejects.toThrow(/too short/i);

      const oversized = "A".repeat(MAX_ZINE_NARRATION_INPUT_BYTES + 200);
      await expect(
        executeSynthesizeZineAudio(
          { auth: { uid: "u-1", token: {} }, data: { text: oversized } } as any,
          { db, bucket, ttsClient }
        )
      ).rejects.toThrow(/maximum narration length/i);
    });

    it("returns cached MP3 on cache hit without calling TTS or charging daily quota", async () => {
      const db = makeInMemoryDb();
      const bucket = makeInMemoryBucket();
      const cleaned = prepareZineNarrationText(sampleMarkdown);
      const hash = crypto
        .createHash("sha256")
        .update(buildZineAudioHashInput(cleaned, ZINE_AUDIO_VOICE_ID), "utf8")
        .digest("hex");
      const storagePath = buildZineAudioStoragePath(hash, ZINE_AUDIO_VOICE_ID);
      const existingData = Buffer.from("cached-mp3-bytes");
      bucket._files.set(storagePath, {
        data: existingData,
        metadata: {
          contentType: "audio/mpeg",
          metadata: { firebaseStorageDownloadTokens: "existing-token-123" },
        },
      });

      const ttsClient: TtsClientLike = { synthesizeSpeech: vi.fn() };
      const res = await executeSynthesizeZineAudio(
        { auth: { uid: "u-1", token: {} }, data: { text: sampleMarkdown } } as any,
        { db, bucket, ttsClient }
      );

      expect(res.cached).toBe(true);
      expect(res.hash).toBe(hash);
      expect(res.byteLength).toBe(existingData.length);
      expect(res.audioUrl).toBe(
        buildFirebaseStorageDownloadUrl(bucket.name, storagePath, "existing-token-123")
      );
      expect(ttsClient.synthesizeSpeech).not.toHaveBeenCalled();
      expect(db._store.has("ttsDailyUsage/u-1")).toBe(false);
    });

    it("backfills firebaseStorageDownloadTokens if a cache-hit object is missing one", async () => {
      const db = makeInMemoryDb();
      const bucket = makeInMemoryBucket();
      const cleaned = prepareZineNarrationText(sampleMarkdown);
      const hash = crypto
        .createHash("sha256")
        .update(buildZineAudioHashInput(cleaned, ZINE_AUDIO_VOICE_ID), "utf8")
        .digest("hex");
      const storagePath = buildZineAudioStoragePath(hash, ZINE_AUDIO_VOICE_ID);
      bucket._files.set(storagePath, {
        data: Buffer.from("cached-no-token"),
        metadata: {
          contentType: "audio/mpeg",
          metadata: { voiceId: ZINE_AUDIO_VOICE_ID },
        },
      });

      const ttsClient: TtsClientLike = { synthesizeSpeech: vi.fn() };
      const res = await executeSynthesizeZineAudio(
        { auth: { uid: "u-1", token: {} }, data: { text: sampleMarkdown } } as any,
        { db, bucket, ttsClient, generateToken: () => "backfilled-uuid-999" }
      );

      expect(res.cached).toBe(true);
      expect(res.audioUrl).toContain("token=backfilled-uuid-999");
      expect(
        bucket._files.get(storagePath)?.metadata?.metadata?.firebaseStorageDownloadTokens
      ).toBe("backfilled-uuid-999");
      expect(ttsClient.synthesizeSpeech).not.toHaveBeenCalled();
    });

    it("counts Unicode code points and computes Chirp 3: HD list-price cost ($30/1M chars)", () => {
      expect(CHIRP3_HD_USD_PER_MILLION_CHARS).toBe(30.0);
      expect(CHIRP3_HD_USD_PER_CHAR).toBe(0.00003);

      // ASCII / Latin BMP: code points match UTF-16 length 1:1
      const latin = "Sunny Day Real Estate shaped Seattle's 90s emo scene.";
      expect(countUnicodeCodePoints(latin)).toBe(latin.length);

      // Astral-plane Unicode character (UTF-16 length 2, Unicode code point count 1)
      const astral = "Hi \u{1F3B8}!";
      expect(astral.length).toBe(6);
      expect(countUnicodeCodePoints(astral)).toBe(5);
      expect(countTtsBilledCharacters([latin, astral])).toBe(latin.length + 5);
      expect(countTtsBilledCharacters([])).toBe(0);

      // Exact list-price math rounded to 6 decimal places
      expect(computeChirp3HdCostUsd(0)).toBe(0);
      expect(computeChirp3HdCostUsd(1_000_000)).toBe(30);
      expect(computeChirp3HdCostUsd(1_000)).toBe(0.03);
      expect(computeChirp3HdCostUsd(1_234)).toBe(0.03702);
    });

    it("synthesizes cold multi-chunk MP3, stores immutable metadata, increments daily quota, and writes one zero-PII ledger receipt", async () => {
      const longParagraph =
        "Regional punk scenes built lasting infrastructure through zines, basement venues, and mail-order record labels. ".repeat(
          48
        );
      const db = makeInMemoryDb({
        "users/u-cold": { email: "listener@example.com", lifetimeTokensSpent: 5 },
        "users/u-cold/projects/proj-cold": { overarchingRationale: longParagraph },
      });
      const bucket = makeInMemoryBucket();
      const synthesizeSpeech = vi.fn().mockResolvedValue([
        { audioContent: Buffer.from([0xff, 0xfb, 0x90, 0x64]) },
      ]);
      const ttsClient: TtsClientLike = { synthesizeSpeech };

      const expectedChunks = chunkNarrationText(prepareZineNarrationText(longParagraph));
      const expectedChars = countTtsBilledCharacters(expectedChunks);
      const expectedCostUsd = computeChirp3HdCostUsd(expectedChars);
      const nowMs = Date.parse("2026-12-25T12:00:00Z");

      const res = await executeSynthesizeZineAudio(
        {
          auth: { uid: "u-cold", token: { email: "listener@example.com" } },
          data: { text: longParagraph, projectId: "proj-cold" },
        } as any,
        {
          db,
          bucket,
          ttsClient,
          nowMs,
          generateToken: () => "new-token-abc",
          generateEventId: () => "evt-cold-001",
        }
      );

      expect(res.cached).toBe(false);
      expect(res.voiceId).toBe(ZINE_AUDIO_VOICE_ID);
      expect(synthesizeSpeech).toHaveBeenCalledTimes(2);
      expect(synthesizeSpeech.mock.calls[0][0]).toMatchObject({
        voice: { languageCode: "en-US", name: ZINE_AUDIO_VOICE_ID },
        audioConfig: { audioEncoding: "MP3" },
      });

      const stored = bucket._files.get(buildZineAudioStoragePath(res.hash, ZINE_AUDIO_VOICE_ID));
      expect(stored).toBeDefined();
      expect(stored?.metadata.cacheControl).toBe("public, max-age=31536000, immutable");
      expect(stored?.metadata.metadata.firebaseStorageDownloadTokens).toBe("new-token-abc");
      expect(res.audioUrl).toContain("token=new-token-abc");

      expect(db._store.get("ttsDailyUsage/u-cold")).toMatchObject({
        dateKey: "2026-12-25",
        count: 1,
      });

      const receipt = db._store.get("adminLedger/system/ttsSyntheses/evt-cold-001");
      expect(receipt).toBeDefined();
      expect(receipt).toMatchObject({
        createdAtMs: nowMs,
        voiceId: ZINE_AUDIO_VOICE_ID,
        characterCount: expectedChars,
        chunkCount: expectedChunks.length,
        byteLength: res.byteLength,
        costUsd: expectedCostUsd,
        isAdmin: false,
        audioHashPrefix: res.hash.slice(0, 12),
      });
      // Strictly zero PII fields on receipt
      for (const piiKey of ["uid", "userEmail", "email", "projectId", "projectName", "text", "audioUrl"]) {
        expect(receipt).not.toHaveProperty(piiKey);
      }
    });

    it("records zero telemetry receipts on standard cache hits, token-backfill cache hits, and TTS failures", async () => {
      const failText = `${sampleMarkdown} Cold failure variant text.`;
      const db = makeInMemoryDb({
        "users/u-fail": { email: "fail@example.com", lifetimeTokensSpent: 5 },
        "users/u-fail/projects/proj-fail": { overarchingRationale: failText },
        "ttsDailyUsage/u-fail": { dateKey: "2026-12-25", count: 1 },
      });
      const bucket = makeInMemoryBucket();
      const cleaned = prepareZineNarrationText(sampleMarkdown);
      const hash = crypto
        .createHash("sha256")
        .update(buildZineAudioHashInput(cleaned, ZINE_AUDIO_VOICE_ID), "utf8")
        .digest("hex");
      const storagePath = buildZineAudioStoragePath(hash, ZINE_AUDIO_VOICE_ID);
      bucket._files.set(storagePath, {
        data: Buffer.from("cached-bytes"),
        metadata: {
          contentType: "audio/mpeg",
          metadata: { firebaseStorageDownloadTokens: "tok-1" },
        },
      });

      const okTts: TtsClientLike = { synthesizeSpeech: vi.fn() };
      await executeSynthesizeZineAudio(
        { auth: { uid: "u-hit", token: {} }, data: { text: sampleMarkdown } } as any,
        { db, bucket, ttsClient: okTts, generateEventId: () => "evt-hit" }
      );

      // Remove token to force backfill cache hit
      bucket._files.set(storagePath, {
        data: Buffer.from("cached-bytes"),
        metadata: { contentType: "audio/mpeg", metadata: {} },
      });
      await executeSynthesizeZineAudio(
        { auth: { uid: "u-hit", token: {} }, data: { text: sampleMarkdown } } as any,
        {
          db,
          bucket,
          ttsClient: okTts,
          generateToken: () => "tok-backfill",
          generateEventId: () => "evt-backfill",
        }
      );

      // Failing cold synthesis rolls back quota and writes no receipt
      const failingTts: TtsClientLike = {
        synthesizeSpeech: vi.fn().mockRejectedValue(new Error("TTS 503")),
      };
      await expect(
        executeSynthesizeZineAudio(
          {
            auth: { uid: "u-fail", token: { email: "fail@example.com" } },
            data: { text: failText, projectId: "proj-fail" },
          } as any,
          {
            db,
            bucket,
            ttsClient: failingTts,
            nowMs: Date.parse("2026-12-25T15:00:00Z"),
            generateEventId: () => "evt-fail",
          }
        )
      ).rejects.toThrow(/Unable to generate audio narration/i);

      const receiptKeys = Array.from(db._store.keys()).filter((k) =>
        k.startsWith("adminLedger/system/ttsSyntheses/")
      );
      expect(receiptKeys).toEqual([]);
      expect(db._store.get("ttsDailyUsage/u-fail")?.count).toBe(1);
    });

    it("logs a warning and still returns audioUrl if writing the TTS telemetry receipt fails", async () => {
      const baseDb = makeInMemoryDb({
        "users/u-resilient": { email: "resilient@example.com", lifetimeTokensSpent: 5 },
        "users/u-resilient/projects/proj-res": { overarchingRationale: sampleMarkdown },
      });
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      const dbWithFailingLedger = {
        ...baseDb,
        collection: (name: string) => {
          const orig = baseDb.collection(name);
          if (name !== "adminLedger") return orig;
          return {
            ...orig,
            doc: (id: string) => {
              const docRef = orig.doc(id);
              return {
                ...docRef,
                collection: (sub: string) => {
                  const subRef = docRef.collection(sub);
                  if (sub !== "ttsSyntheses") return subRef;
                  return {
                    ...subRef,
                    doc: (eventId: string) => ({
                      ...subRef.doc(eventId),
                      set: async () => {
                        throw new Error("Simulated Firestore telemetry outage");
                      },
                    }),
                  };
                },
              };
            },
          };
        },
      };

      const bucket = makeInMemoryBucket();
      const ttsClient: TtsClientLike = {
        synthesizeSpeech: vi.fn().mockResolvedValue([
          { audioContent: Buffer.from([0xff, 0xfb, 0x90, 0x64]) },
        ]),
      };

      const res = await executeSynthesizeZineAudio(
        {
          auth: { uid: "u-resilient", token: { email: "resilient@example.com" } },
          data: { text: sampleMarkdown, projectId: "proj-res" },
        } as any,
        {
          db: dbWithFailingLedger,
          bucket,
          ttsClient,
          generateToken: () => "resilient-tok",
          generateEventId: () => "evt-fail-write",
        }
      );

      expect(res.cached).toBe(false);
      expect(res.audioUrl).toContain("token=resilient-tok");
      expect(warnSpy).toHaveBeenCalledWith(
        "[synthesizeZineAudio] Failed to record TTS telemetry receipt:",
        expect.any(Error)
      );
      warnSpy.mockRestore();
    });

    it("enforces daily cap for standard users, exempts Admin, and rolls back quota on TTS failure", async () => {
      const dateKey = "2026-12-25";
      const nowMs = Date.parse("2026-12-25T15:00:00Z");
      const failChapterText = `${sampleMarkdown} Unique second chapter text for cold miss.`;
      const db = makeInMemoryDb({
        "users/u-capped": { email: "capped@example.com", lifetimeTokensSpent: 10 },
        "users/u-capped/projects/proj-cap": { overarchingRationale: sampleMarkdown },
        "users/u-fail": { email: "fail@example.com", lifetimeTokensSpent: 10 },
        "users/u-fail/projects/proj-fail": { overarchingRationale: failChapterText },
        "ttsDailyUsage/u-capped": { dateKey, count: DAILY_TTS_SYNTHESIS_CAP },
        "ttsDailyUsage/u-fail": { dateKey, count: 3 },
      });
      const bucket = makeInMemoryBucket();
      const ttsClient: TtsClientLike = {
        synthesizeSpeech: vi.fn().mockResolvedValue([
          { audioContent: Buffer.from([0xff, 0xfb, 0x90, 0x64]) },
        ]),
      };

      // Standard user at cap -> blocked
      await expect(
        executeSynthesizeZineAudio(
          { auth: { uid: "u-capped", token: { email: "capped@example.com" } }, data: { text: sampleMarkdown, projectId: "proj-cap" } } as any,
          { db, bucket, ttsClient, nowMs }
        )
      ).rejects.toThrow(/TTS_DAILY_LIMIT_REACHED/);
      expect(ttsClient.synthesizeSpeech).not.toHaveBeenCalled();

      // Admin bypasses cap
      const adminRes = await executeSynthesizeZineAudio(
        {
          auth: {
            uid: "9FBuWDALnNfUAjxV0pRe3RnKwJy1",
            token: { email: "zcene.online@gmail.com", email_verified: true },
          },
          data: { text: sampleMarkdown },
        } as any,
        { db, bucket, ttsClient, nowMs, generateToken: () => "admin-tok" }
      );
      expect(adminRes.cached).toBe(false);
      expect(ttsClient.synthesizeSpeech).toHaveBeenCalledTimes(1);

      // TTS failure rolls back reserved quota slot
      const failingTts: TtsClientLike = {
        synthesizeSpeech: vi.fn().mockRejectedValue(new Error("TTS transient 503")),
      };
      await expect(
        executeSynthesizeZineAudio(
          {
            auth: { uid: "u-fail", token: { email: "fail@example.com" } },
            data: { text: failChapterText, projectId: "proj-fail" },
          } as any,
          { db, bucket, ttsClient: failingTts, nowMs }
        )
      ).rejects.toThrow(/Unable to generate audio narration/i);
      expect(db._store.get("ttsDailyUsage/u-fail")?.count).toBe(3);
    });

    it("sweeps ttsDailyUsage/{uid} during GDPR deleteUserAccount", async () => {
      const nowMs = Date.parse("2026-12-25T16:00:00Z");
      const db = makeInMemoryDb({
        "users/u-del": { email: "del@example.com", tokenBalance: 0 },
        "ttsDailyUsage/u-del": { dateKey: "2026-12-25", count: 4 },
      });
      const auth = { deleteUser: vi.fn().mockResolvedValue(undefined) };

      const result = await executeDeleteUserAccount(
        {
          auth: {
            uid: "u-del",
            token: { email: "del@example.com", auth_time: Math.floor(nowMs / 1000) - 10 },
          },
          data: {},
        } as any,
        { db, auth, nowMs }
      );

      expect(result.ok).toBe(true);
      expect(db._store.has("ttsDailyUsage/u-del")).toBe(false);
      expect(db._store.has("users/u-del")).toBe(false);
    });
  });
});
