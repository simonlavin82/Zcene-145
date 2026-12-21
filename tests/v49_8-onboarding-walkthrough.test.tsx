import React from 'react';
import fs from 'fs';
import path from 'path';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '@testing-library/jest-dom';
import GraphPage from '../components/GraphPage';
import OnboardingTooltip from '../components/OnboardingTooltip';

vi.mock('firebase/firestore', async (importOriginal) => {
  const actual: any = await importOriginal();
  return {
    ...actual,
    collection: vi.fn((_db, ...segments) => ({ path: segments.join('/') })),
    doc: vi.fn((_db, ...segments) => ({ path: segments.join('/') })),
    getDocs: vi.fn().mockResolvedValue({ docs: [] }),
    getDoc: vi.fn().mockResolvedValue({ exists: () => false }),
    setDoc: vi.fn().mockResolvedValue(undefined),
    updateDoc: vi.fn().mockResolvedValue(undefined),
    serverTimestamp: vi.fn(),
    increment: vi.fn(),
    query: vi.fn((ref) => ref),
    where: vi.fn(),
    limit: vi.fn(),
    documentId: vi.fn(() => '__name__'),
  };
});

vi.mock('firebase/functions', () => ({
  getFunctions: vi.fn(),
  httpsCallable: vi.fn(),
}));

vi.mock('../services/firebaseConfig', () => ({
  functions: {},
  db: {},
  auth: {},
}));

const EXPECTED_COPY = {
  step1: 'Type a root artist or pick from your Library to start.',
  step2: 'Build your Zcene now, or add another scene to blend with a Bridge.',
  step3: 'Pan and zoom the map, or toggle filters to focus your view.',
  step5: 'Explore Deep Cuts for bios, Gravity, Selected Works, and audio previews.',
  step6: 'Open the Zine to read full editorials and customize with photos and notes.',
};

const EXPECTED_EMPTY_STATE = {
  subtitle: 'Build a single-root map, or stack up to 5 scenes to blend artists across genres, labels, origins, and eras.',
  step1: 'Add a root artist to start Scene 1, or pick from your Library.',
  step2: 'Stack up to 5 scenes to auto-create a Bridge Scene between them (edit or remove via ...).',
  step3: 'Create your Zcene to explore Connections, Deep Cuts, and the full Zine.',
};

const setMatchMedia = (desktop: boolean) => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('min-width: 768px') ? desktop : false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
};

const setViewport = (width: number, height: number) => {
  Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: width });
  Object.defineProperty(window, 'innerHeight', { writable: true, configurable: true, value: height });
};

const makeArtistDetails = (id: string, name: string) => ({
  id,
  artist: name,
  summary: `${name} helped shape an influential underground sound across independent labels and touring circuits.`,
  genre: 'Indie Rock',
  style: 'Midwest Emo',
  origin: 'Chicago, US',
  founded: '1997',
  labels: ['Polyvinyl'],
  discography: [{ albumName: 'LP1', releaseYear: '1999' }],
  members: ['Mike Kinsella (Vocals)'],
  notableArtists: ['Cap\'n Jazz'],
  links: [],
  imageUrl: 'not-found',
  itunesScrapeVersion: 4,
  sonicDna: { aggression: 3, atmosphere: 7, melody: 8, experimentation: 6, electronic: 1, drive: 5 },
});

const makePopulatedGraph = () => {
  const rootNode = { id: 'american-football-us', canonicalId: 'american-football-us', label: 'American Football', type: 'artist', group: 1, isSeed: true, sceneIndex: 0 };
  return {
    data: { nodes: [rootNode], links: [] },
    activeNodes: [rootNode],
    selectedNode: rootNode,
    detailsCache: new Map([['american-football-us', makeArtistDetails('american-football-us', 'American Football')]]),
    scenes: [
      {
        sceneId: 'scene-1',
        title: 'Scene 1',
        seedArtists: ['American Football'],
        graphData: { nodes: [rootNode], links: [] },
      },
    ],
  };
};

const makeBaseProps = (overrides: Record<string, any> = {}): any => ({
  data: { nodes: [], links: [] },
  baseGraph: null,
  libraryArtists: [{ name: 'American Football', playCount: 10, dateAdded: new Date() }],
  seedArtists: '',
  onRegenerate: vi.fn(),
  isLoading: false,
  isHydrating: false,
  onCancelGeneration: vi.fn(),
  onFileUpload: vi.fn(),
  onNodeClick: vi.fn(),
  selectedNode: null,
  peekedNode: null,
  activeNodes: [],
  detailsCache: new Map(),
  onUpdateDetailsCache: vi.fn(),
  loadingNodeIds: new Set(),
  onTogglePinNode: vi.fn(),
  pinnedNodes: new Set(),
  onRefreshNode: vi.fn(),
  detailsError: null,
  systemError: null,
  onLogoClick: vi.fn(),
  onNavigate: vi.fn(),
  onClearLibrary: vi.fn(),
  onClearZcene: vi.fn(),
  isActive: true,
  chatHistories: new Map(),
  onUpdateChatHistories: vi.fn(),
  onShowToast: vi.fn(),
  onRefreshUI: vi.fn(),
  onAddToStack: vi.fn(),
  stackCount: 0,
  lastViewedStackCount: 0,
  onUpdateLastViewedStackCount: vi.fn(),
  discoveryFilters: {
    minYear: 1965,
    maxYear: 2026,
    originCountries: [],
    originMode: 'include',
    genres: [],
    labels: [],
  },
  onUpdateDiscoveryFilters: vi.fn(),
  isMagazineViewOpen: false,
  onUpdateIsMagazineViewOpen: vi.fn(),
  user: { uid: 'u-onboard', email: 'test@zcene.online' },
  profile: { onboardingProgress: {} },
  onUpdateProfile: vi.fn(),
  isAuthInitialized: true,
  onLogin: vi.fn(),
  onLogout: vi.fn(),
  isProfileOpen: false,
  setIsProfileOpen: vi.fn(),
  isDeleteAccountModalOpen: false,
  setIsDeleteAccountModalOpen: vi.fn(),
  isStackDialogOpen: false,
  setIsStackDialogOpen: vi.fn(),
  isMenuOpen: false,
  setIsMenuOpen: vi.fn(),
  scenes: [
    {
      sceneId: 'scene-1',
      title: 'Scene 1',
      seedArtists: [],
      graphData: { nodes: [], links: [] },
    },
  ],
  activeSceneId: 'scene-1',
  onSelectScene: vi.fn(),
  onAddScene: vi.fn(),
  ...overrides,
});

describe('V49.8 5-Step Onboarding Walkthrough, Anchors & Empty-State Parity', () => {
  beforeEach(() => {
    vi.useRealTimers();
    localStorage.clear();
    setViewport(1280, 800);
    setMatchMedia(true);
    global.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as any;
    window.history.replaceState({}, '', '/');
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('locks exact 5-step copy, empty-state parity, print classes, and zero em-dashes across source surfaces', () => {
    const graphSrc = fs.readFileSync(path.resolve(__dirname, '../components/GraphPage.tsx'), 'utf8');
    const detailsSrc = fs.readFileSync(path.resolve(__dirname, '../components/DetailsPanel.tsx'), 'utf8');
    const designSrc = fs.readFileSync(path.resolve(__dirname, '../components/DesignSystem.tsx'), 'utf8');
    const helpSrc = fs.readFileSync(path.resolve(__dirname, '../components/HelpPage.tsx'), 'utf8');

    for (const copy of Object.values(EXPECTED_COPY)) {
      expect(copy).not.toContain('\u2014');
      expect(graphSrc).toContain(copy);
      expect(designSrc).toContain(copy);
    }

    for (const line of Object.values(EXPECTED_EMPTY_STATE)) {
      expect(line).not.toContain('\u2014');
      expect(graphSrc).toContain(line);
      expect(detailsSrc).toContain(line);
    }

    // DesignSystem #onboarding-flow updated to all 5 active steps + print safety
    const flowStart = designSrc.indexOf('<section id="onboarding-flow">');
    const flowEnd = designSrc.indexOf('</section>', flowStart);
    const flowSection = designSrc.slice(flowStart, flowEnd);
    expect(flowSection).toContain('Select one of the 5 active V49.0 onboarding steps');
    expect(flowSection).toContain("id: 'step6'");
    expect(flowSection).toContain('Read the Zine');
    expect(flowSection).toContain('mobileFilterBtnRef');
    expect(flowSection).toContain('detailsBodyAnchorRef');
    expect(flowSection).toContain('zineBtnRef');
    expect(flowSection).toContain('z-[80]');
    expect(flowSection).not.toContain('z-[9999]');
    expect(flowSection).toContain('print-preserve-surface');
    expect(flowSection).toContain('zcene-print-keep');
    expect(flowSection).not.toContain('\u2014');

    // HelpPage includes concise Restart Walkthrough sentence
    expect(helpSrc).toContain('replay the 5-step walkthrough anytime from');
    expect(helpSrc).toContain('Restart Walkthrough');
  });

  it('never re-triggers Step 05 (step6) for pre-V49.8 completed users or completed share guests', () => {
    const graph = makePopulatedGraph();

    const completedCases: Array<{ label: string; progress: Record<string, boolean>; path?: string }> = [
      { label: 'legacy 4-step user', progress: { step1: true, step2: true, step3: true, step5: true } },
      { label: 'legacy 5-key user', progress: { step1: true, step2: true, step3: true, step4: true, step5: true } },
      { label: 'legacy share guest', progress: { step3: true, step5: true }, path: '/z/test-share' },
    ];

    for (const tc of completedCases) {
      localStorage.clear();
      if (tc.path) {
        window.history.replaceState({}, '', tc.path);
        // Seed localStorage BEFORE render for guest share case
        localStorage.setItem('zcene_onboarding_progress', JSON.stringify(tc.progress));
      } else {
        window.history.replaceState({}, '', '/');
      }

      const { unmount } = render(
        <GraphPage
          {...makeBaseProps({
            ...graph,
            user: tc.path ? null : { uid: 'legacy-u' },
            profile: { onboardingProgress: tc.progress },
          })}
        />
      );

      expect(screen.queryByTestId('onboarding-tooltip')).not.toBeInTheDocument();
      unmount();
    }
  });

  it('removes animate-pulse from Create Zcene during Step 02', () => {
    const onUpdateProfile = vi.fn();
    render(
      <GraphPage
        {...makeBaseProps({
          seedArtists: 'American Football',
          scenes: [
            {
              sceneId: 'scene-1',
              title: 'Scene 1',
              seedArtists: ['American Football'],
              graphData: { nodes: [], links: [] },
            },
          ],
          profile: { onboardingProgress: { step1: true } },
          onUpdateProfile,
        })}
      />
    );

    expect(screen.getByText(EXPECTED_COPY.step2)).toBeInTheDocument();
    const createBtn = screen.getByRole('button', { name: /Create Zcene/i });
    expect(createBtn.className).not.toContain('animate-pulse');
  });

  it('handles desktop Step 04 -> Step 05 arming, direct Zine open atomic completion, and Zine overlay suppression', () => {
    const graph = makePopulatedGraph();
    const onUpdateProfile = vi.fn();
    const onUpdateIsMagazineViewOpen = vi.fn();

    const { rerender } = render(
      <GraphPage
        {...makeBaseProps({
          ...graph,
          profile: { onboardingProgress: { step1: true, step2: true, step3: true } },
          onUpdateProfile,
          onUpdateIsMagazineViewOpen,
        })}
      />
    );

    // Step 04 (step5) is active
    const tipStep4 = screen.getByTestId('onboarding-tooltip');
    expect(tipStep4).toHaveAttribute('data-onboarding-step', 'step5');
    expect(tipStep4).toHaveTextContent(EXPECTED_COPY.step5);
    expect(tipStep4.className).toContain('z-[80]');

    // Dismissing Step 04 arms step6: false
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss tip' }));
    expect(onUpdateProfile).toHaveBeenCalledWith({
      onboardingProgress: { step1: true, step2: true, step3: true, step5: true, step6: false },
    });

    // Re-render with armed step6: false -> Step 05 shows anchored above floating Zine button
    rerender(
      <GraphPage
        {...makeBaseProps({
          ...graph,
          profile: { onboardingProgress: { step1: true, step2: true, step3: true, step5: true, step6: false } },
          onUpdateProfile,
          onUpdateIsMagazineViewOpen,
        })}
      />
    );

    const tipStep5 = screen.getByTestId('onboarding-tooltip');
    expect(tipStep5).toHaveAttribute('data-onboarding-step', 'step6');
    expect(tipStep5).toHaveTextContent(EXPECTED_COPY.step6);

    // Clicking floating Zine button marks step6: true and opens Zine
    onUpdateProfile.mockClear();
    fireEvent.click(screen.getByTestId('details-floating-zine-btn'));
    expect(onUpdateProfile).toHaveBeenCalledWith({
      onboardingProgress: { step1: true, step2: true, step3: true, step5: true, step6: true },
    });
    expect(onUpdateIsMagazineViewOpen).toHaveBeenCalledWith(true);

    // Opening Zine directly during Step 04 atomically marks both step5 and step6 true
    onUpdateProfile.mockClear();
    rerender(
      <GraphPage
        {...makeBaseProps({
          ...graph,
          isMagazineViewOpen: false,
          profile: { onboardingProgress: { step1: true, step2: true, step3: true } },
          onUpdateProfile,
          onUpdateIsMagazineViewOpen,
        })}
      />
    );
    fireEvent.click(screen.getByTestId('details-floating-zine-btn'));
    expect(onUpdateProfile).toHaveBeenCalledWith({
      onboardingProgress: { step1: true, step2: true, step3: true, step5: true, step6: true },
    });

    // Tooltips stay hidden whenever isMagazineViewOpen is true
    rerender(
      <GraphPage
        {...makeBaseProps({
          ...graph,
          isMagazineViewOpen: true,
          profile: { onboardingProgress: { step1: true, step2: true, step3: true } },
          onUpdateProfile,
          onUpdateIsMagazineViewOpen,
        })}
      />
    );
    expect(screen.queryByTestId('onboarding-tooltip')).not.toBeInTheDocument();
  });

  it('keeps Step 05 silent on mobile CONNECTIONS after Step 04 dismiss and waits for DEEP CUTS 320ms settle', () => {
    vi.useFakeTimers();
    setViewport(390, 844);
    setMatchMedia(false);

    const graph = makePopulatedGraph();
    const onUpdateProfile = vi.fn();

    const { rerender } = render(
      <GraphPage
        {...makeBaseProps({
          ...graph,
          seedArtists: 'American Football',
          profile: { onboardingProgress: { step1: true, step2: true, step3: true } },
          onUpdateProfile,
        })}
      />
    );

    // On mobile CONNECTIONS tab, Step 04 is displayed above DEEP CUTS tab
    const tipStep4 = screen.getByTestId('onboarding-tooltip');
    expect(tipStep4).toHaveAttribute('data-onboarding-step', 'step5');

    // Dismissing Step 04 via × arms step6: false
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss tip' }));
    expect(onUpdateProfile).toHaveBeenCalledWith({
      onboardingProgress: { step1: true, step2: true, step3: true, step5: true, step6: false },
    });

    // Still on CONNECTIONS with step6: false -> Step 05 stays completely silent
    rerender(
      <GraphPage
        {...makeBaseProps({
          ...graph,
          seedArtists: 'American Football',
          profile: { onboardingProgress: { step1: true, step2: true, step3: true, step5: true, step6: false } },
          onUpdateProfile,
        })}
      />
    );
    expect(screen.queryByTestId('onboarding-tooltip')).not.toBeInTheDocument();

    // Switching to DEEP CUTS starts 320ms settle timer before displaying Step 05
    fireEvent.click(within(screen.getByTestId('mobile-bottom-nav')).getByRole('button', { name: /Deep Cuts/i }));
    expect(screen.queryByTestId('onboarding-tooltip')).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(320);
    });
    const tipStep5 = screen.getByTestId('onboarding-tooltip');
    expect(tipStep5).toHaveAttribute('data-onboarding-step', 'step6');
    expect(tipStep5).toHaveTextContent(EXPECTED_COPY.step6);
  });

  it('positions OnboardingTooltip with z-[80], right-bottom placement, safeInsets clamping, and off-screen suppression', () => {
    setViewport(375, 667);

    // 1. Mobile right-bottom placement anchored to filter icon (bottom-left)
    const filterEl = document.createElement('button');
    filterEl.getBoundingClientRect = () => ({
      top: 551, left: 16, right: 52, bottom: 587, width: 36, height: 36, x: 16, y: 551, toJSON: () => {},
    });
    document.body.appendChild(filterEl);

    const origGetBcr = HTMLElement.prototype.getBoundingClientRect;
    const tooltipBcrSpy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.getAttribute('data-testid') === 'onboarding-tooltip') {
        return { top: 0, left: 0, right: 228, bottom: 92, width: 228, height: 92, x: 0, y: 0, toJSON: () => {} } as DOMRect;
      }
      return origGetBcr.call(this);
    });

    const filterRef = { current: filterEl };
    const { rerender, unmount } = render(
      <OnboardingTooltip
        stepId="step3"
        isVisible={true}
        content={EXPECTED_COPY.step3}
        position="right-bottom"
        anchorRef={filterRef}
      />
    );

    const tip = screen.getByTestId('onboarding-tooltip');
    expect(tip.className).toContain('z-[80]');
    expect(tip.className).toContain('w-[228px]');
    expect(tip.style.left).toBe('64px'); // 52 + 12 margin
    expect(tip.style.top).toBe('495px'); // 587 - 92 height (bottom-aligned)
    expect(tip.style.opacity).toBe('1');
    // Arrow points left (border-r-primary) with vertical `top` computed, not horizontal `left`
    const arrow = tip.querySelector('.border-r-primary') as HTMLElement | null;
    expect(arrow).not.toBeNull();
    expect(arrow!.style.top).toBeTruthy();

    // 2. safeInsets.right = 68 clamps mobile Step 04 clear of zoom stack on 375px screen
    const deepTabEl = document.createElement('button');
    deepTabEl.getBoundingClientRect = () => ({
      top: 610, left: 246, right: 355, bottom: 646, width: 109, height: 36, x: 246, y: 610, toJSON: () => {},
    });
    document.body.appendChild(deepTabEl);
    rerender(
      <OnboardingTooltip
        stepId="step5"
        isVisible={true}
        content={EXPECTED_COPY.step5}
        position="top"
        anchorRef={{ current: deepTabEl }}
        safeInsets={{ right: 68 }}
      />
    );
    expect(parseFloat(tip.style.left)).toBeLessThanOrEqual(375 - 228 - 68);
    expect(parseFloat(tip.style.top)).toBe(610 - 92 - 12);

    // 3. Off-screen horizontal anchor (+100vw mobile slider) hides tooltip cleanly
    const offscreenEl = document.createElement('button');
    offscreenEl.getBoundingClientRect = () => ({
      top: 500, left: 450, right: 550, bottom: 536, width: 100, height: 36, x: 450, y: 500, toJSON: () => {},
    });
    document.body.appendChild(offscreenEl);
    rerender(
      <OnboardingTooltip
        stepId="step6"
        isVisible={true}
        content={EXPECTED_COPY.step6}
        position="top"
        anchorRef={{ current: offscreenEl }}
      />
    );
    expect(tip.style.opacity).toBe('0');
    expect(tip.style.pointerEvents).toBe('none');

    unmount();
    tooltipBcrSpy.mockRestore();
    filterEl.remove();
    deepTabEl.remove();
    offscreenEl.remove();
  });
});
