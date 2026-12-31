import React from 'react';
import fs from 'fs';
import path from 'path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import {
  formatPrintDocumentTitle,
  usePrintDocument,
  SaveAsPdfButton,
  PrintMasthead,
} from '../components/ui/PrintSystem';
import { TermsPage } from '../components/TermsPage';
import { EnginePage } from '../components/EnginePage';
import HelpPage from '../components/HelpPage';
import { StyleGuidePage } from '../components/DesignSystem';
import { UsageAnalyticsPage } from '../components/UsageAnalyticsPage';
import { ADMIN_EMAIL, ADMIN_UID } from '../shared/tokenEconomy';
import { StackItem } from '../types';

const mockGetDocs = vi.fn();
const mockGetDoc = vi.fn();
const mockSetDoc = vi.fn();
const mockHttpsCallable = vi.fn();

vi.mock('firebase/functions', () => ({
  httpsCallable: (...args: any[]) => mockHttpsCallable(...args),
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
  getDocs: (...args: any[]) => mockGetDocs(...args),
  getDoc: (...args: any[]) => mockGetDoc(...args),
  setDoc: (...args: any[]) => mockSetDoc(...args),
  updateDoc: vi.fn(),
  serverTimestamp: vi.fn(() => ({ _methodName: 'serverTimestamp' })),
  query: vi.fn((ref) => ref),
  orderBy: vi.fn(),
  limit: vi.fn(),
  where: vi.fn(),
  Timestamp: {
    fromMillis: (ms: number) => ({ toMillis: () => ms, seconds: Math.floor(ms / 1000) }),
    now: () => ({ toMillis: () => Date.now(), seconds: Math.floor(Date.now() / 1000) }),
  },
}));

const basePageProps = (overrides: Record<string, any> = {}) => ({
  onNavigate: vi.fn(),
  onNavigateMenu: vi.fn(),
  isActive: true,
  user: { uid: 'u-member-1', email: 'member@zcene.online' } as any,
  onLogoClick: vi.fn(),
  isSmallScreen: false,
  stackCount: 2,
  isStackNew: false,
  onOpenStack: vi.fn(),
  onLogin: vi.fn(),
  onLogout: vi.fn(),
  onDeleteAccount: vi.fn(),
  isAdmin: false,
  isProfileOpen: false,
  setIsProfileOpen: vi.fn(),
  isDeleteAccountModalOpen: false,
  setIsDeleteAccountModalOpen: vi.fn(),
  isMenuOpen: false,
  setIsMenuOpen: vi.fn(),
  onRestartWalkthrough: vi.fn(),
  onClose: vi.fn(),
  tokenBalance: 50,
  profile: { tokenBalance: 50, lifetimeTokensPurchased: 100, lifetimeTokensSpent: 50 },
  onUpdateProfile: vi.fn(),
  onShowToast: vi.fn(),
  ...overrides,
});

function buildMockArchivedStack(count: number): StackItem[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `artist-${idx + 1}`,
    docId: `doc-artist-${idx + 1}`,
    displayName: `Archived Band ${idx + 1}`,
    type: 'artist',
    dateSaved: 1762000000000 + idx * 1000,
    archivedAt: 1762100000000 + idx * 1000,
    status: 'archived',
    discoveredVia: 'Test Scene',
  }));
}

function buildMockTransactions(count: number) {
  return Array.from({ length: count }, (_, idx) => ({
    id: `tx-${idx + 1}`,
    data: () => ({
      type: 'topup_simulated',
      amount: 10,
      balanceAfter: 100 + idx * 10,
      description: `Top-Up Batch ${idx + 1}`,
      createdAt: { toMillis: () => 1762000000000 + idx * 60000 },
    }),
  }));
}

describe('Shared Print System (V49.4): /engine, /design, /terms, /help, /analytics', () => {
  const originalTitle = document.title;
  const origMatchMedia = window.matchMedia;
  const origResizeObserver = global.ResizeObserver;
  let printSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    document.title = 'Zcene';
    document.documentElement.classList.remove('zcene-printing-doc');
    printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
    mockGetDocs.mockReset();
    mockGetDoc.mockReset();
    mockSetDoc.mockReset();
    mockHttpsCallable.mockReset();
    mockGetDocs.mockResolvedValue({ docs: [], forEach: () => {} });
    mockGetDoc.mockResolvedValue({ exists: () => false, data: () => ({}) });

    global.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as any;

    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
  });

  afterEach(() => {
    printSpy.mockRestore();
    document.title = originalTitle;
    document.documentElement.classList.remove('zcene-printing-doc');
    vi.useRealTimers();
    global.ResizeObserver = origResizeObserver;
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: origMatchMedia,
    });
  });

  it('formats OS-safe PDF filenames with single Zcene - prefix and zero em-dashes', () => {
    expect(formatPrintDocumentTitle('Engine V50.0')).toBe('Zcene - Engine V50.0');
    expect(formatPrintDocumentTitle('Zcene - Design System')).toBe('Zcene - Design System');
    expect(formatPrintDocumentTitle('Bad: /Name*With?Chars|')).toBe('Zcene - Bad Name With Chars');
    expect(formatPrintDocumentTitle('', 'Fallback')).toBe('Zcene - Fallback');
    expect(formatPrintDocumentTitle('   ', 'Terms of Service')).toBe('Zcene - Terms of Service');
  });

  it('renders SaveAsPdfButton with print:hidden, desktop label, and mobile compact icon styles, plus PrintMasthead with · separator', () => {
    const onClick = vi.fn();
    render(
      <>
        <PrintMasthead documentTitle="HELP GUIDE" subtitle="ALL SECTIONS" testId="test-masthead" />
        <SaveAsPdfButton onClick={onClick} testId="test-pdf-btn" />
      </>
    );

    const masthead = screen.getByTestId('test-masthead');
    expect(masthead.className).toContain('hidden');
    expect(masthead.className).toContain('print:flex');
    expect(masthead).toHaveTextContent('ZCENE · HELP GUIDE');
    expect(masthead).toHaveTextContent('ALL SECTIONS · zcene.online');
    expect(masthead.textContent).not.toContain('—');

    const btn = screen.getByTestId('test-pdf-btn');
    expect(btn.className).toContain('print:hidden');
    expect(btn).toHaveTextContent('Save as PDF');
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('keeps isPrinting active past 1500ms and restores title/state only on afterprint or matchMedia(print) exit', () => {
    vi.useFakeTimers();
    let mediaChangeListener: ((e: any) => void) | null = null;
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        addEventListener: (_event: string, cb: (e: any) => void) => {
          if (query === 'print') mediaChangeListener = cb;
        },
        removeEventListener: vi.fn(),
      })),
    });

    const Harness = () => {
      const { isPrinting, handlePrint } = usePrintDocument({
        title: 'Statement Test',
        flushStateBeforePrint: true,
      });
      return (
        <div>
          <span data-testid="printing-flag">{isPrinting ? 'true' : 'false'}</span>
          <SaveAsPdfButton onClick={handlePrint} testId="harness-print-btn" />
        </div>
      );
    };

    render(<Harness />);
    expect(screen.getByTestId('printing-flag')).toHaveTextContent('false');

    let titleDuringPrint = '';
    printSpy.mockImplementation(() => {
      titleDuringPrint = document.title;
    });

    fireEvent.click(screen.getByTestId('harness-print-btn'));
    expect(printSpy).toHaveBeenCalledTimes(1);
    expect(titleDuringPrint).toBe('Zcene - Statement Test');
    expect(screen.getByTestId('printing-flag')).toHaveTextContent('true');
    expect(document.documentElement.classList.contains('zcene-printing-doc')).toBe(true);

    // Must NOT reset after 1500ms while Print Preview may still be open
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.getByTestId('printing-flag')).toHaveTextContent('true');
    expect(document.title).toBe('Zcene - Statement Test');

    // Cleans up on afterprint
    act(() => {
      window.dispatchEvent(new Event('afterprint'));
    });
    expect(screen.getByTestId('printing-flag')).toHaveTextContent('false');
    expect(document.title).toBe('Zcene');
    expect(document.documentElement.classList.contains('zcene-printing-doc')).toBe(false);

    // Also enters and exits via matchMedia('print') change listener
    act(() => {
      mediaChangeListener?.({ matches: true });
    });
    expect(screen.getByTestId('printing-flag')).toHaveTextContent('true');
    expect(document.title).toBe('Zcene - Statement Test');

    act(() => {
      mediaChangeListener?.({ matches: false });
    });
    expect(screen.getByTestId('printing-flag')).toHaveTextContent('false');
    expect(document.title).toBe('Zcene');
  });

  it('defines shared print architecture rules in index.css, unlocks all 5 App.tsx route wrappers, and keeps zero em-dashes in PrintSystem.tsx', () => {
    const cssSrc = fs.readFileSync(path.resolve(__dirname, '../index.css'), 'utf-8');
    expect(cssSrc).toContain('.zcene-print-unlock');
    expect(cssSrc).toContain('.zcene-print-root');
    expect(cssSrc).toContain('.print-preserve-surface');
    expect(cssSrc).toContain('header:not(.print-keep-semantic)');
    expect(cssSrc).toContain('footer:not(.print-keep-semantic)');
    expect(cssSrc).toContain('nav:not(.print-keep-semantic)');
    expect(cssSrc).toContain('display: table-header-group !important;');
    expect(cssSrc).toContain('break-inside: avoid !important;');
    // Existing Zine print selectors stay intact
    expect(cssSrc).toContain('.zine-print-unlock');
    expect(cssSrc).toContain('.zine-print-root');
    expect(cssSrc).toContain('.zine-print-gravity-dot-lineage');

    const appSrc = fs.readFileSync(path.resolve(__dirname, '../App.tsx'), 'utf-8');
    const routeBlocks = appSrc.match(/currentView === View\.(Help|Engine|StyleGuide|Analytics|Terms)(?: && isAdmin)? && \(\s*<div className="absolute inset-0 zcene-print-unlock">/g) || [];
    expect(routeBlocks.length).toBe(5);
    expect(appSrc).toContain('z-[10000] flex justify-center px-4 pointer-events-none print:hidden');

    const printSystemSrc = fs.readFileSync(path.resolve(__dirname, '../components/ui/PrintSystem.tsx'), 'utf-8');
    expect(printSystemSrc).not.toContain('—');
  });

  it('wires /terms with print-keep-semantic hero header, masthead, and Zcene - Terms of Service print title', () => {
    render(<TermsPage {...basePageProps()} />);
    expect(screen.getByTestId('terms-print-masthead')).toHaveTextContent('ZCENE · TERMS OF SERVICE');
    const heroHeader = screen.getByRole('heading', { name: /Terms of Service & Privacy/i }).closest('header');
    expect(heroHeader?.className).toContain('print-keep-semantic');

    let capturedTitle = '';
    printSpy.mockImplementation(() => {
      capturedTitle = document.title;
    });
    fireEvent.click(screen.getByTestId('terms-save-pdf-btn'));
    expect(capturedTitle).toBe('Zcene - Terms of Service');
    window.dispatchEvent(new Event('afterprint'));
  });

  it('wires /engine with collapsed RunbookAccordion kept in print DOM, single-column portrait reflow, and Zcene - Engine V50.0 title', () => {
    const { container } = render(<EnginePage {...basePageProps({ isAdmin: true })} />);
    expect(screen.getByTestId('engine-print-masthead')).toHaveTextContent('ZCENE · ENGINE V50.0');

    // Collapse RunbookAccordion and confirm body stays mounted with hidden print:block
    const runbookToggle = screen.getByRole('button', { name: /V50\.0 Full-Stack Regression Runbook/i });
    fireEvent.click(runbookToggle);
    const runbookBody = screen.getByTestId('engine-runbook-body');
    expect(runbookBody.className).toContain('hidden');
    expect(runbookBody.className).toContain('print:block');

    // Portrait single-column reflow on 3-column pipeline, 3-Tier Matrix, and Rules Ledger
    const singleColGrids = container.querySelectorAll('.print\\:grid-cols-1');
    expect(singleColGrids.length).toBeGreaterThanOrEqual(3);

    // Genre Coverage & Live Smoke Matrix inside #runbooks
    const runbooksSection = container.querySelector('#runbooks');
    const matrix = screen.getByTestId('engine-genre-coverage-matrix');
    expect(runbooksSection?.contains(matrix)).toBe(true);
    expect(matrix.textContent).toContain('npm run test:live-itunes');
    expect(matrix.textContent).toContain('19 Families + Bouncer');
    expect(matrix.textContent).toContain('Fail-Closed Bouncer');
    expect(matrix.textContent).toContain('Singer / Songwriter');
    expect(matrix.textContent).toContain('New Age & Ambient');
    expect(matrix.textContent).not.toContain('\u2014');

    const matrixTableWrap = screen.getByTestId('engine-genre-coverage-table');
    expect(matrixTableWrap.className).toContain('print:block');
    const matrixMobile = screen.getByTestId('engine-genre-coverage-mobile');
    expect(matrixMobile.className).toContain('print:hidden');
    const filterInput = screen.getByTestId('engine-genre-filter-input');
    expect(filterInput.parentElement?.className).toContain('print:hidden');

    // Interactive client-side filter works cleanly on desktop table & mobile list
    fireEvent.change(filterInput, { target: { value: 'Angerfist' } });
    expect(matrixTableWrap.textContent).toContain('Electronic & Dance');
    expect(matrixTableWrap.textContent).not.toContain('Miles Davis');
    fireEvent.change(filterInput, { target: { value: '' } });

    let capturedTitle = '';
    printSpy.mockImplementation(() => {
      capturedTitle = document.title;
    });
    fireEvent.click(screen.getByTestId('engine-save-pdf-btn'));
    expect(capturedTitle).toBe('Zcene - Engine V50.0');
    window.dispatchEvent(new Event('afterprint'));
  });

  it('wires /help with print-preserve-surface UI mockups, masthead, and Zcene - Help title', () => {
    const { container } = render(<HelpPage {...basePageProps()} />);
    expect(screen.getByTestId('help-print-masthead')).toHaveTextContent('ZCENE · HELP GUIDE');
    expect(container.querySelectorAll('.print-preserve-surface').length).toBeGreaterThanOrEqual(6);

    // What Zcene Can Do callout (exact approved copy, print-safe without dark specimen preserve)
    const whatBox = screen.getByTestId('help-what-zcene-can-do');
    expect(whatBox.className).toContain('zcene-print-keep');
    expect(whatBox.className).not.toContain('print-preserve-surface');
    expect(whatBox.textContent).toContain(
      'Zcene is built around real scenes, established releases, and cultural lineage. Before a board comes together, every artist you add is checked against music history and live catalog records so your Connections, Deep Cuts, and Zines stay grounded in real music rather than guesswork.'
    );
    expect(whatBox.textContent).toContain(
      'Because Zcene relies on established catalogs, brand-new acts, hyper-local bands, and artists with very small or unindexed releases may not be ready to explore just yet. If an artist does not go through, try a closely linked peer, label mate, or scene pioneer to open up the exact same territory.'
    );
    expect(whatBox.textContent).toContain(
      'Across that archive, Zcene spans hundreds of thousands of established artists, hundreds of genres and micro-scenes, and decades of global recorded music. Blend up to 5 scenes on a single board to build customized Connections and personalized, shareable digital Zines.'
    );
    expect(whatBox.textContent).not.toContain('\u2014');

    // Troubleshooting pointer card ("When an Artist Isn't Accepted")
    const tsCard = screen.getByTestId('help-troubleshooting-verification');
    expect(tsCard.className).toContain('zcene-print-keep');
    expect(tsCard.textContent).toContain("When an Artist Isn't Accepted");
    expect(tsCard.textContent).toContain('What Zcene can do');
    expect(tsCard.textContent).not.toContain('\u2014');

    // Section 1 promotion: DOM order, initial sidebar aria-current, and Troubleshooting jump scroll-spy
    const whatSection = container.querySelector('#what-zcene-can-do');
    const chooseSection = container.querySelector('#choose-artists');
    expect(whatSection).not.toBeNull();
    expect(chooseSection).not.toBeNull();
    expect(whatSection!.compareDocumentPosition(chooseSection!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const firstNavLink = container.querySelector('[data-docs-nav-id="what-zcene-can-do"]');
    expect(firstNavLink).not.toBeNull();
    expect(firstNavLink?.textContent).toContain('What Zcene can do');
    expect(firstNavLink?.getAttribute('aria-current')).toBe('location');
    const allDesktopNavLinks = container.querySelectorAll('nav a[data-docs-nav-id]');
    expect(allDesktopNavLinks[0]?.getAttribute('data-docs-nav-id')).toBe('what-zcene-can-do');

    const scrollContainer = whatSection!.closest('.overflow-y-auto') as HTMLElement | null;
    const scrollToSpy = vi.fn();
    if (scrollContainer) {
      scrollContainer.scrollTo = scrollToSpy;
    }
    // Switch active section away first, then verify jump link restores aria-current="location" and calls scrollTo
    const chooseNavLink = container.querySelector('[data-docs-nav-id="choose-artists"]') as HTMLElement;
    fireEvent.click(chooseNavLink);
    expect(chooseNavLink.getAttribute('aria-current')).toBe('location');
    scrollToSpy.mockClear();

    const jumpBtn = tsCard.querySelector('button') as HTMLElement;
    expect(jumpBtn?.textContent).toBe('What Zcene can do');
    fireEvent.click(jumpBtn);
    if (scrollContainer) {
      expect(scrollToSpy).toHaveBeenCalled();
    }
    expect(firstNavLink?.getAttribute('aria-current')).toBe('location');

    let capturedTitle = '';
    printSpy.mockImplementation(() => {
      capturedTitle = document.title;
    });
    fireEvent.click(screen.getByTestId('help-save-pdf-btn'));
    expect(capturedTitle).toBe('Zcene - Help');
    window.dispatchEvent(new Event('afterprint'));
  });

  it('wires /design with preserved dark specimens, SaveAsPdfButton docs (zero em-dashes), and Zcene - Design System title', () => {
    const { container } = render(<StyleGuidePage {...basePageProps({ isAdmin: true })} />);
    expect(screen.getByTestId('design-print-masthead')).toHaveTextContent('ZCENE · DESIGN SYSTEM');
    expect(container.querySelectorAll('.print-preserve-surface').length).toBeGreaterThanOrEqual(20);

    const savePdfSpec = screen.getByTestId('design-system-save-pdf-spec');
    expect(savePdfSpec.textContent).not.toContain('—');
    const printContract = screen.getByTestId('design-system-print-contract');
    expect(printContract.textContent).not.toContain('—');
    const alertsSection = screen.getByTestId('design-system-alerts-callouts');
    expect(alertsSection.textContent).not.toContain('\u2014');
    expect(alertsSection.querySelectorAll('.print-preserve-surface').length).toBeGreaterThanOrEqual(1);

    let capturedTitle = '';
    printSpy.mockImplementation(() => {
      capturedTitle = document.title;
    });
    fireEvent.click(screen.getByTestId('design-save-pdf-btn'));
    expect(capturedTitle).toBe('Zcene - Design System');
    window.dispatchEvent(new Event('afterprint'));
  });

  it('wires /analytics User view (Option A placement, unpaginated print rows, forced desktop table on print, dynamic filenames)', async () => {
    const txDocs = buildMockTransactions(15);
    const archivedItems = buildMockArchivedStack(25);
    mockGetDocs.mockImplementation((ref: any) => {
      if (ref?.path?.includes('tokenTransactions')) {
        return Promise.resolve({
          docs: txDocs,
          forEach: (cb: any) => txDocs.forEach(cb),
        });
      }
      return Promise.resolve({ docs: [], forEach: () => {} });
    });

    const { unmount } = render(
      <UsageAnalyticsPage
        {...basePageProps({
          isSmallScreen: true,
          archivedStack: archivedItems,
        })}
      />
    );

    // Wait for activity rows to load (paginated at 10 initially)
    await waitFor(() => {
      expect(screen.getByText('Top-Up Batch 15')).toBeInTheDocument();
    });
    expect(screen.getByTestId('activity-show-more-btn')).toBeInTheDocument();
    expect(screen.queryByText('Top-Up Batch 1')).not.toBeInTheDocument();
    // On small screen before print, mobile list renders
    expect(screen.getByTestId('token-activity-mobile-list').className).toContain('print:hidden');
    // Option A: strictly one Save as PDF button
    expect(screen.getAllByTestId('analytics-save-pdf-btn')).toHaveLength(1);
    expect(screen.getByTestId('analytics-topup-btn').className).toContain('print:hidden');

    let capturedTitle = '';
    printSpy.mockImplementation(() => {
      capturedTitle = document.title;
    });

    fireEvent.click(screen.getByTestId('analytics-save-pdf-btn'));
    expect(capturedTitle).toBe('Zcene - Discovery Ledger - Token Activity');
    // Print forces desktop table with repeating thead AND renders all 15 rows!
    expect(screen.getByTestId('token-activity-desktop-table').className).toContain('print:block');
    expect(screen.getByText('Top-Up Batch 1')).toBeInTheDocument();
    expect(screen.queryByTestId('activity-show-more-btn')).not.toBeInTheDocument();

    act(() => {
      window.dispatchEvent(new Event('afterprint'));
    });

    // Switch to Stack Archive tab: same anchored button, exports all 25 rows + hides Actions column
    fireEvent.click(screen.getByTestId('ledger-tab-stack-archive'));
    expect(screen.getAllByTestId('analytics-save-pdf-btn')).toHaveLength(1);
    expect(screen.getByTestId('archive-show-more-btn')).toBeInTheDocument();
    expect(screen.queryByText('Archived Band 1')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('analytics-save-pdf-btn'));
    expect(capturedTitle).toBe('Zcene - Discovery Ledger - Stack Archive');
    expect(screen.getByTestId('stack-archive-desktop-table').className).toContain('print:block');
    expect(screen.getByText('Archived Band 1')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Actions' }).className).toContain('print:hidden');

    act(() => {
      window.dispatchEvent(new Event('afterprint'));
    });
    unmount();
  });

  it('wires /analytics Admin view & single-user drilldown with strictly ONE button (Option A) and inspected email in PDF filename', async () => {
    const customerEmail = 'fan@example.com';
    mockGetDocs.mockImplementation((ref: any) => {
      if (ref?.path === 'users') {
        return Promise.resolve({
          docs: [
            {
              id: ADMIN_UID,
              data: () => ({ email: ADMIN_EMAIL, tokenBalance: 999, lifetimeTokensPurchased: 0, lifetimeTokensSpent: 0 }),
            },
            {
              id: 'u-fan-1',
              data: () => ({ email: customerEmail, tokenBalance: 40, lifetimeTokensPurchased: 100, lifetimeTokensSpent: 60 }),
            },
          ],
          forEach: () => {},
        });
      }
      return Promise.resolve({ docs: [], forEach: () => {} });
    });

    render(
      <UsageAnalyticsPage
        {...basePageProps({
          user: { uid: ADMIN_UID, email: ADMIN_EMAIL },
          isAdmin: true,
        })}
      />
    );

    expect(await screen.findByText(customerEmail)).toBeInTheDocument();
    expect(screen.getAllByTestId('analytics-save-pdf-btn')).toHaveLength(1);
    expect(screen.getByTestId('admin-token-grant-card').className).toContain('print:hidden');
    expect(screen.getByTestId('analytics-print-masthead')).toHaveTextContent('ZCENE · DISCOVERY LEDGER');

    let capturedTitle = '';
    printSpy.mockImplementation(() => {
      capturedTitle = document.title;
    });

    fireEvent.click(screen.getByTestId('analytics-save-pdf-btn'));
    expect(capturedTitle).toBe('Zcene - Discovery Ledger - Admin');
    act(() => {
      window.dispatchEvent(new Event('afterprint'));
    });

    // Enter single-user drilldown via Inspect Wallet
    const inspectBtns = screen.getAllByRole('button', { name: /Inspect Wallet/i });
    const fanInspectBtn = inspectBtns.find((btn) =>
      btn.closest('tr')?.textContent?.includes(customerEmail) ||
      btn.getAttribute('title')?.includes(customerEmail)
    );
    expect(fanInspectBtn).toBeDefined();
    fireEvent.click(fanInspectBtn!);

    expect(await screen.findByTestId('ledger-tab-stack-archive')).toBeInTheDocument();
    // Option A: still strictly ONE Save as PDF button (moved to tab switcher row, NOT duplicated beside AdminViewToggle)
    expect(screen.getAllByTestId('analytics-save-pdf-btn')).toHaveLength(1);

    fireEvent.click(screen.getByTestId('analytics-save-pdf-btn'));
    expect(capturedTitle).toBe(`Zcene - Discovery Ledger - ${customerEmail} - Token Activity`);
    act(() => {
      window.dispatchEvent(new Event('afterprint'));
    });
  });
});
