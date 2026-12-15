/**
 * scripts/backfillArtistSearchTokens.cjs
 *
 * Idempotent searchTokens backfill script for canonical non-stub /artists documents.
 *
 * SAFETY DEFAULTS:
 *   - Defaults strictly to READ-ONLY --dry-run mode (ZERO writes/updates).
 *   - Requires BOTH --execute AND --confirm-project=zcene-production to mutate Firestore.
 *   - Hard-asserts serviceAccount.project_id === 'zcene-production' before any action.
 *   - Skips internal/system docs and _isStub / redirectTo / isAmbiguous router stubs.
 *   - Updates ONLY the searchTokens array field on canonical /artists docs.
 *
 * USAGE:
 *   node scripts/backfillArtistSearchTokens.cjs --dry-run
 *   node scripts/backfillArtistSearchTokens.cjs --execute --confirm-project=zcene-production
 */

const fs = require('fs');
const path = require('path');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

const EXPECTED_PROJECT_ID = 'zcene-production';
const BATCH_SIZE = 400;

function parseCliArgs(argv) {
  const args = argv.slice(2);
  const hasExecute = args.includes('--execute');
  const hasDryRun = args.includes('--dry-run');
  const confirmArg = args.find((a) => a.startsWith('--confirm-project='));
  const confirmProject = confirmArg ? confirmArg.slice('--confirm-project='.length) : null;

  if (hasExecute && hasDryRun) {
    console.error('[ABORT] Cannot pass both --execute and --dry-run.');
    process.exit(1);
  }

  if (hasExecute && confirmProject !== EXPECTED_PROJECT_ID) {
    console.error(
      `[ABORT] Refusing to execute without exact confirmation flag: --confirm-project=${EXPECTED_PROJECT_ID}`
    );
    process.exit(1);
  }

  return {
    isExecute: hasExecute && !hasDryRun && confirmProject === EXPECTED_PROJECT_ID,
    mode: hasExecute ? 'EXECUTE' : 'DRY-RUN (READ-ONLY)',
  };
}

function loadTokenBuilder() {
  const compiledPath = path.resolve(__dirname, '../functions/lib/shared/artistSearchTokens.js');
  if (!fs.existsSync(compiledPath)) {
    console.error(
      `[ABORT] Missing compiled helper at ${compiledPath}. Run "npm --prefix functions run build" first.`
    );
    process.exit(1);
  }
  const mod = require(compiledPath);
  if (typeof mod.buildArtistSearchTokens !== 'function') {
    console.error('[ABORT] buildArtistSearchTokens export not found in compiled helper.');
    process.exit(1);
  }
  return mod.buildArtistSearchTokens;
}

function isInternalDocId(docId) {
  return !docId || docId.startsWith('_') || docId.startsWith('.') || docId === 'connection' || docId.includes('system');
}

function isRouterStubDoc(data) {
  if (!data || typeof data !== 'object') return true;
  return data._isStub === true || Boolean(data.redirectTo) || data.isAmbiguous === true;
}

function extractDisplayName(data, docId) {
  let detailsObj = null;
  if (data.detailsCache) {
    try {
      const parsed = typeof data.detailsCache === 'string'
        ? JSON.parse(data.detailsCache)
        : data.detailsCache;
      const root = Array.isArray(parsed)
        ? (Array.isArray(parsed[0]) ? parsed[0][1] : parsed[0])
        : parsed;
      detailsObj = root && (root.details || root);
    } catch {
      detailsObj = null;
    }
  }

  const fromDetails =
    (detailsObj && typeof detailsObj.artist === 'string' && detailsObj.artist.trim()) ||
    (detailsObj && typeof detailsObj.name === 'string' && detailsObj.name.trim()) ||
    '';

  return fromDetails || data.seedArtists || data.name || data.artistId || docId;
}

function arraysEqual(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b)) return false;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

async function main() {
  const cli = parseCliArgs(process.argv);
  const buildArtistSearchTokens = loadTokenBuilder();

  const serviceAccountPath = path.resolve(__dirname, '../firebase-service-account.json');
  const serviceAccount = require(serviceAccountPath);

  if (!serviceAccount || serviceAccount.project_id !== EXPECTED_PROJECT_ID) {
    console.error(
      `[ABORT] Service account project_id mismatch. Expected "${EXPECTED_PROJECT_ID}", got "${serviceAccount?.project_id || 'undefined'}".`
    );
    process.exit(1);
  }

  initializeApp({ credential: cert(serviceAccount) });
  const db = getFirestore();

  console.log(`[Backfill searchTokens] Mode: ${cli.mode} | Project: ${EXPECTED_PROJECT_ID}`);

  const snapshot = await db.collection('artists').get();
  let totalDocs = 0;
  let skippedInternal = 0;
  let skippedStubs = 0;
  let alreadyUpToDate = 0;
  let emptyTokensSkipped = 0;
  const pendingUpdates = [];
  const featuredSamples = new Map();
  const extraSamples = [];

  for (const docSnap of snapshot.docs) {
    totalDocs += 1;
    const docId = docSnap.id;
    const data = docSnap.data();

    if (isInternalDocId(docId)) {
      skippedInternal += 1;
      continue;
    }
    if (isRouterStubDoc(data)) {
      skippedStubs += 1;
      continue;
    }

    const displayName = extractDisplayName(data, docId);
    const nextTokens = buildArtistSearchTokens([
      displayName,
      data.seedArtists,
      data.name,
      data.artistId,
      docId,
    ]);

    if (nextTokens.length === 0) {
      emptyTokensSkipped += 1;
      continue;
    }

    if (docId === 'ludwig-van-beethoven-de' || docId === 'ryuichi-sakamoto-jp') {
      featuredSamples.set(docId, { displayName, nextTokens });
    } else if (extraSamples.length < 3) {
      extraSamples.push({ docId, displayName, nextTokens });
    }

    if (arraysEqual(data.searchTokens, nextTokens)) {
      alreadyUpToDate += 1;
      continue;
    }

    pendingUpdates.push({ ref: docSnap.ref, docId, displayName, nextTokens });
  }

  console.log(`[Backfill searchTokens] Scan Summary:`);
  console.log(`  Total /artists docs scanned : ${totalDocs}`);
  console.log(`  Skipped internal/system     : ${skippedInternal}`);
  console.log(`  Skipped router stubs        : ${skippedStubs}`);
  console.log(`  Skipped empty tokens        : ${emptyTokensSkipped}`);
  console.log(`  Already up-to-date          : ${alreadyUpToDate}`);
  console.log(`  Canonical docs needing sync : ${pendingUpdates.length}`);

  for (const targetId of ['ludwig-van-beethoven-de', 'ryuichi-sakamoto-jp']) {
    const sample = featuredSamples.get(targetId);
    if (sample) {
      console.log(`  Sample [${targetId}] ("${sample.displayName}"): ${JSON.stringify(sample.nextTokens)}`);
    } else {
      console.log(`  Sample [${targetId}]: not found as canonical doc in /artists`);
    }
  }
  for (const sample of extraSamples) {
    console.log(`  Sample [${sample.docId}] ("${sample.displayName}"): ${JSON.stringify(sample.nextTokens.slice(0, 10))} (${sample.nextTokens.length} tokens)`);
  }

  if (!cli.isExecute) {
    console.log('[Backfill searchTokens] Dry-run complete. Zero Firestore writes performed.');
    return;
  }

  let written = 0;
  for (let i = 0; i < pendingUpdates.length; i += BATCH_SIZE) {
    const chunk = pendingUpdates.slice(i, i + BATCH_SIZE);
    const batch = db.batch();
    for (const item of chunk) {
      batch.update(item.ref, { searchTokens: item.nextTokens });
    }
    await batch.commit();
    written += chunk.length;
    console.log(`[Backfill searchTokens] Committed batch: ${written}/${pendingUpdates.length}`);
  }

  // Post-write verification pass
  const verifySnap = await db.collection('artists').get();
  let remainingMissing = 0;
  for (const docSnap of verifySnap.docs) {
    const docId = docSnap.id;
    const data = docSnap.data();
    if (isInternalDocId(docId) || isRouterStubDoc(data)) continue;
    if (!Array.isArray(data.searchTokens) || data.searchTokens.length === 0) {
      remainingMissing += 1;
    }
  }

  console.log(`[Backfill searchTokens] Execute complete. Updated ${written} canonical /artists docs. Remaining canonical docs lacking searchTokens: ${remainingMissing}`);
}

main().catch((err) => {
  console.error('[Backfill searchTokens] Fatal error:', err);
  process.exit(1);
});
