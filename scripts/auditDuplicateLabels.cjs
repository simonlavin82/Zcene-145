/**
 * scripts/auditDuplicateLabels.cjs
 *
 * Strictly READ-ONLY dry-run audit for Firestore /labels collection.
 * Groups suffix-variant duplicates (e.g. domino vs domino-recording-company,
 * creation vs creation-records), lists solo non-canonical slugs, compares
 * doc richness/completeness for survivor selection, and flags disjoint-genre
 * homonyms.
 *
 * SAFETY GUARANTEES:
 *   - ZERO write/update/delete code paths (strictly read-only inspection only).
 *   - Hard-asserts serviceAccount.project_id === 'zcene-production'.
 *   - Scans db.collection('labels').get() ONLY (skips projects / sharedZcenes).
 *   - Loads normalizeCanonicalLabelId & areLabelProfilesGenreCompatible directly from
 *     compiled functions/lib/ artifacts for 100% production parity.
 *
 * USAGE:
 *   node scripts/auditDuplicateLabels.cjs
 */

const fs = require('fs');
const path = require('path');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

const EXPECTED_PROJECT_ID = 'zcene-production';

function loadProductionHelpers() {
  const normPath = path.resolve(__dirname, '../functions/lib/shared/labelNormalization.js');
  const curatorPath = path.resolve(__dirname, '../functions/lib/services/curatorService.js');

  if (!fs.existsSync(normPath)) {
    console.error(`[ABORT] Missing compiled helper at ${normPath}. Run "npm --prefix functions run build" first.`);
    process.exit(1);
  }
  if (!fs.existsSync(curatorPath)) {
    console.error(`[ABORT] Missing compiled helper at ${curatorPath}. Run "npm --prefix functions run build" first.`);
    process.exit(1);
  }

  const normMod = require(normPath);
  const curatorMod = require(curatorPath);

  if (typeof normMod.normalizeCanonicalLabelId !== 'function') {
    console.error('[ABORT] normalizeCanonicalLabelId export not found in compiled helper.');
    process.exit(1);
  }
  if (typeof curatorMod.areLabelProfilesGenreCompatible !== 'function') {
    console.error('[ABORT] areLabelProfilesGenreCompatible export not found in compiled curatorService.');
    process.exit(1);
  }

  return {
    normalizeCanonicalLabelId: normMod.normalizeCanonicalLabelId,
    areLabelProfilesGenreCompatible: curatorMod.areLabelProfilesGenreCompatible,
  };
}

function isInternalDocId(docId) {
  return !docId || docId.startsWith('_') || docId.startsWith('.') || docId === 'connection' || docId.includes('system');
}

function isStubOrRedirect(data) {
  if (!data || typeof data !== 'object') return true;
  return data._isStub === true || Boolean(data.redirectTo) || data.isAmbiguous === true;
}

function parseDetailsObject(rawDetails) {
  if (!rawDetails) return null;
  try {
    let parsed = typeof rawDetails === 'string' ? JSON.parse(rawDetails) : rawDetails;
    if (typeof parsed === 'string') {
      parsed = JSON.parse(parsed);
    }
    if (Array.isArray(parsed) && parsed.length > 0) {
      parsed = Array.isArray(parsed[0]) ? parsed[0][1] : parsed[0];
    }
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function formatTimestamp(ts) {
  if (!ts) return 'n/a';
  if (typeof ts.toDate === 'function') {
    return ts.toDate().toISOString();
  }
  if (typeof ts === 'string' || typeof ts === 'number') {
    const d = new Date(ts);
    return Number.isNaN(d.getTime()) ? String(ts) : d.toISOString();
  }
  return 'n/a';
}

function scoreLabelDoc(docId, canonicalId, data, parsed) {
  const details = parsed && parsed.details && typeof parsed.details === 'object' ? parsed.details : {};
  const summary = String(parsed?.summary || data?.summary || data?.bio || '').trim();
  const genre = String(details.genre || data?.genre || '').trim();
  const origin = String(details.origin || data?.origin || '').trim();
  const founded = String(details.founded || data?.founded || '').trim();
  const recommendationReason = String(parsed?.recommendationReason || '').trim();
  const notableArtists = Array.isArray(details.notableArtists) ? details.notableArtists.filter(Boolean) : [];
  const discography = Array.isArray(parsed?.discography) ? parsed.discography.filter(Boolean) : [];
  const members = Array.isArray(parsed?.members) ? parsed.members.filter(Boolean) : [];
  const links = Array.isArray(parsed?.links) ? parsed.links.filter((l) => l && l.url) : [];
  const integrity = String(data?.dataIntegrityStatus || '').trim();

  let score = 0;
  if (docId === canonicalId) score += 20;
  if (summary.length >= 80) score += 15;
  if (summary.length >= 200) score += 5;
  if (genre) score += 10;
  if (origin) score += 10;
  if (founded) score += 10;
  if (recommendationReason) score += 10;
  score += 2 * Math.min(notableArtists.length, 6);
  score += 2 * Math.min(discography.length, 6);
  if (members.length > 0) score += 5;
  if (links.length > 0) score += 5;
  if (integrity === 'verified') score += 5;

  return {
    docId,
    canonicalId,
    score,
    isCanonicalKey: docId === canonicalId,
    labelId: data?.labelId || null,
    artistIdField: data?.artistId || null,
    displayName: details.artist || data?.seedArtists || data?.name || data?.label || null,
    summaryLen: summary.length,
    genre: genre || null,
    origin: origin || null,
    founded: founded || null,
    notableCount: notableArtists.length,
    discogCount: discography.length,
    membersCount: members.length,
    linksCount: links.length,
    hasRecReason: Boolean(recommendationReason),
    dataIntegrityStatus: integrity || null,
    hitCount: Number(data?.hitCount || 0),
    createdAt: formatTimestamp(data?.createdAt),
    updatedAt: formatTimestamp(data?.updatedAt || data?.curatedAt || data?.cachedAt),
    parsedProfile: parsed,
  };
}

function printEntrySummary(entry, tag) {
  const prefix = tag ? `[${tag}] ` : '';
  console.log(
    `  - ${prefix}${entry.docId}  (score=${entry.score}, canonicalKey=${entry.isCanonicalKey}, ` +
      `summary=${entry.summaryLen}ch, genre=${entry.genre || 'none'}, origin=${entry.origin || 'none'}, ` +
      `founded=${entry.founded || 'none'}, notable=${entry.notableCount}, discog=${entry.discogCount}, ` +
      `members=${entry.membersCount}, links=${entry.linksCount}, recReason=${entry.hasRecReason}, ` +
      `status=${entry.dataIntegrityStatus || 'n/a'}, hits=${entry.hitCount})`
  );
  console.log(
    `      display="${entry.displayName || 'n/a'}" | labelId=${entry.labelId || 'none'} ` +
      `${entry.artistIdField ? `| STALE_artistId=${entry.artistIdField} ` : ''}` +
      `| created=${entry.createdAt} | updated=${entry.updatedAt}`
  );
}

async function main() {
  const { normalizeCanonicalLabelId, areLabelProfilesGenreCompatible } = loadProductionHelpers();

  const serviceAccountPath = path.resolve(__dirname, '../firebase-service-account.json');
  const serviceAccount = require(serviceAccountPath);

  if (!serviceAccount || serviceAccount.project_id !== EXPECTED_PROJECT_ID) {
    console.error(
      `[ABORT] Service account project_id mismatch. Expected "${EXPECTED_PROJECT_ID}", got "${serviceAccount?.project_id || 'undefined'}".`
    );
    process.exit(1);
  }

  initializeApp({
    credential: cert(serviceAccount),
    projectId: EXPECTED_PROJECT_ID,
  });

  const db = getFirestore();

  console.log('====================================================================');
  console.log('  ZCENE /labels DRY-RUN DUPLICATE AUDIT (STRICTLY READ-ONLY)');
  console.log(`  Project: ${EXPECTED_PROJECT_ID}`);
  console.log('====================================================================\n');

  const snap = await db.collection('labels').get();
  const totalDocs = snap.size;

  let internalSkipped = 0;
  const stubsAndRedirects = [];
  const groups = new Map(); // canonicalId -> entry[]
  const displayKeyMismatches = [];

  for (const docSnap of snap.docs) {
    const docId = docSnap.id;
    const data = docSnap.data() || {};

    if (isInternalDocId(docId)) {
      internalSkipped++;
      continue;
    }

    if (isStubOrRedirect(data)) {
      stubsAndRedirects.push({
        docId,
        _isStub: Boolean(data._isStub),
        isAmbiguous: Boolean(data.isAmbiguous),
        redirectTo: data.redirectTo || null,
        canonicalFromId: normalizeCanonicalLabelId(docId),
      });
      continue;
    }

    const parsed = parseDetailsObject(data.detailsCache);
    const canonicalFromId = normalizeCanonicalLabelId(docId);
    const canonicalKey = canonicalFromId || docId;
    const entry = scoreLabelDoc(docId, canonicalKey, data, parsed);

    const altRaw = data.labelId || parsed?.details?.artist || data.seedArtists || '';
    const canonicalFromMeta = altRaw ? normalizeCanonicalLabelId(String(altRaw)) : '';
    if (canonicalFromMeta && canonicalFromMeta !== canonicalKey) {
      displayKeyMismatches.push({
        docId,
        canonicalFromId: canonicalKey,
        metaSource: altRaw,
        canonicalFromMeta,
      });
    }

    if (!groups.has(canonicalKey)) {
      groups.set(canonicalKey, []);
    }
    groups.get(canonicalKey).push(entry);
  }

  const collisionGroups = [];
  const soloNonCanonical = [];
  let soloCanonicalCount = 0;

  for (const [canonicalKey, entries] of groups.entries()) {
    if (entries.length >= 2) {
      entries.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        if (a.isCanonicalKey !== b.isCanonicalKey) return a.isCanonicalKey ? -1 : 1;
        return a.docId.localeCompare(b.docId);
      });
      collisionGroups.push({ canonicalKey, entries });
    } else if (entries[0].docId !== canonicalKey) {
      soloNonCanonical.push(entries[0]);
    } else {
      soloCanonicalCount++;
    }
  }

  collisionGroups.sort((a, b) => a.canonicalKey.localeCompare(b.canonicalKey));
  soloNonCanonical.sort((a, b) => a.docId.localeCompare(b.docId));

  console.log('SUMMARY');
  console.log(`  Total /labels documents scanned : ${totalDocs}`);
  console.log(`  Internal/system skipped         : ${internalSkipped}`);
  console.log(`  Stub / redirect / ambiguous     : ${stubsAndRedirects.length}`);
  console.log(`  Solo canonical (clean)          : ${soloCanonicalCount}`);
  console.log(`  Duplicate collision groups      : ${collisionGroups.length}`);
  console.log(`  Solo non-canonical slugs        : ${soloNonCanonical.length}`);
  console.log(`  ID-vs-metadata canonical drift  : ${displayKeyMismatches.length}`);
  console.log('');

  console.log('--------------------------------------------------------------------');
  console.log(`1. DUPLICATE COLLISION GROUPS (${collisionGroups.length})`);
  console.log('--------------------------------------------------------------------');
  if (collisionGroups.length === 0) {
    console.log('  None found.');
  } else {
    for (const group of collisionGroups) {
      let hasHomonymWarning = false;
      for (let i = 0; i < group.entries.length; i++) {
        for (let j = i + 1; j < group.entries.length; j++) {
          const a = group.entries[i].parsedProfile;
          const b = group.entries[j].parsedProfile;
          if (a && b && !areLabelProfilesGenreCompatible(a, b)) {
            hasHomonymWarning = true;
          }
        }
      }
      const survivor = group.entries[0];
      console.log(
        `\nGroup "${group.canonicalKey}" (${group.entries.length} docs)` +
          (hasHomonymWarning ? '  *** MANUAL REVIEW — POSSIBLE HOMONYM (DISJOINT GENRES) ***' : '')
      );
      group.entries.forEach((entry, idx) => {
        const tag = idx === 0
          ? (hasHomonymWarning ? 'HIGHEST SCORE' : 'SURVIVOR')
          : 'DUPLICATE';
        printEntrySummary(entry, tag);
      });
      if (!survivor.isCanonicalKey && !hasHomonymWarning) {
        console.log(
          `      NOTE: Highest-scoring doc "${survivor.docId}" is not stored at canonical key "${group.canonicalKey}".`
        );
      }
    }
  }

  console.log('\n--------------------------------------------------------------------');
  console.log(`2. SOLO NON-CANONICAL SLUGS (${soloNonCanonical.length})`);
  console.log('--------------------------------------------------------------------');
  if (soloNonCanonical.length === 0) {
    console.log('  None found.');
  } else {
    for (const entry of soloNonCanonical) {
      console.log(`  - ${entry.docId}  ->  ${entry.canonicalId}`);
      printEntrySummary(entry, 'SOLO');
    }
  }

  console.log('\n--------------------------------------------------------------------');
  console.log(`3. ID-VS-METADATA CANONICAL DRIFT (${displayKeyMismatches.length})`);
  console.log('--------------------------------------------------------------------');
  if (displayKeyMismatches.length === 0) {
    console.log('  None found.');
  } else {
    for (const item of displayKeyMismatches) {
      console.log(
        `  - ${item.docId} (id->${item.canonicalFromId}) vs meta "${item.metaSource}" (meta->${item.canonicalFromMeta})`
      );
    }
  }

  console.log('\n--------------------------------------------------------------------');
  console.log(`4. STUB / REDIRECT / AMBIGUOUS DOCS (${stubsAndRedirects.length})`);
  console.log('--------------------------------------------------------------------');
  if (stubsAndRedirects.length === 0) {
    console.log('  None found.');
  } else {
    for (const s of stubsAndRedirects) {
      console.log(
        `  - ${s.docId} (canonical=${s.canonicalFromId}, _isStub=${s._isStub}, ` +
          `isAmbiguous=${s.isAmbiguous}, redirectTo=${s.redirectTo || 'none'})`
      );
    }
  }

  console.log('\n[DONE] Read-only audit complete. Zero Firestore writes performed.');
}

main().catch((err) => {
  console.error('[ERROR] Audit failed:', err);
  process.exit(1);
});
