import { describe, it, expect, vi, beforeEach } from 'vitest';

const { store, mockFirestoreDb, resetMockCounter } = vi.hoisted(() => {
  const store = new Map<string, Record<string, any>>();
  let autoDocCounter = 0;

  function cloneVal(v: any): any {
    if (v === null || v === undefined || typeof v !== 'object') return v;
    if (typeof v.toMillis === 'function') return v;
    if (v.__sentinel) return v;
    if (Array.isArray(v)) return v.map(cloneVal);
    const out: Record<string, any> = {};
    for (const k of Object.keys(v)) {
      if (v[k] !== undefined) out[k] = cloneVal(v[k]);
    }
    return out;
  }

  function applyData(existing: Record<string, any> | undefined, incoming: Record<string, any>, merge: boolean): Record<string, any> {
    const base = merge && existing ? cloneVal(existing) : {};
    for (const [k, rawVal] of Object.entries(incoming)) {
      if (rawVal === undefined) continue;
      if (rawVal && rawVal.__sentinel === 'delete') {
        if (k.includes('.')) {
          const [rootKey, ...restPath] = k.split('.');
          if (base[rootKey] && typeof base[rootKey] === 'object' && restPath.length === 1) {
            delete base[rootKey][restPath[0]];
          }
        } else {
          delete base[k];
        }
        continue;
      }
      if (rawVal && rawVal.__sentinel === 'increment') {
        base[k] = (Number(base[k]) || 0) + rawVal.amount;
      } else if (rawVal && rawVal.__sentinel === 'serverTimestamp') {
        base[k] = { toMillis: () => Date.now(), seconds: Math.floor(Date.now() / 1000) };
      } else {
        base[k] = cloneVal(rawVal);
      }
    }
    return base;
  }

  function makeDocRef(docPath: string) {
    const parts = docPath.split('/');
    const id = parts[parts.length - 1];
    const ref: any = {
      id,
      path: docPath,
      collection: (sub: string) => makeCollectionRef(`${docPath}/${sub}`),
      get: async () => {
        const data = store.get(docPath);
        return {
          id,
          ref,
          exists: data !== undefined,
          data: () => (data !== undefined ? cloneVal(data) : undefined),
        };
      },
      set: async (data: Record<string, any>, opts?: { merge?: boolean }) => {
        store.set(docPath, applyData(store.get(docPath), data, Boolean(opts?.merge)));
      },
      update: async (data: Record<string, any>) => {
        const existing = store.get(docPath);
        if (!existing) throw new Error(`NOT_FOUND: ${docPath}`);
        store.set(docPath, applyData(existing, data, true));
      },
      delete: async () => {
        store.delete(docPath);
      },
    };
    return ref;
  }

  function makeCollectionRef(colPath: string) {
    return {
      doc: (docId?: string) => {
        const resolvedId = docId || `auto_${++autoDocCounter}`;
        return makeDocRef(`${colPath}/${resolvedId}`);
      },
      where: (field: string, op: string, value: any) => ({
        limit: () => ({
          get: async () => {
            const docs: any[] = [];
            const prefix = `${colPath}/`;
            for (const [k, v] of store.entries()) {
              if (!k.startsWith(prefix)) continue;
              if (k.slice(prefix.length).includes('/')) continue;
              const fVal = typeof v[field]?.toMillis === 'function' ? v[field].toMillis() : v[field];
              const cmpVal = typeof value?.toMillis === 'function' ? value.toMillis() : value;
              if (op === '<=' && fVal <= cmpVal) {
                const id = k.slice(prefix.length);
                docs.push({ id, ref: makeDocRef(k), exists: true, data: () => cloneVal(v) });
              }
            }
            return { empty: docs.length === 0, size: docs.length, docs };
          },
        }),
      }),
    };
  }

  let txChain: Promise<any> = Promise.resolve();

  const mockFirestoreDb = {
    settings: vi.fn(),
    collection: (name: string) => makeCollectionRef(name),
    runTransaction: async <T,>(fn: (tx: any) => Promise<T>): Promise<T> => {
      const run = async () => {
        const stagedOps: Array<() => void> = [];
        const tx = {
          get: async (ref: any) => ref.get(),
          set: (ref: any, data: Record<string, any>, opts?: { merge?: boolean }) => {
            stagedOps.push(() => {
              store.set(ref.path, applyData(store.get(ref.path), data, Boolean(opts?.merge)));
            });
          },
          update: (ref: any, data: Record<string, any>) => {
            stagedOps.push(() => {
              const existing = store.get(ref.path);
              if (!existing) throw new Error(`NOT_FOUND: ${ref.path}`);
              store.set(ref.path, applyData(existing, data, true));
            });
          },
          delete: (ref: any) => {
            stagedOps.push(() => {
              store.delete(ref.path);
            });
          },
        };
        const res = await fn(tx);
        for (const op of stagedOps) op();
        return res;
      };
      const next = txChain.then(run, run);
      txChain = next.catch(() => {});
      return next;
    },
  };

  const resetMockCounter = () => {
    autoDocCounter = 0;
  };

  return { store, mockFirestoreDb, resetMockCounter };
});

vi.mock('firebase-admin/app', () => ({
  getApps: () => [{ name: 'mock' }],
  initializeApp: vi.fn(),
}));

vi.mock('firebase-admin/firestore', () => ({
  getFirestore: () => mockFirestoreDb,
  FieldValue: {
    serverTimestamp: () => ({ __sentinel: 'serverTimestamp' }),
    increment: (amount: number) => ({ __sentinel: 'increment', amount }),
    delete: () => ({ __sentinel: 'delete' }),
  },
  Timestamp: {
    fromMillis: (ms: number) => ({ toMillis: () => ms, seconds: Math.floor(ms / 1000) }),
    now: () => {
      const ms = Date.now();
      return { toMillis: () => ms, seconds: Math.floor(ms / 1000) };
    },
  },
}));

import {
  STALE_LOCK_TTL_MS,
  isCurationLockActive,
  computeUncompletedScenesRefundCost,
  settleCurationProjectTokens,
  refundProjectSettlementOnError,
  updateCurationLockJobId,
  refreshCurationLock,
  releaseCurationLock,
  recoverStaleCurationLock,
  requireAuthenticatedCaller,
  mergeApiUsageMaps,
  computeApiUsageCostUsd,
  recordCurationFailureAudit,
  buildSeedCooldownKey,
  evaluateCurationRetryGuardState,
  assertCurationRetryGuard,
  recordCurationFailureCooldown,
  clearSeedFailureCooldown,
} from '../src/tokenWallet';
import {
  buildAdminFailureAlertEmail,
  sendAdminCurationFailureAlert,
} from '../src/notifyAdminOnCurationFailure';
import { ADMIN_EMAIL, ADMIN_UID } from '../src/shared/tokenEconomy';

describe('Phase 1 Backend Atomic 1-at-a-Time Curation Lock, Stale-Job Safety Valve & Auto-Refunds', () => {
  beforeEach(() => {
    store.clear();
    resetMockCounter();
  });

  it('enforces uniform 1-at-a-time concurrency lock inside settleCurationProjectTokens for standard users with 0 tokens deducted on rejection', async () => {
    store.set('users/user-1', { email: 'u1@test.com', tokenBalance: 50, lifetimeTokensSpent: 0 });
    store.set('users/user-1/projects/proj-A', { name: 'A', seedArtists: 'Turnstile', tokensSpent: 0 });
    store.set('users/user-1/projects/proj-B', { name: 'B', seedArtists: 'Fugazi', tokensSpent: 0 });

    const caller = { uid: 'user-1', email: 'u1@test.com', isAdmin: false };

    const [res1, res2] = await Promise.allSettled([
      settleCurationProjectTokens({
        caller,
        curationSessionId: 'sess-A',
        totalProjectCost: 5,
        projectId: 'proj-A',
        txType: 'spend_live_synthesis',
        description: 'Zcene Synthesis: Turnstile',
      }),
      settleCurationProjectTokens({
        caller,
        curationSessionId: 'sess-B',
        totalProjectCost: 5,
        projectId: 'proj-B',
        txType: 'spend_live_synthesis',
        description: 'Zcene Synthesis: Fugazi',
      }),
    ]);

    expect(res1.status).toBe('fulfilled');
    expect(res2.status).toBe('rejected');
    if (res2.status === 'rejected') {
      expect(res2.reason.code).toBe('resource-exhausted');
      expect(res2.reason.message).toContain('ACTIVE_CURATION_IN_PROGRESS');
    }

    // Only 5T deducted (never double-spent)
    expect(store.get('users/user-1')?.tokenBalance).toBe(45);
    expect(store.get('curationLocks/user-1')?.curationSessionId).toBe('sess-A');
    expect(store.get('curationLocks/user-1')?.status).toBe('active');
  });

  it('enforces the exact same 1-at-a-time concurrency lock uniformly for Admin (no admin bypass)', async () => {
    const adminCaller = { uid: ADMIN_UID, email: ADMIN_EMAIL, isAdmin: true };

    await settleCurationProjectTokens({
      caller: adminCaller,
      curationSessionId: 'admin-sess-1',
      totalProjectCost: 5,
      projectId: 'admin-proj-1',
      txType: 'spend_live_synthesis',
      description: 'Admin Scene 1',
    });

    expect(store.get(`curationLocks/${ADMIN_UID}`)?.curationSessionId).toBe('admin-sess-1');

    await expect(
      settleCurationProjectTokens({
        caller: adminCaller,
        curationSessionId: 'admin-sess-2',
        totalProjectCost: 5,
        projectId: 'admin-proj-2',
        txType: 'spend_live_synthesis',
        description: 'Admin Scene 2',
      })
    ).rejects.toThrow(/ACTIVE_CURATION_IN_PROGRESS/);
  });

  it('reclaims expired stale lock (> 10 min) inline, allows new curation, and auto-refunds crashed stale job idempotently', async () => {
    const expiredMs = Date.now() - STALE_LOCK_TTL_MS - 60_000;
    store.set('users/user-stale', { email: 'stale@test.com', tokenBalance: 45, lifetimeTokensSpent: 5 });
    store.set('curationSessions/sess-stale', {
      sessionId: 'sess-stale',
      uid: 'user-stale',
      status: 'settled',
      preFlightTokensDeducted: 1,
      settlementTokensDeducted: 4,
      projectId: 'proj-stale',
    });
    store.set('curationJobs/job-stale', {
      status: 'processing',
      userId: 'user-stale',
      inputPayload: { projectId: 'proj-stale', curationSessionId: 'sess-stale' },
    });
    store.set('users/user-stale/projects/proj-stale', {
      name: 'Stale Project',
      status: 'curating',
      activeJobId: 'job-stale',
      tokensSpent: 5,
      scenes: JSON.stringify([{ sceneId: 'scene-1', seedArtists: 'Turnstile', graphData: { nodes: [], links: [] } }]),
    });
    store.set('curationLocks/user-stale', {
      uid: 'user-stale',
      projectId: 'proj-stale',
      jobId: 'job-stale',
      curationSessionId: 'sess-stale',
      status: 'active',
      expiresAt: { toMillis: () => expiredMs },
    });

    expect(isCurationLockActive(store.get('curationLocks/user-stale'))).toBe(false);

    const settlement = await settleCurationProjectTokens({
      caller: { uid: 'user-stale', email: 'stale@test.com', isAdmin: false },
      curationSessionId: 'sess-fresh',
      totalProjectCost: 5,
      projectId: 'proj-fresh',
      txType: 'spend_live_synthesis',
      description: 'Fresh Curation',
    });

    // Wait briefly for the post-tx async stale lock recovery to finish
    await new Promise((r) => setTimeout(r, 25));

    expect(settlement.curationSessionId).toBe('sess-fresh');
    // Lock now belongs to sess-fresh (NOT deleted by stale recovery!)
    expect(store.get('curationLocks/user-stale')?.curationSessionId).toBe('sess-fresh');
    // Old job marked failed, old project unlocked, full 5T session refunded (1T pre-flight + 4T settlement -> 45 - 5 + 5 = 45T)
    expect(store.get('curationJobs/job-stale')?.status).toBe('failed');
    expect(store.get('users/user-stale/projects/proj-stale')?.status).toBe('failed');
    expect(store.get('users/user-stale/projects/proj-stale')?.activeJobId).toBeNull();
    expect(store.get('curationSessions/sess-stale')?.status).toBe('refunded_settlement');
    expect(store.get('users/user-stale')?.tokenBalance).toBe(45);

    // Calling recoverStaleCurationLock a second time is strictly idempotent (no double-refund)
    await recoverStaleCurationLock({
      uid: 'user-stale',
      jobId: 'job-stale',
      projectId: 'proj-stale',
      curationSessionId: 'sess-stale',
    });
    expect(store.get('users/user-stale')?.tokenBalance).toBe(45);
  });

  it('supports stamp, chained hop refresh, and compare-and-release lock lifecycle safely', async () => {
    const caller = { uid: 'user-chain', email: 'chain@test.com', isAdmin: false };
    store.set('users/user-chain', { email: 'chain@test.com', tokenBalance: 50, lifetimeTokensSpent: 0 });

    await settleCurationProjectTokens({
      caller,
      curationSessionId: 'sess-chain-1',
      totalProjectCost: 10,
      projectId: 'proj-chain',
      txType: 'spend_live_synthesis',
      description: 'Multi-Scene Batch',
    });

    await updateCurationLockJobId('user-chain', 'sess-chain-1', 'job-hop-1');
    expect(store.get('curationLocks/user-chain')?.jobId).toBe('job-hop-1');

    await refreshCurationLock('user-chain', 'sess-chain-1', 'job-hop-2');
    expect(store.get('curationLocks/user-chain')?.jobId).toBe('job-hop-2');

    // Wrong session cannot release another session's lock
    await releaseCurationLock('user-chain', 'sess-wrong');
    expect(store.get('curationLocks/user-chain')).toBeDefined();

    // Matching session releases lock cleanly
    await releaseCurationLock('user-chain', 'sess-chain-1');
    expect(store.get('curationLocks/user-chain')).toBeUndefined();
  });

  it('sums refund cost across ALL remaining uncurated scenes on mid-hop batch failure (Scene 2 + unstarted Scene 3)', () => {
    const scenes = [
      {
        sceneId: 'scene-1',
        seedArtists: 'Turnstile',
        discoveryFilters: {},
        graphData: { nodes: [{ id: 'turnstile-us' }, { id: 'trapped-under-ice-us' }], links: [] },
      },
      {
        sceneId: 'scene-2',
        seedArtists: 'Fugazi',
        discoveryFilters: {},
        graphData: { nodes: [], links: [] },
      },
      {
        sceneId: 'scene-3',
        seedArtists: 'Converge::Botch',
        discoveryFilters: {},
        graphData: { nodes: [], links: [] },
      },
    ];

    // Scene 2 (5T) + unstarted Scene 3 (10T complex multi-seed) = 15T refunded!
    const refundCost = computeUncompletedScenesRefundCost({
      scenes,
      targetSceneId: 'scene-2',
      fallbackArtists: ['Fugazi'],
      fallbackFilters: {},
    });
    expect(refundCost).toBe(15);

    // If 0 scenes completed -> returns undefined for full settlement refund
    const fullFailCost = computeUncompletedScenesRefundCost({
      scenes: [{ sceneId: 'scene-1', seedArtists: 'Turnstile', graphData: { nodes: [], links: [] } }],
      targetSceneId: 'scene-1',
    });
    expect(fullFailCost).toBeUndefined();

    // Uncompleted bundled Auto-Bridge (0T) + uncompleted Root (5T) refunds 5T while custom/filtered multi-root (10T) + Root (5T) refunds 15T
    const bridgeFailCost = computeUncompletedScenesRefundCost({
      scenes: [
        {
          sceneId: 'scene-1',
          seedArtists: 'Turnstile',
          seedIds: ['turnstile-us'],
          discoveryFilters: {},
          graphData: { nodes: [{ id: 'turnstile-us' }], links: [] },
        },
        {
          sceneId: 'scene-2',
          customName: 'Bridge Scene',
          title: 'Bridge Scene',
          name: 'Bridge Scene',
          seedArtists: 'Turnstile::Fugazi',
          seedIds: ['turnstile-us', 'fugazi-us'],
          discoveryFilters: {},
          graphData: { nodes: [], links: [] },
        },
        {
          sceneId: 'scene-3',
          seedArtists: 'Fugazi',
          seedIds: ['fugazi-us'],
          discoveryFilters: {},
          graphData: { nodes: [], links: [] },
        },
      ],
      targetSceneId: 'scene-2',
    });
    expect(bridgeFailCost).toBe(5);

    const filteredBridgeFailCost = computeUncompletedScenesRefundCost({
      scenes: [
        {
          sceneId: 'scene-1',
          seedArtists: 'Turnstile',
          seedIds: ['turnstile-us'],
          discoveryFilters: {},
          graphData: { nodes: [{ id: 'turnstile-us' }], links: [] },
        },
        {
          sceneId: 'scene-2',
          customName: 'Bridge Scene',
          seedArtists: 'Turnstile::Fugazi',
          seedIds: ['turnstile-us', 'fugazi-us'],
          discoveryFilters: { includeGenres: ['Hardcore'] },
          graphData: { nodes: [], links: [] },
        },
        {
          sceneId: 'scene-3',
          seedArtists: 'Fugazi',
          seedIds: ['fugazi-us'],
          discoveryFilters: {},
          graphData: { nodes: [], links: [] },
        },
      ],
      targetSceneId: 'scene-2',
    });
    expect(filteredBridgeFailCost).toBe(15);
  });

  it('refunds 0T when only a bundled 0T Auto-Bridge fails and 5T/4T when a standalone 5T Auto-Bridge fails', async () => {
    const twoRootsDoneBridgeFailed = [
      {
        sceneId: 'scene-1',
        seedArtists: 'Turnstile',
        seedIds: ['turnstile-us'],
        discoveryFilters: {},
        graphData: { nodes: [{ id: 'turnstile-us' }], links: [] },
      },
      {
        sceneId: 'scene-2',
        customName: 'Bridge Scene',
        title: 'Bridge Scene',
        name: 'Bridge Scene',
        seedArtists: 'Turnstile::Fugazi',
        seedIds: ['turnstile-us', 'fugazi-us'],
        discoveryFilters: {},
        graphData: { nodes: [], links: [] },
      },
      {
        sceneId: 'scene-3',
        seedArtists: 'Fugazi',
        seedIds: ['fugazi-us'],
        discoveryFilters: {},
        graphData: { nodes: [{ id: 'fugazi-us' }], links: [] },
      },
    ];

    // Bundled 0T bridge failure must return 0 (NOT undefined!) and refund 0T (NOT full 9T settlement!)
    const bundledBridgeRefund = computeUncompletedScenesRefundCost({
      scenes: twoRootsDoneBridgeFailed,
      targetSceneId: 'scene-2',
      batchHasPaidNonBridgeScene: true,
    });
    expect(bundledBridgeRefund).toBe(0);

    store.set('users/user-bundled-bridge', { email: 'bb@test.com', tokenBalance: 40, lifetimeTokensSpent: 10 });
    store.set('users/user-bundled-bridge/projects/proj-bb', { name: 'Turnstile + Fugazi', tokensSpent: 10 });
    store.set('curationSessions/sess-bb', {
      sessionId: 'sess-bb',
      uid: 'user-bundled-bridge',
      status: 'settled',
      preFlightTokensDeducted: 1,
      settlementTokensDeducted: 9,
      batchHasPaidNonBridgeScene: true,
      projectId: 'proj-bb',
    });

    const bbOutcome = await refundProjectSettlementOnError({
      uid: 'user-bundled-bridge',
      projectId: 'proj-bb',
      curationSessionId: 'sess-bb',
      refundAmountOverride: bundledBridgeRefund,
      reason: 'Bundled bridge failure',
    });
    expect(bbOutcome).toEqual({ refundedTokens: 0, isFullRefund: false });
    expect(store.get('users/user-bundled-bridge')?.tokenBalance).toBe(40);
    expect(store.get('users/user-bundled-bridge/projects/proj-bb')?.tokensSpent).toBe(10);
    expect(store.get('curationSessions/sess-bb')?.status).toBe('settled');

    // Standalone 5T bridge failure returns 5 and refunds exact settlementTokensDeducted (4T after 1T pre-flight)
    const standaloneBridgeRefund = computeUncompletedScenesRefundCost({
      scenes: twoRootsDoneBridgeFailed,
      targetSceneId: 'scene-2',
      batchHasPaidNonBridgeScene: false,
    });
    expect(standaloneBridgeRefund).toBe(5);

    store.set('users/user-solo-bridge', { email: 'sb@test.com', tokenBalance: 45, lifetimeTokensSpent: 15 });
    store.set('users/user-solo-bridge/projects/proj-sb', { name: 'Turnstile + Fugazi', tokensSpent: 15 });
    store.set('curationSessions/sess-sb', {
      sessionId: 'sess-sb',
      uid: 'user-solo-bridge',
      status: 'settled',
      preFlightTokensDeducted: 1,
      settlementTokensDeducted: 4,
      batchHasPaidNonBridgeScene: false,
      projectId: 'proj-sb',
    });

    const sbOutcome = await refundProjectSettlementOnError({
      uid: 'user-solo-bridge',
      projectId: 'proj-sb',
      curationSessionId: 'sess-sb',
      refundAmountOverride: standaloneBridgeRefund,
      reason: 'Standalone bridge failure',
    });
    expect(sbOutcome).toEqual({ refundedTokens: 4, isFullRefund: true });
    expect(store.get('users/user-solo-bridge')?.tokenBalance).toBe(49);
    expect(store.get('users/user-solo-bridge/projects/proj-sb')?.tokensSpent).toBe(11);
  });

  it('preserves prior scenes project.tokensSpent when refunding Scene 2 on an existing multi-scene project', async () => {
    // Existing project already had Scene 1 (5T) + new Scene 2 settled (1T preflight + 4T settlement = 10T cumulative)
    store.set('users/user-ms', { email: 'ms@test.com', tokenBalance: 40, lifetimeTokensSpent: 10 });
    store.set('users/user-ms/projects/proj-ms', { name: 'Multi', tokensSpent: 10 });
    store.set('curationSessions/sess-scene2', {
      sessionId: 'sess-scene2',
      uid: 'user-ms',
      status: 'settled',
      preFlightTokensDeducted: 1,
      settlementTokensDeducted: 4,
      projectId: 'proj-ms',
    });

    await refundProjectSettlementOnError({
      uid: 'user-ms',
      projectId: 'proj-ms',
      curationSessionId: 'sess-scene2',
      reason: 'Scene 2 Pipeline Error',
    });

    // Wallet refunded +4T (40 -> 44)
    expect(store.get('users/user-ms')?.tokenBalance).toBe(44);
    // Project tokensSpent decremented by 4T (10 -> 6: Scene 1's 5T + Scene 2's 1T pre-flight)
    expect(store.get('users/user-ms/projects/proj-ms')?.tokensSpent).toBe(6);
  });

  it('returns cumulative projectTokensSpent when settling Scene 2 on an existing project', async () => {
    store.set('users/user-cum', { email: 'cum@test.com', tokenBalance: 50, lifetimeTokensSpent: 5 });
    store.set('users/user-cum/projects/proj-cum', { name: 'Existing', tokensSpent: 5 });

    const settlement = await settleCurationProjectTokens({
      caller: { uid: 'user-cum', email: 'cum@test.com', isAdmin: false },
      curationSessionId: 'sess-s2',
      totalProjectCost: 5,
      projectId: 'proj-cum',
      txType: 'spend_live_synthesis',
      description: 'Scene 2 Addition',
    });

    expect(settlement.tokensSpent).toBe(5);
    expect(settlement.projectTokensSpent).toBe(10);
    expect(store.get('users/user-cum/projects/proj-cum')?.tokensSpent).toBe(10);
  });

  it('captures checkpointed partialApiUsage + foregroundApiUsage on stale-reaper timeout into adminLedger/system/curationFailures and refund tx idempotently', async () => {
    store.set('users/user-sunk', { email: 'sunk@test.com', tokenBalance: 40, lifetimeTokensSpent: 10 });
    store.set('curationSessions/sess-sunk', {
      sessionId: 'sess-sunk',
      uid: 'user-sunk',
      status: 'settled',
      preFlightTokensDeducted: 1,
      settlementTokensDeducted: 4,
      projectId: 'proj-sunk',
    });
    store.set('users/user-sunk/projects/proj-sunk', {
      name: 'Fugazi',
      status: 'curating',
      activeJobId: 'job-sunk',
      tokensSpent: 5,
      scenes: JSON.stringify([{ sceneId: 'scene-1', seedArtists: 'Fugazi', graphData: { nodes: [], links: [] } }]),
    });
    store.set('curationJobs/job-sunk', {
      status: 'processing',
      userId: 'user-sunk',
      inputPayload: {
        projectId: 'proj-sunk',
        projectName: 'Fugazi',
        targetSceneId: 'scene-1',
        curationSessionId: 'sess-sunk',
        foregroundApiUsage: {
          'gemini-3.1-pro-preview': { prompt: 10_000, candidates: 2_000, total: 12_000 },
        },
      },
      partialApiUsage: {
        'gemini-3.6-flash': { prompt: 20_000, candidates: 4_000, total: 24_000 },
      },
    });

    // Verify helper math directly
    const merged = mergeApiUsageMaps(
      { 'gemini-3.1-pro-preview': { prompt: 10_000, candidates: 2_000, total: 12_000 } },
      { 'gemini-3.6-flash': { prompt: 20_000, candidates: 4_000, total: 24_000 } }
    );
    const computed = computeApiUsageCostUsd(merged);
    // Pro: (10k/1M)*3.5 + (2k/1M)*10.5 = 0.035 + 0.021 = 0.056
    // Flash: (20k/1M)*1.5 + (4k/1M)*7.5 = 0.030 + 0.030 = 0.060 -> total = 0.116
    expect(computed.costUsd).toBeCloseTo(0.116, 4);
    expect(computed.totalTokens).toBe(36_000);

    await recoverStaleCurationLock({
      uid: 'user-sunk',
      jobId: 'job-sunk',
      projectId: 'proj-sunk',
      curationSessionId: 'sess-sunk',
    });

    const failureDoc = store.get('adminLedger/system/curationFailures/sess-sunk');
    expect(failureDoc).toBeDefined();
    expect(failureDoc?.source).toBe('stale_reaper');
    expect(failureDoc?.uid).toBe('user-sunk');
    expect(failureDoc?.userEmail).toBe('sunk@test.com');
    expect(failureDoc?.projectName).toBe('Fugazi');
    expect(failureDoc?.tokensRefunded).toBe(5);
    expect(failureDoc?.isFullRefund).toBe(true);
    expect(failureDoc?.sunkTotalTokens).toBe(36_000);
    expect(failureDoc?.sunkCostUsd).toBeCloseTo(0.116, 4);

    // Verify refund_pipeline_error tx also carries sunkCostUsd
    const txEntries = Array.from(store.entries()).filter(([k]) =>
      k.startsWith('users/user-sunk/tokenTransactions/')
    );
    expect(txEntries).toHaveLength(1);
    expect(txEntries[0][1].type).toBe('refund_pipeline_error');
    expect(txEntries[0][1].sunkCostUsd).toBeCloseTo(0.116, 4);

    // Re-running recordCurationFailureAudit for the same session is idempotent and preserves higher sunk cost
    await recordCurationFailureAudit({
      source: 'column3_worker_error',
      uid: 'user-sunk',
      curationSessionId: 'sess-sunk',
      tokensRefunded: 0,
      isFullRefund: false,
      reason: 'Duplicate retry',
      sunkApiUsage: {},
    });
    const afterDuplicate = store.get('adminLedger/system/curationFailures/sess-sunk');
    expect(afterDuplicate?.sunkCostUsd).toBeCloseTo(0.116, 4);
    expect(afterDuplicate?.tokensRefunded).toBe(5);
  });

  it('rejects unauthenticated requests via requireAuthenticatedCaller', () => {
    expect(() => requireAuthenticatedCaller({ auth: undefined } as any)).toThrow(/Please sign in/);
  });

  it('clamps refreshCurationLock at maxExpiresAtMs and prevents stale reaper while heartbeat is active', async () => {
    const now = Date.now();
    const initialExpiry = now + 5 * 60 * 1000;
    store.set('curationLocks/user-heartbeat', {
      uid: 'user-heartbeat',
      jobId: 'job-hb',
      curationSessionId: 'sess-hb',
      status: 'running',
      expiresAt: { toMillis: () => initialExpiry, seconds: Math.floor(initialExpiry / 1000) },
      projectId: 'proj-hb',
    });

    const maxExpiresAtMs = now + 660_000;
    // Extending with default STALE_LOCK_TTL_MS (~600s) stays <= maxExpiresAtMs (660s)
    await refreshCurationLock('user-heartbeat', 'sess-hb', 'job-hb', maxExpiresAtMs);
    const updated1 = store.get('curationLocks/user-heartbeat');
    const exp1 = typeof updated1?.expiresAt?.toMillis === 'function' ? updated1.expiresAt.toMillis() : updated1?.expiresAt;
    expect(exp1).toBeGreaterThan(initialExpiry);
    expect(exp1).toBeLessThanOrEqual(maxExpiresAtMs);

    // Extending against a tighter maxExpiresAtMs ceiling clamps cleanly at that ceiling
    const tightCapMs = now + 540_000;
    await refreshCurationLock('user-heartbeat', 'sess-hb', undefined, tightCapMs);
    const updated2 = store.get('curationLocks/user-heartbeat');
    const exp2 = typeof updated2?.expiresAt?.toMillis === 'function' ? updated2.expiresAt.toMillis() : updated2?.expiresAt;
    expect(exp2).toBe(tightCapMs);
  });

  it('Pillar 2: enforces 2-failure same-seed cooldown (30m), 4-failure 24h daily cap (2h), Admin exemption, and clean success reset', async () => {
    expect(buildSeedCooldownKey('Igorrr::Ruby My Dear')).toBe('igorrr+ruby-my-dear');
    expect(buildSeedCooldownKey(['  Ruby My Dear ', 'Igorrr'])).toBe('igorrr+ruby-my-dear');

    const baseMs = 1_800_000_000_000;
    const caller = { uid: 'user-guard', email: 'guard@test.com', isAdmin: false };

    // 1st failure on Igorrr -> still allowed
    await recordCurationFailureCooldown({ uid: 'user-guard', seedArtists: 'Igorrr', occurredAtMs: baseMs });
    await expect(assertCurationRetryGuard({ caller, seedArtists: 'Igorrr', nowMs: baseMs + 1000 })).resolves.toBeUndefined();

    // 2nd failure on Igorrr within 2h -> triggers 30m CURATION_SEED_COOLDOWN for Igorrr only
    await recordCurationFailureCooldown({ uid: 'user-guard', seedArtists: 'Igorrr', occurredAtMs: baseMs + 60_000 });
    await expect(
      assertCurationRetryGuard({ caller, seedArtists: 'Igorrr', nowMs: baseMs + 120_000 })
    ).rejects.toMatchObject({
      code: 'resource-exhausted',
      message: expect.stringContaining('CURATION_SEED_COOLDOWN'),
    });

    // Different seed artist remains unblocked
    await expect(
      assertCurationRetryGuard({ caller, seedArtists: 'Fugazi', nowMs: baseMs + 120_000 })
    ).resolves.toBeUndefined();

    // Clean completion on Fugazi / Igorrr clears seed cooldown
    await clearSeedFailureCooldown({ uid: 'user-guard', seedArtists: 'Igorrr' });
    await expect(
      assertCurationRetryGuard({ caller, seedArtists: 'Igorrr', nowMs: baseMs + 125_000 })
    ).resolves.toBeUndefined();

    // 4th total failure within 24h -> triggers 2h CURATION_DAILY_FAILURE_LIMIT across all artists
    await recordCurationFailureCooldown({ uid: 'user-guard', seedArtists: 'Band A', occurredAtMs: baseMs + 200_000 });
    await recordCurationFailureCooldown({ uid: 'user-guard', seedArtists: 'Band B', occurredAtMs: baseMs + 300_000 });
    await expect(
      assertCurationRetryGuard({ caller, seedArtists: 'Brand New Artist', nowMs: baseMs + 310_000 })
    ).rejects.toMatchObject({
      code: 'resource-exhausted',
      message: expect.stringContaining('CURATION_DAILY_FAILURE_LIMIT'),
    });

    // Pure evaluator helper expires cooldown once window elapses
    const expiredEval = evaluateCurationRetryGuardState(
      store.get('curationCooldowns/user-guard'),
      'igorrr',
      baseMs + 25 * 60 * 60 * 1000
    );
    expect(expiredEval.allowed).toBe(true);

    // Admin is exempt from blocking even on cooldown
    const adminCaller = { uid: 'user-guard', email: ADMIN_EMAIL, isAdmin: true };
    await expect(
      assertCurationRetryGuard({ caller: adminCaller, seedArtists: 'Igorrr', nowMs: baseMs + 310_000 })
    ).resolves.toBeUndefined();
  });

  it('Pillar 3: builds zero-em-dash admin email alert with Failed Artist, Preserved Scenes, Technical Detail and fails open when Resend key missing or API fails', async () => {
    const payload = {
      eventId: 'sess-fail-1',
      source: 'column3_worker_error',
      uid: 'user-123',
      userEmail: 'fan@example.com',
      projectId: 'proj-igorrr',
      projectName: 'Igorrr Scene',
      seedArtists: 'Igorrr',
      failedArtist: 'Angine de Poitrine (angine-de-poitrine-fr)',
      preservedScenes: 'Radiohead',
      technicalDetail: 'UNVERIFIED_SEED_ENTITY: Primary seed "angine-de-poitrine-fr" failed digital catalog verification.',
      jobId: 'job-xyz',
      sceneId: 'scene-1',
      tokensRefunded: 10,
      isFullRefund: true,
      reason: 'Column 3 Worker Failure for scene scene-1',
      errorCode: 'CATALOG_VERIFICATION_TIMEOUT',
      errorMessage: 'Catalog verification timed out before we could finish mapping this scene. Our team has been alerted so we can look into it.',
      sunkTotalTokens: 42000,
      sunkCostUsd: 0.145,
      occurredAtMs: 1_800_000_000_000,
    };

    const email = buildAdminFailureAlertEmail(payload);
    expect(email.subject).toContain('[Zcene Alert] CATALOG_VERIFICATION_TIMEOUT: Igorrr (+10T refunded, $0.1450 sunk)');
    expect(email.text).toContain('fan@example.com');
    expect(email.text).toContain('proj-igorrr');
    expect(email.text).toContain('Failed Artist: Angine de Poitrine (angine-de-poitrine-fr)');
    expect(email.text).toContain('Preserved Scenes: Radiohead');
    expect(email.text).toContain('Technical Detail: UNVERIFIED_SEED_ENTITY: Primary seed "angine-de-poitrine-fr"');
    expect(email.html).toContain('CATALOG_VERIFICATION_TIMEOUT');
    expect(email.html).toContain('Failed Artist');
    expect(email.html).toContain('Angine de Poitrine (angine-de-poitrine-fr)');
    expect(email.html).toContain('Preserved Scenes');
    expect(email.html).toContain('Radiohead');
    expect(email.html).toContain('Technical Detail');
    expect(email.subject + email.text + email.html).not.toContain('\u2014');

    const minimalEmail = buildAdminFailureAlertEmail({
      ...payload,
      failedArtist: undefined,
      preservedScenes: undefined,
      technicalDetail: undefined,
    });
    expect(minimalEmail.text).toContain('Preserved Scenes: None');
    expect(minimalEmail.text).toContain('Technical Detail: None');

    const mockFetchOk = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    const okRes = await sendAdminCurationFailureAlert(payload, {
      apiKey: 're_test_key',
      toEmail: 'admin@zcene.online',
      fetchFn: mockFetchOk as any,
    });
    expect(okRes).toEqual({ sent: true, status: 200 });
    expect(mockFetchOk).toHaveBeenCalledTimes(1);

    const missingKeyRes = await sendAdminCurationFailureAlert(payload, { apiKey: '', toEmail: 'admin@zcene.online' });
    expect(missingKeyRes).toEqual({ sent: false, reason: 'missing_api_key' });

    const mockFetchErr = vi.fn().mockResolvedValue({ ok: false, status: 500 });
    const httpErrRes = await sendAdminCurationFailureAlert(payload, {
      apiKey: 're_test_key',
      toEmail: 'admin@zcene.online',
      fetchFn: mockFetchErr as any,
    });
    expect(httpErrRes).toEqual({ sent: false, reason: 'http_error', status: 500 });
  });

  it('Phase 2: refunds 100% of a 10T session (1T pre-flight + 9T settlement) idempotently and writes failedArtist/preservedScenes/technicalDetail to curationFailures', async () => {
    store.set('users/user-full-ref', { email: 'fullref@test.com', tokenBalance: 40, lifetimeTokensSpent: 10 });
    store.set('users/user-full-ref/projects/proj-full-ref', { name: 'Angine de Poitrine + Radiohead', tokensSpent: 10 });
    store.set('curationSessions/sess-full-ref', {
      sessionId: 'sess-full-ref',
      uid: 'user-full-ref',
      status: 'settled',
      preFlightTokensDeducted: 1,
      creditablePreFlightTokens: 1,
      settlementTokensDeducted: 9,
      projectId: 'proj-full-ref',
    });

    const firstRefund = await refundProjectSettlementOnError({
      uid: 'user-full-ref',
      projectId: 'proj-full-ref',
      curationSessionId: 'sess-full-ref',
      includePreFlightCredit: true,
      reason: 'Column 3 Worker Failure for scene scene-1',
    });
    expect(firstRefund).toEqual({ refundedTokens: 10, isFullRefund: true });
    expect(store.get('users/user-full-ref')?.tokenBalance).toBe(50);
    expect(store.get('users/user-full-ref/projects/proj-full-ref')?.tokensSpent).toBe(0);
    expect(store.get('curationSessions/sess-full-ref')?.status).toBe('refunded_settlement');

    // Second call is strictly idempotent
    const secondRefund = await refundProjectSettlementOnError({
      uid: 'user-full-ref',
      projectId: 'proj-full-ref',
      curationSessionId: 'sess-full-ref',
      includePreFlightCredit: true,
      reason: 'Duplicate retry',
    });
    expect(secondRefund).toEqual({ refundedTokens: 0, isFullRefund: false });
    expect(store.get('users/user-full-ref')?.tokenBalance).toBe(50);

    const docId = await recordCurationFailureAudit({
      source: 'column3_worker_error',
      uid: 'user-full-ref',
      projectId: 'proj-full-ref',
      projectName: 'Angine de Poitrine + Radiohead',
      seedArtists: 'angine-de-poitrine-fr',
      failedArtist: 'Angine de Poitrine (angine-de-poitrine-fr)',
      preservedScenes: 'Radiohead',
      technicalDetail: 'UNVERIFIED_SEED_ENTITY: Primary seed "angine-de-poitrine-fr" failed.',
      jobId: 'job-full-ref',
      curationSessionId: 'sess-full-ref',
      sceneId: 'scene-1',
      tokensRefunded: 10,
      isFullRefund: true,
      reason: 'Column 3 Worker Failure for scene scene-1',
      errorCode: 'UNVERIFIED_SEED_ENTITY',
      errorMessage: "We couldn't verify enough real catalog history for Angine de Poitrine to map this scene cleanly.",
    });
    expect(docId).toBe('sess-full-ref');
    const ledgerDoc = store.get('adminLedger/system/curationFailures/sess-full-ref');
    expect(ledgerDoc?.failedArtist).toBe('Angine de Poitrine (angine-de-poitrine-fr)');
    expect(ledgerDoc?.preservedScenes).toBe('Radiohead');
    expect(ledgerDoc?.technicalDetail).toBe('UNVERIFIED_SEED_ENTITY: Primary seed "angine-de-poitrine-fr" failed.');
    expect(ledgerDoc?.tokensRefunded).toBe(10);
    expect(ledgerDoc?.isFullRefund).toBe(true);
  });

  it('refunds 100% of a partial multi-scene paid stall, keeps 0T bundled-bridge stalls at 0T, and enforces Column 2 includePreFlightCredit parity', async () => {
    // (a) Partial multi-scene paid stall: Scene 1 finished, Scene 2 stalled -> refund 100% of the session (1T pre-flight + 9T settlement = 10T)
    store.set('users/user-partial-stale', { email: 'partial@test.com', tokenBalance: 40, lifetimeTokensSpent: 10 });
    store.set('curationSessions/sess-partial-stale', {
      sessionId: 'sess-partial-stale',
      uid: 'user-partial-stale',
      status: 'settled',
      preFlightTokensDeducted: 1,
      creditablePreFlightTokens: 1,
      settlementTokensDeducted: 9,
      projectId: 'proj-partial-stale',
    });
    store.set('users/user-partial-stale/projects/proj-partial-stale', {
      name: 'Fugazi + Radiohead',
      status: 'curating',
      activeSceneId: 'scene-2',
      activeJobId: 'job-partial-stale',
      tokensSpent: 10,
      scenes: JSON.stringify([
        { sceneId: 'scene-1', seedArtists: 'Fugazi', graphData: { nodes: [{ id: 'fugazi', type: 'artist' }], links: [] } },
        { sceneId: 'scene-2', seedArtists: 'Radiohead', graphData: { nodes: [], links: [] } },
      ]),
    });
    store.set('curationJobs/job-partial-stale', {
      status: 'processing',
      userId: 'user-partial-stale',
      inputPayload: { projectId: 'proj-partial-stale', curationSessionId: 'sess-partial-stale', targetSceneId: 'scene-2' },
    });

    await recoverStaleCurationLock({
      uid: 'user-partial-stale',
      jobId: 'job-partial-stale',
      projectId: 'proj-partial-stale',
      curationSessionId: 'sess-partial-stale',
    });

    expect(store.get('users/user-partial-stale')?.tokenBalance).toBe(50);
    expect(store.get('curationSessions/sess-partial-stale')?.status).toBe('refunded_settlement');
    expect(store.get('users/user-partial-stale/projects/proj-partial-stale')?.status).toBe('completed');
    expect(store.get('users/user-partial-stale/projects/proj-partial-stale')?.partialErrorRefundedTokens).toBe(10);
    expect(store.get('adminLedger/system/curationFailures/sess-partial-stale')?.tokensRefunded).toBe(10);
    expect(store.get('adminLedger/system/curationFailures/sess-partial-stale')?.isFullRefund).toBe(true);

    // (b) 0T bundled-bridge-only stall: Scene 1 finished, auto-bridge scene-bridge stalled -> stay at 0T refund
    store.set('users/user-bridge-stale', { email: 'bridge@test.com', tokenBalance: 40, lifetimeTokensSpent: 10 });
    store.set('curationSessions/sess-bridge-stale', {
      sessionId: 'sess-bridge-stale',
      uid: 'user-bridge-stale',
      status: 'settled',
      preFlightTokensDeducted: 1,
      creditablePreFlightTokens: 1,
      settlementTokensDeducted: 9,
      projectId: 'proj-bridge-stale',
      batchHasPaidNonBridgeScene: true,
    });
    store.set('users/user-bridge-stale/projects/proj-bridge-stale', {
      name: 'Fugazi + Bridge + Radiohead',
      status: 'curating',
      activeSceneId: 'scene-bridge',
      activeJobId: 'job-bridge-stale',
      tokensSpent: 10,
      scenes: JSON.stringify([
        { sceneId: 'scene-1', seedArtists: 'Fugazi', graphData: { nodes: [{ id: 'fugazi', type: 'artist' }], links: [] } },
        { sceneId: 'scene-bridge', isAutoBridge: true, name: 'Bridge Scene', seedArtists: 'Fugazi::Radiohead', graphData: { nodes: [], links: [] } },
        { sceneId: 'scene-2', seedArtists: 'Radiohead', graphData: { nodes: [{ id: 'radiohead', type: 'artist' }], links: [] } },
      ]),
    });
    store.set('curationJobs/job-bridge-stale', {
      status: 'processing',
      userId: 'user-bridge-stale',
      inputPayload: {
        projectId: 'proj-bridge-stale',
        curationSessionId: 'sess-bridge-stale',
        targetSceneId: 'scene-bridge',
        batchHasPaidNonBridgeScene: true,
      },
    });

    await recoverStaleCurationLock({
      uid: 'user-bridge-stale',
      jobId: 'job-bridge-stale',
      projectId: 'proj-bridge-stale',
      curationSessionId: 'sess-bridge-stale',
    });

    expect(store.get('users/user-bridge-stale')?.tokenBalance).toBe(40);
    expect(store.get('users/user-bridge-stale/projects/proj-bridge-stale')?.partialErrorRefundedTokens).toBe(0);
    expect(store.get('adminLedger/system/curationFailures/sess-bridge-stale')?.tokensRefunded).toBe(0);

    // (c) Column 2 static parity check: executeCurationPipeline passes includePreFlightCredit: true for paid runs and keeps 0T runs at 0T
    const fs = await import('fs');
    const path = await import('path');
    const col2Src = fs.readFileSync(path.resolve(__dirname, '../src/executeCurationPipeline.ts'), 'utf8');
    const catchBlock = col2Src.slice(col2Src.indexOf('catch (pipelineErr: any)'));
    expect(catchBlock).toContain('settlement.tokensSpent === 0');
    expect(catchBlock).toContain('refundAmountOverride: 0');
    expect(catchBlock).toContain('includePreFlightCredit: true');
  });
});
