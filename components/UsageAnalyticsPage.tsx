import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { View, COST_PER_AI_CALL, RADIUS_TOKENS, TokenTransaction, StackItem } from '../types';
import { ZceneLogo, StackIcon } from './Icons';
import Header from './Header';
import { db, functions } from '../services/firebase';
import { httpsCallable } from 'firebase/functions';
import { collection, getDocs, doc, getDoc, setDoc, serverTimestamp, query, orderBy, limit, where } from 'firebase/firestore';
import { motion } from 'motion/react';
import { InfoTooltip } from './ui/InfoTooltip';
import { AdminViewToggle } from './ui/AdminViewToggle';
import { SurfaceBorderTokens } from './ui/Primitives';
import { ModalBackdrop, ModalContainer, ModalHeader, ModalBody, ModalFooter, ModalCloseButton, MODAL_TITLE_CLASS } from './ui/Dialog';
import { DATA_TABLE_TOKENS, ResponsiveTableFrame, useCompactTable } from './ui/DataTable';
import { SaveAsPdfButton, PrintMasthead, usePrintDocument } from './ui/PrintSystem';
import { cleanArtistDisplayName } from '../services/artistCacheService';
import {
    TokenTopUpTierId,
    TOKEN_PRICING,
    TOKEN_UNIT_GBP,
    TOKEN_UNIT_USD,
    ADMIN_GRANT_MAX_TOKENS,
    isAdminEmail,
    tokensToGbp,
    tokensToUsd,
    usdToGbp,
    computeBaseProjectTokenCost,
    ZCENE_SUPPORT_EMAIL,
    ZCENE_SUPPORT_MAILTO,
} from '../shared/tokenEconomy';
import { Button, Pill, type PillTone, Callout, ToolbarSearch, LayoutSizes, TypographyTokens } from './ui/Primitives';
import { INPUT_LIMITS } from '../shared/inputLimits';
import { computeBatchScenesTokenCost, isAutoBridgeSceneForPricing } from '../shared/multiSceneUtils';
import { evaluateOnboardingStatus, OnboardingProgress } from '../utils/onboardingStatus';

export const DEFAULT_CUSTOMER_EMAIL = 'simon.lavin1@gmail.com';

export interface JitHealRecord {
    id: string;
    entityId: string;
    rawEntityId: string;
    entityType: 'label' | 'artist';
    displayName: string;
    callerUid: string;
    callerEmail: string;
    projectId?: string | null;
    projectName?: string | null;
    totalTokens: number;
    promptTokens: number;
    candidatesTokens: number;
    costUsd: number;
    timestamp: number;
}

export interface LedgerTransactionRecord {
    id: string;
    uid?: string;
    type: string;
    delta: number;
    balanceAfter?: number | null;
    tierId?: TokenTopUpTierId;
    amountGbp?: number;
    projectId?: string;
    curationSessionId?: string;
    seedArtist?: string;
    generationType?: string;
    costUsd?: number;
    apiUsage?: Record<string, any>;
    sunkCostUsd?: number;
    sunkApiUsage?: Record<string, any>;
    description: string;
    createdAt?: any;
}

export interface CurationFailureRecord {
    id: string;
    source: 'column2_error' | 'column3_worker_error' | 'stale_reaper' | string;
    uid: string;
    userEmail: string | null;
    projectId: string | null;
    projectName: string | null;
    seedArtists?: string | null;
    jobId: string | null;
    curationSessionId: string | null;
    sceneId: string | null;
    tokensRefunded: number;
    isFullRefund: boolean;
    reason: string;
    errorCode?: string | null;
    errorMessage: string | null;
    sunkTotalTokens: number;
    sunkCostUsd: number;
    timestamp: number;
}

export interface UserTelemetry {
    uid?: string;
    email: string;
    projectsCount: number;
    actionTriggers: {
        createCount: number;
        updateCount: number;
    };
    artistSearches: {
        globalCount: number;
        topSearches: { artistName: string; count: number }[];
    };
    cacheEfficiency: {
        liveQueries: number;
        cacheHits: number;
    };
    deepCutsOpened: number;
    onboardingProgress?: OnboardingProgress;
    exactCost: number;
    hasExactCost: boolean;
    preflightLookups?: {
        calls: number;
        costUsd: number;
    };
    deepWebConsults?: {
        calls: number;
        costUsd: number;
    };
    tokenBalance: number;
    lifetimeTokensPurchased: number;
    lifetimeTokensSpent: number;
    projects: ProjectTelemetry[];
    transactions?: LedgerTransactionRecord[];
}

export interface ProjectTelemetry {
    id: string;
    seedArtist: string;
    canonicalSeed?: string;
    generationType: string;
    userFacingScope: string;
    tokensSpent: number;
    hasRecordedTokens: boolean;
    cost: number;
    curationOnlyCost?: number;
    isEstimate: boolean;
    createdAt: number;
    status?: 'active' | 'trashed' | 'deleted' | 'archived' | string;
    isArchived?: boolean;
    isComplexProject?: boolean;
    sceneCount?: number;
    expectedTokenPrice?: number;
    rootSeeds?: string[];
    multiScenePairs?: string[];
}

export interface DeletedAccountTelemetryRecord {
    id: string;
    deletedAtMs: number;
    lifetimeTokensPurchased: number;
    lifetimeTokensSpent: number;
    forfeitedTokenBalance: number;
    totalAiCostUsd: number;
    totalCurations: number;
    directHitCurations: number;
}

export interface TtsSynthesisRecord {
    id: string;
    voiceId: string;
    characterCount: number;
    chunkCount: number;
    byteLength: number;
    costUsd: number;
    isAdmin: boolean;
    audioHashPrefix: string;
    createdAtMs: number;
}

export interface TelemetryAggregateMetrics {
    // Card 1: Token Revenue (Earned)
    customerTokensSpent: number;
    customerEarnedGbp: number;
    customerEarnedUsd: number;
    customerGrossPurchasedTokens: number;
    customerGrossPurchasedGbp: number;
    customerGrossPurchasedUsd: number;
    customerUnspentFloatTokens: number;
    customerUnspentFloatGbp: number;
    customerUnspentFloatUsd: number;
    deletedAccountsCount: number;
    forfeitedTokensFromDeletedAccounts: number;

    // Card 2: Actual AI API Cost
    totalPlatformAiCostUsd: number;
    totalPlatformAiCostGbp: number;
    customerAiCostUsd: number;
    adminAiCostUsd: number;
    jitAiCostUsd: number;
    sunkFailureAiCostUsd: number;
    curationFailuresCount: number;
    ttsSynthesesCount: number;
    ttsTotalCharacters: number;
    ttsCostUsd: number;
    customerTtsCostUsd: number;
    adminTtsCostUsd: number;

    // Card 3: Net Gross Profit & Margin
    customerNetProfitUsd: number;
    customerGrossMarginPct: number | null;
    platformNetProfitUsd: number;
    platformNetMarginPct: number | null;
    avgColdCurationCostUsd: number | null;
    coldCurationCount: number;
    avgColdSceneCostUsd?: number | null;
    coldSceneCount?: number;
    avgColdExpectedTokens?: number | null;

    // Card 4: Cache Hit Efficiency
    totalCurations: number;
    directHitCurations: number;
    directHitRatePct: number;
    estimatedDirectHitSavingsUsd: number;

    // Row 2: Product & Discovery Mix KPIs (non-Admin customers only)
    customerCurationsCount: number;
    customerMultiSceneCount: number;
    customerComplexCount: number;
    customerDirectHitCount: number;
    customerSingleRootCount: number;
    customerAdvancedModeCount: number;
    customerAdvancedAdoptionPct: number | null;

    customerActiveAuthorsCount: number;
    customerReturningAuthorsCount: number;
    customerGraduatedAuthorsCount: number;
    customerGraduationRatePct: number | null;
    customerAvgZcenesPerAuthor: number | null;

    customerTotalProjectsCount: number;
    customerDeepCutsOpened: number;
    customerAvgDeepCutsPerZcene: number | null;
    customerDeepWebConsults: number;
    customerClonedSharesCount: number;

    customerTopRootSeeds: Array<{ name: string; count: number }>;
    customerRepeatMultiScenePairsCount: number;
    customerTopRepeatPair: { label: string; count: number } | null;

    customerTotalAuthorsCount?: number;
    customerWalkthroughCompleteCount?: number;
}

export type ActivityFilterCategory = 'all' | 'curations' | 'deep_connections' | 'topups_refunds';
export type LedgerTabId = 'activity' | 'stack_archive';

export interface AuthorStackCounts {
    activeCount: number;
    archivedCount: number;
    isLoading?: boolean;
}

export interface AuthorStackCacheEntry {
    items: StackItem[];
    activeCount: number;
    archivedCount: number;
}

export const ACTIVITY_PAGE_SIZE = 10;
export const ARCHIVE_PAGE_SIZE = 20;
export const ADMIN_LOG_PAGE_SIZE = 10;

export const partitionStackItems = (items: StackItem[] = []): { active: StackItem[]; archived: StackItem[] } => {
    const active: StackItem[] = [];
    const archived: StackItem[] = [];
    items.forEach((item) => {
        if (item.status === 'archived') {
            archived.push(item);
        } else {
            active.push(item);
        }
    });
    return { active, archived };
};

export const filterAndSortArchivedStack = (items: StackItem[] = [], query: string = ''): StackItem[] => {
    const q = query.trim().toLowerCase();
    const filtered = q
        ? items.filter((item) => {
              const display = (item.displayName || cleanArtistDisplayName(item.id) || '').toLowerCase();
              const via = (item.discoveredVia || '').toLowerCase();
              const type = (item.type || '').toLowerCase();
              return display.includes(q) || via.includes(q) || type.includes(q);
          })
        : [...items];

    return filtered.sort((a, b) => {
        const aTime = extractTimestampMs(a.archivedAt) || extractTimestampMs(a.dateSaved);
        const bTime = extractTimestampMs(b.archivedAt) || extractTimestampMs(b.dateSaved);
        return bTime - aTime;
    });
};

export interface UnifiedActivityRow {
    id: string;
    timestampMs: number;
    createdAt: any;
    txType: string;
    filterCategory: Exclude<ActivityFilterCategory, 'all'>;
    title: string;
    subtitle?: string;
    rawDescription: string;
    isCurationRow: boolean;
    projectStatus?: 'active' | 'trashed' | 'deleted' | 'archived' | string;
    userFacingScope?: string;
    generationType?: string;
    categoryBadge: { label: string; tone: PillTone };
    delta: number;
    totalProjectTokens?: number;
    balanceAfter: number | null;
    isSyntheticFallback: boolean;
    isAdminBypass: boolean;
    aiCostUsd: number | null;
    isCostEstimate: boolean;
    netMarginUsd: number | null;
    netMarginPct: number | null;
}

const extractTimestampMs = (rawTime: any): number => {
    if (!rawTime) return 0;
    if (typeof rawTime?.toMillis === 'function') return rawTime.toMillis();
    if (typeof rawTime?.toDate === 'function') return rawTime.toDate().getTime();
    if (typeof rawTime?.seconds === 'number') return rawTime.seconds * 1000;
    if (rawTime instanceof Date) return rawTime.getTime();
    if (typeof rawTime === 'number') return rawTime;
    return 0;
};

const computeApiUsageCostUsd = (apiUsage?: Record<string, any> | null): number => {
    if (!apiUsage || typeof apiUsage !== 'object') return 0;
    let sum = 0;
    for (const [model, usage] of Object.entries(apiUsage)) {
        if (!usage || typeof usage !== 'object') continue;
        const u = usage as any;
        const prompt = Number(u.prompt) || 0;
        const candidates = Number(u.candidates) || 0;
        const total = Number(u.total) || (prompt + candidates);
        const reasoningTokens = Math.max(0, total - (prompt + candidates));
        if (model.includes('gemini-3.1-pro') || model.includes('gemini-1.5-pro')) {
            if (prompt > 128000) {
                sum += (prompt / 1_000_000) * 7.00 + ((candidates + reasoningTokens) / 1_000_000) * 21.00;
            } else {
                sum += (prompt / 1_000_000) * 3.50 + ((candidates + reasoningTokens) / 1_000_000) * 10.50;
            }
        } else {
            sum += (prompt / 1_000_000) * 1.50 + ((candidates + reasoningTokens) / 1_000_000) * 7.50;
        }
    }
    return sum;
};

const roundUsd4 = (val: number): number => {
    if (!Number.isFinite(val)) return 0;
    const sign = val < 0 ? -1 : 1;
    return sign * (Math.round((Math.abs(val) + 1e-12) * 10000) / 10000);
};

const formatUsd4 = (val: number): string => roundUsd4(val).toFixed(4);

const formatSignedUsd = (val: number, decimals = 2): string => {
    const absStr = Math.abs(val).toFixed(decimals);
    if (Math.abs(val) < 0.00005) return `$${(0).toFixed(decimals)}`;
    return val > 0 ? `+$${absStr}` : `-$${absStr}`;
};

const formatSignedPct = (val: number, decimals = 1): string => {
    const absStr = Math.abs(val).toFixed(decimals);
    if (Math.abs(val) < 0.05) return `0.0%`;
    return val > 0 ? `+${absStr}%` : `-${absStr}%`;
};

export const formatTxTimestamp = (createdAt: any): string => {
    if (!createdAt) return 'Just now';
    const ms = extractTimestampMs(createdAt) || Date.now();
    const d = new Date(ms);
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) + ', ' +
        d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
};

const formatTxTypeBadge = (type: string): { label: string; tone: PillTone } => {
    switch (type) {
        case 'topup_simulated':
        case 'top_up_simulated':
            return { label: 'Top-Up', tone: 'success' };
        case 'admin_grant':
            return { label: 'Admin Grant', tone: 'success' };
        case 'refund':
        case 'admin_refund':
        case 'refund_pipeline_error':
        case 'refund_error':
            return { label: 'Auto-Refund', tone: 'success' };
        case 'spend_preflight_lookup':
        case 'spend_preflight':
        case 'spend_escape_hatch':
            return { label: 'Artist Lookup', tone: 'warning' };
        case 'spend_deep_web':
            return { label: 'Deep Web Q&A', tone: 'neutral' };
        case 'clone_saved':
            return { label: 'Shared Clone', tone: 'success' };
        case 'spend_direct_hit':
        case 'spend_live_synthesis':
        default:
            return { label: 'Zcene Curation', tone: 'primary' };
    }
};

const renderProjectStatusBadge = (
    status?: string,
    maskPurgedAsArchived = false
): React.ReactNode => {
    if (!status) return null;
    if (status === 'trashed') {
        return (
            <Pill size="xs" variant="outlined" tone="warning" className="shrink-0">
                TRASHED
            </Pill>
        );
    }
    if (status === 'deleted' && !maskPurgedAsArchived) {
        return (
            <Pill size="xs" variant="outlined" tone="danger" className="shrink-0">
                PURGED
            </Pill>
        );
    }
    if (status === 'archived' || (status === 'deleted' && maskPurgedAsArchived)) {
        return (
            <Pill size="xs" variant="outlined" tone="neutral" className="shrink-0">
                ARCHIVED
            </Pill>
        );
    }
    return (
        <Pill size="xs" variant="outlined" tone="success" className="shrink-0">
            ACTIVE
        </Pill>
    );
};

export const computeAggregateMetrics = (
    ledgerData: UserTelemetry[],
    jitHeals: JitHealRecord[] = [],
    curationFailures: CurationFailureRecord[] = [],
    deletedAccountTelemetry: DeletedAccountTelemetryRecord[] = [],
    ttsSyntheses: TtsSynthesisRecord[] = []
): TelemetryAggregateMetrics => {
    let customerTokensSpent = 0;
    let customerGrossPurchasedTokens = 0;
    let customerUnspentFloatTokens = 0;
    let customerAiCostUsd = 0;
    let adminAiCostUsd = 0;

    let totalCurations = 0;
    let directHitCurations = 0;
    let coldCurationCostSum = 0;
    let coldCurationCount = 0;
    let coldSceneCount = 0;
    let coldExpectedTokensSum = 0;

    // Row 2: Non-Admin customer product & discovery mix accumulators
    let customerCurationsCount = 0;
    let customerMultiSceneCount = 0;
    let customerComplexCount = 0;
    let customerDirectHitCount = 0;
    let customerSingleRootCount = 0;
    let customerActiveAuthorsCount = 0;
    let customerReturningAuthorsCount = 0;
    let customerGraduatedAuthorsCount = 0;
    let customerTotalProjectsCount = 0;
    let customerDeepCutsOpened = 0;
    let customerDeepWebConsults = 0;
    let customerClonedSharesCount = 0;
    let customerTotalAuthorsCount = 0;
    let customerWalkthroughCompleteCount = 0;
    const customerSeedCounts = new Map<string, { name: string; count: number }>();
    const customerPairCounts = new Map<string, { label: string; count: number }>();

    ledgerData.forEach((u) => {
        const isCustomer = !isAdminEmail(u.email);
        const userAiCost = u.hasExactCost ? u.exactCost : (u.cacheEfficiency.liveQueries * COST_PER_AI_CALL);
        if (!isCustomer) {
            adminAiCostUsd += userAiCost;
        } else {
            customerTokensSpent += Math.max(0, Number(u.lifetimeTokensSpent) || 0);
            customerGrossPurchasedTokens += Math.max(0, Number(u.lifetimeTokensPurchased) || 0);
            customerUnspentFloatTokens += Math.max(0, Number(u.tokenBalance) || 0);
            customerAiCostUsd += userAiCost;
            customerDeepCutsOpened += Math.max(0, Number(u.deepCutsOpened) || 0);
            customerDeepWebConsults += Math.max(0, Number(u.deepWebConsults?.calls) || 0);
            customerTotalAuthorsCount += 1;
            if (evaluateOnboardingStatus(u.onboardingProgress).everCompleted) {
                customerWalkthroughCompleteCount += 1;
            }
        }

        let userCustomerCurations = 0;
        let userHasMultiScene = false;

        (u.projects || []).forEach((proj) => {
            if (proj.generationType === 'Clone') {
                if (isCustomer) {
                    customerClonedSharesCount += 1;
                    customerTotalProjectsCount += 1;
                }
                return;
            }
            totalCurations += 1;
            if (proj.generationType === 'Direct Hit') {
                directHitCurations += 1;
            } else {
                const pureCurationCost = typeof proj.curationOnlyCost === 'number' ? proj.curationOnlyCost : proj.cost;
                if (!proj.isEstimate && pureCurationCost > 0) {
                    coldCurationCostSum += pureCurationCost;
                    coldCurationCount += 1;
                    const projSceneCount =
                        typeof proj.sceneCount === 'number' && Number.isFinite(proj.sceneCount) && proj.sceneCount > 0
                            ? Math.floor(proj.sceneCount)
                            : 1;
                    coldSceneCount += projSceneCount;
                    const projExpectedTokens =
                        typeof proj.expectedTokenPrice === 'number' && Number.isFinite(proj.expectedTokenPrice) && proj.expectedTokenPrice > 0
                            ? proj.expectedTokenPrice
                            : (proj.tokensSpent > 0
                                ? proj.tokensSpent
                                : (proj.isComplexProject ? TOKEN_PRICING.COMPLEX_QUERY : TOKEN_PRICING.SINGLE_SEED));
                    coldExpectedTokensSum += projExpectedTokens;
                }
            }

            if (isCustomer) {
                customerTotalProjectsCount += 1;
                customerCurationsCount += 1;
                userCustomerCurations += 1;

                const projSceneCount =
                    typeof proj.sceneCount === 'number' && Number.isFinite(proj.sceneCount) && proj.sceneCount > 0
                        ? Math.floor(proj.sceneCount)
                        : 1;
                const isComplex = Boolean(
                    proj.isComplexProject ||
                    proj.generationType === 'Complex Generation' ||
                    proj.generationType === 'Filtered Live Synthesis'
                );

                if (projSceneCount >= 2) {
                    customerMultiSceneCount += 1;
                    userHasMultiScene = true;
                } else if (isComplex) {
                    customerComplexCount += 1;
                } else if (proj.generationType === 'Direct Hit') {
                    customerDirectHitCount += 1;
                } else {
                    customerSingleRootCount += 1;
                }

                const rawProjSeeds = Array.isArray(proj.rootSeeds) && proj.rootSeeds.length > 0
                    ? proj.rootSeeds
                    : [proj.canonicalSeed || proj.seedArtist].filter(Boolean);
                const seenProjSeeds = new Set<string>();
                rawProjSeeds.forEach((rawSeed) => {
                    const cleanName = cleanArtistDisplayName(String(rawSeed || '').trim());
                    const key = cleanName.toLowerCase();
                    if (!cleanName || key === 'unknown' || key === 'archived curation' || seenProjSeeds.has(key)) {
                        return;
                    }
                    seenProjSeeds.add(key);
                    const existing = customerSeedCounts.get(key);
                    if (existing) {
                        existing.count += 1;
                    } else {
                        customerSeedCounts.set(key, { name: cleanName, count: 1 });
                    }
                });

                const rawProjPairs = Array.isArray(proj.multiScenePairs) ? proj.multiScenePairs : [];
                const seenProjPairs = new Set<string>();
                rawProjPairs.forEach((rawPair) => {
                    const cleanPair = String(rawPair || '').trim();
                    const key = cleanPair.toLowerCase();
                    if (!cleanPair || seenProjPairs.has(key)) return;
                    seenProjPairs.add(key);
                    const existing = customerPairCounts.get(key);
                    if (existing) {
                        existing.count += 1;
                    } else {
                        customerPairCounts.set(key, { label: cleanPair, count: 1 });
                    }
                });
            }
        });

        if (isCustomer) {
            if (userCustomerCurations >= 1) {
                customerActiveAuthorsCount += 1;
            }
            if (userCustomerCurations >= 2) {
                customerReturningAuthorsCount += 1;
                if (userHasMultiScene) {
                    customerGraduatedAuthorsCount += 1;
                }
            }
        }
    });

    // Fold anonymised zero-PII deleted-account billing telemetry into lifetime customer P&L
    // (forfeitedTokenBalance is intentionally excluded from active unspent wallet float)
    let forfeitedTokensFromDeletedAccounts = 0;
    const deletedAccountsCount = deletedAccountTelemetry.length;
    deletedAccountTelemetry.forEach((rec) => {
        customerTokensSpent += Math.max(0, Number(rec.lifetimeTokensSpent) || 0);
        customerGrossPurchasedTokens += Math.max(0, Number(rec.lifetimeTokensPurchased) || 0);
        customerAiCostUsd += Math.max(0, Number(rec.totalAiCostUsd) || 0);
        totalCurations += Math.max(0, Number(rec.totalCurations) || 0);
        directHitCurations += Math.max(0, Number(rec.directHitCurations) || 0);
        forfeitedTokensFromDeletedAccounts += Math.max(0, Number(rec.forfeitedTokenBalance) || 0);
    });

    const jitAiCostUsd = jitHeals.reduce((sum, h) => sum + (Number(h.costUsd) || 0), 0);
    const sunkFailureAiCostUsd = curationFailures.reduce((sum, f) => sum + (Number(f.sunkCostUsd) || 0), 0);
    const curationFailuresCount = curationFailures.length;
    const ttsSynthesesCount = ttsSyntheses.length;
    let ttsTotalCharacters = 0;
    let ttsCostUsd = 0;
    let customerTtsCostUsd = 0;
    let adminTtsCostUsd = 0;
    ttsSyntheses.forEach((rec) => {
        const chars = Math.max(0, Number(rec.characterCount) || 0);
        const rawCost = Math.max(0, Number(rec.costUsd) || 0);
        ttsTotalCharacters += chars;
        ttsCostUsd += rawCost;
        if (rec.isAdmin) {
            adminTtsCostUsd += rawCost;
        } else {
            customerTtsCostUsd += rawCost;
        }
    });
    const totalPlatformAiCostUsd = roundUsd4(
        roundUsd4(customerAiCostUsd) +
        roundUsd4(adminAiCostUsd) +
        roundUsd4(jitAiCostUsd) +
        roundUsd4(sunkFailureAiCostUsd) +
        roundUsd4(ttsCostUsd)
    );
    const totalPlatformAiCostGbp = usdToGbp(totalPlatformAiCostUsd);

    const customerEarnedGbp = tokensToGbp(customerTokensSpent);
    const customerEarnedUsd = tokensToUsd(customerTokensSpent);
    const customerGrossPurchasedGbp = tokensToGbp(customerGrossPurchasedTokens);
    const customerGrossPurchasedUsd = tokensToUsd(customerGrossPurchasedTokens);
    const customerUnspentFloatGbp = tokensToGbp(customerUnspentFloatTokens);
    const customerUnspentFloatUsd = tokensToUsd(customerUnspentFloatTokens);

    const customerNetProfitUsd = customerEarnedUsd - (customerAiCostUsd + customerTtsCostUsd);
    const customerGrossMarginPct = customerEarnedUsd > 0
        ? (customerNetProfitUsd / customerEarnedUsd) * 100
        : null;

    const platformNetProfitUsd = customerEarnedUsd - totalPlatformAiCostUsd;
    const platformNetMarginPct = customerEarnedUsd > 0
        ? (platformNetProfitUsd / customerEarnedUsd) * 100
        : null;

    const avgColdCurationCostUsd = coldCurationCount > 0
        ? coldCurationCostSum / coldCurationCount
        : null;

    const avgColdSceneCostUsd = coldSceneCount > 0
        ? coldCurationCostSum / coldSceneCount
        : null;

    const avgColdExpectedTokens = coldCurationCount > 0
        ? coldExpectedTokensSum / coldCurationCount
        : null;

    const directHitRatePct = totalCurations > 0
        ? (directHitCurations / totalCurations) * 100
        : 0;

    const estimatedDirectHitSavingsUsd = avgColdSceneCostUsd !== null
        ? directHitCurations * avgColdSceneCostUsd
        : 0;

    const customerAdvancedModeCount = customerMultiSceneCount + customerComplexCount;
    const customerAdvancedAdoptionPct = customerCurationsCount > 0
        ? (customerAdvancedModeCount / customerCurationsCount) * 100
        : null;
    const customerGraduationRatePct = customerReturningAuthorsCount > 0
        ? (customerGraduatedAuthorsCount / customerReturningAuthorsCount) * 100
        : null;
    const customerAvgZcenesPerAuthor = customerActiveAuthorsCount > 0
        ? customerCurationsCount / customerActiveAuthorsCount
        : null;
    const customerAvgDeepCutsPerZcene = customerTotalProjectsCount > 0
        ? customerDeepCutsOpened / customerTotalProjectsCount
        : null;

    const customerTopRootSeeds = Array.from(customerSeedCounts.values())
        .sort((a, b) => (b.count - a.count) || a.name.localeCompare(b.name))
        .slice(0, 3);

    const repeatPairs = Array.from(customerPairCounts.values())
        .filter((p) => p.count >= 2)
        .sort((a, b) => (b.count - a.count) || a.label.localeCompare(b.label));
    const customerRepeatMultiScenePairsCount = repeatPairs.length;
    const customerTopRepeatPair = repeatPairs.length > 0 ? repeatPairs[0] : null;

    return {
        customerTokensSpent,
        customerEarnedGbp,
        customerEarnedUsd,
        customerGrossPurchasedTokens,
        customerGrossPurchasedGbp,
        customerGrossPurchasedUsd,
        customerUnspentFloatTokens,
        customerUnspentFloatGbp,
        customerUnspentFloatUsd,
        deletedAccountsCount,
        forfeitedTokensFromDeletedAccounts,
        totalPlatformAiCostUsd,
        totalPlatformAiCostGbp,
        customerAiCostUsd,
        adminAiCostUsd,
        jitAiCostUsd,
        sunkFailureAiCostUsd,
        curationFailuresCount,
        ttsSynthesesCount,
        ttsTotalCharacters,
        ttsCostUsd,
        customerTtsCostUsd,
        adminTtsCostUsd,
        customerNetProfitUsd,
        customerGrossMarginPct,
        platformNetProfitUsd,
        platformNetMarginPct,
        avgColdCurationCostUsd,
        coldCurationCount,
        avgColdSceneCostUsd,
        coldSceneCount,
        avgColdExpectedTokens,
        totalCurations,
        directHitCurations,
        directHitRatePct,
        estimatedDirectHitSavingsUsd,
        customerCurationsCount,
        customerMultiSceneCount,
        customerComplexCount,
        customerDirectHitCount,
        customerSingleRootCount,
        customerAdvancedModeCount,
        customerAdvancedAdoptionPct,
        customerActiveAuthorsCount,
        customerReturningAuthorsCount,
        customerGraduatedAuthorsCount,
        customerGraduationRatePct,
        customerAvgZcenesPerAuthor,
        customerTotalProjectsCount,
        customerDeepCutsOpened,
        customerAvgDeepCutsPerZcene,
        customerDeepWebConsults,
        customerClonedSharesCount,
        customerTopRootSeeds,
        customerRepeatMultiScenePairsCount,
        customerTopRepeatPair,
        customerTotalAuthorsCount,
        customerWalkthroughCompleteCount,
    };
};

export const cleanReceiptSeedLabel = (raw?: string | null): string => {
    if (!raw || typeof raw !== 'string') return '';
    const trimmed = raw.trim();
    if (!trimmed) return '';

    // Legacy multi-scene batch receipts joined per-scene seeds without deduplication
    // (e.g. "Radiohead & Radiohead, Madball & Madball"). Only rewrite when duplicate
    // root names are detected across delimiters so legitimate band names containing
    // "&" or "," (e.g. "Simon & Garfunkel", "Earth, Wind & Fire") remain untouched.
    const parts = trimmed.split(/\s+(?:&|\+)\s+|::|,\s+/).map((p) => p.trim()).filter(Boolean);
    if (parts.length > 1) {
        const seen = new Set<string>();
        const unique: string[] = [];
        for (const part of parts) {
            const cleanedPart = cleanArtistDisplayName(part);
            if (!cleanedPart) continue;
            const key = cleanedPart.toLowerCase();
            if (!seen.has(key)) {
                seen.add(key);
                unique.push(cleanedPart);
            }
        }
        if (unique.length > 0 && unique.length < parts.length) {
            return unique.join(' + ');
        }
    }

    return cleanArtistDisplayName(trimmed);
};

export const buildUnifiedActivityRows = (
    userTelemetry: UserTelemetry | null | undefined,
    overrideTransactions?: Array<TokenTransaction | LedgerTransactionRecord>
): UnifiedActivityRow[] => {
    if (!userTelemetry && (!overrideTransactions || overrideTransactions.length === 0)) {
        return [];
    }

    const projects = userTelemetry?.projects || [];
    const rawTxs: LedgerTransactionRecord[] = (overrideTransactions ?? userTelemetry?.transactions ?? []) as LedgerTransactionRecord[];
    const authorIsAdmin = isAdminEmail(userTelemetry?.email);

    const projectsById = new Map<string, ProjectTelemetry>();
    projects.forEach((p) => projectsById.set(p.id, p));
    const matchedProjectIds = new Set<string>();

    const perPreflightLookupCost =
        (userTelemetry?.preflightLookups?.calls ?? 0) > 0
            ? (userTelemetry!.preflightLookups!.costUsd / userTelemetry!.preflightLookups!.calls)
            : null;

    // Count net non-refunded Deep Web Q&A unlocks to apportion user-level deepWebApiUsage cleanly when tx.costUsd isn't stamped
    const deepWebUnlockCount = rawTxs.filter((t) => t.type === 'spend_deep_web').length;
    const deepWebRefundCount = rawTxs.filter((t) => {
        if (t.type !== 'refund' && t.type !== 'admin_refund' && t.type !== 'refund_error') return false;
        if (typeof t.description !== 'string') return false;
        const descLower = t.description.toLowerCase();
        return (
            descLower.includes('deep connections') ||
            descLower.includes('deep web') ||
            descLower.includes('q&a')
        );
    }).length;
    const netDeepWebPasses = Math.max(0, deepWebUnlockCount - deepWebRefundCount);
    const apportionedDeepWebPassCost =
        netDeepWebPasses > 0 && (userTelemetry?.deepWebConsults?.costUsd ?? 0) > 0
            ? (userTelemetry!.deepWebConsults!.costUsd / netDeepWebPasses)
            : 0;
    let remainingRefundedDeepWebLocks = deepWebRefundCount;

    const rows: UnifiedActivityRow[] = [];

    rawTxs.forEach((tx, index) => {
        const txId = tx.id || `tx_${index}`;
        const tsMs = extractTimestampMs(tx.createdAt);
        const delta = Number(tx.delta) || 0;
        const rawDescription = tx.description || 'Token Activity';
        const txType = tx.type || 'spend_live_synthesis';

        const isCurationTx =
            txType === 'spend_live_synthesis' ||
            txType === 'spend_direct_hit' ||
            (typeof rawDescription === 'string' &&
                (rawDescription.toLowerCase().includes('zcene curation') ||
                    rawDescription.toLowerCase().includes('zcene synthesis')));

        const isPreflightTx =
            txType === 'spend_preflight_lookup' ||
            txType === 'spend_preflight' ||
            txType === 'spend_escape_hatch';

        const isDeepWebTx = txType === 'spend_deep_web';

        const isTopUpOrRefundTx =
            txType === 'topup_simulated' ||
            txType === 'top_up_simulated' ||
            txType === 'admin_grant' ||
            txType === 'refund' ||
            txType === 'admin_refund' ||
            txType === 'refund_pipeline_error' ||
            txType === 'refund_error' ||
            delta > 0;

        if (isCurationTx) {
            let matchedProj: ProjectTelemetry | undefined;

            // 1. Primary Join: Exact projectId or reconstituted synthetic archived_{tx.id}
            if (tx.projectId && projectsById.has(tx.projectId)) {
                matchedProj = projectsById.get(tx.projectId);
            } else if (projectsById.has(`archived_${txId}`)) {
                matchedProj = projectsById.get(`archived_${txId}`);
            }

            // Extract clean seed from tx
            let rawSeed = tx.seedArtist || '';
            if (!rawSeed && typeof rawDescription === 'string') {
                rawSeed = rawDescription
                    .replace(/^Zcene\s+(?:Curation|Synthesis):\s*/i, '')
                    .replace(/\s*\((?:\d+T.*?|Admin\s+0T\s+Wallet\s+Bypass)\)$/i, '')
                    .trim();
            }
            const cleanSeed = cleanReceiptSeedLabel(rawSeed || 'Archived Curation');
            const cleanSeedLower = cleanSeed.toLowerCase();

            // 2. Secondary Join: Chronological normalized seed match for pre-V41 curations lacking tx.projectId
            if (!matchedProj && cleanSeedLower && cleanSeedLower !== 'archived curation') {
                const candidates = projects.filter((p) => {
                    if (matchedProjectIds.has(p.id)) return false;
                    const pCanonical = (p.canonicalSeed || cleanArtistDisplayName(p.seedArtist)).toLowerCase();
                    const pDisplay = cleanArtistDisplayName(p.seedArtist).toLowerCase();
                    return pCanonical === cleanSeedLower || pDisplay === cleanSeedLower || pDisplay.startsWith(cleanSeedLower + ' (');
                });
                if (candidates.length > 0) {
                    candidates.sort((a, b) => Math.abs((a.createdAt || 0) - tsMs) - Math.abs((b.createdAt || 0) - tsMs));
                    matchedProj = candidates[0];
                }
            }

            if (matchedProj) {
                matchedProjectIds.add(matchedProj.id);
            }

            const hasPreFlightCredit = /after\s+1t\s+pre-flight/i.test(rawDescription) || Math.abs(delta) === 4 || Math.abs(delta) === 9;
            const txSceneTokens = (Math.abs(delta) === 4 || Math.abs(delta) === 9 || /after\s+1t\s+pre-flight/i.test(rawDescription))
                ? Math.abs(delta) + 1
                : Math.abs(delta);

            const totalProjectTokens = Math.abs(delta) > 0
                ? txSceneTokens
                : (matchedProj?.tokensSpent ?? 0);

            const resolvedStatus = matchedProj?.status || 'archived';
            const txDeterminedScope = Math.abs(delta) > 0
                ? (txSceneTokens >= TOKEN_PRICING.COMPLEX_QUERY ? 'Multi-Root Zcene' : 'Single-Root Zcene')
                : undefined;

            const resolvedScope =
                (Math.abs(delta) > 0 && !matchedProj?.isComplexProject)
                    ? (txSceneTokens >= TOKEN_PRICING.COMPLEX_QUERY ? 'Multi-Root Zcene' : 'Single-Root Zcene')
                    : (txDeterminedScope || matchedProj?.userFacingScope || (totalProjectTokens >= TOKEN_PRICING.COMPLEX_QUERY ? 'Multi-Root Zcene' : 'Single-Root Zcene'));
            const resolvedGenType =
                tx.generationType ||
                matchedProj?.generationType ||
                (txType === 'spend_direct_hit' ? 'Direct Hit' : 'Root Generation');

            const displayTitle = (tx.seedArtist ? cleanReceiptSeedLabel(tx.seedArtist) : '') || matchedProj?.seedArtist || cleanSeed;
            const splitDebitNote = hasPreFlightCredit
                ? `${Math.abs(delta)}T remaining after 1T lookup`
                : undefined;

            let aiCostUsd: number | null = null;
            let isCostEstimate = false;
            if (typeof tx.costUsd === 'number') {
                aiCostUsd = tx.costUsd;
            } else if (tx.apiUsage && Object.keys(tx.apiUsage).length > 0) {
                aiCostUsd = computeApiUsageCostUsd(tx.apiUsage);
            } else if (matchedProj) {
                aiCostUsd = typeof matchedProj.curationOnlyCost === 'number' ? matchedProj.curationOnlyCost : matchedProj.cost;
                isCostEstimate = Boolean(matchedProj.isEstimate);
            } else if (resolvedGenType === 'Direct Hit') {
                aiCostUsd = 0;
            }

            const rowRevUsd = authorIsAdmin ? 0 : tokensToUsd(Math.abs(delta));
            const netMarginUsd = aiCostUsd !== null ? rowRevUsd - aiCostUsd : null;
            const netMarginPct = !authorIsAdmin && rowRevUsd > 0 && netMarginUsd !== null
                ? (netMarginUsd / rowRevUsd) * 100
                : null;

            rows.push({
                id: txId,
                timestampMs: tsMs,
                createdAt: tx.createdAt,
                txType,
                filterCategory: 'curations',
                title: displayTitle,
                subtitle: splitDebitNote,
                rawDescription,
                isCurationRow: true,
                projectStatus: resolvedStatus,
                userFacingScope: resolvedScope,
                generationType: resolvedGenType,
                categoryBadge: formatTxTypeBadge(txType),
                delta,
                totalProjectTokens,
                balanceAfter: typeof tx.balanceAfter === 'number' ? tx.balanceAfter : null,
                isSyntheticFallback: false,
                isAdminBypass: authorIsAdmin,
                aiCostUsd,
                isCostEstimate,
                netMarginUsd,
                netMarginPct,
            });
            return;
        }

        if (isPreflightTx) {
            // Guardrail: A true Flash pre-flight lookup costs ~$0.0015. Any historical tx.costUsd >= $0.05
            // was caused by the dual-write misdirection attaching Hop 1 curation costs to preflight.
            const rawPreflightCost = typeof tx.costUsd === 'number'
                ? tx.costUsd
                : (tx.apiUsage ? computeApiUsageCostUsd(tx.apiUsage) : perPreflightLookupCost);
            const aiCostUsd = (typeof rawPreflightCost === 'number' && rawPreflightCost < 0.05)
                ? rawPreflightCost
                : perPreflightLookupCost;
            const rowRevUsd = authorIsAdmin ? 0 : tokensToUsd(Math.abs(delta));
            const netMarginUsd = aiCostUsd !== null ? rowRevUsd - aiCostUsd : null;
            const netMarginPct = !authorIsAdmin && rowRevUsd > 0 && netMarginUsd !== null
                ? (netMarginUsd / rowRevUsd) * 100
                : null;

            rows.push({
                id: txId,
                timestampMs: tsMs,
                createdAt: tx.createdAt,
                txType,
                filterCategory: 'curations',
                title: rawDescription,
                rawDescription,
                isCurationRow: false,
                categoryBadge: formatTxTypeBadge(txType),
                delta,
                balanceAfter: typeof tx.balanceAfter === 'number' ? tx.balanceAfter : null,
                isSyntheticFallback: false,
                isAdminBypass: authorIsAdmin,
                aiCostUsd,
                isCostEstimate: false,
                netMarginUsd,
                netMarginPct,
            });
            return;
        }

        if (isDeepWebTx) {
            // Note: rawTxs is sorted newest-first; earlier failed unlocks correspond to later entries if refunded
            let aiCostUsd: number | null = null;
            if (typeof tx.costUsd === 'number') {
                aiCostUsd = tx.costUsd;
            } else if (remainingRefundedDeepWebLocks > 0 && index >= rawTxs.length - (deepWebRefundCount * 2 + 5)) {
                aiCostUsd = 0;
                remainingRefundedDeepWebLocks -= 1;
            } else {
                aiCostUsd = apportionedDeepWebPassCost;
            }
            const rowRevUsd = authorIsAdmin ? 0 : tokensToUsd(Math.abs(delta));
            const netMarginUsd = aiCostUsd !== null ? rowRevUsd - aiCostUsd : null;
            const netMarginPct = !authorIsAdmin && rowRevUsd > 0 && netMarginUsd !== null
                ? (netMarginUsd / rowRevUsd) * 100
                : null;

            rows.push({
                id: txId,
                timestampMs: tsMs,
                createdAt: tx.createdAt,
                txType,
                filterCategory: 'deep_connections',
                title: rawDescription,
                rawDescription,
                isCurationRow: false,
                categoryBadge: formatTxTypeBadge(txType),
                delta,
                balanceAfter: typeof tx.balanceAfter === 'number' ? tx.balanceAfter : null,
                isSyntheticFallback: false,
                isAdminBypass: authorIsAdmin,
                aiCostUsd,
                isCostEstimate: false,
                netMarginUsd,
                netMarginPct,
            });
            return;
        }

        if (isTopUpOrRefundTx) {
            const refundSunkCostUsd =
                txType === 'refund_pipeline_error' && typeof tx.sunkCostUsd === 'number' && tx.sunkCostUsd > 0
                    ? tx.sunkCostUsd
                    : null;
            rows.push({
                id: txId,
                timestampMs: tsMs,
                createdAt: tx.createdAt,
                txType,
                filterCategory: 'topups_refunds',
                title: rawDescription,
                rawDescription,
                isCurationRow: false,
                categoryBadge: formatTxTypeBadge(txType),
                delta,
                balanceAfter: typeof tx.balanceAfter === 'number' ? tx.balanceAfter : null,
                isSyntheticFallback: false,
                isAdminBypass: authorIsAdmin,
                aiCostUsd: refundSunkCostUsd,
                isCostEstimate: false,
                netMarginUsd: refundSunkCostUsd !== null ? -refundSunkCostUsd : null,
                netMarginPct: null,
            });
            return;
        }

        // Generic fallback for any unrecognized negative spend transaction
        const rowRevUsd = authorIsAdmin ? 0 : tokensToUsd(Math.abs(delta));
        const aiCostUsd = typeof tx.costUsd === 'number' ? tx.costUsd : null;
        const netMarginUsd = aiCostUsd !== null ? rowRevUsd - aiCostUsd : null;
        rows.push({
            id: txId,
            timestampMs: tsMs,
            createdAt: tx.createdAt,
            txType,
            filterCategory: 'curations',
            title: rawDescription,
            rawDescription,
            isCurationRow: false,
            categoryBadge: formatTxTypeBadge(txType),
            delta,
            balanceAfter: typeof tx.balanceAfter === 'number' ? tx.balanceAfter : null,
            isSyntheticFallback: false,
            isAdminBypass: authorIsAdmin,
            aiCostUsd,
            isCostEstimate: false,
            netMarginUsd,
            netMarginPct: !authorIsAdmin && rowRevUsd > 0 && netMarginUsd !== null ? (netMarginUsd / rowRevUsd) * 100 : null,
        });
    });

    // Synthesize fallback rows for unmatched projects (e.g., Admin 0T sandbox curations, 0T shared clones, or standalone test fixtures)
    projects.forEach((proj) => {
        if (matchedProjectIds.has(proj.id)) return;
        const isClone = proj.generationType === 'Clone';
        const fallbackTxType = isClone
            ? 'clone_saved'
            : (proj.generationType === 'Direct Hit' ? 'spend_direct_hit' : 'spend_live_synthesis');
        const tokenDelta = authorIsAdmin || isClone
            ? 0
            : (proj.hasRecordedTokens && proj.tokensSpent > 0 ? -proj.tokensSpent : 0);
        const aiCostUsd = typeof proj.curationOnlyCost === 'number' ? proj.curationOnlyCost : proj.cost;
        const rowRevUsd = authorIsAdmin ? 0 : tokensToUsd(Math.abs(tokenDelta));
        const netMarginUsd = rowRevUsd - aiCostUsd;
        const netMarginPct = !authorIsAdmin && rowRevUsd > 0 ? (netMarginUsd / rowRevUsd) * 100 : null;

        rows.push({
            id: `proj_fallback_${proj.id}`,
            timestampMs: proj.createdAt || 0,
            createdAt: proj.createdAt,
            txType: fallbackTxType,
            filterCategory: 'curations',
            title: proj.seedArtist,
            subtitle: authorIsAdmin
                ? 'Admin Sandbox Curation (0T Wallet Bypass)'
                : (isClone ? 'Shared Zcene saved to workspace (0T)' : undefined),
            rawDescription: proj.seedArtist,
            isCurationRow: true,
            projectStatus: proj.status || 'active',
            userFacingScope: proj.userFacingScope || 'Single-Root Zcene',
            generationType: proj.generationType || 'Direct Hit',
            categoryBadge: formatTxTypeBadge(fallbackTxType),
            delta: tokenDelta,
            totalProjectTokens: proj.tokensSpent,
            balanceAfter: null,
            isSyntheticFallback: true,
            isAdminBypass: authorIsAdmin,
            aiCostUsd,
            isCostEstimate: Boolean(proj.isEstimate),
            netMarginUsd,
            netMarginPct,
        });
    });

    // Admin 0T Pre-Flight Lookup fallback row when Admin bypassed tokenTransactions
    if (authorIsAdmin && rawTxs.length === 0 && (userTelemetry?.preflightLookups?.calls ?? 0) > 0) {
        const calls = userTelemetry!.preflightLookups!.calls;
        const costUsd = userTelemetry!.preflightLookups!.costUsd;
        const earliestTs = rows.length > 0 ? Math.max(0, Math.min(...rows.map((r) => r.timestampMs)) - 1000) : Date.now();
        rows.push({
            id: `admin_preflight_summary_${userTelemetry?.uid || 'admin'}`,
            timestampMs: earliestTs,
            createdAt: earliestTs,
            txType: 'spend_preflight_lookup',
            filterCategory: 'curations',
            title: `Pre-Flight Artist Lookups (${calls} Sandbox ${calls === 1 ? 'Call' : 'Calls'})`,
            subtitle: 'Admin Sandbox Pre-Flight (0T Wallet Bypass)',
            rawDescription: 'Admin Pre-Flight Lookups',
            isCurationRow: false,
            categoryBadge: formatTxTypeBadge('spend_preflight_lookup'),
            delta: 0,
            balanceAfter: null,
            isSyntheticFallback: true,
            isAdminBypass: true,
            aiCostUsd: costUsd,
            isCostEstimate: false,
            netMarginUsd: -costUsd,
            netMarginPct: null,
        });
    }

    rows.sort((a, b) => b.timestampMs - a.timestampMs);
    return rows;
};

interface ActivityReceiptMobileCardProps {
    row: UnifiedActivityRow;
    showAdminMetrics?: boolean;
    maskPurgedAsArchived?: boolean;
    className?: string;
}

const ActivityReceiptMobileCard: React.FC<ActivityReceiptMobileCardProps> = ({
    row,
    showAdminMetrics = false,
    maskPurgedAsArchived = true,
    className = '',
}) => {
    const isPositive = row.delta > 0;
    const changeLabel = row.delta === 0
        ? (showAdminMetrics ? '0T' : '0 T')
        : (isPositive
            ? (showAdminMetrics ? `+${row.delta}T` : `+${row.delta} T`)
            : (showAdminMetrics ? `${row.delta}T` : `${row.delta} T`));
    const isZeroCostDirectHit =
        row.isCurationRow &&
        (row.generationType === 'Direct Hit' || row.generationType === 'Clone') &&
        (row.aiCostUsd ?? 0) === 0;
    const costStr = row.aiCostUsd !== null
        ? `${row.isCostEstimate ? '~' : ''}$${row.aiCostUsd.toFixed(4)}`
        : '—';

    return (
        <div
            data-testid={`activity-row-${row.id}`}
            className={`p-4 space-y-2.5 ${className}`}
        >
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                        {row.isCurationRow && renderProjectStatusBadge(row.projectStatus, maskPurgedAsArchived)}
                        <span className={`${DATA_TABLE_TOKENS.primaryTitle} leading-snug break-words`}>{row.title}</span>
                    </div>
                    {row.subtitle && (
                        <span className="block text-[11px] text-zinc-500 mt-0.5">
                            {row.subtitle}
                        </span>
                    )}
                </div>
                <span
                    className={`text-sm font-mono font-bold whitespace-nowrap shrink-0 ${
                        isPositive ? 'text-emerald-400' : row.delta === 0 ? (showAdminMetrics ? 'text-zinc-400' : 'text-emerald-300') : 'text-zinc-200'
                    }`}
                >
                    {changeLabel}
                </span>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
                <Pill variant="outlined" size="sm" tone={row.categoryBadge.tone} className="shrink-0">
                    {row.categoryBadge.label}
                </Pill>
                {showAdminMetrics ? (
                    row.isCurationRow && row.generationType && (
                        <Pill
                            variant="outlined"
                            size="xs"
                            mono
                            tone={row.generationType === 'Direct Hit' ? 'primary' : 'neutral'}
                            className="shrink-0"
                        >
                            {row.generationType}
                        </Pill>
                    )
                ) : (
                    row.isCurationRow && row.userFacingScope && (
                        <Pill variant="outlined" size="sm" tone="neutral" className="shrink-0">
                            {row.userFacingScope}
                        </Pill>
                    )
                )}
            </div>

            {showAdminMetrics && (
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-zinc-800/60 text-[11px] font-mono">
                    <div>
                        <span className="block text-[9px] uppercase tracking-wider text-zinc-500">AI Cost</span>
                        <span className={
                            row.aiCostUsd === null
                                ? 'text-zinc-600'
                                : isZeroCostDirectHit
                                    ? 'text-primary/90 font-semibold'
                                    : 'text-red-400/80'
                        }>
                            {costStr}
                        </span>
                    </div>
                    <div className="text-right">
                        <span className="block text-[9px] uppercase tracking-wider text-zinc-500">Net Margin</span>
                        {row.netMarginUsd === null ? (
                            <span className="text-zinc-600">—</span>
                        ) : row.isAdminBypass ? (
                            <span className="text-zinc-400">
                                {formatSignedUsd(row.netMarginUsd, 4)}{' '}
                                <span className="text-[10px] text-zinc-500">(Sandbox)</span>
                            </span>
                        ) : (
                            <span className={row.netMarginUsd >= 0 ? 'text-emerald-400 font-semibold' : 'text-red-400 font-semibold'}>
                                {formatSignedUsd(row.netMarginUsd, 2)}
                                {row.netMarginPct !== null ? (
                                    <span className="text-[10px] text-zinc-400 font-normal ml-1">
                                        ({row.netMarginPct.toFixed(0)}%)
                                    </span>
                                ) : null}
                            </span>
                        )}
                    </div>
                </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-800/60 text-[11px] font-mono text-zinc-400">
                <span className="truncate">
                    {row.createdAt ? formatTxTimestamp(row.createdAt) : '—'}
                </span>
                <span className="whitespace-nowrap shrink-0 text-zinc-400">
                    {row.balanceAfter !== null ? `Bal: ${row.balanceAfter} T` : '—'}
                </span>
            </div>
        </div>
    );
};

export const TokenEconomicsKeyStrip: React.FC<{ isNormalUserView: boolean }> = ({ isNormalUserView }) => {
    if (isNormalUserView) return null;

    const singleGbp = tokensToGbp(TOKEN_PRICING.SINGLE_SEED).toFixed(2);
    const singleUsd = tokensToUsd(TOKEN_PRICING.SINGLE_SEED).toFixed(2);
    const complexGbp = tokensToGbp(TOKEN_PRICING.COMPLEX_QUERY).toFixed(2);
    const complexUsd = tokensToUsd(TOKEN_PRICING.COMPLEX_QUERY).toFixed(2);
    const multiSceneMaxGbp = tokensToGbp(TOKEN_PRICING.COMPLEX_QUERY * 5).toFixed(2);
    const multiSceneMaxUsd = tokensToUsd(TOKEN_PRICING.COMPLEX_QUERY * 5).toFixed(2);
    const deepGbp = tokensToGbp(TOKEN_PRICING.DEEP_WEB_CONSULT).toFixed(2);
    const deepUsd = tokensToUsd(TOKEN_PRICING.DEEP_WEB_CONSULT).toFixed(2);
    const preflightGbp = tokensToGbp(TOKEN_PRICING.PREFLIGHT_FLASH_FEE).toFixed(2);
    const preflightUsd = tokensToUsd(TOKEN_PRICING.PREFLIGHT_FLASH_FEE).toFixed(2);

    return (
        <div
            data-testid="token-economics-key-strip"
            className={`bg-zinc-900/35 border border-zinc-800/90 px-4 py-3 flex flex-col items-start gap-1.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-3 sm:gap-y-1.5 text-xs text-zinc-400 zcene-print-keep ${RADIUS_TOKENS.frame}`}
        >
            <div className="flex flex-wrap items-center gap-2">
                <Pill tone="primary" variant="outlined" size="sm">
                    Token Economics Key
                </Pill>
                <span className="font-mono text-zinc-200 whitespace-nowrap">
                    <strong>1T</strong> = £{TOKEN_UNIT_GBP.toFixed(2)} / ~${TOKEN_UNIT_USD.toFixed(2)} USD
                </span>
            </div>
            <span className="hidden sm:inline text-zinc-700 select-none">•</span>
            <span className="whitespace-nowrap">
                Single-Root (<span className="font-mono text-white">5T</span>) = <span className="font-mono text-zinc-300">£{singleGbp} / ~${singleUsd}</span>
            </span>
            <span className="hidden sm:inline text-zinc-700 select-none">•</span>
            <span className="whitespace-nowrap">
                Auto-Bridge (<span className="font-mono text-white">0T</span> bundled / <span className="font-mono text-white">5T</span> solo)
            </span>
            <span className="hidden sm:inline text-zinc-700 select-none">•</span>
            <span className="whitespace-nowrap">
                Multi-Root / Anchored (<span className="font-mono text-white">10T</span>) = <span className="font-mono text-zinc-300">£{complexGbp} / ~${complexUsd}</span>
            </span>
            <span className="hidden sm:inline text-zinc-700 select-none">•</span>
            <span className="whitespace-nowrap">
                Multi-Scene (<span className="font-mono text-white">10T–50T</span>) = <span className="font-mono text-zinc-300">£{complexGbp}–£{multiSceneMaxGbp} / ~${complexUsd}–${multiSceneMaxUsd}</span>
            </span>
            <span className="hidden sm:inline text-zinc-700 select-none">•</span>
            <span className="whitespace-nowrap">
                Deep Web Q&amp;A (<span className="font-mono text-white">3T</span>) = <span className="font-mono text-zinc-300">£{deepGbp} / ~${deepUsd}</span>
            </span>
            <span className="hidden sm:inline text-zinc-700 select-none">•</span>
            <span className="whitespace-nowrap">
                Pre-Flight Lookup (<span className="font-mono text-white">1T</span>) = <span className="font-mono text-zinc-300">£{preflightGbp} / ~${preflightUsd}</span>
            </span>
        </div>
    );
};

export interface TelemetryOverviewCardsProps {
    aggregateMetrics: TelemetryAggregateMetrics;
    isNormalUserView: boolean;
}

export const TelemetryOverviewCards: React.FC<TelemetryOverviewCardsProps> = ({
    aggregateMetrics,
    isNormalUserView,
}) => {
    if (isNormalUserView) return null;

    const isProfitable = aggregateMetrics.customerNetProfitUsd >= 0;
    const isPlatformProfitable = aggregateMetrics.platformNetProfitUsd >= 0;
    const avgColdSceneUsd = aggregateMetrics.avgColdSceneCostUsd ?? aggregateMetrics.avgColdCurationCostUsd;
    const effectiveColdSceneCount = aggregateMetrics.coldSceneCount ?? aggregateMetrics.coldCurationCount;
    const avgColdExpectedTokens = aggregateMetrics.avgColdExpectedTokens ?? TOKEN_PRICING.SINGLE_SEED;
    const isSingleSceneColdOnly = effectiveColdSceneCount === aggregateMetrics.coldCurationCount;
    const formattedExpectedTokens = Number.isInteger(avgColdExpectedTokens)
        ? `${avgColdExpectedTokens}T`
        : `${avgColdExpectedTokens.toFixed(1)}T`;
    const expectedListUsd = tokensToUsd(avgColdExpectedTokens);

    return (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 print:grid-cols-2 print:gap-3 gap-4 sm:gap-6">
            {/* Card 1: Token Revenue (Earned) */}
            <div className={`bg-zinc-900/30 border border-zinc-800 p-4 sm:p-5 flex flex-col justify-between relative zcene-print-keep ${RADIUS_TOKENS.frame}`}>
                <div>
                    <div className="flex items-center justify-between mb-2">
                        <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-zinc-400">Token Revenue (Earned)</span>
                        <InfoTooltip align="right" content="Recognized revenue from tokens spent by non-admin customers (1T = £0.10 / ~$0.13 USD). Unspent wallet float remains deferred liability until consumed." />
                    </div>
                    <div className="flex flex-wrap items-baseline gap-2 mt-2">
                        <span className="text-3xl font-bold font-mono text-emerald-400">
                            £{aggregateMetrics.customerEarnedGbp.toFixed(2)}
                        </span>
                        <span className="text-sm font-mono text-zinc-400">
                            ~${aggregateMetrics.customerEarnedUsd.toFixed(2)}
                        </span>
                        <Pill tone="success" variant="outlined" size="sm" mono>
                            {aggregateMetrics.customerTokensSpent}T
                        </Pill>
                    </div>
                </div>
                <div className="text-[11px] text-zinc-400 mt-3 space-y-0.5 leading-relaxed">
                    <div>
                        Gross Top-Ups: <span className="font-mono text-zinc-200">{aggregateMetrics.customerGrossPurchasedTokens}T</span>{' '}
                        <span className="font-mono text-zinc-500">(£{aggregateMetrics.customerGrossPurchasedGbp.toFixed(2)} / ~${aggregateMetrics.customerGrossPurchasedUsd.toFixed(2)})</span>
                    </div>
                    <div>
                        Unspent Wallet Float: <span className="font-mono text-primary">{aggregateMetrics.customerUnspentFloatTokens}T</span>{' '}
                        <span className="font-mono text-zinc-500">(£{aggregateMetrics.customerUnspentFloatGbp.toFixed(2)})</span>
                    </div>
                    {aggregateMetrics.deletedAccountsCount > 0 && (
                        <div className="text-[10px] text-zinc-500 pt-0.5">
                            Includes {aggregateMetrics.deletedAccountsCount} anonymized deleted account{aggregateMetrics.deletedAccountsCount === 1 ? '' : 's'}
                            {aggregateMetrics.forfeitedTokensFromDeletedAccounts > 0
                                ? ` (${aggregateMetrics.forfeitedTokensFromDeletedAccounts}T forfeited)`
                                : ''}
                        </div>
                    )}
                </div>
            </div>

            {/* Card 2: Actual AI API Cost */}
            <div className={`bg-zinc-900/30 border border-zinc-800 p-4 sm:p-5 flex flex-col justify-between relative zcene-print-keep ${RADIUS_TOKENS.frame}`}>
                <div>
                    <div className="flex items-center justify-between mb-2">
                        <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-zinc-400">Actual AI API Cost</span>
                        <InfoTooltip align="right" content="Total real Gemini 3.1 Pro + 3.6 Flash and Google Cloud Text-to-Speech Chirp 3: HD ($30/1M chars) expenditure across customer curations, Admin/Sandbox test runs, background JIT Auto-Healing, failed/reaped runs, and cold Zine Audio narration." />
                    </div>
                    <div className="flex flex-wrap items-baseline gap-2 mt-2">
                        <span className="text-3xl font-bold font-mono text-red-400">
                            ${formatUsd4(aggregateMetrics.totalPlatformAiCostUsd)}
                        </span>
                        <span className="text-sm font-mono text-zinc-400">
                            ~£{aggregateMetrics.totalPlatformAiCostGbp.toFixed(2)}
                        </span>
                    </div>
                </div>
                <div className="text-[11px] text-zinc-400 mt-3 space-y-0.5 leading-relaxed font-mono">
                    <div>
                        Customer: <span className="text-zinc-200">${formatUsd4(aggregateMetrics.customerAiCostUsd)}</span>
                        {' • '}
                        Admin: <span className="text-zinc-300">${formatUsd4(aggregateMetrics.adminAiCostUsd)}</span>
                    </div>
                    <div>
                        JIT Auto-Healing: <span className="text-zinc-300">${formatUsd4(aggregateMetrics.jitAiCostUsd)}</span>
                        {' • '}
                        Failed / Reaped: <span className={aggregateMetrics.sunkFailureAiCostUsd > 0 ? 'text-rose-400' : 'text-zinc-300'}>${formatUsd4(aggregateMetrics.sunkFailureAiCostUsd)}</span>
                    </div>
                    <div data-testid="kpi-tts-audio-line">
                        Zine Audio (Chirp 3: HD): <span className="text-zinc-200">${formatUsd4(aggregateMetrics.ttsCostUsd ?? 0)}</span>{' '}
                        <span className="text-zinc-500">({aggregateMetrics.ttsSynthesesCount ?? 0} cold · {(aggregateMetrics.ttsTotalCharacters ?? 0).toLocaleString()} chars)</span>
                    </div>
                </div>
            </div>

            {/* Card 3: Net Gross Profit & Margin */}
            <div className={`bg-zinc-900/30 border border-zinc-800 p-4 sm:p-5 flex flex-col justify-between border-l-2 ${isProfitable ? 'border-l-primary' : 'border-l-red-400'} relative zcene-print-keep ${RADIUS_TOKENS.frame}`}>
                <div>
                    <div className="flex items-center justify-between mb-2">
                        <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-primary">Net Gross Profit & Margin</span>
                        <InfoTooltip align="right" content="Customer Earned Revenue minus Customer AI Cost and Customer Cloud TTS Chirp 3: HD narration ($30/1M chars). Subtitle reports platform-wide net profit after Admin R&D/Sandbox, JIT healing, failed/reaped, and all cold TTS spend, alongside curation-only cold synthesis unit economics." />
                    </div>
                    <div className="flex flex-wrap items-baseline gap-2 mt-2">
                        <span className={`text-3xl font-bold font-mono ${isProfitable ? 'text-primary' : 'text-red-400'}`}>
                            {formatSignedUsd(aggregateMetrics.customerNetProfitUsd, 2)}
                        </span>
                        {aggregateMetrics.customerGrossMarginPct !== null && (
                            <Pill
                                tone={isProfitable ? 'primary' : 'danger'}
                                variant="outlined"
                                size="sm"
                                mono
                            >
                                {formatSignedPct(aggregateMetrics.customerGrossMarginPct, 1)}
                            </Pill>
                        )}
                    </div>
                </div>
                <div className="text-[11px] text-zinc-400 mt-3 space-y-0.5 leading-relaxed">
                    <div>
                        Platform Net (incl. Admin):{' '}
                        <span className={`font-mono ${isPlatformProfitable ? 'text-emerald-400' : 'text-red-400'}`}>
                            {formatSignedUsd(aggregateMetrics.platformNetProfitUsd, 2)}
                            {aggregateMetrics.platformNetMarginPct !== null ? ` (${formatSignedPct(aggregateMetrics.platformNetMarginPct, 1)})` : ''}
                        </span>
                    </div>
                    <div>
                        {avgColdSceneUsd === null ? (
                            <>
                                Avg Cold Scene:{' '}
                                <span className="font-mono text-zinc-200">-</span>
                            </>
                        ) : isSingleSceneColdOnly ? (
                            <>
                                Avg Cold Scene:{' '}
                                <span className="font-mono text-zinc-200">
                                    ~${avgColdSceneUsd.toFixed(2)}
                                </span>
                                {' '}vs {formattedExpectedTokens} (<span className="font-mono text-zinc-300">~${expectedListUsd.toFixed(2)}</span>)
                            </>
                        ) : (
                            <>
                                Avg Cold:{' '}
                                <span className="font-mono text-zinc-200">
                                    ~${avgColdSceneUsd.toFixed(2)}/scene
                                </span>
                                {' '}(<span className="font-mono text-zinc-300">~${(aggregateMetrics.avgColdCurationCostUsd ?? avgColdSceneUsd).toFixed(2)}</span> vs {formattedExpectedTokens} / <span className="font-mono text-zinc-300">${expectedListUsd.toFixed(2)}</span>)
                            </>
                        )}
                    </div>
                </div>
            </div>

            {/* Card 4: Cache Hit Efficiency */}
            <div className={`bg-zinc-900/30 border border-zinc-800 p-4 sm:p-5 flex flex-col justify-between relative zcene-print-keep ${RADIUS_TOKENS.frame}`}>
                <div>
                    <div className="flex items-center justify-between mb-2">
                        <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-zinc-400">Cache Hit Efficiency</span>
                        <InfoTooltip align="right" content="Share of Zcene curations resolved instantly from the verified global topology cache at $0.00 AI cost, valued at the real average cold curation Gemini cost." />
                    </div>
                    <div className="flex flex-wrap items-baseline gap-2 mt-2">
                        <span className="text-3xl font-bold font-mono text-primary">
                            {aggregateMetrics.directHitRatePct.toFixed(1)}%
                        </span>
                        {aggregateMetrics.estimatedDirectHitSavingsUsd > 0 && (
                            <span className="text-xs font-mono text-emerald-400">
                                ~${aggregateMetrics.estimatedDirectHitSavingsUsd.toFixed(2)} saved
                            </span>
                        )}
                    </div>
                </div>
                <div className="text-[11px] text-zinc-400 mt-3 space-y-0.5 leading-relaxed">
                    <div>
                        Direct Hits: <span className="font-mono text-zinc-200">{aggregateMetrics.directHitCurations} / {aggregateMetrics.totalCurations}</span> Curations at <span className="font-mono text-primary">$0.00</span> AI cost
                    </div>
                    <div>
                        {avgColdSceneUsd !== null
                            ? <>Avoided @ <span className="font-mono text-zinc-300">~${avgColdSceneUsd.toFixed(2)}</span> / cold scene</>
                            : 'Zero cold synthesis baseline yet'}
                    </div>
                </div>
            </div>
        </div>
    );
};

export const ProductDiscoveryOverviewCards: React.FC<TelemetryOverviewCardsProps> = ({
    aggregateMetrics,
    isNormalUserView,
}) => {
    if (isNormalUserView) return null;

    const hasCurations = aggregateMetrics.customerCurationsCount > 0;
    const hasReturning = aggregateMetrics.customerReturningAuthorsCount > 0;
    const hasProjects = aggregateMetrics.customerTotalProjectsCount > 0;
    const totalCustomerAuthors = aggregateMetrics.customerTotalAuthorsCount ?? 0;
    const walkthroughCompleteAuthors = aggregateMetrics.customerWalkthroughCompleteCount ?? 0;
    const topSeeds = aggregateMetrics.customerTopRootSeeds || [];
    const topSeed = topSeeds[0] || null;
    const secondSeed = topSeeds[1] || null;
    const thirdSeed = topSeeds[2] || null;

    return (
        <div
            data-testid="product-discovery-overview-cards"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 print:grid-cols-2 print:gap-3 gap-4 sm:gap-6"
        >
            {/* Card 1: MULTI-SCENE ADOPTION */}
            <div
                data-testid="kpi-multi-scene-adoption"
                className={`bg-zinc-900/30 border border-zinc-800 p-4 sm:p-5 flex flex-col justify-between relative zcene-print-keep ${RADIUS_TOKENS.frame}`}
            >
                <div>
                    <div className="flex items-center justify-between mb-2">
                        <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-zinc-400">
                            MULTI-SCENE ADOPTION
                        </span>
                        <InfoTooltip
                            align="right"
                            content="Share of non-admin customer curations using Multi-Scene (2+ scenes) or Complex mode (multi-root or 3-tier filters). Cloned shares are excluded."
                        />
                    </div>
                    <div className="flex flex-wrap items-baseline gap-2 mt-2">
                        <span className={`text-3xl font-bold font-mono ${hasCurations ? 'text-primary' : 'text-zinc-500'}`}>
                            {aggregateMetrics.customerAdvancedAdoptionPct !== null
                                ? `${aggregateMetrics.customerAdvancedAdoptionPct.toFixed(1)}%`
                                : '-'}
                        </span>
                        <Pill tone="primary" variant="outlined" size="sm" mono preserveCase>
                            {hasCurations
                                ? `${aggregateMetrics.customerAdvancedModeCount} / ${aggregateMetrics.customerCurationsCount}`
                                : '0 runs'}
                        </Pill>
                    </div>
                </div>
                <div className="text-[11px] text-zinc-400 mt-3 space-y-0.5 leading-relaxed font-mono">
                    <div>
                        Multi-Scene: <span className="text-zinc-200">{aggregateMetrics.customerMultiSceneCount}</span>
                        {' • '}
                        Complex: <span className="text-zinc-300">{aggregateMetrics.customerComplexCount}</span>
                    </div>
                    <div>
                        Single-Root: <span className="text-zinc-200">{aggregateMetrics.customerSingleRootCount}</span>
                        {' • '}
                        Direct Hit: <span className="text-zinc-300">{aggregateMetrics.customerDirectHitCount}</span>
                    </div>
                </div>
            </div>

            {/* Card 2: MULTI-SCENE GRADUATION */}
            <div
                data-testid="kpi-multi-scene-graduation"
                className={`bg-zinc-900/30 border border-zinc-800 p-4 sm:p-5 flex flex-col justify-between relative zcene-print-keep ${RADIUS_TOKENS.frame}`}
            >
                <div>
                    <div className="flex items-center justify-between mb-2">
                        <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-zinc-400">
                            MULTI-SCENE GRADUATION
                        </span>
                        <InfoTooltip
                            align="right"
                            content="Percentage of returning non-admin authors (2+ curated Zcenes) who have created at least one Multi-Scene project, alongside average curations per active customer author."
                        />
                    </div>
                    <div className="flex flex-wrap items-baseline gap-2 mt-2">
                        <span className={`text-3xl font-bold font-mono ${hasReturning ? 'text-emerald-400' : 'text-zinc-500'}`}>
                            {aggregateMetrics.customerGraduationRatePct !== null
                                ? `${aggregateMetrics.customerGraduationRatePct.toFixed(1)}%`
                                : '-'}
                        </span>
                        <Pill tone="success" variant="outlined" size="sm" mono preserveCase>
                            {hasReturning
                                ? `${aggregateMetrics.customerGraduatedAuthorsCount} / ${aggregateMetrics.customerReturningAuthorsCount} returning`
                                : '0 returning'}
                        </Pill>
                    </div>
                </div>
                <div className="text-[11px] text-zinc-400 mt-3 space-y-0.5 leading-relaxed">
                    <div>
                        {hasReturning ? (
                            <>
                                Returning Authors (2+):{' '}
                                <span className="font-mono text-zinc-200">
                                    {aggregateMetrics.customerGraduatedAuthorsCount} / {aggregateMetrics.customerReturningAuthorsCount} graduated
                                </span>
                            </>
                        ) : (
                            'Awaiting returning authors (2+ Zcenes)'
                        )}
                    </div>
                    <div>
                        Avg Zcenes / Author:{' '}
                        <span className="font-mono text-zinc-200">
                            {aggregateMetrics.customerAvgZcenesPerAuthor !== null
                                ? aggregateMetrics.customerAvgZcenesPerAuthor.toFixed(1)
                                : '-'}
                        </span>{' '}
                        <span className="font-mono text-zinc-500">
                            ({aggregateMetrics.customerActiveAuthorsCount} active)
                        </span>
                    </div>
                </div>
            </div>

            {/* Card 3: DISCOVERY DEPTH */}
            <div
                data-testid="kpi-discovery-depth"
                className={`bg-zinc-900/30 border border-zinc-800 p-4 sm:p-5 flex flex-col justify-between relative zcene-print-keep ${RADIUS_TOKENS.frame}`}
            >
                <div>
                    <div className="flex items-center justify-between mb-2">
                        <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-zinc-400">
                            DISCOVERY DEPTH
                        </span>
                        <InfoTooltip
                            align="right"
                            content="Average Deep Cuts opened per non-admin customer project, paired with Deep Web Q&A consults and saved shared clones already loaded in the ledger (zero extra database reads)."
                        />
                    </div>
                    <div className="flex flex-wrap items-baseline gap-2 mt-2">
                        <span className={`text-3xl font-bold font-mono ${hasProjects ? 'text-white' : 'text-zinc-500'}`}>
                            {aggregateMetrics.customerAvgDeepCutsPerZcene !== null
                                ? aggregateMetrics.customerAvgDeepCutsPerZcene.toFixed(1)
                                : '-'}
                        </span>
                        <Pill tone="neutral" variant="outlined" size="sm" mono preserveCase>
                            {aggregateMetrics.customerDeepCutsOpened} opened
                        </Pill>
                    </div>
                </div>
                <div className="text-[11px] text-zinc-400 mt-3 space-y-0.5 leading-relaxed">
                    <div className="font-mono">
                        Deep Web Q&amp;A: <span className="text-zinc-200">{aggregateMetrics.customerDeepWebConsults}</span>
                        {' • '}
                        Shared Clones: <span className="text-zinc-300">{aggregateMetrics.customerClonedSharesCount}</span>
                    </div>
                    <div>
                        {hasProjects ? (
                            <>
                                Across <span className="font-mono text-zinc-200">{aggregateMetrics.customerTotalProjectsCount}</span> customer{' '}
                                {aggregateMetrics.customerTotalProjectsCount === 1 ? 'Zcene' : 'Zcenes'}
                            </>
                        ) : (
                            'No customer Zcenes recorded yet'
                        )}
                    </div>
                    {totalCustomerAuthors > 0 && (
                        <div data-testid="kpi-walkthrough-complete" className="font-mono">
                            Walkthrough Complete:{' '}
                            <span className="text-zinc-200">
                                {walkthroughCompleteAuthors} / {totalCustomerAuthors}
                            </span>
                        </div>
                    )}
                </div>
            </div>

            {/* Card 4: TOP SEEDS & REPEAT PAIRS */}
            <div
                data-testid="kpi-top-seeds-pairs"
                className={`bg-zinc-900/30 border border-zinc-800 p-4 sm:p-5 flex flex-col justify-between relative zcene-print-keep ${RADIUS_TOKENS.frame}`}
            >
                <div className="min-w-0">
                    <div className="flex items-center justify-between mb-2">
                        <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-zinc-400">
                            TOP SEEDS &amp; REPEAT PAIRS
                        </span>
                        <InfoTooltip
                            align="right"
                            content="Most frequently curated root artists across non-admin customers (deduplicated once per project) and count of distinct multi-scene root artist pairings curated 2+ times (excluding auto-bridge scenes)."
                        />
                    </div>
                    <div className="flex flex-wrap items-baseline gap-2 mt-2 min-w-0">
                        <span
                            className={`text-2xl font-bold truncate max-w-full ${topSeed ? 'text-white' : 'text-zinc-500 font-mono'}`}
                            title={topSeed ? topSeed.name : undefined}
                        >
                            {topSeed ? topSeed.name : '-'}
                        </span>
                        <Pill tone="primary" variant="outlined" size="sm" mono preserveCase className="shrink-0">
                            {topSeed ? `${topSeed.count}x` : '0 seeds'}
                        </Pill>
                    </div>
                </div>
                <div className="text-[11px] text-zinc-400 mt-3 space-y-0.5 leading-relaxed">
                    <div className="truncate">
                        {!topSeed ? (
                            'No customer root artists yet'
                        ) : !secondSeed ? (
                            '1 distinct root seed curated'
                        ) : (
                            <>
                                #2 <span className="text-zinc-200">{secondSeed.name}</span>{' '}
                                <span className="font-mono text-zinc-400">({secondSeed.count}x)</span>
                                {thirdSeed && (
                                    <>
                                        {' • '}
                                        #3 <span className="text-zinc-200">{thirdSeed.name}</span>{' '}
                                        <span className="font-mono text-zinc-400">({thirdSeed.count}x)</span>
                                    </>
                                )}
                            </>
                        )}
                    </div>
                    <div className="truncate">
                        Repeat Multi-Scene Pairs (2+):{' '}
                        <span className="font-mono text-zinc-200">{aggregateMetrics.customerRepeatMultiScenePairsCount}</span>
                        {aggregateMetrics.customerTopRepeatPair && (
                            <>
                                {' • '}
                                Top: <span className="text-zinc-300">{aggregateMetrics.customerTopRepeatPair.label}</span>{' '}
                                <span className="font-mono text-zinc-400">({aggregateMetrics.customerTopRepeatPair.count}x)</span>
                            </>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};

interface DeepConnectionsQueryLogProps {
    uid?: string;
    email: string;
    isSmallScreen?: boolean;
    forceDesktop?: boolean;
}

interface DeepWebQueryItem {
    id: string;
    nodeId?: string | null;
    nodeName?: string | null;
    projectId?: string | null;
    projectName?: string | null;
    question: string;
    costUsd: number;
    promptTokens: number;
    candidatesTokens: number;
    timestamp: any;
}

const DeepConnectionsQueryLog: React.FC<DeepConnectionsQueryLogProps> = ({ uid, isSmallScreen = false, forceDesktop = false }) => {
    const useCompact = useCompactTable(isSmallScreen, 1024, forceDesktop);
    const [queries, setQueries] = useState<DeepWebQueryItem[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let isMounted = true;
        if (!uid) {
            setIsLoading(false);
            return;
        }

        const fetchQueries = async () => {
            setIsLoading(true);
            setError(null);
            try {
                const qRef = collection(db, 'users', uid, 'deepWebQueries');
                const snap = await getDocs(query(qRef, orderBy('timestamp', 'desc'), limit(15)));
                if (isMounted) {
                    const items: DeepWebQueryItem[] = snap.docs.map(doc => {
                        const d = doc.data();
                        return {
                            id: doc.id,
                            nodeId: d.nodeId || null,
                            nodeName: d.nodeName || null,
                            projectId: d.projectId || null,
                            projectName: d.projectName || null,
                            question: d.question || '',
                            costUsd: typeof d.costUsd === 'number' ? d.costUsd : 0,
                            promptTokens: typeof d.promptTokens === 'number' ? d.promptTokens : 0,
                            candidatesTokens: typeof d.candidatesTokens === 'number' ? d.candidatesTokens : 0,
                            timestamp: d.timestamp,
                        };
                    });
                    setQueries(items);
                }
            } catch (err: any) {
                console.error('[DeepConnectionsQueryLog] Failed to load queries:', err);
                if (isMounted) {
                    setError('Unable to load query log.');
                }
            } finally {
                if (isMounted) setIsLoading(false);
            }
        };

        fetchQueries();
        return () => { isMounted = false; };
    }, [uid]);

    return (
        <div className="space-y-3">
            <div className="flex items-center justify-between">
                <h4 className="text-[10px] font-bold uppercase tracking-[0.2em] text-zinc-500">
                    Deep Web Q&amp;A Query Log
                </h4>
                <span className="text-[10px] text-zinc-500 font-mono">
                    {queries.length > 0 ? `${queries.length} consults` : ''}
                </span>
            </div>

            {isLoading ? (
                <div className="bg-black/50 border border-zinc-800 rounded-xl p-4 text-center text-xs text-zinc-500 italic">
                    <span className="inline-flex items-center gap-2">
                        <span className="material-symbols-outlined !text-[14px] animate-spin">progress_activity</span>
                        Loading Deep Web Q&A queries...
                    </span>
                </div>
            ) : error ? (
                <div className="bg-black/50 border border-zinc-800 rounded-xl p-4 text-center text-xs text-red-400 italic">
                    {error}
                </div>
            ) : queries.length === 0 ? (
                <div className="bg-black/50 border border-zinc-800 rounded-xl p-4 text-center text-xs text-zinc-500 italic">
                    No Deep Web Q&A consults recorded yet for this author.
                </div>
            ) : useCompact ? (
                <ResponsiveTableFrame mode="mobile" variant="nested" data-testid="deep-connections-mobile-list">
                    {queries.map((q, idx) => {
                        const dateMs = extractTimestampMs(q.timestamp);
                        const dateStr = dateMs
                            ? new Date(dateMs).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).replace(',', ',')
                            : '—';
                        return (
                            <div
                                key={q.id}
                                className={`p-3.5 space-y-2 ${DATA_TABLE_TOKENS.getStackedRowClass(idx, queries.length, { nested: true })}`}
                            >
                                <div className="flex items-start justify-between gap-2">
                                    <span className={`${DATA_TABLE_TOKENS.primaryTitle} break-words min-w-0`}>
                                        {q.nodeName || q.nodeId || '—'}
                                    </span>
                                    <span className={`${DATA_TABLE_TOKENS.monoCell} text-red-400/80 whitespace-nowrap shrink-0`}>
                                        ${q.costUsd.toFixed(4)}
                                    </span>
                                </div>
                                <p className="text-xs text-zinc-300 leading-relaxed break-words">
                                    &ldquo;{q.question}&rdquo;
                                </p>
                                <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-800/60 text-[11px] font-mono tabular-nums text-zinc-400">
                                    <span className="truncate">{q.projectName || q.projectId || '—'}</span>
                                    <span className="whitespace-nowrap shrink-0">{dateStr}</span>
                                </div>
                            </div>
                        );
                    })}
                </ResponsiveTableFrame>
            ) : (
                <ResponsiveTableFrame mode="desktop" variant="nested" data-testid="deep-connections-desktop-table">
                    <table className="w-full text-left border-collapse min-w-[600px]">
                        <thead>
                            <tr className={DATA_TABLE_TOKENS.theadRow}>
                                <th className={DATA_TABLE_TOKENS.nestedTh}>Date</th>
                                <th className={DATA_TABLE_TOKENS.nestedTh}>Artist / Node</th>
                                <th className={DATA_TABLE_TOKENS.nestedTh}>Project</th>
                                <th className={DATA_TABLE_TOKENS.nestedTh}>Question</th>
                                <th className={`${DATA_TABLE_TOKENS.nestedTh} text-right`}>Cost</th>
                            </tr>
                        </thead>
                        <tbody className={DATA_TABLE_TOKENS.tbody}>
                            {queries.map((q, idx) => {
                                const dateMs = extractTimestampMs(q.timestamp);
                                const dateStr = dateMs
                                    ? new Date(dateMs).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).replace(',', ',')
                                    : '—';
                                return (
                                    <tr key={q.id} className={DATA_TABLE_TOKENS.getDesktopRowClass(idx)}>
                                        <td className={`p-3 ${DATA_TABLE_TOKENS.monoCell} text-zinc-400 whitespace-nowrap`}>{dateStr}</td>
                                        <td className={`p-3 ${DATA_TABLE_TOKENS.primaryTitle} whitespace-nowrap`}>{q.nodeName || q.nodeId || '—'}</td>
                                        <td className="p-3 text-xs text-zinc-400 whitespace-nowrap">{q.projectName || q.projectId || '—'}</td>
                                        <td className="p-3 text-xs text-zinc-300 max-w-md truncate" title={q.question}>
                                            "{q.question}"
                                        </td>
                                        <td className={`p-3 ${DATA_TABLE_TOKENS.monoCell} text-right text-red-400/80 whitespace-nowrap`}>
                                            ${q.costUsd.toFixed(4)}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </ResponsiveTableFrame>
            )}
        </div>
    );
};

interface AuthorUnifiedActivityTableProps {
    user: UserTelemetry;
    isSmallScreen?: boolean;
    forceDesktop?: boolean;
}

const AuthorUnifiedActivityTable: React.FC<AuthorUnifiedActivityTableProps> = ({ user, isSmallScreen = false, forceDesktop = false }) => {
    const useCompact = useCompactTable(isSmallScreen, 1024, forceDesktop);
    const unifiedRows = useMemo(() => buildUnifiedActivityRows(user), [user]);
    const [visibleCount, setVisibleCount] = useState<number>(ADMIN_LOG_PAGE_SIZE);

    useEffect(() => {
        setVisibleCount(ADMIN_LOG_PAGE_SIZE);
    }, [user.email]);

    const visibleRows = useMemo(() => unifiedRows.slice(0, visibleCount), [unifiedRows, visibleCount]);

    return (
        <div className="space-y-3">
            <div className="flex items-center justify-between">
                <h4 className="text-[10px] font-bold uppercase tracking-[0.2em] text-zinc-500">
                    Token Activity & Top-Up Receipts
                </h4>
                <span className="text-[10px] text-zinc-500 font-mono">
                    {unifiedRows.length > 0 ? `${unifiedRows.length} entries` : ''}
                </span>
            </div>

            {unifiedRows.length === 0 ? (
                <div className="bg-zinc-900/60 border border-zinc-800 rounded-xl p-4 text-center text-xs text-zinc-500 italic">
                    No curation or token activity recorded yet for this author.
                </div>
            ) : useCompact ? (
                <ResponsiveTableFrame mode="mobile" variant="nested" data-testid="admin-author-activity-mobile-list">
                    {visibleRows.map((row, idx) => (
                        <ActivityReceiptMobileCard
                            key={row.id}
                            row={row}
                            showAdminMetrics={true}
                            maskPurgedAsArchived={false}
                            className={DATA_TABLE_TOKENS.getStackedRowClass(idx, visibleRows.length, { nested: true })}
                        />
                    ))}
                </ResponsiveTableFrame>
            ) : (
                <ResponsiveTableFrame mode="desktop" variant="nested" data-testid="admin-author-activity-desktop-table">
                    <table className="w-full text-left border-collapse min-w-[680px]">
                        <thead>
                            <tr className={DATA_TABLE_TOKENS.theadRow}>
                                <th className={DATA_TABLE_TOKENS.nestedTh}>Date</th>
                                <th className={DATA_TABLE_TOKENS.nestedTh}>Activity / Zcene</th>
                                <th className={DATA_TABLE_TOKENS.nestedTh}>Type / Generation</th>
                                <th className={`${DATA_TABLE_TOKENS.nestedTh} text-right`}>Tokens</th>
                                <th className={`${DATA_TABLE_TOKENS.nestedTh} text-right`}>Balance</th>
                                <th className={`${DATA_TABLE_TOKENS.nestedTh} text-right`}>AI Cost</th>
                                <th className={`${DATA_TABLE_TOKENS.nestedTh} text-right`}>Net Margin</th>
                            </tr>
                        </thead>
                        <tbody className={DATA_TABLE_TOKENS.tbody}>
                            {visibleRows.map((row, idx) => {
                                const isPositive = row.delta > 0;
                                const isZeroCostDirectHit = row.isCurationRow && (row.generationType === 'Direct Hit' || row.generationType === 'Clone') && (row.aiCostUsd ?? 0) === 0;
                                const dateStr = row.createdAt ? formatTxTimestamp(row.createdAt) : '—';

                                const tokenLabel = row.delta === 0
                                    ? '0T'
                                    : (isPositive ? `+${row.delta}T` : `${row.delta}T`);

                                const costStr = row.aiCostUsd !== null
                                    ? `${row.isCostEstimate ? '~' : ''}$${row.aiCostUsd.toFixed(4)}`
                                    : '—';

                                return (
                                    <tr key={row.id} className={DATA_TABLE_TOKENS.getDesktopRowClass(idx)}>
                                        <td className={`p-3 ${DATA_TABLE_TOKENS.monoCell} text-zinc-400 whitespace-nowrap`}>{dateStr}</td>
                                        <td className="p-3">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                {row.isCurationRow && renderProjectStatusBadge(row.projectStatus, false)}
                                                <span className={DATA_TABLE_TOKENS.primaryTitle}>{row.title}</span>
                                            </div>
                                            {row.subtitle && (
                                                <span className={`block ${DATA_TABLE_TOKENS.subtitle} font-normal mt-0.5`}>
                                                    {row.subtitle}
                                                </span>
                                            )}
                                        </td>
                                        <td className="p-3 text-xs whitespace-nowrap">
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                <Pill variant="outlined" size="xs" tone={row.categoryBadge.tone} className="shrink-0">
                                                    {row.categoryBadge.label}
                                                </Pill>
                                                {row.isCurationRow && row.generationType && (
                                                    <Pill
                                                        variant="outlined"
                                                        size="xs"
                                                        mono
                                                        tone={row.generationType === 'Direct Hit' ? 'primary' : 'neutral'}
                                                    >
                                                        {row.generationType}
                                                    </Pill>
                                                )}
                                            </div>
                                        </td>
                                        <td className={`p-3 ${DATA_TABLE_TOKENS.monoCell} text-right font-bold whitespace-nowrap ${
                                            isPositive ? 'text-emerald-400' : row.delta === 0 ? 'text-zinc-400' : 'text-zinc-200'
                                        }`}>
                                            {tokenLabel}
                                        </td>
                                        <td className={`p-3 ${DATA_TABLE_TOKENS.monoCell} text-right text-zinc-400 whitespace-nowrap`}>
                                            {row.balanceAfter !== null ? `${row.balanceAfter}T` : '—'}
                                        </td>
                                        <td className={`p-3 ${DATA_TABLE_TOKENS.monoCell} text-right whitespace-nowrap ${
                                            row.aiCostUsd === null
                                                ? 'text-zinc-600'
                                                : isZeroCostDirectHit
                                                    ? 'text-primary/90 font-semibold'
                                                    : 'text-red-400/80'
                                        }`}>
                                            {costStr}
                                        </td>
                                        <td className={`p-3 ${DATA_TABLE_TOKENS.monoCell} text-right whitespace-nowrap`}>
                                            {row.netMarginUsd === null ? (
                                                <span className="text-zinc-600">—</span>
                                            ) : row.isAdminBypass ? (
                                                <span className="text-zinc-400">
                                                    {formatSignedUsd(row.netMarginUsd, 4)}{' '}
                                                    <span className="text-[10px] text-zinc-500">(Sandbox)</span>
                                                </span>
                                            ) : (
                                                <span className={row.netMarginUsd >= 0 ? 'text-emerald-400 font-semibold' : 'text-red-400 font-semibold'}>
                                                    {formatSignedUsd(row.netMarginUsd, 2)}
                                                    {row.netMarginPct !== null ? (
                                                        <span className="text-[10px] text-zinc-400 font-normal ml-1">
                                                            ({row.netMarginPct.toFixed(0)}%)
                                                        </span>
                                                    ) : null}
                                                </span>
                                            )}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </ResponsiveTableFrame>
            )}

            {unifiedRows.length > visibleCount && (
                <div className="flex justify-center pt-1">
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        data-testid="admin-author-activity-show-more-btn"
                        onClick={() => setVisibleCount(prev => prev + ADMIN_LOG_PAGE_SIZE)}
                    >
                        Show more ({unifiedRows.length - visibleCount} remaining)
                    </Button>
                </div>
            )}
        </div>
    );
};

export interface DiscoveryLedgerTableProps {
    isLoading: boolean;
    filteredLedger: UserTelemetry[];
    expandedRow: string | null;
    toggleRow: (email: string) => void;
    onInspectUser?: (user: UserTelemetry) => void;
    getAuthorStackCounts?: (author: UserTelemetry) => AuthorStackCounts | null;
    isSmallScreen?: boolean;
    forceDesktop?: boolean;
}

export const DiscoveryLedgerTable: React.FC<DiscoveryLedgerTableProps> = ({
    isLoading,
    filteredLedger,
    expandedRow,
    toggleRow,
    onInspectUser,
    getAuthorStackCounts,
    isSmallScreen = false,
    forceDesktop = false,
}) => {
    const useCompact = useCompactTable(isSmallScreen, 1024, forceDesktop);
    const renderExpandedDetails = (user: UserTelemetry, totalActions: number) => (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8 text-sm">
            {/* Left Column: Curation Actions Summary */}
            <div className="space-y-3 sm:space-y-4 min-w-0">
                <h4 className="text-[10px] font-bold uppercase tracking-[0.2em] text-zinc-500">Curation Actions</h4>
                <div className="space-y-2">
                    <div className="flex justify-between gap-3 border-b border-zinc-800/50 pb-1">
                        <span className="text-zinc-400">Zcenes Curated:</span>
                        <span className="text-white font-mono shrink-0">{user.projectsCount}</span>
                    </div>
                    <div className="flex justify-between gap-3 border-b border-zinc-800/50 pb-1">
                        <span className="text-zinc-400">Actions Executed:</span>
                        <span className="text-white font-mono shrink-0">{user.actionTriggers.updateCount}</span>
                    </div>
                    <div className="flex justify-between gap-3 border-b border-zinc-800/50 pb-1">
                        <span className="text-zinc-400">Deep Cuts Opened:</span>
                        <span className="text-white font-mono shrink-0">{user.deepCutsOpened}</span>
                    </div>
                    {(user.preflightLookups?.calls ?? 0) > 0 && (
                        <div className="flex justify-between gap-3 border-b border-zinc-800/50 pb-1">
                            <span className="text-zinc-400">Pre-Flight Lookups:</span>
                            <span className="text-white font-mono shrink-0">
                                {user.preflightLookups!.calls}{' '}
                                <span className="text-red-400/80 text-xs">
                                    (${user.preflightLookups!.costUsd.toFixed(4)})
                                </span>
                            </span>
                        </div>
                    )}
                    {(user.deepWebConsults?.calls ?? 0) > 0 && (
                        <div className="flex justify-between gap-3 border-b border-zinc-800/50 pb-1">
                            <span className="text-zinc-400">Deep Web Consults:</span>
                            <span className="text-white font-mono shrink-0">
                                {user.deepWebConsults!.calls}{' '}
                                <span className="text-red-400/80 text-xs">
                                    (${user.deepWebConsults!.costUsd.toFixed(4)})
                                </span>
                            </span>
                        </div>
                    )}
                    {(() => {
                        const stackCounts = getAuthorStackCounts?.(user);
                        if (!stackCounts) return null;
                        return (
                            <div
                                className="flex justify-between gap-3 border-b border-zinc-800/50 pb-1"
                                data-testid={`author-stack-counts-${user.uid || user.email}`}
                            >
                                <span className="text-zinc-400">My Stack:</span>
                                <span className="text-white font-mono shrink-0">
                                    {stackCounts.isLoading ? (
                                        <span className="text-zinc-500">Loading...</span>
                                    ) : (
                                        <>
                                            {stackCounts.activeCount} active <span className="text-zinc-500">·</span> {stackCounts.archivedCount} archived
                                        </>
                                    )}
                                </span>
                            </div>
                        );
                    })()}
                    {(() => {
                        const walkthroughStatus = evaluateOnboardingStatus(user.onboardingProgress);
                        return (
                            <div
                                className="flex justify-between gap-3 border-b border-zinc-800/50 pb-1"
                                data-testid={`author-walkthrough-status-${user.uid || user.email}`}
                            >
                                <span className="text-zinc-400">Walkthrough:</span>
                                {walkthroughStatus.isComplete ? (
                                    <span
                                        className="text-emerald-400 font-mono shrink-0"
                                        title={walkthroughStatus.isLegacyComplete ? 'Completed pre-V49.8 (legacy 4-step)' : undefined}
                                    >
                                        5/5 Complete
                                    </span>
                                ) : (
                                    <span className="text-zinc-200 font-mono shrink-0 text-right">
                                        {walkthroughStatus.completedCount}/5
                                        {walkthroughStatus.nextStepLabel ? (
                                            <span className="text-zinc-500"> · Next: {walkthroughStatus.nextStepLabel}</span>
                                        ) : null}
                                        {walkthroughStatus.isReplaying ? (
                                            <span className="text-zinc-500"> (Replaying)</span>
                                        ) : null}
                                    </span>
                                )}
                            </div>
                        );
                    })()}
                    <div className="flex justify-between gap-3">
                        <span className="text-zinc-400">Total Actions:</span>
                        <span className="text-white font-mono font-bold shrink-0">{totalActions}</span>
                    </div>
                </div>
            </div>

            {/* Right Column: Top Artist Discoveries */}
            <div className="space-y-3 sm:space-y-4 min-w-0">
                <h4 className="text-[10px] font-bold uppercase tracking-[0.2em] text-zinc-500">Top Artist Discoveries (<span className="font-mono">{user.artistSearches.globalCount}</span> Total)</h4>
                <div className="space-y-2">
                    {user.artistSearches.topSearches.length === 0 ? (
                        <div className="text-xs text-zinc-500 italic">No root artists recorded yet.</div>
                    ) : (
                        user.artistSearches.topSearches.map((search, i) => (
                            <div key={i} className="flex justify-between gap-3 border-b border-zinc-800/50 pb-1">
                                <span className="text-zinc-300 truncate">{search.artistName}</span>
                                <span className="text-zinc-400 whitespace-nowrap shrink-0"><span className="font-mono">{search.count}</span> digs</span>
                            </div>
                        ))
                    )}
                </div>
            </div>

            {/* Full Width: Consolidated Unified Token Activity, Curations & Top-Up Receipts */}
            <div className="col-span-1 md:col-span-2 pt-4 border-t border-zinc-800/80 mt-1 min-w-0">
                <AuthorUnifiedActivityTable user={user} isSmallScreen={useCompact} forceDesktop={forceDesktop} />
            </div>

            {/* Full Width: Deep Connections Query Log (Admin Exclusive) */}
            <div className="col-span-1 md:col-span-2 pt-4 border-t border-zinc-800/80 mt-1 min-w-0">
                <DeepConnectionsQueryLog uid={user.uid} email={user.email} isSmallScreen={useCompact} forceDesktop={forceDesktop} />
            </div>
        </div>
    );

    if (isLoading && filteredLedger.length === 0) {
        return (
            <div className={`border border-zinc-800 bg-zinc-900/60 p-8 text-center text-zinc-500 text-sm italic ${RADIUS_TOKENS.frame}`}>
                <div className="flex items-center justify-center gap-3">
                    <span className="material-symbols-outlined animate-spin text-primary text-sm">progress_activity</span>
                    Querying discovery archive...
                </div>
            </div>
        );
    }

    if (filteredLedger.length === 0) {
        return (
            <div className={`border border-zinc-800 bg-zinc-900/60 p-8 text-center text-zinc-500 text-sm italic ${RADIUS_TOKENS.frame}`}>
                No Author records found in the discovery archive.
            </div>
        );
    }

    if (useCompact) {
        return (
            <ResponsiveTableFrame mode="mobile" data-testid="admin-authors-mobile-list">
                {filteredLedger.map((user, index) => {
                    const totalActions = user.actionTriggers.createCount + user.actionTriggers.updateCount + (user.preflightLookups?.calls || 0) + (user.deepWebConsults?.calls || 0);
                    const cost = user.hasExactCost ? user.exactCost : (user.cacheEfficiency.liveQueries * COST_PER_AI_CALL);
                    const costPrefix = user.hasExactCost ? '' : '~';
                    const authorIsAdmin = isAdminEmail(user.email);
                    const spentTokens = Math.max(0, Number(user.lifetimeTokensSpent) || 0);
                    const earnedGbp = authorIsAdmin ? 0 : tokensToGbp(spentTokens);
                    const earnedUsd = authorIsAdmin ? 0 : tokensToUsd(spentTokens);
                    const netMarginUsd = earnedUsd - cost;
                    const netMarginPct = !authorIsAdmin && earnedUsd > 0 ? (netMarginUsd / earnedUsd) * 100 : null;
                    const isExpanded = expandedRow === user.email;
                    const isFirst = index === 0;
                    const isLast = index === filteredLedger.length - 1;
                    const prevWasExpanded = index > 0 && expandedRow === filteredLedger[index - 1].email;
                    const headerSurface = isExpanded
                        ? 'bg-zinc-800/45'
                        : `${DATA_TABLE_TOKENS.zebraBg(index)} hover:bg-white/5`;
                    const headerClasses = [
                        'p-4 space-y-3 cursor-pointer transition-colors',
                        headerSurface,
                        index > 0 && !prevWasExpanded ? 'border-t border-zinc-800/50' : '',
                        isFirst ? 'rounded-t-[15px]' : '',
                        isLast && !isExpanded ? 'rounded-b-[15px]' : '',
                    ]
                        .filter(Boolean)
                        .join(' ');

                    return (
                        <div
                            key={user.email}
                            data-testid={`admin-author-card-${user.uid || user.email}`}
                        >
                            <div
                                onClick={() => toggleRow(user.email)}
                                className={headerClasses}
                            >
                                <div className="flex items-start justify-between gap-2">
                                    <div className="flex items-center gap-2 min-w-0 flex-1">
                                        <span className={`${DATA_TABLE_TOKENS.primaryTitle} truncate`}>{user.email}</span>
                                        {authorIsAdmin && (
                                            <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider rounded bg-zinc-800 text-zinc-300 border border-zinc-700 shrink-0">
                                                ADMIN
                                            </span>
                                        )}
                                    </div>
                                    <span className={`material-symbols-outlined !text-[20px] shrink-0 transition-colors ${isExpanded ? 'text-primary' : 'text-zinc-500'}`}>
                                        {isExpanded ? 'expand_less' : 'expand_more'}
                                    </span>
                                </div>

                                <div className="grid grid-cols-2 gap-2.5 pt-2.5 border-t border-zinc-800/60 text-xs font-mono tabular-nums">
                                    <div>
                                        <span className="block text-[9px] uppercase tracking-wider text-zinc-500 font-sans">Wallet</span>
                                        <span className="text-primary font-semibold">{user.tokenBalance ?? 0}T</span>
                                    </div>
                                    <div>
                                        <span className="block text-[9px] uppercase tracking-wider text-zinc-500 font-sans">Zcenes</span>
                                        <span className="text-white">{user.projectsCount}</span>
                                    </div>
                                    <div>
                                        <span className="block text-[9px] uppercase tracking-wider text-zinc-500 font-sans">Revenue (Spent)</span>
                                        {authorIsAdmin ? (
                                            <span className="text-zinc-500">$0.00 <span className="text-[10px]">(0T Bypass)</span></span>
                                        ) : (
                                            <div>
                                                <span className="text-emerald-400 font-semibold">£{earnedGbp.toFixed(2)}</span>
                                                <span className="block text-[10px] text-zinc-500">{spentTokens}T spent</span>
                                            </div>
                                        )}
                                    </div>
                                    <div>
                                        <span className="block text-[9px] uppercase tracking-wider text-zinc-500 font-sans">AI Cost / Margin</span>
                                        <span className="text-red-400/80 block">{costPrefix}${cost.toFixed(4)}</span>
                                        {authorIsAdmin ? (
                                            <span className="text-[10px] text-zinc-500">Sandbox R&amp;D</span>
                                        ) : spentTokens === 0 && cost === 0 ? (
                                            <span className="text-[10px] text-zinc-600">—</span>
                                        ) : (
                                            <span className={`text-[10px] font-semibold ${netMarginUsd >= 0 ? 'text-primary' : 'text-red-400'}`}>
                                                {formatSignedUsd(netMarginUsd, 2)}
                                                {netMarginPct !== null ? ` (${formatSignedPct(netMarginPct, 1)})` : ''}
                                            </span>
                                        )}
                                    </div>
                                </div>

                                {onInspectUser && (
                                    <Button
                                        type="button"
                                        variant="accent"
                                        size="md"
                                        iconPosition="left"
                                        fullWidth
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            onInspectUser(user);
                                        }}
                                        className="select-none"
                                        title={`Inspect ${user.email}'s live wallet and curated zcenes`}
                                    >
                                        <span className="material-symbols-outlined !text-[15px]">visibility</span>
                                        <span>Inspect Wallet</span>
                                    </Button>
                                )}
                            </div>

                            {isExpanded && (
                                <div
                                    className={`bg-zinc-950/90 border-t border-zinc-800 p-4 ${
                                        isLast ? 'rounded-b-[15px]' : 'border-b border-b-zinc-700/80'
                                    }`}
                                >
                                    {renderExpandedDetails(user, totalActions)}
                                </div>
                            )}
                        </div>
                    );
                })}
            </ResponsiveTableFrame>
        );
    }

    return (
        <ResponsiveTableFrame mode="desktop" data-testid="admin-authors-desktop-table">
            <table className="w-full text-left border-collapse min-w-[720px]">
                <thead>
                    <tr className={DATA_TABLE_TOKENS.theadRow}>
                        <th className={DATA_TABLE_TOKENS.th}>Author</th>
                        <th className={`${DATA_TABLE_TOKENS.th} text-center`}>Wallet</th>
                        <th className={`${DATA_TABLE_TOKENS.th} text-center`}>Zcenes</th>
                        <th className={`${DATA_TABLE_TOKENS.th} text-right`}>Revenue (Spent)</th>
                        <th className={`${DATA_TABLE_TOKENS.th} text-right`}>AI Cost</th>
                        <th className={`${DATA_TABLE_TOKENS.th} text-right`}>Net Margin</th>
                        <th className={`${DATA_TABLE_TOKENS.th} w-14 print:hidden`}></th>
                    </tr>
                </thead>
                <tbody className={DATA_TABLE_TOKENS.tbody}>
                    {filteredLedger.map((user, index) => {
                        const totalActions = user.actionTriggers.createCount + user.actionTriggers.updateCount + (user.preflightLookups?.calls || 0) + (user.deepWebConsults?.calls || 0);
                        const cost = user.hasExactCost ? user.exactCost : (user.cacheEfficiency.liveQueries * COST_PER_AI_CALL);
                        const costPrefix = user.hasExactCost ? '' : '~';
                        const authorIsAdmin = isAdminEmail(user.email);
                        const spentTokens = Math.max(0, Number(user.lifetimeTokensSpent) || 0);
                        const earnedGbp = authorIsAdmin ? 0 : tokensToGbp(spentTokens);
                        const earnedUsd = authorIsAdmin ? 0 : tokensToUsd(spentTokens);
                        const netMarginUsd = earnedUsd - cost;
                        const netMarginPct = !authorIsAdmin && earnedUsd > 0 ? (netMarginUsd / earnedUsd) * 100 : null;
                        const isExpanded = expandedRow === user.email;
                        const isLast = index === filteredLedger.length - 1;

                        return (
                            <React.Fragment key={user.email}>
                                <tr
                                    onClick={() => toggleRow(user.email)}
                                    className={
                                        isExpanded
                                            ? 'bg-zinc-800/45 border-b border-zinc-800 cursor-pointer transition-colors'
                                            : DATA_TABLE_TOKENS.getDesktopRowClass(index, { interactive: true, isLast })
                                    }
                                >
                                    <td className="py-3.5 px-3.5">
                                        <div className="flex items-center justify-between gap-3">
                                            <div className="flex items-center gap-2 min-w-0">
                                                <span className={`${DATA_TABLE_TOKENS.primaryTitle} truncate`}>{user.email}</span>
                                                {authorIsAdmin && (
                                                    <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider rounded bg-zinc-800 text-zinc-300 border border-zinc-700 shrink-0">
                                                        ADMIN
                                                    </span>
                                                )}
                                            </div>
                                            {onInspectUser && (
                                                <Button
                                                    type="button"
                                                    variant="accent"
                                                    size="sm"
                                                    iconPosition="left"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        onInspectUser(user);
                                                    }}
                                                    className="select-none print:hidden"
                                                    title={`Inspect ${user.email}'s live wallet and curated zcenes`}
                                                >
                                                    <span className="material-symbols-outlined !text-[13px]">visibility</span>
                                                    <span>Inspect Wallet</span>
                                                </Button>
                                            )}
                                        </div>
                                    </td>
                                    <td className={`py-3.5 px-3.5 text-center ${DATA_TABLE_TOKENS.monoCell} text-primary font-semibold whitespace-nowrap`}>
                                        {user.tokenBalance ?? 0}T
                                    </td>
                                    <td className={`py-3.5 px-3.5 text-center ${DATA_TABLE_TOKENS.monoCell} text-white`}>
                                        {user.projectsCount}
                                    </td>
                                    <td className={`py-3.5 px-3.5 text-right ${DATA_TABLE_TOKENS.monoCell} whitespace-nowrap`}>
                                        {authorIsAdmin ? (
                                            <div className="flex flex-col items-end">
                                                <span className="text-zinc-500">$0.00</span>
                                                <span className="text-[10px] text-zinc-600">0T Bypass</span>
                                            </div>
                                        ) : (
                                            <div className="flex flex-col items-end">
                                                <span className="text-emerald-400 font-semibold">
                                                    £{earnedGbp.toFixed(2)} <span className="text-zinc-400 font-normal">/ ~${earnedUsd.toFixed(2)}</span>
                                                </span>
                                                <span className="text-[10px] text-zinc-500">
                                                    {spentTokens}T spent ({user.lifetimeTokensPurchased ?? 0}T top-ups)
                                                </span>
                                            </div>
                                        )}
                                    </td>
                                    <td className={`py-3.5 px-3.5 text-right ${DATA_TABLE_TOKENS.monoCell} text-red-400/80 whitespace-nowrap`}>
                                        {costPrefix}${cost.toFixed(4)}
                                    </td>
                                    <td className={`py-3.5 px-3.5 text-right ${DATA_TABLE_TOKENS.monoCell} whitespace-nowrap`}>
                                        {authorIsAdmin ? (
                                            <div className="flex flex-col items-end">
                                                <span className="text-zinc-400">{formatSignedUsd(-cost, 4)}</span>
                                                <span className="text-[10px] text-zinc-500">Sandbox R&amp;D</span>
                                            </div>
                                        ) : spentTokens === 0 && cost === 0 ? (
                                            <span className="text-zinc-600">—</span>
                                        ) : (
                                            <div className="flex flex-col items-end">
                                                <span className={netMarginUsd >= 0 ? 'text-primary font-semibold' : 'text-red-400 font-semibold'}>
                                                    {formatSignedUsd(netMarginUsd, 2)}
                                                </span>
                                                {netMarginPct !== null && (
                                                    <span className={`text-[10px] font-bold ${netMarginUsd >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                                                        {formatSignedPct(netMarginPct, 1)} Margin
                                                    </span>
                                                )}
                                            </div>
                                        )}
                                    </td>
                                    <td className="py-3.5 px-3.5 text-center print:hidden">
                                        <span className={`material-symbols-outlined transition-colors ${isExpanded ? 'text-primary' : 'text-zinc-500'}`}>
                                            {isExpanded ? 'expand_less' : 'expand_more'}
                                        </span>
                                    </td>
                                </tr>
                                {isExpanded && (
                                     <tr className={`bg-zinc-950/90 ${!isLast ? 'border-b border-zinc-700/80' : ''}`}>
                                         <td colSpan={7} className="p-6">
                                             {renderExpandedDetails(user, totalActions)}
                                         </td>
                                     </tr>
                                )}
                            </React.Fragment>
                        );
                    })}
                </tbody>
            </table>
        </ResponsiveTableFrame>
    );
};


interface UsageAnalyticsPageProps {
    onNavigate: (view: View) => void;
    isActive: boolean;
    user: any;
    onLogoClick: () => void;
    isSmallScreen?: boolean;
    stackCount: number;
    isStackNew: boolean;
    onOpenStack: () => void;
    onLogout: () => void;
    onDeleteAccount: () => void;
    isAdmin?: boolean;
    isProfileOpen: boolean;
    setIsProfileOpen: (open: boolean) => void;
    isDeleteAccountModalOpen: boolean;
    setIsDeleteAccountModalOpen: (open: boolean) => void;
    isMenuOpen: boolean;
    setIsMenuOpen: (open: boolean) => void;
    onRestartWalkthrough?: () => void;
    onClose?: () => void;
    onNavigateMenu?: (path: string) => void;
    profile?: any;
    archivedStack?: StackItem[];
    onRestoreStackItem?: (docId: string) => Promise<void> | void;
    onPermanentDeleteStackItem?: (docId: string) => Promise<void> | void;
    requestedLedgerTab?: { tab: LedgerTabId; nonce: number } | null;
}

export const calculateTelemetryForUser = (
    email: string,
    onboardingProgress: any,
    projectDocs: any[],
    deepCutsOpened?: number,
    walletData?: {
        tokenBalance?: number;
        lifetimeTokensPurchased?: number;
        lifetimeTokensSpent?: number;
        preflightApiUsage?: Record<string, any>;
        deepWebApiUsage?: Record<string, any>;
    },
    uid?: string,
    txDocs?: any[]
): UserTelemetry => {
    let totalUpdates = 0;
    let totalLiveQueries = 0;
    let totalCacheHits = 0;
    let exactCost = 0;
    let uninstrumentedEstimatedCost = 0;
    let hasExactCost = false;
    const artistFrequencyMap: Record<string, number> = {};
    const projects: ProjectTelemetry[] = [];
    const parsedTransactions: LedgerTransactionRecord[] = [];
    const knownProjectIds = new Set<string>();
    const existingProjectsBySeed: Record<string, { id: string; matched: boolean }[]> = {};

    projectDocs.forEach((pDoc) => {
        const pData = pDoc.data();
        const projectId = pDoc.id;
        knownProjectIds.add(projectId);

        // Parse structural node/entity counts first to filter out unmapped "Untitled Zcene" draft shells
        let graphNodesCount = 0;
        if (pData.graphData) {
            try {
                const parsed = typeof pData.graphData === 'string' ? JSON.parse(pData.graphData) : pData.graphData;
                if (parsed && Array.isArray(parsed.nodes)) {
                    graphNodesCount = parsed.nodes.length;
                }
            } catch (e) {
                console.warn("Error parsing graphData for project:", pDoc.id, e);
            }
        }
        const activeNodesCount = typeof pData.activeNodesCount === 'number'
            ? pData.activeNodesCount
            : (Array.isArray(pData.activeNodes) ? pData.activeNodes.length : 0);
        const artistIdsCount = Array.isArray(pData.artistIds) ? pData.artistIds.length : 0;
        const labelIdsCount = Array.isArray(pData.labelIds) ? pData.labelIds.length : 0;
        const hasCacheKey = Boolean(pData.cacheKey && String(pData.cacheKey).trim());
        const hasSpendOrHistory = (typeof pData.tokensSpent === 'number' && pData.tokensSpent > 0) || Boolean(pData.apiUsage) || pData.status === 'deleted' || pData.status === 'trashed';

        const isUnmappedEmptyDraft =
            !hasSpendOrHistory &&
            graphNodesCount === 0 &&
            activeNodesCount === 0 &&
            artistIdsCount === 0 &&
            labelIdsCount === 0 &&
            !hasCacheKey &&
            pData.status !== 'curating';

        if (isUnmappedEmptyDraft) {
            return;
        }
        
        // 1. Calculate project name / seed fallback
        const projectName = typeof pData.name === 'string' ? pData.name.trim() : '';
        const seedStr = pData.seedArtists || '';
        const seeds = seedStr.split('::').map((s: string) => s.trim()).filter(Boolean);
        
        let displayTitle = "Unknown";
        if (projectName && projectName !== 'Untitled Zcene' && projectName !== seeds[0]) {
             displayTitle = projectName;
        } else if (seeds.length > 0) {
             displayTitle = cleanArtistDisplayName(seeds[0]);
        } else if (projectName) {
             displayTitle = projectName;
        }
        
        seeds.forEach((seed: string) => {
            artistFrequencyMap[seed] = (artistFrequencyMap[seed] || 0) + 1;
        });

        const canonicalSeed = cleanArtistDisplayName(seeds[0] || projectName || displayTitle);
        const seedKey = canonicalSeed.toLowerCase();
        if (seedKey && seedKey !== 'unknown') {
            if (!existingProjectsBySeed[seedKey]) existingProjectsBySeed[seedKey] = [];
            existingProjectsBySeed[seedKey].push({ id: pDoc.id, matched: false });
        }

        const projectLiveQueries = seeds.length || 1;
        const activeCount = activeNodesCount > 0 ? activeNodesCount : graphNodesCount;
        
        let projectCacheHits = 0;
        if (pData.anchorResolution && typeof pData.anchorResolution === 'object') {
            const hits = Number(pData.anchorResolution.cacheHits) || 0;
            const misses = Number(pData.anchorResolution.cacheMisses) || 0;
            projectCacheHits = hits;
            totalLiveQueries += (misses > 0 ? misses : (pData.generationType === 'Direct Hit' ? 0 : 1));
            totalCacheHits += hits;
            totalUpdates += (hits + misses);
        } else {
            projectCacheHits = Math.max(0, activeCount - projectLiveQueries);
            totalLiveQueries += (pData.generationType === 'Direct Hit' ? 0 : projectLiveQueries);
            totalCacheHits += (pData.generationType === 'Direct Hit' ? activeCount : projectCacheHits);
            totalUpdates += activeCount;
        }

        let projectExactCost = 0;
        let projectHasExactCost = false;
        let hasProCall = false;

        if (pData.apiUsage) {
            projectHasExactCost = true;
            for (const [model, usage] of Object.entries(pData.apiUsage)) {
                const u = usage as any;
                const reportedSum = (u.prompt || 0) + (u.candidates || 0);
                const total = u.total || reportedSum;
                const reasoningTokens = Math.max(0, total - reportedSum);

                if (model.includes('gemini-3.1-pro') || model.includes('gemini-1.5-pro')) {
                    hasProCall = true;
                    if (u.prompt > 128000) {
                        projectExactCost += (u.prompt / 1000000) * 7.00;
                        projectExactCost += ((u.candidates + reasoningTokens) / 1000000) * 21.00;
                    } else {
                        projectExactCost += (u.prompt / 1000000) * 3.50;
                        projectExactCost += ((u.candidates + reasoningTokens) / 1000000) * 10.50;
                    }
                } else if (model.includes('gemini-3.6-flash') || model.includes('gemini-3.5-flash') || model.includes('gemini-1.5-flash') || model.includes('flash')) {
                    projectExactCost += (u.prompt / 1000000) * 1.50;
                    projectExactCost += ((u.candidates + reasoningTokens) / 1000000) * 7.50;
                }
            }
            exactCost += projectExactCost;
            hasExactCost = true;
        }

        const projectDeepWebCost = computeApiUsageCostUsd(pData.deepWebApiUsage);

        let generationType = pData.generationType;
        let curationOnlyCost = 0;
        let cost = 0;
        let isEstimate = false;
        const hasFilters = !!(pData.discoveryFilters && pData.discoveryFilters !== '{}');

        let parsedScenes: any[] = [];
        if (pData.scenes) {
            try {
                parsedScenes = typeof pData.scenes === 'string' ? JSON.parse(pData.scenes) : pData.scenes;
            } catch {}
        }
        const hasSceneActiveFilters = (rawFilters: any): boolean => {
            if (!rawFilters || typeof rawFilters !== 'object') return false;
            return Object.values(rawFilters).some((val: any) => {
                if (Array.isArray(val)) return val.length > 0;
                if (typeof val === 'string') return val.trim().length > 0;
                if (typeof val === 'number') return Number.isFinite(val);
                if (typeof val === 'boolean') return val;
                return false;
            });
        };
        const parseSceneSeeds = (rawSeedArtists: any): string[] => {
            if (Array.isArray(rawSeedArtists)) {
                return rawSeedArtists.flatMap((x: any) => String(x || '').split('::')).map((x: string) => x.trim()).filter(Boolean);
            }
            if (typeof rawSeedArtists === 'string') {
                return rawSeedArtists.split('::').map((x: string) => x.trim()).filter(Boolean);
            }
            return [];
        };
        const activeParsedScenes = Array.isArray(parsedScenes) ? parsedScenes.filter(Boolean) : [];
        const sceneCount = activeParsedScenes.length > 0
            ? activeParsedScenes.length
            : (typeof pData.sceneCount === 'number' && Number.isFinite(pData.sceneCount) && pData.sceneCount > 0
                ? Math.floor(pData.sceneCount)
                : 1);

        const rootSeedsMap = new Map<string, string>();
        if (activeParsedScenes.length > 0) {
            activeParsedScenes.forEach((s: any) => {
                parseSceneSeeds(s.seedArtists).forEach((rawSeed: string) => {
                    const cleanName = cleanArtistDisplayName(rawSeed);
                    const key = cleanName.toLowerCase();
                    if (cleanName && key !== 'unknown' && key !== 'archived curation' && !rootSeedsMap.has(key)) {
                        rootSeedsMap.set(key, cleanName);
                    }
                });
            });
        } else {
            const rawList = seeds.length > 0 ? seeds : [canonicalSeed];
            rawList.forEach((rawSeed: string) => {
                const cleanName = cleanArtistDisplayName(rawSeed);
                const key = cleanName.toLowerCase();
                if (cleanName && key !== 'unknown' && key !== 'archived curation' && !rootSeedsMap.has(key)) {
                    rootSeedsMap.set(key, cleanName);
                }
            });
        }
        const rootSeeds = Array.from(rootSeedsMap.values());

        const multiScenePairsMap = new Map<string, string>();
        if (activeParsedScenes.length >= 2) {
            const scenePrimaryRootsMap = new Map<string, string>();
            activeParsedScenes.forEach((s: any) => {
                if (isAutoBridgeSceneForPricing(s, activeParsedScenes)) return;
                const sSeeds = parseSceneSeeds(s.seedArtists);
                if (sSeeds.length === 0) return;
                const primaryName = cleanArtistDisplayName(sSeeds[0]);
                const key = primaryName.toLowerCase();
                if (primaryName && key !== 'unknown' && key !== 'archived curation' && !scenePrimaryRootsMap.has(key)) {
                    scenePrimaryRootsMap.set(key, primaryName);
                }
            });
            const scenePrimaryRoots = Array.from(scenePrimaryRootsMap.values());
            for (let i = 0; i < scenePrimaryRoots.length; i += 1) {
                for (let j = i + 1; j < scenePrimaryRoots.length; j += 1) {
                    const sortedPair = [scenePrimaryRoots[i], scenePrimaryRoots[j]].sort((a, b) =>
                        a.toLowerCase().localeCompare(b.toLowerCase())
                    );
                    const label = `${sortedPair[0]} + ${sortedPair[1]}`;
                    const key = label.toLowerCase();
                    if (!multiScenePairsMap.has(key)) {
                        multiScenePairsMap.set(key, label);
                    }
                }
            }
        }
        const multiScenePairs = Array.from(multiScenePairsMap.values());
        const expectedTokenPrice = activeParsedScenes.length > 0
            ? computeBatchScenesTokenCost({
                batchScenes: activeParsedScenes,
                allBoardScenes: activeParsedScenes,
                hasActiveFilters: (s) => hasSceneActiveFilters(s.discoveryFilters),
              }).totalCost
            : computeBaseProjectTokenCost(Math.max(1, seeds.length), hasFilters);
        const hasMultiSeedScene = activeParsedScenes.length > 0
            ? activeParsedScenes.some((s: any) => {
                const sSeeds = parseSceneSeeds(s.seedArtists);
                const sFilters = hasSceneActiveFilters(s.discoveryFilters);
                return sSeeds.length > 1 || sFilters;
              })
            : (seeds.length > 1 || hasFilters);

        if (generationType) {
            if (generationType === "Direct Hit" || generationType === "Clone") {
                curationOnlyCost = 0;
                cost = projectDeepWebCost;
            } else if (projectHasExactCost) {
                curationOnlyCost = projectExactCost;
                cost = projectExactCost + projectDeepWebCost;
            } else {
                curationOnlyCost = projectLiveQueries * COST_PER_AI_CALL;
                cost = curationOnlyCost + projectDeepWebCost;
                isEstimate = true;
            }
        } else {
            generationType = "Direct Hit";
            if (hasMultiSeedScene) {
                generationType = "Complex Generation";
            } else if (hasProCall || (!projectHasExactCost && activeCount > projectLiveQueries)) {
                generationType = (activeCount > 1) ? "Root Generation" : "Direct Hit";
                if (hasProCall) generationType = "Root Generation";
            }
            
            curationOnlyCost = projectHasExactCost ? projectExactCost : (projectLiveQueries * COST_PER_AI_CALL);
            cost = curationOnlyCost + projectDeepWebCost;
            isEstimate = !projectHasExactCost;
            
            if (generationType === "Direct Hit" && !projectHasExactCost) {
                curationOnlyCost = 0;
                cost = projectDeepWebCost;
                isEstimate = false;
            }
        }

        if (isEstimate && curationOnlyCost > 0) {
            uninstrumentedEstimatedCost += curationOnlyCost;
        }

        const hasRecordedTokens = typeof pData.tokensSpent === 'number';
        const tokensSpent = hasRecordedTokens
            ? Math.max(0, Math.floor(Number(pData.tokensSpent) || 0))
            : 0;

        // Rule 43: Redact backend cache status from Standard User view
        const isComplexProject =
            generationType === 'Complex Generation' ||
            generationType === 'Filtered Live Synthesis' ||
            hasMultiSeedScene;

        const userFacingScope =
            generationType === 'Clone'
                ? 'Saved Shared Zcene'
                : isComplexProject
                    ? 'Multi-Root Zcene'
                    : 'Single-Root Zcene';

        const createdAt = extractTimestampMs(pData.createdAt);
        const status = pData.status === 'trashed' ? 'trashed' : (pData.status === 'deleted' ? 'deleted' : 'active');

        projects.push({
            id: pDoc.id,
            seedArtist: displayTitle,
            canonicalSeed,
            generationType,
            userFacingScope,
            tokensSpent,
            hasRecordedTokens,
            cost,
            curationOnlyCost,
            isEstimate,
            createdAt,
            status,
            isComplexProject,
            sceneCount,
            expectedTokenPrice,
            rootSeeds,
            multiScenePairs,
        });
    });

    // V41 / V42.2 Automatic Archive Reconciliation: Reconstitute hard-deleted runs from tokenTransactions
    if (Array.isArray(txDocs)) {
        txDocs.forEach((txDoc, idx) => {
            const tx = typeof txDoc.data === 'function' ? txDoc.data() : txDoc;
            const resolvedTxId = txDoc.id || tx.id || `tx_${idx}`;

            parsedTransactions.push({
                id: resolvedTxId,
                uid: tx.uid || uid,
                type: tx.type || 'spend_live_synthesis',
                delta: Number(tx.delta ?? tx.amount ?? 0),
                balanceAfter: typeof tx.balanceAfter === 'number' ? tx.balanceAfter : (tx.balanceAfter !== undefined ? Number(tx.balanceAfter) : null),
                tierId: tx.tierId,
                amountGbp: tx.amountGbp,
                projectId: tx.projectId,
                curationSessionId: tx.curationSessionId,
                seedArtist: tx.seedArtist,
                generationType: tx.generationType,
                costUsd: typeof tx.costUsd === 'number' ? tx.costUsd : undefined,
                apiUsage: tx.apiUsage,
                sunkCostUsd: typeof tx.sunkCostUsd === 'number' ? tx.sunkCostUsd : undefined,
                sunkApiUsage: tx.sunkApiUsage,
                description: tx.description || 'Token Activity',
                createdAt: tx.createdAt,
            });

            const isCurationSpend = 
                tx.type === 'spend_live_synthesis' || 
                tx.type === 'spend_direct_hit' || 
                (typeof tx.description === 'string' && (tx.description.toLowerCase().includes('zcene curation') || tx.description.toLowerCase().includes('zcene synthesis')));

            if (!isCurationSpend) return;

            const txProjectId = tx.projectId;
            if (txProjectId && knownProjectIds.has(txProjectId)) {
                return;
            }

            let seedName = tx.seedArtist || '';
            if (!seedName && typeof tx.description === 'string') {
                seedName = tx.description
                    .replace(/^Zcene\s+(?:Curation|Synthesis):\s*/i, '')
                    .replace(/\s*\((?:\d+T.*?|Admin\s+0T\s+Wallet\s+Bypass)\)$/i, '')
                    .trim();
            }
            if (!seedName) seedName = 'Archived Curation';
            const cleanSeed = cleanReceiptSeedLabel(seedName);
            const seedKey = cleanSeed.toLowerCase();

            if (!txProjectId && existingProjectsBySeed[seedKey]) {
                const unmatchedProject = existingProjectsBySeed[seedKey].find(p => !p.matched);
                if (unmatchedProject) {
                    unmatchedProject.matched = true;
                    return;
                }
            }

            const syntheticId = txProjectId || `archived_${resolvedTxId}`;
            if (knownProjectIds.has(syntheticId)) return;
            knownProjectIds.add(syntheticId);

            // Normalize split-debit project token total (e.g. 4T after 1T pre-flight -> 5T; 9T after 1T pre-flight -> 10T)
            const rawAbsDelta = Math.abs(Number(tx.delta ?? tx.amount ?? 5)) || 5;
            const descStr = typeof tx.description === 'string' ? tx.description : '';
            const hasPreFlightCredit = /after\s+1t\s+pre-flight/i.test(descStr) || rawAbsDelta === 4 || rawAbsDelta === 9;
            const tokensSpent = hasPreFlightCredit ? rawAbsDelta + 1 : rawAbsDelta;

            let generationType = tx.generationType;
            if (!generationType) {
                generationType = tx.type === 'spend_direct_hit' ? 'Direct Hit' : 'Root Generation';
            }

            let txCost = 0;
            let isEstimate = false;
            if (typeof tx.costUsd === 'number') {
                txCost = tx.costUsd;
            } else if (tx.apiUsage && Object.keys(tx.apiUsage).length > 0) {
                txCost = computeApiUsageCostUsd(tx.apiUsage);
            } else if (generationType === 'Direct Hit') {
                txCost = 0.0000;
            } else {
                txCost = COST_PER_AI_CALL;
                isEstimate = true;
            }

            if (txCost > 0) {
                exactCost += txCost;
                hasExactCost = true;
            }

            if (generationType === 'Direct Hit') {
                totalCacheHits += 10;
                totalUpdates += 10;
            } else {
                totalLiveQueries += 1;
                totalCacheHits += 9;
                totalUpdates += 10;
            }

            artistFrequencyMap[cleanSeed] = (artistFrequencyMap[cleanSeed] || 0) + 1;
            const createdAt = extractTimestampMs(tx.createdAt) || Date.now();

            projects.push({
                id: syntheticId,
                seedArtist: cleanSeed,
                canonicalSeed: cleanSeed,
                generationType,
                userFacingScope: tokensSpent >= TOKEN_PRICING.COMPLEX_QUERY ? 'Multi-Root Zcene' : 'Single-Root Zcene',
                tokensSpent,
                hasRecordedTokens: true,
                cost: txCost,
                curationOnlyCost: txCost,
                isEstimate,
                createdAt,
                status: 'archived',
                isArchived: true,
                isComplexProject:
                    generationType === 'Complex Generation' ||
                    generationType === 'Filtered Live Synthesis' ||
                    (generationType !== 'Direct Hit' && tokensSpent >= TOKEN_PRICING.COMPLEX_QUERY),
                sceneCount: 1,
                expectedTokenPrice: tokensSpent || TOKEN_PRICING.SINGLE_SEED,
                rootSeeds: cleanSeed && cleanSeed !== 'Archived Curation' ? [cleanSeed] : [],
                multiScenePairs: [],
            });
        });
    }

    // Aggregate pre-flight / escape-hatch Flash lookup micro-costs (including cancelled Box 4 lookups)
    let preflightCalls = 0;
    let preflightCostUsd = 0;
    if (walletData?.preflightApiUsage && typeof walletData.preflightApiUsage === 'object') {
        for (const [model, usage] of Object.entries(walletData.preflightApiUsage)) {
            if (!usage || typeof usage !== 'object') continue;
            const u = usage as any;
            const prompt = Number(u.prompt) || 0;
            const candidates = Number(u.candidates) || 0;
            const total = Number(u.total) || (prompt + candidates);
            const reasoningTokens = Math.max(0, total - (prompt + candidates));
            const calls = Math.max(0, Math.floor(Number(u.calls) || 0));
            preflightCalls += calls > 0 ? calls : (total > 0 ? 1 : 0);

            if (model.includes('gemini-3.1-pro') || model.includes('gemini-1.5-pro')) {
                preflightCostUsd += (prompt / 1_000_000) * 3.50;
                preflightCostUsd += ((candidates + reasoningTokens) / 1_000_000) * 10.50;
            } else {
                preflightCostUsd += (prompt / 1_000_000) * 1.50;
                preflightCostUsd += ((candidates + reasoningTokens) / 1_000_000) * 7.50;
            }
        }
        if (preflightCalls > 0 || preflightCostUsd > 0) {
            if (!hasExactCost && uninstrumentedEstimatedCost > 0) {
                exactCost += uninstrumentedEstimatedCost;
            }
            exactCost += preflightCostUsd;
            hasExactCost = true;
        }
    }

    // Aggregate Deep Connections (Deep Web) grounded consult micro-costs
    let deepWebCalls = 0;
    let deepWebCostUsd = 0;
    if (walletData?.deepWebApiUsage && typeof walletData.deepWebApiUsage === 'object') {
        for (const [model, usage] of Object.entries(walletData.deepWebApiUsage)) {
            if (!usage || typeof usage !== 'object') continue;
            const u = usage as any;
            const prompt = Number(u.prompt) || 0;
            const candidates = Number(u.candidates) || 0;
            const total = Number(u.total) || (prompt + candidates);
            const reasoningTokens = Math.max(0, total - (prompt + candidates));
            const calls = Math.max(0, Math.floor(Number(u.calls) || 0));
            deepWebCalls += calls > 0 ? calls : (total > 0 ? 1 : 0);

            if (model.includes('gemini-3.1-pro') || model.includes('gemini-1.5-pro')) {
                deepWebCostUsd += (prompt / 1_000_000) * 3.50;
                deepWebCostUsd += ((candidates + reasoningTokens) / 1_000_000) * 10.50;
            } else {
                deepWebCostUsd += (prompt / 1_000_000) * 1.50;
                deepWebCostUsd += ((candidates + reasoningTokens) / 1_000_000) * 7.50;
            }
        }
        if (deepWebCalls > 0 || deepWebCostUsd > 0) {
            if (!hasExactCost && uninstrumentedEstimatedCost > 0) {
                exactCost += uninstrumentedEstimatedCost;
            }
            exactCost += deepWebCostUsd;
            hasExactCost = true;
        }
    }

    projects.sort((a, b) => b.createdAt - a.createdAt);

    const sortedSearches = Object.entries(artistFrequencyMap)
        .map(([artistName, count]) => ({ artistName, count }))
        .sort((a, b) => b.count - a.count);

    const globalCount = Object.values(artistFrequencyMap).reduce((sum, count) => sum + count, 0);

    return {
        uid: uid || undefined,
        email,
        projectsCount: projects.length,
        actionTriggers: {
            createCount: projects.length,
            updateCount: totalUpdates
        },
        artistSearches: {
            globalCount,
            topSearches: sortedSearches.slice(0, 4)
        },
        cacheEfficiency: {
            liveQueries: totalLiveQueries,
            cacheHits: totalCacheHits
        },
        deepCutsOpened: deepCutsOpened || 0,
        onboardingProgress: onboardingProgress || {},
        exactCost,
        hasExactCost,
        preflightLookups: {
            calls: preflightCalls,
            costUsd: preflightCostUsd,
        },
        deepWebConsults: {
            calls: deepWebCalls,
            costUsd: deepWebCostUsd,
        },
        tokenBalance: Math.max(0, Math.floor(Number(walletData?.tokenBalance) || 0)),
        lifetimeTokensPurchased: Math.max(0, Math.floor(Number(walletData?.lifetimeTokensPurchased) || 0)),
        lifetimeTokensSpent: Math.max(0, Math.floor(Number(walletData?.lifetimeTokensSpent) || 0)),
        projects,
        transactions: parsedTransactions,
    };
};

const ACTIVITY_FILTER_PILLS: Array<{ id: ActivityFilterCategory; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'curations', label: 'Curations' },
    { id: 'deep_connections', label: 'Deep Web Q&A' },
    { id: 'topups_refunds', label: 'Top-Ups & Refunds' },
];

export const UsageAnalyticsPage: React.FC<UsageAnalyticsPageProps> = ({ 
    onNavigate, 
    isActive, 
    user,
    onLogoClick,
    isSmallScreen = false,
    stackCount,
    isStackNew,
    onOpenStack,
    onLogout,
    onDeleteAccount,
    isAdmin,
    isProfileOpen,
    setIsProfileOpen,
    isDeleteAccountModalOpen,
    setIsDeleteAccountModalOpen,
    isMenuOpen,
    setIsMenuOpen,
    onRestartWalkthrough,
    onClose,
    onNavigateMenu,
    profile,
    archivedStack = [],
    onRestoreStackItem,
    onPermanentDeleteStackItem,
    requestedLedgerTab = null,
}) => {
    const rawUseCompact = useCompactTable(isSmallScreen);
    const [searchTerm, setSearchTerm] = useState('');
    const [expandedRow, setExpandedRow] = useState<string | null>(null);
    const [simulateNormalUser, setSimulateNormalUser] = useState(false);
    const [inspectedAuthor, setInspectedAuthor] = useState<{ uid: string; email: string } | null>(null);
    const [activeLedgerTab, setActiveLedgerTab] = useState<LedgerTabId>('activity');
    const [activityFilter, setActivityFilter] = useState<ActivityFilterCategory>('all');
    const [activityVisibleCount, setActivityVisibleCount] = useState<number>(ACTIVITY_PAGE_SIZE);
    const [archiveVisibleCount, setArchiveVisibleCount] = useState<number>(ARCHIVE_PAGE_SIZE);
    const [jitVisibleCount, setJitVisibleCount] = useState<number>(ADMIN_LOG_PAGE_SIZE);
    const [failuresVisibleCount, setFailuresVisibleCount] = useState<number>(ADMIN_LOG_PAGE_SIZE);
    const [archiveSearchQuery, setArchiveSearchQuery] = useState<string>('');
    const [isArchiveSearchOpen, setIsArchiveSearchOpen] = useState<boolean>(false);
    const [stackItemToDelete, setStackItemToDelete] = useState<StackItem | null>(null);
    const [busyStackDocIds, setBusyStackDocIds] = useState<Record<string, boolean>>({});
    const [authorStackCache, setAuthorStackCache] = useState<Record<string, AuthorStackCacheEntry>>({});
    const [loadingStackUids, setLoadingStackUids] = useState<Record<string, boolean>>({});
    const authorStackCacheRef = useRef<Record<string, AuthorStackCacheEntry>>({});
    const loadingStackUidsRef = useRef<Record<string, boolean>>({});
    const isMountedRef = useRef(true);
    const authSessionEpochRef = useRef(0);
    const stackRequestSeqRef = useRef<Record<string, number>>({});
    const ledgerFetchSeqRef = useRef(0);
    const lastAuthUidRef = useRef<string | undefined>(user?.uid);
    const skipNextStalePreviewFetchRef = useRef(false);
    const isActiveRef = useRef(isActive);
    const previewStateRef = useRef({ simulateNormalUser, inspectedAuthor });
    const lastHandledLedgerRequestNonceRef = useRef<number | null>(null);
    const ledgerSectionRef = useRef<HTMLDivElement>(null);
    const pendingDeepLinkScrollRef = useRef(false);
    const [inspectedUserStack, setInspectedUserStack] = useState<StackItem[]>([]);
    const [isLoadingInspectedStack, setIsLoadingInspectedStack] = useState<boolean>(false);
    const [ledgerData, setLedgerData] = useState<UserTelemetry[]>([]);
    const [tokenTransactions, setTokenTransactions] = useState<TokenTransaction[]>([]);
    const [jitHeals, setJitHeals] = useState<JitHealRecord[]>([]);
    const [curationFailures, setCurationFailures] = useState<CurationFailureRecord[]>([]);
    const [deletedAccountTelemetry, setDeletedAccountTelemetry] = useState<DeletedAccountTelemetryRecord[]>([]);
    const [ttsSyntheses, setTtsSyntheses] = useState<TtsSynthesisRecord[]>([]);
    const [isJitEnabled, setIsJitEnabled] = useState<boolean>(true);
    const [isTogglingJit, setIsTogglingJit] = useState<boolean>(false);
    const [grantEmail, setGrantEmail] = useState<string>('');
    const [grantAmount, setGrantAmount] = useState<string>('10');
    const [grantReason, setGrantReason] = useState<string>('');
    const [isGrantingTokens, setIsGrantingTokens] = useState<boolean>(false);
    const [grantFeedback, setGrantFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const containerRef = useRef<HTMLDivElement>(null);

    authorStackCacheRef.current = authorStackCache;
    isActiveRef.current = isActive;
    previewStateRef.current = { simulateNormalUser, inspectedAuthor };

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
        };
    }, []);

    useEffect(() => {
        if (!isActive) {
            skipNextStalePreviewFetchRef.current = false;
        }
    }, [isActive]);

    // Strictly above fetchLedger's useEffect so authSessionEpochRef increments before fresh fetches run on auth switch
    useEffect(() => {
        if (lastAuthUidRef.current === user?.uid) return;
        lastAuthUidRef.current = user?.uid;
        authSessionEpochRef.current += 1;
        authorStackCacheRef.current = {};
        loadingStackUidsRef.current = {};
        stackRequestSeqRef.current = {};

        const hadDirtyPreviewState =
            previewStateRef.current.simulateNormalUser ||
            previewStateRef.current.inspectedAuthor !== null;
        skipNextStalePreviewFetchRef.current = Boolean(isActiveRef.current && hadDirtyPreviewState);

        setAuthorStackCache({});
        setLoadingStackUids({});
        setInspectedUserStack([]);
        setIsLoadingInspectedStack(false);
        setExpandedRow(null);
        setSimulateNormalUser(false);
        setInspectedAuthor(null);
        pendingDeepLinkScrollRef.current = false;
        setActiveLedgerTab('activity');
        setArchiveSearchQuery('');
        setIsArchiveSearchOpen(false);
        setJitVisibleCount(ADMIN_LOG_PAGE_SIZE);
        setFailuresVisibleCount(ADMIN_LOG_PAGE_SIZE);
    }, [user?.uid]);

    // One-shot deep-link handler (e.g., from MyStackDialog "Stack Archive" footer link)
    useEffect(() => {
        if (!requestedLedgerTab) return;
        if (lastHandledLedgerRequestNonceRef.current === requestedLedgerTab.nonce) return;
        lastHandledLedgerRequestNonceRef.current = requestedLedgerTab.nonce;
        pendingDeepLinkScrollRef.current = true;

        setActiveLedgerTab(requestedLedgerTab.tab);
        setArchiveSearchQuery('');
        setIsArchiveSearchOpen(false);

        if (isAdmin && user?.uid) {
            setInspectedAuthor({
                uid: user.uid,
                email: user.email || '',
            });
            setSimulateNormalUser(true);
        }
    }, [requestedLedgerTab, isAdmin, user?.uid, user?.email]);

    const loadAuthorStack = useCallback(async (
        uid: string,
        options?: { forceRefresh?: boolean }
    ): Promise<AuthorStackCacheEntry | null> => {
        if (!uid) return null;
        const forceRefresh = Boolean(options?.forceRefresh);
        if (!forceRefresh) {
            const cached = authorStackCacheRef.current[uid];
            if (cached) return cached;
            if (loadingStackUidsRef.current[uid]) return null;
        }

        const epoch = authSessionEpochRef.current;
        const seq = (stackRequestSeqRef.current[uid] || 0) + 1;
        stackRequestSeqRef.current[uid] = seq;
        const isLatest = () =>
            isMountedRef.current &&
            epoch === authSessionEpochRef.current &&
            seq === stackRequestSeqRef.current[uid];

        loadingStackUidsRef.current[uid] = true;
        setLoadingStackUids(prev => (prev[uid] ? prev : { ...prev, [uid]: true }));
        try {
            const stackSnap = await getDocs(collection(db, 'users', uid, 'stack'));
            if (!isLatest()) return null;

            const items: StackItem[] = (stackSnap?.docs || []).map((d) => ({
                ...(d.data() as StackItem),
                docId: d.id,
            }));
            const { active, archived } = partitionStackItems(items);
            const entry: AuthorStackCacheEntry = {
                items,
                activeCount: active.length,
                archivedCount: archived.length,
            };
            authorStackCacheRef.current = { ...authorStackCacheRef.current, [uid]: entry };
            setAuthorStackCache(prev => ({ ...prev, [uid]: entry }));
            return entry;
        } catch (err) {
            console.warn('[UsageAnalyticsPage] Could not query author stack:', uid, err);
            return null;
        } finally {
            if (isLatest()) {
                delete loadingStackUidsRef.current[uid];
                setLoadingStackUids(prev => {
                    if (!prev[uid]) return prev;
                    const next = { ...prev };
                    delete next[uid];
                    return next;
                });
            }
        }
    }, []);

    const activeUserEmail = user?.email || 'sandbox@zcene.online';
    const isNormalUserView = !isAdmin || simulateNormalUser;

    const triggerTopUp = useCallback((tierId?: TokenTopUpTierId) => {
        if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('open-topup-modal', { detail: { tierId: tierId || 'gbp_10' } }));
        }
    }, []);

    const fetchLedger = useCallback(async () => {
        if (!user) return;
        const epoch = authSessionEpochRef.current;
        const fetchSeq = ++ledgerFetchSeqRef.current;
        const isLatestLedgerFetch = () =>
            isMountedRef.current &&
            epoch === authSessionEpochRef.current &&
            fetchSeq === ledgerFetchSeqRef.current;

        setIsLoading(true);
        setError(null);
        try {
            let telemetryList: UserTelemetry[] = [];
            
            if (!isLatestLedgerFetch()) return;
            if (isAdmin && !simulateNormalUser) {
                const usersSnap = await getDocs(collection(db, 'users'));
                const userPromises = usersSnap.docs.map(async (uDoc) => {
                    const uData = uDoc.data();
                    const email = uData.email || uDoc.id;
                    
                    const [projectsSnap, txSnap] = await Promise.all([
                        getDocs(collection(db, 'users', uDoc.id, 'projects')),
                        getDocs(query(collection(db, 'users', uDoc.id, 'tokenTransactions'), orderBy('createdAt', 'desc'), limit(500))).catch(() => null),
                    ]);
                    
                    return calculateTelemetryForUser(
                        email,
                        uData.onboardingProgress,
                        projectsSnap.docs,
                        uData.deepCutsOpened,
                        {
                            tokenBalance: uData.tokenBalance,
                            lifetimeTokensPurchased: uData.lifetimeTokensPurchased,
                            lifetimeTokensSpent: uData.lifetimeTokensSpent,
                            preflightApiUsage: uData.preflightApiUsage,
                            deepWebApiUsage: uData.deepWebApiUsage,
                        },
                        uDoc.id,
                        txSnap ? txSnap.docs : []
                    );
                });
                telemetryList = await Promise.all(userPromises);
                setTokenTransactions([]);
            } else {
                let targetUid = user.uid;
                let targetEmail = user.email || 'sandbox@zcene.online';

                if (isAdmin && simulateNormalUser) {
                    const desiredEmail = inspectedAuthor?.email || DEFAULT_CUSTOMER_EMAIL;
                    targetEmail = desiredEmail;

                    if (inspectedAuthor && inspectedAuthor.uid) {
                        targetUid = inspectedAuthor.uid;
                    } else {
                        const candidate = ledgerData.find(l => l.email?.toLowerCase() === desiredEmail.toLowerCase() && l.uid) ||
                                          ledgerData.find(l => !isAdminEmail(l.email) && l.uid);
                        if (candidate && candidate.uid) {
                            targetUid = candidate.uid;
                            targetEmail = candidate.email;
                            setInspectedAuthor({ uid: candidate.uid, email: candidate.email });
                        } else {
                            try {
                                const userMatchSnap = await getDocs(
                                    query(collection(db, 'users'), where('email', '==', desiredEmail), limit(1))
                                );
                                if (!userMatchSnap.empty) {
                                    targetUid = userMatchSnap.docs[0].id;
                                    targetEmail = userMatchSnap.docs[0].data()?.email || desiredEmail;
                                    setInspectedAuthor({ uid: targetUid, email: targetEmail });
                                } else {
                                    const anyUsersSnap = await getDocs(query(collection(db, 'users'), limit(10)));
                                    const nonAdminDoc = anyUsersSnap.docs.find(d => !isAdminEmail(d.data()?.email || d.id));
                                    if (nonAdminDoc) {
                                        targetUid = nonAdminDoc.id;
                                        targetEmail = nonAdminDoc.data()?.email || nonAdminDoc.id;
                                        setInspectedAuthor({ uid: targetUid, email: targetEmail });
                                    }
                                }
                            } catch (resolveErr) {
                                console.warn('[UsageAnalyticsPage] Could not resolve preview user UID by email:', resolveErr);
                            }
                        }
                    }
                }

                const shouldInspectOtherStack = Boolean(isAdmin && simulateNormalUser && targetUid && targetUid !== user.uid);
                if (shouldInspectOtherStack) {
                    setIsLoadingInspectedStack(true);
                }

                const userDocRef = doc(db, 'users', targetUid);
                const [userDocSnap, projectsSnap, txSnap, inspectedStackSnap] = await Promise.all([
                    getDoc(userDocRef),
                    getDocs(collection(db, 'users', targetUid, 'projects')),
                    getDocs(query(collection(db, 'users', targetUid, 'tokenTransactions'), orderBy('createdAt', 'desc'), limit(500))).catch(() => null),
                    shouldInspectOtherStack
                        ? getDocs(collection(db, 'users', targetUid, 'stack')).catch(() => null)
                        : Promise.resolve(null),
                ]);

                if (!isLatestLedgerFetch()) return;

                if (shouldInspectOtherStack) {
                    if (inspectedStackSnap) {
                        const parsedStack: StackItem[] = (inspectedStackSnap.docs || []).map((d) => ({
                            ...(d.data() as StackItem),
                            docId: d.id,
                        }));
                        const { active, archived } = partitionStackItems(parsedStack);
                        const entry: AuthorStackCacheEntry = {
                            items: parsedStack,
                            activeCount: active.length,
                            archivedCount: archived.length,
                        };
                        authorStackCacheRef.current = { ...authorStackCacheRef.current, [targetUid]: entry };
                        setAuthorStackCache(prev => ({ ...prev, [targetUid]: entry }));
                        setInspectedUserStack(parsedStack);
                    } else {
                        setInspectedUserStack([]);
                    }
                    setIsLoadingInspectedStack(false);
                } else {
                    setInspectedUserStack([]);
                    setIsLoadingInspectedStack(false);
                }

                const uData = userDocSnap.exists() ? userDocSnap.data() : {
                    email: targetEmail,
                    displayName: '',
                    onboardingProgress: {}
                };
                
                const singleTelemetry = calculateTelemetryForUser(
                    uData.email || targetEmail,
                    uData.onboardingProgress,
                    projectsSnap.docs,
                    uData.deepCutsOpened,
                    {
                        tokenBalance: uData.tokenBalance,
                        lifetimeTokensPurchased: uData.lifetimeTokensPurchased,
                        lifetimeTokensSpent: uData.lifetimeTokensSpent,
                        preflightApiUsage: uData.preflightApiUsage,
                        deepWebApiUsage: uData.deepWebApiUsage,
                    },
                    targetUid,
                    txSnap ? txSnap.docs : []
                );
                telemetryList = [singleTelemetry];

                if (txSnap) {
                    const parsedTxs: TokenTransaction[] = txSnap.docs.map(d => {
                        const t = d.data();
                        return {
                            id: d.id,
                            uid: t.uid || targetUid,
                            type: t.type || 'spend_live_synthesis',
                            delta: Number(t.delta ?? t.amount ?? 0),
                            balanceAfter: Number(t.balanceAfter) || 0,
                            tierId: t.tierId,
                            amountGbp: t.amountGbp,
                            projectId: t.projectId,
                            curationSessionId: t.curationSessionId,
                            description: t.description || 'Token activity',
                            createdAt: t.createdAt,
                        };
                    });
                    setTokenTransactions(parsedTxs);
                } else {
                    setTokenTransactions([]);
                }
            }
            
            if (!isLatestLedgerFetch()) return;
            setLedgerData(telemetryList);

            // Fetch JIT Auto-Healing Telemetry (Admin View Only)
            if (!isLatestLedgerFetch()) return;
            if (isAdmin && !simulateNormalUser) {
                try {
                    const systemSettingsRef = doc(db, 'adminLedger', 'system');
                    const systemSettingsSnap = await getDoc(systemSettingsRef);
                    if (systemSettingsSnap.exists() && typeof systemSettingsSnap.data()?.jitEnabled === 'boolean') {
                        setIsJitEnabled(systemSettingsSnap.data()?.jitEnabled);
                    } else {
                        setIsJitEnabled(true);
                    }

                    const healsRef = collection(db, 'adminLedger', 'system', 'jitHeals');
                    const healsQuery = query(healsRef, orderBy('timestamp', 'desc'), limit(100));
                    const healsSnap = await getDocs(healsQuery);
                    const parsedHeals: JitHealRecord[] = healsSnap.docs.map(d => {
                        const hData = d.data();
                        let ts = Date.now();
                        if (hData.timestamp?.toMillis) {
                            ts = hData.timestamp.toMillis();
                        } else if (hData.healedAtMs) {
                            ts = hData.healedAtMs;
                        } else if (hData.timestamp?.seconds) {
                            ts = hData.timestamp.seconds * 1000;
                        }
                        return {
                            id: d.id,
                            entityId: hData.entityId || d.id,
                            rawEntityId: hData.rawEntityId || hData.entityId || d.id,
                            entityType: hData.entityType || 'artist',
                            displayName: hData.displayName || hData.entityId || d.id,
                            callerUid: hData.callerUid || 'anonymous',
                            callerEmail: hData.callerEmail || 'guest@zcene.online',
                            projectId: hData.projectId || null,
                            projectName: hData.projectName || null,
                            totalTokens: hData.totalTokens || 0,
                            promptTokens: hData.promptTokens || 0,
                            candidatesTokens: hData.candidatesTokens || 0,
                            costUsd: hData.costUsd || 0,
                            timestamp: ts
                        };
                    });
                    setJitHeals(parsedHeals);
                } catch (healErr: any) {
                    console.warn("[UsageAnalyticsPage] Could not query JIT heals collection or settings:", healErr.message);
                }

                try {
                    const failuresRef = collection(db, 'adminLedger', 'system', 'curationFailures');
                    const failuresQuery = query(failuresRef, orderBy('occurredAtMs', 'desc'), limit(100));
                    const failuresSnap = await getDocs(failuresQuery);
                    const parsedFailures: CurationFailureRecord[] = failuresSnap.docs.map(d => {
                        const fData = d.data();
                        let ts = Date.now();
                        if (typeof fData.occurredAtMs === 'number') {
                            ts = fData.occurredAtMs;
                        } else if (fData.createdAt?.toMillis) {
                            ts = fData.createdAt.toMillis();
                        } else if (fData.createdAt?.seconds) {
                            ts = fData.createdAt.seconds * 1000;
                        }
                        return {
                            id: d.id,
                            source: fData.source || 'column3_worker_error',
                            uid: fData.uid || 'unknown',
                            userEmail: fData.userEmail || null,
                            projectId: fData.projectId || null,
                            projectName: fData.projectName || null,
                            seedArtists: fData.seedArtists || null,
                            jobId: fData.jobId || null,
                            curationSessionId: fData.curationSessionId || null,
                            sceneId: fData.sceneId || null,
                            tokensRefunded: Number(fData.tokensRefunded) || 0,
                            isFullRefund: Boolean(fData.isFullRefund),
                            reason: fData.reason || 'Curation Error Auto-Refund',
                            errorCode: fData.errorCode || null,
                            errorMessage: fData.errorMessage || null,
                            sunkTotalTokens: Number(fData.sunkTotalTokens) || 0,
                            sunkCostUsd: Number(fData.sunkCostUsd) || 0,
                            timestamp: ts,
                        };
                    });
                    setCurationFailures(parsedFailures);
                } catch (failErr: any) {
                    console.warn("[UsageAnalyticsPage] Could not query curationFailures collection:", failErr.message);
                    setCurationFailures([]);
                }
                try {
                    const deletedTelemetryRef = collection(db, 'adminLedger', 'system', 'deletedAccountTelemetry');
                    const deletedSnap = await getDocs(deletedTelemetryRef);
                    const parsedDeleted: DeletedAccountTelemetryRecord[] = deletedSnap.docs.map(d => {
                        const dt = d.data() || {};
                        return {
                            id: d.id,
                            deletedAtMs: typeof dt.deletedAtMs === 'number' ? dt.deletedAtMs : 0,
                            lifetimeTokensPurchased: Math.max(0, Number(dt.lifetimeTokensPurchased) || 0),
                            lifetimeTokensSpent: Math.max(0, Number(dt.lifetimeTokensSpent) || 0),
                            forfeitedTokenBalance: Math.max(0, Number(dt.forfeitedTokenBalance) || 0),
                            totalAiCostUsd: Math.max(0, Number(dt.totalAiCostUsd) || 0),
                            totalCurations: Math.max(0, Number(dt.totalCurations) || 0),
                            directHitCurations: Math.max(0, Number(dt.directHitCurations) || 0),
                        };
                    });
                    setDeletedAccountTelemetry(parsedDeleted);
                } catch (delErr: any) {
                    console.warn("[UsageAnalyticsPage] Could not query deletedAccountTelemetry collection:", delErr.message);
                    setDeletedAccountTelemetry([]);
                }
                try {
                    const ttsRef = collection(db, 'adminLedger', 'system', 'ttsSyntheses');
                    const ttsQuery = query(ttsRef, orderBy('createdAtMs', 'desc'));
                    const ttsSnap = await getDocs(ttsQuery);
                    if (!isLatestLedgerFetch()) return;
                    const parsedTts: TtsSynthesisRecord[] = ttsSnap.docs.map(d => {
                        const tr = d.data() || {};
                        let createdAtMs = 0;
                        if (typeof tr.createdAtMs === 'number') {
                            createdAtMs = tr.createdAtMs;
                        } else if (tr.createdAt?.toMillis) {
                            createdAtMs = tr.createdAt.toMillis();
                        } else if (tr.createdAt?.seconds) {
                            createdAtMs = tr.createdAt.seconds * 1000;
                        }
                        return {
                            id: d.id,
                            voiceId: typeof tr.voiceId === 'string' ? tr.voiceId : 'en-US-Chirp3-HD-Charon',
                            characterCount: Math.max(0, Number(tr.characterCount) || 0),
                            chunkCount: Math.max(0, Number(tr.chunkCount) || 0),
                            byteLength: Math.max(0, Number(tr.byteLength) || 0),
                            costUsd: Math.max(0, Number(tr.costUsd) || 0),
                            isAdmin: Boolean(tr.isAdmin),
                            audioHashPrefix: typeof tr.audioHashPrefix === 'string' ? tr.audioHashPrefix : '',
                            createdAtMs,
                        };
                    });
                    setTtsSyntheses(parsedTts);
                } catch (ttsErr: any) {
                    console.warn("[UsageAnalyticsPage] Could not query ttsSyntheses collection:", ttsErr.message);
                    if (isLatestLedgerFetch()) {
                        setTtsSyntheses([]);
                    }
                }
            } else {
                setJitHeals([]);
                setCurationFailures([]);
                setDeletedAccountTelemetry([]);
                setTtsSyntheses([]);
            }
        } catch (err: any) {
            if (!isLatestLedgerFetch()) return;
            console.error("Error fetching ledger data:", err);
            setError("Failed to query discovery archive: " + (err.message || String(err)));
        } finally {
            if (isLatestLedgerFetch()) {
                setIsLoading(false);
            }
        }
    }, [user, isAdmin, simulateNormalUser, inspectedAuthor]);

    const handleToggleJit = async () => {
        if (!isAdmin || isTogglingJit) return;
        setIsTogglingJit(true);
        try {
            const nextState = !isJitEnabled;
            const systemSettingsRef = doc(db, 'adminLedger', 'system');
            await setDoc(systemSettingsRef, {
                jitEnabled: nextState,
                updatedAt: serverTimestamp(),
                updatedBy: user?.email || 'admin'
            }, { merge: true });
            setIsJitEnabled(nextState);
        } catch (err: any) {
            console.error("[UsageAnalyticsPage] Failed to toggle JIT kill switch:", err);
        } finally {
            setIsTogglingJit(false);
        }
    };

    useEffect(() => {
        if (!isActive) return;
        if (skipNextStalePreviewFetchRef.current) {
            skipNextStalePreviewFetchRef.current = false;
            return;
        }
        fetchLedger();
    }, [isActive, fetchLedger, profile?.tokenBalance]);

    useEffect(() => {
        if (
            isActive &&
            !pendingDeepLinkScrollRef.current &&
            containerRef.current &&
            typeof containerRef.current.scrollTo === 'function'
        ) {
            containerRef.current.scrollTo(0, 0);
        }
    }, [isActive]);

    useEffect(() => {
        if (
            !isActive ||
            !isNormalUserView ||
            !pendingDeepLinkScrollRef.current ||
            !requestedLedgerTab ||
            activeLedgerTab !== requestedLedgerTab.tab ||
            !ledgerSectionRef.current
        ) {
            return;
        }
        const rafId = window.requestAnimationFrame(() => {
            if (!isMountedRef.current || !pendingDeepLinkScrollRef.current) return;
            const targetEl = ledgerSectionRef.current;
            if (!targetEl) return;
            pendingDeepLinkScrollRef.current = false;
            if (typeof targetEl.scrollIntoView === 'function') {
                targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        });
        return () => window.cancelAnimationFrame(rafId);
    }, [isActive, isNormalUserView, activeLedgerTab, requestedLedgerTab]);

    const filteredLedger = useMemo(() => {
        if (isNormalUserView) {
            return ledgerData;
        }
        return ledgerData.filter(u => 
            u.email.toLowerCase().includes(searchTerm.toLowerCase())
        );
    }, [searchTerm, isNormalUserView, ledgerData]);

    const currentUserTelemetry = filteredLedger[0] || ledgerData[0] || null;
    const liveTokenBalance = (isAdmin && simulateNormalUser)
        ? Math.max(0, Math.floor(Number(currentUserTelemetry?.tokenBalance ?? 0)))
        : Math.max(0, Math.floor(Number(profile?.tokenBalance ?? currentUserTelemetry?.tokenBalance ?? 0)));
    const liveLifetimePurchased = (isAdmin && simulateNormalUser)
        ? Math.max(0, Math.floor(Number(currentUserTelemetry?.lifetimeTokensPurchased ?? 0)))
        : Math.max(0, Math.floor(Number(profile?.lifetimeTokensPurchased ?? currentUserTelemetry?.lifetimeTokensPurchased ?? 0)));
    const liveLifetimeSpent = (isAdmin && simulateNormalUser)
        ? Math.max(0, Math.floor(Number(currentUserTelemetry?.lifetimeTokensSpent ?? 0)))
        : Math.max(0, Math.floor(Number(profile?.lifetimeTokensSpent ?? currentUserTelemetry?.lifetimeTokensSpent ?? 0)));
    const liveOnboardingProgress = (isAdmin && simulateNormalUser)
        ? currentUserTelemetry?.onboardingProgress
        : (profile?.onboardingProgress ?? currentUserTelemetry?.onboardingProgress);
    const liveWalkthroughStatus = useMemo(
        () => evaluateOnboardingStatus(liveOnboardingProgress),
        [liveOnboardingProgress]
    );

    const aggregateMetrics = useMemo(
        () => computeAggregateMetrics(ledgerData, jitHeals, curationFailures, deletedAccountTelemetry, ttsSyntheses),
        [ledgerData, jitHeals, curationFailures, deletedAccountTelemetry, ttsSyntheses]
    );

    const unifiedUserRows = useMemo(
        () => buildUnifiedActivityRows(currentUserTelemetry, currentUserTelemetry?.transactions ?? tokenTransactions),
        [currentUserTelemetry, tokenTransactions]
    );

    const filteredUserRows = useMemo(() => {
        if (activityFilter === 'all') return unifiedUserRows;
        return unifiedUserRows.filter((r) => r.filterCategory === activityFilter);
    }, [unifiedUserRows, activityFilter]);

    const isInspectingOtherUser = Boolean(
        isAdmin &&
        simulateNormalUser &&
        (
            (inspectedAuthor?.uid && inspectedAuthor.uid !== user?.uid) ||
            (currentUserTelemetry?.uid && currentUserTelemetry.uid !== user?.uid) ||
            (inspectedAuthor?.email && user?.email && inspectedAuthor.email.toLowerCase() !== user.email.toLowerCase())
        )
    );

    const inspectedIdentifier = isInspectingOtherUser
        ? (inspectedAuthor?.email || currentUserTelemetry?.email || DEFAULT_CUSTOMER_EMAIL)
        : null;
    const activeTabLabel = activeLedgerTab === 'stack_archive' ? 'Stack Archive' : 'Token Activity';
    const resolvedAnalyticsPrintTitle = !isNormalUserView
        ? 'Discovery Ledger - Admin'
        : inspectedIdentifier
            ? `Discovery Ledger - ${inspectedIdentifier} - ${activeTabLabel}`
            : `Discovery Ledger - ${activeTabLabel}`;
    const activeFilterLabel = ACTIVITY_FILTER_PILLS.find((p) => p.id === activityFilter)?.label || 'All';
    const printMastheadSubtitle = !isNormalUserView
        ? 'EXECUTIVE P&L'
        : inspectedIdentifier
            ? `${inspectedIdentifier} · ${activeTabLabel.toUpperCase()}`
            : activeLedgerTab === 'activity'
                ? `${activeTabLabel.toUpperCase()} (${activeFilterLabel.toUpperCase()})`
                : archiveSearchQuery.trim()
                    ? `${activeTabLabel.toUpperCase()} · FILTERED`
                    : activeTabLabel.toUpperCase();

    const { isPrinting, handlePrint } = usePrintDocument({
        title: resolvedAnalyticsPrintTitle,
        fallbackTitle: 'Discovery Ledger',
        flushStateBeforePrint: true,
        onBeforePrint: () => {
            setIsArchiveSearchOpen(false);
            return true;
        },
    });

    const useCompact = isPrinting ? false : rawUseCompact;

    const visibleActivityRows = useMemo(
        () => (isPrinting ? filteredUserRows : filteredUserRows.slice(0, activityVisibleCount)),
        [filteredUserRows, activityVisibleCount, isPrinting]
    );

    const displayedArchivedStack = useMemo(() => {
        if (isInspectingOtherUser) {
            return partitionStackItems(inspectedUserStack).archived;
        }
        return archivedStack;
    }, [isInspectingOtherUser, inspectedUserStack, archivedStack]);

    const filteredArchivedStack = useMemo(
        () => filterAndSortArchivedStack(displayedArchivedStack, archiveSearchQuery),
        [displayedArchivedStack, archiveSearchQuery]
    );

    const visibleArchivedStack = useMemo(
        () => (isPrinting ? filteredArchivedStack : filteredArchivedStack.slice(0, archiveVisibleCount)),
        [filteredArchivedStack, archiveVisibleCount, isPrinting]
    );

    const failuresLast24hStats = useMemo(() => {
        const cutoffMs = Date.now() - 24 * 60 * 60 * 1000;
        const recent = curationFailures.filter((f) => f.timestamp >= cutoffMs);
        return {
            count: recent.length,
            tokensRefunded: recent.reduce((acc, f) => acc + f.tokensRefunded, 0),
            sunkCostUsd: recent.reduce((acc, f) => acc + f.sunkCostUsd, 0),
        };
    }, [curationFailures]);

    useEffect(() => {
        setActivityVisibleCount(ACTIVITY_PAGE_SIZE);
    }, [activityFilter, simulateNormalUser, inspectedAuthor?.uid]);

    useEffect(() => {
        setArchiveVisibleCount(ARCHIVE_PAGE_SIZE);
    }, [archiveSearchQuery, isInspectingOtherUser, inspectedAuthor?.uid]);

    const handleRestoreArchivedItem = useCallback(async (item: StackItem) => {
        if (isInspectingOtherUser || !onRestoreStackItem) return;
        const docKey = item.docId || item.id;
        if (!docKey || busyStackDocIds[docKey]) return;
        setBusyStackDocIds(prev => ({ ...prev, [docKey]: true }));
        try {
            await onRestoreStackItem(docKey);
        } finally {
            setBusyStackDocIds(prev => {
                const next = { ...prev };
                delete next[docKey];
                return next;
            });
        }
    }, [isInspectingOtherUser, onRestoreStackItem, busyStackDocIds]);

    const handleConfirmPermanentDelete = useCallback(async () => {
        if (isInspectingOtherUser || !stackItemToDelete || !onPermanentDeleteStackItem) return;
        const target = stackItemToDelete;
        const docKey = target.docId || target.id;
        if (!docKey || busyStackDocIds[docKey]) return;
        setBusyStackDocIds(prev => ({ ...prev, [docKey]: true }));
        try {
            await onPermanentDeleteStackItem(docKey);
            setStackItemToDelete(null);
        } finally {
            setBusyStackDocIds(prev => {
                const next = { ...prev };
                delete next[docKey];
                return next;
            });
        }
    }, [isInspectingOtherUser, stackItemToDelete, onPermanentDeleteStackItem, busyStackDocIds]);

    const toggleRow = useCallback((email: string) => {
        setExpandedRow(prev => {
            const next = prev === email ? null : email;
            if (next) {
                const author = ledgerData.find(u => u.email === email);
                if (author?.uid && author.uid !== user?.uid) {
                    void loadAuthorStack(author.uid, { forceRefresh: true });
                }
            }
            return next;
        });
    }, [ledgerData, user?.uid, loadAuthorStack]);

    const getAuthorStackCounts = useCallback((author: UserTelemetry): AuthorStackCounts | null => {
        if (!author.uid) return null;
        if (user?.uid && author.uid === user.uid) {
            return {
                activeCount: stackCount,
                archivedCount: archivedStack.length,
                isLoading: false,
            };
        }
        const cached = authorStackCache[author.uid];
        if (cached) {
            return {
                activeCount: cached.activeCount,
                archivedCount: cached.archivedCount,
                isLoading: false,
            };
        }
        if (loadingStackUids[author.uid]) {
            return { activeCount: 0, archivedCount: 0, isLoading: true };
        }
        return null;
    }, [user?.uid, stackCount, archivedStack.length, authorStackCache, loadingStackUids]);

    return (
        <div className="h-full w-full overflow-hidden bg-background-dark text-zinc-200 font-display flex flex-col relative select-text zcene-print-unlock">
            <div className={`${LayoutSizes.subpageHeaderShell} print:hidden`}>
                <Header
                    user={user}
                    onLogoClick={onLogoClick}
                    onBack={onClose || onLogoClick}
                    view="subpage"
                    subpageTitle="Discovery Ledger"
                    isSmallScreen={isSmallScreen}
                    isMagazineViewOpen={false}
                    stackCount={stackCount}
                    isStackNew={isStackNew}
                    onOpenStack={onOpenStack}
                    onNavigate={onNavigateMenu || onNavigate}
                    onLogout={onLogout}
                    onDeleteAccount={onDeleteAccount}
                    isAdmin={isAdmin}
                    tokenBalance={liveTokenBalance}
                    isProfileOpen={isProfileOpen}
                    setIsProfileOpen={setIsProfileOpen}
                    isDeleteAccountModalOpen={isDeleteAccountModalOpen}
                    setIsDeleteAccountModalOpen={setIsDeleteAccountModalOpen}
                    isMenuOpen={isMenuOpen}
                    setIsMenuOpen={setIsMenuOpen}
                    onRestartWalkthrough={onRestartWalkthrough}
                />
            </div>

            <div ref={containerRef} className="flex-1 min-h-0 w-full overflow-y-auto relative flex flex-col zcene-print-unlock">
                <main className={`${LayoutSizes.subpageContainer} ${LayoutSizes.subpageMainPadding} flex-grow zcene-print-root print:py-0 print:px-0 print:max-w-none`}>
                <div className="max-w-6xl mx-auto space-y-6 print:max-w-none">
                    <PrintMasthead
                        documentTitle="DISCOVERY LEDGER"
                        subtitle={printMastheadSubtitle}
                        testId="analytics-print-masthead"
                    />
                    {/* Header Info */}
                    <div className="border-b border-zinc-800 pb-4 flex flex-col md:flex-row md:items-end md:justify-between gap-4">
                        <div>
                            <h1 className={`${TypographyTokens.destinationTitle} mb-2`}>The Discovery Ledger</h1>
                            <p className="text-zinc-400 text-sm max-w-2xl leading-relaxed">
                                {isNormalUserView 
                                    ? "Your personal Token Wallet, curated Zcene history, token receipts, and archived Stack discoveries."
                                    : "Executive P&L ledger tracking earned token revenue, real Gemini and Cloud TTS expenditure, gross margin, cache efficiency, and author activity."
                                }
                            </p>
                        </div>
                        {isAdmin && (
                            <div className="flex items-center gap-2 flex-shrink-0 print:hidden">
                                <AdminViewToggle 
                                    value={simulateNormalUser} 
                                    onChange={(nextVal) => {
                                        if (nextVal && !inspectedAuthor) {
                                            const candidate = ledgerData.find(l => l.email?.toLowerCase() === DEFAULT_CUSTOMER_EMAIL.toLowerCase() && l.uid) ||
                                                              ledgerData.find(l => !isAdminEmail(l.email) && l.uid);
                                            setInspectedAuthor({
                                                uid: candidate?.uid || '',
                                                email: candidate?.email || DEFAULT_CUSTOMER_EMAIL,
                                            });
                                        } else if (!nextVal) {
                                            setInspectedAuthor(null);
                                        }
                                        setActivityFilter('all');
                                        setActiveLedgerTab('activity');
                                        setArchiveSearchQuery('');
                                        setIsArchiveSearchOpen(false);
                                        setSimulateNormalUser(nextVal);
                                    }} 
                                />
                                {!isNormalUserView && (
                                    <SaveAsPdfButton
                                        onClick={handlePrint}
                                        testId="analytics-save-pdf-btn"
                                        title="Save Discovery Ledger as PDF"
                                    />
                                )}
                            </div>
                        )}
                    </div>

                    {/* Admin Inspection / Personal View Exit Banner */}
                    {isAdmin && simulateNormalUser && (
                        <Callout
                            tone="warning"
                            icon={
                                <span
                                    aria-hidden="true"
                                    className="material-symbols-outlined text-amber-400 !text-[18px] mt-0.5 shrink-0"
                                >
                                    visibility
                                </span>
                            }
                            className="text-sm"
                            action={
                                <button
                                    onClick={() => {
                                        setSimulateNormalUser(false);
                                        setInspectedAuthor(null);
                                        setActivityFilter('all');
                                        setActiveLedgerTab('activity');
                                        setArchiveSearchQuery('');
                                        setIsArchiveSearchOpen(false);
                                    }}
                                    className="h-8 px-3.5 inline-flex items-center justify-center rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-semibold text-xs transition-colors cursor-pointer whitespace-nowrap print:hidden"
                                >
                                    {isInspectingOtherUser ? 'Exit Inspection' : 'Return to Admin View'}
                                </button>
                            }
                        >
                            {isInspectingOtherUser ? (
                                <>
                                    Previewing wallet &amp; curation history as <strong className="text-white">{inspectedAuthor?.email || currentUserTelemetry?.email || DEFAULT_CUSTOMER_EMAIL}</strong>. Real money API costs and cache statistics are masked according to Standard User permissions.
                                </>
                            ) : (
                                <>
                                    Viewing your personal Discovery Ledger &amp; Stack Archive (<strong className="text-white">{user?.email || 'Admin'}</strong>).
                                </>
                            )}
                        </Callout>
                    )}

                    {/* Token Economics Reference Key & Executive P&L KPI Cards (Admin Exclusive) */}
                    {!isNormalUserView && (
                        <div className="space-y-4">
                            <TokenEconomicsKeyStrip isNormalUserView={isNormalUserView} />
                            <TelemetryOverviewCards
                                aggregateMetrics={aggregateMetrics}
                                isNormalUserView={isNormalUserView}
                            />
                            <ProductDiscoveryOverviewCards
                                aggregateMetrics={aggregateMetrics}
                                isNormalUserView={isNormalUserView}
                            />
                        </div>
                    )}

                    {/* Standard User & Admin Preview Mode: Compact Wallet Summary Strip */}
                    {isNormalUserView && (() => {
                        const isOwnAdminPersonalView = Boolean(isAdmin && !isInspectingOtherUser);
                        const singleRootRunway = Math.floor(liveTokenBalance / TOKEN_PRICING.SINGLE_SEED);
                        const isLowBalance = !isOwnAdminPersonalView && liveTokenBalance < TOKEN_PRICING.COMPLEX_QUERY;
                        const runwayText = isOwnAdminPersonalView
                            ? 'Admin 0T Bypass · Unlimited curations'
                            : liveTokenBalance >= TOKEN_PRICING.COMPLEX_QUERY
                                ? `~${singleRootRunway} Single-Root ${singleRootRunway === 1 ? 'Zcene' : 'Zcenes'}`
                                : liveTokenBalance >= TOKEN_PRICING.SINGLE_SEED
                                    ? 'Low balance · ~1 Single-Root Zcene left'
                                    : 'Low balance · Top up to curate new Zcenes';

                        return (
                            <div data-testid="wallet-hero-card" className={`bg-zinc-900/40 border border-zinc-800 p-4 sm:p-5 space-y-3.5 zcene-print-keep ${RADIUS_TOKENS.frame}`}>
                                <div className="flex items-center justify-between gap-4">
                                    <div className="min-w-0 space-y-1">
                                        <div className="flex items-baseline gap-2.5">
                                            <span data-testid="wallet-balance-value" className="text-3xl sm:text-4xl font-bold font-mono text-primary leading-none">
                                                {liveTokenBalance}
                                            </span>
                                            <span className="text-xs font-semibold uppercase tracking-widest text-zinc-400">
                                                Tokens
                                            </span>
                                        </div>
                                        <p
                                            data-testid="wallet-runway-line"
                                            className={`text-xs ${isLowBalance ? 'text-amber-400' : 'text-zinc-400'}`}
                                        >
                                            {runwayText}
                                        </p>
                                    </div>

                                    {!isInspectingOtherUser && !isAdmin && (
                                        <Button
                                            type="button"
                                            variant="primary"
                                            size="md"
                                            data-testid="analytics-topup-btn"
                                            onClick={() => triggerTopUp()}
                                            className="!px-4 sm:!px-5 whitespace-nowrap print:hidden"
                                        >
                                            + Top Up
                                        </Button>
                                    )}
                                </div>

                                {/* Compact Inline Metrics Row */}
                                <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-baseline sm:gap-x-8 sm:gap-y-2 pt-3 border-t border-zinc-800/80">
                                    <div className="min-w-0 sm:flex sm:items-baseline sm:gap-2">
                                        <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 block sm:inline">Zcenes Curated</span>
                                        <span className="text-sm font-bold font-mono text-white block sm:inline mt-0.5 sm:mt-0">
                                            {currentUserTelemetry?.projectsCount ?? 0}
                                        </span>
                                    </div>
                                    <div className="min-w-0 sm:flex sm:items-baseline sm:gap-2">
                                        <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 block sm:inline">
                                            <span className="sm:hidden">Purchased</span>
                                            <span className="hidden sm:inline">Lifetime Purchased</span>
                                        </span>
                                        <span className="text-sm font-bold font-mono text-emerald-300 block sm:inline mt-0.5 sm:mt-0">
                                            {liveLifetimePurchased} T
                                        </span>
                                    </div>
                                    <div className="min-w-0 sm:flex sm:items-baseline sm:gap-2">
                                        <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 block sm:inline">
                                            <span className="sm:hidden">Spent</span>
                                            <span className="hidden sm:inline">Lifetime Spent</span>
                                        </span>
                                        <span className="text-sm font-bold font-mono text-zinc-200 block sm:inline mt-0.5 sm:mt-0">
                                            {liveLifetimeSpent} T
                                        </span>
                                    </div>
                                    <div
                                        data-testid="wallet-walkthrough-status"
                                        className="min-w-0 sm:flex sm:items-baseline sm:gap-2"
                                        title={
                                            !liveWalkthroughStatus.isComplete && liveWalkthroughStatus.nextStepLabel
                                                ? `Next: ${liveWalkthroughStatus.nextStepLabel}`
                                                : undefined
                                        }
                                    >
                                        <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 block sm:inline">Walkthrough</span>
                                        <span
                                            className={`text-sm font-bold font-mono block sm:inline mt-0.5 sm:mt-0 ${
                                                liveWalkthroughStatus.isComplete ? 'text-emerald-300' : 'text-zinc-200'
                                            }`}
                                        >
                                            {liveWalkthroughStatus.isComplete
                                                ? '5/5 Complete'
                                                : `${liveWalkthroughStatus.completedCount}/5 Steps`}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        );
                    })()}

                    {/* Admin Token Grant Tool (Phase 2 Admin Exclusive) */}
                    {!isNormalUserView && (
                        <form
                            data-testid="admin-token-grant-card"
                            onSubmit={async (e) => {
                                e.preventDefault();
                                if (isGrantingTokens) return;
                                const trimmedEmail = grantEmail.trim();
                                const parsedAmt = Number(grantAmount);
                                if (!trimmedEmail || !trimmedEmail.includes('@')) {
                                    setGrantFeedback({ type: 'error', message: 'Enter a valid user email address.' });
                                    return;
                                }
                                if (!Number.isInteger(parsedAmt) || parsedAmt < 1 || parsedAmt > ADMIN_GRANT_MAX_TOKENS) {
                                    setGrantFeedback({ type: 'error', message: `Amount must be a whole integer between 1 and ${ADMIN_GRANT_MAX_TOKENS}.` });
                                    return;
                                }
                                setIsGrantingTokens(true);
                                setGrantFeedback(null);
                                try {
                                    const grantCallable = httpsCallable(functions, 'adminGrantTokens');
                                    const res = await grantCallable({
                                        email: trimmedEmail,
                                        amount: parsedAmt,
                                        reason: grantReason.trim() || undefined,
                                    });
                                    const data = (res?.data || {}) as {
                                        targetEmail?: string;
                                        amount?: number;
                                        tokenBalance?: number;
                                    };
                                    setGrantFeedback({
                                        type: 'success',
                                        message: `Granted +${data.amount ?? parsedAmt}T to ${data.targetEmail || trimmedEmail}${typeof data.tokenBalance === 'number' ? ` (New balance: ${data.tokenBalance}T)` : ''}.`,
                                    });
                                    setGrantEmail('');
                                    setGrantReason('');
                                    await fetchLedger();
                                } catch (grantErr: any) {
                                    console.error('[AdminTokenGrant] Failed:', grantErr);
                                    setGrantFeedback({
                                        type: 'error',
                                        message: grantErr?.message || 'Unable to grant tokens. Please verify the email address.',
                                    });
                                } finally {
                                    setIsGrantingTokens(false);
                                }
                            }}
                            className={`bg-zinc-900/40 border border-zinc-800 p-4 sm:p-5 space-y-3 print:hidden ${RADIUS_TOKENS.frame}`}
                        >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                    <span className="material-symbols-outlined text-primary !text-[18px]">redeem</span>
                                    <h3 className="text-sm font-semibold text-white">Admin Token Grant</h3>
                                    <Pill tone="success" variant="outlined" size="sm" mono>
                                        Support Credit
                                    </Pill>
                                </div>
                                <span className="text-[11px] text-zinc-500">
                                    Credits wallet atomically & logs an immutable <code className="text-zinc-300">admin_grant</code> receipt.
                                </span>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
                                <input
                                    type="email"
                                    required
                                    maxLength={INPUT_LIMITS.EMAIL}
                                    autoComplete="off"
                                    data-testid="admin-grant-email"
                                    value={grantEmail}
                                    onChange={(e) => {
                                        setGrantEmail(e.target.value);
                                        if (grantFeedback) setGrantFeedback(null);
                                    }}
                                    placeholder="User email (e.g. member@example.com)"
                                    disabled={isGrantingTokens}
                                    className={`md:col-span-4 h-9 bg-zinc-950 border border-zinc-800 px-3 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-primary ${RADIUS_TOKENS.input}`}
                                />
                                <input
                                    type="number"
                                    required
                                    min={1}
                                    max={ADMIN_GRANT_MAX_TOKENS}
                                    step={1}
                                    data-testid="admin-grant-amount"
                                    value={grantAmount}
                                    onChange={(e) => {
                                        setGrantAmount(e.target.value);
                                        if (grantFeedback) setGrantFeedback(null);
                                    }}
                                    placeholder="Tokens"
                                    disabled={isGrantingTokens}
                                    className={`md:col-span-2 h-9 appearance-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none bg-zinc-950 border border-zinc-800 px-3 text-sm font-mono text-white placeholder:text-zinc-600 focus:outline-none focus:border-primary ${RADIUS_TOKENS.input}`}
                                />
                                <input
                                    type="text"
                                    maxLength={INPUT_LIMITS.ADMIN_GRANT_REASON}
                                    autoComplete="off"
                                    data-testid="admin-grant-reason"
                                    value={grantReason}
                                    onChange={(e) => setGrantReason(e.target.value)}
                                    placeholder="Reason (optional, e.g. Goodwill credit)"
                                    disabled={isGrantingTokens}
                                    className={`md:col-span-4 h-9 bg-zinc-950 border border-zinc-800 px-3 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-primary ${RADIUS_TOKENS.input}`}
                                />
                                <Button
                                    type="submit"
                                    variant="primary"
                                    size="md"
                                    data-testid="admin-grant-submit"
                                    disabled={isGrantingTokens}
                                    className="md:col-span-2 !px-3 !text-xs font-semibold whitespace-nowrap"
                                >
                                    {isGrantingTokens ? (
                                        <>
                                            <span className="material-symbols-outlined !text-[15px] animate-spin">progress_activity</span>
                                            <span>Granting...</span>
                                        </>
                                    ) : (
                                        <span>Grant Tokens</span>
                                    )}
                                </Button>
                            </div>

                            {grantFeedback && (
                                <Callout
                                    tone={grantFeedback.type === 'success' ? 'positive' : 'error'}
                                    density="compact"
                                    data-testid="admin-grant-feedback"
                                >
                                    {grantFeedback.message}
                                </Callout>
                            )}
                        </form>
                    )}

                    {error && (
                        <Callout tone="error" className="font-mono">
                            {error}
                        </Callout>
                    )}

                    {isNormalUserView ? (
                        <div ref={ledgerSectionRef} className="space-y-6 scroll-mt-6">
                            {/* Top-Level Ledger Tab Switcher + Anchored Save as PDF Action (Option A) */}
                            <div className="flex items-center justify-between gap-3 print:hidden">
                                <div
                                    role="tablist"
                                    aria-label="Discovery Ledger sections"
                                    data-testid="ledger-section-tabs"
                                    className={`flex-1 sm:flex-none sm:w-auto grid grid-cols-2 sm:inline-grid items-center ${SurfaceBorderTokens.recessedWell} p-0.5 h-9 select-none ${RADIUS_TOKENS.toggle}`}
                                >
                                    <button
                                        type="button"
                                        role="tab"
                                        aria-selected={activeLedgerTab === 'activity'}
                                        data-testid="ledger-tab-activity"
                                        onClick={() => setActiveLedgerTab('activity')}
                                        className={`relative h-full px-3 sm:px-4 flex items-center justify-center gap-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap rounded-[10px] outline-none focus:outline-none ${
                                            activeLedgerTab === 'activity' ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
                                        }`}
                                    >
                                        {activeLedgerTab === 'activity' && (
                                            <motion.span
                                                layoutId="ledger-active-tab-pill"
                                                transition={{ type: 'spring', stiffness: 480, damping: 38 }}
                                                className="absolute inset-0 bg-zinc-800 rounded-[10px]"
                                            />
                                        )}
                                        <span className="relative z-10">Token Activity</span>
                                    </button>
                                    <button
                                        type="button"
                                        role="tab"
                                        aria-selected={activeLedgerTab === 'stack_archive'}
                                        data-testid="ledger-tab-stack-archive"
                                        onClick={() => setActiveLedgerTab('stack_archive')}
                                        className={`relative h-full px-3 sm:px-4 flex items-center justify-center gap-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap rounded-[10px] outline-none focus:outline-none ${
                                            activeLedgerTab === 'stack_archive' ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
                                        }`}
                                    >
                                        {activeLedgerTab === 'stack_archive' && (
                                            <motion.span
                                                layoutId="ledger-active-tab-pill"
                                                transition={{ type: 'spring', stiffness: 480, damping: 38 }}
                                                className="absolute inset-0 bg-zinc-800 rounded-[10px]"
                                            />
                                        )}
                                        <span className="relative z-10">Stack Archive</span>
                                    </button>
                                </div>
                                <SaveAsPdfButton
                                    onClick={handlePrint}
                                    testId="analytics-save-pdf-btn"
                                    title="Save Discovery Ledger as PDF"
                                />
                            </div>

                            {activeLedgerTab === 'activity' ? (
                                <div data-testid="token-transactions-ledger" className="space-y-4">
                                    <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
                                        <div className="min-w-0 max-w-xl">
                                            <h3 className={`${TypographyTokens.docsSubsectionTitle} text-white`}>Token Activity & Top-Up Receipts</h3>
                                            <p className="text-xs text-zinc-400 mt-1">
                                                Unified Zcene curations, workspace lifecycle status, artist lookups, Deep Web Q&amp;A unlocks, and wallet receipts. Shared Zcenes cost 0 Tokens.
                                            </p>
                                        </div>

                                        {activityFilter !== 'all' && (
                                            <span className="hidden print:inline-block text-xs font-mono text-zinc-600">
                                                Filter: {activeFilterLabel}
                                            </span>
                                        )}

                                        {/* Filter Pills */}
                                        <div
                                            role="tablist"
                                            aria-label="Filter token activity"
                                            data-testid="activity-filter-pills"
                                            className="flex flex-wrap items-center gap-1.5 print:hidden"
                                        >
                                            {ACTIVITY_FILTER_PILLS.map((pill) => {
                                                const isSelected = activityFilter === pill.id;
                                                return (
                                                    <button
                                                        key={pill.id}
                                                        type="button"
                                                        role="tab"
                                                        aria-selected={isSelected}
                                                        data-testid={`activity-filter-${pill.id}`}
                                                        onClick={() => setActivityFilter(pill.id)}
                                                        className={`px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer border shrink-0 whitespace-nowrap ${RADIUS_TOKENS.button} ${
                                                            isSelected
                                                                ? 'bg-primary text-black border-primary'
                                                                : 'bg-zinc-900/60 text-zinc-400 border-zinc-800 hover:border-zinc-600 hover:text-white'
                                                        }`}
                                                    >
                                                        {pill.label}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>

                                    {isLoading && unifiedUserRows.length === 0 ? (
                                        <div className={`border border-zinc-800 bg-zinc-950/30 p-8 text-center text-zinc-500 text-xs italic ${RADIUS_TOKENS.frame}`}>
                                            Loading token activity...
                                        </div>
                                    ) : visibleActivityRows.length === 0 ? (
                                        <div className={`border border-zinc-800 bg-zinc-950/30 p-8 text-center text-zinc-500 text-xs italic ${RADIUS_TOKENS.frame}`}>
                                            {unifiedUserRows.length === 0
                                                ? 'No token activity recorded yet. Top up your wallet above to begin curating.'
                                                : 'No activity entries match the selected filter.'}
                                        </div>
                                    ) : useCompact ? (
                                        <ResponsiveTableFrame mode="mobile" data-testid="token-activity-mobile-list">
                                            {visibleActivityRows.map((row, idx) => (
                                                <ActivityReceiptMobileCard
                                                    key={row.id}
                                                    row={row}
                                                    className={DATA_TABLE_TOKENS.getStackedRowClass(idx, visibleActivityRows.length)}
                                                />
                                            ))}
                                        </ResponsiveTableFrame>
                                    ) : (
                                        <ResponsiveTableFrame mode="desktop" data-testid="token-activity-desktop-table">
                                            <table className="w-full text-left border-collapse min-w-[640px]">
                                                <thead>
                                                    <tr className={DATA_TABLE_TOKENS.theadRow}>
                                                        <th className={DATA_TABLE_TOKENS.th}>Date</th>
                                                        <th className={DATA_TABLE_TOKENS.th}>Activity / Zcene</th>
                                                        <th className={`${DATA_TABLE_TOKENS.th} min-w-[140px] w-max`}>Category & Scope</th>
                                                        <th className={`${DATA_TABLE_TOKENS.th} text-right`}>Change</th>
                                                        <th className={`${DATA_TABLE_TOKENS.th} text-right`}>Balance After</th>
                                                    </tr>
                                                </thead>
                                                <tbody className={DATA_TABLE_TOKENS.tbody}>
                                                    {visibleActivityRows.map((row, idx) => {
                                                        const isPositive = row.delta > 0;
                                                        const changeLabel = row.delta === 0
                                                            ? '0 T'
                                                            : (isPositive ? `+${row.delta} T` : `${row.delta} T`);

                                                        return (
                                                            <tr key={row.id} className={DATA_TABLE_TOKENS.getDesktopRowClass(idx)}>
                                                                <td className={`py-3.5 px-3.5 ${DATA_TABLE_TOKENS.monoCell} text-zinc-400 whitespace-nowrap`}>
                                                                    {row.createdAt ? formatTxTimestamp(row.createdAt) : '—'}
                                                                </td>
                                                                <td className="py-3.5 px-3.5 text-sm text-zinc-200">
                                                                    <div className="flex items-center gap-2 flex-wrap">
                                                                        {row.isCurationRow && renderProjectStatusBadge(row.projectStatus, true)}
                                                                        <span className={DATA_TABLE_TOKENS.primaryTitle}>{row.title}</span>
                                                                    </div>
                                                                    {row.subtitle && (
                                                                        <span className={`block ${DATA_TABLE_TOKENS.subtitle} mt-0.5`}>
                                                                            {row.subtitle}
                                                                        </span>
                                                                    )}
                                                                </td>
                                                                <td className="py-3.5 px-3.5 text-xs min-w-[140px] w-max whitespace-nowrap">
                                                                    <div className="flex items-center gap-1.5 flex-wrap">
                                                                        <Pill variant="outlined" size="sm" tone={row.categoryBadge.tone} className="shrink-0">
                                                                            {row.categoryBadge.label}
                                                                        </Pill>
                                                                        {row.isCurationRow && row.userFacingScope && (
                                                                            <Pill variant="outlined" size="sm" tone="neutral" className="shrink-0">
                                                                                {row.userFacingScope}
                                                                            </Pill>
                                                                        )}
                                                                    </div>
                                                                </td>
                                                                <td className={`py-3.5 px-3.5 ${DATA_TABLE_TOKENS.monoCell} text-right font-bold whitespace-nowrap ${
                                                                    isPositive ? 'text-emerald-400' : row.delta === 0 ? 'text-emerald-300' : 'text-zinc-200'
                                                                }`}>
                                                                    {changeLabel}
                                                                </td>
                                                                <td className={`py-3.5 px-3.5 ${DATA_TABLE_TOKENS.monoCell} text-right text-zinc-400 whitespace-nowrap`}>
                                                                    {row.balanceAfter !== null ? `${row.balanceAfter} T` : '—'}
                                                                </td>
                                                            </tr>
                                                        );
                                                    })}
                                                </tbody>
                                            </table>
                                        </ResponsiveTableFrame>
                                    )}

                                    {!isPrinting && filteredUserRows.length > activityVisibleCount && (
                                        <div className="flex justify-center pt-1 print:hidden">
                                            <Button
                                                type="button"
                                                variant="secondary"
                                                size="sm"
                                                data-testid="activity-show-more-btn"
                                                onClick={() => setActivityVisibleCount(prev => prev + ACTIVITY_PAGE_SIZE)}
                                            >
                                                Show more ({filteredUserRows.length - activityVisibleCount} remaining)
                                            </Button>
                                        </div>
                                    )}

                                    {/* Billing & Refund Support Help Link */}
                                    <div
                                        data-testid="ledger-support-strip"
                                        className="text-[11px] text-zinc-400 border-t border-zinc-800/80 pt-4 flex flex-wrap items-center justify-between gap-2"
                                    >
                                        <span>Need assistance with a token top-up, transaction dispute, or refund?</span>
                                        <a
                                            href={ZCENE_SUPPORT_MAILTO}
                                            className="text-primary hover:underline font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                                        >
                                            <span className="material-symbols-outlined !text-[14px]">mail</span>
                                            <span>Contact {ZCENE_SUPPORT_EMAIL}</span>
                                        </a>
                                    </div>
                                </div>
                            ) : (
                                <div data-testid="stack-archive-ledger" className="space-y-4">
                                    {/* Stack Archive Header & Standardized ToolbarSearch */}
                                    <div className="relative flex items-center justify-between gap-4 min-h-[44px]">
                                        <div
                                            className={`min-w-0 flex-1 transition-opacity duration-150 ${isSmallScreen && isArchiveSearchOpen ? 'opacity-0 pointer-events-none' : ''}`}
                                            aria-hidden={isSmallScreen && isArchiveSearchOpen ? true : undefined}
                                            inert={isSmallScreen && isArchiveSearchOpen}
                                        >
                                            <div className="flex items-center gap-2.5 flex-wrap">
                                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-white`}>Stack Archive</h3>
                                                {isInspectingOtherUser && (
                                                    <Pill
                                                        data-testid="stack-archive-readonly-badge"
                                                        tone="warning"
                                                        variant="outlined"
                                                        size="sm"
                                                    >
                                                        Read-Only Inspection
                                                    </Pill>
                                                )}
                                            </div>
                                            <p className="text-xs text-zinc-400 mt-1">
                                                Permanent discovery provenance for artists and labels archived from My Stack.
                                            </p>
                                        </div>

                                        {archiveSearchQuery.trim() && (
                                            <span className="hidden print:block text-xs font-mono text-zinc-600">
                                                Search filter: &ldquo;{archiveSearchQuery.trim()}&rdquo;
                                            </span>
                                        )}

                                        <div className="print:hidden">
                                            <ToolbarSearch
                                                value={archiveSearchQuery}
                                                onChange={setArchiveSearchQuery}
                                                placeholder="Find in archive..."
                                                isMobile={isSmallScreen}
                                                isMobileOpen={isArchiveSearchOpen}
                                                onMobileOpenChange={setIsArchiveSearchOpen}
                                                size="control"
                                                overlayClassName="z-20"
                                                triggerTestId="archive-search-trigger"
                                                inputTestId="archive-search-input"
                                                overlayTestId="archive-search-overlay"
                                            />
                                        </div>
                                    </div>

                                    {isInspectingOtherUser && isLoadingInspectedStack && displayedArchivedStack.length === 0 ? (
                                        <div className={`border border-zinc-800 bg-zinc-950/30 p-8 text-center text-zinc-500 text-xs italic ${RADIUS_TOKENS.frame}`}>
                                            Loading Stack Archive...
                                        </div>
                                    ) : displayedArchivedStack.length === 0 ? (
                                        <div
                                            data-testid="stack-archive-empty"
                                            className={`w-full flex flex-col items-center justify-center py-14 px-4 text-center bg-zinc-950/40 border border-dashed border-zinc-800/80 ${RADIUS_TOKENS.frame}`}
                                        >
                                            <div className="w-12 h-12 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-500 mb-3">
                                                <StackIcon className="!text-2xl" />
                                            </div>
                                            <h4 className="text-base font-medium text-white mb-1">No archived discoveries yet</h4>
                                            <p className="text-xs text-zinc-400 max-w-md leading-relaxed">
                                                When you archive artists or labels from My Stack, their discovery date and source Zcene are preserved here so you can always trace where you found them.
                                            </p>
                                        </div>
                                    ) : visibleArchivedStack.length === 0 ? (
                                        <div
                                            data-testid="stack-archive-no-matches"
                                            className={`w-full flex flex-col items-center justify-center py-12 px-4 text-center bg-zinc-950/40 border border-dashed border-zinc-800/80 ${RADIUS_TOKENS.frame}`}
                                        >
                                            <div className="w-11 h-11 rounded-full bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-500 mb-3">
                                                <span className="material-symbols-outlined !text-2xl">search_off</span>
                                            </div>
                                            <h4 className="text-sm font-semibold text-white mb-1 max-w-full break-words">
                                                No archived discoveries matching &ldquo;{archiveSearchQuery}&rdquo;
                                            </h4>
                                            <p className="text-xs text-zinc-400 max-w-md mb-5">
                                                Try searching by artist name, record label, or the Zcene where you discovered them.
                                            </p>
                                            <Button
                                                type="button"
                                                variant="secondary"
                                                size="md"
                                                iconPosition="left"
                                                data-testid="archive-clear-search-btn"
                                                onClick={() => {
                                                    setArchiveSearchQuery('');
                                                    setIsArchiveSearchOpen(false);
                                                }}
                                            >
                                                <span className="material-symbols-outlined !text-[16px]">close</span>
                                                <span>Clear Search</span>
                                            </Button>
                                        </div>
                                    ) : useCompact ? (
                                        <ResponsiveTableFrame mode="mobile" data-testid="stack-archive-mobile-list">
                                            {visibleArchivedStack.map((item, idx) => {
                                                const docKey = item.docId || item.id;
                                                const displayTitle = item.displayName || cleanArtistDisplayName(item.id);
                                                const isBusy = Boolean(busyStackDocIds[docKey]);
                                                return (
                                                    <div
                                                        key={docKey}
                                                        data-testid={`archive-row-${docKey}`}
                                                        className={`p-4 space-y-3 ${DATA_TABLE_TOKENS.getStackedRowClass(idx, visibleArchivedStack.length)}`}
                                                    >
                                                        <div className="flex items-start justify-between gap-2">
                                                            <div className="min-w-0">
                                                                <div className="flex items-center gap-2 flex-wrap">
                                                                    <span className={`${DATA_TABLE_TOKENS.primaryTitle} break-words`}>{displayTitle}</span>
                                                                    <Pill tone="neutral" variant="soft" size="xs" className="shrink-0">
                                                                        {item.type}
                                                                    </Pill>
                                                                </div>
                                                                <p className="text-xs text-zinc-400 mt-1 break-words">
                                                                    {item.discoveredVia ? `via ${item.discoveredVia}` : '—'}
                                                                </p>
                                                            </div>
                                                        </div>

                                                        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-zinc-800/60 text-[11px] font-mono tabular-nums text-zinc-400">
                                                            <div>
                                                                <span className="block text-[9px] uppercase tracking-wider text-zinc-500 font-sans">Saved</span>
                                                                <span>{item.dateSaved ? formatTxTimestamp(item.dateSaved) : '—'}</span>
                                                            </div>
                                                            <div>
                                                                <span className="block text-[9px] uppercase tracking-wider text-zinc-500 font-sans">Archived</span>
                                                                <span>{item.archivedAt ? formatTxTimestamp(item.archivedAt) : '—'}</span>
                                                            </div>
                                                        </div>

                                                        {!isInspectingOtherUser && (
                                                            <div className="flex items-center gap-2 pt-2 border-t border-zinc-800/60 print:hidden">
                                                                <Button
                                                                    type="button"
                                                                    variant="secondary"
                                                                    size="md"
                                                                    iconPosition="left"
                                                                    disabled={isBusy}
                                                                    data-testid={`archive-restore-${docKey}`}
                                                                    onClick={() => handleRestoreArchivedItem(item)}
                                                                    className="flex-1"
                                                                >
                                                                    <span className="material-symbols-outlined !text-[16px]">restore</span>
                                                                    <span>Restore to Stack</span>
                                                                </Button>
                                                                <button
                                                                    type="button"
                                                                    disabled={isBusy}
                                                                    data-testid={`archive-delete-${docKey}`}
                                                                    onClick={() => setStackItemToDelete(item)}
                                                                    className={`h-9 w-9 flex-shrink-0 flex items-center justify-center text-red-400 hover:text-red-300 bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 transition-colors cursor-pointer disabled:opacity-50 relative before:absolute before:inset-[-4px] before:content-[''] md:before:content-none ${RADIUS_TOKENS.button}`}
                                                                    title="Permanently delete"
                                                                    aria-label={`Permanently delete ${displayTitle}`}
                                                                >
                                                                    <span className="material-symbols-outlined !text-[16px]">delete_forever</span>
                                                                </button>
                                                            </div>
                                                        )}
                                                    </div>
                                                );
                                            })}
                                        </ResponsiveTableFrame>
                                    ) : (
                                        <ResponsiveTableFrame mode="desktop" data-testid="stack-archive-desktop-table">
                                            <table className="w-full text-left border-collapse min-w-[640px]">
                                                <thead>
                                                    <tr className={DATA_TABLE_TOKENS.theadRow}>
                                                        <th className={DATA_TABLE_TOKENS.th}>Artist / Label</th>
                                                        <th className={DATA_TABLE_TOKENS.th}>Discovered Via</th>
                                                        <th className={DATA_TABLE_TOKENS.th}>Saved</th>
                                                        <th className={DATA_TABLE_TOKENS.th}>Archived</th>
                                                        {!isInspectingOtherUser && (
                                                            <th className={`${DATA_TABLE_TOKENS.th} text-right print:hidden`}>Actions</th>
                                                        )}
                                                    </tr>
                                                </thead>
                                                <tbody className={DATA_TABLE_TOKENS.tbody}>
                                                    {visibleArchivedStack.map((item, idx) => {
                                                        const docKey = item.docId || item.id;
                                                        const displayTitle = item.displayName || cleanArtistDisplayName(item.id);
                                                        const isBusy = Boolean(busyStackDocIds[docKey]);
                                                        return (
                                                            <tr
                                                                key={docKey}
                                                                data-testid={`archive-row-${docKey}`}
                                                                className={DATA_TABLE_TOKENS.getDesktopRowClass(idx)}
                                                            >
                                                                <td className="py-3.5 px-3.5 text-sm text-zinc-200">
                                                                    <div className="flex items-center gap-2 flex-wrap min-w-0">
                                                                        <span title={displayTitle} className={`${DATA_TABLE_TOKENS.primaryTitle} block truncate max-w-[220px]`}>{displayTitle}</span>
                                                                        <Pill tone="neutral" variant="soft" size="xs" className="shrink-0">
                                                                            {item.type}
                                                                        </Pill>
                                                                    </div>
                                                                </td>
                                                                <td className="py-3.5 px-3.5 text-xs text-zinc-300">
                                                                    <span title={item.discoveredVia || undefined} className="block truncate max-w-[220px]">
                                                                        {item.discoveredVia || '—'}
                                                                    </span>
                                                                </td>
                                                                <td className={`py-3.5 px-3.5 ${DATA_TABLE_TOKENS.monoCell} text-zinc-400 whitespace-nowrap`}>
                                                                    {item.dateSaved ? formatTxTimestamp(item.dateSaved) : '—'}
                                                                </td>
                                                                <td className={`py-3.5 px-3.5 ${DATA_TABLE_TOKENS.monoCell} text-zinc-400 whitespace-nowrap`}>
                                                                    {item.archivedAt ? formatTxTimestamp(item.archivedAt) : '—'}
                                                                </td>
                                                                {!isInspectingOtherUser && (
                                                                    <td className="py-3.5 px-3.5 text-right whitespace-nowrap print:hidden">
                                                                        <div className="inline-flex items-center justify-end gap-2">
                                                                            <Button
                                                                                type="button"
                                                                                variant="secondary"
                                                                                size="sm"
                                                                                iconPosition="left"
                                                                                disabled={isBusy}
                                                                                data-testid={`archive-restore-${docKey}`}
                                                                                onClick={() => handleRestoreArchivedItem(item)}
                                                                                title="Restore to My Stack"
                                                                            >
                                                                                <span className="material-symbols-outlined !text-[15px]">restore</span>
                                                                                <span>Restore</span>
                                                                            </Button>
                                                                            <button
                                                                                type="button"
                                                                                disabled={isBusy}
                                                                                data-testid={`archive-delete-${docKey}`}
                                                                                onClick={() => setStackItemToDelete(item)}
                                                                                className={`w-8 h-8 inline-flex items-center justify-center text-red-400 hover:text-red-300 hover:bg-red-500/15 border border-transparent hover:border-red-500/30 transition-colors cursor-pointer disabled:opacity-50 ${RADIUS_TOKENS.button}`}
                                                                                title="Permanently delete"
                                                                                aria-label={`Permanently delete ${displayTitle}`}
                                                                            >
                                                                                <span className="material-symbols-outlined !text-[16px]">delete_forever</span>
                                                                            </button>
                                                                        </div>
                                                                    </td>
                                                                )}
                                                            </tr>
                                                        );
                                                    })}
                                                </tbody>
                                            </table>
                                        </ResponsiveTableFrame>
                                    )}

                                    {!isPrinting && filteredArchivedStack.length > archiveVisibleCount && (
                                        <div className="flex justify-center pt-1 print:hidden">
                                            <Button
                                                type="button"
                                                variant="secondary"
                                                size="sm"
                                                data-testid="archive-show-more-btn"
                                                onClick={() => setArchiveVisibleCount(prev => prev + ARCHIVE_PAGE_SIZE)}
                                            >
                                                Show more ({filteredArchivedStack.length - archiveVisibleCount} remaining)
                                            </Button>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    ) : (
                        <>
                            {failuresLast24hStats.count > 0 && (
                                <Callout
                                    tone="error"
                                    data-testid="admin-failures-24h-banner"
                                    icon={
                                        <span
                                            aria-hidden="true"
                                            className="material-symbols-outlined text-red-400 !text-[18px] mt-0.5 shrink-0"
                                        >
                                            notifications_active
                                        </span>
                                    }
                                    action={
                                        <Button
                                            type="button"
                                            variant="secondary"
                                            size="sm"
                                            data-testid="admin-inspect-failures-btn"
                                            onClick={() => {
                                                if (typeof document !== 'undefined') {
                                                    document.getElementById('admin-curation-failures')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                                                }
                                            }}
                                            className="shrink-0 whitespace-nowrap print:hidden"
                                        >
                                            Inspect Failures
                                        </Button>
                                    }
                                >
                                    <span className="font-semibold text-red-300">
                                        {failuresLast24hStats.count} curation {failuresLast24hStats.count === 1 ? 'failure' : 'failures'} in the last 24h
                                    </span>
                                    <span className="text-zinc-300 ml-2 font-mono">
                                        +{failuresLast24hStats.tokensRefunded}T refunded · ${failuresLast24hStats.sunkCostUsd.toFixed(4)} sunk API cost
                                    </span>
                                </Callout>
                            )}

                            {/* Master Ledger List (Admin Mode - Author P&L) */}
                            <div className="space-y-4 pt-2" data-testid="admin-author-pnl-section">
                                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4 border-b border-zinc-800 pb-4">
                                    <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-2.5">
                                            <h3 className={`${TypographyTokens.docsSubsectionTitle} text-white leading-snug`}>
                                                Author P&amp;L
                                            </h3>
                                            <Pill tone="neutral" variant="outlined" size="sm" mono>
                                                {searchTerm.trim()
                                                    ? `${filteredLedger.length} of ${ledgerData.length} ${ledgerData.length === 1 ? 'Author' : 'Authors'}`
                                                    : `${ledgerData.length} ${ledgerData.length === 1 ? 'Author' : 'Authors'}`}
                                            </Pill>
                                        </div>
                                        <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                                            Per-author wallet balances, token spend revenue, AI costs, and net margin.
                                        </p>
                                    </div>

                                    <div className="print:hidden">
                                        <ToolbarSearch
                                            value={searchTerm}
                                            onChange={setSearchTerm}
                                            placeholder="Search by Author identity..."
                                            isMobile={false}
                                            size="control"
                                            width="wide"
                                            maxLength={INPUT_LIMITS.EMAIL}
                                            inputTestId="admin-author-search-input"
                                        />
                                    </div>
                                </div>

                                <DiscoveryLedgerTable
                                    isLoading={isLoading}
                                    filteredLedger={filteredLedger}
                                    expandedRow={expandedRow}
                                    toggleRow={toggleRow}
                                    getAuthorStackCounts={getAuthorStackCounts}
                                    isSmallScreen={isSmallScreen}
                                    forceDesktop={isPrinting}
                                    onInspectUser={(inspected) => {
                                        setInspectedAuthor({ uid: inspected.uid || '', email: inspected.email });
                                        setActivityFilter('all');
                                        setActiveLedgerTab('activity');
                                        setArchiveSearchQuery('');
                                        setIsArchiveSearchOpen(false);
                                        setSimulateNormalUser(true);
                                    }}
                                />
                            </div>

                            {/* JIT Auto-Healing Telemetry (Phase 3 Admin Exclusive) */}
                            <div className="space-y-4 pt-6" data-testid="admin-jit-heals-section">
                                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-zinc-800 pb-4">
                                    <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
                                            <div className="flex items-start sm:items-center justify-between sm:justify-start gap-2 w-full sm:w-auto">
                                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-white leading-snug`}>
                                                    JIT Auto-Healing Telemetry
                                                </h3>
                                                <InfoTooltip
                                                    align="right"
                                                    className="mt-1 sm:mt-0 shrink-0"
                                                    content="Strictly capped at 100 automatic heals per 24 hours (~$0.04 max daily exposure). Auto-disables if breached; use the toggle to manually override anytime."
                                                />
                                            </div>
                                            
                                            {/* 1. Static Status Pill */}
                                            <Pill
                                                tone={isJitEnabled ? 'success' : 'danger'}
                                                variant="soft"
                                                size="sm"
                                                className="w-fit"
                                            >
                                                {isJitEnabled ? 'ACTIVE' : 'DISABLED'}
                                            </Pill>

                                            {/* 2. Standard Toggle Switch (Design System: Standard Toggle Switch) */}
                                            <button
                                                type="button"
                                                onClick={handleToggleJit}
                                                disabled={isTogglingJit}
                                                aria-label="Toggle JIT Auto-Healing status"
                                                title={isJitEnabled ? "Click to disable JIT Auto-Healing" : "Click to enable JIT Auto-Healing"}
                                                className="w-10 h-5 rounded-full relative transition-colors bg-zinc-800 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0 print:hidden"
                                            >
                                                <div 
                                                    className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full transition-transform duration-200 ${
                                                        isJitEnabled 
                                                            ? 'translate-x-5 bg-primary' 
                                                            : 'bg-zinc-400'
                                                    }`} 
                                                />
                                            </button>
                                        </div>

                                        <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
                                            On-the-fly Gemini Flash synthesis for missing database assets.
                                        </p>
                                    </div>

                                    <div className="flex flex-wrap items-center gap-5 sm:gap-6 font-mono text-xs shrink-0">
                                        <div>
                                            <span className="text-zinc-500 block text-[10px] uppercase">Healed Assets</span>
                                            <span className="text-white font-bold">{jitHeals.length}</span>
                                        </div>
                                        <div>
                                            <span className="text-zinc-500 block text-[10px] uppercase">Total Tokens</span>
                                            <span className="text-zinc-300 font-bold">{jitHeals.reduce((acc, h) => acc + h.totalTokens, 0).toLocaleString()}</span>
                                        </div>
                                        <div>
                                            <span className="text-zinc-500 block text-[10px] uppercase">Total Cost</span>
                                            <span className="text-red-400 font-bold font-mono">${jitHeals.reduce((acc, h) => acc + h.costUsd, 0).toFixed(5)}</span>
                                        </div>
                                    </div>
                                </div>

                                {isLoading && jitHeals.length === 0 ? (
                                    <div className={`border border-zinc-800 bg-zinc-950/20 p-6 text-center text-zinc-500 text-xs italic ${RADIUS_TOKENS.frame}`}>
                                        Loading healing receipts...
                                    </div>
                                ) : jitHeals.length === 0 ? (
                                    <div className={`border border-zinc-800 bg-zinc-950/20 p-6 text-center text-zinc-500 text-xs italic ${RADIUS_TOKENS.frame}`}>
                                        No JIT healing events recorded yet.
                                    </div>
                                ) : useCompact ? (
                                    <ResponsiveTableFrame mode="mobile" data-testid="jit-heals-mobile-list">
                                        {(isPrinting ? jitHeals : jitHeals.slice(0, jitVisibleCount)).map((heal, idx, arr) => {
                                            const d = new Date(heal.timestamp);
                                            const dateStr = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ', ' +
                                                d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
                                            return (
                                                <div
                                                    key={heal.id}
                                                    data-testid={`jit-heal-row-${heal.id}`}
                                                    className={`p-4 space-y-2.5 ${DATA_TABLE_TOKENS.getStackedRowClass(idx, arr.length)}`}
                                                >
                                                    <div className="flex items-start justify-between gap-3">
                                                        <div className="min-w-0 flex-1">
                                                            <span className={`${DATA_TABLE_TOKENS.primaryTitle} block break-words`}>{heal.displayName}</span>
                                                            <span className="block text-[11px] font-mono text-zinc-500 truncate">{heal.entityId}</span>
                                                        </div>
                                                        <span className={`${DATA_TABLE_TOKENS.monoCell} text-red-400 font-bold whitespace-nowrap shrink-0`}>
                                                            ${heal.costUsd.toFixed(5)}
                                                        </span>
                                                    </div>

                                                    <div className="flex items-center gap-2 flex-wrap">
                                                        <Pill tone="neutral" variant="outlined" size="sm" className="shrink-0">
                                                            {heal.entityType}
                                                        </Pill>
                                                        <span className="text-xs text-zinc-300 truncate min-w-0">
                                                            {heal.callerEmail || heal.callerUid}
                                                            {heal.projectName ? ` · ${heal.projectName}` : heal.projectId ? ` · ${heal.projectId}` : ''}
                                                        </span>
                                                    </div>

                                                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-800/60 text-[11px] font-mono tabular-nums text-zinc-400">
                                                        <span className="whitespace-nowrap">{dateStr}</span>
                                                        <span className="whitespace-nowrap shrink-0">{heal.totalTokens.toLocaleString()} tok</span>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </ResponsiveTableFrame>
                                ) : (
                                    <ResponsiveTableFrame mode="desktop" data-testid="jit-heals-desktop-table">
                                        <table className="w-full text-left border-collapse min-w-[700px]">
                                            <thead>
                                                <tr className={DATA_TABLE_TOKENS.theadRow}>
                                                    <th className={DATA_TABLE_TOKENS.th}>Date</th>
                                                    <th className={DATA_TABLE_TOKENS.th}>Entity</th>
                                                    <th className={DATA_TABLE_TOKENS.th}>Type</th>
                                                    <th className={DATA_TABLE_TOKENS.th}>Triggered By</th>
                                                    <th className={`${DATA_TABLE_TOKENS.th} text-right`}>Tokens</th>
                                                    <th className={`${DATA_TABLE_TOKENS.th} text-right`}>Cost</th>
                                                </tr>
                                            </thead>
                                            <tbody className={DATA_TABLE_TOKENS.tbody}>
                                                {(isPrinting ? jitHeals : jitHeals.slice(0, jitVisibleCount)).map((heal, idx) => {
                                                    const d = new Date(heal.timestamp);
                                                    const dateStr = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ', ' +
                                                        d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
                                                    return (
                                                        <tr key={heal.id} className={DATA_TABLE_TOKENS.getDesktopRowClass(idx)}>
                                                            <td className={`p-3.5 ${DATA_TABLE_TOKENS.monoCell} text-zinc-400 whitespace-nowrap`}>
                                                                {dateStr}
                                                            </td>
                                                            <td className={`p-3.5 ${DATA_TABLE_TOKENS.primaryTitle}`}>
                                                                {heal.displayName}
                                                                <span className="block text-[11px] font-mono text-zinc-500 font-normal">{heal.entityId}</span>
                                                            </td>
                                                            <td className="p-3.5 text-xs">
                                                                <Pill tone="neutral" variant="outlined" size="sm">
                                                                    {heal.entityType}
                                                                </Pill>
                                                            </td>
                                                            <td className="p-3.5 text-xs text-zinc-300">
                                                                <span className="font-medium text-zinc-200 block truncate max-w-[220px]" title={heal.callerEmail || heal.callerUid}>
                                                                    {heal.callerEmail || heal.callerUid}
                                                                </span>
                                                                {heal.projectName ? (
                                                                    <span 
                                                                        className="block text-[11px] text-zinc-400 font-medium mt-0.5 truncate max-w-[220px]" 
                                                                        title={heal.projectId ? `${heal.projectName} (${heal.projectId})` : heal.projectName}
                                                                    >
                                                                        {heal.projectName}
                                                                    </span>
                                                                ) : heal.projectId ? (
                                                                    <span 
                                                                        className="block text-[11px] font-mono text-zinc-500 mt-0.5 truncate max-w-[220px]" 
                                                                        title={heal.projectId}
                                                                    >
                                                                        {heal.projectId}
                                                                    </span>
                                                                ) : (
                                                                    <span className="block text-[11px] font-mono text-zinc-600 mt-0.5 select-none">
                                                                        —
                                                                    </span>
                                                                )}
                                                            </td>
                                                            <td className={`p-3.5 ${DATA_TABLE_TOKENS.monoCell} text-right text-zinc-400`}>
                                                                {heal.totalTokens.toLocaleString()}
                                                            </td>
                                                            <td className={`p-3.5 ${DATA_TABLE_TOKENS.monoCell} text-right text-red-400 font-bold`}>
                                                                ${heal.costUsd.toFixed(5)}
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                    </ResponsiveTableFrame>
                                )}

                                {!isPrinting && jitHeals.length > jitVisibleCount && (
                                    <div className="flex justify-center pt-1 print:hidden">
                                        <Button
                                            type="button"
                                            variant="secondary"
                                            size="sm"
                                            data-testid="jit-show-more-btn"
                                            onClick={() => setJitVisibleCount(prev => prev + ADMIN_LOG_PAGE_SIZE)}
                                        >
                                            Show more ({jitHeals.length - jitVisibleCount} remaining)
                                        </Button>
                                    </div>
                                )}
                            </div>

                            {/* Failed & Auto-Refunded Curations (Sunk Cost Audit) Section */}
                            <div id="admin-curation-failures" className="space-y-4 pt-6 border-t border-zinc-800/80" data-testid="admin-curation-failures-section">
                                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-zinc-800 pb-4">
                                    <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
                                            <div className="flex items-start sm:items-center justify-between sm:justify-start gap-2 w-full sm:w-auto">
                                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-white leading-snug`}>
                                                    Failed &amp; Auto-Refunded Curations
                                                </h3>
                                                <InfoTooltip
                                                    align="right"
                                                    className="mt-1 sm:mt-0 shrink-0"
                                                    content="Permanent audit ledger of in-flight pipeline failures and 5-minute stale-lock reaper recoveries, capturing refunded tokens alongside partial Gemini API spend already incurred prior to abort."
                                                />
                                            </div>
                                            <Pill tone="danger" variant="outlined" size="sm" mono>
                                                Sunk Cost Audit
                                            </Pill>
                                        </div>
                                        <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
                                            Audit log of failed or reaped curations, token refunds, and sunk Gemini API spend.
                                        </p>
                                    </div>

                                    <div className="flex flex-wrap items-center gap-5 sm:gap-6 font-mono text-xs shrink-0">
                                        <div>
                                            <span className="text-zinc-500 block text-[10px] uppercase">Failed Jobs</span>
                                            <span className="text-white font-bold">{curationFailures.length}</span>
                                        </div>
                                        <div>
                                            <span className="text-zinc-500 block text-[10px] uppercase">Refunded</span>
                                            <span className="text-emerald-300 font-bold">+{curationFailures.reduce((acc, f) => acc + f.tokensRefunded, 0)}T</span>
                                        </div>
                                        <div>
                                            <span className="text-zinc-500 block text-[10px] uppercase">Sunk API Cost</span>
                                            <span className="text-rose-400 font-bold">${curationFailures.reduce((acc, f) => acc + f.sunkCostUsd, 0).toFixed(4)}</span>
                                        </div>
                                    </div>
                                </div>

                                {isLoading && curationFailures.length === 0 ? (
                                    <div className={`border border-zinc-800 bg-zinc-950/20 p-6 text-center text-zinc-500 text-xs italic ${RADIUS_TOKENS.frame}`}>
                                        Loading failure &amp; refund receipts...
                                    </div>
                                ) : curationFailures.length === 0 ? (
                                    <div className={`border border-zinc-800 bg-zinc-950/20 p-6 text-center text-zinc-500 text-xs italic ${RADIUS_TOKENS.frame}`}>
                                        No failed or reaped curation events recorded.
                                    </div>
                                ) : useCompact ? (
                                    <ResponsiveTableFrame mode="mobile" data-testid="curation-failures-mobile-list">
                                        {(isPrinting ? curationFailures : curationFailures.slice(0, failuresVisibleCount)).map((fail, idx, arr) => {
                                            const d = new Date(fail.timestamp);
                                            const dateStr = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ', ' +
                                                d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
                                            const sourceLabel =
                                                fail.source === 'stale_reaper'
                                                    ? 'Stale Reaper'
                                                    : fail.source === 'column2_error'
                                                        ? 'Topology Error'
                                                        : 'Worker Crash';
                                            const sourceTone: PillTone =
                                                fail.source === 'stale_reaper' ? 'warning' : 'danger';
                                            return (
                                                <div
                                                    key={fail.id}
                                                    data-testid={`curation-failure-row-${fail.id}`}
                                                    className={`p-4 space-y-2.5 ${DATA_TABLE_TOKENS.getStackedRowClass(idx, arr.length)}`}
                                                >
                                                    <div className="flex items-start justify-between gap-3">
                                                        <div className="min-w-0 flex-1">
                                                            <span className={`${DATA_TABLE_TOKENS.primaryTitle} block truncate`}>{fail.userEmail || fail.uid}</span>
                                                            <span className={`block ${DATA_TABLE_TOKENS.subtitle} truncate`}>
                                                                {fail.seedArtists || fail.projectName || fail.projectId || '-'}
                                                            </span>
                                                            {fail.projectId && (
                                                                <span className="block text-[10px] font-mono text-zinc-500 truncate">
                                                                    {fail.projectId}
                                                                </span>
                                                            )}
                                                        </div>
                                                        <div className="text-right font-mono tabular-nums shrink-0">
                                                            <span className="block text-xs text-emerald-300 font-semibold whitespace-nowrap">
                                                                {fail.tokensRefunded > 0 ? `+${fail.tokensRefunded}T` : '0T'}
                                                            </span>
                                                            <span className="block text-[11px] text-rose-400 font-bold whitespace-nowrap">
                                                                ${fail.sunkCostUsd.toFixed(4)}
                                                            </span>
                                                        </div>
                                                    </div>

                                                    <div className="space-y-1">
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            <Pill tone={sourceTone} variant="outlined" size="sm">
                                                                {sourceLabel}
                                                            </Pill>
                                                            {fail.errorCode && (
                                                                <Pill tone="neutral" variant="outlined" size="xs" mono>
                                                                    {fail.errorCode}
                                                                </Pill>
                                                            )}
                                                        </div>
                                                        <p className="text-xs text-zinc-300 break-words">{fail.reason}</p>
                                                        {fail.errorMessage && (
                                                            <p className="text-[11px] text-zinc-500 break-words">{fail.errorMessage}</p>
                                                        )}
                                                    </div>

                                                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-800/60 text-[11px] font-mono tabular-nums text-zinc-400">
                                                        <span className="whitespace-nowrap">{dateStr}</span>
                                                        <span className="whitespace-nowrap shrink-0">{fail.sunkTotalTokens.toLocaleString()} tok</span>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </ResponsiveTableFrame>
                                ) : (
                                    <ResponsiveTableFrame mode="desktop" data-testid="curation-failures-desktop-table">
                                        <table className="w-full text-left border-collapse min-w-[780px]">
                                            <thead>
                                                <tr className={DATA_TABLE_TOKENS.theadRow}>
                                                    <th className={DATA_TABLE_TOKENS.th}>Date</th>
                                                    <th className={DATA_TABLE_TOKENS.th}>User / Project</th>
                                                    <th className={DATA_TABLE_TOKENS.th}>Source</th>
                                                    <th className={DATA_TABLE_TOKENS.th}>Reason</th>
                                                    <th className={`${DATA_TABLE_TOKENS.th} text-right`}>Refunded</th>
                                                    <th className={`${DATA_TABLE_TOKENS.th} text-right`}>Sunk Tokens</th>
                                                    <th className={`${DATA_TABLE_TOKENS.th} text-right`}>Sunk Cost</th>
                                                </tr>
                                            </thead>
                                            <tbody className={DATA_TABLE_TOKENS.tbody}>
                                                {(isPrinting ? curationFailures : curationFailures.slice(0, failuresVisibleCount)).map((fail, idx) => {
                                                    const d = new Date(fail.timestamp);
                                                    const dateStr = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ', ' +
                                                        d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
                                                    const sourceLabel =
                                                        fail.source === 'stale_reaper'
                                                            ? 'Stale Reaper'
                                                            : fail.source === 'column2_error'
                                                                ? 'Topology Error'
                                                                : 'Worker Crash';
                                                    const sourceTone: PillTone =
                                                        fail.source === 'stale_reaper' ? 'warning' : 'danger';
                                                    return (
                                                        <tr key={fail.id} className={DATA_TABLE_TOKENS.getDesktopRowClass(idx)}>
                                                            <td className={`p-3.5 ${DATA_TABLE_TOKENS.monoCell} text-zinc-400 whitespace-nowrap`}>
                                                                {dateStr}
                                                            </td>
                                                            <td className="p-3.5">
                                                                <span className={`${DATA_TABLE_TOKENS.primaryTitle} block truncate max-w-[220px]`} title={fail.userEmail || fail.uid}>
                                                                    {fail.userEmail || fail.uid}
                                                                </span>
                                                                <span className={`block ${DATA_TABLE_TOKENS.subtitle} truncate max-w-[220px]`} title={fail.seedArtists || fail.projectName || fail.projectId || undefined}>
                                                                    {fail.seedArtists || fail.projectName || fail.projectId || '-'}
                                                                </span>
                                                                {fail.projectId && (
                                                                    <span className="block text-[10px] font-mono text-zinc-500 truncate max-w-[220px]" title={fail.projectId}>
                                                                        {fail.projectId}
                                                                    </span>
                                                                )}
                                                            </td>
                                                            <td className="p-3.5 text-xs whitespace-nowrap">
                                                                <div className="flex flex-col items-start gap-1">
                                                                    <Pill tone={sourceTone} variant="outlined" size="sm">
                                                                        {sourceLabel}
                                                                    </Pill>
                                                                    {fail.errorCode && (
                                                                        <Pill tone="neutral" variant="outlined" size="xs" mono>
                                                                            {fail.errorCode}
                                                                        </Pill>
                                                                    )}
                                                                </div>
                                                            </td>
                                                            <td className="p-3.5 text-xs text-zinc-400 max-w-[260px]">
                                                                <span className="block truncate text-zinc-300" title={fail.reason}>
                                                                    {fail.reason}
                                                                </span>
                                                                {fail.errorMessage && (
                                                                    <span className="block text-[11px] text-zinc-500 truncate mt-0.5" title={fail.errorMessage}>
                                                                        {fail.errorMessage}
                                                                    </span>
                                                                )}
                                                            </td>
                                                            <td className={`p-3.5 ${DATA_TABLE_TOKENS.monoCell} text-right text-emerald-300 font-semibold whitespace-nowrap`}>
                                                                {fail.tokensRefunded > 0 ? `+${fail.tokensRefunded}T` : '0T'}
                                                            </td>
                                                            <td className={`p-3.5 ${DATA_TABLE_TOKENS.monoCell} text-right text-zinc-400 whitespace-nowrap`}>
                                                                {fail.sunkTotalTokens.toLocaleString()}
                                                            </td>
                                                            <td className={`p-3.5 ${DATA_TABLE_TOKENS.monoCell} text-right text-rose-400 font-bold whitespace-nowrap`}>
                                                                ${fail.sunkCostUsd.toFixed(4)}
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                    </ResponsiveTableFrame>
                                )}

                                {!isPrinting && curationFailures.length > failuresVisibleCount && (
                                    <div className="flex justify-center pt-1 print:hidden">
                                        <Button
                                            type="button"
                                            variant="secondary"
                                            size="sm"
                                            data-testid="curation-failures-show-more-btn"
                                            onClick={() => setFailuresVisibleCount(prev => prev + ADMIN_LOG_PAGE_SIZE)}
                                        >
                                            Show more ({curationFailures.length - failuresVisibleCount} remaining)
                                        </Button>
                                    </div>
                                )}
                            </div>
                        </>
                    )}

                </div>
            </main>

            <footer className="w-full p-8 text-zinc-400 text-sm z-10 relative bg-neutral-900 flex-shrink-0 border-t border-neutral-800 mt-10 print:hidden">
                <div className="container mx-auto text-center">
                    <ZceneLogo className="h-8 w-auto text-primary mx-auto mb-4" />
                    <p className="text-zinc-600">
                        {isNormalUserView
                            ? "© 2027 Zcene. Own Music Discovery."
                            : "© 2027 Zcene Admin Console. Restricted access authorization archives."}
                    </p>
                </div>
                </footer>
            </div>

            {/* Permanent Delete Stack Archive Item Confirmation Modal */}
            {stackItemToDelete && !isInspectingOtherUser && (() => {
                const targetKey = stackItemToDelete.docId || stackItemToDelete.id;
                const targetName = stackItemToDelete.displayName || cleanArtistDisplayName(stackItemToDelete.id);
                const isDeleting = Boolean(busyStackDocIds[targetKey]);
                return (
                    <ModalBackdrop className="z-[110]" onClick={() => !isDeleting && setStackItemToDelete(null)}>
                        <ModalContainer className="text-left" data-testid="stack-archive-delete-modal">
                            <ModalHeader>
                                <div className="flex items-center gap-2 min-w-0">
                                    <span className="material-symbols-outlined text-red-400 !text-[18px] shrink-0">delete_forever</span>
                                    <h3 className={MODAL_TITLE_CLASS}>Permanently Delete Discovery?</h3>
                                </div>
                                <ModalCloseButton
                                    disabled={isDeleting}
                                    onClick={() => setStackItemToDelete(null)}
                                    ariaLabel="Close delete confirmation"
                                />
                            </ModalHeader>

                            <ModalBody className="space-y-3">
                                <p className="leading-relaxed text-zinc-300 break-words">
                                    Are you sure you want to permanently remove <span className="font-semibold text-white">{targetName}</span>
                                    {stackItemToDelete.discoveredVia ? (
                                        <> (discovered via <span className="text-white">{stackItemToDelete.discoveredVia}</span>)</>
                                    ) : null}
                                    {' '}from your Stack Archive? This cannot be undone.
                                </p>
                            </ModalBody>

                            <ModalFooter>
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="md"
                                    disabled={isDeleting}
                                    onClick={() => setStackItemToDelete(null)}
                                    className="!px-4"
                                >
                                    Cancel
                                </Button>
                                <Button
                                    type="button"
                                    variant="destructive"
                                    size="md"
                                    disabled={isDeleting}
                                    data-testid="stack-archive-confirm-delete-btn"
                                    onClick={handleConfirmPermanentDelete}
                                >
                                    {isDeleting ? 'Deleting...' : 'Delete Forever'}
                                </Button>
                            </ModalFooter>
                        </ModalContainer>
                    </ModalBackdrop>
                );
            })()}
        </div>
    );
};
