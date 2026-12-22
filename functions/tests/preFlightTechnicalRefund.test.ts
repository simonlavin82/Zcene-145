import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const {
  store,
  mockFirestoreDb,
  resetMockCounter,
  mockValidateSeedOriginBackend,
  mockVerifySeedInItunesCatalogBackend,
} = vi.hoisted(() => {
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

  function applyData(
    existing: Record<string, any> | undefined,
    incoming: Record<string, any>,
    merge: boolean
  ): Record<string, any> {
    const base = merge && existing ? cloneVal(existing) : {};
    for (const [k, rawVal] of Object.entries(incoming)) {
      if (rawVal === undefined) continue;
      if (rawVal && rawVal.__sentinel === 'delete') {
        delete base[k];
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

  return {
    store,
    mockFirestoreDb,
    resetMockCounter: () => {
      autoDocCounter = 0;
    },
    mockValidateSeedOriginBackend: vi.fn(),
    mockVerifySeedInItunesCatalogBackend: vi.fn(),
  };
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

vi.mock('../src/services/curatorService', async () => {
  const actual = await vi.importActual<typeof import('../src/services/curatorService')>(
    '../src/services/curatorService'
  );
  return {
    ...actual,
    validateSeedOriginBackend: (...args: any[]) => mockValidateSeedOriginBackend(...args),
    verifySeedInItunesCatalogBackend: (...args: any[]) => mockVerifySeedInItunesCatalogBackend(...args),
  };
});

import {
  chargePreFlightLookupIfNeeded,
  refundPreFlightLookupOnTechnicalError,
  settleCurationProjectTokens,
} from '../src/tokenWallet';
import { validateSeedOriginCallable } from '../src/executeCurationPipeline';
import { ADMIN_EMAIL, ADMIN_UID } from '../src/shared/tokenEconomy';

const getLedgerDocs = (uid: string) => {
  const prefix = `users/${uid}/tokenTransactions/`;
  const docs: Array<Record<string, any>> = [];
  for (const [k, v] of store.entries()) {
    if (k.startsWith(prefix)) docs.push(v);
  }
  return docs;
};

const makeRequest = (data: Record<string, any>, isAdmin = false) => ({
  auth: {
    uid: isAdmin ? ADMIN_UID : 'user-1',
    token: {
      email: isAdmin ? ADMIN_EMAIL : 'listener@example.com',
      email_verified: true,
    },
  },
  data,
});

const callValidate = (data: Record<string, any>, isAdmin = false) =>
  (validateSeedOriginCallable as any).run(makeRequest(data, isAdmin));

describe('V49.12 Pre-Flight Technical-Error Auto-Refund & Reduced-Cost Settlement', () => {
  beforeEach(() => {
    store.clear();
    resetMockCounter();
    vi.clearAllMocks();
    store.set('users/user-1', {
      email: 'listener@example.com',
      tokenBalance: 20,
      lifetimeTokensSpent: 0,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('retains 1T with 0 refund writes on clean Flash not-found rejection', async () => {
    mockValidateSeedOriginBackend.mockResolvedValue({
      id: 'Banjax Brigade',
      origin: '',
      genre: '',
      isValid: false,
      correctedInput: false,
      candidates: [],
      apiUsage: { model: 'gemini-3.6-flash', promptTokenCount: 100, candidatesTokenCount: 10, totalTokenCount: 110 },
    });

    await expect(
      callValidate({
        seed: 'Banjax Brigade',
        curationSessionId: 'sess-clean-flash',
        mode: 'initial_preflight',
        expectedProjectCost: 5,
      })
    ).rejects.toMatchObject({ code: 'not-found' });

    expect(store.get('users/user-1')?.tokenBalance).toBe(19);
    expect(store.get('users/user-1')?.lifetimeTokensSpent).toBe(1);
    const session = store.get('curationSessions/sess-clean-flash');
    expect(session?.preFlightTokensDeducted).toBe(1);
    expect(session?.creditablePreFlightTokens).toBe(1);
    expect(session?.initialPreFlightCharged).toBe(true);
    const ledger = getLedgerDocs('user-1');
    expect(ledger.filter((d) => d.type === 'refund_pipeline_error')).toHaveLength(0);
    expect(ledger.filter((d) => d.type === 'spend_preflight_lookup')).toHaveLength(1);
  });

  it('retains 1T with 0 refund writes on clean iTunes 200 OK no_catalog_match rejection', async () => {
    mockValidateSeedOriginBackend.mockResolvedValue({
      id: 'Banjax Brigade',
      origin: 'USA',
      genre: 'Punk Rock',
      isValid: true,
      correctedInput: false,
      candidates: [{ id: 'banjax-brigade-us', name: 'Banjax Brigade', origin: 'USA', genre: 'Punk Rock' }],
    });
    mockVerifySeedInItunesCatalogBackend.mockResolvedValue({
      verified: false,
      itunesArtistId: null,
      verifiedDisplayName: null,
      matchedReleases: [],
      reason: 'no_catalog_match',
    });

    await expect(
      callValidate({
        seed: 'Banjax Brigade',
        curationSessionId: 'sess-clean-itunes',
        mode: 'initial_preflight',
        expectedProjectCost: 5,
      })
    ).rejects.toMatchObject({ code: 'not-found' });

    expect(store.get('users/user-1')?.tokenBalance).toBe(19);
    expect(getLedgerDocs('user-1').filter((d) => d.type === 'refund_pipeline_error')).toHaveLength(0);
  });

  it('auto-refunds 1T and throws unavailable with refund copy on Gemini exception / parse failure', async () => {
    mockValidateSeedOriginBackend.mockRejectedValue(new SyntaxError('Unexpected token in JSON'));

    let caughtErr: any = null;
    try {
      await callValidate({
        seed: 'Fugazi',
        curationSessionId: 'sess-gemini-err',
        mode: 'initial_preflight',
        expectedProjectCost: 5,
      });
    } catch (err) {
      caughtErr = err;
    }

    expect(caughtErr).toBeTruthy();
    expect(caughtErr.code).toBe('unavailable');
    expect(caughtErr.message).toBe(
      'Artist verification is temporarily unavailable. Your 1 token was refunded. Please try again in a moment.'
    );
    expect(caughtErr.message).not.toContain('\u2014');
    expect(store.get('users/user-1')?.tokenBalance).toBe(20);
    expect(store.get('users/user-1')?.lifetimeTokensSpent).toBe(0);
    const session = store.get('curationSessions/sess-gemini-err');
    expect(session?.preFlightTokensDeducted).toBe(0);
    expect(session?.creditablePreFlightTokens).toBe(0);
    expect(session?.initialPreFlightCharged).toBe(false);
    expect(session?.initialPreFlightCallsUsed).toBe(0);
    expect(session?.refundedPreFlightTxIds).toHaveLength(1);
    const refunds = getLedgerDocs('user-1').filter((d) => d.type === 'refund_pipeline_error');
    expect(refunds).toHaveLength(1);
    expect(refunds[0].delta).toBe(1);
  });

  it('auto-refunds 1T and throws unavailable with refund copy on iTunes outage', async () => {
    mockValidateSeedOriginBackend.mockResolvedValue({
      id: 'Fugazi',
      origin: 'Washington, D.C., USA',
      genre: 'Post-Hardcore',
      isValid: true,
      correctedInput: false,
      candidates: [{ id: 'fugazi-us', name: 'Fugazi', origin: 'Washington, D.C., USA', genre: 'Post-Hardcore' }],
    });
    mockVerifySeedInItunesCatalogBackend.mockResolvedValue({
      verified: false,
      itunesArtistId: null,
      verifiedDisplayName: null,
      matchedReleases: [],
      itunesUnavailable: true,
      reason: 'itunes_unavailable',
    });

    await expect(
      callValidate({
        seed: 'Fugazi',
        curationSessionId: 'sess-itunes-down',
        mode: 'initial_preflight',
        expectedProjectCost: 5,
      })
    ).rejects.toMatchObject({
      code: 'unavailable',
      message: 'Catalog verification is temporarily busy. Your 1 token was refunded. Please try again in a moment.',
    });

    expect(store.get('users/user-1')?.tokenBalance).toBe(20);
    expect(store.get('curationSessions/sess-itunes-down')?.initialPreFlightCharged).toBe(false);
  });

  it('supports immediate retry on the same curationSessionId after a refunded initial pre-flight', async () => {
    mockValidateSeedOriginBackend
      .mockRejectedValueOnce(new Error('Gemini 503'))
      .mockResolvedValueOnce({
        id: 'Fugazi',
        origin: 'USA',
        genre: 'Post-Hardcore',
        isValid: true,
        correctedInput: false,
        candidates: [{ id: 'fugazi-us', name: 'Fugazi', origin: 'USA', genre: 'Post-Hardcore' }],
      });
    mockVerifySeedInItunesCatalogBackend.mockResolvedValue({
      verified: true,
      itunesArtistId: 999,
      verifiedDisplayName: 'Fugazi',
      matchedReleases: ['Repeater'],
    });

    await expect(
      callValidate({
        seed: 'Fugazi',
        curationSessionId: 'sess-retry',
        mode: 'initial_preflight',
        expectedProjectCost: 5,
      })
    ).rejects.toMatchObject({ code: 'unavailable' });

    expect(store.get('users/user-1')?.tokenBalance).toBe(20);

    // Retry with insufficient balance for expectedProjectCost (5T) must be rejected
    store.set('users/user-1', { ...store.get('users/user-1'), tokenBalance: 4 });
    await expect(
      callValidate({
        seed: 'Fugazi',
        curationSessionId: 'sess-retry',
        mode: 'initial_preflight',
        expectedProjectCost: 5,
      })
    ).rejects.toMatchObject({ code: 'failed-precondition' });

    // Restore balance and retry -> charges 1T cleanly and settles at 4T remainder (5T total)
    store.set('users/user-1', { ...store.get('users/user-1'), tokenBalance: 20 });
    const res = await callValidate({
      seed: 'Fugazi',
      curationSessionId: 'sess-retry',
      mode: 'initial_preflight',
      expectedProjectCost: 5,
    });
    expect(res.isValid).toBe(true);
    expect(store.get('users/user-1')?.tokenBalance).toBe(19);
    const session = store.get('curationSessions/sess-retry');
    expect(session?.initialPreFlightCharged).toBe(true);
    expect(session?.preFlightTokensDeducted).toBe(1);
    expect(session?.creditablePreFlightTokens).toBe(1);

    const settlement = await settleCurationProjectTokens({
      caller: { uid: 'user-1', email: 'listener@example.com', isAdmin: false },
      curationSessionId: 'sess-retry',
      totalProjectCost: 5,
      txType: 'spend_live_synthesis',
      description: 'Zcene Synthesis: Fugazi',
    });
    expect(settlement.creditablePreFlight).toBe(1);
    expect(settlement.settlementCharged).toBe(4);
    expect(store.get('users/user-1')?.tokenBalance).toBe(15);
  });

  it('skips refund and uses neutral copy on 0T multi-seed follow-up technical errors', async () => {
    mockValidateSeedOriginBackend
      .mockResolvedValueOnce({
        id: 'Fugazi',
        origin: 'USA',
        genre: 'Post-Hardcore',
        isValid: true,
        correctedInput: false,
        candidates: [{ id: 'fugazi-us', name: 'Fugazi', origin: 'USA', genre: 'Post-Hardcore' }],
      })
      .mockRejectedValueOnce(new Error('Gemini timeout'));
    mockVerifySeedInItunesCatalogBackend.mockResolvedValue({
      verified: true,
      itunesArtistId: 999,
      verifiedDisplayName: 'Fugazi',
      matchedReleases: ['Repeater'],
    });

    await callValidate({
      seed: 'Fugazi',
      curationSessionId: 'sess-multi',
      mode: 'initial_preflight',
      expectedProjectCost: 10,
    });
    expect(store.get('users/user-1')?.tokenBalance).toBe(19);

    await expect(
      callValidate({
        seed: 'Jawbox',
        curationSessionId: 'sess-multi',
        mode: 'initial_preflight',
        expectedProjectCost: 10,
      })
    ).rejects.toMatchObject({
      code: 'unavailable',
      message: 'Artist verification is temporarily unavailable. Please try again in a moment.',
    });

    expect(store.get('users/user-1')?.tokenBalance).toBe(19);
    expect(store.get('curationSessions/sess-multi')?.creditablePreFlightTokens).toBe(1);
    expect(getLedgerDocs('user-1').filter((d) => d.type === 'refund_pipeline_error')).toHaveLength(0);
  });

  it('skips wallet writes and uses neutral copy for Admin bypass technical errors', async () => {
    mockValidateSeedOriginBackend.mockRejectedValue(new Error('Gemini failure'));

    await expect(
      callValidate(
        {
          seed: 'Fugazi',
          curationSessionId: 'sess-admin',
          mode: 'initial_preflight',
          expectedProjectCost: 5,
        },
        true
      )
    ).rejects.toMatchObject({
      code: 'unavailable',
      message: 'Artist verification is temporarily unavailable. Please try again in a moment.',
    });

    expect(getLedgerDocs(ADMIN_UID)).toHaveLength(0);
  });

  it('handles escape_hatch rejection (keep 1T) and technical error (refund only escape 1T, keep initial credit)', async () => {
    mockValidateSeedOriginBackend.mockResolvedValue({
      id: 'Darko',
      origin: 'UK',
      genre: 'Punk',
      isValid: true,
      correctedInput: false,
      candidates: [{ id: 'darko-gb', name: 'Darko', origin: 'UK', genre: 'Punk' }],
    });
    mockVerifySeedInItunesCatalogBackend.mockResolvedValue({
      verified: true,
      itunesArtistId: 222,
      verifiedDisplayName: 'Darko',
      matchedReleases: ['Bonsai Mammoth'],
    });

    // Initial pre-flight charges 1T
    await callValidate({
      seed: 'Darko',
      curationSessionId: 'sess-escape',
      mode: 'initial_preflight',
      expectedProjectCost: 5,
    });
    expect(store.get('users/user-1')?.tokenBalance).toBe(19);

    // Escape hatch clean rejection retains 1T
    mockValidateSeedOriginBackend.mockResolvedValueOnce({
      id: 'Darko',
      origin: '',
      genre: '',
      isValid: false,
      correctedInput: false,
      candidates: [],
    });
    await expect(
      callValidate({
        seed: 'Darko',
        originHint: 'Japan',
        curationSessionId: 'sess-escape',
        mode: 'escape_hatch',
      })
    ).rejects.toMatchObject({ code: 'not-found' });
    expect(store.get('users/user-1')?.tokenBalance).toBe(18);

    // Escape hatch technical error refunds ONLY that 1T and keeps initialPreFlightCharged + 1T credit intact
    mockVerifySeedInItunesCatalogBackend.mockResolvedValueOnce({
      verified: false,
      itunesArtistId: null,
      verifiedDisplayName: null,
      matchedReleases: [],
      itunesUnavailable: true,
      reason: 'itunes_unavailable',
    });
    await expect(
      callValidate({
        seed: 'Darko',
        originHint: 'Germany',
        curationSessionId: 'sess-escape',
        mode: 'escape_hatch',
      })
    ).rejects.toMatchObject({
      code: 'unavailable',
      message: 'Catalog verification is temporarily busy. Your 1 token was refunded. Please try again in a moment.',
    });

    expect(store.get('users/user-1')?.tokenBalance).toBe(18);
    const session = store.get('curationSessions/sess-escape');
    expect(session?.initialPreFlightCharged).toBe(true);
    expect(session?.preFlightTokensDeducted).toBe(2);
    expect(session?.creditablePreFlightTokens).toBe(1);
    expect(session?.escapeHatchCallsUsed).toBe(1);
  });

  it('guards against double refunds and refunds after settlement', async () => {
    const debit = await chargePreFlightLookupIfNeeded({
      caller: { uid: 'user-1', email: 'listener@example.com', isAdmin: false },
      curationSessionId: 'sess-idem',
      mode: 'initial_preflight',
      expectedProjectCost: 5,
      seedLabel: 'Fugazi',
    });
    expect(debit.charged).toBe(1);
    expect(debit.txId).toBeTruthy();

    const [first, second] = await Promise.all([
      refundPreFlightLookupOnTechnicalError({
        uid: 'user-1',
        curationSessionId: 'sess-idem',
        debitTxId: debit.txId,
        mode: 'initial_preflight',
        reason: 'itunes_unavailable',
      }),
      refundPreFlightLookupOnTechnicalError({
        uid: 'user-1',
        curationSessionId: 'sess-idem',
        debitTxId: debit.txId,
        mode: 'initial_preflight',
        reason: 'itunes_unavailable',
      }),
    ]);

    expect(first.refundedTokens + second.refundedTokens).toBe(1);
    expect(store.get('users/user-1')?.tokenBalance).toBe(20);

    // Settled session blocks pre-flight refund
    const debit2 = await chargePreFlightLookupIfNeeded({
      caller: { uid: 'user-1', email: 'listener@example.com', isAdmin: false },
      curationSessionId: 'sess-settled',
      mode: 'initial_preflight',
      expectedProjectCost: 5,
      seedLabel: 'Fugazi',
    });
    await settleCurationProjectTokens({
      caller: { uid: 'user-1', email: 'listener@example.com', isAdmin: false },
      curationSessionId: 'sess-settled',
      totalProjectCost: 5,
      txType: 'spend_live_synthesis',
      description: 'Settled',
    });
    const blocked = await refundPreFlightLookupOnTechnicalError({
      uid: 'user-1',
      curationSessionId: 'sess-settled',
      debitTxId: debit2.txId,
      mode: 'initial_preflight',
      reason: 'itunes_unavailable',
    });
    expect(blocked.refundedTokens).toBe(0);
  });

  it('settles reduced project cost (15T/10T -> 5T) on the same session cleanly with 1T or 0T credit', async () => {
    // Case A: 1T credit kept (e.g., removed bounced artist)
    await chargePreFlightLookupIfNeeded({
      caller: { uid: 'user-1', email: 'listener@example.com', isAdmin: false },
      curationSessionId: 'sess-reduced-credit',
      mode: 'initial_preflight',
      expectedProjectCost: 15,
      seedLabel: 'Afraid To Die, Banjax Brigade',
    });
    const settledWithCredit = await settleCurationProjectTokens({
      caller: { uid: 'user-1', email: 'listener@example.com', isAdmin: false },
      curationSessionId: 'sess-reduced-credit',
      totalProjectCost: 5,
      txType: 'spend_live_synthesis',
      description: 'Zcene Synthesis: Afraid To Die',
    });
    expect(settledWithCredit.creditablePreFlight).toBe(1);
    expect(settledWithCredit.settlementCharged).toBe(4);
    expect(store.get('users/user-1')?.tokenBalance).toBe(15);

    // Case B: 0T credit (auto-refunded technical error, remaining seed was cached)
    store.delete('curationLocks/user-1');
    const debitB = await chargePreFlightLookupIfNeeded({
      caller: { uid: 'user-1', email: 'listener@example.com', isAdmin: false },
      curationSessionId: 'sess-reduced-refunded',
      mode: 'initial_preflight',
      expectedProjectCost: 10,
      seedLabel: 'Banjax Brigade',
    });
    await refundPreFlightLookupOnTechnicalError({
      uid: 'user-1',
      curationSessionId: 'sess-reduced-refunded',
      debitTxId: debitB.txId,
      mode: 'initial_preflight',
      reason: 'itunes_unavailable',
    });
    const settledNoCredit = await settleCurationProjectTokens({
      caller: { uid: 'user-1', email: 'listener@example.com', isAdmin: false },
      curationSessionId: 'sess-reduced-refunded',
      totalProjectCost: 5,
      txType: 'spend_direct_hit',
      description: 'Zcene Curation: Fugazi',
    });
    expect(settledNoCredit.creditablePreFlight).toBe(0);
    expect(settledNoCredit.settlementCharged).toBe(5);
    expect(store.get('users/user-1')?.tokenBalance).toBe(10);
  });
});
