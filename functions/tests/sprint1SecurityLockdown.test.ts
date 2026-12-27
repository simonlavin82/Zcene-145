import fs from "fs";
import path from "path";
import crypto from "crypto";
import { describe, it, expect, vi } from "vitest";
import {
  ZINE_AUDIO_VOICE_ID,
  prepareZineNarrationText,
  sanitizeZineEditorialMarkdown,
  extractAllowedZineNarrationTextsFromDoc,
  buildZineAudioHashInput,
  buildZineAudioStoragePath,
} from "../../shared/zineAudioText";
import {
  DAILY_TTS_SYNTHESIS_CAP,
  executeSynthesizeZineAudio,
  type StorageBucketLike,
  type TtsClientLike,
} from "../src/synthesizeZineAudio";
import {
  DAILY_JIT_HEAL_CAP,
  executeHealOrphanedAsset,
} from "../src/healOrphanedAsset";
import { executeDeleteUserAccount } from "../src/deleteUserAccount";
import { ALLOWED_CORS_ORIGINS, hasPaidAccountEligibility } from "../src/tokenWallet";

function makeInMemoryDb(initial: Record<string, Record<string, any>> = {}) {
  const store = new Map<string, Record<string, any>>();
  for (const [k, v] of Object.entries(initial)) {
    store.set(k, { ...v });
  }

  const makeDocRef = (docPath: string) => ({
    path: docPath,
    id: docPath.split("/").pop() || "",
    get: async () => {
      const data = store.get(docPath);
      return {
        exists: data !== undefined,
        data: () => (data ? { ...data } : undefined),
        ref: makeDocRef(docPath),
      };
    },
    set: async (payload: Record<string, any>, opts?: { merge?: boolean }) => {
      const existing = opts?.merge ? store.get(docPath) || {} : {};
      store.set(docPath, { ...existing, ...payload });
    },
    update: async (payload: Record<string, any>) => {
      const existing = store.get(docPath) || {};
      store.set(docPath, { ...existing, ...payload });
    },
    delete: async () => {
      store.delete(docPath);
    },
    collection: (sub: string) => makeCollection(`${docPath}/${sub}`),
  });

  const makeCollection = (prefix: string): any => ({
    doc: (id: string) => makeDocRef(`${prefix}/${id}`),
    where: () => ({
      count: () => ({
        get: async () => ({ data: () => ({ count: 0 }) }),
      }),
      get: async () => ({ docs: [] }),
    }),
    get: async () => ({ docs: [] }),
    add: async (payload: Record<string, any>) => {
      const id = `auto_${store.size + 1}`;
      store.set(`${prefix}/${id}`, { ...payload });
      return makeDocRef(`${prefix}/${id}`);
    },
  });

  const db = {
    collection: (name: string) => makeCollection(name),
    runTransaction: async (fn: (tx: any) => Promise<any>) => {
      const tx = {
        get: async (ref: any) => ref.get(),
        set: (ref: any, payload: Record<string, any>, opts?: { merge?: boolean }) => {
          const existing = opts?.merge ? store.get(ref.path) || {} : {};
          store.set(ref.path, { ...existing, ...payload });
        },
        update: (ref: any, payload: Record<string, any>) => {
          const existing = store.get(ref.path) || {};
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
        commit: async () => ops.forEach((op) => op()),
      };
    },
    _store: store,
  };

  return db;
}

function makeInMemoryBucket(name = "zcene-production.firebasestorage.app"): StorageBucketLike & {
  _files: Map<string, { data: Buffer; metadata: Record<string, any> }>;
} {
  const files = new Map<string, { data: Buffer; metadata: Record<string, any> }>();
  return {
    name,
    _files: files,
    file: (filePath: string) => ({
      exists: async () => [files.has(filePath)],
      getMetadata: async () => {
        const entry = files.get(filePath);
        return [entry ? { ...entry.metadata, size: String(entry.data.length) } : {}];
      },
      setMetadata: async (nextMeta: Record<string, any>) => {
        const entry = files.get(filePath);
        if (!entry) throw new Error("Object not found");
        entry.metadata = {
          ...entry.metadata,
          ...nextMeta,
          metadata: { ...(entry.metadata.metadata || {}), ...(nextMeta.metadata || {}) },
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
}

const readFnFile = (rel: string) => fs.readFileSync(path.resolve(__dirname, "..", rel), "utf8");

describe("Sprint 1 Backend Anti-Rinsing & Infrastructure Lockdown", () => {
  it("disables ALLOW_SIMULATED_TOPUP in functions/.env", () => {
    const envSrc = readFnFile(".env");
    expect(envSrc).toContain("ALLOW_SIMULATED_TOPUP=false");
    expect(envSrc).not.toContain("ALLOW_SIMULATED_TOPUP=true");
  });

  it("sets explicit ALLOWED_CORS_ORIGINS and hasPaidAccountEligibility helper", () => {
    expect(ALLOWED_CORS_ORIGINS).toContain("https://zcene.online");
    expect(ALLOWED_CORS_ORIGINS).toContain("https://www.zcene.online");
    expect(hasPaidAccountEligibility(null)).toBe(false);
    expect(hasPaidAccountEligibility({ tokenBalance: 0, lifetimeTokensPurchased: 0, lifetimeTokensSpent: 0 })).toBe(false);
    expect(hasPaidAccountEligibility({ lifetimeTokensSpent: 5 })).toBe(true);
    expect(hasPaidAccountEligibility({ lifetimeTokensPurchased: 50 })).toBe(true);
    expect(hasPaidAccountEligibility({ tokenBalance: 10 })).toBe(true);
  });

  it("hardens synthesizeZineAudio against 0-token burner accounts and arbitrary unverified text while preserving cached /z/:id playback", async () => {
    expect(DAILY_TTS_SYNTHESIS_CAP).toBe(15);

    const essayRaw =
      "Dc hardcore evolved through Dischord Records.<br><br>Bands like Fugazi connected basement venues to independent distribution networks.";
    const sanitizedEssay = sanitizeZineEditorialMarkdown(essayRaw);
    const cleanedEssay = prepareZineNarrationText(sanitizedEssay);
    const hash = crypto
      .createHash("sha256")
      .update(buildZineAudioHashInput(cleanedEssay, ZINE_AUDIO_VOICE_ID), "utf8")
      .digest("hex");

    const db = makeInMemoryDb({
      "users/u-burner": { email: "burner@example.com", tokenBalance: 0, lifetimeTokensPurchased: 0, lifetimeTokensSpent: 0 },
      "users/u-paid": { email: "paid@example.com", tokenBalance: 0, lifetimeTokensSpent: 5 },
      "users/u-paid/projects/proj-real": {
        scenes: [
          {
            sceneId: "scene-1",
            synthesisRationale: essayRaw,
            graphData: { nodes: [{ id: "fugazi-us" }] },
          },
        ],
      },
      "sharedZcenes/share-real": {
        overarchingRationale: "Shared multi-scene essay connecting Seattle post-punk studios with Olympia indie labels.",
      },
    });
    const bucket = makeInMemoryBucket();
    const ttsClient: TtsClientLike = {
      synthesizeSpeech: vi.fn().mockResolvedValue([{ audioContent: Buffer.from([0xff, 0xfb, 0x90, 0x64]) }]),
    };

    // 1. 0-token burner rejected on cold synthesis
    await expect(
      executeSynthesizeZineAudio(
        {
          auth: { uid: "u-burner", token: { email: "burner@example.com" } },
          data: { text: sanitizedEssay, projectId: "proj-real" },
        } as any,
        { db, bucket, ttsClient }
      )
    ).rejects.toThrow(/TTS_ELIGIBILITY_REQUIRED/);
    expect(ttsClient.synthesizeSpeech).not.toHaveBeenCalled();

    // 2. Paid user rejected for arbitrary non-Zine text
    await expect(
      executeSynthesizeZineAudio(
        {
          auth: { uid: "u-paid", token: { email: "paid@example.com" } },
          data: { text: "Please narrate this arbitrary pirate novel chapter unrelated to any Zcene.", projectId: "proj-real" },
        } as any,
        { db, bucket, ttsClient }
      )
    ).rejects.toThrow(/TTS_SOURCE_NOT_VERIFIED/);
    expect(ttsClient.synthesizeSpeech).not.toHaveBeenCalled();

    // 3. Paid user succeeds on valid project scene using exact sanitizeZineEditorialMarkdown parity
    const projectRes = await executeSynthesizeZineAudio(
      {
        auth: { uid: "u-paid", token: { email: "paid@example.com" } },
        data: { text: sanitizedEssay, projectId: "proj-real" },
      } as any,
      { db, bucket, ttsClient, generateToken: () => "tok-proj" }
    );
    expect(projectRes.cached).toBe(false);
    expect(projectRes.hash).toBe(hash);

    // 4. Paid user succeeds on valid sharedZcenes (/z/:id) essay
    const shareRes = await executeSynthesizeZineAudio(
      {
        auth: { uid: "u-paid", token: { email: "paid@example.com" } },
        data: {
          text: "Shared multi-scene essay connecting Seattle post-punk studios with Olympia indie labels.",
          shareId: "share-real",
        },
      } as any,
      { db, bucket, ttsClient, generateToken: () => "tok-share" }
    );
    expect(shareRes.cached).toBe(false);

    // 5. Already-cached chapter plays back immediately even for a 0-token user with zero TTS calls
    const cachedHit = await executeSynthesizeZineAudio(
      {
        auth: { uid: "u-burner", token: { email: "burner@example.com" } },
        data: { text: sanitizedEssay },
      } as any,
      { db, bucket, ttsClient }
    );
    expect(cachedHit.cached).toBe(true);
    expect(bucket._files.has(buildZineAudioStoragePath(hash, ZINE_AUDIO_VOICE_ID))).toBe(true);

    // Parity helper extracts both sanitized and raw candidates
    const allowed = extractAllowedZineNarrationTextsFromDoc({
      scenes: JSON.stringify([{ sceneId: "scene-1", synthesisRationale: essayRaw, graphData: { nodes: [] } }]),
    });
    expect(allowed.has(cleanedEssay)).toBe(true);
  });

  it("hardens healOrphanedAsset with input caps, paid eligibility, and jitDailyUsage cap, and sweeps jitDailyUsage on account deletion", async () => {
    expect(DAILY_JIT_HEAL_CAP).toBe(5);
    const nowMs = Date.parse("2026-12-27T10:00:00Z");
    const dateKey = "2026-12-27";
    const db = makeInMemoryDb({
      "users/u-burner": { email: "burner@example.com", tokenBalance: 0, lifetimeTokensSpent: 0 },
      "users/u-capped": { email: "capped@example.com", tokenBalance: 0, lifetimeTokensSpent: 5 },
      "jitDailyUsage/u-capped": { dateKey, count: DAILY_JIT_HEAL_CAP },
      "users/u-del": { email: "del@example.com", tokenBalance: 0 },
      "jitDailyUsage/u-del": { dateKey, count: 2 },
    });

    // Oversized entityId rejected
    await expect(
      executeHealOrphanedAsset(
        {
          auth: { uid: "u-capped", token: { email: "capped@example.com" } },
          data: { entityId: "a".repeat(129), entityType: "artist" },
        } as any,
        { db, nowMs }
      )
    ).rejects.toThrow(/entityId/i);

    // Invalid entityType rejected
    await expect(
      executeHealOrphanedAsset(
        {
          auth: { uid: "u-capped", token: { email: "capped@example.com" } },
          data: { entityId: "fugazi-us", entityType: "album" },
        } as any,
        { db, nowMs }
      )
    ).rejects.toThrow(/entityType/i);

    // 0-token burner rejected
    await expect(
      executeHealOrphanedAsset(
        {
          auth: { uid: "u-burner", token: { email: "burner@example.com" } },
          data: { entityId: "fugazi-us", entityType: "artist" },
        } as any,
        { db, nowMs }
      )
    ).rejects.toThrow(/JIT_ELIGIBILITY_REQUIRED/);

    // Daily cap enforced for paid user
    const prevKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = "test-placeholder-key";
    try {
      await expect(
        executeHealOrphanedAsset(
          {
            auth: { uid: "u-capped", token: { email: "capped@example.com" } },
            data: { entityId: "missing-band-us", entityType: "artist" },
          } as any,
          { db, nowMs }
        )
      ).rejects.toThrow(/JIT_DAILY_LIMIT_REACHED/);
    } finally {
      if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = prevKey;
    }

    // GDPR deleteUserAccount sweeps jitDailyUsage/{uid}
    const auth = { deleteUser: vi.fn().mockResolvedValue(undefined) };
    const delRes = await executeDeleteUserAccount(
      {
        auth: { uid: "u-del", token: { email: "del@example.com", auth_time: Math.floor(nowMs / 1000) - 10 } },
        data: {},
      } as any,
      { db, auth, nowMs }
    );
    expect(delRes.ok).toBe(true);
    expect(db._store.has("jitDailyUsage/u-del")).toBe(false);
  });

  it("wires maxInstances, ALLOWED_CORS_ORIGINS, and payload caps across Cloud Functions", () => {
    const tokenWalletSrc = readFnFile("src/tokenWallet.ts");
    const pipelineSrc = readFnFile("src/executeCurationPipeline.ts");
    const jobSrc = readFnFile("src/processCurationJob.ts");
    const ttsSrc = readFnFile("src/synthesizeZineAudio.ts");
    const healSrc = readFnFile("src/healOrphanedAsset.ts");
    const delSrc = readFnFile("src/deleteUserAccount.ts");
    const betaSrc = readFnFile("src/verifyBetaPassword.ts");
    const alertSrc = readFnFile("src/notifyAdminOnCurationFailure.ts");
    const reaperSrc = readFnFile("src/reapStaleCurationJobs.ts");

    expect((tokenWalletSrc.match(/cors:\s*ALLOWED_CORS_ORIGINS/g) || []).length).toBe(4);
    expect((tokenWalletSrc.match(/maxInstances:\s*\d+/g) || []).length).toBe(4);
    expect((pipelineSrc.match(/cors:\s*ALLOWED_CORS_ORIGINS/g) || []).length).toBe(2);
    expect((pipelineSrc.match(/maxInstances:\s*20/g) || []).length).toBe(2);
    expect(pipelineSrc).toContain("payload.artists.length > 600");
    expect(pipelineSrc).toContain("seed.length > 160");
    expect(jobSrc).toContain("maxInstances: 20");
    expect(ttsSrc).toContain("maxInstances: 10");
    expect(ttsSrc).toContain("cors: ALLOWED_CORS_ORIGINS");
    expect(healSrc).toContain("maxInstances: 10");
    expect(healSrc).toContain("cors: ALLOWED_CORS_ORIGINS");
    expect(delSrc).toContain("maxInstances: 5");
    expect(delSrc).toContain("cors: ALLOWED_CORS_ORIGINS");
    expect(betaSrc).toContain("maxInstances: 10");
    expect(betaSrc).toContain("cors: ALLOWED_CORS_ORIGINS");
    expect(betaSrc).toContain("password.length > 128");
    expect(alertSrc).toContain("maxInstances: 5");
    expect(reaperSrc).toContain("maxInstances: 1");
  });
});
