import { onCall, HttpsError, CallableRequest } from "firebase-functions/v2/https";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, FieldValue, Timestamp } from "firebase-admin/firestore";
import { 
  GEMINI_FLASH_MODEL, 
  normalizeArtistId, 
  normalizeLabelId, 
  titleCaseArtistId,
  scrapeImageUrlBackend,
  createItunesPacer,
  CURRENT_ITUNES_SCRAPE_VERSION,
  sanitizeTextOnlyDiscography,
  applyEssentialAlbumBadges,
  fetchNodeDetailsBackend,
  sanitizeNotableArtists,
  sanitizeNotableArtistNotes,
  sanitizeAlbumName,
  UsageCollector
} from "./services/curatorService";
import { Node, GraphData } from "./types";
import {
  stripCountrySlug,
  extractTrailingCountryIso,
  extractCountrySlug,
  normalizeIsoCode,
  doesOriginMatchExpectedIso,
  canonicalizeEntitySlugWithCountry,
  canonicalizeArtistSlugWithOrigin,
  ISO_TO_COUNTRY_NAME
} from "./shared/isoCountries";
import { isFullyQualifiedEntityProfile, isCatalogVerifiedArtist } from "./services/cacheQualification";
import { isOriginCityVerifiedForCountry } from "./services/originGeoVerifier";
import { upsertBareRouterStub } from "./services/routerStubService";
import { buildArtistSearchTokens } from "./shared/artistSearchTokens";
import { sanitizeLabelOntology } from "./shared/ontology";
import {
  ALLOWED_CORS_ORIGINS,
  hasPaidAccountEligibility,
  requireAuthenticatedCaller,
  ENFORCE_APP_CHECK,
} from "./tokenWallet";

export const DAILY_JIT_HEAL_CAP = 5;

function getUtcDateKey(nowMs: number = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

export interface HealOrphanedAssetDeps {
  db?: any;
  nowMs?: number;
}

function isFirestoreSentinel(obj: any): boolean {
  if (!obj || typeof obj !== 'object') return false;
  if (obj instanceof FieldValue || obj instanceof Timestamp) return true;
  const cName = obj.constructor ? obj.constructor.name : '';
  if (cName.includes('FieldValue') || cName.includes('Timestamp') || cName.includes('Transform')) return true;
  if (typeof obj.isEqual === 'function' && (obj.methodName || obj._methodName || obj.nanoseconds !== undefined)) return true;
  return false;
}

export function sanitizeUndefinedProperties(obj: any): any {
  if (obj === null || obj === undefined) return null;
  if (isFirestoreSentinel(obj)) {
    return obj;
  }
  if (Array.isArray(obj)) {
    return obj.map(item => sanitizeUndefinedProperties(item));
  }
  if (typeof obj === 'object') {
    const clean: any = {};
    for (const key of Object.keys(obj)) {
      const val = obj[key];
      if (val !== undefined) {
        clean[key] = sanitizeUndefinedProperties(val);
      }
    }
    return clean;
  }
  return obj;
}

export function normalizeDetailsForWrite(details: any): any {
  if (!details || typeof details !== 'object' || Array.isArray(details)) return details;
  const { _isReadOnly, ...rest } = details;
  delete (rest as any).essentialAlbums;
  delete (rest as any).founders;
  delete (rest as any).founderSlugs;
  if (rest.details && typeof rest.details === 'object') {
    const cleanInner = { ...rest.details };
    delete cleanInner.parentLabel;
    delete cleanInner.parentLabelSlug;
    rest.details = cleanInner;
  }
  return {
    ...rest,
    imageUrl: (typeof details.imageUrl === 'string') ? details.imageUrl : ""
  };
}

export function sanitizeLabelProfile(details: any): any {
  if (!details) return null;
  const parsed = typeof details === 'string' ? JSON.parse(details) : details;
  if (!parsed || typeof parsed !== 'object') return null;
  const stripEmDashes = (text: string): string =>
    typeof text === 'string' ? text.replace(/\u2014/g, ', ').replace(/\s+,/g, ',') : '';
  const labelIdHint = normalizeLabelId(parsed.details?.artist || parsed.artist || parsed.name || '');
  const labelOntology = sanitizeLabelOntology(parsed.details?.parentLabel, parsed.founders, labelIdHint);
  const cleanNotableArtists = sanitizeNotableArtists(parsed.details?.notableArtists);
  const cleanNotableArtistNotes = sanitizeNotableArtistNotes(parsed.details?.notableArtistNotes, cleanNotableArtists);
  const cleanDetails: Record<string, any> = {
    genre: parsed.details?.genre || null,
    origin: parsed.details?.origin || null,
    founded: parsed.details?.founded || null,
    parentLabel: labelOntology.parentLabel,
    parentLabelSlug: labelOntology.parentLabelSlug,
    notableArtists: cleanNotableArtists,
    ...(cleanNotableArtistNotes ? { notableArtistNotes: cleanNotableArtistNotes } : {}),
  };
  return {
    summary: stripEmDashes(parsed.summary || parsed.bio || parsed.description || ""),
    imageUrl: null,
    details: cleanDetails,
    founders: labelOntology.founders,
    founderSlugs: labelOntology.founderSlugs,
    discography: Array.isArray(parsed.discography)
      ? parsed.discography.map((album: any) => ({
          albumName: sanitizeAlbumName(album?.albumName, cleanDetails.notableArtists),
          releaseYear: typeof album?.releaseYear === 'string' ? album.releaseYear.trim() : String(album?.releaseYear || '')
        }))
      : [],
    links: Array.isArray(parsed.links) ? parsed.links : [],
    recommendationReason: stripEmDashes(parsed.recommendationReason || ""),
  };
}

function parseCachedDetailsField(rawField: any): any {
  if (!rawField) return null;
  if (typeof rawField === 'string') {
    try {
      return JSON.parse(rawField);
    } catch {
      return rawField;
    }
  }
  return rawField;
}

if (getApps().length === 0) {
  initializeApp();
}

const db = getFirestore();
try {
  db.settings({ ignoreUndefinedProperties: true });
} catch (e) {
  // Ignore if already configured
}

export async function executeHealOrphanedAsset(
  request: CallableRequest<any>,
  deps: HealOrphanedAssetDeps = {}
) {
  const caller = requireAuthenticatedCaller(request);
  const { entityId, entityType = 'artist', displayName, countrySlug, projectId, projectName } = request.data || {};
  if (!entityId || typeof entityId !== 'string' || !entityId.trim() || entityId.trim().length > 128) {
    throw new HttpsError("invalid-argument", "Missing or invalid entityId parameter");
  }
  if (entityType !== 'artist' && entityType !== 'label') {
    throw new HttpsError("invalid-argument", "Invalid entityType parameter");
  }
  if (displayName !== undefined && displayName !== null && (typeof displayName !== 'string' || displayName.length > 160)) {
    throw new HttpsError("invalid-argument", "Invalid displayName parameter");
  }
  if (countrySlug !== undefined && countrySlug !== null && (typeof countrySlug !== 'string' || countrySlug.length > 32)) {
    throw new HttpsError("invalid-argument", "Invalid countrySlug parameter");
  }
  if (projectId !== undefined && projectId !== null && (typeof projectId !== 'string' || projectId.length > 128)) {
    throw new HttpsError("invalid-argument", "Invalid projectId parameter");
  }
  if (projectName !== undefined && projectName !== null && (typeof projectName !== 'string' || projectName.length > 160)) {
    throw new HttpsError("invalid-argument", "Invalid projectName parameter");
  }

  const activeDb = deps.db || db;
  const nowMs = typeof deps.nowMs === "number" ? deps.nowMs : Date.now();

  // Master Kill Switch: Read global settings from adminLedger/system
  const systemSettingsRef = activeDb.collection('adminLedger').doc('system');
  const systemSnap = await systemSettingsRef.get();
  if (systemSnap.exists && systemSnap.data()?.jitEnabled === false) {
    console.warn(`[JIT Healer] Blocked by master kill switch: jitEnabled is FALSE`);
    throw new HttpsError("unavailable", "JIT Healing is disabled.");
  }

  // Anti-rinsing eligibility & per-user daily cap (Admin exempt)
  const dateKey = getUtcDateKey(nowMs);
  const jitUsageRef = activeDb.collection('jitDailyUsage').doc(caller.uid);
  let reservedJitQuota = false;

  if (!caller.isAdmin) {
    const userSnap = await activeDb.collection('users').doc(caller.uid).get();
    if (!userSnap.exists || !hasPaidAccountEligibility(userSnap.data())) {
      throw new HttpsError(
        "failed-precondition",
        "JIT_ELIGIBILITY_REQUIRED: Asset refresh is available for active Zcene accounts."
      );
    }
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new HttpsError("failed-precondition", "GEMINI_API_KEY is not defined in environment secrets.");
  }

  // [Rule 36] Strict Taxonomy Normalization (strip stacked -usa-us / -usa suffixes to canonical 2-letter ISO)
  let canonicalId = normalizeArtistId(entityId);
  const isLabel = entityType === 'label';
  if (!isLabel) {
    canonicalId = canonicalizeEntitySlugWithCountry(canonicalId, countrySlug) || canonicalId;
  }
  if (isLabel) {
    canonicalId = normalizeLabelId(entityId); // Strips corporate/imprint suffixes (preserves -media, minRootLength=2)
    if (displayName) {
      const displayNorm = normalizeLabelId(displayName);
      if (displayNorm && (displayNorm === 'century-media' || displayNorm.startsWith(canonicalId + '-'))) {
        canonicalId = displayNorm;
      }
    }
  }

  const collectionName = isLabel ? 'labels' : 'artists';
  let docRef = activeDb.collection(collectionName).doc(canonicalId);
  let resolvedCountryIso = !isLabel
    ? (normalizeIsoCode(countrySlug) || extractTrailingCountryIso(canonicalId))
    : null;

  const rollbackJitQuota = async () => {
    if (!reservedJitQuota) return;
    reservedJitQuota = false;
    try {
      await activeDb.runTransaction(async (tx: any) => {
        const usageSnap = await tx.get(jitUsageRef);
        if (!usageSnap.exists) return;
        const data = usageSnap.data() || {};
        if (data.dateKey !== dateKey) return;
        const currentCount = Math.max(0, Math.floor(Number(data.count) || 0));
        tx.set(
          jitUsageRef,
          {
            dateKey,
            count: Math.max(0, currentCount - 1),
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      });
    } catch (rollbackErr) {
      console.warn('[JIT Healer] Failed to roll back daily quota slot:', rollbackErr);
    }
  };

  try {
    // 1. [Rule 8, 17, 37 & 40] Cache Qualification & Router-Stub Safety Gate:
    // Follow single-pointer router redirects (never overwriting stubs), reject ambiguous stubs,
    // and bypass synthesis on complete Tier 1 cache hits.
    let existingSnap = await docRef.get();
    if (existingSnap.exists) {
      let currentData = existingSnap.data();
      if (currentData?._isStub && currentData?.isAmbiguous) {
        console.warn(`[JIT Healer] ${collectionName}/${canonicalId} is an ambiguous routing stub. Refusing to synthesize.`);
        throw new HttpsError('failed-precondition', `Cannot synthesize ambiguous routing stub: ${canonicalId}`);
      }

      if (
        !isLabel &&
        currentData?._isStub &&
        typeof currentData?.redirectTo === 'string' &&
        currentData.redirectTo.trim() &&
        currentData.redirectTo.trim() !== canonicalId
      ) {
        const redirectTarget = currentData.redirectTo.trim();
        console.log(`[JIT Healer] Following bare router stub ${collectionName}/${canonicalId} -> ${collectionName}/${redirectTarget}`);
        canonicalId = redirectTarget;
        docRef = activeDb.collection(collectionName).doc(canonicalId);
        resolvedCountryIso = extractTrailingCountryIso(canonicalId) || resolvedCountryIso;
        existingSnap = await docRef.get();
        currentData = existingSnap.exists ? existingSnap.data() : undefined;

        if (currentData?._isStub && currentData?.isAmbiguous) {
          console.warn(`[JIT Healer] Redirected target ${collectionName}/${canonicalId} is an ambiguous routing stub. Refusing to synthesize.`);
          throw new HttpsError('failed-precondition', `Cannot synthesize ambiguous routing stub: ${canonicalId}`);
        }
      }

      if (existingSnap.exists && currentData) {
        const isStub = currentData._isStub === true || !!currentData.redirectTo;
        const cachedDetails = parseCachedDetailsField(currentData.detailsCache);

        if (
          !isStub &&
          isFullyQualifiedEntityProfile(cachedDetails, isLabel, resolvedCountryIso) &&
          (isLabel || isOriginCityVerifiedForCountry(cachedDetails?.details?.origin, resolvedCountryIso))
        ) {
          console.log(`[JIT Healer] Complete Tier 1 cache hit for ${collectionName}/${canonicalId}. Bypassing.`);
          return { success: true, canonicalId, alreadyExisted: true, data: cachedDetails };
        }

        console.log(`[JIT Healer] Existing doc ${collectionName}/${canonicalId} failed V33/V42 qualification gate (isStub: ${isStub}). Overwriting with full synthesis...`);
      }
    }

    // 1b. Atomic per-user daily cold-heal quota cap (Admin exempt)
    if (!caller.isAdmin) {
      await activeDb.runTransaction(async (tx: any) => {
        const usageSnap = await tx.get(jitUsageRef);
        const data = usageSnap.exists ? usageSnap.data() || {} : {};
        const sameDay = data.dateKey === dateKey;
        const currentCount = sameDay ? Math.max(0, Math.floor(Number(data.count) || 0)) : 0;
        if (currentCount >= DAILY_JIT_HEAL_CAP) {
          throw new HttpsError(
            "resource-exhausted",
            "JIT_DAILY_LIMIT_REACHED: Daily asset refresh limit reached. Please try again tomorrow."
          );
        }
        tx.set(
          jitUsageRef,
          {
            dateKey,
            count: currentCount + 1,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      });
      reservedJitQuota = true;
    }

    // 2. Global Auto-Kill Circuit Breaker: Count platform-wide receipts logged in rolling 24 hours
    const twentyFourHoursAgoMs = nowMs - 24 * 60 * 60 * 1000;
    const recentHealsSnap = await activeDb
      .collection('adminLedger')
      .doc('system')
      .collection('jitHeals')
      .where('healedAtMs', '>=', twentyFourHoursAgoMs)
      .count()
      .get();

    const totalRecentHeals = recentHealsSnap.data().count;
    if (totalRecentHeals >= 100) {
      console.error(`[JIT Circuit Breaker] TRIP TRIGGERED: ${totalRecentHeals} heals in last 24h (threshold: 100). Auto-disabling JIT...`);
      await systemSettingsRef.set({
        jitEnabled: false,
        disabledReason: `Auto-killed: 24h threshold exceeded (${totalRecentHeals} heals)`,
        trippedAt: FieldValue.serverTimestamp(),
        lastTripCount: totalRecentHeals
      }, { merge: true });

      throw new HttpsError("resource-exhausted", "JIT Circuit Breaker tripped: Global limit reached.");
    }

    console.log(`[JIT Healer] Initiating full-parity synthesis for ${entityType}: "${canonicalId}" (raw: "${entityId}") using ${GEMINI_FLASH_MODEL}...`);

    // 2. Synthesize missing entity via fetchNodeDetailsBackend with exact prompt, schema, and sanitization parity
    const cleanSearchName = stripCountrySlug(displayName || '') || titleCaseArtistId(stripCountrySlug(canonicalId));
    const originHint = resolvedCountryIso
      ? ISO_TO_COUNTRY_NAME[resolvedCountryIso]
      : (countrySlug ? String(countrySlug).toUpperCase() : null);

    const tempNode: Node = {
      id: canonicalId,
      label: cleanSearchName,
      type: entityType as any,
      group: 1,
    };
    const tempGraph: GraphData = {
      nodes: [tempNode],
      links: [],
    };

    let promptTokens = 0;
    let candidatesTokens = 0;
    let thoughtsTokens = 0;
    let totalTokens = 0;
    const usageCollector: UsageCollector = {
      push: (_model, usage) => {
        promptTokens += usage.promptTokenCount || 0;
        candidatesTokens += usage.candidatesTokenCount || 0;
        thoughtsTokens += (usage as any).thoughtsTokenCount || 0;
        totalTokens += usage.totalTokenCount || 0;
      }
    };

    const synthesizedDetails = await fetchNodeDetailsBackend(
      tempNode,
      tempGraph,
      cleanSearchName,
      {
        originHint,
        countryIso: resolvedCountryIso,
      },
      usageCollector
    );

    if (!synthesizedDetails) {
      throw new Error(`fetchNodeDetailsBackend returned null for ${canonicalId}`);
    }

    if (!synthesizedDetails.details) {
      synthesizedDetails.details = {};
    }

    // Guarantee human-readable artist display name in payload
    let cleanTitle = (synthesizedDetails.details.artist || cleanSearchName).trim();
    synthesizedDetails.details.artist = cleanTitle;

    if (isLabel) {
      delete synthesizedDetails.details.style;
      delete synthesizedDetails.details.labels;
      delete synthesizedDetails.sonicDna;
      delete synthesizedDetails.memberSlugs;
      delete synthesizedDetails.producers;
      delete synthesizedDetails.producerSlugs;
      const synthesizedLabelId = normalizeLabelId(cleanTitle);
      if (synthesizedLabelId && (canonicalId === 'century' || synthesizedLabelId === 'century-media' || synthesizedLabelId.startsWith(canonicalId + '-'))) {
        canonicalId = synthesizedLabelId;
        docRef = activeDb.collection(collectionName).doc(canonicalId);
      }
    } else {
      synthesizedDetails.details.style = (synthesizedDetails.details.style || '').trim();

      // Bare-Slug Canonicalization Guard: derive -iso from synthesized origin before scraping/persisting
      if (!resolvedCountryIso) {
        const isoFromOrigin = extractCountrySlug(synthesizedDetails.details?.origin);
        if (isoFromOrigin && isoFromOrigin !== 'global') {
          const bareSlug = stripCountrySlug(canonicalId);
          const promotedCanonical = canonicalizeArtistSlugWithOrigin(bareSlug, synthesizedDetails.details?.origin);
          if (promotedCanonical && promotedCanonical !== canonicalId) {
            canonicalId = promotedCanonical;
            resolvedCountryIso = extractTrailingCountryIso(canonicalId) || isoFromOrigin;
            docRef = activeDb.collection(collectionName).doc(canonicalId);
            existingSnap = await docRef.get();
            if (existingSnap.exists) {
              const targetData = existingSnap.data();
              const targetIsStub = targetData?._isStub === true || !!targetData?.redirectTo;
              const targetDetails = parseCachedDetailsField(targetData?.detailsCache);
              if (
                !targetIsStub &&
                isFullyQualifiedEntityProfile(targetDetails, false, resolvedCountryIso) &&
                isOriginCityVerifiedForCountry(targetDetails?.details?.origin, resolvedCountryIso)
              ) {
                console.log(`[JIT Healer] Post-canonicalization Tier 1 cache hit for ${collectionName}/${canonicalId}. Bypassing scrape.`);
                return { success: true, canonicalId, alreadyExisted: true, data: targetDetails };
              }
            }
          } else {
            resolvedCountryIso = extractTrailingCountryIso(canonicalId) || isoFromOrigin;
          }
        }
      }
    }

    // 3. [Rule 8, 35, 37 & 38] Rich Media Scraping Integration & Regional iTunes Storefront Routing
    if (!isLabel) {
      const searchArtistName = cleanTitle;
      const genre = synthesizedDetails.details?.genre || "";
      const summary = synthesizedDetails.summary || "";
      const candidateOrigin = synthesizedDetails.details?.origin || "";
      const lockedOrigin = (resolvedCountryIso && !doesOriginMatchExpectedIso(candidateOrigin, resolvedCountryIso))
        ? (originHint || resolvedCountryIso.toUpperCase())
        : (candidateOrigin || originHint || "");

      try {
        const jitItunesPacer = createItunesPacer({
          minIntervalMs: 1000,
          cooldownMs: 12_000,
          maxCooldownRetries: 1,
          deadlineMs: Date.now() + 30_000,
        });
        const scrapeResult = await scrapeImageUrlBackend(
          searchArtistName,
          'artist',
          genre,
          summary,
          lockedOrigin,
          synthesizedDetails.discography || [],
          resolvedCountryIso,
          synthesizedDetails.details?.founded,
          { pacer: jitItunesPacer, essentialAlbums: synthesizedDetails.essentialAlbums }
        );
        if (scrapeResult && scrapeResult.imageUrl) {
          synthesizedDetails.imageUrl = scrapeResult.imageUrl;
          if (Array.isArray(scrapeResult.reconciledDiscography)) {
            synthesizedDetails.discography = scrapeResult.reconciledDiscography;
          }
          if (scrapeResult.itunesArtistId) {
            synthesizedDetails.itunesArtistId = scrapeResult.itunesArtistId;
          }
          if (scrapeResult.heroItunesCollectionId && Number(scrapeResult.heroItunesCollectionId) > 0) {
            synthesizedDetails.heroItunesCollectionId = Number(scrapeResult.heroItunesCollectionId);
          }
          if (scrapeResult.verifiedArtistName) {
            cleanTitle = scrapeResult.verifiedArtistName;
            synthesizedDetails.details.artist = scrapeResult.verifiedArtistName;
          }
          synthesizedDetails.itunesScrapeVersion = CURRENT_ITUNES_SCRAPE_VERSION;
        } else {
          // Tier 4 Reject & Option P1 Quarantine (Rule 38): Strip unverified discography to [] on clean misses
          const isTransientPacerAbort = Boolean(scrapeResult?.rateLimited || scrapeResult?.deadlineReached);
          synthesizedDetails.imageUrl = 'not-found';
          synthesizedDetails.discography = isTransientPacerAbort
            ? (Array.isArray(scrapeResult?.reconciledDiscography)
                ? scrapeResult.reconciledDiscography
                : applyEssentialAlbumBadges(
                    sanitizeTextOnlyDiscography(synthesizedDetails.discography, searchArtistName),
                    synthesizedDetails.essentialAlbums
                  ))
            : [];
          synthesizedDetails.itunesArtistId = null;
          synthesizedDetails.heroItunesCollectionId = null;
          if (!isTransientPacerAbort) {
            synthesizedDetails.itunesScrapeVersion = CURRENT_ITUNES_SCRAPE_VERSION;
          }
        }
      } catch (scrapeErr: any) {
        console.warn(`[JIT Healer] Image scraper error for "${searchArtistName}":`, scrapeErr.message);
        synthesizedDetails.imageUrl = 'not-found';
        synthesizedDetails.discography = [];
        synthesizedDetails.itunesArtistId = null;
        synthesizedDetails.heroItunesCollectionId = null;
      }
    } else {
      synthesizedDetails.imageUrl = null;
    }
    delete synthesizedDetails.essentialAlbums;

    // 4. [Rule 40] Write Gate Guard: verify profile is fully qualified AND satisfies Origin-Suffix Parity & OriginGeoVerifier before persisting
    if (
      !isFullyQualifiedEntityProfile(synthesizedDetails, isLabel, resolvedCountryIso) ||
      (!isLabel && !isOriginCityVerifiedForCountry(synthesizedDetails?.details?.origin, resolvedCountryIso))
    ) {
      throw new HttpsError("internal", `[Rule 40 Write Gate] Synthesized profile for "${cleanTitle}" (${canonicalId}) failed isFullyQualifiedEntityProfile / Origin-Suffix Parity / OriginGeoVerifier validation.`);
    }

    const finalDetails = isLabel
      ? sanitizeLabelProfile(synthesizedDetails)
      : sanitizeUndefinedProperties(normalizeDetailsForWrite(synthesizedDetails));

    // 4b. Tier 1 Catalog Verification & Canonical ISO Write Gate: never write unverified Tier 4 or bare non-ISO artists to global /artists/{id}
    const hasCanonicalArtistIso =
      isLabel ||
      Boolean(
        extractTrailingCountryIso(canonicalId) &&
        /-[a-z]{2}$/i.test(canonicalId) &&
        !canonicalId.endsWith('-uk')
      );
    const shouldPersistToTier1 = isLabel || (hasCanonicalArtistIso && isCatalogVerifiedArtist(synthesizedDetails));
    if (!shouldPersistToTier1) {
      console.warn(
        `[JIT Healer] [Tier 1 Write Gate BLOCK] Skipping Tier 1 /artists write for ${canonicalId} (hasCanonicalIso=${hasCanonicalArtistIso}, catalogVerified=${isCatalogVerifiedArtist(synthesizedDetails)})`
      );
    } else {
      // 5. Persist single canonical document strictly adhering to Tier 1 schema parity
      const prevDocData = existingSnap.exists ? (existingSnap.data() || {}) : {};
      const canonicalPayload: Record<string, any> = {
        cacheKey: canonicalId,
        cacheVersion: 4,
        seedArtists: cleanTitle,
        detailsCache: finalDetails,
        graphData: null,
        filters: null,
        synthesisRationale: null,
        isDeep: true,
        isPrimarySeed: false,
        hasUniqueSpiderweb: false,
        createdAt: prevDocData.createdAt ? prevDocData.createdAt : FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
        _healedBy: "JIT_Asset_Healer_V22"
      };

      if ('_isStub' in prevDocData) canonicalPayload._isStub = FieldValue.delete();
      if ('redirectTo' in prevDocData) canonicalPayload.redirectTo = FieldValue.delete();
      if ('isAmbiguous' in prevDocData) canonicalPayload.isAmbiguous = FieldValue.delete();
      if ('dataIntegrityStatus' in prevDocData) canonicalPayload.dataIntegrityStatus = FieldValue.delete();

      // Apply entity-specific root IDs:
      if (isLabel) {
        canonicalPayload.labelId = canonicalId; // strictly labelId on labels
      } else {
        const bareArtistSlug = resolvedCountryIso
          ? stripCountrySlug(canonicalId, resolvedCountryIso)
          : stripCountrySlug(canonicalId);
        canonicalPayload.artistId = bareArtistSlug; // strictly artistId on artists
        canonicalPayload.searchTokens = buildArtistSearchTokens([cleanTitle, bareArtistSlug]);
      }

      await docRef.set(canonicalPayload, { merge: true });
      console.log(`[JIT Healer] Successfully healed and persisted complete Tier 1 asset with schema parity: ${collectionName}/${canonicalId} (image: ${finalDetails.imageUrl})`);

      // Maintain post-verification Root-as-Router / Evolved Ambiguous Stub on artists/{bareArtistSlug}
      if (!isLabel) {
        const bareArtistSlug = resolvedCountryIso
          ? stripCountrySlug(canonicalId, resolvedCountryIso)
          : stripCountrySlug(canonicalId);
        if (
          bareArtistSlug &&
          canonicalId !== bareArtistSlug &&
          extractTrailingCountryIso(canonicalId) &&
          /-[a-z]{2}$/i.test(canonicalId) &&
          !canonicalId.endsWith("-uk")
        ) {
          try {
            await upsertBareRouterStub(activeDb, bareArtistSlug, canonicalId, {
              name: cleanTitle,
              origin: finalDetails?.details?.origin,
              genre: finalDetails?.details?.genre,
              summary: finalDetails?.summary,
            });
          } catch (stubSyncErr) {
            console.warn(`[JIT Healer] Non-fatal bare router stub sync warning for "${bareArtistSlug}" -> "${canonicalId}":`, stubSyncErr);
          }
        }
      }
    }

    // 4. Record Telemetry Receipt in Admin Ledger (Phase 3 / Rule 34)
    const effectiveTotal = totalTokens || (promptTokens + candidatesTokens + thoughtsTokens);

    const INPUT_RATE_PER_MILLION = 1.50;
    const OUTPUT_RATE_PER_MILLION = 7.50;
    const costUsd = Number(
      (
        (promptTokens * (INPUT_RATE_PER_MILLION / 1_000_000)) + 
        ((candidatesTokens + thoughtsTokens) * (OUTPUT_RATE_PER_MILLION / 1_000_000))
      ).toFixed(6)
    );

    try {
      const receiptPayload = {
        timestamp: FieldValue.serverTimestamp(),
        entityId: canonicalId,
        rawEntityId: entityId,
        entityType,
        displayName: cleanTitle,
        callerUid: request.auth?.uid || 'anonymous',
        callerEmail: request.auth?.token?.email || 'guest@zcene.online',
        projectId: typeof projectId === 'string' && projectId.trim() ? projectId.trim() : null,
        projectName: typeof projectName === 'string' && projectName.trim() ? projectName.trim() : null,
        model: GEMINI_FLASH_MODEL,
        promptTokens,
        candidatesTokens,
        thoughtsTokens,
        totalTokens: effectiveTotal,
        costUsd,
        healedAtMs: Date.now()
      };

      await activeDb
        .collection('adminLedger')
        .doc('system')
        .collection('jitHeals')
        .add(receiptPayload);

      console.log(`[JIT Healer Telemetry] Recorded receipt for ${canonicalId} (${effectiveTotal} tokens, $${costUsd})`);
    } catch (telemetryErr: any) {
      console.warn(`[JIT Healer Telemetry] Failed to record receipt for ${canonicalId}:`, telemetryErr.message);
    }

    return {
      success: true,
      canonicalId,
      alreadyExisted: false,
      persistedToTier1: shouldPersistToTier1,
      data: finalDetails
    };

  } catch (error: any) {
    await rollbackJitQuota();
    if (error instanceof HttpsError) {
      throw error;
    }
    console.error(`[JIT Healer] Error healing entity "${canonicalId}" (${collectionName}):`, error);
    throw new HttpsError("internal", error.message || "Failed to heal orphaned asset");
  }
}

export const healOrphanedAsset = onCall({
  secrets: ["GEMINI_API_KEY"],
  timeoutSeconds: 60,
  memory: "512MiB",
  maxInstances: 10,
  cors: ALLOWED_CORS_ORIGINS,
  enforceAppCheck: ENFORCE_APP_CHECK,
}, async (request) => executeHealOrphanedAsset(request));
