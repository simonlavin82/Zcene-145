import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import {
  UsageAnalyticsPage,
  calculateTelemetryForUser,
  DiscoveryLedgerTable,
  TelemetryOverviewCards,
  computeAggregateMetrics,
  buildUnifiedActivityRows,
  cleanReceiptSeedLabel,
} from '../components/UsageAnalyticsPage';
import Dashboard from '../components/Dashboard';
import Header from '../components/Header';
import { TrashPage } from '../components/TrashPage';
import { Project } from '../types';
import {
  ADMIN_EMAIL,
  TOKEN_UNIT_GBP,
  GBP_TO_USD_RATE,
  TOKEN_UNIT_USD,
  tokensToGbp,
  tokensToUsd,
  usdToGbp,
} from '../shared/tokenEconomy';
import {
  GENRE_COVERAGE_ROWS,
  POSITIVE_TAXONOMY_KEYS,
} from '../shared/genreSmokeCanaries';

const mockHttpsCallable = vi.fn();
const mockGetDocs = vi.fn();
const mockGetDoc = vi.fn();
const mockSetDoc = vi.fn();

vi.mock('firebase/functions', () => ({
  httpsCallable: (...args: any[]) => mockHttpsCallable(...args),
}));

vi.mock('../services/firebase', () => ({
  db: {},
  auth: {},
  functions: {},
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn((_db, ...segments) => ({ path: segments.join('/') })),
  doc: vi.fn((_db, ...segments) => ({ path: segments.join('/') })),
  getDocs: (...args: any[]) => mockGetDocs(...args),
  getDoc: (...args: any[]) => mockGetDoc(...args),
  setDoc: (...args: any[]) => mockSetDoc(...args),
  serverTimestamp: vi.fn(() => ({ _methodName: 'serverTimestamp' })),
  query: vi.fn((ref) => ref),
  orderBy: vi.fn(),
  limit: vi.fn(),
  Timestamp: {
    fromMillis: (ms: number) => ({ toMillis: () => ms, seconds: Math.floor(ms / 1000) }),
    now: () => ({ toMillis: () => Date.now(), seconds: Math.floor(Date.now() / 1000) }),
  },
}));

describe('Architecture V41: 2-Stage 30-Day Trash & Immutable Discovery Ledger', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetDocs.mockResolvedValue({ docs: [] });
  });

  describe('Part 1: 2-Stage 30-Day Trash & Telemetry Compaction Lifecycle', () => {
    const mockActiveProject: Project = {
      id: 'proj-turnstile',
      name: 'Turnstile',
      seedArtists: 'Turnstile',
      status: 'completed',
      tokensSpent: 5,
      apiUsage: {
        'gemini-3.6-flash': { prompt: 1000, candidates: 500, total: 1500 },
      },
      anchorResolution: { cacheHits: 9, cacheMisses: 1 },
      activeNodes: ['turnstile-us', 'trapped-under-ice-us'],
      graphData: JSON.stringify({
        nodes: [{ id: 'turnstile-us', label: 'Turnstile', type: 'artist' }],
        links: [],
      }),
      detailsCache: JSON.stringify([['turnstile-us', { summary: 'Hardcore band' }]]),
      createdAt: { toMillis: () => Date.now() - 5000 },
      updatedAt: { toMillis: () => Date.now() - 1000 },
    };

    const mockTrashedProject: Project = {
      id: 'proj-spaced',
      name: 'Spaced',
      seedArtists: 'Spaced',
      status: 'trashed',
      trashedAt: { toMillis: () => Date.now() - 86400000 },
      purgeAt: { toMillis: () => Date.now() + 29 * 86400000 },
      tokensSpent: 5,
      apiUsage: {
        'gemini-3.6-flash': { prompt: 800, candidates: 300, total: 1100 },
      },
      anchorResolution: { cacheHits: 10, cacheMisses: 0 },
      activeNodes: ['spaced-us'],
      activeNodesCount: 1,
      graphData: JSON.stringify({
        nodes: [{ id: 'spaced-us', label: 'Spaced', type: 'artist' }],
        links: [],
      }),
      createdAt: { toMillis: () => Date.now() - 100000 },
      updatedAt: { toMillis: () => Date.now() - 86400000 },
    };

    it('restructures slide-out drawer menu in Header to the 4-group hairline-divided sequence', () => {
      const onNavigate = vi.fn();
      const onLogout = vi.fn();
      const setIsProfileOpen = vi.fn();
      const setIsDeleteAccountModalOpen = vi.fn();

      // Render Header with open profile menu as Admin
      render(
        <Header
          user={{ uid: 'admin-1', email: 'zcene.online@gmail.com' } as any}
          view="dashboard"
          isSmallScreen={false}
          isMagazineViewOpen={false}
          stackCount={0}
          isStackNew={false}
          onOpenStack={vi.fn()}
          onNavigate={onNavigate}
          onLogout={onLogout}
          onDeleteAccount={vi.fn()}
          isAdmin={true}
          isProfileOpen={true}
          setIsProfileOpen={setIsProfileOpen}
          isDeleteAccountModalOpen={false}
          setIsDeleteAccountModalOpen={setIsDeleteAccountModalOpen}
          isMenuOpen={false}
          setIsMenuOpen={vi.fn()}
          tokenBalance={100}
        />
      );

      // Verify menu buttons inside unified 3-group AccountMenu dropdown
      const dropdown = screen.getByTestId('header-profile-dropdown');
      expect(dropdown).toHaveTextContent(/Signed In As/i);
      const menuButtons = Array.from(dropdown.querySelectorAll('button'));
      const menuTextList = menuButtons.map(b => b.textContent?.trim() || '');

      // Check presence and relative 3-group order of the items
      const discoveryIndex = menuTextList.findIndex(t => t.includes('Discovery Ledger'));
      const trashIndex = menuTextList.findIndex(t => t.includes('Trash'));
      const accountIndex = menuTextList.findIndex(t => t.endsWith('Account'));
      const helpIndex = menuTextList.findIndex(t => t.includes('Help'));
      const termsIndex = menuTextList.findIndex(t => t.includes('Terms & Privacy'));
      const engineIndex = menuTextList.findIndex(t => t.includes('Engine'));
      const designIndex = menuTextList.findIndex(t => t.includes('Design System'));
      const signOutIndex = menuTextList.findIndex(t => t.includes('Sign Out'));
      const instagramIndex = menuTextList.findIndex(t => t.includes('Instagram'));
      const readyChimeIndex = menuTextList.findIndex(t => t.includes('Ready Chime'));
      const restartIndex = menuTextList.findIndex(t => t.includes('Restart Walkthrough'));
      const deleteAccountIndex = menuTextList.findIndex(t => t.includes('Delete Account'));

      expect(discoveryIndex).toBeGreaterThan(-1);
      expect(trashIndex).toBeGreaterThan(discoveryIndex);
      expect(accountIndex).toBeGreaterThan(trashIndex);
      expect(helpIndex).toBeGreaterThan(accountIndex);
      expect(termsIndex).toBeGreaterThan(helpIndex);
      expect(engineIndex).toBeGreaterThan(termsIndex);
      expect(designIndex).toBeGreaterThan(engineIndex);
      expect(signOutIndex).toBeGreaterThan(designIndex);
      // v50.14: Infrequent prefs, Instagram, and Delete Account removed from dropdown
      expect(instagramIndex).toBe(-1);
      expect(readyChimeIndex).toBe(-1);
      expect(restartIndex).toBe(-1);
      expect(deleteAccountIndex).toBe(-1);
      expect(dropdown.querySelectorAll('.border-t').length).toBe(2);

      // Verify Trash item has NO count badges or contextual indicators
      const trashBtn = screen.getByRole('menuitem', { name: /^delete\s*Trash$/i });
      expect(trashBtn).toBeInTheDocument();
      expect(trashBtn.textContent).not.toMatch(/\d+/);

      // Verify Terms & Privacy routes cleanly to /terms
      fireEvent.click(screen.getByTestId('profile-terms-btn'));
      expect(onNavigate).toHaveBeenCalledWith('terms');
    });

    it('renders 7 rows in 3 grouped sections for standard non-admin users in Header without Delete Account or Instagram', () => {
      render(
        <Header
          user={{ uid: 'member-123', email: 'member@zcene.online' } as any}
          view="dashboard"
          isSmallScreen={false}
          isMagazineViewOpen={false}
          stackCount={0}
          isStackNew={false}
          onOpenStack={vi.fn()}
          onNavigate={vi.fn()}
          onLogout={vi.fn()}
          onDeleteAccount={vi.fn()}
          isAdmin={false}
          isProfileOpen={true}
          setIsProfileOpen={vi.fn()}
          isDeleteAccountModalOpen={false}
          setIsDeleteAccountModalOpen={vi.fn()}
          isMenuOpen={false}
          setIsMenuOpen={vi.fn()}
          tokenBalance={50}
        />
      );

      const dropdown = screen.getByTestId('header-profile-dropdown');
      expect(dropdown).toHaveTextContent(/Signed In As/i);
      const menuButtons = Array.from(dropdown.querySelectorAll('button'));
      const menuTextList = menuButtons.map(b => b.textContent?.trim() || '');
      const topUpIndex = menuTextList.findIndex(t => t.includes('Top Up Tokens'));
      const discoveryIndex = menuTextList.findIndex(t => t.includes('Discovery Ledger'));
      const trashIndex = menuTextList.findIndex(t => t.includes('Trash'));
      const accountIndex = menuTextList.findIndex(t => t.endsWith('Account'));
      const helpIndex = menuTextList.findIndex(t => t.includes('Help'));
      const termsIndex = menuTextList.findIndex(t => t.includes('Terms & Privacy'));
      const signOutIndex = menuTextList.findIndex(t => t.includes('Sign Out'));

      expect(menuButtons).toHaveLength(7);
      expect(topUpIndex).toBe(0);
      expect(discoveryIndex).toBeGreaterThan(topUpIndex);
      expect(trashIndex).toBeGreaterThan(discoveryIndex);
      expect(accountIndex).toBeGreaterThan(trashIndex);
      expect(helpIndex).toBeGreaterThan(accountIndex);
      expect(termsIndex).toBeGreaterThan(helpIndex);
      expect(signOutIndex).toBeGreaterThan(termsIndex);
      expect(menuTextList.findIndex(t => t.includes('Instagram'))).toBe(-1);
      expect(menuTextList.findIndex(t => t.includes('Delete Account'))).toBe(-1);
      expect(menuTextList.findIndex(t => t.includes('Ready Chime'))).toBe(-1);
      expect(menuTextList.findIndex(t => t.includes('Restart Walkthrough'))).toBe(-1);
      expect(dropdown.querySelectorAll('.border-t').length).toBe(2);
    });

    it('renders clean Dashboard with static heading, strictly active projects, and no toolbar trash icon', () => {
      render(
        <Dashboard
          user={{ uid: 'user-1', email: 'member@zcene.online' } as any}
          projects={[mockActiveProject, mockTrashedProject]}
          stack={[]}
          isStackNew={false}
          onSelectProject={vi.fn()}
          onCreateProject={vi.fn()}
          onDeleteProject={vi.fn()}
          onTrashProject={vi.fn()}
          onRestoreProject={vi.fn()}
          onPermanentDeleteProject={vi.fn()}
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
        />
      );

      // Clean static heading without underline tabs
      expect(screen.getByRole('heading', { level: 1, name: 'Your Crates' })).toBeInTheDocument();

      // Active view shows Turnstile, strictly hides Trashed Spaced
      expect(screen.getByText('Turnstile')).toBeInTheDocument();
      expect(screen.queryByText('Spaced')).not.toBeInTheDocument();

      // Toolbar does NOT have a trash button
      expect(screen.queryByRole('button', { name: /View Trash/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument();
    });

    it('renders concise "Move to 30-Day Trash" confirmation copy with dynamic bold project name and 0T restore', () => {
      const onTrashProject = vi.fn();
      render(
        <Dashboard
          user={{ uid: 'user-1', email: 'member@zcene.online' } as any}
          projects={[mockActiveProject]}
          stack={[]}
          isStackNew={false}
          onSelectProject={vi.fn()}
          onCreateProject={vi.fn()}
          onDeleteProject={vi.fn()}
          onTrashProject={onTrashProject}
          onRestoreProject={vi.fn()}
          onPermanentDeleteProject={vi.fn()}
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
        />
      );

      // Open project card overflow menu -> click Move to Trash
      fireEvent.click(screen.getByRole('button', { name: 'more_vert' }));
      fireEvent.click(screen.getByRole('button', { name: /Move to Trash/i }));

      expect(screen.getByRole('heading', { name: 'Move to 30-Day Trash' })).toBeInTheDocument();
      const modalBody = screen.getByText(/You can restore it free \(0T\) anytime within 30 days/i);
      expect(modalBody).toHaveTextContent(
        "Move the Zcene Turnstile to Trash? You can restore it free (0T) anytime within 30 days. After that, it's permanently deleted."
      );
      expect(modalBody.textContent).not.toContain('conserve storage');
      expect(modalBody.textContent).not.toContain('\u2014');

      // Confirm triggers onTrashProject cleanly
      fireEvent.click(screen.getByRole('button', { name: 'Move to Trash' }));
      expect(onTrashProject).toHaveBeenCalledWith('proj-turnstile');
    });

    it('renders dedicated TrashPage with full-width layout template, back button, trashed projects, and 0T restore', () => {
      const onRestoreProject = vi.fn();
      const onPermanentDeleteProject = vi.fn();
      const onClose = vi.fn();

      const trashBaseProps = {
        user: { uid: 'user-1', email: 'member@zcene.online' } as any,
        projects: [mockActiveProject, mockTrashedProject],
        onRestoreProject,
        onPermanentDeleteProject,
        onNavigate: vi.fn(),
        isActive: true,
        onClose,
        onLogout: vi.fn(),
        onDeleteAccount: vi.fn(),
        isProfileOpen: false,
        setIsProfileOpen: vi.fn(),
        isDeleteAccountModalOpen: false,
        setIsDeleteAccountModalOpen: vi.fn(),
        isMenuOpen: false,
        setIsMenuOpen: vi.fn(),
      };

      const { rerender } = render(<TrashPage {...trashBaseProps} isSmallScreen={false} />);

      // Top-left Header Back icon button & non-H1 subpage title span
      const backBtn = screen.getByRole('button', { name: /back/i });
      expect(backBtn).toBeInTheDocument();
      fireEvent.click(backBtn);
      expect(onClose).toHaveBeenCalledTimes(1);
      const headerTitle = screen.getByTestId('header-subpage-title');
      expect(headerTitle.tagName).toBe('SPAN');
      expect(headerTitle).toHaveTextContent('Trash');

      // Clean page title
      expect(screen.getByRole('heading', { level: 1, name: 'Trash' })).toBeInTheDocument();

      // Renders only trashed projects (Spaced), strictly hides active Turnstile
      expect(screen.getByText('Spaced')).toBeInTheDocument();
      expect(screen.queryByText('Turnstile')).not.toBeInTheDocument();

      // Trashed card displays DAYS LEFT badge
      expect(screen.getByText(/DAYS LEFT/i)).toBeInTheDocument();

      // Trashed card preserves full hairline metadata: 1 ROOT, 0 ARTISTS, and 1 DEEP CUT
      const metricRows = screen.getByTestId('project-card-metric-rows');
      expect(metricRows.textContent).toMatch(/1\s*ROOT/);
      expect(metricRows.textContent).toMatch(/0\s*ARTISTS/);
      expect(metricRows.textContent).toMatch(/1\s*DEEP CUT/);

      // Desktop (>= 1024px) renders 9-column table in List View (zero auto_delete row icon); mobile/narrow-tablet (< 1024px) keeps Grid/List parity with Option A single solid-dark framed list & ToolbarSearch
      const desktopListBtn = screen.getByRole('button', { name: 'List View' });
      expect(desktopListBtn).toBeInTheDocument();
      fireEvent.click(desktopListBtn);
      const trashDesktopTable = screen.getByTestId('trash-desktop-table');
      expect(trashDesktopTable).toBeInTheDocument();
      expect(trashDesktopTable.textContent).not.toContain('auto_delete');
      expect(document.querySelectorAll('thead th')).toHaveLength(9);
      expect(screen.getByText('Scenes')).toBeInTheDocument();

      rerender(<TrashPage {...trashBaseProps} isSmallScreen={true} />);
      expect(screen.getByRole('button', { name: 'Grid View' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'List View' })).toBeInTheDocument();
      const trashMobileList = screen.getByTestId('trash-mobile-list');
      expect(trashMobileList).toBeInTheDocument();
      expect(trashMobileList.className).toContain('bg-zinc-900');
      expect(trashMobileList.className).toContain('rounded-2xl');
      expect(trashMobileList.className).not.toContain('overflow-hidden');
      expect(trashMobileList.textContent).not.toContain('auto_delete');
      const trashMobileRow = screen.getByTestId('trash-mobile-list-card-proj-spaced');
      expect(trashMobileRow.className).toContain('rounded-t-[15px]');
      expect(trashMobileRow.className).toContain('rounded-b-[15px]');
      expect(screen.getByTestId('trash-search-trigger')).toBeInTheDocument();
      expect(screen.queryByTestId('trash-desktop-table')).not.toBeInTheDocument();
      expect(document.querySelector('table')).toBeNull();
      expect(screen.getByText('Spaced')).toBeInTheDocument();
      expect(screen.getByText(/days left/i)).toBeInTheDocument();
    });

    it('Pass 6: renders humanized Trash subtitle and "Delete Zcene Forever?" modal without internal telemetry jargon or em-dashes', () => {
      const onPermanentDeleteProject = vi.fn();
      render(
        <TrashPage
          user={{ uid: 'user-1', email: 'member@zcene.online' } as any}
          projects={[mockActiveProject, mockTrashedProject]}
          onRestoreProject={vi.fn()}
          onPermanentDeleteProject={onPermanentDeleteProject}
          onNavigate={vi.fn()}
          isActive={true}
          onClose={vi.fn()}
          onLogout={vi.fn()}
          onDeleteAccount={vi.fn()}
          isProfileOpen={false}
          setIsProfileOpen={vi.fn()}
          isDeleteAccountModalOpen={false}
          setIsDeleteAccountModalOpen={vi.fn()}
          isSmallScreen={false}
          isMenuOpen={false}
          setIsMenuOpen={vi.fn()}
        />
      );

      const subtitle = screen.getByText(/Trashed Zcenes stay here for 30 days and can be restored for free before being permanently deleted\./i);
      expect(subtitle).toHaveTextContent(
        'Trashed Zcenes stay here for 30 days and can be restored for free before being permanently deleted. Your token receipts always remain saved in your account.'
      );
      expect(subtitle.textContent).not.toContain('workspace mapping');
      expect(subtitle.textContent).not.toContain('curation telemetry');
      expect(subtitle.textContent).not.toContain('\u2014');

      fireEvent.click(screen.getByRole('button', { name: 'more_vert' }));
      fireEvent.click(screen.getByRole('button', { name: /Delete Forever/i }));

      expect(screen.getByRole('heading', { name: 'Delete Zcene Forever?' })).toBeInTheDocument();
      const modalBody = screen.getByText(/This removes the connection map and the Zine for good and cannot be undone\./i);
      expect(modalBody).toHaveTextContent(
        'Are you sure you want to permanently delete Spaced? This removes the connection map and the Zine for good and cannot be undone. Your token receipts will stay saved in your account.'
      );
      expect(modalBody.textContent).not.toContain('Purge Canvas');
      expect(modalBody.textContent).not.toContain('compacted to null');
      expect(modalBody.textContent).not.toContain('workspace mapping');
      expect(modalBody.textContent).not.toContain('curation telemetry');
      expect(modalBody.textContent).not.toContain('\u2014');

      fireEvent.click(screen.getByRole('button', { name: 'Delete Forever' }));
      expect(onPermanentDeleteProject).toHaveBeenCalledWith('proj-spaced');
    });
  });

  describe('Part 2: Dual-Write Telemetry & Historical Reconciliation', () => {
    it('reconstitutes previously hard-deleted runs (Barry White and earlier Spaced) from tokenTransactions into Discovery Ledger', () => {
      // User only has Turnstile in their active projects
      const activeProjectDocs = [
        {
          id: 'proj-turnstile',
          data: () => ({
            name: 'Turnstile',
            seedArtists: 'Turnstile',
            status: 'completed',
            tokensSpent: 5,
            apiUsage: {
              'gemini-3.6-flash': { prompt: 1000, candidates: 500, total: 1500 },
            },
            anchorResolution: { cacheHits: 9, cacheMisses: 1 },
            activeNodes: ['turnstile-us', 'trapped-under-ice-us'],
            createdAt: { toMillis: () => 1761980000000 },
          }),
        },
      ];

      // User token transactions contains Turnstile PLUS deleted historical runs: Barry White and earlier Spaced
      const txDocs = [
        {
          id: 'tx-turnstile',
          data: () => ({
            uid: 'user-simon',
            type: 'spend_live_synthesis',
            projectId: 'proj-turnstile',
            delta: -4,
            balanceAfter: 57,
            description: 'Zcene Synthesis: Turnstile (4T balance after 1T pre-flight)',
            costUsd: 0.3156,
            createdAt: { toMillis: () => 1761980000000 },
          }),
        },
        {
          id: 'tx-turnstile-preflight',
          data: () => ({
            uid: 'user-simon',
            type: 'spend_preflight_lookup',
            delta: -1,
            balanceAfter: 61,
            description: 'Artist Lookup (Pre-Flight): Turnstile',
            createdAt: { toMillis: () => 1761979900000 },
          }),
        },
        {
          id: 'tx-spaced-active',
          data: () => ({
            uid: 'user-simon',
            type: 'spend_direct_hit',
            projectId: 'proj-spaced-deleted',
            delta: -5,
            balanceAfter: 62,
            description: 'Zcene Curation: Spaced (5T)',
            costUsd: 0.0000,
            createdAt: { toMillis: () => 1761920000000 },
          }),
        },
        {
          id: 'tx-barry-white-deleted',
          data: () => ({
            uid: 'user-simon',
            type: 'spend_direct_hit',
            projectId: 'proj-barry-white-deleted',
            delta: -5,
            balanceAfter: 67,
            description: 'Zcene Curation: Barry white (5T)',
            costUsd: 0.0000,
            createdAt: { toMillis: () => 1761830000000 },
          }),
        },
        {
          id: 'tx-spaced-earlier-deleted',
          data: () => ({
            uid: 'user-simon',
            type: 'spend_direct_hit',
            projectId: 'proj-spaced-earlier-deleted',
            delta: -5,
            balanceAfter: 72,
            description: 'Zcene Curation: Spaced (5T)',
            costUsd: 0.0000,
            createdAt: { toMillis: () => 1761820000000 },
          }),
        },
      ];

      const telemetry = calculateTelemetryForUser(
        'simon.lavin1@gmail.com',
        {},
        activeProjectDocs,
        2,
        {
          tokenBalance: 57,
          lifetimeTokensPurchased: 100,
          lifetimeTokensSpent: 43,
        },
        'user-simon',
        txDocs
      );

      // Reconstituted projects: Turnstile + Spaced (31 Oct) + Barry White (30 Oct) + Spaced earlier (30 Oct) = 4 total
      expect(telemetry.projectsCount).toBe(4);
      expect(telemetry.actionTriggers.createCount).toBe(4);

      const projectNames = telemetry.projects.map((p) => p.seedArtist.toLowerCase());
      expect(projectNames).toContain('turnstile');
      expect(projectNames).toContain('barry white');
      expect(projectNames.filter((n) => n === 'spaced')).toHaveLength(2);

      // Check archived status flags
      const barryProj = telemetry.projects.find((p) => p.seedArtist.toLowerCase() === 'barry white');
      expect(barryProj).toMatchObject({
        status: 'archived',
        isArchived: true,
        tokensSpent: 5,
        cost: 0,
      });

      const activeTurnstile = telemetry.projects.find((p) => p.seedArtist.toLowerCase() === 'turnstile');
      expect(activeTurnstile).toMatchObject({
        status: 'active',
        tokensSpent: 5,
      });
    });
  });

  describe('Part 3 & 4: Admin Author Audit & Targeted Wallet Inspection', () => {
    const mockAuthorTelemetry = {
      uid: 'user-simon',
      email: 'simon.lavin1@gmail.com',
      projectsCount: 4,
      actionTriggers: { createCount: 4, updateCount: 91 },
      artistSearches: { globalCount: 10, topSearches: [] },
      cacheEfficiency: { liveQueries: 2, cacheHits: 77 },
      deepCutsOpened: 4362,
      exactCost: 0.3506,
      hasExactCost: true,
      tokenBalance: 57,
      lifetimeTokensPurchased: 100,
      lifetimeTokensSpent: 43,
      projects: [
        {
          id: 'proj-turnstile',
          seedArtist: 'Turnstile',
          generationType: 'Root Generation',
          userFacingScope: 'Single-Seed Zcene',
          tokensSpent: 5,
          hasRecordedTokens: true,
          cost: 0.3156,
          isEstimate: false,
          createdAt: Date.now() - 3600000,
          status: 'active',
        },
        {
          id: 'proj-spaced-trashed',
          seedArtist: 'Spaced',
          generationType: 'Direct Hit',
          userFacingScope: 'Single-Seed Zcene',
          tokensSpent: 5,
          hasRecordedTokens: true,
          cost: 0.0000,
          isEstimate: false,
          createdAt: Date.now() - 7200000,
          status: 'trashed',
        },
        {
          id: 'proj-barry-white',
          seedArtist: 'Barry White',
          generationType: 'Direct Hit',
          userFacingScope: 'Single-Seed Zcene',
          tokensSpent: 5,
          hasRecordedTokens: true,
          cost: 0.0000,
          isEstimate: false,
          createdAt: Date.now() - 86400000,
          status: 'archived',
          isArchived: true,
        },
      ],
    };

    it('renders [ACTIVE], [TRASHED], and [ARCHIVED] status badges in DiscoveryLedgerTable PROJECTS LEDGER', () => {
      const onInspectUser = vi.fn();

      render(
        <DiscoveryLedgerTable
          isLoading={false}
          filteredLedger={[mockAuthorTelemetry]}
          expandedRow="simon.lavin1@gmail.com"
          toggleRow={vi.fn()}
          onInspectUser={onInspectUser}
        />
      );

      // Badges inside expanded author accordion
      expect(screen.getByText('ACTIVE')).toBeInTheDocument();
      expect(screen.getByText('TRASHED')).toBeInTheDocument();
      expect(screen.getByText('ARCHIVED')).toBeInTheDocument();

      // Inspect Wallet button is present on author row
      const inspectBtn = screen.getByText('Inspect Wallet');
      expect(inspectBtn).toBeInTheDocument();

      fireEvent.click(inspectBtn);
      expect(onInspectUser).toHaveBeenCalledWith(mockAuthorTelemetry);
    });

    it('allows Admin to inspect simon.lavin1@gmail.com live 57T wallet with Exit Inspection banner', async () => {
      mockGetDoc.mockImplementation(async (ref: any) => {
        return {
          exists: () => true,
          data: () => ({
            email: 'simon.lavin1@gmail.com',
            tokenBalance: 57,
            lifetimeTokensPurchased: 100,
            lifetimeTokensSpent: 43,
          }),
        };
      });

      mockGetDocs.mockImplementation(async (ref: any) => {
        if (ref.path?.includes('tokenTransactions')) {
          return {
            docs: [
              {
                id: 'tx-1',
                data: () => ({
                  type: 'spend_live_synthesis',
                  description: 'Zcene Synthesis: Turnstile (4T balance after 1T pre-flight)',
                  delta: -4,
                  balanceAfter: 57,
                  costUsd: 0.3156,
                  createdAt: { toMillis: () => Date.now() - 1000 },
                }),
              },
            ],
          };
        }
        if (ref.path?.includes('projects')) {
          return {
            docs: [
              {
                id: 'proj-turnstile',
                data: () => ({
                  name: 'Turnstile',
                  seedArtists: 'Turnstile',
                  status: 'completed',
                  tokensSpent: 5,
                  createdAt: { toMillis: () => Date.now() - 1000 },
                }),
              },
            ],
          };
        }
        return { docs: [] };
      });

      render(
        <UsageAnalyticsPage
          onNavigate={vi.fn()}
          isActive={true}
          user={{ uid: 'admin-1', email: ADMIN_EMAIL }}
          isAdmin={true}
          profile={{
            tokenBalance: 0, // Admin's own wallet is empty
            lifetimeTokensPurchased: 0,
            lifetimeTokensSpent: 0,
          }}
          isProfileOpen={false}
          setIsProfileOpen={vi.fn()}
          isDeleteAccountModalOpen={false}
          setIsDeleteAccountModalOpen={vi.fn()}
          isMenuOpen={false}
          setIsMenuOpen={vi.fn()}
          isSmallScreen={false}
          stackCount={0}
          isStackNew={false}
          onOpenStack={vi.fn()}
          onLogoClick={vi.fn()}
          onLogout={vi.fn()}
          onDeleteAccount={vi.fn()}
        />
      );

      // In admin view, wait for ledger to render
      expect(await screen.findByText('The Discovery Ledger')).toBeInTheDocument();
      expect(screen.getByText('Actual AI API Cost')).toBeInTheDocument();
      expect(screen.queryByText(/Sync Archives/i)).not.toBeInTheDocument();
    });
  });

  describe('Part 5: Architecture & Master Blueprint Parity Gate', () => {
    it('verifies architecture_truth.md and EnginePage.tsx are 100% in lockstep with V50.0', () => {
      const truthPath = path.resolve(__dirname, '../architecture_truth.md');
      const truthContent = fs.readFileSync(truthPath, 'utf8');

      const enginePath = path.resolve(__dirname, '../components/EnginePage.tsx');
      const engineContent = fs.readFileSync(enginePath, 'utf8');

      const runbookPath = path.resolve(__dirname, '../docs/backend-regression-runbook.ts');
      const runbookContent = fs.readFileSync(runbookPath, 'utf8');

      // Check V50.0 headers & badges (50 Laws)
      expect(truthContent).toContain('V50.0, 50 Laws');
      expect(engineContent).toContain('Zcene V50.0 Blueprint');
      expect(engineContent).toContain('V50.0 Locked');
      expect(engineContent).toContain('50 Laws');
      expect(engineContent).toContain('V50.0 Full-Stack Regression Runbook');
      expect(runbookContent).toContain('# V50.0 Regression Suite (Full-Stack)');
      expect(runbookContent).toContain('66 test suites (1508 unit/integration tests; backend subset: 18 suites, 392 tests)');
      expect(runbookContent).not.toContain('1505 unit/integration tests');
      expect(runbookContent).not.toContain('66 test suites (1504 unit/integration tests');
      expect(runbookContent).not.toContain('1504 unit/integration tests');
      expect(runbookContent).not.toContain('66 test suites (1500 unit/integration tests');
      expect(runbookContent).not.toContain('1500 unit/integration tests');
      expect(runbookContent).not.toContain('66 test suites (1497 unit/integration tests');
      expect(runbookContent).not.toContain('1497 unit/integration tests');
      expect(runbookContent).not.toContain('66 test suites (1493 unit/integration tests');
      expect(runbookContent).not.toContain('1493 unit/integration tests');
      expect(runbookContent).not.toContain('65 test suites (1485 unit/integration tests');
      expect(runbookContent).not.toContain('1485 unit/integration tests');
      expect(runbookContent).not.toContain('65 test suites (1477 unit/integration tests');
      expect(runbookContent).not.toContain('1477 unit/integration tests');
      expect(runbookContent).not.toContain('64 test suites (1459 unit/integration tests');
      expect(runbookContent).not.toContain('1459 unit/integration tests');
      expect(runbookContent).not.toContain('62 test suites (1441 unit/integration tests');
      expect(runbookContent).not.toContain('1441 unit/integration tests');
      expect(runbookContent).not.toContain('backend subset: 18 suites, 386 tests');
      expect(runbookContent).not.toContain('62 test suites (1443 unit/integration tests');
      expect(runbookContent).not.toContain('1443 unit/integration tests');
      expect(runbookContent).not.toContain('backend subset: 17 suites, 377 tests');
      expect(runbookContent).not.toContain('62 test suites (1439 unit/integration tests');
      expect(runbookContent).not.toContain('1439 unit/integration tests');
      expect(runbookContent).not.toContain('62 test suites (1432 unit/integration tests');
      expect(runbookContent).not.toContain('1432 unit/integration tests');
      expect(runbookContent).not.toContain('62 test suites (1425 unit/integration tests');
      expect(runbookContent).not.toContain('1425 unit/integration tests');
      expect(runbookContent).not.toContain('62 test suites (1423 unit/integration tests');
      expect(runbookContent).not.toContain('1423 unit/integration tests');
      expect(runbookContent).not.toContain('62 test suites (1421 unit/integration tests');
      expect(runbookContent).not.toContain('1421 unit/integration tests');
      expect(runbookContent).not.toContain('62 test suites (1420 unit/integration tests');
      expect(runbookContent).not.toContain('1420 unit/integration tests');
      expect(runbookContent).not.toContain('62 test suites (1415 unit/integration tests');
      expect(runbookContent).not.toContain('1415 unit/integration tests');
      expect(runbookContent).not.toContain('62 test suites (1411 unit/integration tests');
      expect(runbookContent).not.toContain('1411 unit/integration tests');
      expect(runbookContent).not.toContain('62 test suites (1407 unit/integration tests');
      expect(runbookContent).not.toContain('1407 unit/integration tests');
      expect(runbookContent).not.toContain('60 test suites (1377 unit/integration tests');
      expect(runbookContent).not.toContain('1377 unit/integration tests');
      expect(runbookContent).not.toContain('60 test suites (1354 unit/integration tests');
      expect(runbookContent).not.toContain('1354 unit/integration tests');
      expect(runbookContent).not.toContain('60 test suites (1353 unit/integration tests');
      expect(runbookContent).not.toContain('1353 unit/integration tests');
      expect(runbookContent).not.toContain('58 test suites (1343 unit/integration tests');
      expect(runbookContent).not.toContain('1343 unit/integration tests');
      expect(runbookContent).not.toContain('56 test suites (1326 unit/integration tests');
      expect(runbookContent).not.toContain('1326 unit/integration tests');
      expect(runbookContent).not.toContain('53 test suites (1301 unit/integration tests');
      expect(runbookContent).not.toContain('1301 unit/integration tests');
      expect(runbookContent).not.toContain('52 test suites (1294 unit/integration tests');
      expect(runbookContent).not.toContain('52 test suites (1292 unit/integration tests');
      expect(runbookContent).not.toContain('1292 unit/integration tests');
      expect(runbookContent).not.toContain('51 test suites (1285 unit/integration tests');
      expect(runbookContent).not.toContain('1285 unit/integration tests');
      expect(runbookContent).not.toContain('50 test suites (1278 unit/integration tests');
      expect(runbookContent).not.toContain('1278 unit/integration tests');
      expect(runbookContent).not.toContain('50 test suites (1276 unit/integration tests');
      expect(runbookContent).not.toContain('1276 unit/integration tests');
      expect(runbookContent).not.toContain('50 test suites (1269 unit/integration tests');
      expect(runbookContent).not.toContain('1269 unit/integration tests');
      expect(runbookContent).not.toContain('50 test suites (1262 unit/integration tests');
      expect(runbookContent).not.toContain('1262 unit/integration tests');
      expect(runbookContent).not.toContain('50 test suites (1258 unit/integration tests');
      expect(runbookContent).not.toContain('1258 unit/integration tests');
      expect(runbookContent).not.toContain('50 test suites (1255 unit/integration tests');
      expect(runbookContent).not.toContain('1255 unit/integration tests');
      expect(runbookContent).not.toContain('48 test suites (1241 unit/integration tests');
      expect(runbookContent).not.toContain('1241 unit/integration tests');
      expect(runbookContent).not.toContain('48 test suites (1240 unit/integration tests');
      expect(runbookContent).not.toContain('1240 unit/integration tests');
      expect(runbookContent).not.toContain('48 test suites (1236 unit/integration tests');
      expect(runbookContent).not.toContain('1236 unit/integration tests');
      expect(runbookContent).not.toContain('48 test suites (1234 unit/integration tests');
      expect(runbookContent).not.toContain('1234 unit/integration tests');
      expect(runbookContent).not.toContain('46 test suites (1215 unit/integration tests');
      expect(runbookContent).not.toContain('1215 unit/integration tests');
      expect(runbookContent).not.toContain('46 test suites (1213 unit/integration tests');
      expect(runbookContent).not.toContain('1213 unit/integration tests');
      expect(runbookContent).not.toContain('46 test suites (1210 unit/integration tests');
      expect(runbookContent).not.toContain('1210 unit/integration tests');
      expect(runbookContent).not.toContain('46 test suites (1204 unit/integration tests');
      expect(runbookContent).not.toContain('1204 unit/integration tests');
      expect(runbookContent).not.toContain('46 test suites (1203 unit/integration tests');
      expect(runbookContent).not.toContain('1203 unit/integration tests');
      expect(runbookContent).not.toContain('46 test suites (1198 unit/integration tests');
      expect(runbookContent).not.toContain('1198 unit/integration tests');
      expect(runbookContent).not.toContain('46 test suites (1197 unit/integration tests');
      expect(runbookContent).not.toContain('1197 unit/integration tests');
      expect(runbookContent).not.toContain('45 test suites (1186 unit/integration tests');
      expect(runbookContent).not.toContain('1186 unit/integration tests');
      expect(runbookContent).not.toContain('43 test suites (1163 unit/integration tests');
      expect(runbookContent).not.toContain('1163 unit/integration tests');
      expect(runbookContent).not.toContain('43 test suites (1159 unit/integration tests');
      expect(runbookContent).not.toContain('1159 unit/integration tests');
      expect(runbookContent).not.toContain('42 test suites (1149 unit/integration tests');
      expect(runbookContent).not.toContain('1149 unit/integration tests');
      expect(runbookContent).not.toContain('42 test suites (1147 unit/integration tests');
      expect(runbookContent).not.toContain('1147 unit/integration tests');
      expect(runbookContent).not.toContain('41 test suites (1133 unit/integration tests');
      expect(runbookContent).not.toContain('1133 unit/integration tests');
      expect(runbookContent).not.toContain('40 test suites (1126 unit/integration tests');
      expect(runbookContent).not.toContain('1126 unit/integration tests');
      expect(runbookContent).not.toContain('39 test suites (1120 unit/integration tests');
      expect(runbookContent).not.toContain('1120 unit/integration tests');
      expect(runbookContent).not.toContain('39 test suites (1119 unit/integration tests');
      expect(runbookContent).not.toContain('1119 unit/integration tests');
      expect(runbookContent).not.toContain('39 test suites (1116 unit/integration tests');
      expect(runbookContent).not.toContain('1116 unit/integration tests');
      expect(runbookContent).not.toContain('39 test suites (1111 unit/integration tests');
      expect(runbookContent).not.toContain('1111 unit/integration tests');
      expect(runbookContent).not.toContain('39 test suites (1102 unit/integration tests');
      expect(runbookContent).not.toContain('1102 unit/integration tests');
      expect(runbookContent).not.toContain('39 test suites (1100 unit/integration tests');
      expect(runbookContent).not.toContain('1100 unit/integration tests');
      expect(runbookContent).not.toContain('39 test suites (1095 unit/integration tests');
      expect(runbookContent).not.toContain('1095 unit/integration tests');
      expect(runbookContent).not.toContain('38 test suites (1081 unit/integration tests');
      expect(runbookContent).not.toContain('1081 unit/integration tests');
      expect(runbookContent).not.toContain('38 test suites (1076 unit/integration tests');
      expect(runbookContent).not.toContain('1076 unit/integration tests');
      expect(runbookContent).not.toContain('38 test suites (1075 unit/integration tests');
      expect(runbookContent).not.toContain('1075 unit/integration tests');
      expect(runbookContent).not.toContain('38 test suites (1068 unit/integration tests');
      expect(runbookContent).not.toContain('1068 unit/integration tests');
      expect(runbookContent).not.toContain('38 test suites (1064 unit/integration tests');
      expect(runbookContent).not.toContain('1064 unit/integration tests');
      expect(runbookContent).not.toContain('38 test suites (1059 unit/integration tests');
      expect(runbookContent).not.toContain('1059 unit/integration tests');
      expect(runbookContent).not.toContain('38 test suites (1056 unit/integration tests');
      expect(runbookContent).not.toContain('1056 unit/integration tests');
      expect(runbookContent).not.toContain('37 test suites (1049 unit/integration tests');
      expect(runbookContent).not.toContain('1049 unit/integration tests');
      expect(runbookContent).not.toContain('36 test suites (1040 unit/integration tests');
      expect(runbookContent).not.toContain('1040 unit/integration tests');
      expect(runbookContent).not.toContain('36 test suites (1037 unit/integration tests');
      expect(runbookContent).not.toContain('36 test suites (1036 unit/integration tests');
      expect(runbookContent).not.toContain('35 test suites (1026 unit/integration tests');
      expect(runbookContent).not.toContain('34 test suites (1010 unit/integration tests');
      expect(runbookContent).not.toContain('1010 unit/integration tests');
      expect(runbookContent).not.toContain('1007 unit/integration tests');
      expect(runbookContent).not.toContain('1006 unit/integration tests');
      expect(runbookContent).not.toContain('1003 unit/integration tests');
      expect(runbookContent).not.toContain('997 unit/integration tests');
      expect(runbookContent).not.toContain('995 unit/integration tests');
      expect(runbookContent).not.toContain('993 unit/integration tests');
      expect(runbookContent).not.toContain('990 unit/integration tests');
      expect(runbookContent).not.toContain('986 unit/integration tests');
      expect(runbookContent).not.toContain('978 unit/integration tests');
      expect(runbookContent).not.toContain('976 unit/integration tests');
      expect(runbookContent).not.toContain('963 unit/integration tests');
      expect(runbookContent).not.toContain('960 unit/integration tests');
      expect(runbookContent).not.toContain('956 unit/integration tests');
      expect(runbookContent).not.toContain('951 unit/integration tests');
      expect(runbookContent).not.toContain('948 unit/integration tests');
      expect(runbookContent).not.toContain('947 unit/integration tests');
      expect(runbookContent).not.toContain('938 unit/integration tests');
      expect(runbookContent).not.toContain('931 unit/integration tests');
      expect(runbookContent).not.toContain('930 unit/integration tests');
      expect(runbookContent).not.toContain('929 unit/integration tests');
      expect(runbookContent).not.toContain('918 unit/integration tests');
      expect(runbookContent).not.toContain('917 unit/integration tests');
      expect(runbookContent).not.toContain('914 unit/integration tests');
      expect(runbookContent).not.toContain('913 unit/integration tests');
      expect(runbookContent).not.toContain('911 unit/integration tests');
      expect(runbookContent).not.toContain('909 unit/integration tests');
      expect(runbookContent).not.toContain('907 unit/integration tests');
      expect(runbookContent).not.toContain('906 unit/integration tests');
      expect(runbookContent).not.toContain('904 unit/integration tests');
      expect(runbookContent).not.toContain('900 unit/integration tests');
      expect(runbookContent).not.toContain('886 unit/integration tests');
      expect(runbookContent).not.toContain('883 unit/integration tests');
      expect(runbookContent).not.toContain('881 unit/integration tests');
      expect(runbookContent).not.toContain('879 unit/integration tests');
      expect(runbookContent).not.toContain('878 unit/integration tests');
      expect(runbookContent).not.toContain('847 unit/integration tests');
      expect(runbookContent).not.toContain('846 unit/integration tests');
      expect(runbookContent).not.toContain('844 unit/integration tests');
      expect(runbookContent).not.toContain('841 unit/integration tests');
      expect(runbookContent).not.toContain('837 unit/integration tests');
      expect(runbookContent).not.toContain('832 unit/integration tests');
      expect(runbookContent).not.toContain('829 unit/integration tests');
      expect(runbookContent).not.toContain('825 unit/integration tests');
      expect(runbookContent).not.toContain('822 unit/integration tests');
      expect(runbookContent).not.toContain('819 unit/integration tests');
      expect(runbookContent).not.toContain('814 unit/integration tests');
      expect(runbookContent).not.toContain('813 unit/integration tests');
      expect(runbookContent).not.toContain('809 unit/integration tests');
      expect(runbookContent).not.toContain('805 unit/integration tests');
      expect(runbookContent).not.toContain('804 unit/integration tests');
      expect(runbookContent).not.toContain('803 unit/integration tests');
      expect(runbookContent).not.toContain('801 unit/integration tests');
      expect(runbookContent).not.toContain('800 unit/integration tests');
      expect(runbookContent).not.toContain('795 unit/integration tests');
      expect(runbookContent).not.toContain('794 unit/integration tests');
      expect(runbookContent).not.toContain('792 unit/integration tests');
      expect(runbookContent).not.toContain('788 unit/integration tests');
      expect(runbookContent).not.toContain('787 unit/integration tests');
      expect(runbookContent).not.toContain('786 unit/integration tests');
      expect(runbookContent).not.toContain('785 unit/integration tests');
      expect(runbookContent).not.toContain('784 unit/integration tests');
      expect(runbookContent).not.toContain('779 unit/integration tests');
      expect(runbookContent).toContain('18 suites, 392 tests');
      expect(runbookContent).not.toContain('18 suites, 389 tests');
      expect(runbookContent).not.toContain('18 suites, 387 tests');
      expect(runbookContent).not.toContain('18 suites, 386 tests');
      expect(runbookContent).not.toContain('17 suites, 377 tests');
      expect(runbookContent).not.toContain('17 suites, 375 tests');
      expect(runbookContent).not.toContain('17 suites, 374 tests');
      expect(runbookContent).not.toContain('17 suites, 369 tests');
      expect(runbookContent).not.toContain('17 suites, 368 tests');
      expect(runbookContent).not.toContain('17 suites, 352 tests');
      expect(runbookContent).not.toContain('16 suites, 345 tests');
      expect(runbookContent).not.toContain('15 suites, 336 tests');
      expect(runbookContent).not.toContain('14 suites, 331 tests');
      expect(runbookContent).not.toContain('14 suites, 328 tests');
      expect(runbookContent).not.toContain('14 suites, 327 tests');
      expect(runbookContent).not.toContain('13 suites, 323 tests');
      expect(runbookContent).not.toContain('12 suites, 312 tests');
      expect(runbookContent).not.toContain('12 suites, 311 tests');
      expect(runbookContent).not.toContain('12 suites, 305 tests');
      expect(runbookContent).not.toContain('11 suites, 295 tests');
      expect(runbookContent).not.toContain('11 suites, 293 tests');
      expect(runbookContent).not.toContain('11 suites, 288 tests');
      expect(runbookContent).not.toContain('11 suites, 282 tests');
      expect(runbookContent).not.toContain('11 suites, 278 tests');
      expect(runbookContent).not.toContain('11 suites, 275 tests');
      expect(runbookContent).not.toContain('11 suites, 271 tests');
      expect(runbookContent).not.toContain('11 suites, 269 tests');
      expect(runbookContent).not.toContain('11 suites, 268 tests');
      expect(runbookContent).not.toContain('11 suites, 264 tests');
      expect(runbookContent).not.toContain('11 suites, 259 tests');
      expect(runbookContent).not.toContain('11 suites, 256 tests');
      expect(runbookContent).not.toContain('11 suites, 253 tests');
      expect(runbookContent).not.toContain('11 suites, 250 tests');
      expect(runbookContent).not.toContain('11 suites, 249 tests');
      expect(runbookContent).not.toContain('11 suites, 239 tests');
      expect(runbookContent).not.toContain('11 suites, 238 tests');
      expect(runbookContent).not.toContain('11 suites, 236 tests');
      expect(runbookContent).not.toContain('11 suites, 233 tests');
      expect(runbookContent).not.toContain('11 suites, 217 tests');
      expect(runbookContent).not.toContain('11 suites, 214 tests');
      expect(runbookContent).not.toContain('11 suites, 213 tests');
      expect(runbookContent).not.toContain('11 suites, 212 tests');
      expect(runbookContent).not.toContain('11 suites, 211 tests');
      expect(runbookContent).not.toContain('11 suites, 208 tests');
      expect(runbookContent).not.toContain('772 unit/integration tests');
      expect(runbookContent).not.toContain('765 unit/integration tests');
      expect(runbookContent).not.toContain('759 unit/integration tests');
      expect(runbookContent).not.toContain('757 unit/integration tests');
      expect(runbookContent).not.toContain('746 unit/integration tests');
      expect(runbookContent).not.toContain('11 suites, 199 tests');
      expect(runbookContent).not.toContain('739 unit/integration tests');
      expect(runbookContent).toContain('npx vitest run tests/v47_19-stack-archive.test.tsx');
      expect(runbookContent).toContain('npx vitest run tests/v47_20-scene-reordering.test.tsx');
      expect(runbookContent).toContain('npx vitest run tests/v48-contextual-labels-genres-metadata-arcs.test.tsx');
      expect(runbookContent).toContain('npx vitest run tests/v49-gravity-and-markers.test.tsx');
      expect(runbookContent).toContain('npx vitest run tests/v49_1-ready-notifications.test.tsx');
      expect(runbookContent).toContain('npx vitest run tests/v49_2-analytics-upgrade.test.tsx');
      expect(runbookContent).toContain('npx vitest run tests/v49_3-graph-navigation-and-unified-cards.test.tsx');
      expect(runbookContent).toContain('npx vitest run tests/v49_4-shared-print-system.test.tsx');
      expect(runbookContent).toContain('npx vitest run tests/v49_5-ux-layout-sprint.test.tsx');
      expect(runbookContent).toContain('npx vitest run tests/v49_6-label-canonicalization-and-reconciliation.test.tsx');
      expect(runbookContent).toContain('npx vitest run tests/v49_8-onboarding-walkthrough.test.tsx');
      expect(runbookContent).toContain('npx vitest run tests/v49_10-artwork-overscan-personal-note-and-auto-zine.test.tsx');
      expect(runbookContent).toContain('npx vitest run tests/v49_11-fluid-crates-and-route.test.tsx');
      expect(runbookContent).toContain('cd functions && npx vitest run tests/preFlightTechnicalRefund.test.ts');
      expect(runbookContent).toContain('npx vitest run tests/v49_12-preflight-technical-refund.test.tsx');
      expect(runbookContent).toContain('cd functions && npx vitest run tests/synthesizeZineAudio.test.ts');
      expect(runbookContent).toContain('npx vitest run tests/v50-zine-audio-and-floating-pill.test.tsx');
      expect(runbookContent).toContain('cd functions && npx vitest run tests/tier1Ontology.test.ts');
      expect(runbookContent).toContain('npx vitest run tests/v50_1-tier1-ontology-and-balancing.test.tsx');
      expect(runbookContent).toContain('cd functions && npx vitest run tests/sprint1SecurityLockdown.test.ts');
      expect(runbookContent).toContain('npx vitest run tests/v50_4-sprint1-security-lockdown.test.tsx');
      expect(runbookContent).toContain('cd functions && npx vitest run tests/elasticBridgePhaseB.test.ts');
      expect(runbookContent).toContain('npx vitest run tests/v50_7-elastic-bridge-phase-b.test.tsx');
      expect(runbookContent).toContain('npx vitest run tests/v50_13-deep-cut-sticky-notes.test.tsx');
      expect(runbookContent).not.toContain('707 unit/integration tests');
      expect(runbookContent).not.toContain('684 unit/integration tests');
      expect(runbookContent).not.toContain('680 unit/integration tests');
      expect(runbookContent).not.toContain('676 unit/integration tests');
      expect(runbookContent).not.toContain('672 unit/integration tests');
      expect(runbookContent).not.toContain('669 unit/integration tests');
      expect(runbookContent).not.toContain('651 unit/integration tests');
      expect(runbookContent).not.toContain('648 unit/integration tests');
      expect(runbookContent).not.toContain('644 unit/integration tests');
      expect(runbookContent).not.toContain('642 unit/integration tests');
      expect(runbookContent).not.toContain('641 unit/integration tests');
      expect(runbookContent).not.toContain('631 unit/integration tests');
      expect(runbookContent).not.toContain('583 unit/integration tests');
      expect(runbookContent).not.toContain('599 unit/integration tests');
      expect(runbookContent).not.toContain('604 unit/integration tests');
      expect(runbookContent).not.toContain('607 unit/integration tests');
      expect(runbookContent).not.toContain('610 unit/integration tests');
      expect(runbookContent).not.toContain('617 unit/integration tests');
      expect(runbookContent).not.toContain('619 unit/integration tests');
      expect(runbookContent).not.toContain('623 unit/integration tests');
      expect(runbookContent).not.toContain('625 unit/integration tests');

      // Content-level Rule 38 & Rule 11/17 parity locks across EnginePage.tsx, architecture_truth.md, and runbook
      for (const docSurface of [truthContent, engineContent, runbookContent]) {
        expect(docSurface).toContain('isAppleElectronicHardcoreGenre');
        expect(docSurface).toContain('isCatalogCorroboratedNonHostileGenre');
        expect(docSurface).toContain('CATALOG_CORROBORATED_APPLE_GEOGRAPHIC_UMBRELLAS');
        expect(docSurface).toContain('deduplicateDiscographyItems');
        expect(docSurface).toContain('passesUncorroboratedEraGate');
        expect(docSurface).toContain('cleanSongQueryAlbumTitle');
        expect(docSurface).toContain('COMPILATION_COLLECTION_RE');
        expect(docSurface).toContain('shouldRunRule38NotFoundUpgrade');
        expect(docSurface).toContain('The Rocking Horse Winner');
        expect(docSurface).toContain('The Get Up Kids');
        expect(docSurface).not.toContain('capped at 3 non-generic titles');
        expect(docSurface).not.toContain('3-query cap');
        expect(docSurface).not.toContain('3-query-capped');
        expect(docSurface).toContain('isBareSelfTitled');
        expect(docSurface).toContain('normalizeSymbolTitle');
        expect(docSurface).toContain('Sonic Twin');
        expect(docSurface).toContain('1.10');
        expect(docSurface).toContain('formatDeduplicatedReceiptSeeds');
        expect(docSurface).toContain('cleanReceiptSeedLabel');
        expect(docSurface).toContain('View Active Curation');
        expect(docSurface).toContain('ItunesPacer');
        expect(docSurface).toContain('resolveGenreFamilies');
        expect(docSurface).toContain('isDisallowedArtistImageHost');
        expect(docSurface).toContain('artistIdRewriteMap');
        expect(docSurface).toContain('refreshCurationLock');
        expect(docSurface).toContain('No preview');
        expect(docSurface).toContain('verifySeedInItunesCatalogBackend');
        expect(docSurface).toContain('isCatalogVerifiedArtist');
        expect(docSurface).toContain('rejectedItunesArtistIds');
        expect(docSurface).toContain('UNVERIFIED_SEED_ENTITY');
        expect(docSurface).toContain('refundPreFlightLookupOnTechnicalError');
        expect(docSurface).toContain('recomputePreFlightDraftAfterSeedRemoval');
        expect(docSurface).toContain('pruneUnverifiedPeerArtistsFromGraph');
        expect(docSurface).toContain('buildArtistSearchTokens');
        expect(docSurface).toContain('normalizeScraperArtistName');
        expect(docSurface).toContain('The Chesterf!elds');
        expect(docSurface).toContain('synthesizeZineAudio');
        expect(docSurface).toContain('FloatingAudioPill');
        expect(docSurface).toContain('ttsDailyUsage');
        expect(docSurface).toContain('ttsSyntheses');
        expect(docSurface).not.toContain('zero extra global UI');
        expect(docSurface).not.toContain('Kindred');
        expect(docSurface).not.toContain('Curation in Progress');
      }

      // End-to-end pre-flight seedItunesIds -> Priority-0 preferredItunesArtistId wiring parity
      const appContent = fs.readFileSync(path.resolve(__dirname, '../App.tsx'), 'utf8');
      const workerContent = fs.readFileSync(
        path.resolve(__dirname, '../functions/src/processCurationJob.ts'),
        'utf8'
      );
      expect(appContent).toContain('activeSeedItunesIds');
      expect(appContent).toContain('...(seedItunesIds && Object.keys(seedItunesIds).length > 0 && { seedItunesIds })');
      expect(workerContent).toContain('preferredItunesArtistId: entitySeedLock.itunesArtistId');
      expect(runbookContent).toContain('npx vitest run tests/v47-zine-print-pdf.test.tsx');
      expect(runbookContent).toContain('npx vitest run functions/tests/deleteUserAccount.test.ts');
      expect(runbookContent).toContain('cd functions && npx vitest run tests/v42-iso-disambiguation.test.ts');
      expect(runbookContent).toContain('npx vitest run src/test/v43-multi-scene-board.test.ts');
      expect(truthContent).toContain('### 45. Upfront Multi-Scene Batch Curation, Worker Phase 1 Deferral & Chained Baton Handoff ("Cup of Tea" Pipeline)');
      expect(truthContent).toContain('### 46. Pre-Launch Security Rules, Uniform 1-at-a-Time Concurrency Lock, Stale-Job Reaper & App Check Readiness');
      expect(truthContent).toContain('### 47. Admin Token Grants, Flexible Beta Top-Ups, UK/EU Legal Waiver & Zine Save as PDF Print Engine');
      expect(truthContent).toContain('### 48. Server-Side Account Deletion, GDPR Art. 17 Erasure & Anonymised P&L Preservation');
      expect(truthContent).toContain('### 49. Contextual Label Snippets, Tier 1 `/genres/{genreId}` Hydration & On-Demand Metadata Cross-Scene Lenses');
      expect(truthContent).toContain('### 50. Gravity (Lineage + Sound), Tier 1 `sonicDna` Piggyback & Relocated Markers');
      expect(engineContent).toContain('Upfront Multi-Scene Batch Curation, Worker Phase 1 Deferral & Chained Baton Handoff');
      expect(engineContent).toContain('Pre-Launch Security Rules, Uniform 1-at-a-Time Concurrency Lock, Stale-Job Reaper & App Check Readiness');
      expect(engineContent).toContain('Admin Token Grants, Flexible Beta Top-Ups, UK/EU Legal Waiver & Zine Save as PDF Print Engine');
      expect(engineContent).toContain('Server-Side Account Deletion, GDPR Art. 17 Erasure & Anonymised P&L Preservation');
      expect(engineContent).toContain('Contextual Label Snippets, Tier 1 /genres/{genreId} Hydration & On-Demand Metadata Cross-Scene Lenses');
      expect(engineContent).toContain('Gravity (Lineage + Sound), Tier 1 sonicDna Piggyback & Relocated Markers');

      // Check V43 Purge Protocol alignment (Tier 1 /artists, /labels & /genres and tokenTransactions preserved)
      const purgeTargetsSlice = runbookContent.split('### Purge Targets:')[1]?.split('### Strictly Preserved:')[0] || '';
      const preservedSlice = runbookContent.split('### Strictly Preserved:')[1] || '';
      expect(purgeTargetsSlice).not.toContain('`/artists`');
      expect(purgeTargetsSlice).not.toContain('`/labels`');
      expect(purgeTargetsSlice).not.toContain('`/genres`');
      expect(purgeTargetsSlice).not.toContain('users/{uid}/tokenTransactions');
      expect(preservedSlice).toContain('/artists');
      expect(preservedSlice).toContain('/labels');
      expect(preservedSlice).toContain('/genres');
      expect(preservedSlice).toContain('users/{uid}/tokenTransactions');

      // Check Rule 29 & Rule 44: Canonical Presentation Sort & Multi-Scene Infinite Board
      expect(truthContent).toContain('### 29. Universal Payload Serializer');
      expect(truthContent).toContain('### 44. Multi-Scene Infinite Board, Scene Namespacing & Layered Zine Hierarchy');
      expect(engineContent).toContain('Universal Payload Serializer');
      expect(engineContent).toContain('Multi-Scene Infinite Board, Scene Namespacing & Layered Zine Hierarchy');

      // Check Rule 43: 2-Stage 30-Day Trash & Immutable Discovery Ledger
      expect(truthContent).toContain('43. Token Economy, 2-Stage 30-Day Trash & Immutable Discovery Ledger Accounting');
      expect(engineContent).toContain('Prepaid Token Economy, 2-Stage Trash & Immutable Discovery Ledger');

      // Check Tier 3: Owned 2-Stage Lifecycle
      expect(truthContent).toContain('Tier 3: Owned Projects');
      expect(truthContent).toContain('status: \'trashed\'');
      expect(truthContent).toContain('status: \'deleted\'');
      expect(engineContent).toContain('status: \'trashed\'');
      expect(engineContent).toContain('status: \'deleted\'');
    });

    it('enforces GENRE_TAXONOMY-to-canary parity, zero em-dashes, and opt-in live smoke isolation', () => {
      const curatorSrc = fs.readFileSync(
        path.resolve(__dirname, '../functions/src/services/curatorService.ts'),
        'utf8'
      );
      const canariesSrc = fs.readFileSync(
        path.resolve(__dirname, '../shared/genreSmokeCanaries.ts'),
        'utf8'
      );
      const rootPkg = JSON.parse(
        fs.readFileSync(path.resolve(__dirname, '../package.json'), 'utf8')
      );
      const fnPkg = JSON.parse(
        fs.readFileSync(path.resolve(__dirname, '../functions/package.json'), 'utf8')
      );

      // Extract top-level keys from GENRE_TAXONOMY in curatorService.ts
      const taxonomyBlockMatch = curatorSrc.match(
        /const\s+GENRE_TAXONOMY:\s*Record<string,\s*string\[\]>\s*=\s*\{([\s\S]*?)\n\};/
      );
      expect(taxonomyBlockMatch).not.toBeNull();
      const taxonomyKeys = Array.from(
        taxonomyBlockMatch![1].matchAll(/^\s*'([^']+)':\s*\[/gm)
      ).map((m) => m[1]);

      expect(taxonomyKeys.length).toBeGreaterThan(0);
      expect(new Set(POSITIVE_TAXONOMY_KEYS)).toEqual(new Set(taxonomyKeys));
      expect(POSITIVE_TAXONOMY_KEYS).toHaveLength(taxonomyKeys.length);

      // Fail-closed negative bouncer row must exist with reject canaries
      const bouncerRow = GENRE_COVERAGE_ROWS.find((r) => r.taxonomyKey === 'negative_bouncer');
      expect(bouncerRow).toBeDefined();
      expect(bouncerRow!.canaries.length).toBeGreaterThanOrEqual(2);
      expect(bouncerRow!.canaries.every((c) => c.expectedOutcome === 'reject')).toBe(true);

      // Zero em-dashes in shared canary registry
      expect(canariesSrc).not.toContain('\u2014');

      // Opt-in live smoke test must stay isolated from npm test & deploy:safe
      expect(rootPkg.scripts['test:live-itunes']).toContain('functions/tests/scraperWaterfall.test.ts');
      expect(rootPkg.scripts.test).not.toContain('scraperWaterfall.test.ts');
      expect(rootPkg.scripts['deploy:safe']).not.toContain('test:live-itunes');
      expect(rootPkg.scripts['deploy:safe']).not.toContain('scraperWaterfall.test.ts');
      expect(fnPkg.scripts.test).toContain('--exclude tests/scraperWaterfall.test.ts');
    });
  });

  describe('Part 6: V42.2 Discovery Ledger P&L, Unified Activity Table & Auto-Reconciliation', () => {
    it('exports canonical unit economics constants and GBP/USD conversion helpers', () => {
      expect(TOKEN_UNIT_GBP).toBe(0.10);
      expect(GBP_TO_USD_RATE).toBe(1.30);
      expect(TOKEN_UNIT_USD).toBe(0.13);
      expect(tokensToGbp(65)).toBeCloseTo(6.50, 4);
      expect(tokensToUsd(65)).toBeCloseTo(8.45, 4);
      expect(tokensToGbp(100)).toBeCloseTo(10.00, 4);
      expect(tokensToUsd(100)).toBeCloseTo(13.00, 4);
      expect(usdToGbp(1.4776)).toBeCloseTo(1.1366, 3);
    });

    it('reconciles 1:1 Executive P&L KPIs summing Customer, Admin/Sandbox, and JIT Auto-Healing costs', () => {
      const adminUser = {
        uid: 'admin-uid',
        email: ADMIN_EMAIL,
        projectsCount: 2,
        actionTriggers: { createCount: 2, updateCount: 79 },
        artistSearches: { globalCount: 2, topSearches: [] },
        cacheEfficiency: { liveQueries: 1, cacheHits: 78 },
        deepCutsOpened: 29,
        exactCost: 0.2931,
        hasExactCost: true,
        preflightLookups: { calls: 1, costUsd: 0.0015 },
        tokenBalance: 0,
        lifetimeTokensPurchased: 0,
        lifetimeTokensSpent: 0,
        projects: [
          {
            id: 'admin-turnstile',
            seedArtist: 'Turnstile',
            generationType: 'Direct Hit',
            userFacingScope: 'Single-Seed Zcene',
            tokensSpent: 0,
            hasRecordedTokens: true,
            cost: 0,
            curationOnlyCost: 0,
            isEstimate: false,
            createdAt: 1762100000000,
            status: 'active',
          },
          {
            id: 'admin-spaced',
            seedArtist: 'Spaced',
            generationType: 'Root Generation',
            userFacingScope: 'Single-Seed Zcene',
            tokensSpent: 0,
            hasRecordedTokens: true,
            cost: 0.2916,
            curationOnlyCost: 0.2916,
            isEstimate: false,
            createdAt: 1762000000000,
            status: 'active',
          },
        ],
      };

      const customerUser = {
        uid: 'customer-uid',
        email: 'simon.lavin1@gmail.com',
        projectsCount: 3,
        actionTriggers: { createCount: 3, updateCount: 60 },
        artistSearches: { globalCount: 3, topSearches: [] },
        cacheEfficiency: { liveQueries: 1, cacheHits: 29 },
        deepCutsOpened: 10,
        exactCost: 1.1816,
        hasExactCost: true,
        tokenBalance: 35,
        lifetimeTokensPurchased: 100,
        lifetimeTokensSpent: 65,
        projects: [
          {
            id: 'cust-klaar',
            seedArtist: 'Klaar',
            generationType: 'Root Generation',
            userFacingScope: 'Single-Seed Zcene',
            tokensSpent: 5,
            hasRecordedTokens: true,
            cost: 0.2910, // includes $0.0100 deepWebApiUsage
            curationOnlyCost: 0.2810,
            isEstimate: false,
            createdAt: 1762150000000,
            status: 'active',
          },
          {
            id: 'cust-turnstile',
            seedArtist: 'Turnstile',
            generationType: 'Direct Hit',
            userFacingScope: 'Single-Seed Zcene',
            tokensSpent: 5,
            hasRecordedTokens: true,
            cost: 0,
            curationOnlyCost: 0,
            isEstimate: false,
            createdAt: 1762120000000,
            status: 'active',
          },
          {
            id: 'cust-barry',
            seedArtist: 'Barry White',
            generationType: 'Direct Hit',
            userFacingScope: 'Single-Seed Zcene',
            tokensSpent: 5,
            hasRecordedTokens: true,
            cost: 0,
            curationOnlyCost: 0,
            isEstimate: false,
            createdAt: 1762050000000,
            status: 'archived',
            isArchived: true,
          },
        ],
      };

      const jitHeals = [
        {
          id: 'heal-1',
          entityId: 'paradox-thailand',
          rawEntityId: 'paradox-thailand',
          entityType: 'artist' as const,
          displayName: 'Paradox',
          callerUid: 'customer-uid',
          callerEmail: 'simon.lavin1@gmail.com',
          totalTokens: 18341,
          promptTokens: 14000,
          candidatesTokens: 4341,
          costUsd: 0.00285,
          timestamp: 1762160000000,
        },
      ];

      const metrics = computeAggregateMetrics([adminUser, customerUser], jitHeals);

      // Card 1: Earned Revenue vs Float
      expect(metrics.customerTokensSpent).toBe(65);
      expect(metrics.customerEarnedGbp).toBeCloseTo(6.50, 2);
      expect(metrics.customerEarnedUsd).toBeCloseTo(8.45, 2);
      expect(metrics.customerGrossPurchasedTokens).toBe(100);
      expect(metrics.customerUnspentFloatTokens).toBe(35);

      // Card 2: Total Platform AI Cost reconciles 1:1 with Customer ($1.1816) + Admin ($0.2931) + JIT ($0.0029) = $1.4776
      expect(metrics.customerAiCostUsd).toBeCloseTo(1.1816, 4);
      expect(metrics.adminAiCostUsd).toBeCloseTo(0.2931, 4);
      expect(metrics.jitAiCostUsd).toBeCloseTo(0.00285, 5);
      expect(metrics.totalPlatformAiCostUsd).toBeCloseTo(1.4776, 4);
      expect(metrics.totalPlatformAiCostUsd.toFixed(4)).toBe('1.4776');

      // Card 3: Net Gross Profit & Margin + pure curationOnlyCost cold average
      expect(metrics.customerNetProfitUsd).toBeCloseTo(7.2684, 4);
      expect(metrics.customerGrossMarginPct).toBeCloseTo(86.016, 1);
      expect(metrics.platformNetProfitUsd).toBeCloseTo(8.45 - 1.4776, 4);
      // Cold curations: Admin Spaced ($0.2916) + Customer Klaar ($0.2810, excluding $0.01 deepWeb) -> avg $0.2863
      expect(metrics.coldCurationCount).toBe(2);
      expect(metrics.avgColdCurationCostUsd).toBeCloseTo((0.2916 + 0.2810) / 2, 4);

      // Card 4: Cache Hit Efficiency across curations
      expect(metrics.totalCurations).toBe(5);
      expect(metrics.directHitCurations).toBe(3);
      expect(metrics.directHitRatePct).toBeCloseTo(60.0, 1);
      expect(metrics.estimatedDirectHitSavingsUsd).toBeCloseTo(3 * ((0.2916 + 0.2810) / 2), 4);

      // Verify Admin fallback rows for zcene.online@gmail.com when tokenTransactions is empty
      const adminRows = buildUnifiedActivityRows(adminUser, []);
      expect(adminRows).toHaveLength(3); // 2 sandbox curations + 1 preflight lookup summary
      expect(adminRows.map((r) => r.title)).toContain('Turnstile');
      expect(adminRows.map((r) => r.title)).toContain('Spaced');
      expect(adminRows.some((r) => r.title.includes('Pre-Flight Artist Lookups'))).toBe(true);
      const summedAdminRowCost = adminRows.reduce((sum, r) => sum + (r.aiCostUsd || 0), 0);
      expect(summedAdminRowCost).toBeCloseTo(0.2931, 4);
    });

    it('normalizes split-debit [ARCHIVED] project tokensSpent (4T after 1T pre-flight -> 5T) and renders unified Admin & User activity views', async () => {
      const telemetry = calculateTelemetryForUser(
        'simon.lavin1@gmail.com',
        { step1: true },
        [],
        0,
        { tokenBalance: 95, lifetimeTokensPurchased: 100, lifetimeTokensSpent: 5 },
        'u-1',
        [
          {
            id: 'tx-barry-split',
            data: () => ({
              uid: 'u-1',
              type: 'spend_live_synthesis',
              delta: -4,
              balanceAfter: 95,
              description: 'Zcene Synthesis: Barry White (4T balance after 1T pre-flight)',
              costUsd: 0.2800,
              createdAt: { toMillis: () => 1762000000000 },
            }),
          },
        ]
      );

      expect(telemetry.projects).toHaveLength(1);
      expect(telemetry.projects[0].status).toBe('archived');
      expect(telemetry.projects[0].tokensSpent).toBe(5);

      // Verify DiscoveryLedgerTable expanded drawer removes Onboarding Progress & standalone Projects Ledger
      const { unmount } = render(
        <DiscoveryLedgerTable
          isLoading={false}
          filteredLedger={[telemetry]}
          expandedRow="simon.lavin1@gmail.com"
          toggleRow={vi.fn()}
        />
      );
      expect(screen.getByText('Revenue (Spent)')).toBeInTheDocument();
      expect(screen.getAllByText('Net Margin').length).toBeGreaterThanOrEqual(1);
      expect(screen.queryByText('Onboarding Progress')).not.toBeInTheDocument();
      expect(screen.queryByText('Projects Ledger')).not.toBeInTheDocument();
      expect(screen.getByText('ARCHIVED')).toBeInTheDocument();
      expect(screen.getAllByText('Barry White').length).toBeGreaterThanOrEqual(1);
      unmount();

      // Verify Standard User unified table filter pills (All | Curations | Deep Connections | Top-Ups & Refunds)
      mockGetDoc.mockResolvedValue({
        exists: () => true,
        data: () => ({
          email: 'simon.lavin1@gmail.com',
          tokenBalance: 35,
          lifetimeTokensPurchased: 100,
          lifetimeTokensSpent: 65,
        }),
      });
      mockGetDocs.mockImplementation(async (ref: any) => {
        if (ref.path?.includes('projects')) {
          return {
            docs: [
              {
                id: 'proj-klaar',
                data: () => ({
                  name: 'Klaar (edit 2)',
                  seedArtists: 'Klaar',
                  status: 'trashed',
                  generationType: 'Root Generation',
                  tokensSpent: 5,
                  createdAt: { toMillis: () => 1762200000000 },
                }),
              },
            ],
          };
        }
        if (ref.path?.includes('tokenTransactions')) {
          return {
            docs: [
              {
                id: 'tx-curation',
                data: () => ({
                  uid: 'u-1',
                  type: 'spend_live_synthesis',
                  projectId: 'proj-klaar',
                  delta: -4,
                  balanceAfter: 35,
                  description: 'Zcene Synthesis: Klaar (4T balance after 1T pre-flight)',
                  costUsd: 0.2899,
                  createdAt: { toMillis: () => 1762200000000 },
                }),
              },
              {
                id: 'tx-deepweb',
                data: () => ({
                  uid: 'u-1',
                  type: 'spend_deep_web',
                  delta: -3,
                  balanceAfter: 39,
                  description: 'Deep Connections (3 Messages): One Step Closer',
                  createdAt: { toMillis: () => 1762100000000 },
                }),
              },
              {
                id: 'tx-topup',
                data: () => ({
                  uid: 'u-1',
                  type: 'topup_simulated',
                  delta: 100,
                  balanceAfter: 100,
                  description: 'Stripe Checkout Simulation — £10 Top-Up (100 Tokens)',
                  createdAt: { toMillis: () => 1762000000000 },
                }),
              },
            ],
          };
        }
        return { docs: [] };
      });

      render(
        <UsageAnalyticsPage
          onNavigate={vi.fn()}
          isActive={true}
          user={{ uid: 'u-1', email: 'simon.lavin1@gmail.com' }}
          isAdmin={false}
          profile={{ tokenBalance: 35, lifetimeTokensPurchased: 100, lifetimeTokensSpent: 65 }}
          isProfileOpen={false}
          setIsProfileOpen={vi.fn()}
          isDeleteAccountModalOpen={false}
          setIsDeleteAccountModalOpen={vi.fn()}
          isMenuOpen={false}
          setIsMenuOpen={vi.fn()}
          isSmallScreen={false}
          stackCount={0}
          isStackNew={false}
          onOpenStack={vi.fn()}
          onLogoClick={vi.fn()}
          onLogout={vi.fn()}
          onDeleteAccount={vi.fn()}
        />
      );

      expect(await screen.findByText('Klaar (edit 2)')).toBeInTheDocument();
      expect(screen.getByText('TRASHED')).toBeInTheDocument();
      expect(screen.queryByTestId('standard-projects-ledger')).not.toBeInTheDocument();
      expect(screen.queryByText(/\$0\.2899/)).not.toBeInTheDocument();
      expect(screen.queryByText(/Root Generation/)).not.toBeInTheDocument();

      // Filter by Deep Web Q&A (keeps activity-filter-deep_connections & legacy 'Deep Connections' receipt parity)
      fireEvent.click(screen.getByTestId('activity-filter-deep_connections'));
      expect(screen.getByText(/Deep Connections \(3 Messages\): One Step Closer/)).toBeInTheDocument();
      expect(screen.queryByText('Klaar (edit 2)')).not.toBeInTheDocument();

      // Verify refund apportionment matches legacy ('deep connections') and new ('deep web' / 'q&a') descriptions
      const refundMatchTelemetry = calculateTelemetryForUser(
        'refund-check@example.com',
        {},
        [],
        0,
        {
          tokenBalance: 10,
          lifetimeTokensPurchased: 20,
          lifetimeTokensSpent: 3,
          deepWebApiUsage: { 'gemini-3.6-flash': { prompt: 1000, candidates: 200, total: 1200, calls: 1 } },
        },
        'u-refund',
        [
          { id: 'tx-dw-1', data: () => ({ type: 'spend_deep_web', delta: -3, description: 'Deep Web Q&A (3 Messages): Radiohead' }) },
          { id: 'tx-dw-2', data: () => ({ type: 'spend_deep_web', delta: -3, description: 'Deep Connections (3 Messages): Madball' }) },
          { id: 'tx-dw-ref', data: () => ({ type: 'refund', delta: 3, description: 'Refund: Deep Web Q&A pass' }) },
        ]
      );
      const refundCheckRows = buildUnifiedActivityRows(refundMatchTelemetry, [
        { id: 'tx-dw-1', type: 'spend_deep_web', delta: -3, balanceAfter: 17, description: 'Deep Web Q&A (3 Messages): Radiohead', createdAt: 1762100000000 },
        { id: 'tx-dw-2', type: 'spend_deep_web', delta: -3, balanceAfter: 14, description: 'Deep Connections (3 Messages): Madball', createdAt: 1762100100000 },
        { id: 'tx-dw-ref', type: 'refund', delta: 3, balanceAfter: 17, description: 'Refund: Deep Web Q&A pass', createdAt: 1762100200000 },
      ]);
      const nonRefundedDwRows = refundCheckRows.filter((r) => r.filterCategory === 'deep_connections' && r.aiCostUsd && r.aiCostUsd > 0);
      expect(nonRefundedDwRows).toHaveLength(1);

      // Filter by Top-Ups & Refunds
      fireEvent.click(screen.getByTestId('activity-filter-topups_refunds'));
      expect(screen.getByText(/Stripe Checkout Simulation/)).toBeInTheDocument();
      expect(screen.queryByText(/Deep Connections \(3 Messages\): One Step Closer/)).not.toBeInTheDocument();

      // Filter by Curations
      fireEvent.click(screen.getByTestId('activity-filter-curations'));
      expect(screen.getByText('Klaar (edit 2)')).toBeInTheDocument();
      expect(screen.queryByText(/Stripe Checkout Simulation/)).not.toBeInTheDocument();
    });

    it('computes per-scene cold economics and dynamic token list price across multi-scene and single-scene curations', () => {
      // 3-scene board: Scene 1 Radiohead (5T) + Scene 2 Crossover Radiohead+Madball (10T) + Scene 3 Madball (5T) = 20T ($2.60)
      const threeSceneProjDoc = {
        id: 'proj-3scene',
        data: () => ({
          name: 'Radiohead + Madball',
          seedArtists: 'Radiohead::Madball',
          status: 'completed',
          generationType: 'Root Generation',
          tokensSpent: 0,
          scenes: JSON.stringify([
            { sceneId: 'scene-1', seedArtists: 'Radiohead', discoveryFilters: {}, graphData: { nodes: [{ id: 'scene-1::radiohead-gb' }], links: [] } },
            { sceneId: 'scene-2', seedArtists: 'Radiohead::Madball', discoveryFilters: {}, graphData: { nodes: [{ id: 'scene-2::radiohead-gb' }], links: [] } },
            { sceneId: 'scene-3', seedArtists: 'Madball', discoveryFilters: {}, graphData: { nodes: [{ id: 'scene-3::madball-us' }], links: [] } },
          ]),
          // Cost = (100k/1M)*3.50 + (96514.2857/1M)*10.50 = 0.35 + 1.0134 = 1.3634
          apiUsage: {
            'gemini-3.1-pro-preview': { prompt: 100000, candidates: 96514, total: 196514 },
          },
          createdAt: { toMillis: () => 1762300000000 },
        }),
      };

      const adminTelemetry = calculateTelemetryForUser(
        ADMIN_EMAIL,
        {},
        [threeSceneProjDoc],
        0,
        { tokenBalance: 0, lifetimeTokensPurchased: 0, lifetimeTokensSpent: 0 },
        'admin-uid',
        []
      );

      expect(adminTelemetry.projects).toHaveLength(1);
      expect(adminTelemetry.projects[0].sceneCount).toBe(3);
      expect(adminTelemetry.projects[0].expectedTokenPrice).toBe(20);

      const multiMetrics = computeAggregateMetrics([adminTelemetry]);
      expect(multiMetrics.coldCurationCount).toBe(1);
      expect(multiMetrics.coldSceneCount).toBe(3);
      expect(multiMetrics.avgColdExpectedTokens).toBe(20);
      expect(multiMetrics.avgColdCurationCostUsd).toBeCloseTo(1.3634, 3);
      expect(multiMetrics.avgColdSceneCostUsd).toBeCloseTo(1.3634 / 3, 3);

      const { rerender, unmount } = render(
        <TelemetryOverviewCards aggregateMetrics={multiMetrics} isNormalUserView={false} />
      );
      expect(screen.getByText(/Avg Cold:/)).toBeInTheDocument();
      expect(screen.getByText(/~\$0\.45\/scene/)).toBeInTheDocument();
      expect(screen.getByText(/vs 20T \//)).toBeInTheDocument();
      expect(screen.getByText(/\$2\.60/)).toBeInTheDocument();
      expect(screen.getByText(/\/ cold scene/)).toBeInTheDocument();

      // Single-scene only cold run shows per-scene vs dynamic 5T (~$0.65)
      const singleSceneProjDoc = {
        id: 'proj-1scene',
        data: () => ({
          name: 'Radiohead',
          seedArtists: 'Radiohead',
          status: 'completed',
          generationType: 'Root Generation',
          tokensSpent: 5,
          scenes: JSON.stringify([
            { sceneId: 'scene-1', seedArtists: 'Radiohead', discoveryFilters: {}, graphData: { nodes: [{ id: 'scene-1::radiohead-gb' }], links: [] } },
          ]),
          apiUsage: {
            'gemini-3.1-pro-preview': { prompt: 20000, candidates: 21000, total: 41000 },
          },
          createdAt: { toMillis: () => 1762300000000 },
        }),
      };
      const singleTelemetry = calculateTelemetryForUser(
        'member@zcene.online',
        {},
        [singleSceneProjDoc],
        0,
        { tokenBalance: 45, lifetimeTokensPurchased: 50, lifetimeTokensSpent: 5 },
        'member-uid',
        []
      );
      const singleMetrics = computeAggregateMetrics([singleTelemetry]);
      expect(singleMetrics.coldSceneCount).toBe(1);
      expect(singleMetrics.avgColdExpectedTokens).toBe(5);

      rerender(<TelemetryOverviewCards aggregateMetrics={singleMetrics} isNormalUserView={false} />);
      const singleSceneSubtitle = screen.getByText(/Avg Cold Scene:/);
      expect(singleSceneSubtitle).toBeInTheDocument();
      expect(singleSceneSubtitle.textContent).toContain('vs 5T (~$0.65)');
      unmount();
    });

    it('prices bundled auto-bridge boards at 10T expectedTokenPrice while preserving coldSceneCount and historical 15T receipts', () => {
      const autoBridgeBoardDoc = {
        id: 'proj-3scene-bridge',
        data: () => ({
          name: 'Radiohead + Madball',
          seedArtists: 'Radiohead::Madball',
          status: 'completed',
          generationType: 'Root Generation',
          tokensSpent: 15,
          scenes: JSON.stringify([
            { sceneId: 'scene-1', seedArtists: 'Radiohead', discoveryFilters: {}, graphData: { nodes: [{ id: 'scene-1::radiohead-gb' }], links: [] } },
            { sceneId: 'scene-2', customName: 'Bridge Scene', title: 'Bridge Scene', name: 'Bridge Scene', seedArtists: 'Radiohead::Madball', discoveryFilters: {}, graphData: { nodes: [{ id: 'scene-2::radiohead-gb' }], links: [] } },
            { sceneId: 'scene-3', seedArtists: 'Madball', discoveryFilters: {}, graphData: { nodes: [{ id: 'scene-3::madball-us' }], links: [] } },
          ]),
          apiUsage: {
            'gemini-3.1-pro-preview': { prompt: 100000, candidates: 96514, total: 196514 },
          },
          createdAt: { toMillis: () => 1762300000000 },
        }),
      };

      const memberTelemetry = calculateTelemetryForUser(
        'member@zcene.online',
        {},
        [autoBridgeBoardDoc],
        0,
        { tokenBalance: 35, lifetimeTokensPurchased: 50, lifetimeTokensSpent: 15 },
        'member-uid',
        []
      );

      expect(memberTelemetry.projects).toHaveLength(1);
      expect(memberTelemetry.projects[0].sceneCount).toBe(3);
      expect(memberTelemetry.projects[0].expectedTokenPrice).toBe(10);
      expect(memberTelemetry.projects[0].tokensSpent).toBe(15);

      const bridgeMetrics = computeAggregateMetrics([memberTelemetry]);
      expect(bridgeMetrics.customerTokensSpent).toBe(15);
      expect(bridgeMetrics.coldSceneCount).toBe(3);
      expect(bridgeMetrics.avgColdExpectedTokens).toBe(10);
    });

    it('deduplicates legacy multi-scene receipt labels (active and archived) while preserving band names with & or ,', () => {
      expect(cleanReceiptSeedLabel('Radiohead & Radiohead, Madball & Madball')).toBe('Radiohead + Madball');
      expect(cleanReceiptSeedLabel('Radiohead + Madball')).toBe('Radiohead + Madball');
      expect(cleanReceiptSeedLabel('Simon & Garfunkel')).toBe('Simon & Garfunkel');
      expect(cleanReceiptSeedLabel('Earth, Wind & Fire')).toBe('Earth, Wind & Fire');
      expect(cleanReceiptSeedLabel('Snapcase & Quicksand')).toBe('Snapcase & Quicksand');

      const activeProjectDoc = {
        id: 'LMnEzDoeiCFX4azBM2z5',
        data: () => ({
          name: 'Radiohead + Madball',
          seedArtists: 'Radiohead::Madball',
          status: 'completed',
          generationType: 'Root Generation',
          tokensSpent: 0,
          scenes: JSON.stringify([
            { sceneId: 'scene-1', seedArtists: 'Radiohead', graphData: { nodes: [{ id: 'scene-1::radiohead-gb' }], links: [] } },
            { sceneId: 'scene-2', seedArtists: 'Radiohead::Madball', graphData: { nodes: [{ id: 'scene-2::madball-us' }], links: [] } },
            { sceneId: 'scene-3', seedArtists: 'Madball', graphData: { nodes: [{ id: 'scene-3::madball-us' }], links: [] } },
          ]),
          apiUsage: {
            'gemini-3.1-pro-preview': { prompt: 70140, candidates: 21614, total: 114264 },
          },
          createdAt: { toMillis: () => 1796337000000 },
        }),
      };

      const legacyActiveTxDoc = {
        id: 'tx-active-legacy',
        data: () => ({
          uid: 'admin-uid',
          type: 'spend_live_synthesis',
          delta: 0,
          balanceAfter: 0,
          projectId: 'LMnEzDoeiCFX4azBM2z5',
          seedArtist: 'Radiohead & Radiohead, Madball & Madball',
          description: 'Zcene Synthesis: Radiohead & Radiohead, Madball & Madball (Admin 0T Wallet Bypass)',
          costUsd: 1.3223,
          createdAt: { toMillis: () => 1796337000000 },
        }),
      };

      const legacyArchivedTxDoc = {
        id: 'tx-archived-legacy',
        data: () => ({
          uid: 'admin-uid',
          type: 'spend_live_synthesis',
          delta: 0,
          balanceAfter: 0,
          description: 'Zcene Synthesis: Radiohead & Radiohead, Madball & Madball (Admin 0T Wallet Bypass)',
          costUsd: 1.3223,
          createdAt: { toMillis: () => 1796336000000 },
        }),
      };

      const telemetry = calculateTelemetryForUser(
        ADMIN_EMAIL,
        {},
        [activeProjectDoc],
        0,
        { tokenBalance: 0, lifetimeTokensPurchased: 0, lifetimeTokensSpent: 0 },
        'admin-uid',
        [legacyActiveTxDoc, legacyArchivedTxDoc]
      );

      const rows = buildUnifiedActivityRows(telemetry);
      const activeRow = rows.find((r) => r.id === 'tx-active-legacy');
      const archivedRow = rows.find((r) => r.id === 'tx-archived-legacy');
      expect(activeRow?.title).toBe('Radiohead + Madball');
      expect(archivedRow?.title).toBe('Radiohead + Madball');
    });

    it('sums raw ttsSyntheses costUsd before rounding, separates customer vs admin TTS margin, and preserves cold curation averages', () => {
      const customerUser = {
        uid: 'u-tts-cust',
        email: 'listener@example.com',
        projectsCount: 1,
        actionTriggers: { createCount: 1, updateCount: 1 },
        artistSearches: { globalCount: 1, topSearches: [] },
        cacheEfficiency: { liveQueries: 1, cacheHits: 0 },
        deepCutsOpened: 0,
        exactCost: 0.40,
        hasExactCost: true,
        tokenBalance: 90,
        lifetimeTokensPurchased: 100,
        lifetimeTokensSpent: 10, // $1.30 earned
        projects: [
          {
            id: 'proj-tts-cold',
            seedArtist: 'Fugazi',
            generationType: 'Root Generation',
            userFacingScope: 'Single-Seed Zcene',
            tokensSpent: 10,
            hasRecordedTokens: true,
            cost: 0.40,
            curationOnlyCost: 0.40,
            isEstimate: false,
            createdAt: 1762300000000,
            status: 'active',
            sceneCount: 1,
            expectedTokenPrice: 10,
          },
        ],
      };

      // 100 tiny customer narrations @ $0.00004 each:
      // - Rounding each before summing to 4 decimals gives $0.0000 * 100 = $0.0000 (wrong!)
      // - Summing raw before roundUsd4 gives $0.0040 (exact!)
      const tinyCustomerTts = Array.from({ length: 100 }, (_, i) => ({
        id: `tts-c-${i}`,
        voiceId: 'en-US-Chirp3-HD-Charon',
        characterCount: 1,
        chunkCount: 1,
        byteLength: 100,
        costUsd: 0.00004,
        isAdmin: false,
        audioHashPrefix: `cust${i}`.padEnd(12, '0'),
        createdAtMs: 1762300000000 + i,
      }));
      const adminTts = {
        id: 'tts-a-1',
        voiceId: 'en-US-Chirp3-HD-Charon',
        characterCount: 1000,
        chunkCount: 1,
        byteLength: 45000,
        costUsd: 0.03,
        isAdmin: true,
        audioHashPrefix: 'admin0000000',
        createdAtMs: 1762300500000,
      };

      const metrics = computeAggregateMetrics([customerUser], [], [], [], [...tinyCustomerTts, adminTts]);
      expect(metrics.ttsSynthesesCount).toBe(101);
      expect(metrics.ttsTotalCharacters).toBe(1100);
      expect(metrics.customerTtsCostUsd).toBeCloseTo(0.004, 6);
      expect(metrics.adminTtsCostUsd).toBeCloseTo(0.03, 6);
      expect(metrics.ttsCostUsd).toBeCloseTo(0.034, 6);
      // Total platform cost = 0.4000 + 0.0340 = 0.4340
      expect(metrics.totalPlatformAiCostUsd).toBe(0.434);
      // Customer net profit excludes admin TTS: 1.30 - (0.40 + 0.004) = 0.896
      expect(metrics.customerNetProfitUsd).toBeCloseTo(0.896, 6);
      expect(metrics.customerGrossMarginPct).toBeCloseTo((0.896 / 1.30) * 100, 4);
      // Platform net profit includes all TTS: 1.30 - 0.434 = 0.866
      expect(metrics.platformNetProfitUsd).toBeCloseTo(0.866, 6);
      // Cold curation averages stay strictly Gemini-only
      expect(metrics.avgColdCurationCostUsd).toBeCloseTo(0.40, 6);
      expect(metrics.avgColdSceneCostUsd).toBeCloseTo(0.40, 6);
    });

    it('Pass 10.4 guardrail: lazy-loads StyleGuidePage, UsageAnalyticsPage, and HelpPage, splits Primitives.tsx from DesignSystem, deduplicates Google Fonts, and keeps zero em-dashes in Law 49-50 docs', () => {
      const appSrc = fs.readFileSync(path.resolve(__dirname, '../App.tsx'), 'utf-8');
      const graphPageSrc = fs.readFileSync(path.resolve(__dirname, '../components/GraphPage.tsx'), 'utf-8');
      const musicGraphSrc = fs.readFileSync(path.resolve(__dirname, '../components/MusicGraph.tsx'), 'utf-8');
      const detailsPanelSrc = fs.readFileSync(path.resolve(__dirname, '../components/DetailsPanel.tsx'), 'utf-8');
      const headerSrc = fs.readFileSync(path.resolve(__dirname, '../components/Header.tsx'), 'utf-8');
      const analyticsSrc = fs.readFileSync(path.resolve(__dirname, '../components/UsageAnalyticsPage.tsx'), 'utf-8');
      const helpSrc = fs.readFileSync(path.resolve(__dirname, '../components/HelpPage.tsx'), 'utf-8');
      const primitivesSrc = fs.readFileSync(path.resolve(__dirname, '../components/ui/Primitives.tsx'), 'utf-8');
      const indexHtml = fs.readFileSync(path.resolve(__dirname, '../index.html'), 'utf-8');
      const indexCss = fs.readFileSync(path.resolve(__dirname, '../index.css'), 'utf-8');
      const truthSrc = fs.readFileSync(path.resolve(__dirname, '../architecture_truth.md'), 'utf-8');

      // Lazy chunks + Suspense boundary
      expect(appSrc).toContain("const StyleGuidePage = React.lazy(() => import('./components/DesignSystem')");
      expect(appSrc).toContain("const UsageAnalyticsPage = React.lazy(() => import('./components/UsageAnalyticsPage')");
      expect(appSrc).toContain("const HelpPage = React.lazy(() => import('./components/HelpPage')");
      const suspenseIdx = appSrc.indexOf('<React.Suspense');
      const helpRenderIdx = appSrc.indexOf('<HelpPage');
      expect(suspenseIdx).toBeGreaterThan(-1);
      expect(helpRenderIdx).toBeGreaterThan(suspenseIdx);
      expect(graphPageSrc).not.toMatch(/import\s+HelpPage\s+from\s+['"]\.\/HelpPage['"]/);

      // App callers import shared primitives from ui/Primitives rather than DesignSystem
      expect(musicGraphSrc).toContain("from './ui/Primitives'");
      expect(graphPageSrc).toContain("from './ui/Primitives'");
      expect(detailsPanelSrc).toContain("from './ui/Primitives'");
      expect(headerSrc).toContain("from './ui/Primitives'");
      expect(analyticsSrc).toContain("from './ui/Primitives'");
      expect(helpSrc).toContain("from './ui/Primitives'");
      expect(primitivesSrc).not.toContain('UsageAnalyticsPage');
      expect(primitivesSrc).not.toContain('StyleGuidePage');

      // Deduplicated Google Fonts load (non-blocking link in index.html, no CSS @import)
      expect(indexCss).not.toContain("@import url('https://fonts.googleapis.com");
      expect(indexHtml).toContain('Poppins:wght@300;400;500;600;700');
      expect(indexHtml).toContain('JetBrains+Mono:wght@400;500');

      // Zero em-dashes from ### 49. to EOF in architecture_truth.md
      const law49Idx = truthSrc.indexOf('### 49.');
      expect(law49Idx).toBeGreaterThan(-1);
      expect(truthSrc.slice(law49Idx)).not.toContain('\u2014');
    });
  });
});
