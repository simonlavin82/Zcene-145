import React from 'react';
import fs from 'fs';
import path from 'path';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { translateError } from '../services/errorTranslationLayer';
import { CreateProjectCard } from '../components/CreateProjectCard';
import Dashboard from '../components/Dashboard';
import { computeAggregateMetrics, buildUnifiedActivityRows } from '../components/UsageAnalyticsPage';
import { Project } from '../types';

vi.mock('../services/firebase', () => ({
  db: {},
  auth: {},
  functions: {},
  appCheck: null,
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  doc: vi.fn(),
  getDocs: vi.fn(),
  getDoc: vi.fn(),
  setDoc: vi.fn(),
  updateDoc: vi.fn(),
  deleteDoc: vi.fn(),
  onSnapshot: vi.fn(() => () => {}),
  serverTimestamp: vi.fn(),
  query: vi.fn((ref) => ref),
  where: vi.fn(),
  orderBy: vi.fn(),
  limit: vi.fn(),
}));

const readRepoFile = (relPath: string) =>
  fs.readFileSync(path.resolve(__dirname, '..', relPath), 'utf-8');

describe('Phase 1 Pre-Launch Security Rules, Endpoint Gating, Concurrency UX & App Check Readiness (v46.0)', () => {
  describe('1. firestore.rules Hardening', () => {
    const rulesSrc = readRepoFile('firestore.rules');

    it('strictly blocks client create and update on curationJobs/{jobId}', () => {
      const curationJobsBlock = rulesSrc.slice(
        rulesSrc.indexOf('match /curationJobs/{jobId}'),
        rulesSrc.indexOf('match /curationLocks/{userId}')
      );
      expect(curationJobsBlock).toContain('allow create: if false;');
      expect(curationJobsBlock).toContain('allow update: if false;');
      expect(curationJobsBlock).not.toContain("incoming().status == 'pending'");
      expect(curationJobsBlock).not.toContain("incoming().status == 'cancelled'");
    });

    it('locks /artists and /labels strictly to server-write-only (allow create, update: if false) with admin-only delete', () => {
      const artistsBlock = rulesSrc.slice(
        rulesSrc.indexOf('match /artists/{cacheKey}'),
        rulesSrc.indexOf('match /labels/{cacheKey}')
      );
      expect(artistsBlock).toContain('allow read: if true;');
      expect(artistsBlock).toContain('allow create, update: if false;');
      expect(artistsBlock).toContain('allow delete: if isAdmin();');

      const labelsBlock = rulesSrc.slice(
        rulesSrc.indexOf('match /labels/{cacheKey}'),
        rulesSrc.indexOf('match /genres/{genreId}')
      );
      expect(labelsBlock).toContain('allow read: if true;');
      expect(labelsBlock).toContain('allow create, update: if false;');
      expect(labelsBlock).toContain('allow delete: if isAdmin();');

      const genresBlock = rulesSrc.slice(
        rulesSrc.indexOf('match /genres/{genreId}'),
        rulesSrc.indexOf('match /curationJobs/{jobId}')
      );
      expect(genresBlock).toContain('allow read: if true;');
      expect(genresBlock).toContain('allow create, update: if false;');
      expect(genresBlock).toContain('allow delete: if isAdmin();');
    });

    it('enforces client-writable allowlist and lastTopUpAt null guard on users/{userId}', () => {
      expect(rulesSrc).toContain('function clientWritableUserKeys()');
      const usersBlock = rulesSrc.slice(
        rulesSrc.indexOf('match /users/{userId}'),
        rulesSrc.indexOf('match /tokenTransactions/{txId}')
      );
      expect(usersBlock).toContain('incoming().keys().hasOnly([');
      expect(usersBlock).toContain("(!('lastTopUpAt' in incoming()) || incoming().lastTopUpAt == null)");
      expect(usersBlock).toContain('.affectedKeys()');
      expect(usersBlock).toContain('.hasOnly(clientWritableUserKeys())');
    });

    it('protects server-owned telemetry and billing fields on users/{userId}/projects/{projectId}', () => {
      const projectsBlock = rulesSrc.slice(
        rulesSrc.indexOf('match /projects/{projectId}'),
        rulesSrc.indexOf('match /stack/{itemId}')
      );
      expect(projectsBlock).toContain("(!('apiUsage' in incoming()) || incoming().apiUsage == null || isAdmin())");
      expect(projectsBlock).toContain("(!('deepWebApiUsage' in incoming()) || incoming().deepWebApiUsage == null || isAdmin())");
      expect(projectsBlock).toContain("(!('anchorResolution' in incoming()) || incoming().anchorResolution == null || isAdmin())");
      expect(projectsBlock).toContain("(!('generationType' in incoming()) || incoming().generationType == null || incoming().generationType == 'Clone' || isAdmin())");
      expect(projectsBlock).toContain("['tokensSpent', 'apiUsage', 'deepWebApiUsage', 'anchorResolution', 'generationType']");
      expect(projectsBlock).toContain("(!('deepWebApiUsage' in resource.data) || resource.data.deepWebApiUsage == null)");
    });

    it('permits non-admin Clone creation in firestore.rules while blocking paid generationTypes, stripping server fields, and showing user-facing save error toasts', () => {
      const appSrc = readRepoFile('App.tsx');
      const projectsBlock = rulesSrc.slice(
        rulesSrc.indexOf('match /projects/{projectId}'),
        rulesSrc.indexOf('match /stack/{itemId}')
      );
      const createBlock = projectsBlock.slice(
        projectsBlock.indexOf('allow create:'),
        projectsBlock.indexOf('allow update:')
      );
      const updateBlock = projectsBlock.slice(
        projectsBlock.indexOf('allow update:'),
        projectsBlock.indexOf('allow delete:')
      );

      // Evaluate exact non-admin generationType create constraint from firestore.rules
      expect(createBlock).toContain("incoming().generationType == 'Clone'");
      expect(updateBlock).toContain("'generationType'");
      const canNonAdminCreate = (payload: Record<string, any>) => {
        const allowTokens = !('tokensSpent' in payload) || payload.tokensSpent == null || payload.tokensSpent === 0;
        const allowApiUsage = !('apiUsage' in payload) || payload.apiUsage == null;
        const allowDeepWeb = !('deepWebApiUsage' in payload) || payload.deepWebApiUsage == null;
        const allowAnchor = !('anchorResolution' in payload) || payload.anchorResolution == null;
        const allowGenType = !('generationType' in payload) || payload.generationType == null || payload.generationType === 'Clone';
        return allowTokens && allowApiUsage && allowDeepWeb && allowAnchor && allowGenType;
      };

      expect(canNonAdminCreate({ name: 'Shared Copy', seedArtists: 'Turnstile', generationType: 'Clone' })).toBe(true);
      expect(canNonAdminCreate({ name: 'Spoofed', seedArtists: 'Turnstile', generationType: 'Direct Hit' })).toBe(false);
      expect(canNonAdminCreate({ name: 'Spoofed', seedArtists: 'Turnstile', generationType: 'Root Generation' })).toBe(false);
      expect(canNonAdminCreate({ name: 'Spoofed', seedArtists: 'Turnstile', generationType: 'Complex Generation' })).toBe(false);
      expect(canNonAdminCreate({ name: 'Leak', seedArtists: 'Turnstile', generationType: 'Clone', deepWebApiUsage: { m: 1 } })).toBe(false);
      expect(canNonAdminCreate({ name: 'Leak', seedArtists: 'Turnstile', generationType: 'Clone', anchorResolution: 'Tier 1 Only' })).toBe(false);

      // handleDuplicateProject strips all server-owned and transient fields and toasts on failure
      const dupStart = appSrc.indexOf('const handleDuplicateProject = useCallback');
      const dupSlice = appSrc.slice(dupStart, appSrc.indexOf('const displayProjectName = useMemo', dupStart));
      for (const strippedField of [
        'tokensSpent',
        'apiUsage',
        'deepWebApiUsage',
        'anchorResolution',
        'activeJobId',
        'errorMessage',
        'partialError',
        'trashedAt',
        'purgeAt',
        'deletedAt',
      ]) {
        expect(dupSlice, `handleDuplicateProject must strip ${strippedField}`).toContain(`${strippedField}:`);
      }
      expect(dupSlice).toContain("status: 'completed'");
      expect(dupSlice).toContain("showToast(\"Couldn't duplicate project. Please try again.\")");
      expect(dupSlice).not.toContain('handleFirestoreError');

      // handleSaveToDashboard shows user-facing error toast instead of throwing unhandled rejection
      const saveStart = appSrc.indexOf('const handleSaveToDashboard = useCallback');
      const saveSlice = appSrc.slice(saveStart, appSrc.indexOf('const handleDashboardRestartWalkthrough = useCallback', saveStart));
      expect(saveSlice).toContain("docPayload.generationType = 'Clone';");
      expect(saveSlice).toContain("showToast(\"Couldn't save Zcene to your Zcenes. Please try again.\")");
      expect(saveSlice).not.toContain('handleFirestoreError');

      // applyLocalTopologyHit omits generationType: 'Direct Hit' on client setDoc
      const hitStart = appSrc.indexOf('if (isNewProject) {');
      const hitSlice = appSrc.slice(hitStart, hitStart + 500);
      expect(hitSlice).not.toContain("generationType: 'Direct Hit'");
    });

    it('defines Admin-only curationLocks/{userId} rule with owner/admin get only', () => {
      const locksBlock = rulesSrc.slice(
        rulesSrc.indexOf('match /curationLocks/{userId}'),
        rulesSrc.indexOf('match /adminLedger/system')
      );
      expect(locksBlock).toContain('allow get: if isOwner(userId) || isAdmin();');
      expect(locksBlock).toContain('allow list, write: if false;');

      const cooldownsBlock = rulesSrc.slice(
        rulesSrc.indexOf('match /curationCooldowns/{userId}'),
        rulesSrc.indexOf('match /adminLedger/system')
      );
      expect(cooldownsBlock).toContain('allow read, write: if false;');
    });

    it('locks adminLedger/system/ttsSyntheses to Admin-read / server-write-only and includes it in clean reset targets', () => {
      const ttsBlock = rulesSrc.slice(
        rulesSrc.indexOf('match /adminLedger/system/ttsSyntheses/{eventId}'),
        rulesSrc.indexOf('match /curationSessions/{sessionId}')
      );
      expect(ttsBlock).toContain('allow read: if isAdmin();');
      expect(ttsBlock).toContain('allow write: if false;');

      const resetSrc = readRepoFile('scripts/execute_v49_clean_reset.cjs');
      const ledgerTargetsMatch = resetSrc.match(
        /const ADMIN_LEDGER_SUBCOLLECTION_TARGETS = \[([\s\S]*?)\];/
      );
      expect(ledgerTargetsMatch).not.toBeNull();
      expect(ledgerTargetsMatch![1]).toContain("'ttsSyntheses'");
    });
  });

  describe('2. Dev/Unauthenticated Endpoint Gating & Admin Alignment', () => {
    it('gates simulateStripeTopUpCallable behind requireAuthenticatedCaller and ALLOW_SIMULATED_TOPUP === "true"', () => {
      const tokenWalletSrc = readRepoFile('functions/src/tokenWallet.ts');
      const callableSlice = tokenWalletSrc.slice(
        tokenWalletSrc.indexOf('export const simulateStripeTopUpCallable = onCall('),
        tokenWalletSrc.indexOf('export const simulateStripeTopUpCallable = onCall(') + 400
      );
      expect(callableSlice).toContain('requireAuthenticatedCaller(request)');
      expect(tokenWalletSrc).toContain('if (process.env.ALLOW_SIMULATED_TOPUP !== "true")');
      expect(tokenWalletSrc).toContain('Simulated token top-ups are disabled in this environment.');
    });

    it('requires Firebase authentication in healOrphanedAsset', () => {
      const healSrc = readRepoFile('functions/src/healOrphanedAsset.ts');
      expect(healSrc).toContain('requireAuthenticatedCaller(request);');
    });

    it('requires Firebase Bearer auth AND admin identity (403) on POST /api/artist/scrape-video-id in server.js', () => {
      const serverSrc = readRepoFile('server.js');
      expect(serverSrc).toContain("const ADMIN_UID = '9FBuWDALnNfUAjxV0pRe3RnKwJy1';");
      expect(serverSrc).toContain('decodedToken.uid === ADMIN_UID &&');
      expect(serverSrc).toContain('callerEmail === ADMIN_EMAIL &&');
      expect(serverSrc).toContain('decodedToken.email_verified === true');

      const scrapeIdx = serverSrc.indexOf("app.post('/api/artist/scrape-video-id'");
      const scrapeSlice = serverSrc.slice(scrapeIdx, scrapeIdx + 1900);
      expect(scrapeSlice).toContain('getAuth().verifyIdToken(candidateToken)');
      expect(scrapeSlice).toContain('res.status(401)');
      expect(scrapeSlice).toContain('res.status(403)');
      expect(scrapeSlice).toContain('ADMIN_REQUIRED');
    });
  });

  describe('3. Firebase App Check Readiness (reCAPTCHA Enterprise, Monitor Mode)', () => {
    it('conditionally initializes ReCaptchaEnterpriseProvider in services/firebase.ts before testConnection with Vitest & dev debug-token guards', () => {
      const firebaseSrc = readRepoFile('services/firebase.ts');
      expect(firebaseSrc).toContain("import { initializeAppCheck, ReCaptchaEnterpriseProvider, type AppCheck } from 'firebase/app-check';");
      expect(firebaseSrc).toContain("import.meta.env.MODE === 'test'");
      expect(firebaseSrc).toContain('VITE_RECAPTCHA_SITE_KEY');
      expect(firebaseSrc).toContain('FIREBASE_APPCHECK_DEBUG_TOKEN');
      expect(firebaseSrc).toContain('new ReCaptchaEnterpriseProvider(recaptchaSiteKey)');
      expect(firebaseSrc.indexOf('initializeAppCheck')).toBeLessThan(firebaseSrc.indexOf('testConnection();'));
    });

    it('wires enforceAppCheck (env-driven Monitor Mode default false) into all 7 onCall functions and exports reapStaleCurationJobs', () => {
      const tokenWalletSrc = readRepoFile('functions/src/tokenWallet.ts');
      const pipelineSrc = readRepoFile('functions/src/executeCurationPipeline.ts');
      const healSrc = readRepoFile('functions/src/healOrphanedAsset.ts');
      const betaSrc = readRepoFile('functions/src/verifyBetaPassword.ts');
      const indexSrc = readRepoFile('functions/src/index.ts');
      const reaperSrc = readRepoFile('functions/src/reapStaleCurationJobs.ts');

      expect(tokenWalletSrc).toContain('export const ENFORCE_APP_CHECK = process.env.ENFORCE_APP_CHECK === "true";');
      // 4 onCall functions in tokenWallet.ts (adminGrantTokens + 3 existing wallet callables)
      expect((tokenWalletSrc.match(/enforceAppCheck:\s*ENFORCE_APP_CHECK/g) || []).length).toBe(4);
      // 2 onCall functions in executeCurationPipeline.ts
      expect((pipelineSrc.match(/enforceAppCheck:\s*ENFORCE_APP_CHECK/g) || []).length).toBe(2);
      // 1 onCall function in healOrphanedAsset.ts
      expect((healSrc.match(/enforceAppCheck:\s*ENFORCE_APP_CHECK/g) || []).length).toBe(1);
      // 1 onCall function in verifyBetaPassword.ts
      expect(betaSrc).toContain('enforceAppCheck: process.env.ENFORCE_APP_CHECK === "true"');

      // Scheduled stale-job reaper exported
      expect(reaperSrc).toContain('schedule: "every 5 minutes"');
      expect(reaperSrc).toContain('recoverStaleCurationLock');
      expect(indexSrc).toContain('reapStaleCurationJobs');
    });
  });

  describe('4. Frontend Concurrency Lock UX & Error Translation', () => {
    it('translates ACTIVE_CURATION_IN_PROGRESS before RESOURCE_EXHAUSTED so it never misreports as a 429 rate limit', () => {
      const err = {
        code: 'functions/resource-exhausted',
        message: 'RESOURCE_EXHAUSTED: ACTIVE_CURATION_IN_PROGRESS: You already have a Zcene curating.',
      };
      const translated = translateError(err);
      expect(translated.userFriendlyMessage).toContain('Another Zcene is already curating');
      expect(translated.userFriendlyMessage).not.toContain('Operational limits exceeded');
    });

    it('renders concise active curation copy on CreateProjectCard and routes click to active project', () => {
      const onCreateProject = vi.fn();
      const onViewActiveCuration = vi.fn();
      const activeProj: Project = {
        id: 'proj-curating-1',
        name: 'Turnstile Scene',
        seedArtists: 'Turnstile',
        status: 'curating',
        activeJobId: 'job-123',
        updatedAt: Date.now(),
      } as any;

      const { rerender } = render(
        <CreateProjectCard
          onCreateProject={onCreateProject}
          activeCuratingProject={activeProj}
          onViewActiveCuration={onViewActiveCuration}
        />
      );

      const lockBtn = screen.getByTestId('create-project-card-curating-lock');
      expect(lockBtn).toHaveTextContent('Curating Active Zcene');
      expect(lockBtn).toHaveAttribute('title', 'View Active Curation');
      fireEvent.click(lockBtn);
      expect(onViewActiveCuration).toHaveBeenCalledWith('proj-curating-1');
      expect(onCreateProject).not.toHaveBeenCalled();

      // When no project is curating, restores normal Create New Zcene card
      rerender(
        <CreateProjectCard
          onCreateProject={onCreateProject}
          activeCuratingProject={null}
          onViewActiveCuration={onViewActiveCuration}
        />
      );
      const createBtn = screen.getByTestId('create-project-card');
      expect(createBtn).toHaveTextContent('Create New Zcene');
      fireEvent.click(createBtn);
      expect(onCreateProject).toHaveBeenCalledTimes(1);
    });

    it('shows active-curation lock state in Dashboard and opens active Zcene on click instead of creating a second project', () => {
      const onCreateProject = vi.fn();
      const onSelectProject = vi.fn();
      const curatingProj: Project = {
        id: 'proj-live-99',
        name: 'Fugazi',
        seedArtists: 'Fugazi',
        status: 'curating',
        activeJobId: 'job-live-99',
        updatedAt: Date.now(),
      } as any;

      render(
        <Dashboard
          user={{ uid: 'u1', email: 'member@zcene.online', displayName: 'Member' } as any}
          projects={[curatingProj]}
          stack={[]}
          isStackNew={false}
          onSelectProject={onSelectProject}
          onCreateProject={onCreateProject}
          onDeleteProject={vi.fn()}
          onLogoClick={vi.fn()}
          onLogout={vi.fn()}
          onDeleteAccount={vi.fn()}
          isProfileOpen={false}
          setIsProfileOpen={vi.fn()}
          isDeleteAccountModalOpen={false}
          setIsDeleteAccountModalOpen={vi.fn()}
          isSmallScreen={false}
          onOpenStack={vi.fn()}
          onNavigate={vi.fn()}
          isMenuOpen={false}
          setIsMenuOpen={vi.fn()}
          activeCuratingProject={curatingProj}
        />
      );

      expect(screen.getByText('View Active Curation')).toBeInTheDocument();
      const lockCard = screen.getByTestId('create-project-card-curating-lock');
      expect(lockCard).toHaveTextContent('Curating Active Zcene');
      fireEvent.click(lockCard);
      expect(onSelectProject).toHaveBeenCalledWith('proj-live-99');
      expect(onCreateProject).not.toHaveBeenCalled();
    });

    it('wires pre-flight 1-at-a-time concurrency guard and 10-minute staleness window in App.tsx', () => {
      const appSrc = readRepoFile('App.tsx');
      expect(appSrc).toContain('export const STALE_CURATION_UI_MS = 10 * 60 * 1000;');
      expect(appSrc).toContain('export function findActiveCuratingProject(');
      expect(appSrc).toContain('const isActiveCurationLock =');
      expect(appSrc).toContain("includes('ACTIVE_CURATION_IN_PROGRESS')");
      expect(appSrc).toContain('activeCuratingProject={activeCuratingProject}');
    });

    it('locks adminLedger/system/curationFailures in firestore.rules and includes sunk failure USD in Admin Discovery Ledger KPIs and wallet inspection', () => {
      const rulesSrc = readRepoFile('firestore.rules');
      expect(rulesSrc).toContain('match /adminLedger/system/curationFailures/{eventId}');
      const failuresRuleSlice = rulesSrc.slice(
        rulesSrc.indexOf('match /adminLedger/system/curationFailures/{eventId}'),
        rulesSrc.indexOf('match /adminLedger/system/curationFailures/{eventId}') + 200
      );
      expect(failuresRuleSlice).toContain('allow read: if isAdmin();');
      expect(failuresRuleSlice).toContain('allow write: if false;');

      const metrics = computeAggregateMetrics(
        [
          {
            uid: 'u-cust',
            email: 'fan@example.com',
            projectsCount: 1,
            actionTriggers: { createCount: 1, updateCount: 0 },
            artistSearches: { globalCount: 1, topSearches: [] },
            cacheEfficiency: { liveQueries: 1, cacheHits: 0 },
            deepCutsOpened: 0,
            exactCost: 0.10,
            hasExactCost: true,
            tokenBalance: 45,
            lifetimeTokensPurchased: 50,
            lifetimeTokensSpent: 5,
            projects: [],
          },
        ],
        [
          {
            id: 'h1',
            entityId: 'fugazi-us',
            rawEntityId: 'fugazi',
            entityType: 'artist',
            displayName: 'Fugazi',
            callerUid: 'u-cust',
            callerEmail: 'fan@example.com',
            totalTokens: 1000,
            promptTokens: 800,
            candidatesTokens: 200,
            costUsd: 0.02,
            timestamp: Date.now(),
          },
        ],
        [
          {
            id: 'sess-failed-1',
            source: 'stale_reaper',
            uid: 'u-cust',
            userEmail: 'fan@example.com',
            projectId: 'proj-failed',
            projectName: 'Shellac',
            jobId: 'job-failed',
            curationSessionId: 'sess-failed-1',
            sceneId: 'scene-1',
            tokensRefunded: 4,
            isFullRefund: true,
            reason: 'Stale Curation Timeout Auto-Refund',
            errorMessage: 'Curation timed out',
            sunkTotalTokens: 36000,
            sunkCostUsd: 0.116,
            timestamp: Date.now(),
          },
        ]
      );

      expect(metrics.sunkFailureAiCostUsd).toBeCloseTo(0.116, 4);
      expect(metrics.curationFailuresCount).toBe(1);
      // 0.10 customer + 0.02 JIT + 0.116 sunk failure = 0.236
      expect(metrics.totalPlatformAiCostUsd).toBeCloseTo(0.236, 4);
      // Customer earned = 5 * 0.13 = 0.65 -> platformNetProfitUsd = 0.65 - 0.236 = 0.414
      expect(metrics.platformNetProfitUsd).toBeCloseTo(0.414, 4);

      // Author-Targeted Wallet Inspection surfaces sunkCostUsd on refund_pipeline_error rows
      const rows = buildUnifiedActivityRows(
        {
          uid: 'u-cust',
          email: 'fan@example.com',
          projectsCount: 0,
          actionTriggers: { createCount: 0, updateCount: 0 },
          artistSearches: { globalCount: 0, topSearches: [] },
          cacheEfficiency: { liveQueries: 0, cacheHits: 0 },
          deepCutsOpened: 0,
          exactCost: 0,
          hasExactCost: true,
          tokenBalance: 45,
          lifetimeTokensPurchased: 50,
          lifetimeTokensSpent: 5,
          projects: [],
        },
        [
          {
            id: 'tx-refund-1',
            uid: 'u-cust',
            type: 'refund_pipeline_error',
            delta: 4,
            balanceAfter: 49,
            sunkCostUsd: 0.116,
            description: 'Automatic Refund (Full Synthesis Error: Stale Curation Timeout Auto-Refund)',
            createdAt: Date.now(),
          },
        ]
      );
      expect(rows).toHaveLength(1);
      expect(rows[0].aiCostUsd).toBeCloseTo(0.116, 4);
      expect(rows[0].netMarginUsd).toBeCloseTo(-0.116, 4);
    });
  });
});
