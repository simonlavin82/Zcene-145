// scripts/purge_afraid_to_die_poison.cjs
const fs = require('fs');
const path = require('path');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

const TARGET_PROJECT_ID = 'zcene-production';
const EXECUTE_FLAG = process.argv.includes('--execute');

const serviceAccountPath = path.resolve(__dirname, '../firebase-service-account.json');
if (!fs.existsSync(serviceAccountPath)) {
  console.error(`ERROR: Service account file not found at ${serviceAccountPath}`);
  process.exit(1);
}

const serviceAccount = require(serviceAccountPath);
if (serviceAccount.project_id !== TARGET_PROJECT_ID) {
  console.error(
    `ABORT: Expected project_id="${TARGET_PROJECT_ID}", got "${serviceAccount.project_id}". Refusing to run.`
  );
  process.exit(1);
}

initializeApp({
  credential: cert(serviceAccount),
});

const db = getFirestore();

const PRIMARY_POISON_DOCS = ['afraid-to-die-gb', 'afraid-to-die'];
const PEER_ENTITY_DOCS = ['mastermind-gb', 'rapture-gb', 'insist-gb'];
const PEER_STUB_DOCS = ['mastermind', 'rapture', 'insist'];
const ALL_NAMED_TARGETS = [...PRIMARY_POISON_DOCS, ...PEER_ENTITY_DOCS, ...PEER_STUB_DOCS];

function unwrapDetails(data) {
  if (!data || typeof data !== 'object') return null;
  let dc = data.detailsCache;
  if (typeof dc === 'string') {
    try {
      dc = JSON.parse(dc);
    } catch {
      dc = null;
    }
  }
  if (Array.isArray(dc) && dc.length > 0) {
    const first = dc[0];
    dc = Array.isArray(first) ? first[1] : first;
  }
  return dc && typeof dc === 'object' ? dc : data;
}

function isVerifiedArtistData(data) {
  if (!data || data._isStub) return false;
  const profile = unwrapDetails(data);
  if (!profile) return false;
  const imageUrl = typeof profile.imageUrl === 'string' ? profile.imageUrl.trim() : '';
  const hasVerifiedCdnImage =
    Boolean(imageUrl) &&
    imageUrl !== 'not-found' &&
    /^https?:\/\/[^/]*mzstatic\.com\//i.test(imageUrl);
  const itunesId = Number(profile.itunesArtistId);
  return hasVerifiedCdnImage && Number.isFinite(itunesId) && itunesId > 0;
}

function summarizeDoc(docId, snap, plannedAction) {
  if (!snap.exists) {
    return {
      docId,
      exists: false,
      isStub: '-',
      redirectTo: '-',
      imageUrl: '-',
      itunesArtistId: '-',
      discographyCount: 0,
      discographyTitles: '[]',
      dataIntegrityStatus: '-',
      plannedAction,
    };
  }
  const data = snap.data() || {};
  const profile = data._isStub ? data : (unwrapDetails(data) || data);
  const discog = Array.isArray(profile.discography) ? profile.discography : [];
  const titles = discog
    .map((d) => (typeof d?.albumName === 'string' ? d.albumName.trim() : ''))
    .filter(Boolean);
  return {
    docId,
    exists: true,
    isStub: Boolean(data._isStub),
    redirectTo: data.redirectTo || '-',
    imageUrl: profile.imageUrl ?? null,
    itunesArtistId: profile.itunesArtistId ?? null,
    discographyCount: discog.length,
    discographyTitles: JSON.stringify(titles),
    dataIntegrityStatus: data.dataIntegrityStatus || '-',
    plannedAction,
  };
}

async function runPurge() {
  console.log(`\n=== Zcene Tier 1 Poison Cleanup (${EXECUTE_FLAG ? 'EXECUTE MODE' : 'DRY-RUN MODE'}) ===`);
  console.log(`Project: ${serviceAccount.project_id}\n`);

  const targetSnapMap = new Map();
  for (const docId of ALL_NAMED_TARGETS) {
    const snap = await db.collection('artists').doc(docId).get();
    targetSnapMap.set(docId, snap);
  }

  // Determine planned deletes on primary & peer entity docs
  const docsToDelete = new Set();

  for (const primaryId of ['afraid-to-die-gb']) {
    const snap = targetSnapMap.get(primaryId);
    if (snap && snap.exists) {
      docsToDelete.add(primaryId);
    }
  }

  for (const peerId of PEER_ENTITY_DOCS) {
    const snap = targetSnapMap.get(peerId);
    if (!snap || !snap.exists) continue;
    const data = snap.data() || {};
    if (!isVerifiedArtistData(data)) {
      docsToDelete.add(peerId);
    }
  }

  // Also handle primary bare doc 'afraid-to-die'
  const atdBareSnap = targetSnapMap.get('afraid-to-die');
  if (atdBareSnap && atdBareSnap.exists) {
    const d = atdBareSnap.data() || {};
    if (!d.candidates || d.candidates.length <= 1 || d.redirectTo === 'afraid-to-die-gb' || !isVerifiedArtistData(d)) {
      docsToDelete.add('afraid-to-die');
    }
  }

  // Scan all stubs in /artists referencing any doc marked for deletion or primary poisoned target
  const referencedStubTargets = new Set([...docsToDelete, 'afraid-to-die-gb']);
  const stubsSnap = await db.collection('artists').where('_isStub', '==', true).get();

  const extraScannedStubs = new Map();
  for (const stubDoc of stubsSnap.docs) {
    if (targetSnapMap.has(stubDoc.id)) continue;
    const data = stubDoc.data() || {};
    const redirectHit = typeof data.redirectTo === 'string' && referencedStubTargets.has(data.redirectTo);
    const candidateHit = Array.isArray(data.candidates) && data.candidates.some((c) => referencedStubTargets.has(c?.id));
    if (redirectHit || candidateHit) {
      extraScannedStubs.set(stubDoc.id, stubDoc);
    }
  }

  const allInspectedIds = [
    ...ALL_NAMED_TARGETS,
    ...Array.from(extraScannedStubs.keys()),
  ];

  const rows = [];
  const actions = [];

  for (const docId of allInspectedIds) {
    const snap = targetSnapMap.get(docId) || extraScannedStubs.get(docId);
    if (!snap || !snap.exists) {
      rows.push(summarizeDoc(docId, { exists: false }, 'NONE (missing)'));
      continue;
    }

    const data = snap.data() || {};
    if (docsToDelete.has(docId)) {
      rows.push(summarizeDoc(docId, snap, 'DELETE'));
      actions.push({ type: 'delete', docId, snap });
      continue;
    }

    if (PEER_ENTITY_DOCS.includes(docId)) {
      rows.push(summarizeDoc(docId, snap, 'KEEP (verified)'));
      continue;
    }

    // Bare peer/scanned stub evaluation
    if (data._isStub) {
      const candidates = Array.isArray(data.candidates) ? data.candidates : [];
      const remainingCandidates = candidates.filter((c) => !docsToDelete.has(c?.id));
      const redirectPointsToDeleted =
        typeof data.redirectTo === 'string' && docsToDelete.has(data.redirectTo);

      if (redirectPointsToDeleted && remainingCandidates.length === 0) {
        rows.push(summarizeDoc(docId, snap, 'DELETE'));
        actions.push({ type: 'delete', docId, snap });
      } else if (candidates.length > remainingCandidates.length) {
        if (remainingCandidates.length === 0) {
          rows.push(summarizeDoc(docId, snap, 'DELETE'));
          actions.push({ type: 'delete', docId, snap });
        } else {
          const nextRedirect =
            remainingCandidates.length === 1
              ? remainingCandidates[0].id
              : redirectPointsToDeleted
                ? null
                : data.redirectTo || null;
          const nextUpdate = {
            candidates: remainingCandidates,
            redirectTo: nextRedirect,
            isAmbiguous: remainingCandidates.length > 1,
          };
          rows.push(summarizeDoc(docId, snap, `PRUNE_CANDIDATE (${candidates.length} -> ${remainingCandidates.length})`));
          actions.push({ type: 'prune', docId, snap, update: nextUpdate });
        }
      } else {
        rows.push(summarizeDoc(docId, snap, 'KEEP'));
      }
      continue;
    }

    rows.push(summarizeDoc(docId, snap, 'KEEP (verified)'));
  }

  console.table(rows);
  console.log(`\nPlanned mutations: ${actions.length}`);

  if (!EXECUTE_FLAG) {
    console.log('\n[DRY-RUN COMPLETE] Zero Firestore mutations performed. Re-run with --execute after review.');
    return;
  }

  if (actions.length === 0) {
    console.log('\n[EXECUTE COMPLETE] Nothing to mutate.');
    return;
  }

  const backupDir = path.resolve(__dirname, 'backups');
  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
  }
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.join(backupDir, `afraid_to_die_purge_${timestamp}.json`);
  const backupPayload = {
    projectId: serviceAccount.project_id,
    createdAt: new Date().toISOString(),
    docs: actions.map((a) => ({
      docId: a.docId,
      action: a.type,
      data: a.snap.data(),
    })),
  };
  fs.writeFileSync(backupPath, JSON.stringify(backupPayload, null, 2), 'utf8');
  console.log(`\nBackup saved to: ${backupPath}`);

  for (const act of actions) {
    const ref = db.collection('artists').doc(act.docId);
    if (act.type === 'delete') {
      await ref.delete();
      const verifySnap = await ref.get();
      console.log(`  [DELETED] artists/${act.docId} (exists after delete: ${verifySnap.exists})`);
    } else if (act.type === 'prune') {
      await ref.set(
        {
          ...act.update,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      const verifySnap = await ref.get();
      console.log(`  [PRUNED] artists/${act.docId} (candidates left: ${verifySnap.data()?.candidates?.length ?? 0})`);
    }
  }

  console.log('\n[EXECUTE COMPLETE] All planned mutations applied and verified.');
}

runPurge()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Purge script error:', err);
    process.exit(1);
  });
