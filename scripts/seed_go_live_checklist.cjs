/**
 * seed_go_live_checklist.cjs
 *
 * Idempotently seeds the admin-only Firestore checklist document
 * `adminLedger/goLiveChecklist` used by /engine Pillar 5.
 *
 * SAFETY:
 *   - Lives strictly outside dist/ and frontend imports.
 *   - Hard-asserts `serviceAccount.project_id === 'zcene-production'`.
 *   - Refreshes `automatedGates` on every run while preserving existing
 *     checked/note/checkedAt/checkedBy values on `opsSignoffs`.
 *
 * USAGE:
 *   node scripts/seed_go_live_checklist.cjs
 */

const path = require('path');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

const EXPECTED_PROJECT_ID = 'zcene-production';
const DOC_PATH = 'adminLedger/goLiveChecklist';

const AUTOMATED_GATES = [
  {
    id: 'gate-wallet-rules',
    label: 'Wallet, ledger & global cache write lockdown',
    suite: 'tests/v46-phase1-security-audit.test.tsx',
    detail: 'Locks users wallet fields, curationJobs, /artists, /labels, /genres, and adminLedger rules.',
    status: 'verified',
  },
  {
    id: 'gate-sprint1-backend',
    label: 'Backend anti-rinsing, CORS, maxInstances & proxy caps',
    suite: 'functions/tests/sprint1SecurityLockdown.test.ts',
    detail: 'Verifies ALLOW_SIMULATED_TOPUP=false, TTS/JIT eligibility and daily caps, and server-side bounds.',
    status: 'verified',
  },
  {
    id: 'gate-sprint1-frontend',
    label: 'server.js XSS/SSRF lockdown & https: link validation',
    suite: 'tests/v50_4-sprint1-security-lockdown.test.tsx',
    detail: 'Covers OG HTML escaping, SSRF allowlist, /api/gemini POST-only 128 KB / 4096-token clamps, and DetailsPanel URL checks.',
    status: 'verified',
  },
  {
    id: 'gate-curation-locks',
    label: 'Atomic 1-at-a-time curation concurrency & stale-job refunds',
    suite: 'functions/tests/curationLockAndRefund.test.ts',
    detail: 'Confirms per-user atomic locks, retry cooldowns, and auto-refunds on stalled or failed jobs.',
    status: 'verified',
  },
  {
    id: 'gate-topup-and-grant',
    label: 'Admin token grant & simulated top-up kill switch',
    suite: 'functions/tests/phase2AdminGrantAndTopUp.test.ts',
    detail: 'Proves adminGrantTokens requires verified admin and simulateStripeTopUpCallable respects ALLOW_SIMULATED_TOPUP.',
    status: 'verified',
  },
  {
    id: 'gate-gdpr-erasure',
    label: 'GDPR Article 17 server-side account erasure',
    suite: 'functions/tests/deleteUserAccount.test.ts',
    detail: 'Verifies full subcollection, lock, daily-usage, and Auth cleanup with zero-PII financial retention.',
    status: 'verified',
  },
  {
    id: 'gate-sprint2-privacy-headers',
    label: 'AdSense removal, Consent Mode v2, admin routes, share allowlist & CSP',
    suite: 'tests/v50_5-sprint2-privacy-admin-headers.test.tsx',
    detail: 'Proves AdSense is stripped, GA4 waits for analytics consent, /source is gone, sharedZcenes uses an explicit allowlist, and CSP headers match.',
    status: 'verified',
  },
];

const DEFAULT_OPS_SIGNOFFS = [
  {
    id: 'gcp-billing-budget',
    label: 'GCP billing budget & spend alerts configured',
    owner: 'Ops',
    description: 'Set monthly budget alerts at 50%, 80%, and 100% plus hard API quotas for Gemini and Chirp 3: HD TTS.',
    checked: false,
    note: '',
    checkedAt: null,
    checkedBy: null,
  },
  {
    id: 'firebase-app-check-enforce',
    label: 'Firebase App Check enforced in Console',
    owner: 'Ops',
    description: 'Flip reCAPTCHA Enterprise App Check from Monitor Mode to Enforce for Cloud Functions and Firestore after smoke-testing zcene.online.',
    checked: false,
    note: '',
    checkedAt: null,
    checkedBy: null,
  },
  {
    id: 'stripe-live-webhooks',
    label: 'Stripe live Checkout & webhook end-to-end test',
    owner: 'Billing',
    description: 'Verify live webhook signature checking, idempotent credit fulfillment, receipt emails, and ALLOW_SIMULATED_TOPUP=false.',
    checked: false,
    note: '',
    checkedAt: null,
    checkedBy: null,
  },
  {
    id: 'uk-eu-terms-merchant',
    label: 'UK/EU legal, privacy, refund & merchant details verified',
    owner: 'Legal',
    description: 'Confirm Terms of Service, Privacy Notice, Cookie Settings, 14-day digital delivery waiver, and business contact details.',
    checked: false,
    note: '',
    checkedAt: null,
    checkedBy: null,
  },
  {
    id: 'drop-global-wall',
    label: 'Remove GlobalWall beta password gate for public launch',
    owner: 'Launch',
    description: 'After every item above is checked and verified in production, disable GlobalWall and run a logged-out smoke test on zcene.online.',
    checked: false,
    note: '',
    checkedAt: null,
    checkedBy: null,
  },
];

async function run() {
  const serviceAccountPath = path.resolve(__dirname, '../firebase-service-account.json');
  const serviceAccount = require(serviceAccountPath);

  if (!serviceAccount || serviceAccount.project_id !== EXPECTED_PROJECT_ID) {
    throw new Error(
      `Refusing to seed checklist: expected project_id="${EXPECTED_PROJECT_ID}", got "${serviceAccount && serviceAccount.project_id}"`
    );
  }

  initializeApp({
    credential: cert(serviceAccount),
    projectId: EXPECTED_PROJECT_ID,
  });

  const db = getFirestore();
  const ref = db.doc(DOC_PATH);
  const snap = await ref.get();
  const existingData = snap.exists ? snap.data() || {} : {};
  const existingOps = Array.isArray(existingData.opsSignoffs) ? existingData.opsSignoffs : [];
  const existingById = new Map(
    existingOps
      .filter((item) => item && typeof item.id === 'string')
      .map((item) => [item.id, item])
  );

  const mergedOpsSignoffs = DEFAULT_OPS_SIGNOFFS.map((def) => {
    const prev = existingById.get(def.id);
    if (!prev) return def;
    return {
      ...def,
      checked: prev.checked === true,
      note: typeof prev.note === 'string' ? prev.note : '',
      checkedAt: prev.checkedAt || null,
      checkedBy: prev.checkedBy || null,
    };
  });

  await ref.set(
    {
      schemaVersion: 1,
      automatedGates: AUTOMATED_GATES,
      opsSignoffs: mergedOpsSignoffs,
      updatedAt: FieldValue.serverTimestamp(),
      seededAt: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  console.log(
    `[GoLiveChecklist] Seeded ${DOC_PATH} in ${EXPECTED_PROJECT_ID} ` +
    `(automatedGates=${AUTOMATED_GATES.length}, opsSignoffs=${mergedOpsSignoffs.length}, ` +
    `preservedChecked=${mergedOpsSignoffs.filter((item) => item.checked).length})`
  );
}

run().catch((err) => {
  console.error('[GoLiveChecklist] Seed failed:', err);
  process.exit(1);
});
