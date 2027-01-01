import React from 'react';
import fs from 'fs';
import path from 'path';
import { render, screen, fireEvent, act } from '@testing-library/react';
import '@testing-library/jest-dom';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  READY_CHIME_STORAGE_KEY,
  READY_DOCUMENT_TITLE,
  DEFAULT_FAVICON_HREF,
  READY_FAVICON_HREF,
  getReadyChimeEnabled,
  setReadyChimeEnabled,
  subscribeReadyChimePreference,
  unlockAudioContext,
  installAudioContextGestureUnlocker,
  playReadyChime,
  setReadyFavicon,
  restoreDefaultFavicon,
  isReadyFaviconActive,
  resolveNotificationDocumentTitle,
  formatReadyToastMessage,
  shouldTriggerReadyNotification,
  __resetCurationNotifierForTests,
} from '../utils/curationNotifier';
import { BRAND_DOCUMENT_TITLE, resolveDocumentTitle, Toast, resolveProjectFailureModalState, shouldHoldEmptyCompletedProjectLoader } from '../App';
import { View } from '../types';
import Header from '../components/Header';
import { AccountModal } from '../components/AccountModal';
import { TokenConfirmationDialog, ConsolidatedValidationModal, PreFlightSeed, CurationFailureModal } from '../components/SharedModals';

describe('V49.1: Permission-Free "Your Zcene is Ready" Signals & Phase 0 Doc Sync', () => {
  beforeEach(() => {
    __resetCurationNotifierForTests();
    localStorage.clear();
    document.title = BRAND_DOCUMENT_TITLE;
    document.head.querySelectorAll('link[rel="icon"]').forEach((el) => el.remove());
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    __resetCurationNotifierForTests();
    document.title = BRAND_DOCUMENT_TITLE;
  });

  it('1. persists ready chime preference in localStorage (default ON) and broadcasts updates', () => {
    expect(getReadyChimeEnabled()).toBe(true);

    const listener = vi.fn();
    const unsub = subscribeReadyChimePreference(listener);

    setReadyChimeEnabled(false);
    expect(localStorage.getItem(READY_CHIME_STORAGE_KEY)).toBe('false');
    expect(getReadyChimeEnabled()).toBe(false);
    expect(listener).toHaveBeenCalledWith(false);

    setReadyChimeEnabled(true);
    expect(localStorage.getItem(READY_CHIME_STORAGE_KEY)).toBe('true');
    expect(getReadyChimeEnabled()).toBe(true);
    expect(listener).toHaveBeenCalledWith(true);

    unsub();
  });

  it('2. unlocks AudioContext synchronously and plays two-note chime with wake-up lookahead & async resume', async () => {
    // Missing AudioContext fails silently when Audio global is also unavailable
    vi.stubGlobal('Audio', undefined);
    expect(unlockAudioContext()).toBe(false);
    expect(playReadyChime()).toBe(false);
    vi.unstubAllGlobals();

    const startMock = vi.fn();
    const stopMock = vi.fn();
    const connectMock = vi.fn();
    let mockState: 'suspended' | 'running' | 'closed' = 'suspended';
    let mockTime = 1.5;
    const resumeMock = vi.fn().mockImplementation(async () => {
      mockState = 'running';
      mockTime = 3.2;
    });
    const setValueAtTimeMock = vi.fn();
    const linearRampMock = vi.fn();
    const expRampMock = vi.fn();

    class MockAudioContext {
      get state() {
        return mockState;
      }
      get currentTime() {
        return mockTime;
      }
      destination = {};
      resume = resumeMock;
      createBuffer = vi.fn(() => ({}));
      createBufferSource = vi.fn(() => ({
        buffer: null,
        connect: connectMock,
        start: startMock,
      }));
      createOscillator = vi.fn(() => ({
        type: 'sine',
        frequency: { setValueAtTime: setValueAtTimeMock },
        connect: connectMock,
        start: startMock,
        stop: stopMock,
      }));
      createGain = vi.fn(() => ({
        gain: {
          setValueAtTime: setValueAtTimeMock,
          linearRampToValueAtTime: linearRampMock,
          exponentialRampToValueAtTime: expRampMock,
        },
        connect: connectMock,
      }));
    }

    vi.stubGlobal('AudioContext', MockAudioContext);

    expect(unlockAudioContext()).toBe(true);
    expect(resumeMock).toHaveBeenCalledTimes(1);
    expect(startMock).toHaveBeenCalledWith(0);

    // Let unlockAudioContext's resume settle into running state
    await Promise.resolve();
    expect(mockState).toBe('running');

    // Chime disabled -> skips audio scheduling
    setReadyChimeEnabled(false);
    expect(playReadyChime()).toBe(false);

    // Chime enabled while running -> schedules two-note C5/E5 chime synchronously with +0.05s lookahead & 0.22 gain
    mockTime = 1.5;
    setReadyChimeEnabled(true);
    expect(playReadyChime()).toBe(true);
    expect(setValueAtTimeMock).toHaveBeenCalledWith(523.25, expect.closeTo(1.55, 5));
    expect(setValueAtTimeMock).toHaveBeenCalledWith(659.25, expect.closeTo(1.71, 5));
    expect(linearRampMock).toHaveBeenCalledWith(0.22, expect.closeTo(1.57, 5));
    expect(linearRampMock).toHaveBeenCalledWith(0.22, expect.closeTo(1.73, 5));
    expect(stopMock).toHaveBeenCalledTimes(2);

    // Suspended context after idle -> awaits resume() before reading fresh currentTime (3.2 + 0.05 = 3.25)
    mockState = 'suspended';
    mockTime = 1.0;
    setValueAtTimeMock.mockClear();
    expect(playReadyChime()).toBe(true);
    expect(setValueAtTimeMock).not.toHaveBeenCalled();
    await act(async () => {
      await Promise.resolve();
    });
    expect(setValueAtTimeMock).toHaveBeenCalledWith(523.25, expect.closeTo(3.25, 5));
    expect(setValueAtTimeMock).toHaveBeenCalledWith(659.25, expect.closeTo(3.41, 5));
  });

  it('3. swaps inline SVG favicon to emerald-badged variant and restores exact original href', () => {
    const link = document.createElement('link');
    link.rel = 'icon';
    link.href = DEFAULT_FAVICON_HREF;
    document.head.appendChild(link);

    expect(isReadyFaviconActive()).toBe(false);
    expect(setReadyFavicon()).toBe(true);
    expect(isReadyFaviconActive()).toBe(true);
    expect(link.getAttribute('href')).toBe(READY_FAVICON_HREF);
    expect(READY_FAVICON_HREF).toContain('%2310b981');

    restoreDefaultFavicon();
    expect(isReadyFaviconActive()).toBe(false);
    expect(link.getAttribute('href')).toBe(DEFAULT_FAVICON_HREF);
  });

  it('4. preserves 3-arg resolveDocumentTitle parity and resets background ready title/favicon on visibilitychange & focus', () => {
    expect(resolveDocumentTitle(View.Graph, true, 'Radiohead')).toBe('Radiohead - Zcene');
    expect(resolveDocumentTitle(View.Dashboard, false, 'Radiohead')).toBe(BRAND_DOCUMENT_TITLE);

    expect(resolveNotificationDocumentTitle('Radiohead - Zcene', true)).toBe(READY_DOCUMENT_TITLE);
    expect(resolveNotificationDocumentTitle('Radiohead - Zcene', false)).toBe('Radiohead - Zcene');
    expect(READY_DOCUMENT_TITLE).not.toContain('—');
    expect(READY_DOCUMENT_TITLE.toLowerCase()).not.toContain('cooked');

    const link = document.createElement('link');
    link.rel = 'icon';
    link.href = DEFAULT_FAVICON_HREF;
    document.head.appendChild(link);

    let hiddenState = true;
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      get: () => hiddenState,
    });

    const TitleVisibilityHarness: React.FC = () => {
      const [hasUnread, setHasUnread] = React.useState(true);
      React.useEffect(() => {
        if (hasUnread) setReadyFavicon();
      }, [hasUnread]);
      React.useEffect(() => {
        document.title = resolveNotificationDocumentTitle('Radiohead - Zcene', hasUnread);
      }, [hasUnread]);
      React.useEffect(() => {
        const clearOnReturn = () => {
          if (!document.hidden && hasUnread) {
            setHasUnread(false);
            restoreDefaultFavicon();
          }
        };
        document.addEventListener('visibilitychange', clearOnReturn);
        window.addEventListener('focus', clearOnReturn);
        return () => {
          document.removeEventListener('visibilitychange', clearOnReturn);
          window.removeEventListener('focus', clearOnReturn);
        };
      }, [hasUnread]);
      return null;
    };

    render(<TitleVisibilityHarness />);
    expect(document.title).toBe(READY_DOCUMENT_TITLE);
    expect(link.getAttribute('href')).toBe(READY_FAVICON_HREF);

    act(() => {
      hiddenState = false;
      document.dispatchEvent(new Event('visibilitychange'));
    });

    expect(document.title).toBe('Radiohead - Zcene');
    expect(link.getAttribute('href')).toBe(DEFAULT_FAVICON_HREF);
  });

  it('5. suppresses notifications on partialError and 3s synchronous Direct Hits while allowing clean background curations', () => {
    expect(
      shouldTriggerReadyNotification({
        isBackgroundJob: true,
        hasPartialError: false,
        expectedSpeed: 'deep',
      })
    ).toBe(true);

    expect(
      shouldTriggerReadyNotification({
        isBackgroundJob: true,
        hasPartialError: true,
        expectedSpeed: 'deep',
      })
    ).toBe(false);

    expect(
      shouldTriggerReadyNotification({
        isBackgroundJob: false,
        hasPartialError: false,
        expectedSpeed: 'instant',
      })
    ).toBe(false);

    expect(
      shouldTriggerReadyNotification({
        isBackgroundJob: false,
        hasPartialError: false,
        expectedSpeed: 'partial',
      })
    ).toBe(true);

    // App.tsx explicitly guards completion observers on !data.partialError
    const appSrc = fs.readFileSync(path.resolve(__dirname, '../App.tsx'), 'utf-8');
    expect(appSrc).toContain('!data.partialError');
    expect(appSrc).not.toContain('Notification.requestPermission');
    expect(appSrc).not.toContain('new Notification(');
    const notifierSrc = fs.readFileSync(path.resolve(__dirname, '../utils/curationNotifier.ts'), 'utf-8');
    expect(notifierSrc).not.toContain('Notification.requestPermission');
    expect(notifierSrc).not.toContain('new Notification(');
  });

  it('6. formats cross-view ready toast cleanly without em-dashes and triggers Open navigation CTA', () => {
    expect(formatReadyToastMessage('Radiohead + Madball')).toBe('Your Zcene is ready: Radiohead + Madball');
    expect(formatReadyToastMessage('Untitled Zcene')).toBe('Your Zcene is ready');
    expect(formatReadyToastMessage('')).toBe('Your Zcene is ready');
    expect(formatReadyToastMessage('Fugazi')).not.toContain('—');

    const onOpen = vi.fn();
    const onClose = vi.fn();
    render(
      <Toast
        message={formatReadyToastMessage('Fugazi')}
        action={{ label: 'Open', onClick: onOpen }}
        onClose={onClose}
      />
    );

    expect(screen.getByText('Your Zcene is ready: Fugazi')).toBeInTheDocument();
    const toastBanner = screen.getByTestId('toast-banner');
    const toastOuter = toastBanner.parentElement;
    const toastMessage = screen.getByTestId('toast-message');
    const closeBtn = screen.getByTestId('toast-close-btn');
    expect(toastOuter).not.toBeNull();
    expect(toastOuter!.className).toContain('fixed');
    expect(toastOuter!.className).toContain('top-4');
    expect(toastOuter!.className).toContain('inset-x-0');
    expect(toastOuter!.className).toContain('z-[10000]');
    expect(toastOuter!.className).toContain('flex');
    expect(toastOuter!.className).toContain('justify-center');
    expect(toastOuter!.className).toContain('px-4');
    expect(toastOuter!.className).toContain('pointer-events-none');
    expect(toastOuter!.className).not.toContain('left-1/2');
    expect(toastOuter!.className).not.toContain('-translate-x-1/2');

    expect(toastBanner.className).toContain('w-fit');
    expect(toastBanner.className).toContain('max-w-full');
    expect(toastBanner.className).toContain('sm:max-w-[560px]');
    expect(toastBanner.className).toContain('pointer-events-auto');
    expect(toastBanner.className).not.toContain('max-w-sm');
    expect(toastBanner.className).toContain('px-4');
    expect(toastBanner.className).toContain('py-3');
    expect(toastBanner.className).toContain('gap-3');
    expect(toastBanner.firstElementChild).toBe(toastMessage);
    expect(toastBanner.querySelectorAll('svg')).toHaveLength(1);
    expect(closeBtn.querySelector('svg')).not.toBeNull();
    expect(toastMessage.className).toContain('flex-1');
    expect(toastMessage.className).toContain('min-w-0');
    expect(toastMessage.className).toContain('leading-snug');
    expect(toastMessage.className).toContain('line-clamp-2');
    expect(closeBtn.className).toContain('w-5');
    expect(closeBtn.className).toContain('h-5');
    expect(closeBtn.className).toContain('shrink-0');

    const openBtn = screen.getByTestId('toast-action-btn');
    expect(openBtn).toHaveTextContent('Open');
    expect(openBtn.className).toContain('shrink-0');
    fireEvent.click(openBtn);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);

    const dsSrc = fs.readFileSync(path.resolve(__dirname, '../components/DesignSystem.tsx'), 'utf-8');
    const toastsStart = dsSrc.indexOf('<section id="toasts">');
    const toastsEnd = dsSrc.indexOf('</section>', toastsStart);
    const toastsSection = dsSrc.slice(toastsStart, toastsEnd);
    expect(toastsSection).toContain('inset-x-0');
    expect(toastsSection).toContain('w-fit max-w-full sm:max-w-[560px]');
    expect(toastsSection).not.toContain('check_circle');
    expect(toastsSection).not.toContain('—');
  });

  it('7. renders single-line Ready Chime switch in AccountModal, syncs with localStorage, and previews chime only on OFF -> ON without stopping audio', async () => {
    const oscStartMock = vi.fn();
    const oscStopMock = vi.fn();
    class PreviewAudioContext {
      state = 'running';
      currentTime = 0;
      destination = {};
      resume = vi.fn().mockResolvedValue(undefined);
      createBuffer = vi.fn(() => ({}));
      createBufferSource = vi.fn(() => ({
        buffer: null,
        connect: vi.fn(),
        start: vi.fn(),
      }));
      createOscillator = vi.fn(() => ({
        type: 'sine',
        frequency: { setValueAtTime: vi.fn() },
        connect: vi.fn(),
        start: oscStartMock,
        stop: oscStopMock,
      }));
      createGain = vi.fn(() => ({
        gain: {
          setValueAtTime: vi.fn(),
          linearRampToValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: vi.fn(),
      }));
    }
    vi.stubGlobal('AudioContext', PreviewAudioContext);

    render(
      <AccountModal
        isOpen={true}
        onClose={vi.fn()}
        user={{ uid: 'u-1', email: 'fan@zcene.online' } as any}
        profile={{}}
        isAdmin={false}
        tokenBalance={50}
        activeProjectsCount={2}
        trashedProjectsCount={0}
        stackCount={1}
        markersCount={0}
        libraryCount={0}
        onOpenLedger={vi.fn()}
        onRestartWalkthrough={vi.fn()}
        onRequestDeleteAccount={vi.fn()}
      />
    );

    const toggle = screen.getByTestId('account-ready-chime-toggle');
    const badge = screen.getByTestId('account-ready-chime-badge');
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(toggle.className).toContain('whitespace-nowrap');
    expect(badge).toHaveTextContent('On');
    expect(badge.className).toContain('whitespace-nowrap');
    expect(badge.className).toContain('shrink-0');

    // ON -> OFF stays silent
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(badge).toHaveTextContent('Off');
    expect(getReadyChimeEnabled()).toBe(false);
    expect(oscStartMock).not.toHaveBeenCalled();

    // OFF -> ON previews the two-note chime immediately without interrupting audio preview
    const stopAudioSpy = vi.fn();
    window.addEventListener('zcene:stop-audio', stopAudioSpy);
    try {
      await act(async () => {
        fireEvent.click(toggle);
      });
      expect(toggle).toHaveAttribute('aria-checked', 'true');
      expect(badge).toHaveTextContent('On');
      expect(getReadyChimeEnabled()).toBe(true);
      expect(oscStartMock).toHaveBeenCalledTimes(2);
      expect(stopAudioSpy).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener('zcene:stop-audio', stopAudioSpy);
    }
  });

  it('8. unlocks AudioContext synchronously on Confirm and Confirm & Generate clicks', async () => {
    const startMock = vi.fn();
    const resumeMock = vi.fn().mockResolvedValue(undefined);
    class GestureAudioContext {
      state = 'suspended';
      destination = {};
      resume = resumeMock;
      createBuffer = vi.fn(() => ({}));
      createBufferSource = vi.fn(() => ({
        buffer: null,
        connect: vi.fn(),
        start: startMock,
      }));
    }
    vi.stubGlobal('AudioContext', GestureAudioContext);

    const onTokenConfirm = vi.fn();
    const { unmount } = render(
      <TokenConfirmationDialog
        isOpen={true}
        onClose={vi.fn()}
        onConfirm={onTokenConfirm}
        type="live_synthesis"
        cachedArtists={[]}
        missingArtists={['Fugazi']}
        tokenCost={5}
        tokenBalance={50}
        isAdmin={false}
      />
    );
    await act(async () => {
      fireEvent.click(screen.getByTestId('token-authorize-button'));
    });
    expect(onTokenConfirm).toHaveBeenCalledTimes(1);
    expect(startMock).toHaveBeenCalledTimes(1);
    unmount();

    __resetCurationNotifierForTests();
    const seeds: PreFlightSeed[] = [
      {
        id: 'fugazi-us',
        query: 'Fugazi',
        predictedOrigin: 'Washington, D.C., United States',
        isKnownCacheHit: false,
        isVerifyingOrigin: false,
        isAmbiguous: false,
        candidates: [],
      },
    ];
    const onValidationConfirm = vi.fn();
    render(
      <ConsolidatedValidationModal
        isOpen={true}
        seeds={seeds}
        onCancel={vi.fn()}
        onConfirm={onValidationConfirm}
      />
    );
    await act(async () => {
      fireEvent.click(screen.getByTestId('validation-confirm-button'));
    });
    expect(onValidationConfirm).toHaveBeenCalledTimes(1);
    expect(startMock).toHaveBeenCalledTimes(2);
  });

  it('9. omits loader chime pill from GraphPage and syncs Ready Chime docs without em-dashes', () => {
    const graphPageSrc = fs.readFileSync(path.resolve(__dirname, '../components/GraphPage.tsx'), 'utf-8');
    expect(graphPageSrc).not.toContain('loader-ready-chime-toggle');
    expect(graphPageSrc).not.toContain('Chime when ready');

    const truthSrc = fs.readFileSync(path.resolve(__dirname, '../architecture_truth.md'), 'utf-8');
    const engineSrc = fs.readFileSync(path.resolve(__dirname, '../components/EnginePage.tsx'), 'utf-8');
    const helpSrc = fs.readFileSync(path.resolve(__dirname, '../components/HelpPage.tsx'), 'utf-8');

    for (const docSrc of [truthSrc, engineSrc]) {
      expect(docSrc).not.toContain('5 x 5 grid');
      expect(docSrc).toContain('TokenConfirmationSceneBreakdown');
      expect(docSrc).toContain('utils/curationNotifier.ts');
      expect(docSrc).toContain('Ready Chime');
      expect(docSrc).not.toContain('Chime when ready');
    }
    expect(helpSrc).toContain('Background Ready Signals');
    expect(helpSrc).toContain('Ready Chime');
    expect(helpSrc).not.toContain('Chime when ready');
    // Zero em-dashes in newly added HelpPage section
    const readySectionIdx = helpSrc.indexOf('Background Ready Signals');
    expect(helpSrc.slice(readySectionIdx, readySectionIdx + 600)).not.toContain('—');
  });

  it('10. renders CurationFailureModal for full and partial failures with refund notice, actions, and 0 em-dashes', () => {
    const onDismiss = vi.fn();
    const onBackToDashboard = vi.fn();
    const timeoutMsg =
      'Catalog verification timed out before we could finish mapping this scene. Our team has been alerted so we can look into it.';

    const { rerender, unmount } = render(
      <CurationFailureModal
        isOpen={true}
        isPartial={false}
        message={timeoutMsg}
        onDismiss={onDismiss}
        onBackToDashboard={onBackToDashboard}
      />
    );

    expect(screen.getByTestId('curation-failure-modal')).toBeInTheDocument();
    expect(screen.getByTestId('curation-failure-title')).toHaveTextContent("Couldn't Map This One");
    expect(screen.getByTestId('curation-failure-message')).toHaveTextContent(timeoutMsg);
    expect(screen.getByTestId('curation-failure-refund-card')).toHaveTextContent('Tokens returned');
    expect(screen.getByTestId('curation-failure-refund-card')).toHaveTextContent(
      'Every token from this run is back in your balance, and nothing half-baked was saved.'
    );
    expect(screen.getByTestId('curation-failure-dismiss-btn')).toHaveTextContent('Got It');
    expect(screen.getByTestId('curation-failure-modal').textContent).not.toContain('\u2014');

    fireEvent.click(screen.getByTestId('curation-failure-dashboard-btn'));
    expect(onBackToDashboard).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('curation-failure-dismiss-btn'));
    expect(onDismiss).toHaveBeenCalledTimes(1);

    const partialMsg =
      "We couldn't verify enough real catalog history here to map this scene cleanly. Zcene would rather skip an act than bluff the lineage. Try another root artist and we'll map something sharp.";
    rerender(
      <CurationFailureModal
        isOpen={true}
        isPartial={true}
        message={partialMsg}
        onDismiss={onDismiss}
      />
    );

    expect(screen.getByTestId('curation-failure-title')).toHaveTextContent('We Saved What Held Up');
    expect(screen.getByTestId('curation-failure-refund-card')).toHaveTextContent('Every token returned');
    expect(screen.getByTestId('curation-failure-refund-card')).toHaveTextContent(
      'Your finished scenes are saved in your Crates on the house, and every token from this run is back in your balance.'
    );
    expect(screen.getByTestId('curation-failure-dismiss-btn')).toHaveTextContent('Explore Zcene');
    expect(screen.queryByTestId('curation-failure-dashboard-btn')).not.toBeInTheDocument();
    expect(screen.getByTestId('curation-failure-modal').textContent).not.toContain('\u2014');

    rerender(
      <CurationFailureModal
        isOpen={true}
        isPartial={true}
        refundedTokens={0}
        message={partialMsg}
        onDismiss={onDismiss}
      />
    );

    expect(screen.getByTestId('curation-failure-title')).toHaveTextContent('We Saved What Held Up');
    expect(screen.getByTestId('curation-failure-refund-card')).toHaveTextContent('No extra tokens charged');
    expect(screen.getByTestId('curation-failure-refund-card')).toHaveTextContent(
      'Your finished scenes are saved and ready to explore, and the bundled Bridge Scene was included at 0T.'
    );
    expect(screen.getByTestId('curation-failure-refund-card').textContent).not.toMatch(/refunded/i);
    expect(screen.getByTestId('curation-failure-modal').textContent).not.toContain('\u2014');
    unmount();

    const inlineRender = render(
      <CurationFailureModal
        isOpen={true}
        inline={true}
        isPartial={false}
        message={timeoutMsg}
        onDismiss={onDismiss}
        onBackToDashboard={onBackToDashboard}
      />
    );
    expect(screen.getByTestId('curation-failure-modal')).toBeInTheDocument();
    expect(document.querySelector('[class*="fixed inset-0"]')).toBeNull();
    expect(screen.getByTestId('curation-failure-refund-card')).toHaveTextContent('Tokens returned');
    inlineRender.unmount();

    const dsSrc = fs.readFileSync(path.resolve(__dirname, '../components/DesignSystem.tsx'), 'utf-8');
    const dialogsStart = dsSrc.indexOf('<section id="dialogs">');
    const dialogsEnd = dsSrc.indexOf('<section id="docs-navigation"');
    const dialogsSection = dsSrc.slice(dialogsStart, dialogsEnd);
    expect(dialogsSection).toContain('design-system-failure-modal-preview');
    expect(dialogsSection).toContain('<CurationFailureModal');
    expect(dialogsSection).toContain('inline');
    expect(dialogsSection).toContain("'full'");
    expect(dialogsSection).toContain("'partial'");
    expect(dialogsSection).toContain("'coverage'");
    expect(dialogsSection).toContain("'unverified'");
    expect(dialogsSection).not.toContain('\u2014');
  });

  it('11. never auto-dismisses CurationFailureModal over 60 seconds without explicit user dismissal', () => {
    vi.useFakeTimers();
    try {
      const onDismiss = vi.fn();
      render(
        <CurationFailureModal
          isOpen={true}
          isPartial={false}
          message="Not enough verified artists in this scene could be confirmed in the digital catalog."
          onDismiss={onDismiss}
          onBackToDashboard={vi.fn()}
        />
      );

      act(() => {
        vi.advanceTimersByTime(60_000);
      });

      expect(onDismiss).not.toHaveBeenCalled();
      expect(screen.getByTestId('curation-failure-modal')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('12. resolves persistent failure modal state across failed/partial snapshots, dismissed retry immunity, and re-triggered failures', () => {
    const dismissed = new Set<string>();
    const fullState = resolveProjectFailureModalState({
      projectId: 'proj-igorrr',
      status: 'failed',
      errorMessage: 'Catalog verification timed out.',
      updatedAt: 1700000001000,
      dismissedSignatures: dismissed,
    });
    expect(fullState).not.toBeNull();
    expect(fullState?.isPartial).toBe(false);
    expect(fullState?.message).toBe('Catalog verification timed out.');

    dismissed.add(fullState!.signature);
    dismissed.add(fullState!.messageKey);
    expect(
      resolveProjectFailureModalState({
        projectId: 'proj-igorrr',
        status: 'failed',
        errorMessage: 'Catalog verification timed out.',
        updatedAt: 1700000001000,
        dismissedSignatures: dismissed,
      })
    ).toBeNull();

    // Clearing project signatures on a retry or Dashboard re-open surfaces new failure cleanly
    dismissed.clear();
    const partialState = resolveProjectFailureModalState({
      projectId: 'proj-multi',
      status: 'completed',
      partialError: 'Scene 2 timed out. Uncompleted scenes refunded.',
      updatedAt: 1700000002000,
      dismissedSignatures: dismissed,
    });
    expect(partialState?.isPartial).toBe(true);
    expect(partialState?.message).toContain('Scene 2 timed out');

    expect(
      resolveProjectFailureModalState({
        projectId: 'proj-filter',
        status: 'failed',
        errorMessage: 'The engine could not discover any relational bridges within filters.',
        updatedAt: 1700000003000,
        dismissedSignatures: dismissed,
      })
    ).toBeNull();
  });

  it('13. wires ProjectLoader and Curation Reconnect to CurationFailureModal without toast-only stack dumps', () => {
    const appSrc = fs.readFileSync(path.resolve(__dirname, '../App.tsx'), 'utf-8');
    expect(appSrc).toContain('resolveProjectFailureModalState({');
    expect(appSrc).toContain('errorMessage: data.errorMessage');
    expect(appSrc).toContain('partialError: data.partialError');
    expect(appSrc).toContain('partialError: null');
    expect(appSrc).toContain('errorMessage: null');
    expect(appSrc).toContain('<CurationFailureModal');
    expect(appSrc).not.toContain('showToast(`Curation failed:');
  });

  it('14. enforces zero-em-dash error copy rules and surfaces 24h failure banner + errorCode in Admin Discovery Ledger', () => {
    const errSrc = fs.readFileSync(path.resolve(__dirname, '../services/errorTranslationLayer.ts'), 'utf-8');
    const adminSrc = fs.readFileSync(path.resolve(__dirname, '../components/UsageAnalyticsPage.tsx'), 'utf-8');

    expect(errSrc).toContain('CURATION_SEED_COOLDOWN');
    expect(errSrc).toContain('CURATION_DAILY_FAILURE_LIMIT');
    expect(errSrc).not.toContain('System anomaly.');
    expect(errSrc).toContain('Our team has been alerted so we can look into it.');

    expect(adminSrc).toContain('data-testid="admin-failures-24h-banner"');
    expect(adminSrc).toContain('data-testid="admin-inspect-failures-btn"');
    expect(adminSrc).toContain('id="admin-curation-failures"');
    expect(adminSrc).toContain('fail.errorCode');
    expect(adminSrc).toContain('fail.seedArtists');
  });

  it('15. enforces 250ms anti-ghost-chime guard and fires HTMLAudioElement PCM WAV fallback when resume hangs', async () => {
    vi.useFakeTimers();
    try {
      let resolvePendingResume: (() => void) | null = null;
      let mockState: 'suspended' | 'running' = 'suspended';
      const createOscillatorMock = vi.fn(() => ({
        type: 'sine',
        frequency: { setValueAtTime: vi.fn() },
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      }));

      class HangingAudioContext {
        get state() {
          return mockState;
        }
        currentTime = 2.0;
        destination = {};
        resume = vi.fn(
          () =>
            new Promise<void>((resolve) => {
              resolvePendingResume = () => {
                mockState = 'running';
                resolve();
              };
            })
        );
        createOscillator = createOscillatorMock;
        createGain = vi.fn(() => ({
          gain: {
            setValueAtTime: vi.fn(),
            linearRampToValueAtTime: vi.fn(),
            exponentialRampToValueAtTime: vi.fn(),
          },
          connect: vi.fn(),
        }));
      }

      const audioPlayMock = vi.fn().mockResolvedValue(undefined);
      const audioInstances: Array<{ src: string; volume: number }> = [];
      class MockAudio {
        src: string;
        volume = 0;
        play = audioPlayMock;
        constructor(src: string) {
          this.src = src;
          audioInstances.push(this);
        }
      }

      vi.stubGlobal('AudioContext', HangingAudioContext);
      vi.stubGlobal('Audio', MockAudio);

      expect(playReadyChime()).toBe(true);
      expect(audioPlayMock).not.toHaveBeenCalled();

      act(() => {
        vi.advanceTimersByTime(250);
      });

      expect(audioPlayMock).toHaveBeenCalledTimes(1);
      expect(audioInstances[0]?.src).toMatch(/^data:audio\/wav;base64,/);
      expect(audioInstances[0]?.volume).toBe(1);

      // Late resume resolution minutes later must NOT fire a delayed ghost chime
      await act(async () => {
        resolvePendingResume?.();
        await Promise.resolve();
      });
      expect(createOscillatorMock).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('16. recreates closed AudioContext and installs window gesture unlocker with statechange re-arming', async () => {
    let instanceCount = 0;
    const instances: Array<{
      state: 'suspended' | 'running' | 'closed';
      listeners: Map<string, Set<() => void>>;
      resume: ReturnType<typeof vi.fn>;
      emit: (type: string) => void;
    }> = [];

    class LifecycleAudioContext {
      state: 'suspended' | 'running' | 'closed' = 'suspended';
      currentTime = 0.5;
      destination = {};
      listeners = new Map<string, Set<() => void>>();
      resume = vi.fn().mockImplementation(async () => {
        this.state = 'running';
        this.emit('statechange');
      });
      createBuffer = vi.fn(() => ({}));
      createBufferSource = vi.fn(() => ({
        buffer: null,
        connect: vi.fn(),
        start: vi.fn(),
      }));
      createOscillator = vi.fn(() => ({
        type: 'sine',
        frequency: { setValueAtTime: vi.fn() },
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      }));
      createGain = vi.fn(() => ({
        gain: {
          setValueAtTime: vi.fn(),
          linearRampToValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: vi.fn(),
      }));
      addEventListener(type: string, cb: () => void) {
        if (!this.listeners.has(type)) this.listeners.set(type, new Set());
        this.listeners.get(type)!.add(cb);
      }
      emit(type: string) {
        this.listeners.get(type)?.forEach((cb) => cb());
      }
      constructor() {
        instanceCount += 1;
        instances.push(this);
      }
    }

    vi.stubGlobal('AudioContext', LifecycleAudioContext);

    const dispose = installAudioContextGestureUnlocker();
    expect(instanceCount).toBe(0);

    // First pointerdown unlocks AudioContext
    await act(async () => {
      window.dispatchEvent(new Event('pointerdown'));
      await Promise.resolve();
    });
    expect(instanceCount).toBe(1);
    expect(instances[0].state).toBe('running');

    // Transition back to suspended re-arms gesture listener; next keydown re-resumes same context
    instances[0].state = 'suspended';
    instances[0].emit('statechange');
    await act(async () => {
      window.dispatchEvent(new Event('keydown'));
      await Promise.resolve();
    });
    expect(instanceCount).toBe(1);
    expect(instances[0].resume).toHaveBeenCalledTimes(2);

    // Closed context is discarded and recreated cleanly on next unlock
    instances[0].state = 'closed';
    instances[0].emit('statechange');
    await act(async () => {
      window.dispatchEvent(new Event('pointerdown'));
      await Promise.resolve();
    });
    expect(instanceCount).toBe(2);

    dispose();

    // App.tsx wires installAudioContextGestureUnlocker, FilterGuidanceModal unlockAudioContext, and ref-based Safeguard 2
    const appSrc = fs.readFileSync(path.resolve(__dirname, '../App.tsx'), 'utf-8');
    expect(appSrc).toContain('installAudioContextGestureUnlocker');
    expect(appSrc).toContain('unlockAudioContext()');
  });

  it('16. prevents empty completed projects with no activeJobId from locking into an infinite loader and uses US English Synchronizing nodes', () => {
    expect(
      shouldHoldEmptyCompletedProjectLoader({
        projectStatus: 'completed',
        hasGraphNodes: false,
        activeJobId: null,
        isHydratingSession: false,
        isPreFlightChecking: false,
        isProjectLoading: false,
      })
    ).toBe(false);

    expect(
      shouldHoldEmptyCompletedProjectLoader({
        projectStatus: 'completed',
        hasGraphNodes: false,
        activeJobId: 'job-123',
        isHydratingSession: false,
        isPreFlightChecking: false,
        isProjectLoading: false,
      })
    ).toBe(true);

    expect(
      shouldHoldEmptyCompletedProjectLoader({
        projectStatus: 'completed',
        hasGraphNodes: false,
        activeJobId: null,
        isHydratingSession: false,
        isPreFlightChecking: false,
        isProjectLoading: true,
      })
    ).toBe(true);

    expect(
      shouldHoldEmptyCompletedProjectLoader({
        projectStatus: 'completed',
        hasGraphNodes: true,
        activeJobId: 'job-123',
        isHydratingSession: true,
        isPreFlightChecking: true,
        isProjectLoading: true,
      })
    ).toBe(false);

    const detailsSrc = fs.readFileSync(path.resolve(__dirname, '../components/DetailsPanel.tsx'), 'utf-8');
    expect(detailsSrc).toContain('Synchronizing nodes...');
    expect(detailsSrc).not.toContain('Synchronising');

    const appSrc = fs.readFileSync(path.resolve(__dirname, '../App.tsx'), 'utf-8');
    expect(appSrc).toContain('shouldHoldEmptyCompletedProjectLoader({');
    expect(appSrc).toContain('Project status is completed with empty graph and no active job. Clearing loading state.');
  });

  it('17. Phase 2: interpolates failedArtist and preservedScenes in CurationFailureModal, keeps errorTranslationLayer mirrored in US English curator voice, and updates HelpPage refund guarantee', () => {
    const baseMsg =
      "We couldn't verify enough real catalog history here to map this scene cleanly. Zcene would rather skip an act than bluff the lineage. Try another root artist and we'll map something sharp.";

    const { rerender } = render(
      <CurationFailureModal
        isOpen={true}
        isPartial={true}
        message={baseMsg}
        failedArtist="Angine de Poitrine"
        preservedScenes="Radiohead"
        refundedTokens={10}
        onDismiss={vi.fn()}
      />
    );

    expect(screen.getByTestId('curation-failure-title')).toHaveTextContent('We Saved What Held Up');
    expect(screen.getByTestId('curation-failure-message')).toHaveTextContent(
      "We couldn't verify enough real catalog history for Angine de Poitrine to map this scene cleanly."
    );
    expect(screen.getByTestId('curation-failure-refund-card')).toHaveTextContent(
      'Radiohead is saved in your Crates on the house, and every token from this run is back in your balance.'
    );
    expect(screen.getByTestId('curation-failure-dismiss-btn')).toHaveTextContent('Explore Zcene');
    expect(screen.getByTestId('curation-failure-modal').textContent).not.toContain('\u2014');

    // Graceful fallback when failedArtist & preservedScenes are omitted
    rerender(
      <CurationFailureModal
        isOpen={true}
        isPartial={true}
        message={baseMsg}
        refundedTokens={10}
        onDismiss={vi.fn()}
      />
    );
    expect(screen.getByTestId('curation-failure-message')).toHaveTextContent(baseMsg);
    expect(screen.getByTestId('curation-failure-refund-card')).toHaveTextContent(
      'Your finished scenes are saved in your Crates on the house, and every token from this run is back in your balance.'
    );

    // Byte-for-byte errorTranslationLayer parity + US English curator voice + zero em-dashes
    const clientErrSrc = fs.readFileSync(path.resolve(__dirname, '../services/errorTranslationLayer.ts'), 'utf-8');
    const backendErrSrc = fs.readFileSync(path.resolve(__dirname, '../functions/src/services/errorTranslationLayer.ts'), 'utf-8');
    expect(clientErrSrc).toBe(backendErrSrc);
    expect(clientErrSrc).toContain('Authorization failed.');
    expect(clientErrSrc).not.toContain('Authorisation');
    expect(clientErrSrc).not.toContain('Operational limits exceeded');
    expect(clientErrSrc).not.toContain('refuses to dialogue');
    expect(clientErrSrc).not.toContain('Signal degradation');
    expect(clientErrSrc).not.toContain('Network anomaly');

    const rulesStart = clientErrSrc.indexOf('export const ERROR_MAPPING_RULES');
    const rulesEnd = clientErrSrc.indexOf('export const TOAST_MAPPING_RULES');
    expect(clientErrSrc.slice(rulesStart, rulesEnd)).not.toContain('\u2014');

    // HelpPage curator-voice 100% session refund guarantee
    const helpSrc = fs.readFileSync(path.resolve(__dirname, '../components/HelpPage.tsx'), 'utf-8');
    const guaranteeIdx = helpSrc.indexOf('Automated Error Refund Guarantee');
    expect(guaranteeIdx).toBeGreaterThan(-1);
    const guaranteeSlice = helpSrc.slice(guaranteeIdx, guaranteeIdx + 950);
    expect(guaranteeSlice).toContain('every token from that session is returned automatically to your balance');
    expect(guaranteeSlice).toContain('stay in your Crates on the house');
    expect(guaranteeSlice).not.toContain('\u2014');
  });
});
