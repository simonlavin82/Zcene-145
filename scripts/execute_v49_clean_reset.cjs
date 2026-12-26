/**
 * execute_v49_clean_reset.cjs
 *
 * V49 Hard sonicDna Clean-Slate & Discovery Ledger Reset Script.
 *
 * SAFETY DEFAULTS:
 *   - Defaults strictly to READ-ONLY --dry-run mode (ZERO writes/updates/deletes).
 *   - Requires BOTH `--execute` AND `--confirm-project=zcene-production` to mutate Firestore.
 *   - Hard-asserts `serviceAccount.project_id === 'zcene-production'` before any action.
 *   - Never touches unexpected non-owner /users docs (reports them read-only only).
 *   - Defaults strictly to preserving owner wallets (tokenBalance, lifetimeTokensPurchased,
 *     lifetimeTokensSpent, lastTopUpAt) and users/{uid}/tokenTransactions. Pass `--reset-wallets`
 *     explicitly only when a full Discovery Ledger zero-out is desired.
 *   - Uses explicit field-selective `userRef.update(...)` on owner docs so preserved fields
 *     (email, displayName, photoURL, createdAt, taste, libraryArtists, libraryBaseGraph,
 *     onboardingProgress, pageAuth, crateColors, and wallet fields by default) are never overwritten.
 *
 * USAGE:
 *   node scripts/execute_v49_clean_reset.cjs --dry-run
 *   node scripts/execute_v49_clean_reset.cjs --execute --confirm-project=zcene-production
 *   node scripts/execute_v49_clean_reset.cjs --execute --confirm-project=zcene-production --reset-wallets
 */

const path = require('path');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

const EXPECTED_PROJECT_ID = 'zcene-production';
const OWNER_EMAILS = new Set([
  'zcene.online@gmail.com',
  'simon.lavin1@gmail.com',
]);

const BASE_OWNER_SUBCOLLECTION_TARGETS = [
  'stack',
  'projects',
  'deepWebQueries',
  'userSession',
];

const WALLET_SUBCOLLECTION_TARGETS = [
  'tokenTransactions',
];

const TOP_LEVEL_PURGE_TARGETS = [
  'artists',
  'labels',
  'genres',
  'sharedZcenes',
  'sharedzcenes',
  'projects',
  'curationJobs',
  'curationSessions',
  'deepWebSessions',
  'curationLocks',
  'ttsDailyUsage',
];

const ADMIN_LEDGER_SUBCOLLECTION_TARGETS = [
  'jitHeals',
  'curationFailures',
  'deletedAccountTelemetry',
  'ttsSyntheses',
];

const BASE_OWNER_RESET_FIELD_SPEC = [
  { key: 'deepCutsOpened', target: 0 },
  { key: 'preflightApiUsage', target: null },
  { key: 'deepWebApiUsage', target: null },
];

const WALLET_RESET_FIELD_SPEC = [
  { key: 'tokenBalance', target: 0 },
  { key: 'lifetimeTokensPurchased', target: 0 },
  { key: 'lifetimeTokensSpent', target: 0 },
  { key: 'lastTopUpAt', target: null },
];

const BASE_OWNER_PRESERVED_KEYS = [
  'email',
  'displayName',
  'photoURL',
  'createdAt',
  'taste',
  'libraryArtists',
  'libraryBaseGraph',
  'onboardingProgress',
  'pageAuth',
  'crateColors',
];

const BATCH_SIZE = 400;
const INSPECT_CONCURRENCY = 25;

// ─── CLI ARGUMENT & PROJECT GUARDS ────────────────────────────────────────────

function parseCliArgs(argv) {
  const args = argv.slice(2);
  const hasExecute = args.includes('--execute');
  const hasDryRun = args.includes('--dry-run');
  const resetWallets = args.includes('--reset-wallets');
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
    resetWallets,
    mode: hasExecute ? 'EXECUTE' : 'DRY-RUN (READ-ONLY)',
  };
}

const cli = parseCliArgs(process.argv);

const OWNER_SUBCOLLECTION_TARGETS = cli.resetWallets
  ? [...BASE_OWNER_SUBCOLLECTION_TARGETS, ...WALLET_SUBCOLLECTION_TARGETS]
  : [...BASE_OWNER_SUBCOLLECTION_TARGETS];

const OWNER_RESET_FIELD_SPEC = cli.resetWallets
  ? [...WALLET_RESET_FIELD_SPEC, ...BASE_OWNER_RESET_FIELD_SPEC]
  : [...BASE_OWNER_RESET_FIELD_SPEC];

const OWNER_PRESERVED_KEYS = cli.resetWallets
  ? [...BASE_OWNER_PRESERVED_KEYS]
  : [...BASE_OWNER_PRESERVED_KEYS, ...WALLET_RESET_FIELD_SPEC.map((s) => s.key)];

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

// ─── HELPERS ──────────────────────────────────────────────────────────────────

async function runWithConcurrency(items, concurrency, worker) {
  const results = new Array(items.length);
  let nextIndex = 0;

  async function loop() {
    while (nextIndex < items.length) {
      const idx = nextIndex++;
      results[idx] = await worker(items[idx], idx);
    }
  }

  const runners = Array.from({ length: Math.min(concurrency, items.length) }, () => loop());
  await Promise.all(runners);
  return results;
}

function safeParseJsonMaybe(val) {
  if (typeof val !== 'string') return val;
  try {
    return JSON.parse(val);
  } catch {
    return val;
  }
}

function formatScalarValue(val) {
  if (val === undefined) return '<absent>';
  if (val === null) return 'null';
  if (typeof val === 'object') {
    if (typeof val.toDate === 'function') {
      return `Timestamp(${val.toDate().toISOString()})`;
    }
    try {
      const s = JSON.stringify(val);
      return s.length > 140 ? `${s.slice(0, 137)}...` : s;
    } catch {
      return '[Object]';
    }
  }
  return JSON.stringify(val);
}

function summarizeTasteField(rawTaste) {
  const parsed = safeParseJsonMaybe(rawTaste);
  if (Array.isArray(parsed)) {
    const names = parsed.map((p, i) => (p && typeof p.name === 'string' && p.name.trim() ? p.name.trim() : `Marker #${i + 1}`));
    return { present: true, type: typeof rawTaste === 'string' ? 'json-string' : 'array', count: parsed.length, names };
  }
  if (rawTaste === undefined) return { present: false, type: 'absent', count: 0, names: [] };
  if (rawTaste === null) return { present: true, type: 'null', count: 0, names: [] };
  return { present: true, type: typeof parsed, count: 0, names: [] };
}

function summarizeLibraryArtists(rawVal) {
  const parsed = safeParseJsonMaybe(rawVal);
  if (Array.isArray(parsed)) {
    return { present: true, type: typeof rawVal === 'string' ? 'json-string' : 'array', count: parsed.length };
  }
  if (rawVal === undefined) return { present: false, type: 'absent', count: 0 };
  if (rawVal === null) return { present: true, type: 'null', count: 0 };
  return { present: true, type: typeof parsed, count: 0 };
}

function summarizeLibraryBaseGraph(rawVal) {
  if (rawVal === undefined) return { present: false, summary: '<absent>' };
  if (rawVal === null) return { present: true, summary: 'null' };
  const parsed = safeParseJsonMaybe(rawVal);
  if (parsed && typeof parsed === 'object') {
    const nodes = Array.isArray(parsed.nodes) ? parsed.nodes.length : null;
    const links = Array.isArray(parsed.links) ? parsed.links.length : null;
    if (nodes !== null || links !== null) {
      return { present: true, summary: `present (${nodes ?? '?'} nodes, ${links ?? '?'} links)` };
    }
    return { present: true, summary: `object (keys: ${Object.keys(parsed).join(', ') || 'none'})` };
  }
  return { present: true, summary: typeof rawVal };
}

function summarizeCrateColors(rawVal) {
  if (rawVal === undefined) return { present: false, keys: [] };
  if (rawVal === null) return { present: true, keys: [], note: 'null' };
  const parsed = safeParseJsonMaybe(rawVal);
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    return { present: true, keys: Object.keys(parsed) };
  }
  return { present: true, keys: [], note: typeof parsed };
}

/**
 * Recursively inspects a collection reference using listDocuments() + docRef.listCollections()
 * so both materialized documents and phantom parent documents with nested subcollections
 * are counted accurately without modifying any Firestore state.
 */
async function inspectCollectionRecursive(collRef) {
  const docRefs = await collRef.listDocuments();
  const nestedSubcollections = new Map(); // subcollectionId -> { docCount, nestedDocCount, nestedNames: Set }

  if (docRefs.length === 0) {
    return {
      docCount: 0,
      materializedCount: 0,
      phantomCount: 0,
      nestedTotalDocs: 0,
      nestedSubcollections: [],
    };
  }

  let materializedCount = 0;
  let phantomCount = 0;
  let nestedTotalDocs = 0;

  // Count materialized docs via fast aggregation query first
  const aggSnap = await collRef.count().get();
  materializedCount = aggSnap.data().count;
  phantomCount = Math.max(0, docRefs.length - materializedCount);

  await runWithConcurrency(docRefs, INSPECT_CONCURRENCY, async (docRef) => {
    const subColls = await docRef.listCollections();
    for (const subColl of subColls) {
      const subResult = await inspectCollectionRecursive(subColl);
      const subPathPattern = `${subColl.id}`;
      const existing = nestedSubcollections.get(subPathPattern) || {
        name: subPathPattern,
        parentDocCount: 0,
        docCount: 0,
        nestedTotalDocs: 0,
      };
      existing.parentDocCount += 1;
      existing.docCount += subResult.docCount;
      existing.nestedTotalDocs += subResult.nestedTotalDocs;
      nestedSubcollections.set(subPathPattern, existing);
      nestedTotalDocs += subResult.docCount + subResult.nestedTotalDocs;
    }
  });

  return {
    docCount: docRefs.length,
    materializedCount,
    phantomCount,
    nestedTotalDocs,
    nestedSubcollections: Array.from(nestedSubcollections.values()),
  };
}

/**
 * Purges a collection reference (EXECUTE mode ONLY):
 *   1. Recursively deletes any nested subcollections via chunked 400-op batches.
 *   2. Deletes parent docs in 400-op batches.
 *   3. Falls back to db.recursiveDelete(collRef) if any docs or subcollections remain.
 */
async function purgeCollectionRecursive(collRef, label) {
  if (!cli.isExecute) {
    throw new Error('[SAFETY INVARIANT] purgeCollectionRecursive called outside EXECUTE mode.');
  }

  let deletedCount = 0;
  const docRefs = await collRef.listDocuments();

  if (docRefs.length === 0) {
    return 0;
  }

  // First recursively purge any nested subcollections on these docs
  await runWithConcurrency(docRefs, INSPECT_CONCURRENCY, async (docRef) => {
    const subColls = await docRef.listCollections();
    for (const subColl of subColls) {
      const subDeleted = await purgeCollectionRecursive(subColl, `${label}/${docRef.id}/${subColl.id}`);
      deletedCount += subDeleted;
    }
  });

  // Delete the collection's own doc refs in 400-op batches
  for (let i = 0; i < docRefs.length; i += BATCH_SIZE) {
    const chunk = docRefs.slice(i, i + BATCH_SIZE);
    const batch = db.batch();
    chunk.forEach((ref) => batch.delete(ref));
    await batch.commit();
    deletedCount += chunk.length;
  }

  // Fallback check: if anything remained (e.g. concurrent write or deeply nested phantom docs), use recursiveDelete
  const remaining = await collRef.listDocuments();
  if (remaining.length > 0) {
    console.log(`[V49 Reset]   Fallback db.recursiveDelete on "${label}" (${remaining.length} remaining ref(s))...`);
    await db.recursiveDelete(collRef);
    deletedCount += remaining.length;
  }

  return deletedCount;
}

// ─── USER & SYSTEM AUDITS ─────────────────────────────────────────────────────

async function inspectAllUsers() {
  const userRefs = await db.collection('users').listDocuments();
  const owners = [];
  const unexpected = [];

  for (const userRef of userRefs) {
    const snap = await userRef.get();
    const exists = snap.exists;
    const data = exists ? snap.data() : {};
    const email = typeof data.email === 'string' ? data.email.trim() : '';
    const emailLower = email.toLowerCase();
    const subColls = await userRef.listCollections();
    const subCollNames = subColls.map((c) => c.id);

    const record = {
      uid: userRef.id,
      ref: userRef,
      exists,
      email,
      emailLower,
      data,
      subCollNames,
    };

    if (OWNER_EMAILS.has(emailLower)) {
      owners.push(record);
    } else {
      unexpected.push(record);
    }
  }

  // Sort owners deterministically by email
  owners.sort((a, b) => a.emailLower.localeCompare(b.emailLower));
  unexpected.sort((a, b) => a.uid.localeCompare(b.uid));

  return { owners, unexpected };
}

async function inspectSystemRecords() {
  // 1. admins/*
  const adminRefs = await db.collection('admins').listDocuments();
  const admins = [];
  for (const ref of adminRefs) {
    const snap = await ref.get();
    admins.push({
      id: ref.id,
      exists: snap.exists,
      keys: snap.exists ? Object.keys(snap.data()) : [],
    });
  }

  // 2. test/connection
  const testConnSnap = await db.collection('test').doc('connection').get();
  const testConnection = {
    exists: testConnSnap.exists,
    data: testConnSnap.exists ? testConnSnap.data() : null,
  };

  // 3. adminLedger/* docs & adminLedger/system fields + subcollections
  const adminLedgerDocRefs = await db.collection('adminLedger').listDocuments();
  const adminLedgerDocIds = adminLedgerDocRefs.map((r) => r.id);
  const sysRef = db.collection('adminLedger').doc('system');
  const sysSnap = await sysRef.get();
  const sysSubColls = await sysRef.listCollections();

  return {
    admins,
    testConnection,
    adminLedgerDocIds,
    adminLedgerSystem: {
      exists: sysSnap.exists,
      data: sysSnap.exists ? sysSnap.data() : null,
      subCollections: sysSubColls.map((c) => c.id),
    },
  };
}

function printOwnerAudit(owner, labelPrefix) {
  const d = owner.data || {};
  const tasteInfo = summarizeTasteField(d.taste);
  const legacyTasteInfo = d.tasteProfiles !== undefined ? summarizeTasteField(d.tasteProfiles) : null;
  const libArtistsInfo = summarizeLibraryArtists(d.libraryArtists);
  const libBaseGraphInfo = summarizeLibraryBaseGraph(d.libraryBaseGraph);
  const crateColorsInfo = summarizeCrateColors(d.crateColors);

  console.log(`\n  ${labelPrefix}Owner: ${owner.email} (UID: ${owner.uid})`);
  console.log(`    Doc exists: ${owner.exists} | Top-level keys (${Object.keys(d).length}): ${Object.keys(d).sort().join(', ') || '(none)'}`);
  console.log(`    Subcollections discovered: ${owner.subCollNames.length > 0 ? owner.subCollNames.join(', ') : '(none)'}`);
  console.log('    [Preserved Fields — NEVER Modified]');
  console.log(`      email:              ${formatScalarValue(d.email)}`);
  console.log(`      displayName:        ${formatScalarValue(d.displayName)}`);
  console.log(`      photoURL:           ${d.photoURL ? 'present' : formatScalarValue(d.photoURL)}`);
  console.log(`      createdAt:          ${formatScalarValue(d.createdAt)}`);
  console.log(
    `      taste (Markers):    ${tasteInfo.present ? `${tasteInfo.count} marker(s) [${tasteInfo.type}]` : '<absent>'}${
      tasteInfo.names.length > 0 ? ` -> ${JSON.stringify(tasteInfo.names)}` : ''
    }`
  );
  if (legacyTasteInfo) {
    console.log(
      `      tasteProfiles:      ${legacyTasteInfo.count} item(s) [${legacyTasteInfo.type}] -> ${JSON.stringify(legacyTasteInfo.names)}`
    );
  }
  console.log(
    `      libraryArtists:     ${libArtistsInfo.present ? `${libArtistsInfo.count} artist(s) [${libArtistsInfo.type}]` : '<absent>'}`
  );
  console.log(`      libraryBaseGraph:   ${libBaseGraphInfo.summary}`);
  console.log(
    `      crateColors:        ${
      crateColorsInfo.present
        ? crateColorsInfo.keys.length > 0
          ? `keys [${crateColorsInfo.keys.join(', ')}]`
          : crateColorsInfo.note || 'empty object'
        : '<absent>'
    }`
  );
  console.log(`      onboardingProgress: ${formatScalarValue(d.onboardingProgress)}`);
  console.log(`      pageAuth:           ${d.pageAuth !== undefined ? (d.pageAuth ? 'present' : 'null/false') : '<absent>'}`);

  if (!cli.resetWallets) {
    console.log(
      `      tokenBalance:       ${formatScalarValue(d.tokenBalance)} (preserved)`
    );
    console.log(
      `      lifetimePurchased:  ${formatScalarValue(d.lifetimeTokensPurchased)} (preserved)`
    );
    console.log(
      `      lifetimeSpent:      ${formatScalarValue(d.lifetimeTokensSpent)} (preserved)`
    );
    console.log(
      `      lastTopUpAt:        ${formatScalarValue(d.lastTopUpAt)} (preserved)`
    );
  }
  console.log(`    [${OWNER_RESET_FIELD_SPEC.length} Reset Fields (current -> target)]`);
  for (const spec of OWNER_RESET_FIELD_SPEC) {
    console.log(
      `      ${spec.key.padEnd(25)} ${formatScalarValue(d[spec.key])}  ->  ${formatScalarValue(spec.target)}`
    );
  }
}

// ─── MAIN FLOW ────────────────────────────────────────────────────────────────

async function main() {
  console.log('======================================================================');
  console.log('  Zcene V49/V50.1 Clean-Slate Reset');
  console.log(`  Mode:       ${cli.mode}`);
  console.log(`  Wallets:    ${cli.resetWallets ? 'RESET (--reset-wallets)' : 'PRESERVED (default)'}`);
  console.log(`  Project ID: ${serviceAccount.project_id} (verified === "${EXPECTED_PROJECT_ID}")`);
  console.log(`  Started at: ${new Date().toISOString()}`);
  console.log('======================================================================');

  // 1. Inspect /users to discover verified owners and any unexpected accounts
  const { owners, unexpected } = await inspectAllUsers();

  // Check if any expected owner email is missing
  const foundOwnerEmails = new Set(owners.map((o) => o.emailLower));
  for (const expectedEmail of OWNER_EMAILS) {
    if (!foundOwnerEmails.has(expectedEmail)) {
      console.warn(`[WARN] Expected owner account not found in /users: ${expectedEmail}`);
    }
  }

  // 2. Build complete purge target manifest (grouped into the 3 categories)
  const purgeTargets = [];

  // Category A: Owner subcollections (5 subcollections across verified owners)
  for (const subName of OWNER_SUBCOLLECTION_TARGETS) {
    for (const owner of owners) {
      purgeTargets.push({
        group: 'owner_subcollection',
        groupKey: `users/{uid}/${subName}`,
        label: `users/${owner.uid}/${subName} (${owner.email})`,
        ref: owner.ref.collection(subName),
      });
    }
  }

  // Category B: Top-level collections (10 collections)
  for (const colName of TOP_LEVEL_PURGE_TARGETS) {
    purgeTargets.push({
      group: 'top_level',
      groupKey: `/${colName}`,
      label: `/${colName}`,
      ref: db.collection(colName),
    });
  }

  // Category C: Admin telemetry subcollections (4 subcollections)
  const adminSysRef = db.collection('adminLedger').doc('system');
  for (const subName of ADMIN_LEDGER_SUBCOLLECTION_TARGETS) {
    purgeTargets.push({
      group: 'admin_telemetry',
      groupKey: `adminLedger/system/${subName}`,
      label: `adminLedger/system/${subName}`,
      ref: adminSysRef.collection(subName),
    });
  }

  // 3. Inspect all purge targets read-only
  console.log('\n[1/4] Scanning Purge Targets (Read-Only Recursive Inspection)...');
  const inspectionResults = [];
  for (const target of purgeTargets) {
    const stats = await inspectCollectionRecursive(target.ref);
    inspectionResults.push({ ...target, stats });
  }

  // Aggregate by logical target key for clean summary + per-owner breakdown
  console.log('\n--- PURGE TARGET COUNTS ---');
  let grandTotalDocs = 0;
  let grandTotalNestedDocs = 0;

  const groupedSummary = new Map();
  for (const item of inspectionResults) {
    const existing = groupedSummary.get(item.groupKey) || {
      groupKey: item.groupKey,
      docCount: 0,
      materializedCount: 0,
      phantomCount: 0,
      nestedTotalDocs: 0,
      nestedNames: new Set(),
      perOwner: [],
    };
    existing.docCount += item.stats.docCount;
    existing.materializedCount += item.stats.materializedCount;
    existing.phantomCount += item.stats.phantomCount;
    existing.nestedTotalDocs += item.stats.nestedTotalDocs;
    item.stats.nestedSubcollections.forEach((n) => existing.nestedNames.add(`${n.name}(${n.docCount})`));
    if (item.group === 'owner_subcollection') {
      existing.perOwner.push(`${item.label}: ${item.stats.docCount}`);
    }
    groupedSummary.set(item.groupKey, existing);
    grandTotalDocs += item.stats.docCount;
    grandTotalNestedDocs += item.stats.nestedTotalDocs;
  }

  let idx = 0;
  for (const entry of groupedSummary.values()) {
    idx++;
    const phantomNote = entry.phantomCount > 0 ? ` [${entry.phantomCount} phantom]` : '';
    const nestedNote =
      entry.nestedTotalDocs > 0
        ? ` | nested subcollections: ${Array.from(entry.nestedNames).join(', ')} (${entry.nestedTotalDocs} nested doc(s))`
        : ' | nested: none';
    console.log(
      `  ${String(idx).padStart(2, ' ')}. ${entry.groupKey.padEnd(42)} ${String(entry.docCount).padStart(5, ' ')} doc(s)${phantomNote}${nestedNote}`
    );
    if (entry.perOwner.length > 0) {
      for (const line of entry.perOwner) {
        console.log(`        - ${line}`);
      }
    }
  }
  console.log('  ------------------------------------------------------------------');
  console.log(
    `  TOTAL PURGE CANDIDATES: ${grandTotalDocs} direct doc(s), ${grandTotalNestedDocs} nested doc(s)`
  );

  // Flag any unexpected subcollections on owner docs outside the 5 target subcollections
  const unexpectedOwnerSubs = [];
  for (const owner of owners) {
    const extras = owner.subCollNames.filter((name) => !OWNER_SUBCOLLECTION_TARGETS.includes(name));
    if (extras.length > 0) {
      unexpectedOwnerSubs.push({ email: owner.email, uid: owner.uid, extras });
    }
  }
  if (unexpectedOwnerSubs.length > 0) {
    console.log('\n  [NOTE] Additional subcollections on owner docs (NOT in purge list):');
    for (const item of unexpectedOwnerSubs) {
      console.log(`    - ${item.email} (${item.uid}): ${item.extras.join(', ')}`);
    }
  }

  // 4. Per-Owner Audit
  console.log(`\n[2/4] Per-Owner Account Audit (Preserved vs. ${OWNER_RESET_FIELD_SPEC.length} Reset Fields)...`);
  for (const owner of owners) {
    printOwnerAudit(owner, '');
  }

  // 5. Unexpected /users Accounts (strictly read-only)
  console.log('\n[3/4] Unexpected Non-Owner /users Accounts Check...');
  if (unexpected.length === 0) {
    console.log('  None found (0 non-owner documents in /users).');
  } else {
    console.log(`  Found ${unexpected.length} non-owner document(s) in /users (WILL NOT BE MODIFIED OR DELETED):`);
    for (const u of unexpected) {
      console.log(
        `    - UID: ${u.uid} | email: ${u.email || '<none>'} | exists: ${u.exists} | keys: ${Object.keys(u.data || {}).join(', ') || '(none)'} | subcollections: ${u.subCollNames.join(', ') || '(none)'}`
      );
    }
  }

  // 6. Preserved System Records & Root Collections Inventory
  console.log('\n[4/4] Preserved System Records & Root Collections Inventory...');
  const rootColls = await db.listCollections();
  console.log(`  Firestore root collections (${rootColls.length}): ${rootColls.map((c) => c.id).sort().join(', ') || '(none)'}`);
  const sysInfo = await inspectSystemRecords();
  console.log(
    `  admins/*:           ${sysInfo.admins.length} doc(s) [${sysInfo.admins.map((a) => `${a.id}(${a.keys.join(',')})`).join('; ') || 'none'}] -> UNTOUCHED`
  );
  console.log(
    `  test/connection:    exists=${sysInfo.testConnection.exists} | data=${formatScalarValue(sysInfo.testConnection.data)} -> UNTOUCHED`
  );
  console.log(
    `  adminLedger/* docs: ${sysInfo.adminLedgerDocIds.join(', ') || '(none)'}`
  );
  console.log(
    `  adminLedger/system: exists=${sysInfo.adminLedgerSystem.exists} | subcollections=[${sysInfo.adminLedgerSystem.subCollections.join(', ')}]`
  );
  console.log(
    `    current fields:   ${formatScalarValue(sysInfo.adminLedgerSystem.data)}`
  );
  console.log(
    '    execute action:   retain doc, set { jitEnabled: true }, FieldValue.delete() disabledReason / trippedAt / lastTripCount / ttsEnabled'
  );

  // Check if dry-run ends here
  if (!cli.isExecute) {
    console.log('\n======================================================================');
    console.log('  DRY-RUN COMPLETE — ZERO FIRESTORE WRITES, UPDATES, OR DELETIONS.');
    console.log('  To execute after sign-off, run:');
    console.log('    node scripts/execute_v49_clean_reset.cjs --execute --confirm-project=zcene-production');
    console.log('======================================================================\n');
    return;
  }

  // ─── EXECUTE MODE (PHASE C ONLY) ────────────────────────────────────────────
  console.log('\n======================================================================');
  console.log('  EXECUTING V49 CLEAN RESET ON zcene-production...');
  console.log('======================================================================');

  let totalDeleted = 0;
  for (const target of purgeTargets) {
    const deleted = await purgeCollectionRecursive(target.ref, target.label);
    totalDeleted += deleted;
    console.log(`  [PURGED] ${target.label.padEnd(55)} ${deleted} doc(s) deleted`);
  }

  // Field-selective reset on verified owner docs ONLY
  for (const owner of owners) {
    const updatePayload = {
      deepCutsOpened: 0,
      preflightApiUsage: null,
      deepWebApiUsage: null,
      ...(cli.resetWallets
        ? {
            tokenBalance: 0,
            lifetimeTokensPurchased: 0,
            lifetimeTokensSpent: 0,
            lastTopUpAt: null,
          }
        : {}),
      updatedAt: FieldValue.serverTimestamp(),
    };
    await owner.ref.update(updatePayload);
    console.log(`  [RESET]  users/${owner.uid} (${owner.email}) -> updated strictly ${OWNER_RESET_FIELD_SPEC.length} reset fields + updatedAt`);
  }

  // Reset adminLedger/system flags without deleting doc or touching unrelated fields
  await adminSysRef.set(
    {
      jitEnabled: true,
      disabledReason: FieldValue.delete(),
      trippedAt: FieldValue.delete(),
      lastTripCount: FieldValue.delete(),
      ttsEnabled: FieldValue.delete(),
    },
    { merge: true }
  );
  console.log('  [RESET]  adminLedger/system -> jitEnabled: true; cleared disabledReason, trippedAt, lastTripCount, ttsEnabled');

  // ─── POST-EXECUTION VERIFICATION PASS ───────────────────────────────────────
  console.log('\n======================================================================');
  console.log('  POST-EXECUTION VERIFICATION PASS');
  console.log('======================================================================');

  let verificationFailures = 0;
  for (const target of purgeTargets) {
    const postStats = await inspectCollectionRecursive(target.ref);
    const totalLeft = postStats.docCount + postStats.nestedTotalDocs;
    const status = totalLeft === 0 ? 'OK (0)' : `FAIL (${totalLeft} remaining)`;
    if (totalLeft !== 0) verificationFailures++;
    console.log(`  [VERIFY] ${target.label.padEnd(55)} ${status}`);
  }

  const postUsers = await inspectAllUsers();
  console.log('\n  [VERIFY] Post-Reset Owner State:');
  for (const owner of postUsers.owners) {
    printOwnerAudit(owner, 'POST-RESET ');
    for (const spec of OWNER_RESET_FIELD_SPEC) {
      if (owner.data[spec.key] !== spec.target) {
        console.error(
          `  [VERIFY FAIL] ${owner.email} field "${spec.key}" expected ${formatScalarValue(spec.target)}, got ${formatScalarValue(owner.data[spec.key])}`
        );
        verificationFailures++;
      }
    }
    for (const key of OWNER_PRESERVED_KEYS) {
      // Confirm preserved fields did not get cleared if they existed before
      const prior = owners.find((o) => o.uid === owner.uid);
      if (prior && prior.data[key] !== undefined && owner.data[key] === undefined) {
        console.error(`  [VERIFY FAIL] ${owner.email} preserved field "${key}" went missing!`);
        verificationFailures++;
      }
    }
  }

  const postSys = await inspectSystemRecords();
  console.log('\n  [VERIFY] Post-Reset System Records:');
  console.log(`    admins/*:           ${postSys.admins.length} doc(s) intact`);
  console.log(`    test/connection:    exists=${postSys.testConnection.exists}`);
  console.log(`    adminLedger/system: ${formatScalarValue(postSys.adminLedgerSystem.data)}`);
  if (
    !postSys.adminLedgerSystem.exists ||
    postSys.adminLedgerSystem.data?.jitEnabled !== true ||
    'disabledReason' in (postSys.adminLedgerSystem.data || {}) ||
    'trippedAt' in (postSys.adminLedgerSystem.data || {}) ||
    'lastTripCount' in (postSys.adminLedgerSystem.data || {}) ||
    'ttsEnabled' in (postSys.adminLedgerSystem.data || {})
  ) {
    console.error('  [VERIFY FAIL] adminLedger/system did not match expected post-reset flags.');
    verificationFailures++;
  }

  console.log('\n======================================================================');
  console.log(`  EXECUTION SUMMARY: ${totalDeleted} total doc(s) purged.`);
  if (verificationFailures > 0) {
    console.error(`  POST-EXECUTION VERIFICATION FAILED (${verificationFailures} issue(s)).`);
    console.log('======================================================================\n');
    process.exit(1);
  }
  console.log('  POST-EXECUTION VERIFICATION PASSED (0 remaining across all purge targets).');
  console.log(`  Completed at: ${new Date().toISOString()}`);
  console.log('======================================================================\n');
}

main()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error('[V49 Reset] Fatal error:', err);
    process.exit(1);
  });
