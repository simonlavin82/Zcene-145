import React from 'react';
import fs from 'fs';
import path from 'path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import '@testing-library/jest-dom';
import {
  computeAggregateMetrics,
  calculateTelemetryForUser,
  ProductDiscoveryOverviewCards,
  UserTelemetry,
} from '../components/UsageAnalyticsPage';
import { TokenConfirmationDialog } from '../components/SharedModals';
import {
  resolveCurationAnalyticsMode,
  normalizeAnalyticsRoute,
  trackPageView,
  trackCurationDraftStarted,
  trackSceneAdded,
  trackTokenModalOpened,
  trackTokenModalDismissed,
  trackCurationConfirmed,
  trackShareLinkCreated,
  trackZinePdfExported,
} from '../services/analyticsEvents';
import { ADMIN_EMAIL, TOKEN_PRICING } from '../shared/tokenEconomy';
import { View } from '../types';

vi.mock('firebase/functions', () => ({
  httpsCallable: vi.fn(),
}));

vi.mock('../services/firebase', () => ({
  db: {},
  auth: {},
  functions: {},
  appCheck: null,
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn((_db, ...segments) => ({ path: segments.join('/') })),
  doc: vi.fn((_db, ...segments) => ({ path: segments.join('/') })),
  getDocs: vi.fn(),
  getDoc: vi.fn(),
  setDoc: vi.fn(),
  serverTimestamp: vi.fn(),
  query: vi.fn((ref) => ref),
  orderBy: vi.fn(),
  limit: vi.fn(),
  where: vi.fn(),
}));

const makeDoc = (id: string, data: Record<string, any>) => ({
  id,
  data: () => data,
});

const makeCustomerUser = (overrides: Partial<UserTelemetry> = {}): UserTelemetry => ({
  uid: 'cust-1',
  email: 'fan@example.com',
  projectsCount: 0,
  actionTriggers: { createCount: 0, updateCount: 0 },
  artistSearches: { globalCount: 0, topSearches: [] },
  cacheEfficiency: { liveQueries: 0, cacheHits: 0 },
  deepCutsOpened: 0,
  exactCost: 0,
  hasExactCost: true,
  tokenBalance: 100,
  lifetimeTokensPurchased: 100,
  lifetimeTokensSpent: 0,
  projects: [],
  ...overrides,
});

describe('V49.2: Discovery Ledger Row 2 KPIs & GA4 Hesitation Funnel', () => {
  const originalGtag = window.gtag;

  beforeEach(() => {
    window.gtag = vi.fn();
  });

  afterEach(() => {
    window.gtag = originalGtag;
    vi.restoreAllMocks();
  });

  describe('Pillar 1: Row 2 Product & Discovery Mix KPIs', () => {
    it('computes Row 2 metrics strictly for non-Admin customers across all 4 mode buckets, graduation, depth, and repeat pairs', () => {
      // Build real project docs via calculateTelemetryForUser to verify scene parsing & auto-bridge exclusion
      const msRadioheadFugazi = makeDoc('proj-ms-1', {
        name: 'Radiohead + Fugazi',
        seedArtists: 'Radiohead::Fugazi',
        generationType: 'Root Generation',
        tokensSpent: 15,
        createdAt: 1700000001000,
        scenes: JSON.stringify([
          { sceneId: 'scene-1', sceneIndex: 0, title: 'Radiohead', seedArtists: 'Radiohead', discoveryFilters: {} },
          { sceneId: 'scene-2', sceneIndex: 1, title: 'Bridge Scene', customName: 'Bridge Scene', seedArtists: 'Radiohead::Fugazi', discoveryFilters: {} },
          { sceneId: 'scene-3', sceneIndex: 2, title: 'Fugazi', seedArtists: 'Fugazi', discoveryFilters: {} },
        ]),
      });

      const msRadioheadFugaziRepeat = makeDoc('proj-ms-2', {
        name: 'Fugazi + Radiohead',
        seedArtists: 'Fugazi::Radiohead',
        generationType: 'Root Generation',
        tokensSpent: 10,
        createdAt: 1700000002000,
        scenes: JSON.stringify([
          { sceneId: 'scene-1', sceneIndex: 0, title: 'Fugazi', seedArtists: 'Fugazi', discoveryFilters: {} },
          { sceneId: 'scene-2', sceneIndex: 1, title: 'Radiohead', seedArtists: 'Radiohead', discoveryFilters: {} },
        ]),
      });

      const singleDirectHit = makeDoc('proj-dh-1', {
        name: 'Converge',
        seedArtists: 'Converge',
        generationType: 'Direct Hit',
        tokensSpent: 5,
        createdAt: 1700000003000,
        scenes: JSON.stringify([
          { sceneId: 'scene-1', sceneIndex: 0, title: 'Converge', seedArtists: 'Converge', discoveryFilters: {} },
        ]),
      });

      const singleComplex = makeDoc('proj-cx-1', {
        name: 'Botch + Cave In',
        seedArtists: 'Botch::Cave In',
        generationType: 'Complex Generation',
        tokensSpent: 10,
        createdAt: 1700000004000,
        scenes: JSON.stringify([
          { sceneId: 'scene-1', sceneIndex: 0, title: 'Botch + Cave In', seedArtists: 'Botch::Cave In', discoveryFilters: {} },
        ]),
      });

      const singleRoot = makeDoc('proj-sr-1', {
        name: 'Radiohead',
        seedArtists: 'Radiohead',
        generationType: 'Root Generation',
        tokensSpent: 5,
        createdAt: 1700000005000,
        scenes: JSON.stringify([
          { sceneId: 'scene-1', sceneIndex: 0, title: 'Radiohead', seedArtists: 'Radiohead', discoveryFilters: {} },
        ]),
      });

      const clonedShare = makeDoc('proj-clone-1', {
        name: 'Shared Clone',
        seedArtists: 'Shared Artist',
        generationType: 'Clone',
        tokensSpent: 0,
        activeNodesCount: 12,
        artistIds: ['shared-artist'],
        createdAt: 1700000006000,
        scenes: JSON.stringify([
          { sceneId: 'scene-1', sceneIndex: 0, title: 'Shared Artist', seedArtists: 'Shared Artist', discoveryFilters: {} },
        ]),
      });

      // Returning customer A: 3 curations (2 multi-scene, 1 direct hit) + 1 clone = 4 projects, 8 deep cuts, 2 Deep Web calls
      const customerA = calculateTelemetryForUser(
        'alice@example.com',
        {},
        [msRadioheadFugazi, msRadioheadFugaziRepeat, singleDirectHit, clonedShare],
        8,
        {
          tokenBalance: 50,
          lifetimeTokensPurchased: 100,
          lifetimeTokensSpent: 30,
          deepWebApiUsage: { 'gemini-3.6-flash': { calls: 2, prompt: 100, candidates: 50, total: 150 } },
        },
        'uid-a'
      );

      // Returning customer B: 2 curations (1 complex, 1 single-root), 0 multi-scene, 4 deep cuts
      const customerB = calculateTelemetryForUser(
        'bob@example.com',
        {},
        [singleComplex, singleRoot],
        4,
        { tokenBalance: 40, lifetimeTokensPurchased: 50, lifetimeTokensSpent: 15 },
        'uid-b'
      );

      // Single-project customer C: 1 multi-scene curation, 2 deep cuts
      const msSingleCustomer = makeDoc('proj-ms-c', {
        name: 'Deftones + Hum',
        seedArtists: 'Deftones::Hum',
        generationType: 'Root Generation',
        tokensSpent: 10,
        createdAt: 1700000007000,
        scenes: JSON.stringify([
          { sceneId: 'scene-1', sceneIndex: 0, title: 'Deftones', seedArtists: 'Deftones', discoveryFilters: {} },
          { sceneId: 'scene-2', sceneIndex: 1, title: 'Hum', seedArtists: 'Hum', discoveryFilters: {} },
        ]),
      });
      const customerC = calculateTelemetryForUser(
        'carol@example.com',
        {},
        [msSingleCustomer],
        2,
        { tokenBalance: 30, lifetimeTokensPurchased: 40, lifetimeTokensSpent: 10 },
        'uid-c'
      );

      // Admin user: must be 100% excluded from Row 2 metrics
      const adminUser = calculateTelemetryForUser(
        ADMIN_EMAIL,
        {},
        [
          makeDoc('admin-proj', {
            name: 'Admin Only Artist',
            seedArtists: 'Admin Only Artist::Another Admin Artist',
            generationType: 'Complex Generation',
            tokensSpent: 0,
            createdAt: 1700000008000,
            scenes: JSON.stringify([
              { sceneId: 'scene-1', sceneIndex: 0, title: 'Admin Only Artist', seedArtists: 'Admin Only Artist', discoveryFilters: {} },
              { sceneId: 'scene-2', sceneIndex: 1, title: 'Another Admin Artist', seedArtists: 'Another Admin Artist', discoveryFilters: {} },
            ]),
          }),
        ],
        999,
        {
          tokenBalance: 999,
          deepWebApiUsage: { 'gemini-3.6-flash': { calls: 50, prompt: 100, candidates: 50, total: 150 } },
        },
        'uid-admin'
      );

      const metrics = computeAggregateMetrics([customerA, customerB, customerC, adminUser]);

      // 6 non-Clone customer curations: 3 Multi-Scene, 1 Complex, 1 Single-Root, 1 Direct Hit
      expect(metrics.customerCurationsCount).toBe(6);
      expect(metrics.customerMultiSceneCount).toBe(3);
      expect(metrics.customerComplexCount).toBe(1);
      expect(metrics.customerSingleRootCount).toBe(1);
      expect(metrics.customerDirectHitCount).toBe(1);
      expect(metrics.customerAdvancedModeCount).toBe(4);
      expect(metrics.customerAdvancedAdoptionPct).toBeCloseTo((4 / 6) * 100, 4);

      // Graduation: 3 active customer authors, 2 returning (alice + bob), 1 graduated (alice)
      expect(metrics.customerActiveAuthorsCount).toBe(3);
      expect(metrics.customerReturningAuthorsCount).toBe(2);
      expect(metrics.customerGraduatedAuthorsCount).toBe(1);
      expect(metrics.customerGraduationRatePct).toBeCloseTo(50.0, 4);
      expect(metrics.customerAvgZcenesPerAuthor).toBeCloseTo(2.0, 4);

      // Discovery Depth: 7 total customer projects (6 curations + 1 clone), 14 deep cuts, 2 deep web Q&A
      expect(metrics.customerTotalProjectsCount).toBe(7);
      expect(metrics.customerDeepCutsOpened).toBe(14);
      expect(metrics.customerAvgDeepCutsPerZcene).toBeCloseTo(2.0, 4);
      expect(metrics.customerDeepWebConsults).toBe(2);
      expect(metrics.customerClonedSharesCount).toBe(1);

      // Top seeds (deduped once per project: Radiohead appears in proj-ms-1, proj-ms-2, proj-sr-1 -> 3x; Fugazi -> 2x)
      // Admin Only Artist must NOT appear
      expect(metrics.customerTopRootSeeds[0]).toEqual({ name: 'Radiohead', count: 3 });
      expect(metrics.customerTopRootSeeds[1]).toEqual({ name: 'Fugazi', count: 2 });
      expect(metrics.customerTopRootSeeds.some((s) => s.name.includes('Admin'))).toBe(false);

      // Repeat multi-scene pairs: Fugazi + Radiohead (2x); auto-bridge scene inside proj-ms-1 did NOT create duplicate pair count
      expect(metrics.customerRepeatMultiScenePairsCount).toBe(1);
      expect(metrics.customerTopRepeatPair).toEqual({ label: 'Fugazi + Radiohead', count: 2 });
    });

    it('renders clean empty (0-customer) and low-data (1-customer) states, respects Admin preview toggle, and has strictly 0 em-dashes', () => {
      // 0-customer state (Admin only)
      const emptyMetrics = computeAggregateMetrics([
        makeCustomerUser({ email: ADMIN_EMAIL, deepCutsOpened: 10 }),
      ]);

      const { rerender, container } = render(
        <ProductDiscoveryOverviewCards aggregateMetrics={emptyMetrics} isNormalUserView={false} />
      );

      expect(screen.getByTestId('product-discovery-overview-cards')).toBeInTheDocument();
      expect(screen.getByTestId('kpi-multi-scene-adoption')).toHaveTextContent('0 runs');
      expect(screen.getByTestId('kpi-multi-scene-graduation')).toHaveTextContent('Awaiting returning authors (2+ Zcenes)');
      expect(screen.getByTestId('kpi-discovery-depth')).toHaveTextContent('No customer Zcenes recorded yet');
      expect(screen.getByTestId('kpi-top-seeds-pairs')).toHaveTextContent('No customer root artists yet');
      expect(container.textContent).not.toContain('\u2014');
      expect(container.textContent).not.toContain('NaN');
      expect(container.textContent).not.toContain('undefined');

      // 1-customer low-data state (1 Zcene, 0 returning authors)
      const oneCustomerMetrics = computeAggregateMetrics([
        makeCustomerUser({
          email: 'solo@example.com',
          deepCutsOpened: 3,
          projects: [
            {
              id: 'p1',
              seedArtist: 'Jawbreaker',
              canonicalSeed: 'Jawbreaker',
              generationType: 'Root Generation',
              userFacingScope: 'Single-Root Zcene',
              tokensSpent: 5,
              hasRecordedTokens: true,
              cost: 0.01,
              isEstimate: false,
              createdAt: 1700000000000,
              sceneCount: 1,
              rootSeeds: ['Jawbreaker'],
            },
          ],
        }),
      ]);

      rerender(<ProductDiscoveryOverviewCards aggregateMetrics={oneCustomerMetrics} isNormalUserView={false} />);
      expect(screen.getByTestId('kpi-multi-scene-adoption')).toHaveTextContent('0.0%');
      expect(screen.getByTestId('kpi-multi-scene-adoption')).toHaveTextContent('0 / 1');
      expect(screen.getByTestId('kpi-multi-scene-graduation')).toHaveTextContent('0 returning');
      expect(screen.getByTestId('kpi-multi-scene-graduation')).toHaveTextContent('Avg Zcenes / Author: 1.0 (1 active)');
      expect(screen.getByTestId('kpi-discovery-depth')).toHaveTextContent('3.0');
      expect(screen.getByTestId('kpi-discovery-depth')).toHaveTextContent('Across 1 customer Zcene');
      expect(screen.getByTestId('kpi-top-seeds-pairs')).toHaveTextContent('Jawbreaker');
      expect(screen.getByTestId('kpi-top-seeds-pairs')).toHaveTextContent('1 distinct root seed curated');
      expect(container.textContent).not.toContain('\u2014');

      // Preview as Standard User / normal user hides Row 2 completely
      rerender(<ProductDiscoveryOverviewCards aggregateMetrics={oneCustomerMetrics} isNormalUserView={true} />);
      expect(screen.queryByTestId('product-discovery-overview-cards')).not.toBeInTheDocument();
    });

    it('adds zero new Firestore queries in UsageAnalyticsPage.tsx fetchLedger and contains zero em-dashes in Row 2 implementation', () => {
      const analyticsSrc = fs.readFileSync(
        path.resolve(__dirname, '../components/UsageAnalyticsPage.tsx'),
        'utf-8'
      );
      const fetchStart = analyticsSrc.indexOf('const fetchLedger = useCallback');
      const fetchEnd = analyticsSrc.indexOf('const handleToggleJit = async');
      expect(fetchStart).toBeGreaterThan(-1);
      expect(fetchEnd).toBeGreaterThan(fetchStart);
      const fetchBlock = analyticsSrc.slice(fetchStart, fetchEnd);
      expect(fetchBlock).not.toContain("'sharedZcenes'");
      expect(fetchBlock).not.toContain('"sharedZcenes"');

      const row2Start = analyticsSrc.indexOf('export const ProductDiscoveryOverviewCards');
      const row2End = analyticsSrc.indexOf('interface DeepConnectionsQueryLogProps');
      expect(row2Start).toBeGreaterThan(-1);
      expect(row2End).toBeGreaterThan(row2Start);
      const row2Block = analyticsSrc.slice(row2Start, row2End);
      expect(row2Block).not.toContain('\u2014');
    });
  });

  describe('Pillar 2: GA4 Hesitation Funnel, Normalized Routes & Index Guard', () => {
    it('fails safely without throwing when gtag is missing or throws an error', () => {
      delete window.gtag;
      expect(() => {
        trackPageView({ page_path: '/dashboard', page_title: 'Zcene - Dashboard' });
        trackCurationDraftStarted();
        trackSceneAdded(2);
        trackTokenModalOpened({ mode: 'single_root', sceneCount: 1, tokenCost: 5 });
        trackTokenModalDismissed({ mode: 'single_root', sceneCount: 1, tokenCost: 5, reason: 'cancel' });
        trackCurationConfirmed({ mode: 'complex', sceneCount: 1, tokenCost: 10 });
        trackShareLinkCreated(2);
        trackZinePdfExported(3);
      }).not.toThrow();

      window.gtag = vi.fn(() => {
        throw new Error('Blocked by ad blocker');
      });
      expect(() => {
        trackTokenModalOpened({ mode: 'multi_scene', sceneCount: 3, tokenCost: 15 });
        trackCurationConfirmed({ mode: 'multi_scene', sceneCount: 3, tokenCost: 15 });
      }).not.toThrow();
    });

    it('resolves modes, normalizes SPA routes without raw IDs, and emits strictly zero-PII payloads for all 7 funnel events', () => {
      expect(resolveCurationAnalyticsMode({ sceneCount: 2, tokenCost: 10 })).toBe('multi_scene');
      expect(resolveCurationAnalyticsMode({ sceneCount: 1, tokenCost: TOKEN_PRICING.COMPLEX_QUERY })).toBe('complex');
      expect(resolveCurationAnalyticsMode({ sceneCount: 1, tokenCost: 5, type: 'live_synthesis' })).toBe('complex');
      expect(resolveCurationAnalyticsMode({ sceneCount: 1, tokenCost: 5, seedCount: 2 })).toBe('complex');
      expect(resolveCurationAnalyticsMode({ sceneCount: 1, tokenCost: 5 })).toBe('single_root');

      expect(normalizeAnalyticsRoute(View.Home, false, false)).toEqual({ page_path: '/', page_title: 'Zcene - Home' });
      expect(normalizeAnalyticsRoute(View.Dashboard, false, false)).toEqual({ page_path: '/dashboard', page_title: 'Zcene - Dashboard' });
      expect(normalizeAnalyticsRoute(View.Graph, true, false)).toEqual({ page_path: '/p/:id', page_title: 'Zcene - Workspace' });
      expect(normalizeAnalyticsRoute(View.Graph, false, true)).toEqual({ page_path: '/z/:id', page_title: 'Zcene - Shared Zcene' });
      expect(normalizeAnalyticsRoute(View.StyleGuide, false, false)).toEqual({ page_path: '/design', page_title: 'Zcene - Design System' });
      expect(normalizeAnalyticsRoute(View.Analytics, false, false)).toEqual({ page_path: '/analytics', page_title: 'Zcene - Discovery Ledger' });

      trackPageView({ page_path: '/p/:id', page_title: 'Zcene - Workspace' });
      trackCurationDraftStarted();
      trackSceneAdded(2);
      trackTokenModalOpened({ mode: 'multi_scene', sceneCount: 2, tokenCost: 15 });
      trackTokenModalDismissed({ mode: 'multi_scene', sceneCount: 2, tokenCost: 15, reason: 'backdrop' });
      trackCurationConfirmed({ mode: 'multi_scene', sceneCount: 2, tokenCost: 15 });
      trackShareLinkCreated(2);
      trackZinePdfExported(2);

      const calls = (window.gtag as any).mock.calls;
      expect(calls).toEqual([
        ['event', 'page_view', { page_path: '/p/:id', page_title: 'Zcene - Workspace' }],
        ['event', 'curation_draft_started', {}],
        ['event', 'scene_added', { scene_count: 2 }],
        ['event', 'token_modal_opened', { mode: 'multi_scene', scene_count: 2, token_cost: 15 }],
        ['event', 'token_modal_dismissed', { mode: 'multi_scene', scene_count: 2, token_cost: 15, reason: 'backdrop' }],
        ['event', 'curation_confirmed', { mode: 'multi_scene', scene_count: 2, token_cost: 15 }],
        ['event', 'share_link_created', { scene_count: 2 }],
        ['event', 'zine_pdf_exported', { scene_count: 2 }],
      ]);
    });

    it('passes exact dismissal reason (cancel, close, backdrop) and confirms cleanly in TokenConfirmationDialog', async () => {
      const onClose = vi.fn();
      const onConfirm = vi.fn();

      const { container } = render(
        <TokenConfirmationDialog
          isOpen={true}
          onClose={onClose}
          onConfirm={onConfirm}
          type="generation"
          cachedArtists={[]}
          missingArtists={['Fugazi']}
          tokenCost={5}
          tokenBalance={50}
        />
      );

      fireEvent.click(screen.getByTestId('token-cancel-button'));
      expect(onClose).toHaveBeenNthCalledWith(1, 'cancel');

      fireEvent.click(screen.getByLabelText('Close dialog'));
      expect(onClose).toHaveBeenNthCalledWith(2, 'close');

      const backdrop = container.ownerDocument.querySelector('[data-modal-backdrop="true"]');
      expect(backdrop).not.toBeNull();
      fireEvent.click(backdrop!);
      expect(onClose).toHaveBeenNthCalledWith(3, 'backdrop');

      await act(async () => {
        fireEvent.click(screen.getByTestId('token-authorize-button'));
      });
      expect(onConfirm).toHaveBeenCalledWith('authorized');
    });

    it('verifies index.html allows zcene.online and www.zcene.online while setting send_page_view: false', () => {
      const indexHtml = fs.readFileSync(path.resolve(__dirname, '../index.html'), 'utf-8');
      expect(indexHtml).toContain("hostname === 'zcene.online' || hostname === 'www.zcene.online'");
      expect(indexHtml).toContain("window.gtag('config', measurementId, { send_page_view: false })");
    });
  });
});
