"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.unlockDeepWebSessionCallable = exports.authorizeDirectHitCallable = exports.simulateStripeTopUpCallable = exports.adminGrantTokens = exports.DAILY_FAILURE_COOLDOWN_MS = exports.DAILY_FAILURE_THRESHOLD = exports.DAILY_FAILURE_WINDOW_MS = exports.SAME_SEED_COOLDOWN_MS = exports.SAME_SEED_FAILURE_THRESHOLD = exports.SAME_SEED_FAILURE_WINDOW_MS = exports.STALE_LOCK_TTL_MS = exports.ALLOWED_CORS_ORIGINS = exports.ENFORCE_APP_CHECK = void 0;
exports.hasPaidAccountEligibility = hasPaidAccountEligibility;
exports.getTimestampMillis = getTimestampMillis;
exports.isCurationLockActive = isCurationLockActive;
exports.computeUncompletedScenesRefundCost = computeUncompletedScenesRefundCost;
exports.requireAuthenticatedCaller = requireAuthenticatedCaller;
exports.executeAdminGrantTokens = executeAdminGrantTokens;
exports.executeSimulatedStripeTopUp = executeSimulatedStripeTopUp;
exports.chargePreFlightLookupIfNeeded = chargePreFlightLookupIfNeeded;
exports.refundPreFlightLookupOnTechnicalError = refundPreFlightLookupOnTechnicalError;
exports.recordPreFlightApiUsage = recordPreFlightApiUsage;
exports.updateCurationLockJobId = updateCurationLockJobId;
exports.refreshCurationLock = refreshCurationLock;
exports.releaseCurationLock = releaseCurationLock;
exports.mergeApiUsageMaps = mergeApiUsageMaps;
exports.computeApiUsageCostUsd = computeApiUsageCostUsd;
exports.buildSeedCooldownKey = buildSeedCooldownKey;
exports.evaluateCurationRetryGuardState = evaluateCurationRetryGuardState;
exports.assertCurationRetryGuard = assertCurationRetryGuard;
exports.recordCurationFailureCooldown = recordCurationFailureCooldown;
exports.clearSeedFailureCooldown = clearSeedFailureCooldown;
exports.recordCurationFailureAudit = recordCurationFailureAudit;
exports.recoverStaleCurationLock = recoverStaleCurationLock;
exports.settleCurationProjectTokens = settleCurationProjectTokens;
exports.refundProjectSettlementOnError = refundProjectSettlementOnError;
const https_1 = require("firebase-functions/v2/https");
const app_1 = require("firebase-admin/app");
const auth_1 = require("firebase-admin/auth");
const firestore_1 = require("firebase-admin/firestore");
const tokenEconomy_1 = require("./shared/tokenEconomy");
const multiSceneUtils_1 = require("./shared/multiSceneUtils");
const cacheQualification_1 = require("./services/cacheQualification");
exports.ENFORCE_APP_CHECK = process.env.ENFORCE_APP_CHECK === "true";
exports.ALLOWED_CORS_ORIGINS = process.env.FUNCTIONS_EMULATOR === "true"
    ? ["https://zcene.online", "https://www.zcene.online", "http://localhost:3000"]
    : ["https://zcene.online", "https://www.zcene.online"];
function hasPaidAccountEligibility(userData) {
    if (!userData || typeof userData !== "object")
        return false;
    return (Math.max(0, Number(userData.lifetimeTokensSpent) || 0) > 0 ||
        Math.max(0, Number(userData.lifetimeTokensPurchased) || 0) > 0 ||
        Math.max(0, Number(userData.tokenBalance) || 0) > 0);
}
exports.STALE_LOCK_TTL_MS = 10 * 60 * 1000; // 10 minutes (> 540s Cloud Function hard ceiling)
exports.SAME_SEED_FAILURE_WINDOW_MS = 2 * 60 * 60 * 1000; // 2 hours
exports.SAME_SEED_FAILURE_THRESHOLD = 2;
exports.SAME_SEED_COOLDOWN_MS = 30 * 60 * 1000; // 30 minutes
exports.DAILY_FAILURE_WINDOW_MS = 24 * 60 * 60 * 1000; // 24 hours
exports.DAILY_FAILURE_THRESHOLD = 4;
exports.DAILY_FAILURE_COOLDOWN_MS = 2 * 60 * 60 * 1000; // 2 hours
function getTimestampMillis(ts) {
    if (!ts)
        return 0;
    if (typeof ts === "number" && Number.isFinite(ts))
        return ts;
    if (typeof ts?.toMillis === "function")
        return ts.toMillis();
    if (typeof ts?.seconds === "number")
        return ts.seconds * 1000;
    return 0;
}
function isCurationLockActive(lockData, nowMs = Date.now()) {
    if (!lockData || lockData.status !== "active")
        return false;
    const expiresMs = getTimestampMillis(lockData.expiresAt);
    return expiresMs > nowMs;
}
function computeUncompletedScenesRefundCost(params) {
    const scenes = Array.isArray(params.scenes) ? params.scenes : [];
    const hasCompletedScenes = scenes.some((s) => (0, multiSceneUtils_1.isSceneCuratedOrCompleted)(s));
    if (!hasCompletedScenes) {
        return undefined;
    }
    const uncompletedScenes = scenes.filter((s) => !(0, multiSceneUtils_1.isSceneCuratedOrCompleted)(s));
    const targetIncluded = !params.targetSceneId ||
        uncompletedScenes.some((s) => (s.sceneId || s.id) === params.targetSceneId);
    const targetUncompletedScenes = [...uncompletedScenes];
    if (!targetIncluded) {
        const targetSc = params.targetSceneId
            ? scenes.find((s) => (s.sceneId || s.id) === params.targetSceneId)
            : undefined;
        if (targetSc) {
            targetUncompletedScenes.push(targetSc);
        }
        else {
            targetUncompletedScenes.push({
                sceneId: params.targetSceneId || "fallback",
                seedArtists: (params.fallbackArtists || []).filter(Boolean).join("::"),
                discoveryFilters: (0, cacheQualification_1.sanitizeDiscoveryFilters)(params.fallbackFilters),
            });
        }
    }
    const pricing = (0, multiSceneUtils_1.computeBatchScenesTokenCost)({
        batchScenes: targetUncompletedScenes,
        allBoardScenes: scenes,
        forceBundledBridgePricing: params.batchHasPaidNonBridgeScene === true,
        hasActiveFilters: (sc) => (0, cacheQualification_1.hasActiveDiscoveryFilters)((0, cacheQualification_1.sanitizeDiscoveryFilters)(sc?.discoveryFilters)),
    });
    return pricing.totalCost;
}
if ((0, app_1.getApps)().length === 0) {
    (0, app_1.initializeApp)();
}
const db = (0, firestore_1.getFirestore)();
try {
    db.settings({ ignoreUndefinedProperties: true });
}
catch {
    // Ignore if already configured
}
function requireAuthenticatedCaller(request) {
    if (!request.auth || !request.auth.uid) {
        throw new https_1.HttpsError("unauthenticated", "Please sign in to continue.");
    }
    const uid = request.auth.uid;
    const email = typeof request.auth.token?.email === "string" ? request.auth.token.email : "";
    return {
        uid,
        email,
        isAdmin: request.auth.token?.email_verified === true && (0, tokenEconomy_1.isAdminUser)(uid, email),
    };
}
function getSessionExpiry() {
    return firestore_1.Timestamp.fromMillis(Date.now() + 24 * 60 * 60 * 1000);
}
/**
 * Core handler for Admin Token Grant Tool (Phase 2).
 * Verifies caller.isAdmin, resolves target user via Firebase Admin Auth getUserByEmail,
 * atomically increments tokenBalance (without touching lifetimeTokensPurchased),
 * and writes an immutable 'admin_grant' audit receipt to users/{targetUid}/tokenTransactions.
 */
async function executeAdminGrantTokens(caller, data) {
    if (!caller.isAdmin) {
        throw new https_1.HttpsError("permission-denied", "Admin access required to grant tokens.");
    }
    const rawEmail = typeof data?.email === "string" ? data.email.trim().toLowerCase() : "";
    if (!rawEmail || !rawEmail.includes("@") || rawEmail.length > 256) {
        throw new https_1.HttpsError("invalid-argument", "Please provide a valid recipient email address.");
    }
    const parsedAmount = Number(data?.amount);
    if (!Number.isFinite(parsedAmount) ||
        !Number.isInteger(parsedAmount) ||
        parsedAmount < 1 ||
        parsedAmount > tokenEconomy_1.ADMIN_GRANT_MAX_TOKENS) {
        throw new https_1.HttpsError("invalid-argument", `Token amount must be a whole integer between 1 and ${tokenEconomy_1.ADMIN_GRANT_MAX_TOKENS}.`);
    }
    const rawReason = typeof data?.reason === "string" ? data.reason.trim() : "";
    if (rawReason.length > 200) {
        throw new https_1.HttpsError("invalid-argument", "Reason note must be 200 characters or fewer.");
    }
    const cleanReason = rawReason || "Goodwill credit";
    let targetUserRecord;
    try {
        targetUserRecord = await (0, auth_1.getAuth)().getUserByEmail(rawEmail);
    }
    catch (authErr) {
        if (authErr?.code === "auth/user-not-found" || String(authErr?.message || "").includes("user-not-found")) {
            throw new https_1.HttpsError("not-found", `No Zcene account found for ${rawEmail}.`);
        }
        throw new https_1.HttpsError("internal", authErr?.message || "Failed to look up target user.");
    }
    const targetUid = targetUserRecord.uid;
    const targetEmail = (targetUserRecord.email || rawEmail).trim();
    const userRef = db.collection("users").doc(targetUid);
    const txRef = userRef.collection("tokenTransactions").doc();
    const txResult = await db.runTransaction(async (tx) => {
        const userSnap = await tx.get(userRef);
        const userData = userSnap.exists ? userSnap.data() || {} : {};
        const prevBalance = Math.max(0, Math.floor(Number(userData.tokenBalance) || 0));
        const newBalance = prevBalance + parsedAmount;
        tx.set(userRef, {
            email: userData.email || targetEmail,
            tokenBalance: firestore_1.FieldValue.increment(parsedAmount),
            updatedAt: firestore_1.FieldValue.serverTimestamp(),
            ...(!userSnap.exists
                ? {
                    createdAt: firestore_1.FieldValue.serverTimestamp(),
                    lifetimeTokensPurchased: 0,
                    lifetimeTokensSpent: 0,
                }
                : {}),
        }, { merge: true });
        tx.set(txRef, {
            id: txRef.id,
            uid: targetUid,
            type: "admin_grant",
            amount: parsedAmount,
            delta: parsedAmount,
            balanceAfter: newBalance,
            reason: cleanReason,
            description: `Admin Grant: ${cleanReason}`,
            grantedBy: caller.email,
            grantedByUid: caller.uid,
            timestamp: firestore_1.FieldValue.serverTimestamp(),
            createdAt: firestore_1.FieldValue.serverTimestamp(),
        });
        return {
            tokenBalance: newBalance,
            transactionId: txRef.id,
        };
    });
    return {
        success: true,
        targetUid,
        targetEmail,
        amount: parsedAmount,
        tokenBalance: txResult.tokenBalance,
        reason: cleanReason,
        grantedBy: caller.email,
        transactionId: txResult.transactionId,
    };
}
/**
 * Admin Token Grant Callable (Phase 2).
 */
exports.adminGrantTokens = (0, https_1.onCall)({
    timeoutSeconds: 30,
    memory: "256MiB",
    maxInstances: 5,
    cors: exports.ALLOWED_CORS_ORIGINS,
    enforceAppCheck: exports.ENFORCE_APP_CHECK,
}, async (request) => {
    const caller = requireAuthenticatedCaller(request);
    return executeAdminGrantTokens(caller, request.data);
});
/**
 * Core handler for Simulated Stripe Checkout Top-Up (Phase 2 Flexible Quantity + Legacy Tier Compat).
 * Gated behind Firebase Authentication (requireAuthenticatedCaller) and process.env.ALLOW_SIMULATED_TOPUP === "true".
 */
async function executeSimulatedStripeTopUp(caller, data) {
    if (process.env.ALLOW_SIMULATED_TOPUP !== "true") {
        throw new https_1.HttpsError("permission-denied", "Simulated token top-ups are disabled in this environment.");
    }
    if (!caller.isAdmin) {
        throw new https_1.HttpsError("permission-denied", "Admin access required for simulated token top-ups.");
    }
    let tokensToCredit;
    let amountGbp;
    let resolvedTierId;
    let priceDisplay;
    if (data?.quantity !== undefined && data?.quantity !== null) {
        const parsedQty = Number(data.quantity);
        if (!Number.isFinite(parsedQty) ||
            !Number.isInteger(parsedQty) ||
            parsedQty < tokenEconomy_1.MIN_TOP_UP_TOKENS ||
            parsedQty > tokenEconomy_1.MAX_TOP_UP_TOKENS) {
            throw new https_1.HttpsError("invalid-argument", `Token quantity must be a whole integer between ${tokenEconomy_1.MIN_TOP_UP_TOKENS} and ${tokenEconomy_1.MAX_TOP_UP_TOKENS}.`);
        }
        if (data.waiverAccepted !== true) {
            throw new https_1.HttpsError("failed-precondition", "You must accept the immediate digital delivery waiver before completing a top-up.");
        }
        tokensToCredit = parsedQty;
        amountGbp = Number((tokensToCredit * tokenEconomy_1.TOKEN_UNIT_GBP).toFixed(2));
        priceDisplay = (0, tokenEconomy_1.formatGbpFromTokens)(tokensToCredit);
        if (data.tierId && data.tierId in tokenEconomy_1.TOP_UP_TIERS) {
            resolvedTierId = data.tierId;
        }
    }
    else {
        const tierId = data?.tierId;
        if (!tierId || !(tierId in tokenEconomy_1.TOP_UP_TIERS)) {
            throw new https_1.HttpsError("invalid-argument", "Invalid top-up quantity or tier selected.");
        }
        const tier = tokenEconomy_1.TOP_UP_TIERS[tierId];
        tokensToCredit = tier.tokens;
        amountGbp = tier.amountGbp;
        resolvedTierId = tier.id;
        priceDisplay = tier.priceDisplay;
    }
    const userRef = db.collection("users").doc(caller.uid);
    const txRef = userRef.collection("tokenTransactions").doc();
    const result = await db.runTransaction(async (tx) => {
        const userSnap = await tx.get(userRef);
        const userData = userSnap.exists ? userSnap.data() || {} : {};
        const prevBalance = Math.max(0, Math.floor(Number(userData.tokenBalance) || 0));
        const prevPurchased = Math.max(0, Math.floor(Number(userData.lifetimeTokensPurchased) || 0));
        const prevSpent = Math.max(0, Math.floor(Number(userData.lifetimeTokensSpent) || 0));
        const newBalance = prevBalance + tokensToCredit;
        tx.set(userRef, {
            ...(caller.email ? { email: userData.email || caller.email } : {}),
            tokenBalance: newBalance,
            lifetimeTokensPurchased: prevPurchased + tokensToCredit,
            lifetimeTokensSpent: prevSpent,
            lastTopUpAt: firestore_1.FieldValue.serverTimestamp(),
            updatedAt: firestore_1.FieldValue.serverTimestamp(),
            ...(!userSnap.exists ? { createdAt: firestore_1.FieldValue.serverTimestamp() } : {}),
        }, { merge: true });
        tx.set(txRef, {
            id: txRef.id,
            uid: caller.uid,
            type: "topup_simulated",
            delta: tokensToCredit,
            balanceAfter: newBalance,
            amountGbp,
            ...(resolvedTierId ? { tierId: resolvedTierId } : {}),
            waiverAccepted: data?.waiverAccepted === true,
            description: `Stripe Checkout Simulation — ${priceDisplay} Top-Up (${tokensToCredit} Tokens)`,
            createdAt: firestore_1.FieldValue.serverTimestamp(),
        });
        return {
            tokenBalance: newBalance,
            addedTokens: tokensToCredit,
            quantity: tokensToCredit,
            amountGbp,
            ...(resolvedTierId ? { tierId: resolvedTierId } : {}),
        };
    });
    return {
        success: true,
        mode: "simulated",
        currency: "GBP",
        ...result,
    };
}
/**
 * Simulated Stripe Checkout Top-Up Callable (Flexible Quantity + Legacy Tier Compat).
 * Credits users/{uid}.tokenBalance atomically and writes an immutable receipt.
 */
exports.simulateStripeTopUpCallable = (0, https_1.onCall)({
    timeoutSeconds: 30,
    memory: "256MiB",
    maxInstances: 5,
    cors: exports.ALLOWED_CORS_ORIGINS,
    enforceAppCheck: exports.ENFORCE_APP_CHECK,
}, async (request) => {
    const caller = requireAuthenticatedCaller(request);
    return executeSimulatedStripeTopUp(caller, request.data);
});
/**
 * Atomic 1-Token Non-Refundable Pre-Flight / Escape-Hatch Lookup Debit.
 * - Initial Pre-Flight ('initial_preflight'): Charges 1 Token ONCE across up to 3 uncached seeds in the batch.
 * - Escape Hatch ('escape_hatch'): Charges 1 Token per manual 'Not this artist?' Flash re-query.
 * - Admin (zcene.online@gmail.com): Bypasses all deductions (0 Tokens).
 */
async function chargePreFlightLookupIfNeeded(params) {
    const { caller, seedLabel } = params;
    const mode = params.mode === "escape_hatch" ? "escape_hatch" : "initial_preflight";
    const expectedProjectCost = params.expectedProjectCost === 10 ? 10 : 5;
    const sessionId = typeof params.curationSessionId === "string" && params.curationSessionId.trim().length > 0
        ? params.curationSessionId.trim()
        : db.collection("curationSessions").doc().id;
    if (caller.isAdmin) {
        return { charged: 0, tokenBalance: null, curationSessionId: sessionId, txId: null };
    }
    const userRef = db.collection("users").doc(caller.uid);
    const sessionRef = db.collection("curationSessions").doc(sessionId);
    const txRef = userRef.collection("tokenTransactions").doc();
    const txResult = await db.runTransaction(async (tx) => {
        const [userSnap, sessionSnap] = await Promise.all([tx.get(userRef), tx.get(sessionRef)]);
        const userData = userSnap.exists ? userSnap.data() || {} : {};
        const currentBalance = Math.max(0, Math.floor(Number(userData.tokenBalance) || 0));
        const prevSpent = Math.max(0, Math.floor(Number(userData.lifetimeTokensSpent) || 0));
        if (sessionSnap.exists) {
            const sData = sessionSnap.data() || {};
            if (sData.uid && sData.uid !== caller.uid) {
                throw new https_1.HttpsError("permission-denied", "Curation session belongs to another user.");
            }
            if (sData.status && sData.status !== "preflight") {
                throw new https_1.HttpsError("failed-precondition", "Curation session has already been settled.");
            }
            // Multi-seed batch protection: up to 15 initial pre-flight seed lookups share the single 1-Token pre-flight fee across queued scenes.
            if (mode === "initial_preflight" && sData.initialPreFlightCharged === true) {
                const callsUsed = Math.max(1, Math.floor(Number(sData.initialPreFlightCallsUsed) || 1));
                if (callsUsed < 15) {
                    tx.update(sessionRef, {
                        initialPreFlightCallsUsed: callsUsed + 1,
                        updatedAt: firestore_1.FieldValue.serverTimestamp(),
                    });
                    return { charged: 0, tokenBalance: currentBalance, txId: null };
                }
            }
        }
        const fee = tokenEconomy_1.TOKEN_PRICING.PREFLIGHT_FLASH_FEE;
        const prevSessionForGate = sessionSnap.exists ? sessionSnap.data() || {} : {};
        const prevDeductedForGate = Math.max(0, Math.floor(Number(prevSessionForGate.preFlightTokensDeducted) || 0));
        const isFreshInitialCharge = mode === "initial_preflight" &&
            (!sessionSnap.exists || (!prevSessionForGate.initialPreFlightCharged && prevDeductedForGate === 0));
        const minRequired = isFreshInitialCharge ? expectedProjectCost : fee;
        if (currentBalance < minRequired) {
            throw new https_1.HttpsError("failed-precondition", `INSUFFICIENT_TOKENS: Requires ${minRequired} Tokens, available ${currentBalance} Tokens.`);
        }
        const newBalance = currentBalance - fee;
        const prevSessionData = sessionSnap.exists ? sessionSnap.data() || {} : {};
        const prevPreFlightDeducted = Math.max(0, Math.floor(Number(prevSessionData.preFlightTokensDeducted) || 0));
        const prevEscapeCalls = Math.max(0, Math.floor(Number(prevSessionData.escapeHatchCallsUsed) || 0));
        const prevInitialCalls = Math.max(0, Math.floor(Number(prevSessionData.initialPreFlightCallsUsed) || 0));
        tx.set(userRef, {
            ...(caller.email ? { email: userData.email || caller.email } : {}),
            tokenBalance: newBalance,
            lifetimeTokensSpent: prevSpent + fee,
            updatedAt: firestore_1.FieldValue.serverTimestamp(),
        }, { merge: true });
        tx.set(sessionRef, {
            sessionId,
            uid: caller.uid,
            expectedProjectCost,
            initialPreFlightCharged: mode === "initial_preflight" ? true : Boolean(prevSessionData.initialPreFlightCharged),
            initialPreFlightCallsUsed: mode === "initial_preflight" ? prevInitialCalls + 1 : prevInitialCalls,
            escapeHatchCallsUsed: mode === "escape_hatch" ? prevEscapeCalls + 1 : prevEscapeCalls,
            preFlightTokensDeducted: prevPreFlightDeducted + fee,
            creditablePreFlightTokens: 1,
            settlementTokensDeducted: 0,
            status: "preflight",
            ...(!sessionSnap.exists ? { createdAt: firestore_1.FieldValue.serverTimestamp() } : {}),
            updatedAt: firestore_1.FieldValue.serverTimestamp(),
            expireAt: getSessionExpiry(),
        }, { merge: true });
        tx.set(txRef, {
            id: txRef.id,
            uid: caller.uid,
            type: "spend_preflight_lookup",
            delta: -fee,
            balanceAfter: newBalance,
            curationSessionId: sessionId,
            description: mode === "escape_hatch"
                ? `Artist Re-Query Lookup: ${seedLabel}`
                : `Artist Lookup (Pre-Flight): ${seedLabel}`,
            createdAt: firestore_1.FieldValue.serverTimestamp(),
        });
        return { charged: fee, tokenBalance: newBalance, txId: txRef.id };
    });
    return {
        ...txResult,
        curationSessionId: sessionId,
    };
}
/**
 * Atomically refunds a pre-flight or escape-hatch 1-Token lookup debit strictly on
 * technical verification errors (Gemini exception/parse error, iTunes 429/5xx/timeout).
 * Clean bouncer rejections (not-found) never invoke this helper.
 */
async function refundPreFlightLookupOnTechnicalError(params) {
    const { uid, curationSessionId, debitTxId, mode, reason } = params;
    const safeAmount = Math.max(0, Math.floor(typeof params.amount === "number" ? params.amount : tokenEconomy_1.TOKEN_PRICING.PREFLIGHT_FLASH_FEE));
    if (!uid || !curationSessionId || !debitTxId || safeAmount <= 0) {
        return { refundedTokens: 0, tokenBalance: null };
    }
    const userRef = db.collection("users").doc(uid);
    const sessionRef = db.collection("curationSessions").doc(curationSessionId);
    const refundTxRef = userRef.collection("tokenTransactions").doc();
    try {
        return await db.runTransaction(async (tx) => {
            const [userSnap, sessionSnap] = await Promise.all([tx.get(userRef), tx.get(sessionRef)]);
            if (!sessionSnap.exists) {
                return { refundedTokens: 0, tokenBalance: null };
            }
            const sData = sessionSnap.data() || {};
            if (sData.uid !== uid) {
                return { refundedTokens: 0, tokenBalance: null };
            }
            if (sData.status !== "preflight") {
                return { refundedTokens: 0, tokenBalance: null };
            }
            const prevRefundedIds = Array.isArray(sData.refundedPreFlightTxIds)
                ? sData.refundedPreFlightTxIds
                : [];
            if (prevRefundedIds.includes(debitTxId)) {
                return { refundedTokens: 0, tokenBalance: null };
            }
            const prevPreFlightDeducted = Math.max(0, Math.floor(Number(sData.preFlightTokensDeducted) || 0));
            if (prevPreFlightDeducted < safeAmount) {
                return { refundedTokens: 0, tokenBalance: null };
            }
            const nextPreFlightDeducted = prevPreFlightDeducted - safeAmount;
            const nextCreditable = Math.min(tokenEconomy_1.TOKEN_PRICING.MAX_CREDITABLE_PREFLIGHT, nextPreFlightDeducted);
            const prevInitialCalls = Math.max(0, Math.floor(Number(sData.initialPreFlightCallsUsed) || 0));
            const prevEscapeCalls = Math.max(0, Math.floor(Number(sData.escapeHatchCallsUsed) || 0));
            const nextInitialCalls = mode === "initial_preflight" ? Math.max(0, prevInitialCalls - 1) : prevInitialCalls;
            const nextEscapeCalls = mode === "escape_hatch" ? Math.max(0, prevEscapeCalls - 1) : prevEscapeCalls;
            const nextInitialCharged = mode === "initial_preflight"
                ? nextInitialCalls > 0 && nextPreFlightDeducted > 0
                    ? Boolean(sData.initialPreFlightCharged)
                    : false
                : Boolean(sData.initialPreFlightCharged);
            const nextRefundedIds = [...prevRefundedIds, debitTxId];
            tx.update(sessionRef, {
                preFlightTokensDeducted: nextPreFlightDeducted,
                creditablePreFlightTokens: nextCreditable,
                initialPreFlightCallsUsed: nextInitialCalls,
                initialPreFlightCharged: nextInitialCharged,
                escapeHatchCallsUsed: nextEscapeCalls,
                refundedPreFlightTxIds: nextRefundedIds,
                updatedAt: firestore_1.FieldValue.serverTimestamp(),
            });
            let newBalance = null;
            if (userSnap.exists) {
                const userData = userSnap.data() || {};
                const prevBalance = Math.max(0, Math.floor(Number(userData.tokenBalance) || 0));
                const prevSpent = Math.max(0, Math.floor(Number(userData.lifetimeTokensSpent) || 0));
                newBalance = prevBalance + safeAmount;
                tx.update(userRef, {
                    tokenBalance: newBalance,
                    lifetimeTokensSpent: Math.max(0, prevSpent - safeAmount),
                    updatedAt: firestore_1.FieldValue.serverTimestamp(),
                });
                tx.set(refundTxRef, {
                    id: refundTxRef.id,
                    uid,
                    type: "refund_pipeline_error",
                    delta: safeAmount,
                    balanceAfter: newBalance,
                    curationSessionId,
                    refundedDebitTxId: debitTxId,
                    description: `Automatic Refund (Artist Lookup Technical Error${reason ? `: ${reason}` : ""})`,
                    createdAt: firestore_1.FieldValue.serverTimestamp(),
                });
            }
            return { refundedTokens: safeAmount, tokenBalance: newBalance };
        });
    }
    catch (err) {
        console.error(`[TokenWallet] Failed to refund pre-flight lookup for session ${curationSessionId}:`, err);
        return { refundedTokens: 0, tokenBalance: null };
    }
}
/**
 * Persists and logs Gemini 3.6 Flash apiUsage micro-cost for pre-flight and escape-hatch
 * lookups so Admin USD telemetry accounts for cancelled Box 4 lookups and Rule 11 bouncer blocks.
 */
async function recordPreFlightApiUsage(params) {
    const { caller, curationSessionId, seedLabel, isValid, apiUsage } = params;
    if (!apiUsage)
        return;
    const model = (apiUsage.model || "gemini-3.6-flash").trim();
    const promptTokens = Math.max(0, Math.floor(Number(apiUsage.promptTokenCount) || 0));
    const candidatesTokens = Math.max(0, Math.floor(Number(apiUsage.candidatesTokenCount) || 0));
    const totalTokens = Math.max(promptTokens + candidatesTokens, Math.floor(Number(apiUsage.totalTokenCount) || 0));
    if (promptTokens === 0 && candidatesTokens === 0 && totalTokens === 0)
        return;
    const reasoningTokens = Math.max(0, totalTokens - (promptTokens + candidatesTokens));
    const microCostUsd = Number(((promptTokens / 1_000_000) * 1.5 +
        ((candidatesTokens + reasoningTokens) / 1_000_000) * 7.5).toFixed(6));
    console.log(`[Pre-Flight Telemetry] uid=${caller.uid} email=${caller.email || "unknown"} seed="${seedLabel}" valid=${isValid} model=${model} prompt=${promptTokens} candidates=${candidatesTokens} total=${totalTokens} costUsd=$${microCostUsd.toFixed(6)}`);
    try {
        const writes = [];
        const userRef = db.collection("users").doc(caller.uid);
        writes.push(userRef.set({
            ...(caller.email ? { email: caller.email } : {}),
            preflightApiUsage: {
                [model]: {
                    prompt: firestore_1.FieldValue.increment(promptTokens),
                    candidates: firestore_1.FieldValue.increment(candidatesTokens),
                    total: firestore_1.FieldValue.increment(totalTokens),
                    calls: firestore_1.FieldValue.increment(1),
                },
            },
            updatedAt: firestore_1.FieldValue.serverTimestamp(),
        }, { merge: true }));
        if (typeof curationSessionId === "string" && curationSessionId.trim().length > 0) {
            const sessionRef = db.collection("curationSessions").doc(curationSessionId.trim());
            writes.push(sessionRef.set({
                sessionId: curationSessionId.trim(),
                uid: caller.uid,
                preflightApiUsage: {
                    [model]: {
                        prompt: firestore_1.FieldValue.increment(promptTokens),
                        candidates: firestore_1.FieldValue.increment(candidatesTokens),
                        total: firestore_1.FieldValue.increment(totalTokens),
                        calls: firestore_1.FieldValue.increment(1),
                    },
                },
                lastLookupSeed: seedLabel,
                lastLookupValid: isValid,
                updatedAt: firestore_1.FieldValue.serverTimestamp(),
                expireAt: getSessionExpiry(),
            }, { merge: true }));
        }
        await Promise.all(writes);
    }
    catch (err) {
        console.warn(`[Pre-Flight Telemetry] Non-fatal persistence warning for uid=${caller.uid}:`, err?.message || err);
    }
}
async function updateCurationLockJobId(uid, curationSessionId, jobId) {
    if (!uid || !curationSessionId || !jobId)
        return;
    const lockRef = db.collection("curationLocks").doc(uid);
    try {
        await db.runTransaction(async (tx) => {
            const snap = await tx.get(lockRef);
            if (!snap.exists)
                return;
            const data = snap.data() || {};
            if (data.curationSessionId !== curationSessionId)
                return;
            tx.update(lockRef, {
                jobId,
                updatedAt: firestore_1.FieldValue.serverTimestamp(),
                expiresAt: firestore_1.Timestamp.fromMillis(Date.now() + exports.STALE_LOCK_TTL_MS),
            });
        });
    }
    catch (err) {
        console.warn(`[CurationLock] Failed to stamp jobId=${jobId} for uid=${uid}:`, err?.message || err);
    }
}
async function refreshCurationLock(uid, curationSessionId, nextJobId, maxExpiresAtMs) {
    if (!uid || !curationSessionId)
        return;
    const lockRef = db.collection("curationLocks").doc(uid);
    try {
        await db.runTransaction(async (tx) => {
            const snap = await tx.get(lockRef);
            if (!snap.exists)
                return;
            const data = snap.data() || {};
            if (data.curationSessionId !== curationSessionId)
                return;
            const candidateExpiresMs = Date.now() + exports.STALE_LOCK_TTL_MS;
            const nextExpiresMs = typeof maxExpiresAtMs === "number" && Number.isFinite(maxExpiresAtMs)
                ? Math.min(candidateExpiresMs, maxExpiresAtMs)
                : candidateExpiresMs;
            tx.update(lockRef, {
                ...(nextJobId ? { jobId: nextJobId } : {}),
                updatedAt: firestore_1.FieldValue.serverTimestamp(),
                expiresAt: firestore_1.Timestamp.fromMillis(nextExpiresMs),
            });
        });
    }
    catch (err) {
        console.warn(`[CurationLock] Failed to refresh lock for uid=${uid}:`, err?.message || err);
    }
}
async function releaseCurationLock(uid, curationSessionId) {
    if (!uid)
        return;
    const lockRef = db.collection("curationLocks").doc(uid);
    try {
        await db.runTransaction(async (tx) => {
            const snap = await tx.get(lockRef);
            if (!snap.exists)
                return;
            const data = snap.data() || {};
            if (curationSessionId && data.curationSessionId && data.curationSessionId !== curationSessionId) {
                return;
            }
            tx.delete(lockRef);
        });
    }
    catch (err) {
        console.warn(`[CurationLock] Failed to release lock for uid=${uid}:`, err?.message || err);
    }
}
function mergeApiUsageMaps(...maps) {
    const merged = {};
    for (const map of maps) {
        if (!map || typeof map !== "object")
            continue;
        for (const [model, rawUsage] of Object.entries(map)) {
            if (!rawUsage || typeof rawUsage !== "object")
                continue;
            const u = rawUsage;
            const prompt = Math.max(0, Number(u.prompt ?? u.promptTokenCount ?? 0) || 0);
            const candidates = Math.max(0, Number(u.candidates ?? u.candidatesTokenCount ?? 0) || 0);
            const total = Math.max(prompt + candidates, Number(u.total ?? u.totalTokenCount ?? 0) || 0);
            if (prompt === 0 && candidates === 0 && total === 0)
                continue;
            if (!merged[model]) {
                merged[model] = { prompt: 0, candidates: 0, total: 0 };
            }
            merged[model].prompt += prompt;
            merged[model].candidates += candidates;
            merged[model].total += total;
        }
    }
    return merged;
}
function computeApiUsageCostUsd(apiUsage) {
    if (!apiUsage || typeof apiUsage !== "object") {
        return { costUsd: 0, totalTokens: 0 };
    }
    let costUsd = 0;
    let totalTokens = 0;
    for (const [model, usage] of Object.entries(apiUsage)) {
        if (!usage || typeof usage !== "object")
            continue;
        const u = usage;
        const prompt = Math.max(0, Number(u.prompt ?? u.promptTokenCount ?? 0) || 0);
        const candidates = Math.max(0, Number(u.candidates ?? u.candidatesTokenCount ?? 0) || 0);
        const total = Math.max(prompt + candidates, Number(u.total ?? u.totalTokenCount ?? 0) || 0);
        const reasoningTokens = Math.max(0, total - (prompt + candidates));
        totalTokens += total;
        if (model.includes("gemini-3.1-pro") || model.includes("gemini-1.5-pro")) {
            if (prompt > 128000) {
                costUsd += (prompt / 1_000_000) * 7.00 + ((candidates + reasoningTokens) / 1_000_000) * 21.00;
            }
            else {
                costUsd += (prompt / 1_000_000) * 3.50 + ((candidates + reasoningTokens) / 1_000_000) * 10.50;
            }
        }
        else {
            costUsd += (prompt / 1_000_000) * 1.50 + ((candidates + reasoningTokens) / 1_000_000) * 7.50;
        }
    }
    return {
        costUsd: Number(costUsd.toFixed(4)),
        totalTokens,
    };
}
function buildSeedCooldownKey(artists) {
    if (!artists)
        return "";
    const rawList = Array.isArray(artists)
        ? artists
        : String(artists)
            .split(/::|,/)
            .map((s) => s.trim());
    const normalizedSet = new Set();
    for (const item of rawList) {
        if (!item)
            continue;
        const norm = String(item)
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "");
        if (norm)
            normalizedSet.add(norm);
    }
    if (normalizedSet.size === 0)
        return "";
    return Array.from(normalizedSet).sort().join("+").slice(0, 120);
}
function evaluateCurationRetryGuardState(docData, seedKey, nowMs = Date.now()) {
    if (!docData)
        return { allowed: true };
    const dailyCooldownUntil = Number(docData.dailyCooldownUntilMs) || 0;
    if (dailyCooldownUntil > nowMs) {
        return {
            allowed: false,
            code: "CURATION_DAILY_FAILURE_LIMIT",
            retryAtMs: dailyCooldownUntil,
        };
    }
    const recentIn24h = Array.isArray(docData.recentFailureTimestampsMs)
        ? docData.recentFailureTimestampsMs.filter((ts) => typeof ts === "number" && Number.isFinite(ts) && ts > nowMs - exports.DAILY_FAILURE_WINDOW_MS)
        : [];
    if (recentIn24h.length >= exports.DAILY_FAILURE_THRESHOLD) {
        const oldestInWindow = Math.min(...recentIn24h);
        return {
            allowed: false,
            code: "CURATION_DAILY_FAILURE_LIMIT",
            retryAtMs: oldestInWindow + exports.DAILY_FAILURE_WINDOW_MS,
        };
    }
    if (seedKey && docData.seedFailures && typeof docData.seedFailures === "object") {
        const seedEntry = docData.seedFailures[seedKey];
        const seedCooldownUntil = Number(seedEntry?.cooldownUntilMs) || 0;
        if (seedCooldownUntil > nowMs) {
            return {
                allowed: false,
                code: "CURATION_SEED_COOLDOWN",
                retryAtMs: seedCooldownUntil,
            };
        }
    }
    return { allowed: true };
}
/**
 * 1-read pre-debit retry guard checked in executeCurationPipeline before token settlement or Gemini calls.
 * Exempts caller.isAdmin so Admin can always test/reproduce failing seeds.
 */
async function assertCurationRetryGuard(params) {
    const { caller, seedArtists } = params;
    if (caller.isAdmin || !caller.uid)
        return;
    const nowMs = typeof params.nowMs === "number" ? params.nowMs : Date.now();
    const seedKey = buildSeedCooldownKey(seedArtists);
    const cooldownRef = db.collection("curationCooldowns").doc(caller.uid);
    const snap = await cooldownRef.get();
    if (!snap.exists)
        return;
    const evaluation = evaluateCurationRetryGuardState(snap.data(), seedKey, nowMs);
    if (!evaluation.allowed && evaluation.code) {
        if (evaluation.code === "CURATION_DAILY_FAILURE_LIMIT") {
            throw new https_1.HttpsError("resource-exhausted", "CURATION_DAILY_FAILURE_LIMIT: Several curations have run into issues today. New curations are paused briefly while our team investigates. Please check back in a couple of hours.");
        }
        throw new https_1.HttpsError("resource-exhausted", "CURATION_SEED_COOLDOWN: This artist ran into a snag recently and is on a short cooldown while we look into it. Try a different root artist, or check back in 30 minutes.");
    }
}
/**
 * Records a refunded curation failure against curationCooldowns/{uid} (non-fatal).
 * Trips a 30-minute same-seed cooldown after 2 failures within 2h, and a 2-hour user pause after 4 failures in 24h.
 */
async function recordCurationFailureCooldown(params) {
    const { uid } = params;
    if (!uid || uid === "deleted_account")
        return;
    const nowMs = typeof params.occurredAtMs === "number" ? params.occurredAtMs : Date.now();
    const seedKey = buildSeedCooldownKey(params.seedArtists);
    const cooldownRef = db.collection("curationCooldowns").doc(uid);
    try {
        await db.runTransaction(async (tx) => {
            const snap = await tx.get(cooldownRef);
            const existing = snap.exists ? (snap.data() || {}) : {};
            const prunedRecent = (Array.isArray(existing.recentFailureTimestampsMs) ? existing.recentFailureTimestampsMs : [])
                .filter((ts) => typeof ts === "number" && Number.isFinite(ts) && ts > nowMs - exports.DAILY_FAILURE_WINDOW_MS);
            prunedRecent.push(nowMs);
            const nextDailyCooldownUntilMs = prunedRecent.length >= exports.DAILY_FAILURE_THRESHOLD
                ? Math.max(Number(existing.dailyCooldownUntilMs) || 0, nowMs + exports.DAILY_FAILURE_COOLDOWN_MS)
                : (Number(existing.dailyCooldownUntilMs) || 0) > nowMs
                    ? Number(existing.dailyCooldownUntilMs)
                    : null;
            const nextSeedFailures = {};
            if (existing.seedFailures && typeof existing.seedFailures === "object") {
                for (const [k, entry] of Object.entries(existing.seedFailures)) {
                    if (!entry)
                        continue;
                    const lastAt = Number(entry.lastFailedAtMs) || 0;
                    const coolUntil = Number(entry.cooldownUntilMs) || 0;
                    if (lastAt > nowMs - exports.DAILY_FAILURE_WINDOW_MS || coolUntil > nowMs) {
                        nextSeedFailures[k] = {
                            count: Number(entry.count) || 0,
                            lastFailedAtMs: lastAt,
                            cooldownUntilMs: coolUntil,
                        };
                    }
                }
            }
            if (seedKey) {
                const prev = nextSeedFailures[seedKey];
                const prevWithinWindow = prev && prev.lastFailedAtMs > nowMs - exports.SAME_SEED_FAILURE_WINDOW_MS;
                const nextCount = prevWithinWindow ? prev.count + 1 : 1;
                const nextCooldownUntilMs = nextCount >= exports.SAME_SEED_FAILURE_THRESHOLD
                    ? nowMs + exports.SAME_SEED_COOLDOWN_MS
                    : prev && prev.cooldownUntilMs > nowMs
                        ? prev.cooldownUntilMs
                        : 0;
                nextSeedFailures[seedKey] = {
                    count: nextCount,
                    lastFailedAtMs: nowMs,
                    cooldownUntilMs: nextCooldownUntilMs,
                };
            }
            tx.set(cooldownRef, {
                uid,
                recentFailureTimestampsMs: prunedRecent,
                dailyCooldownUntilMs: nextDailyCooldownUntilMs,
                seedFailures: nextSeedFailures,
                updatedAt: firestore_1.FieldValue.serverTimestamp(),
            }, { merge: false });
        });
    }
    catch (err) {
        console.warn(`[CurationCooldown] Non-fatal failed recording failure cooldown for uid=${uid}:`, err?.message || err);
    }
}
/**
 * Resets a seed combo's failure entry on clean curation completion (non-fatal).
 */
async function clearSeedFailureCooldown(params) {
    const { uid } = params;
    const seedKey = buildSeedCooldownKey(params.seedArtists);
    if (!uid || !seedKey)
        return;
    try {
        const cooldownRef = db.collection("curationCooldowns").doc(uid);
        await cooldownRef.update({
            [`seedFailures.${seedKey}`]: firestore_1.FieldValue.delete(),
            updatedAt: firestore_1.FieldValue.serverTimestamp(),
        });
    }
    catch {
        // Non-fatal (doc or seed key may not exist)
    }
}
/**
 * Writes an idempotent permanent failure + sunk API cost receipt to adminLedger/system/curationFailures/{docId}.
 * Keyed deterministically by curationSessionId (or jobId) so retries or duplicate reaper sweeps never double-count sunk USD.
 */
async function recordCurationFailureAudit(params) {
    const { source, uid, projectId, jobId, curationSessionId, sceneId, tokensRefunded, isFullRefund, reason, errorMessage, } = params;
    if (!uid)
        return null;
    const cleanSunkUsage = mergeApiUsageMaps(params.sunkApiUsage);
    const { costUsd: sunkCostUsd, totalTokens: sunkTotalTokens } = computeApiUsageCostUsd(cleanSunkUsage);
    const rawKey = (curationSessionId || jobId || `${uid}_${Date.now()}`).toString().trim();
    const safeDocId = rawKey.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 120) || `fail_${Date.now()}`;
    let resolvedEmail = typeof params.userEmail === "string" && params.userEmail.trim() ? params.userEmail.trim() : null;
    if (!resolvedEmail) {
        try {
            const userSnap = await db.collection("users").doc(uid).get();
            if (userSnap.exists) {
                const uEmail = userSnap.data()?.email;
                if (typeof uEmail === "string" && uEmail.trim()) {
                    resolvedEmail = uEmail.trim();
                }
            }
        }
        catch {
            // Non-fatal
        }
    }
    const failureRef = db
        .collection("adminLedger")
        .doc("system")
        .collection("curationFailures")
        .doc(safeDocId);
    try {
        await db.runTransaction(async (tx) => {
            const existingSnap = await tx.get(failureRef);
            const existing = existingSnap.exists ? existingSnap.data() || {} : null;
            // Preserve the higher sunk cost / refunded tokens if both worker crash and reaper touch the same session
            const existingCost = Number(existing?.sunkCostUsd) || 0;
            const existingTotalTokens = Number(existing?.sunkTotalTokens) || 0;
            const existingRefunded = Number(existing?.tokensRefunded) || 0;
            const nextRefunded = Math.max(existingRefunded, Math.max(0, Math.floor(Number(tokensRefunded) || 0)));
            const useIncomingUsage = !existing || sunkCostUsd > existingCost || sunkTotalTokens > existingTotalTokens;
            tx.set(failureRef, {
                eventId: safeDocId,
                source: existing?.source || source,
                uid,
                userEmail: resolvedEmail || existing?.userEmail || null,
                projectId: projectId || existing?.projectId || null,
                projectName: params.projectName || existing?.projectName || null,
                seedArtists: params.seedArtists || existing?.seedArtists || null,
                failedArtist: params.failedArtist || existing?.failedArtist || null,
                preservedScenes: params.preservedScenes || existing?.preservedScenes || null,
                technicalDetail: typeof params.technicalDetail === "string" && params.technicalDetail.trim()
                    ? params.technicalDetail.trim().slice(0, 500)
                    : existing?.technicalDetail || null,
                jobId: jobId || existing?.jobId || null,
                curationSessionId: curationSessionId || existing?.curationSessionId || null,
                sceneId: sceneId || existing?.sceneId || null,
                tokensRefunded: nextRefunded,
                isFullRefund: Boolean(existing?.isFullRefund || isFullRefund),
                reason: existing?.reason || reason,
                errorCode: params.errorCode || existing?.errorCode || null,
                errorMessage: errorMessage || existing?.errorMessage || null,
                sunkApiUsage: useIncomingUsage ? cleanSunkUsage : (existing?.sunkApiUsage || {}),
                sunkTotalTokens: useIncomingUsage ? sunkTotalTokens : existingTotalTokens,
                sunkCostUsd: useIncomingUsage ? sunkCostUsd : existingCost,
                occurredAtMs: typeof existing?.occurredAtMs === "number" ? existing.occurredAtMs : Date.now(),
                createdAt: existing?.createdAt || firestore_1.FieldValue.serverTimestamp(),
                updatedAt: firestore_1.FieldValue.serverTimestamp(),
            }, { merge: true });
        });
        if (!params.skipCooldown) {
            await recordCurationFailureCooldown({
                uid,
                seedArtists: params.seedArtists || params.projectName || null,
            });
        }
        return safeDocId;
    }
    catch (err) {
        console.warn(`[AdminLedger] Non-fatal failed to record curationFailure ${safeDocId}:`, err?.message || err);
        return null;
    }
}
async function recoverStaleCurationLock(lockData, options) {
    const { uid, jobId, projectId, curationSessionId } = lockData || {};
    if (!uid)
        return { refunded: false, jobMarkedFailed: false };
    let jobMarkedFailed = false;
    let refunded = false;
    const timeoutMessage = "This Zcene took longer than expected to finish and was stopped automatically. Our team has been alerted so we can look into it.";
    try {
        let jobAlreadyCompleted = false;
        let recoveredSunkApiUsage = {};
        let recoveredSceneId = null;
        let recoveredProjectName = null;
        let recoveredSeedArtists = null;
        let batchHasPaidNonBridgeScene = undefined;
        if (jobId) {
            const jobRef = db.collection("curationJobs").doc(jobId);
            const jobSnap = await jobRef.get();
            if (jobSnap.exists) {
                const jData = jobSnap.data() || {};
                recoveredSunkApiUsage = mergeApiUsageMaps(jData.inputPayload?.foregroundApiUsage, jData.partialApiUsage);
                recoveredSceneId = jData.inputPayload?.targetSceneId || jData.inputPayload?.activeSceneId || null;
                if (typeof jData.inputPayload?.batchHasPaidNonBridgeScene === "boolean") {
                    batchHasPaidNonBridgeScene = jData.inputPayload.batchHasPaidNonBridgeScene;
                }
                recoveredSeedArtists =
                    typeof jData.inputPayload?.artists === "string" && jData.inputPayload.artists.trim()
                        ? jData.inputPayload.artists.trim()
                        : null;
                recoveredProjectName = jData.inputPayload?.projectName || recoveredSeedArtists || null;
                if (jData.status === "completed") {
                    jobAlreadyCompleted = true;
                }
                else if (jData.status !== "failed") {
                    await jobRef.update({
                        status: "failed",
                        errorMessage: timeoutMessage,
                        updatedAt: firestore_1.FieldValue.serverTimestamp(),
                        completedAt: firestore_1.FieldValue.serverTimestamp(),
                        expireAt: firestore_1.Timestamp.fromMillis(Date.now() + 24 * 60 * 60 * 1000),
                    });
                    jobMarkedFailed = true;
                }
            }
        }
        if (!jobAlreadyCompleted) {
            let hasCompletedScenes = false;
            let refundAmountOverride = undefined;
            let projectRef = null;
            if (batchHasPaidNonBridgeScene === undefined && curationSessionId) {
                try {
                    const sessSnap = await db.collection("curationSessions").doc(curationSessionId).get();
                    if (sessSnap.exists) {
                        const sData = sessSnap.data() || {};
                        if (typeof sData.batchHasPaidNonBridgeScene === "boolean") {
                            batchHasPaidNonBridgeScene = sData.batchHasPaidNonBridgeScene;
                        }
                    }
                }
                catch {
                    // Non-fatal fallback
                }
            }
            if (projectId) {
                projectRef = db.collection("users").doc(uid).collection("projects").doc(projectId);
                const projSnap = await projectRef.get();
                if (projSnap.exists) {
                    const pData = projSnap.data() || {};
                    if (typeof pData.name === "string" && pData.name.trim()) {
                        recoveredProjectName = pData.name.trim();
                    }
                    if (!recoveredSceneId && typeof pData.activeSceneId === "string") {
                        recoveredSceneId = pData.activeSceneId;
                    }
                    const scenes = (0, multiSceneUtils_1.parseProjectScenes)(pData.scenes);
                    hasCompletedScenes = scenes.some((s) => (0, multiSceneUtils_1.isSceneCuratedOrCompleted)(s));
                    refundAmountOverride = computeUncompletedScenesRefundCost({
                        scenes,
                        targetSceneId: pData.activeSceneId,
                        batchHasPaidNonBridgeScene,
                    });
                }
            }
            const { costUsd: recoveredSunkCostUsd } = computeApiUsageCostUsd(recoveredSunkApiUsage);
            let refundOutcome = { refundedTokens: 0, isFullRefund: !hasCompletedScenes };
            if (curationSessionId) {
                refundOutcome = refundAmountOverride === 0
                    ? await refundProjectSettlementOnError({
                        uid,
                        projectId: projectId || undefined,
                        curationSessionId,
                        refundAmountOverride: 0,
                        reason: "Stale Curation Timeout Auto-Refund",
                        sunkCostUsd: recoveredSunkCostUsd,
                        sunkApiUsage: recoveredSunkApiUsage,
                    })
                    : await refundProjectSettlementOnError({
                        uid,
                        projectId: projectId || undefined,
                        curationSessionId,
                        includePreFlightCredit: true,
                        reason: "Stale Curation Timeout Auto-Refund",
                        sunkCostUsd: recoveredSunkCostUsd,
                        sunkApiUsage: recoveredSunkApiUsage,
                    });
                refunded = true;
            }
            if (projectRef) {
                await projectRef.set(hasCompletedScenes
                    ? {
                        status: "completed",
                        activeJobId: null,
                        partialError: timeoutMessage,
                        partialErrorRefundedTokens: refundAmountOverride === 0
                            ? 0
                            : refundOutcome.refundedTokens > 0
                                ? refundOutcome.refundedTokens
                                : null,
                        updatedAt: firestore_1.FieldValue.serverTimestamp(),
                    }
                    : {
                        status: "failed",
                        activeJobId: null,
                        errorMessage: timeoutMessage,
                        updatedAt: firestore_1.FieldValue.serverTimestamp(),
                    }, { merge: true });
            }
            await recordCurationFailureAudit({
                source: "stale_reaper",
                uid,
                projectId: projectId || null,
                projectName: recoveredProjectName,
                seedArtists: recoveredSeedArtists || recoveredProjectName,
                jobId: jobId || null,
                curationSessionId: curationSessionId || null,
                sceneId: recoveredSceneId,
                tokensRefunded: refundOutcome.refundedTokens,
                isFullRefund: refundOutcome.isFullRefund,
                reason: "Stale Curation Timeout Auto-Refund",
                errorCode: "STALE_LOCK_TIMEOUT",
                errorMessage: timeoutMessage,
                sunkApiUsage: recoveredSunkApiUsage,
            });
        }
        if (options?.deleteLockIfMatching) {
            await releaseCurationLock(uid, curationSessionId || undefined);
        }
    }
    catch (err) {
        console.error(`[CurationLock] Error recovering stale lock for uid=${uid} session=${curationSessionId}:`, err?.message || err);
    }
    return { refunded, jobMarkedFailed };
}
/**
 * Shared Split-Debit Settlement Helper used by both authorizeDirectHitCallable (Column 1 Direct Hit)
 * and executeCurationPipeline (Column 2 Live Synthesis).
 * Uniformly enforces the 1-at-a-Time per-user curation lock (curationLocks/{uid}) for ALL users including Admin.
 */
async function settleCurationProjectTokens(params) {
    const { caller, totalProjectCost, projectId, txType, description, generationTypeToStamp } = params;
    const shouldAcquireLock = params.acquireLock !== false;
    const sessionId = typeof params.curationSessionId === "string" && params.curationSessionId.trim().length > 0
        ? params.curationSessionId.trim()
        : db.collection("curationSessions").doc().id;
    const userRef = db.collection("users").doc(caller.uid);
    const lockRef = db.collection("curationLocks").doc(caller.uid);
    const sessionRef = db.collection("curationSessions").doc(sessionId);
    const txRef = userRef.collection("tokenTransactions").doc();
    const projectRef = projectId
        ? db.collection("users").doc(caller.uid).collection("projects").doc(projectId)
        : null;
    let staleLockToRecover = null;
    const settlementResult = await db.runTransaction(async (tx) => {
        const [userSnap, sessionSnap, projectSnap, lockSnap] = await Promise.all([
            caller.isAdmin ? Promise.resolve(null) : tx.get(userRef),
            caller.isAdmin ? Promise.resolve(null) : tx.get(sessionRef),
            projectRef ? tx.get(projectRef) : Promise.resolve(null),
            tx.get(lockRef),
        ]);
        const nowMs = Date.now();
        if (lockSnap.exists) {
            const lockData = lockSnap.data() || {};
            const isSameSessionRetry = Boolean(lockData.curationSessionId) && lockData.curationSessionId === sessionId;
            if (!isSameSessionRetry) {
                if (isCurationLockActive(lockData, nowMs)) {
                    throw new https_1.HttpsError("resource-exhausted", "ACTIVE_CURATION_IN_PROGRESS: You already have a Zcene curating. Please wait for it to finish before starting another.");
                }
                // Expired stale lock -> capture for post-transaction recovery & reclaim cleanly
                staleLockToRecover = {
                    uid: caller.uid,
                    jobId: lockData.jobId || null,
                    projectId: lockData.projectId || null,
                    curationSessionId: lockData.curationSessionId || null,
                };
            }
        }
        if (shouldAcquireLock) {
            tx.set(lockRef, {
                uid: caller.uid,
                projectId: projectId || null,
                jobId: null,
                curationSessionId: sessionId,
                status: "active",
                acquiredAt: firestore_1.FieldValue.serverTimestamp(),
                updatedAt: firestore_1.FieldValue.serverTimestamp(),
                expiresAt: firestore_1.Timestamp.fromMillis(nowMs + exports.STALE_LOCK_TTL_MS),
            });
        }
        if (caller.isAdmin) {
            if (projectRef) {
                tx.set(projectRef, {
                    tokensSpent: 0,
                    ...(generationTypeToStamp ? { generationType: generationTypeToStamp } : {}),
                    updatedAt: firestore_1.FieldValue.serverTimestamp(),
                }, { merge: true });
            }
            const effectiveGenType = generationTypeToStamp || (txType === "spend_direct_hit" ? "Direct Hit" : "Root Generation");
            tx.set(txRef, {
                id: txRef.id,
                uid: caller.uid,
                type: txType,
                delta: 0,
                balanceAfter: 0,
                isAdminBypass: true,
                ...(projectId ? { projectId } : {}),
                sceneId: params.targetSceneId || "scene-1",
                curationSessionId: sessionId,
                description: `${description} (Admin 0T Wallet Bypass)`,
                generationType: effectiveGenType,
                ...(params.seedArtist ? { seedArtist: params.seedArtist } : {}),
                costUsd: typeof params.costUsd === "number" ? params.costUsd : (txType === "spend_direct_hit" ? 0.0000 : 0),
                apiUsage: params.apiUsage || {},
                anchorResolution: params.anchorResolution || (txType === "spend_direct_hit" ? { cacheHits: 1, cacheMisses: 0 } : {}),
                createdAt: firestore_1.FieldValue.serverTimestamp(),
            });
            return {
                tokensSpent: 0,
                projectTokensSpent: 0,
                creditablePreFlight: 0,
                settlementCharged: 0,
                tokenBalance: null,
                curationSessionId: sessionId,
            };
        }
        const userData = userSnap && userSnap.exists ? userSnap.data() || {} : {};
        const currentBalance = Math.max(0, Math.floor(Number(userData.tokenBalance) || 0));
        const prevSpent = Math.max(0, Math.floor(Number(userData.lifetimeTokensSpent) || 0));
        const prevProjectTokens = projectSnap?.exists
            ? Math.max(0, Math.floor(Number(projectSnap.data()?.tokensSpent) || 0))
            : 0;
        let preFlightTokensDeducted = 0;
        if (sessionSnap && sessionSnap.exists) {
            const sData = sessionSnap.data() || {};
            if (sData.uid && sData.uid !== caller.uid) {
                throw new https_1.HttpsError("permission-denied", "Curation session belongs to another user.");
            }
            // Idempotency guard if retried for the exact same project
            if (sData.status === "settled" && projectId && sData.projectId === projectId) {
                return {
                    tokensSpent: totalProjectCost,
                    projectTokensSpent: prevProjectTokens || totalProjectCost,
                    creditablePreFlight: Math.min(1, Number(sData.preFlightTokensDeducted) || 0),
                    settlementCharged: Number(sData.settlementTokensDeducted) || 0,
                    tokenBalance: currentBalance,
                    curationSessionId: sessionId,
                };
            }
            if (sData.status && sData.status !== "preflight") {
                throw new https_1.HttpsError("failed-precondition", "Curation session has already been consumed.");
            }
            preFlightTokensDeducted = Math.max(0, Math.floor(Number(sData.preFlightTokensDeducted) || 0));
        }
        const { creditablePreFlight, remainingSettlement } = (0, tokenEconomy_1.computeRemainingSettlementTokens)(totalProjectCost, preFlightTokensDeducted);
        if (currentBalance < remainingSettlement) {
            throw new https_1.HttpsError("failed-precondition", `INSUFFICIENT_TOKENS: Requires ${remainingSettlement} remaining Tokens (${totalProjectCost} total), available ${currentBalance} Tokens.`);
        }
        const newBalance = currentBalance - remainingSettlement;
        const totalActualTokensForProject = totalProjectCost + Math.max(0, preFlightTokensDeducted - creditablePreFlight);
        tx.set(userRef, {
            ...(caller.email ? { email: userData.email || caller.email } : {}),
            tokenBalance: newBalance,
            lifetimeTokensSpent: prevSpent + remainingSettlement,
            updatedAt: firestore_1.FieldValue.serverTimestamp(),
        }, { merge: true });
        tx.set(sessionRef, {
            sessionId,
            uid: caller.uid,
            expectedProjectCost: totalProjectCost,
            preFlightTokensDeducted,
            creditablePreFlightTokens: creditablePreFlight,
            settlementTokensDeducted: remainingSettlement,
            status: "settled",
            ...(typeof params.batchHasPaidNonBridgeScene === "boolean"
                ? { batchHasPaidNonBridgeScene: params.batchHasPaidNonBridgeScene }
                : {}),
            ...(projectId ? { projectId } : {}),
            ...(!sessionSnap?.exists ? { createdAt: firestore_1.FieldValue.serverTimestamp() } : {}),
            updatedAt: firestore_1.FieldValue.serverTimestamp(),
            expireAt: getSessionExpiry(),
        }, { merge: true });
        tx.set(txRef, {
            id: txRef.id,
            uid: caller.uid,
            type: txType,
            delta: -remainingSettlement,
            balanceAfter: newBalance,
            ...(projectId ? { projectId } : {}),
            sceneId: params.targetSceneId || "scene-1",
            curationSessionId: sessionId,
            description: creditablePreFlight > 0
                ? `${description} (${remainingSettlement}T balance after 1T pre-flight)`
                : `${description} (${remainingSettlement}T)`,
            ...(generationTypeToStamp ? { generationType: generationTypeToStamp } : (txType === "spend_direct_hit" ? { generationType: "Direct Hit" } : {})),
            ...(params.seedArtist ? { seedArtist: params.seedArtist } : {}),
            ...(typeof params.costUsd === "number" ? { costUsd: params.costUsd } : (txType === "spend_direct_hit" ? { costUsd: 0.0000 } : {})),
            ...(params.apiUsage ? { apiUsage: params.apiUsage } : (txType === "spend_direct_hit" ? { apiUsage: {} } : {})),
            ...(params.anchorResolution ? { anchorResolution: params.anchorResolution } : (txType === "spend_direct_hit" ? { anchorResolution: { cacheHits: 1, cacheMisses: 0 } } : {})),
            createdAt: firestore_1.FieldValue.serverTimestamp(),
        });
        const finalProjectTokensSpent = prevProjectTokens + totalActualTokensForProject;
        if (projectRef) {
            tx.set(projectRef, {
                tokensSpent: finalProjectTokensSpent,
                ...(generationTypeToStamp ? { generationType: generationTypeToStamp } : {}),
                updatedAt: firestore_1.FieldValue.serverTimestamp(),
            }, { merge: true });
        }
        return {
            tokensSpent: totalActualTokensForProject,
            projectTokensSpent: finalProjectTokensSpent,
            creditablePreFlight,
            settlementCharged: remainingSettlement,
            tokenBalance: newBalance,
            curationSessionId: sessionId,
        };
    });
    if (staleLockToRecover) {
        // Reclaimed an expired stale lock inline -> trigger best-effort async cleanup & refund for the crashed job
        recoverStaleCurationLock(staleLockToRecover, { deleteLockIfMatching: false }).catch((err) => {
            console.warn("[CurationLock] Non-fatal stale lock recovery warning:", err?.message || err);
        });
    }
    return settlementResult;
}
/**
 * Refunds ONLY settlementTokensDeducted (4T/5T/9T/10T) if Column 2 or Column 3 crashes fatally.
 * Preserves the non-refundable 1-Token Pre-Flight Flash Lookup Fee.
 */
async function refundProjectSettlementOnError(params) {
    const { uid, projectId, curationSessionId, refundAmountOverride, includePreFlightCredit = false, reason, sunkCostUsd, sunkApiUsage, } = params;
    if (!uid || !curationSessionId)
        return { refundedTokens: 0, isFullRefund: false };
    const userRef = db.collection("users").doc(uid);
    const sessionRef = db.collection("curationSessions").doc(curationSessionId);
    const txRef = userRef.collection("tokenTransactions").doc();
    const projectRef = projectId
        ? db.collection("users").doc(uid).collection("projects").doc(projectId)
        : null;
    let outcome = { refundedTokens: 0, isFullRefund: false };
    try {
        await db.runTransaction(async (tx) => {
            const [userSnap, sessionSnap, projectSnap] = await Promise.all([
                tx.get(userRef),
                tx.get(sessionRef),
                projectRef ? tx.get(projectRef) : Promise.resolve(null),
            ]);
            if (!sessionSnap.exists)
                return;
            const sData = sessionSnap.data() || {};
            if (sData.uid !== uid || (sData.status !== "settled" && sData.status !== "partially_refunded_settlement"))
                return;
            const fullSettlementAmount = Math.max(0, Math.floor(Number(sData.settlementTokensDeducted) || 0));
            const creditablePreFlight = includePreFlightCredit
                ? Math.min(1, Math.max(0, Math.floor(Number(sData.creditablePreFlightTokens ?? sData.preFlightTokensDeducted) || 0)))
                : 0;
            const fullRefundableCap = fullSettlementAmount + creditablePreFlight;
            const alreadyRefunded = Math.max(0, Math.floor(Number(sData.settlementTokensRefunded) || 0));
            const remainingRefundable = Math.max(0, fullRefundableCap - alreadyRefunded);
            const refundAmount = typeof refundAmountOverride === "number" &&
                Number.isFinite(refundAmountOverride) &&
                refundAmountOverride >= 0
                ? Math.min(remainingRefundable, Math.floor(refundAmountOverride))
                : remainingRefundable;
            if (refundAmount <= 0)
                return;
            const newRefundedTotal = alreadyRefunded + refundAmount;
            const isFullRefund = newRefundedTotal >= fullRefundableCap;
            outcome = { refundedTokens: refundAmount, isFullRefund };
            tx.update(sessionRef, {
                status: isFullRefund ? "refunded_settlement" : "partially_refunded_settlement",
                settlementTokensRefunded: newRefundedTotal,
                updatedAt: firestore_1.FieldValue.serverTimestamp(),
            });
            if (userSnap.exists) {
                const userData = userSnap.data() || {};
                const prevBalance = Math.max(0, Math.floor(Number(userData.tokenBalance) || 0));
                const prevSpent = Math.max(0, Math.floor(Number(userData.lifetimeTokensSpent) || 0));
                const newBalance = prevBalance + refundAmount;
                tx.update(userRef, {
                    tokenBalance: newBalance,
                    lifetimeTokensSpent: Math.max(0, prevSpent - refundAmount),
                    updatedAt: firestore_1.FieldValue.serverTimestamp(),
                });
                const cleanSunkUsage = sunkApiUsage && Object.keys(sunkApiUsage).length > 0 ? sunkApiUsage : undefined;
                const cleanSunkCost = typeof sunkCostUsd === "number" && Number.isFinite(sunkCostUsd) && sunkCostUsd > 0
                    ? Number(sunkCostUsd.toFixed(4))
                    : undefined;
                tx.set(txRef, {
                    id: txRef.id,
                    uid,
                    type: "refund_pipeline_error",
                    delta: refundAmount,
                    balanceAfter: newBalance,
                    ...(projectId ? { projectId } : {}),
                    curationSessionId,
                    ...(cleanSunkCost !== undefined ? { sunkCostUsd: cleanSunkCost } : {}),
                    ...(cleanSunkUsage ? { sunkApiUsage: cleanSunkUsage } : {}),
                    description: `Automatic Refund (${isFullRefund ? "Full" : "Partial"} Synthesis Error${reason ? `: ${reason}` : ""})`,
                    createdAt: firestore_1.FieldValue.serverTimestamp(),
                });
            }
            if (projectRef) {
                const prevProjTokens = projectSnap?.exists
                    ? Math.max(0, Math.floor(Number(projectSnap.data()?.tokensSpent) || 0))
                    : 0;
                const nextProjTokens = Math.max(0, prevProjTokens - refundAmount);
                tx.set(projectRef, {
                    tokensSpent: nextProjTokens,
                    updatedAt: firestore_1.FieldValue.serverTimestamp(),
                }, { merge: true });
            }
        });
    }
    catch (err) {
        console.error(`[TokenWallet] Failed to refund settlement for session ${curationSessionId}:`, err);
    }
    return outcome;
}
/**
 * Column 1 Direct Hit Settlement Callable (Rule 20, Rule 43 & Rule 44).
 * Settles -5 Tokens on pure cached Direct Hits, or -4 Tokens remainder on Post-Validation Cache Intercept hits.
 * When a Direct Hit is added as Scene >= 2 (scenes.length >= 2), optionally queues an 'overarching_only'
 * background curation job at 0 extra user token cost so Overarching Zine + Cross-Scene Bridges synthesize automatically.
 */
exports.authorizeDirectHitCallable = (0, https_1.onCall)({
    timeoutSeconds: 30,
    memory: "256MiB",
    maxInstances: 20,
    cors: exports.ALLOWED_CORS_ORIGINS,
    enforceAppCheck: exports.ENFORCE_APP_CHECK,
}, async (request) => {
    const caller = requireAuthenticatedCaller(request);
    const { projectId, seedArtistId, projectName, curationSessionId, targetSceneId, scenes, detailsCache, triggerOverarchingSynthesis, overarchingHistory, } = request.data || {};
    if (!seedArtistId && !projectName) {
        throw new https_1.HttpsError("invalid-argument", "Missing Direct Hit artist identifier.");
    }
    if (typeof seedArtistId === "string" && seedArtistId.length > 160) {
        throw new https_1.HttpsError("invalid-argument", "seedArtistId exceeds maximum length.");
    }
    if (typeof projectName === "string" && projectName.length > 160) {
        throw new https_1.HttpsError("invalid-argument", "projectName exceeds maximum length.");
    }
    if (detailsCache !== undefined && detailsCache !== null) {
        const serializedDetailsSize = typeof detailsCache === "string"
            ? detailsCache.length
            : JSON.stringify(detailsCache).length;
        if (serializedDetailsSize > 2_000_000) {
            throw new https_1.HttpsError("invalid-argument", "detailsCache exceeds maximum allowed size.");
        }
    }
    const label = (projectName || seedArtistId || "Zcene").toString().trim();
    const cleanProjectId = typeof projectId === "string" && projectId.trim() ? projectId.trim() : undefined;
    const parsedScenes = Array.isArray(scenes)
        ? scenes
        : typeof scenes === "string"
            ? (() => {
                try {
                    return JSON.parse(scenes);
                }
                catch {
                    return [];
                }
            })()
            : [];
    if (parsedScenes.length > 5) {
        throw new https_1.HttpsError("invalid-argument", "Maximum of 5 scenes per project reached.");
    }
    const shouldQueueOverarching = Boolean(cleanProjectId && (triggerOverarchingSynthesis || parsedScenes.length >= 2));
    const settlement = await settleCurationProjectTokens({
        caller,
        curationSessionId,
        totalProjectCost: tokenEconomy_1.TOKEN_PRICING.SINGLE_SEED,
        projectId: cleanProjectId,
        targetSceneId: targetSceneId || "scene-1",
        txType: "spend_direct_hit",
        description: `Zcene Curation: ${label}`,
        generationTypeToStamp: "Direct Hit",
        seedArtist: label,
        costUsd: 0.0000,
        apiUsage: {},
        anchorResolution: { cacheHits: 1, cacheMisses: 0 },
        acquireLock: shouldQueueOverarching,
    });
    // Best-effort server-side global cache hitCount increment (replaces removed client /artists write)
    if (typeof seedArtistId === "string" && seedArtistId.trim()) {
        const normalizedSeedId = seedArtistId
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/['’]/g, "")
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "")
            .slice(0, 128);
        if (normalizedSeedId) {
            try {
                const artistRef = db.collection("artists").doc(normalizedSeedId);
                const artistSnap = await artistRef.get();
                if (artistSnap.exists) {
                    const aData = artistSnap.data() || {};
                    const targetId = typeof aData.redirectTo === "string" && aData.redirectTo.trim()
                        ? aData.redirectTo.trim()
                        : normalizedSeedId;
                    await db.collection("artists").doc(targetId).update({
                        hitCount: firestore_1.FieldValue.increment(1),
                    });
                }
            }
            catch (hitErr) {
                console.warn("[authorizeDirectHitCallable] Non-fatal hitCount increment warning:", hitErr);
            }
        }
    }
    let activeJobId = null;
    if (shouldQueueOverarching && cleanProjectId) {
        try {
            const jobRef = db.collection("curationJobs").doc();
            activeJobId = jobRef.id;
            await jobRef.set({
                status: "pending",
                jobType: "graph_generation",
                userId: caller.uid,
                createdAt: firestore_1.FieldValue.serverTimestamp(),
                updatedAt: firestore_1.FieldValue.serverTimestamp(),
                inputPayload: {
                    mode: "overarching_only",
                    projectId: cleanProjectId,
                    userId: caller.uid,
                    targetSceneId: targetSceneId || `scene-${parsedScenes.length}`,
                    scenes: parsedScenes,
                    detailsCache: detailsCache ? JSON.stringify((0, multiSceneUtils_1.compactDetailsCacheToCanonical)(detailsCache)) : null,
                    artists: String(seedArtistId || label),
                    generationType: "Direct Hit",
                    tokensSpent: settlement.tokensSpent,
                    curationSessionId: settlement.curationSessionId,
                    overarchingHistory: overarchingHistory || null,
                },
            });
            await updateCurationLockJobId(caller.uid, settlement.curationSessionId, activeJobId);
            await db
                .collection("users")
                .doc(caller.uid)
                .collection("projects")
                .doc(cleanProjectId)
                .set({
                status: "curating",
                activeJobId,
                generationType: "Direct Hit",
                updatedAt: firestore_1.FieldValue.serverTimestamp(),
            }, { merge: true });
        }
        catch (jobErr) {
            console.warn("[authorizeDirectHitCallable] Non-fatal error queueing overarching_only job:", jobErr);
            await releaseCurationLock(caller.uid, settlement.curationSessionId);
        }
    }
    return {
        success: true,
        ...settlement,
        ...(activeJobId ? { activeJobId } : {}),
    };
});
/**
 * Deep Connections (3-Message Grounded Consult) Unlock Callable (-3 Tokens).
 * Mints a server-verified deepWebSessions/{sessionId} lease with remainingMessages: 3.
 */
exports.unlockDeepWebSessionCallable = (0, https_1.onCall)({
    timeoutSeconds: 30,
    memory: "256MiB",
    maxInstances: 20,
    cors: exports.ALLOWED_CORS_ORIGINS,
    enforceAppCheck: exports.ENFORCE_APP_CHECK,
}, async (request) => {
    const caller = requireAuthenticatedCaller(request);
    const { projectId, nodeId, nodeName } = request.data || {};
    if (!nodeId || typeof nodeId !== "string") {
        throw new https_1.HttpsError("invalid-argument", "Missing nodeId for Deep Connections session.");
    }
    if (nodeId.length > 160) {
        throw new https_1.HttpsError("invalid-argument", "nodeId exceeds maximum length.");
    }
    if (typeof projectId === "string" && projectId.length > 128) {
        throw new https_1.HttpsError("invalid-argument", "projectId exceeds maximum length.");
    }
    if (typeof nodeName === "string" && nodeName.length > 160) {
        throw new https_1.HttpsError("invalid-argument", "nodeName exceeds maximum length.");
    }
    const cleanProjectId = typeof projectId === "string" && projectId.trim() ? projectId.trim() : null;
    const normalizedNodeKey = nodeId.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "_").slice(0, 64) || "node";
    const scopedProjectKey = (cleanProjectId || "global").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64);
    // V38.4: Account-Wide session pass (across all Zcene projects, zero time expiry)
    const canonicalSessionId = `${caller.uid}_global_deepweb_pass`;
    const legacyProjectSessionId = cleanProjectId ? `${caller.uid}_${scopedProjectKey}_deepweb_pass` : null;
    const legacyNodeSessionId = `${caller.uid}_${scopedProjectKey}_${normalizedNodeKey}`;
    const sessionRef = db.collection("deepWebSessions").doc(canonicalSessionId);
    const legacyProjectSessionRef = legacyProjectSessionId ? db.collection("deepWebSessions").doc(legacyProjectSessionId) : null;
    const legacyNodeSessionRef = db.collection("deepWebSessions").doc(legacyNodeSessionId);
    const displayLabel = (nodeName || nodeId).toString().trim();
    const displayProjectLabel = (request.data?.projectName || cleanProjectId || displayLabel || "Zcene").toString().trim();
    if (caller.isAdmin) {
        await sessionRef.set({
            sessionId: sessionRef.id,
            uid: caller.uid,
            isAdmin: true,
            projectId: cleanProjectId,
            projectName: displayProjectLabel,
            lastNodeId: nodeId,
            lastNodeName: displayLabel,
            remainingMessages: 3,
            createdAt: firestore_1.FieldValue.serverTimestamp(),
            updatedAt: firestore_1.FieldValue.serverTimestamp(),
            expireAt: null,
        });
        return {
            success: true,
            sessionId: sessionRef.id,
            remainingMessages: 3,
            tokenBalance: null,
            resumed: false,
            tokensCharged: 0,
        };
    }
    const cost = tokenEconomy_1.TOKEN_PRICING.DEEP_WEB_CONSULT;
    const userRef = db.collection("users").doc(caller.uid);
    const txRef = userRef.collection("tokenTransactions").doc();
    const projectRef = cleanProjectId
        ? db.collection("users").doc(caller.uid).collection("projects").doc(cleanProjectId)
        : null;
    const result = await db.runTransaction(async (tx) => {
        const [userSnap, projectSnap, existingSessionSnap, legacyProjectSessionSnap, legacyNodeSessionSnap] = await Promise.all([
            tx.get(userRef),
            projectRef ? tx.get(projectRef) : Promise.resolve(null),
            tx.get(sessionRef),
            legacyProjectSessionRef ? tx.get(legacyProjectSessionRef) : Promise.resolve(null),
            tx.get(legacyNodeSessionRef),
        ]);
        const userData = userSnap.exists ? userSnap.data() || {} : {};
        const currentBalance = Math.max(0, Math.floor(Number(userData.tokenBalance) || 0));
        const prevSpent = Math.max(0, Math.floor(Number(userData.lifetimeTokensSpent) || 0));
        // 1. Check existing canonical global pass (valid until remainingMessages <= 0)
        if (existingSessionSnap.exists) {
            const sData = existingSessionSnap.data() || {};
            const existingRemaining = Math.max(0, Math.floor(Number(sData.remainingMessages) || 0));
            if (sData.uid === caller.uid && existingRemaining > 0) {
                tx.set(sessionRef, {
                    lastNodeId: nodeId,
                    lastNodeName: displayLabel,
                    ...(cleanProjectId ? { projectId: cleanProjectId, projectName: displayProjectLabel } : {}),
                    updatedAt: firestore_1.FieldValue.serverTimestamp(),
                }, { merge: true });
                return {
                    sessionId: sessionRef.id,
                    remainingMessages: existingRemaining,
                    tokenBalance: currentBalance,
                    resumed: true,
                    tokensCharged: 0,
                };
            }
        }
        // 2. Check legacy project-wide pass for seamless auto-migration to global pass
        if (legacyProjectSessionSnap && legacyProjectSessionSnap.exists) {
            const lpData = legacyProjectSessionSnap.data() || {};
            const lpRemaining = Math.max(0, Math.floor(Number(lpData.remainingMessages) || 0));
            if (lpData.uid === caller.uid && lpRemaining > 0) {
                tx.set(sessionRef, {
                    sessionId: sessionRef.id,
                    uid: caller.uid,
                    isAdmin: false,
                    projectId: cleanProjectId || lpData.projectId || null,
                    projectName: displayProjectLabel || lpData.projectName || "Zcene",
                    lastNodeId: nodeId,
                    lastNodeName: displayLabel,
                    remainingMessages: lpRemaining,
                    createdAt: lpData.createdAt || firestore_1.FieldValue.serverTimestamp(),
                    updatedAt: firestore_1.FieldValue.serverTimestamp(),
                    expireAt: null,
                });
                if (legacyProjectSessionRef) {
                    tx.delete(legacyProjectSessionRef);
                }
                return {
                    sessionId: sessionRef.id,
                    remainingMessages: lpRemaining,
                    tokenBalance: currentBalance,
                    resumed: true,
                    tokensCharged: 0,
                };
            }
        }
        // 3. Check legacy node-scoped session for seamless auto-migration to global pass
        if (legacyNodeSessionSnap && legacyNodeSessionSnap.exists) {
            const legacyData = legacyNodeSessionSnap.data() || {};
            const legacyRemaining = Math.max(0, Math.floor(Number(legacyData.remainingMessages) || 0));
            if (legacyData.uid === caller.uid && legacyRemaining > 0) {
                tx.set(sessionRef, {
                    sessionId: sessionRef.id,
                    uid: caller.uid,
                    isAdmin: false,
                    projectId: cleanProjectId || legacyData.projectId || null,
                    projectName: displayProjectLabel || legacyData.projectName || "Zcene",
                    lastNodeId: nodeId,
                    lastNodeName: displayLabel,
                    remainingMessages: legacyRemaining,
                    createdAt: legacyData.createdAt || firestore_1.FieldValue.serverTimestamp(),
                    updatedAt: firestore_1.FieldValue.serverTimestamp(),
                    expireAt: null,
                });
                tx.delete(legacyNodeSessionRef);
                return {
                    sessionId: sessionRef.id,
                    remainingMessages: legacyRemaining,
                    tokenBalance: currentBalance,
                    resumed: true,
                    tokensCharged: 0,
                };
            }
        }
        if (currentBalance < cost) {
            throw new https_1.HttpsError("failed-precondition", `INSUFFICIENT_TOKENS: Deep Connections requires ${cost} Tokens, available ${currentBalance} Tokens.`);
        }
        const newBalance = currentBalance - cost;
        tx.set(userRef, {
            ...(caller.email ? { email: userData.email || caller.email } : {}),
            tokenBalance: newBalance,
            lifetimeTokensSpent: prevSpent + cost,
            updatedAt: firestore_1.FieldValue.serverTimestamp(),
        }, { merge: true });
        tx.set(sessionRef, {
            sessionId: sessionRef.id,
            uid: caller.uid,
            isAdmin: false,
            projectId: cleanProjectId,
            projectName: displayProjectLabel,
            lastNodeId: nodeId,
            lastNodeName: displayLabel,
            remainingMessages: 3,
            createdAt: firestore_1.FieldValue.serverTimestamp(),
            updatedAt: firestore_1.FieldValue.serverTimestamp(),
            expireAt: null,
        });
        tx.set(txRef, {
            id: txRef.id,
            uid: caller.uid,
            type: "spend_deep_web",
            delta: -cost,
            balanceAfter: newBalance,
            ...(cleanProjectId ? { projectId: cleanProjectId } : {}),
            description: `Deep Connections (3 Messages): ${displayProjectLabel}`,
            createdAt: firestore_1.FieldValue.serverTimestamp(),
        });
        if (projectRef && projectSnap && projectSnap.exists) {
            const prevProjectSpent = Math.max(0, Math.floor(Number(projectSnap.data()?.tokensSpent) || 0));
            tx.set(projectRef, {
                tokensSpent: prevProjectSpent + cost,
                updatedAt: firestore_1.FieldValue.serverTimestamp(),
            }, { merge: true });
        }
        return {
            sessionId: sessionRef.id,
            remainingMessages: 3,
            tokenBalance: newBalance,
            resumed: false,
            tokensCharged: cost,
        };
    });
    return {
        success: true,
        ...result,
    };
});
//# sourceMappingURL=tokenWallet.js.map