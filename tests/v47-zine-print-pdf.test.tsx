import React from 'react';
import fs from 'fs';
import path from 'path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { DetailsPanel, formatZinePrintDocumentTitle, prepareZineHeroImagesForPrint } from '../components/DetailsPanel';
import MusicGraph from '../components/MusicGraph';
import OnboardingTooltip from '../components/OnboardingTooltip';
import { LayoutSizes } from '../components/ui/Primitives';
import { AudioPreviewPlayer, AlbumAudioPreviewButton } from '../components/AudioPreviewPlayer';
import { GraphData, Node, NodeDetails, ProjectScene } from '../types';

vi.mock('../services/firebase', () => ({
  db: {},
  auth: {},
  functions: {},
  appCheck: null,
}));

vi.mock('firebase/functions', () => ({
  httpsCallable: vi.fn(() => vi.fn()),
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  doc: vi.fn(),
  getDocs: vi.fn(),
  getDoc: vi.fn(),
  setDoc: vi.fn(),
  updateDoc: vi.fn(),
  serverTimestamp: vi.fn(),
}));

const sampleArtistNode: Node = {
  id: 'fugazi',
  label: 'Fugazi',
  type: 'artist',
  group: 0,
};

const sampleGraph: GraphData = {
  nodes: [sampleArtistNode],
  links: [],
  synthesisRationale: 'Dischord Records built a fierce DIY blueprint in Washington D.C.\n\nFugazi carried that ethic onto global stages without ever signing to a major.',
};

const sampleDetailsMap = new Map<string, NodeDetails>([
  [
    'fugazi',
    {
      artist: 'Fugazi',
      summary: 'Iconic Washington D.C. post-hardcore band formed by Ian MacKaye.',
      details: {
        artist: 'Fugazi',
        genre: 'Post-Hardcore',
        style: 'DIY Punk',
        origin: 'Washington, D.C., USA',
        founded: '1987',
      },
      discography: [
        { albumName: 'Repeater', releaseYear: '1990' },
        { albumName: 'The Argument', releaseYear: '2001' },
      ],
      links: [],
    } as any,
  ],
]);

function renderZineDetailsPanel(overrides: Partial<React.ComponentProps<typeof DetailsPanel>> = {}) {
  return render(
    <DetailsPanel
      projectId="proj-1"
      projectName="Fugazi"
      selectedNode={sampleArtistNode}
      activeNodes={[sampleArtistNode]}
      detailsCache={sampleDetailsMap}
      onUpdateDetailsCache={vi.fn()}
      loadingNodeIds={new Set()}
      onTogglePinNode={vi.fn()}
      pinnedNodes={new Set()}
      error={null}
      graphData={sampleGraph}
      libraryArtists={[]}
      seedArtists={['Fugazi']}
      onAddArtist={vi.fn()}
      isCollapsed={false}
      onToggleCollapse={vi.fn()}
      isSmallScreen={false}
      onNodeClick={vi.fn()}
      isGlobalLoading={false}
      unreadCount={0}
      isMagazineViewOpen={true}
      onMagazineViewToggle={vi.fn()}
      chatHistories={new Map()}
      onUpdateChatHistories={vi.fn()}
      onAddToStack={vi.fn()}
      isGuest={false}
      user={{ uid: 'u1', email: 'fan@example.com' } as any}
      {...overrides}
    />
  );
}

describe('Phase 3 (v47.0): Zine Save as PDF Button & @media print Stylesheet', () => {
  const originalTitle = document.title;
  let printSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    document.title = 'Fugazi - Zcene';
    document.documentElement.classList.remove('zcene-printing-zine');
    printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
  });

  afterEach(() => {
    printSpy.mockRestore();
    document.title = originalTitle;
    document.documentElement.classList.remove('zcene-printing-zine');
  });

  it('formats clean PDF filenames via formatZinePrintDocumentTitle with sanitization and fallback', () => {
    expect(formatZinePrintDocumentTitle('Fugazi, Minor Threat')).toBe('Zcene - Fugazi, Minor Threat');
    expect(formatZinePrintDocumentTitle('DC / HarDCore: 1987? *Live*')).toBe('Zcene - DC HarDCore 1987 Live');
    expect(formatZinePrintDocumentTitle('Untitled Zcene')).toBe('Zcene - Music Discovery Zine');
    expect(formatZinePrintDocumentTitle('')).toBe('Zcene - Music Discovery Zine');
    expect(formatZinePrintDocumentTitle(null)).toBe('Zcene - Music Discovery Zine');
  });

  it('renders Save as PDF button in Single-Scene Zine for both owners and shared/guest viewers, sets temporary PDF title, calls window.print(), and restores title on afterprint', () => {
    const { rerender } = renderZineDetailsPanel({
      projectName: 'Fugazi',
      isGuest: false,
    });

    const savePdfBtn = screen.getByTestId('zine-save-pdf-btn');
    expect(savePdfBtn).toBeInTheDocument();
    expect(savePdfBtn).toHaveTextContent('Save as PDF');
    expect(screen.getByTestId('zine-print-masthead')).toBeInTheDocument();

    let titleDuringPrint = '';
    printSpy.mockImplementation(() => {
      titleDuringPrint = document.title;
    });

    fireEvent.click(savePdfBtn);
    expect(printSpy).toHaveBeenCalledTimes(1);
    expect(titleDuringPrint).toBe('Zcene - Fugazi');
    expect(document.documentElement.classList.contains('zcene-printing-zine')).toBe(true);

    // afterprint restores the original document.title and cleans up printing class
    window.dispatchEvent(new Event('afterprint'));
    expect(document.title).toBe('Fugazi - Zcene');
    expect(document.documentElement.classList.contains('zcene-printing-zine')).toBe(false);

    // Guest / shared /z/:id viewer also gets Save as PDF
    rerender(
      <DetailsPanel
        projectId="proj-1"
        projectName="Fugazi"
        selectedNode={sampleArtistNode}
        activeNodes={[sampleArtistNode]}
        detailsCache={sampleDetailsMap}
        onUpdateDetailsCache={vi.fn()}
        loadingNodeIds={new Set()}
        onTogglePinNode={vi.fn()}
        pinnedNodes={new Set()}
        error={null}
        graphData={sampleGraph}
        libraryArtists={[]}
        seedArtists={['Fugazi']}
        onAddArtist={vi.fn()}
        isCollapsed={false}
        onToggleCollapse={vi.fn()}
        isSmallScreen={false}
        onNodeClick={vi.fn()}
        isGlobalLoading={false}
        unreadCount={0}
        isMagazineViewOpen={true}
        onMagazineViewToggle={vi.fn()}
        chatHistories={new Map()}
        onUpdateChatHistories={vi.fn()}
        onAddToStack={vi.fn()}
        isGuest={true}
        user={null}
      />
    );
    expect(screen.getByTestId('zine-save-pdf-btn')).toBeInTheDocument();
  });

  it('uses custom Overarching Zine title in Multi-Scene Zine mode and supports mobile Save as PDF button', () => {
    const multiScenes: ProjectScene[] = [
      {
        sceneId: 'scene-1',
        sceneIndex: 0,
        title: 'DC Post-Hardcore',
        seedArtists: 'Fugazi',
        seedIds: ['fugazi'],
        discoveryFilters: {},
        graphData: sampleGraph,
        synthesisRationale: 'DC scene breakdown.',
        centerOffset: { x: 1000, y: 1000 },
        status: 'ready',
        updatedAt: Date.now(),
      },
      {
        sceneId: 'scene-2',
        sceneIndex: 1,
        title: 'Chicago Noise Rock',
        seedArtists: 'Shellac',
        seedIds: ['shellac'],
        discoveryFilters: {},
        graphData: {
          nodes: [{ id: 'shellac', label: 'Shellac', type: 'artist', group: 0 }],
          links: [],
        },
        synthesisRationale: 'Chicago scene breakdown.',
        centerOffset: { x: 2050, y: 1000 },
        status: 'ready',
        updatedAt: Date.now(),
      },
    ];

    renderZineDetailsPanel({
      scenes: multiScenes,
      overarchingRationale: 'Two fiercely independent American underground scenes bridged by Steve Albini and Ian MacKaye.',
      overarchingZineTitle: 'Underground Blueprint: DC & Chicago',
      isSmallScreen: true,
    });

    const mobilePdfBtn = screen.getByTestId('zine-save-pdf-btn-mobile');
    expect(mobilePdfBtn).toBeInTheDocument();

    let capturedTitle = '';
    printSpy.mockImplementation(() => {
      capturedTitle = document.title;
    });

    fireEvent.click(mobilePdfBtn);
    expect(printSpy).toHaveBeenCalledTimes(1);
    expect(capturedTitle).toBe('Zcene - Underground Blueprint DC & Chicago');
    window.dispatchEvent(new Event('afterprint'));
    expect(document.title).toBe('Fugazi - Zcene');
  });

  it('defines @layer base @media print rules in index.css, removes Tailwind !important viewport locks in GraphPage.tsx, and keeps Deep Cuts visible for multi-page PDF output', () => {
    const cssSrc = fs.readFileSync(path.resolve(__dirname, '../index.css'), 'utf-8');
    expect(cssSrc).toContain('@page');
    expect(cssSrc).toMatch(/@layer base\s*\{\s*@media print\s*\{/);
    expect(cssSrc).toContain('.zine-print-unlock');
    expect(cssSrc).toContain('#magazine-scroll-container');
    expect(cssSrc).toContain('overflow: visible !important;');
    expect(cssSrc).toContain('break-inside: avoid;');
    expect(cssSrc).toContain('break-after: avoid;');
    expect(cssSrc).toContain('background: #ffffff !important;');
    expect(cssSrc).toContain('.zine-print-card > div');
    expect(cssSrc).toContain('opacity: 1 !important;');
    // Multi-column widow & list-intro protections (Pass 3C)
    expect(cssSrc).toMatch(/\.markdown-bio p\s*\{[\s\S]*orphans:\s*3;[\s\S]*widows:\s*3;/);
    expect(cssSrc).toContain('.markdown-bio p:has(+ ul)');
    expect(cssSrc).toMatch(/\.markdown-bio li\s*\{[\s\S]*break-inside:\s*avoid;/);

    // GraphPage desktop magazine <aside> must not use !fixed / !h-screen (which beat unlayered @media print in CSS Cascade Level 5)
    const graphPageSrc = fs.readFileSync(path.resolve(__dirname, '../components/GraphPage.tsx'), 'utf-8');
    expect(graphPageSrc).not.toContain('!fixed !inset-0');
    expect(graphPageSrc).not.toContain('!h-screen');
    expect(graphPageSrc).toContain('print:static print:inset-auto print:w-auto print:h-auto print:block print:overflow-visible');

    // Deep Cuts section heading + artist profile card (bio + discography) remain visible in Zine print DOM
    renderZineDetailsPanel();
    expect(screen.getByTestId('zine-print-deep-cuts-heading')).toHaveTextContent('Deep Cuts: Artist & Label Profiles');
    const cardEl = document.getElementById('magazine-card-fugazi');
    expect(cardEl).not.toBeNull();
    expect(cardEl?.className).toContain('zine-print-card');
    expect(cardEl?.className).not.toContain('print:hidden');
    expect(cardEl).toHaveTextContent('Iconic Washington D.C. post-hardcore band formed by Ian MacKaye.');
    expect(cardEl).toHaveTextContent('Repeater');
  });

  it('hides hero and album audio preview overlays in print and resets scrolled Zine sticky-header pills back to full-size titles', async () => {
    const cssSrc = fs.readFileSync(path.resolve(__dirname, '../index.css'), 'utf-8');
    expect(cssSrc).toContain('[data-testid="audio-preview-button"]');
    expect(cssSrc).toContain('[data-testid^="album-preview-btn-"]');
    expect(cssSrc).toContain('.zine-print-root .zine-print-sticky-pill');
    expect(cssSrc).toContain('.zine-print-root .zine-print-card-title');

    const { unmount } = render(
      <>
        <AudioPreviewPlayer
          nodeId="fugazi"
          artistName="Fugazi"
          previewUrl="https://audio-ssl.itunes.apple.com/preview.m4a"
          previewTrackName="Waiting Room"
        />
        <AlbumAudioPreviewButton
          nodeId="fugazi"
          albumIndex={0}
          artistName="Fugazi"
          albumName="Repeater"
        />
      </>
    );

    const heroPreviewBtn = screen.getByTestId('audio-preview-button');
    expect(heroPreviewBtn.className).toContain('print:hidden');
    const albumPreviewBtn = screen.getByTestId('album-preview-btn-0');
    expect(albumPreviewBtn.className).toContain('print:hidden');
    unmount();

    renderZineDetailsPanel();
    const scrollContainer = document.getElementById('magazine-scroll-container')!;
    const cardEl = document.getElementById('magazine-card-fugazi')!;
    const sentinel = cardEl.querySelector('[data-testid="zine-header-sentinel"]') as HTMLElement | null;
    expect(sentinel).not.toBeNull();

    vi.spyOn(scrollContainer, 'getBoundingClientRect').mockReturnValue({
      top: 0, left: 0, right: 800, bottom: 600, width: 800, height: 600, x: 0, y: 0, toJSON: () => {},
    });
    vi.spyOn(sentinel!, 'getBoundingClientRect').mockReturnValue({
      top: -120, left: 0, right: 600, bottom: -119, width: 600, height: 1, x: 0, y: -120, toJSON: () => {},
    });

    // Simulate card scrolled above the viewport so Zine sticky pill activates
    await act(async () => {
      fireEvent.scroll(scrollContainer);
      await new Promise((resolve) => setTimeout(resolve, 60));
    });

    const stickyAnchor = cardEl.querySelector('[data-testid="zine-sticky-pill-anchor"]') as HTMLElement | null;
    const stickyPillOverlay = cardEl.querySelector('[data-testid="zine-sticky-pill"]') as HTMLElement | null;
    const staticHeader = cardEl.querySelector('.zine-print-sticky-pill') as HTMLElement | null;
    const cardTitle = cardEl.querySelector('.zine-print-card-title') as HTMLElement | null;
    expect(stickyAnchor).not.toBeNull();
    expect(stickyAnchor?.className).toContain('print:hidden');
    expect(stickyPillOverlay?.className).toContain('opacity-100');
    expect(staticHeader).not.toBeNull();
    expect(cardTitle).not.toBeNull();
    expect(cardTitle?.className).toContain('text-3xl');
    expect(cardTitle?.className).toContain('lg:text-5xl');
  });

  it('keeps eyebrow pill rows glued to their headings via .zine-print-section-header across Multi-Scene and Single-Scene Zine views', () => {
    const cssSrc = fs.readFileSync(path.resolve(__dirname, '../index.css'), 'utf-8');
    expect(cssSrc).toMatch(/\.zine-print-root\s+\.zine-print-section-header\s*\{[\s\S]*break-inside:\s*avoid;[\s\S]*break-after:\s*avoid;/);

    const multiScenes: ProjectScene[] = [
      {
        sceneId: 'scene-1',
        sceneIndex: 0,
        title: 'Hardcore',
        seedArtists: 'Madball',
        seedIds: ['madball'],
        discoveryFilters: {},
        graphData: sampleGraph,
        synthesisRationale: 'NYHC scene breakdown.',
        centerOffset: { x: 1000, y: 1000 },
        status: 'ready',
        updatedAt: Date.now(),
      },
      {
        sceneId: 'scene-2',
        sceneIndex: 1,
        title: 'Bridge Scene 2',
        seedArtists: 'Madball::Beethoven',
        seedIds: ['madball', 'beethoven'],
        discoveryFilters: {},
        graphData: {
          nodes: [{ id: 'beethoven', label: 'Ludwig van Beethoven', type: 'artist', group: 0 }],
          links: [],
        },
        synthesisRationale: 'Crossover bridge breakdown.',
        centerOffset: { x: 2050, y: 1000 },
        status: 'ready',
        updatedAt: Date.now(),
      },
    ];

    const { unmount } = renderZineDetailsPanel({
      scenes: multiScenes,
      overarchingRationale: 'Overarching bridge essay across scenes.',
      overarchingZineTitle: 'Hardcore & Classical',
    });

    const overarchingSection = screen.getByTestId('overarching-zine-section');
    const overarchingHeaderWrapper = overarchingSection.querySelector('.zine-print-section-header');
    expect(overarchingHeaderWrapper).not.toBeNull();
    expect(overarchingHeaderWrapper?.textContent).toContain('OVERARCHING ZINE');
    expect(overarchingHeaderWrapper?.querySelector('[data-testid="zine-heading-overarching"]')).not.toBeNull();

    const scene2Section = screen.getByTestId('zine-scene-section-scene-2');
    const scene2HeaderWrapper = scene2Section.querySelector('.zine-print-section-header');
    expect(scene2HeaderWrapper).not.toBeNull();
    expect(scene2HeaderWrapper?.textContent).toContain('ROOTSMadball');
    expect(scene2HeaderWrapper?.querySelector('[data-testid="zine-heading-scene-2"]')).not.toBeNull();

    unmount();

    // Single-Scene Zine primary header & subhead wrapper parity
    renderZineDetailsPanel({
      projectName: 'Fugazi',
      scenes: [
        {
          sceneId: 'scene-1',
          sceneIndex: 0,
          title: 'DC Post-Hardcore',
          curatedSceneName: 'Dischord Blueprint',
          seedArtists: 'Fugazi',
          seedIds: ['fugazi'],
          discoveryFilters: {},
          graphData: sampleGraph,
          synthesisRationale: sampleGraph.synthesisRationale,
          centerOffset: { x: 1000, y: 1000 },
          status: 'ready',
          updatedAt: Date.now(),
        },
      ],
    });

    const singleHeading = screen.getByTestId('zine-heading-overarching');
    const singlePrimaryWrapper = singleHeading.closest('.zine-print-section-header');
    expect(singlePrimaryWrapper).not.toBeNull();
    expect(singlePrimaryWrapper?.textContent).toMatch(/\d+\s+ROOT/);

    const singleSubhead = screen.getByTestId('zine-heading-scene-1');
    const singleSubheadWrapper = singleSubhead.closest('.zine-print-section-header');
    expect(singleSubheadWrapper).not.toBeNull();
    expect(singleSubheadWrapper?.textContent).toContain('ROOTSFugazi');
  });

  it('exports Two-Tier Spatial Contract tokens in LayoutSizes and wires them across Tier 1 and Tier 2 surfaces', () => {
    expect(LayoutSizes.shellRailX).toBe('px-4');
    expect(LayoutSizes.workspaceFrame).toBe('px-4 pb-4 gap-4');
    expect(LayoutSizes.subpageContainer).toBe('container mx-auto px-4 sm:px-6 lg:px-8');
    expect(LayoutSizes.zineCanvasPadding).toBe('px-4 md:px-6 lg:px-8');
    expect(LayoutSizes.zineEditorialMax).toBe('max-w-[1400px] mx-auto');
    expect(LayoutSizes.cratesMainPadding).toBe('pt-7 sm:pt-8 pb-24 sm:pb-32');
    expect(LayoutSizes.cratesHeadingStack).toBe('space-y-4 sm:space-y-5');
    expect(LayoutSizes.cratesGridTopClearance).toBe('pt-6');
    expect(LayoutSizes.subpageMainPadding).toBe('py-7 sm:py-8');
    expect(LayoutSizes.subpageHeaderShell).toBe('shrink-0 relative z-[100] bg-background-dark md:border-b md:border-zinc-800');

    const headerSrc = fs.readFileSync(path.resolve(__dirname, '../components/Header.tsx'), 'utf-8');
    const homeSrc = fs.readFileSync(path.resolve(__dirname, '../components/HomePage.tsx'), 'utf-8');
    const dashSrc = fs.readFileSync(path.resolve(__dirname, '../components/Dashboard.tsx'), 'utf-8');
    const graphSrc = fs.readFileSync(path.resolve(__dirname, '../components/GraphPage.tsx'), 'utf-8');
    const analyticsSrc = fs.readFileSync(path.resolve(__dirname, '../components/UsageAnalyticsPage.tsx'), 'utf-8');
    const trashSrc = fs.readFileSync(path.resolve(__dirname, '../components/TrashPage.tsx'), 'utf-8');
    const termsSrc = fs.readFileSync(path.resolve(__dirname, '../components/TermsPage.tsx'), 'utf-8');
    const docsSrc = fs.readFileSync(path.resolve(__dirname, '../components/ui/DocsSidebarNav.tsx'), 'utf-8');

    expect(headerSrc).toContain('LayoutSizes.shellRailX');
    expect(homeSrc).toContain('LayoutSizes.shellRailX');
    expect(homeSrc).toContain('LayoutSizes.topHeader');
    expect(dashSrc).toContain('w-full ${LayoutSizes.shellRailX} ${LayoutSizes.cratesMainPadding}');
    expect(dashSrc).toContain('LayoutSizes.cratesHeadingStack');
    expect(dashSrc).toContain('LayoutSizes.cratesGridTopClearance');
    expect(graphSrc).toContain('LayoutSizes.workspaceFrame');
    expect(analyticsSrc).toContain('LayoutSizes.subpageContainer');
    expect(trashSrc).toContain('LayoutSizes.subpageContainer');
    expect(termsSrc).toContain('LayoutSizes.subpageContainer');
    expect(docsSrc).toContain('LayoutSizes.subpageContainer');
  });

  it('decouples desktop Zine sticky toolbar onto the px-4 App Shell rail while preserving centered editorial spread margins', () => {
    renderZineDetailsPanel({ isSmallScreen: false });

    const desktopToolbar = screen.getByTestId('zine-toolbar-desktop');
    const toolbarClasses = desktopToolbar.className.split(/\s+/);
    expect(toolbarClasses).toContain('px-4');
    expect(toolbarClasses).not.toContain('lg:px-8');
    expect(desktopToolbar.firstElementChild?.className).not.toContain('max-w-[1400px]');

    const scrollContainer = document.getElementById('magazine-scroll-container')!;
    const scrollClasses = scrollContainer.className.split(/\s+/);
    expect(scrollClasses).toContain('px-4');
    expect(scrollClasses).toContain('md:px-6');
    expect(scrollClasses).toContain('lg:px-8');

    const cardsContainer = screen.getByTestId('deep-cut-cards-container');
    expect(cardsContainer.className).toContain('max-w-[1400px]');
    expect(cardsContainer.className).toContain('mx-auto');
  });

  it('gives Zine artist card display titles descender-safe leading-[1.08] and syncs @media print line-height', () => {
    renderZineDetailsPanel();

    const cardEl = document.getElementById('magazine-card-fugazi')!;
    const cardTitle = cardEl.querySelector('.zine-print-card-title') as HTMLElement;
    const titleClasses = cardTitle.className.split(/\s+/);
    expect(titleClasses).toContain('leading-[1.08]');
    expect(titleClasses).not.toContain('leading-[0.9]');

    const expandedPills = cardEl.querySelector('[data-testid="zine-expanded-pills"]') as HTMLElement;
    expect(expandedPills.className.split(/\s+/)).toContain('mt-1.5');

    const stickyPillTitle = cardEl.querySelector('[data-testid="zine-sticky-pill"] span.text-base') as HTMLElement;
    expect(stickyPillTitle.className.split(/\s+/)).toContain('leading-snug');

    const cssSrc = fs.readFileSync(path.resolve(__dirname, '../index.css'), 'utf-8');
    expect(cssSrc).toMatch(/\.zine-print-root\s+\.zine-print-card-title\s*\{[\s\S]*line-height:\s*1\.08\s*!important;/);
  });

  it('adds print:hidden to floating graph snippets and OnboardingTooltip, wires isMagazineViewOpen into GraphPage, and clears active snippets when Zine opens', async () => {
    const graphPageSrc = fs.readFileSync(path.resolve(__dirname, '../components/GraphPage.tsx'), 'utf-8');
    const wiredMatches = graphPageSrc.match(/<MusicGraph[^>]*isMagazineViewOpen=\{isMagazineViewOpen\}/g) || [];
    expect(wiredMatches.length).toBeGreaterThanOrEqual(2);

    const origResizeObserver = global.ResizeObserver;
    const origMatchMedia = window.matchMedia;
    global.ResizeObserver = class {
      private cb: ResizeObserverCallback;
      constructor(cb: ResizeObserverCallback) {
        this.cb = cb;
      }
      observe(target: Element) {
        this.cb(
          [
            {
              target,
              contentRect: {
                width: 1280,
                height: 800,
                top: 0,
                left: 0,
                bottom: 800,
                right: 1280,
                x: 0,
                y: 0,
                toJSON: () => ({}),
              },
            } as ResizeObserverEntry,
          ],
          this as any
        );
      }
      unobserve() {}
      disconnect() {}
    } as any;
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: query.includes('min-width: 768px'),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });

    try {
      const glassjawNode: Node = {
        id: 'glassjaw',
        label: 'Glassjaw',
        type: 'artist',
        isSeed: true,
        group: 1,
        x: 500,
        y: 500,
      };
      const glassjawGraph: GraphData = {
        nodes: [glassjawNode],
        links: [],
      };
      const glassjawDetails = new Map<string, NodeDetails>([
        [
          'glassjaw',
          {
            artist: 'Glassjaw',
            recommendationReason: 'Glassjaw fused Long Island post-hardcore with feral melodic tension.',
            summary: 'Post-hardcore icons from Hempstead, New York.',
            details: { artist: 'Glassjaw', genre: 'Post-Hardcore', origin: 'New York, USA', founded: '1993' },
            discography: [],
            links: [],
          } as any,
        ],
      ]);
      const allTrueFilters = {
        seed: true,
        recommended: true,
        label: true,
        genre: true,
        country: true,
        founded: true,
      };
      const legendConfig = {
        seed: { label: 'Root', shape: <span /> },
        recommended: { label: 'Artist', shape: <span /> },
        label: { label: 'Label', shape: <span /> },
        genre: { label: 'Genre', shape: <span /> },
        country: { label: 'Origin', shape: <span /> },
        founded: { label: 'Founded', shape: <span /> },
      };
      const legendOrder: Array<keyof typeof allTrueFilters> = ['seed', 'recommended', 'label', 'genre', 'country', 'founded'];

      // 1. Desktop pinned snippet has print:hidden, clears on Zine open, and stays dismissed on close
      const desktopRender = render(
        <MusicGraph
          data={glassjawGraph}
          libraryArtists={[]}
          seedArtists={['Glassjaw']}
          activeNodes={[glassjawNode]}
          pinnedNodes={new Set()}
          onNodeClick={vi.fn()}
          selectedNode={glassjawNode}
          isPassiveSelection={false}
          isSmallScreen={false}
          isMagazineViewOpen={false}
          activeFilters={allTrueFilters}
          searchQuery=""
          setSearchQuery={vi.fn()}
          toggleFilter={vi.fn()}
          legendConfig={legendConfig}
          legendOrder={legendOrder}
          detailsCache={glassjawDetails}
          isActive={true}
        />
      );

      await waitFor(() => expect(desktopRender.container.querySelectorAll('g.node-element').length).toBeGreaterThanOrEqual(1));
      const desktopNodeEl = Array.from(desktopRender.container.querySelectorAll('g.node-element')).find(el =>
        el.textContent?.includes('Glassjaw')
      )!;
      fireEvent.click(desktopNodeEl);

      const desktopTooltip = await screen.findByTestId('musicgraph-desktop-hover-tooltip');
      expect(desktopTooltip.className).toContain('print:hidden');
      expect(desktopTooltip.textContent).toContain('Glassjaw fused Long Island post-hardcore');

      desktopRender.rerender(
        <MusicGraph
          data={glassjawGraph}
          libraryArtists={[]}
          seedArtists={['Glassjaw']}
          activeNodes={[glassjawNode]}
          pinnedNodes={new Set()}
          onNodeClick={vi.fn()}
          selectedNode={glassjawNode}
          isPassiveSelection={false}
          isSmallScreen={false}
          isMagazineViewOpen={true}
          activeFilters={allTrueFilters}
          searchQuery=""
          setSearchQuery={vi.fn()}
          toggleFilter={vi.fn()}
          legendConfig={legendConfig}
          legendOrder={legendOrder}
          detailsCache={glassjawDetails}
          isActive={true}
        />
      );
      await waitFor(() => {
        expect(screen.queryByTestId('musicgraph-desktop-hover-tooltip')).toBeNull();
      });

      desktopRender.rerender(
        <MusicGraph
          data={glassjawGraph}
          libraryArtists={[]}
          seedArtists={['Glassjaw']}
          activeNodes={[glassjawNode]}
          pinnedNodes={new Set()}
          onNodeClick={vi.fn()}
          selectedNode={glassjawNode}
          isPassiveSelection={false}
          isSmallScreen={false}
          isMagazineViewOpen={false}
          activeFilters={allTrueFilters}
          searchQuery=""
          setSearchQuery={vi.fn()}
          toggleFilter={vi.fn()}
          legendConfig={legendConfig}
          legendOrder={legendOrder}
          detailsCache={glassjawDetails}
          isActive={true}
        />
      );
      await waitFor(() => {
        expect(screen.queryByTestId('musicgraph-desktop-hover-tooltip')).toBeNull();
      });
      desktopRender.unmount();

      // 2. Mobile banner has print:hidden and clears when Zine opens
      const mobileRender = render(
        <MusicGraph
          data={glassjawGraph}
          libraryArtists={[]}
          seedArtists={['Glassjaw']}
          activeNodes={[glassjawNode]}
          pinnedNodes={new Set()}
          onNodeClick={vi.fn()}
          selectedNode={null}
          isPassiveSelection={false}
          isSmallScreen={true}
          isMagazineViewOpen={false}
          activeFilters={allTrueFilters}
          searchQuery=""
          setSearchQuery={vi.fn()}
          toggleFilter={vi.fn()}
          legendConfig={legendConfig}
          legendOrder={legendOrder}
          detailsCache={glassjawDetails}
          isActive={true}
        />
      );

      await waitFor(() => expect(mobileRender.container.querySelectorAll('g.node-element').length).toBeGreaterThanOrEqual(1));
      const mobileNodeEl = Array.from(mobileRender.container.querySelectorAll('g.node-element')).find(el =>
        el.textContent?.includes('Glassjaw')
      )!;
      fireEvent.click(mobileNodeEl);

      const mobileBanner = await screen.findByTestId('musicgraph-mobile-banner');
      expect(mobileBanner.className).toContain('print:hidden');

      mobileRender.rerender(
        <MusicGraph
          data={glassjawGraph}
          libraryArtists={[]}
          seedArtists={['Glassjaw']}
          activeNodes={[glassjawNode]}
          pinnedNodes={new Set()}
          onNodeClick={vi.fn()}
          selectedNode={null}
          isPassiveSelection={false}
          isSmallScreen={true}
          isMagazineViewOpen={true}
          activeFilters={allTrueFilters}
          searchQuery=""
          setSearchQuery={vi.fn()}
          toggleFilter={vi.fn()}
          legendConfig={legendConfig}
          legendOrder={legendOrder}
          detailsCache={glassjawDetails}
          isActive={true}
        />
      );
      await waitFor(() => {
        expect(screen.queryByTestId('musicgraph-mobile-banner')).toBeNull();
      });
      mobileRender.unmount();

      // 3. OnboardingTooltip portal container carries print:hidden
      const anchorEl = document.createElement('button');
      anchorEl.getBoundingClientRect = () => ({
        top: 100, left: 100, right: 180, bottom: 140, width: 80, height: 40, x: 100, y: 100, toJSON: () => {},
      });
      document.body.appendChild(anchorEl);
      const anchorRef = { current: anchorEl };

      const tipRender = render(
        <OnboardingTooltip
          isVisible={true}
          content="Walkthrough tip"
          position="bottom"
          anchorRef={anchorRef}
        />
      );
      const tipText = screen.getByText('Walkthrough tip');
      const tipPortalRoot = tipText.closest('[data-testid="onboarding-tooltip"]') as HTMLElement | null;
      expect(tipPortalRoot).not.toBeNull();
      expect(tipPortalRoot!.className).toContain('z-[80]');
      expect(tipPortalRoot!.className).toContain('print:hidden');
      tipRender.unmount();
      anchorEl.remove();
    } finally {
      global.ResizeObserver = origResizeObserver;
      Object.defineProperty(window, 'matchMedia', {
        writable: true,
        configurable: true,
        value: origMatchMedia,
      });
    }
  });

  it('truly disables multicol, collapses editorial grid/block wrappers, constrains Page 1 budget, disables print animations, and forces hero img opacity: 1 in @media print', () => {
    const cssSrc = fs.readFileSync(path.resolve(__dirname, '../index.css'), 'utf-8');
    expect(cssSrc).toMatch(/\.zine-print-root\s+\.markdown-bio\s*\{[\s\S]*columns:\s*auto\s*!important;[\s\S]*column-count:\s*auto\s*!important;/);
    expect(cssSrc).not.toMatch(/\.zine-print-root\s+\.markdown-bio\s*\{[\s\S]*columns:\s*1\s*!important;/);
    expect(cssSrc).toContain('.zine-print-root [data-testid^="zine-editorial-grid-"],');
    expect(cssSrc).toContain('.zine-print-root [data-testid^="zine-editorial-block-"],');
    expect(cssSrc).toMatch(/\.zine-print-root\s+\.zine-print-section-header\s*>\s*div\s*\{[\s\S]*display:\s*block\s*!important;/);
    expect(cssSrc).toMatch(/\.zine-print-root,\s*\.zine-print-root\s*\*\s*\{[\s\S]*animation:\s*none\s*!important;[\s\S]*transition:\s*none\s*!important;/);
    expect(cssSrc).toMatch(/\.zine-print-root\s+h1\[data-testid\^="zine-heading-"\]\s*\{[\s\S]*font-size:\s*24pt\s*!important;/);
    expect(cssSrc).toMatch(/\.zine-print-root\s+h2\[data-testid\^="zine-heading-"\]\s*\{[\s\S]*font-size:\s*17pt\s*!important;/);
    expect(cssSrc).toMatch(/\.zine-print-root\s+figure\[data-testid\^="zine-image-figure-"\]\s*\{[\s\S]*max-width:\s*115mm\s*!important;/);
    expect(cssSrc).toMatch(/\.zine-print-root\s+img\[data-zine-hero-img="true"\]\s*\{[\s\S]*opacity:\s*1\s*!important;/);
  });

  it('keeps synchronous window.print() fast-path for already-complete (including broken) hero images and avoids any 2.5s stall', () => {
    const illustratedScenes: ProjectScene[] = [
      {
        sceneId: 'scene-1',
        sceneIndex: 0,
        title: 'DC Post-Hardcore',
        seedArtists: 'Fugazi',
        seedIds: ['fugazi'],
        discoveryFilters: {},
        graphData: sampleGraph,
        synthesisRationale: sampleGraph.synthesisRationale,
        zineImages: [
          { url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/800px-Fugazi.jpg', caption: 'Fugazi' },
        ],
        zineAutoImagesSeeded: true,
        centerOffset: { x: 1000, y: 1000 },
        status: 'ready',
        updatedAt: Date.now(),
      },
    ];

    renderZineDetailsPanel({
      scenes: illustratedScenes,
      zineAutoImagesSeeded: true,
    });

    const heroImg = document.querySelector('img[data-zine-hero-img="true"]') as HTMLImageElement;
    expect(heroImg).not.toBeNull();
    expect(heroImg.getAttribute('loading')).toBe('lazy');

    // Simulate an already-complete broken image (complete: true, naturalWidth: 0)
    Object.defineProperty(heroImg, 'complete', { value: true, configurable: true });
    Object.defineProperty(heroImg, 'naturalWidth', { value: 0, configurable: true });
    const decodeSpy = vi.fn().mockResolvedValue(undefined);
    heroImg.decode = decodeSpy;

    const addEventSpy = vi.spyOn(heroImg, 'addEventListener');

    const saveBtn = screen.getByTestId('zine-save-pdf-btn');
    fireEvent.click(saveBtn);

    // Must flip to eager/sync, NEVER attach load/error listeners, and print synchronously with zero stall
    expect(heroImg.getAttribute('loading')).toBe('eager');
    expect(heroImg.decoding).toBe('sync');
    expect(addEventSpy).not.toHaveBeenCalledWith('load', expect.anything(), expect.anything());
    expect(addEventSpy).not.toHaveBeenCalledWith('error', expect.anything(), expect.anything());
    expect(decodeSpy).not.toHaveBeenCalled();
    expect(printSpy).toHaveBeenCalledTimes(1);
    expect(saveBtn).not.toBeDisabled();
    expect(saveBtn).toHaveTextContent('Save as PDF');
    window.dispatchEvent(new Event('afterprint'));
  });

  it('flips lazy hero images to eager, shows Preparing... state while waiting for load + decode(), and prints cleanly when ready', async () => {
    const illustratedScenes: ProjectScene[] = [
      {
        sceneId: 'scene-1',
        sceneIndex: 0,
        title: 'DC Post-Hardcore',
        seedArtists: 'Fugazi',
        seedIds: ['fugazi'],
        discoveryFilters: {},
        graphData: sampleGraph,
        synthesisRationale: sampleGraph.synthesisRationale,
        zineImages: [
          { url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/800px-Fugazi.jpg', caption: 'Fugazi' },
        ],
        zineAutoImagesSeeded: true,
        centerOffset: { x: 1000, y: 1000 },
        status: 'ready',
        updatedAt: Date.now(),
      },
    ];

    renderZineDetailsPanel({
      scenes: illustratedScenes,
      zineAutoImagesSeeded: true,
    });

    const heroImg = document.querySelector('img[data-zine-hero-img="true"]') as HTMLImageElement;
    expect(heroImg).not.toBeNull();
    Object.defineProperty(heroImg, 'complete', { value: false, configurable: true });
    Object.defineProperty(heroImg, 'naturalWidth', { value: 0, configurable: true });

    let resolveDecode!: () => void;
    const decodePromise = new Promise<void>((resolve) => {
      resolveDecode = resolve;
    });
    const decodeSpy = vi.fn(() => decodePromise);
    heroImg.decode = decodeSpy;

    const saveBtn = screen.getByTestId('zine-save-pdf-btn');
    fireEvent.click(saveBtn);

    // Immediately flipped to eager and showing Preparing... disabled state before print fires
    expect(heroImg.getAttribute('loading')).toBe('eager');
    expect(saveBtn).toBeDisabled();
    expect(saveBtn).toHaveAttribute('aria-busy', 'true');
    expect(saveBtn).toHaveTextContent('Preparing...');
    expect(printSpy).not.toHaveBeenCalled();

    // Load finishes -> awaits decode()
    Object.defineProperty(heroImg, 'complete', { value: true, configurable: true });
    Object.defineProperty(heroImg, 'naturalWidth', { value: 800, configurable: true });
    fireEvent.load(heroImg);
    expect(decodeSpy).toHaveBeenCalledTimes(1);
    expect(printSpy).not.toHaveBeenCalled();

    // Decode finishes -> button restores and window.print() fires
    await act(async () => {
      resolveDecode();
      await Promise.resolve();
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(printSpy).toHaveBeenCalledTimes(1);
    });
    expect(saveBtn).not.toBeDisabled();
    expect(saveBtn).toHaveTextContent('Save as PDF');
    window.dispatchEvent(new Event('afterprint'));
  });

  it('bounds pre-print image wait with timeout fallback so printing never hangs', async () => {
    vi.useFakeTimers();
    try {
      const container = document.createElement('div');
      const img = document.createElement('img');
      img.setAttribute('data-zine-hero-img', 'true');
      img.setAttribute('loading', 'lazy');
      Object.defineProperty(img, 'complete', { value: false, configurable: true });
      container.appendChild(img);

      const pending = prepareZineHeroImagesForPrint(container, 2500);
      expect(pending).not.toBeNull();
      expect(img.getAttribute('loading')).toBe('eager');
      expect(img.decoding).toBe('sync');

      let resolved = false;
      pending!.then(() => {
        resolved = true;
      });

      await act(async () => {
        vi.advanceTimersByTime(2499);
        await Promise.resolve();
      });
      expect(resolved).toBe(false);

      await act(async () => {
        vi.advanceTimersByTime(1);
        await pending;
      });
      expect(resolved).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
