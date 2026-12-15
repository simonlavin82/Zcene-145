import { onCall, HttpsError } from "firebase-functions/v2/https";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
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
  UsageCollector
} from "./services/curatorService";
import { Node, GraphData } from "./types";
import {
  stripCountrySlug,
  extractTrailingCountryIso,
  normalizeIsoCode,
  doesOriginMatchExpectedIso,
  canonicalizeEntitySlugWithCountry,
  ISO_TO_COUNTRY_NAME
} from "./shared/isoCountries";
import { isFullyQualifiedEntityProfile, isCatalogVerifiedArtist } from "./services/cacheQualification";
import { buildArtistSearchTokens } from "./shared/artistSearchTokens";
import { requireAuthenticatedCaller, ENFORCE_APP_CHECK } from "./tokenWallet";

if (getApps().length === 0) {
  initializeApp();
}

const db = getFirestore();
try {
  db.settings({ ignoreUndefinedProperties: true });
} catch (e) {
  // Ignore if already configured
}

export const healOrphanedAsset = onCall({
  secrets: ["GEMINI_API_KEY"],
  timeoutSeconds: 60,
  memory: "512MiB",
  enforceAppCheck: ENFORCE_APP_CHECK,
}, async (request) => {
  requireAuthenticatedCaller(request);
  const { entityId, entityType = 'artist', displayName, countrySlug, projectId, projectName } = request.data || {};
  if (!entityId || typeof entityId !== 'string') {
    throw new HttpsError("invalid-argument", "Missing or invalid entityId parameter");
  }

  // Master Kill Switch: Read global settings from adminLedger/system
  const systemSettingsRef = db.collection('adminLedger').doc('system');
  const systemSnap = await systemSettingsRef.get();
  if (systemSnap.exists && systemSnap.data()?.jitEnabled === false) {
    console.warn(`[JIT Healer] Blocked by master kill switch: jitEnabled is FALSE`);
    throw new HttpsError("unavailable", "JIT Healing is disabled.");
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
    canonicalId = normalizeLabelId(entityId); // Strips -records, -music, -group, etc. (preserves -media)
    if (displayName) {
      const displayNorm = normalizeLabelId(displayName);
      if (displayNorm && (displayNorm === 'century-media' || displayNorm.startsWith(canonicalId + '-'))) {
        canonicalId = displayNorm;
      }
    }
    if (canonicalId === 'century') {
      canonicalId = 'century-media';
    }
  }

  const collectionName = isLabel ? 'labels' : 'artists';
  let docRef = db.collection(collectionName).doc(canonicalId);
  const resolvedCountryIso = !isLabel
    ? (normalizeIsoCode(countrySlug) || extractTrailingCountryIso(canonicalId))
    : null;

  try {
    // 1. [Rule 8, 37 & 40] Cache Qualification Gate: Reject and overwrite stubs, prose-fallback payloads, or foreign homonyms
    const existingSnap = await docRef.get();
    if (existingSnap.exists) {
      const existingData = existingSnap.data();
      if (existingData?._isStub && existingData?.isAmbiguous) {
        console.warn(`[JIT Healer] ${collectionName}/${canonicalId} is an ambiguous routing stub. Refusing to synthesize.`);
        throw new HttpsError('failed-precondition', `Cannot synthesize ambiguous routing stub: ${canonicalId}`);
      }
      const isStub = existingData?._isStub === true || !!existingData?.redirectTo;
      let cachedDetails: any = null;
      if (existingData?.detailsCache) {
        try {
          cachedDetails = typeof existingData.detailsCache === 'string'
            ? JSON.parse(existingData.detailsCache)
            : existingData.detailsCache;
        } catch (e) {
          cachedDetails = existingData.detailsCache;
        }
      }

      if (!isStub && isFullyQualifiedEntityProfile(cachedDetails, isLabel, resolvedCountryIso)) {
        console.log(`[JIT Healer] Complete Tier 1 cache hit for ${collectionName}/${canonicalId}. Bypassing.`);
        return { success: true, canonicalId, alreadyExisted: true, data: cachedDetails };
      }

      console.log(`[JIT Healer] Existing doc ${collectionName}/${canonicalId} failed V33/V42 qualification gate (isStub: ${isStub}). Overwriting with full synthesis...`);
    }

    // 2. Global Auto-Kill Circuit Breaker: Count platform-wide receipts logged in rolling 24 hours
    const twentyFourHoursAgoMs = Date.now() - 24 * 60 * 60 * 1000;
    const recentHealsSnap = await db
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
    let totalTokens = 0;
    const usageCollector: UsageCollector = {
      push: (_model, usage) => {
        promptTokens += usage.promptTokenCount || 0;
        candidatesTokens += usage.candidatesTokenCount || 0;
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
      delete synthesizedDetails.sonicDna;
      const synthesizedLabelId = normalizeLabelId(cleanTitle);
      if (synthesizedLabelId && (canonicalId === 'century' || synthesizedLabelId === 'century-media' || synthesizedLabelId.startsWith(canonicalId + '-'))) {
        canonicalId = synthesizedLabelId;
        docRef = db.collection(collectionName).doc(canonicalId);
      }
    } else {
      synthesizedDetails.details.style = (synthesizedDetails.details.style || '').trim();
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
                    sanitizeTextOnlyDiscography(synthesizedDetails.discography),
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

    // 4. [Rule 40] Write Gate Guard: verify profile is fully qualified AND satisfies Origin-Suffix Parity before persisting
    if (!isFullyQualifiedEntityProfile(synthesizedDetails, isLabel, resolvedCountryIso)) {
      throw new HttpsError("internal", `[Rule 40 Write Gate] Synthesized profile for "${cleanTitle}" (${canonicalId}) failed isFullyQualifiedEntityProfile / Origin-Suffix Parity validation.`);
    }

    // 4b. Tier 1 Catalog Verification Write Gate: never write unverified Tier 4 artists to global /artists/{id}
    const shouldPersistToTier1 = isLabel || isCatalogVerifiedArtist(synthesizedDetails);
    if (!shouldPersistToTier1) {
      console.warn(`[JIT Healer] [Tier 1 Write Gate BLOCK] Skipping Tier 1 /artists write for unverified Tier 4 artist: ${canonicalId}`);
    } else {
      // 5. Persist single canonical document strictly adhering to Tier 1 schema parity
      const canonicalPayload: Record<string, any> = {
        cacheKey: canonicalId,
        cacheVersion: 4,
        seedArtists: cleanTitle,
        name: cleanTitle,
        detailsCache: synthesizedDetails, // Native Firestore Map with scraped imageUrl
        graphData: null,
        filters: null,
        synthesisRationale: null,
        isDeep: true,
        isPrimarySeed: false,
        hasUniqueSpiderweb: false,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
        _healedBy: "JIT_Asset_Healer_V22"
      };

      // Apply entity-specific root IDs:
      if (isLabel) {
        canonicalPayload.labelId = canonicalId; // strictly labelId on labels
      } else {
        const bareArtistSlug = stripCountrySlug(canonicalId);
        canonicalPayload.artistId = bareArtistSlug; // strictly artistId on artists
        canonicalPayload.searchTokens = buildArtistSearchTokens([cleanTitle, bareArtistSlug]);
      }

      await docRef.set(canonicalPayload, { merge: true });
      console.log(`[JIT Healer] Successfully healed and persisted complete Tier 1 asset with schema parity: ${collectionName}/${canonicalId} (image: ${synthesizedDetails.imageUrl})`);
    }

    // 4. Record Telemetry Receipt in Admin Ledger (Phase 3)
    const effectiveTotal = totalTokens || (promptTokens + candidatesTokens);

    const INPUT_RATE_PER_MILLION = 0.10;
    const OUTPUT_RATE_PER_MILLION = 0.40;
    const costUsd = Number(
      (
        (promptTokens * (INPUT_RATE_PER_MILLION / 1_000_000)) + 
        (candidatesTokens * (OUTPUT_RATE_PER_MILLION / 1_000_000))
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
        totalTokens: effectiveTotal,
        costUsd,
        healedAtMs: Date.now()
      };

      await db
        .collection('adminLedger')
        .doc('system')
        .collection('jitHeals')
        .add(receiptPayload);

      console.log(`[JIT Healer Telemetry] Recorded receipt for ${canonicalId} (${totalTokens} tokens, $${costUsd})`);
    } catch (telemetryErr: any) {
      console.warn(`[JIT Healer Telemetry] Failed to record receipt for ${canonicalId}:`, telemetryErr.message);
    }

    return {
      success: true,
      canonicalId,
      alreadyExisted: false,
      persistedToTier1: shouldPersistToTier1,
      data: synthesizedDetails
    };

  } catch (error: any) {
    if (error instanceof HttpsError) {
      throw error;
    }
    console.error(`[JIT Healer] Error healing entity "${canonicalId}" (${collectionName}):`, error);
    throw new HttpsError("internal", error.message || "Failed to heal orphaned asset");
  }
});
