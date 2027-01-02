import React from 'react';
import fs from 'fs';
import path from 'path';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom';
import { where, documentId } from 'firebase/firestore';
import GraphPage from '../components/GraphPage';
import { DetailsPanel } from '../components/DetailsPanel';
import { InputSizes } from '../components/DesignSystem';
import { Pill, type PillTone, type PillVariant, type PillSize } from '../components/ui/Primitives';
import { ProjectStatusBadge } from '../components/ui/ProjectMetrics';
import { searchGlobalArtistSuggestions, clearPrefixSuggestionCache, getPrimaryGenreLabel, normalizeArtistId, normalizeArtistMatchKey, stripCountrySlug } from '../services/artistCacheService';
import {
  buildArtistSearchTokens,
  pickPrimarySearchToken,
  matchesAllArtistQueryWords,
} from '../shared/artistSearchTokens';
import {
  graduateCustomizedBridgeSceneTitle,
  isDraftUntouchedBridgeAtIndex,
  reconcileDraftBridgeScenes,
  renumberDefaultBridgeScenes,
  reorderDraftScenesWithBridgeReconcile,
  pruneDanglingAutoBridgesAfterRemoval,
  pruneEmptyDraftScenes,
  formatDismissedBridgePairKey,
} from '../utils/sceneUiUtils';
import { createEmptyProjectScene, isCanonicalSeedMatch, normalizeProjectScene, shiftSceneClusterCoordinates, toSeedArtistsArray, toSeedArtistsString } from '../shared/multiSceneUtils';

const mockGetDocs = vi.fn();
const mockGetDoc = vi.fn();

vi.mock('firebase/firestore', async (importOriginal) => {
  const actual: any = await importOriginal();
  return {
    ...actual,
    collection: vi.fn((_db, ...segments) => ({ path: segments.join('/') })),
    doc: vi.fn((_db, ...segments) => ({ path: segments.join('/') })),
    getDocs: (...args: any[]) => mockGetDocs(...args),
    getDoc: (...args: any[]) => mockGetDoc(...args),
    setDoc: vi.fn(),
    updateDoc: vi.fn(),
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

describe('V44 ROOTS Panel Section Hierarchy & h-10 Input Standardization', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query) => ({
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

    global.ResizeObserver = class {
      observe() { }
      unobserve() { }
      disconnect() { }
    } as any;
  });

  const baseProps: any = {
    data: { nodes: [], links: [] },
    baseGraph: null,
    libraryArtists: [
      { name: 'Dashboard Confessional', playCount: 10, dateAdded: new Date() },
      { name: 'Rocking Horse Winner', playCount: 5, dateAdded: new Date() }
    ],
    seedArtists: 'Dashboard Confessional',
    onRegenerate: vi.fn(),
    isLoading: false,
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
    user: null,
    profile: null,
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
        customName: 'Scene 1',
        seedArtists: ['Dashboard Confessional'],
        graphData: { nodes: [], links: [] },
      }
    ],
    activeSceneId: 'scene-1',
    onSelectScene: vi.fn(),
    onAddScene: vi.fn(),
  };

  it('renders + Add Scene with canonical Secondary Button styling, crisp active Scene card contrast, and h-7 Library header utility styling', () => {
    const onInsertCrossoverScene = vi.fn();
    const { rerender } = render(<GraphPage {...baseProps} onInsertCrossoverScene={onInsertCrossoverScene} />);

    // 1. + Add Scene uses canonical full-width Secondary Button (<Button variant="secondary" fullWidth />)
    const addSceneBtn = screen.getByTestId('add-scene-button');
    expect(addSceneBtn).toBeInTheDocument();
    expect(addSceneBtn.className).toContain('w-full');
    expect(addSceneBtn.className).toContain('rounded-xl');
    expect(addSceneBtn.className).toContain('text-sm');
    expect(addSceneBtn.className).toContain('border-zinc-700');
    expect(addSceneBtn.className).toContain('bg-zinc-900');
    expect(addSceneBtn.className).toContain('leading-none');
    expect(addSceneBtn.className).not.toContain('h-7');

    // 1b. Active Scene card stays on calm true-black bg-zinc-950 with neutral zinc border (no full-card yellow outline), circular stop badge, and omits per-card root count pills
    const activeSceneCard = screen.getByTestId('scene-pill-scene-1');
    expect(activeSceneCard.className).toContain('bg-zinc-950');
    expect(activeSceneCard.className).toContain('border-zinc-700');
    expect(activeSceneCard.className).not.toContain('border-primary');
    expect(activeSceneCard.className).not.toContain('bg-zinc-800/60');
    expect(screen.getByTestId('scene-stop-badge-scene-1').className).toContain('rounded-full');
    expect(screen.queryByTestId('scene-root-count-scene-1')).not.toBeInTheDocument();

    // 2. Single global Library button in the pinned SCENES top bar
    const libraryBtn = screen.getByTitle('Open Music Library');
    expect(libraryBtn).toBeInTheDocument();
    expect(libraryBtn.className).toContain('h-7');
    expect(libraryBtn.className).toContain('rounded-xl');
    expect(libraryBtn.className).toContain('text-[11px]');
    expect(libraryBtn.className).toContain('leading-none');
    expect(libraryBtn).toHaveTextContent('Library');
    expect(libraryBtn).toHaveTextContent('2'); // Badge count from libraryArtists.length

    // 3. Permanently pinned Create Zcene CTA footer sits outside scroll stack
    expect(screen.getByTestId('roots-pinned-cta-footer')).toBeInTheDocument();

    // 4. Smart + Add Crossover connector appears between 2 disjoint draft scenes and suppresses once shared-root Crossover is spliced
    rerender(
      <GraphPage
        {...baseProps}
        seedArtists="Madball"
        onInsertCrossoverScene={onInsertCrossoverScene}
        scenes={[
          { sceneId: 'scene-1', title: 'Scene 1', seedArtists: 'Madball', graphData: { nodes: [], links: [] } },
          { sceneId: 'scene-2', title: 'Scene 2', seedArtists: 'Radiohead', graphData: { nodes: [], links: [] } },
        ]}
        activeSceneId="scene-1"
      />
    );
    const crossoverBtn = screen.getByTestId('add-crossover-after-scene-1');
    expect(crossoverBtn).toHaveTextContent('Add Bridge Scene');
    expect(crossoverBtn).toHaveTextContent('Connect Madball & Radiohead');
    expect(crossoverBtn).toHaveTextContent('join_inner');
    expect(crossoverBtn.getAttribute('data-crossover-tier')).toBe('elevated');
    expect(crossoverBtn.className).toContain('border-dashed');
    expect(crossoverBtn.className).toContain('border-zinc-700/80');
    expect(crossoverBtn.className).toContain('bg-zinc-950/60');
    expect(crossoverBtn.className).toContain('focus-visible:ring-primary');
    expect(crossoverBtn.className).not.toContain('border-primary/45');
    expect(crossoverBtn.className).not.toContain('bg-primary/');
    const crossoverAction = screen.getByTestId('add-crossover-action-scene-1');
    expect(crossoverAction.className).toContain('w-8 h-8');
    expect(crossoverAction.className).toContain('rounded-xl');
    expect(crossoverAction.className).toContain('border-zinc-700/80');
    expect(crossoverAction.className).toContain('bg-zinc-900');
    expect(crossoverAction.className).toContain('text-zinc-400');
    expect(crossoverAction.className).not.toContain('border-primary');
    expect(crossoverAction.className).not.toContain('bg-primary');
    fireEvent.click(crossoverBtn);
    expect(onInsertCrossoverScene).toHaveBeenCalledWith('scene-1', 'scene-2');

    // Finished 3-scene triptych suppresses both redundant connectors around Crossover
    const triptychDraftScenes = [
      { sceneId: 'scene-1', title: 'Scene 1', seedArtists: 'Madball', discoveryFilters: { includeOrigins: ['United States'], includeGenres: ['Hardcore'] }, graphData: { nodes: [], links: [] } },
      { sceneId: 'scene-2', title: 'Crossover', customName: 'Crossover', seedArtists: 'Madball::Radiohead', graphData: { nodes: [], links: [] } },
      { sceneId: 'scene-3', title: 'Scene 3', seedArtists: 'Radiohead', graphData: { nodes: [], links: [] } },
    ];
    rerender(
      <GraphPage
        {...baseProps}
        seedArtists="Madball::Radiohead"
        onInsertCrossoverScene={onInsertCrossoverScene}
        scenes={triptychDraftScenes}
        activeSceneId="scene-2"
      />
    );
    expect(screen.queryByTestId('add-crossover-after-scene-1')).not.toBeInTheDocument();
    expect(screen.queryByTestId('add-crossover-after-scene-2')).not.toBeInTheDocument();
    // All Scene card headers stay clean without per-card root-count pills (including multi-root Crossover)
    expect(screen.queryByTestId('scene-root-count-scene-1')).not.toBeInTheDocument();
    expect(screen.queryByTestId('scene-root-count-scene-2')).not.toBeInTheDocument();
    expect(screen.queryByTestId('scene-root-count-scene-3')).not.toBeInTheDocument();
    // Collapsed Scene 1 wraps artists with 3-line clamp and renders quiet 2 Anchors micro-line with balanced vertical rhythm; 0-anchor Scene 3 renders none
    const scene1Subtitle = screen.getByTestId('scene-roots-subtitle-scene-1');
    expect(scene1Subtitle.className).toContain('line-clamp-3');
    expect(scene1Subtitle.parentElement?.className).toContain('space-y-1.5');
    expect(screen.getByTestId('scene-anchors-summary-scene-1')).toHaveTextContent('2 Anchors');
    expect(screen.queryByTestId('scene-anchors-summary-scene-3')).not.toBeInTheDocument();

    // Board-wide deduplicated root artist parity lives in ROOTS header/mobile tab without duplicating a badge inside the Create Zcene CTA
    expect(screen.getByTestId('roots-mobile-tab-count')).toHaveTextContent('2');
    expect(screen.queryByTestId('roots-cta-count')).not.toBeInTheDocument();

    rerender(
      <GraphPage
        {...baseProps}
        seedArtists="Madball"
        onInsertCrossoverScene={onInsertCrossoverScene}
        scenes={triptychDraftScenes}
        activeSceneId="scene-1"
      />
    );
    expect(screen.getByTestId('roots-mobile-tab-count')).toHaveTextContent('2');
    expect(screen.queryByTestId('roots-cta-count')).not.toBeInTheDocument();

    rerender(
      <GraphPage
        {...baseProps}
        seedArtists="Radiohead"
        onInsertCrossoverScene={onInsertCrossoverScene}
        scenes={triptychDraftScenes}
        activeSceneId="scene-3"
      />
    );
    expect(screen.getByTestId('roots-mobile-tab-count')).toHaveTextContent('2');
    expect(screen.queryByTestId('roots-cta-count')).not.toBeInTheDocument();

    // Typed uncommitted roots do not prematurely bump ROOTS mobile tab tally before add, and CTA stays badge-free
    const draftSeedInput = screen.getByTestId('seed-input');
    fireEvent.change(draftSeedInput, { target: { value: 'madball' } });
    expect(screen.getByTestId('roots-mobile-tab-count')).toHaveTextContent('2');
    expect(screen.queryByTestId('roots-cta-count')).not.toBeInTheDocument();

    fireEvent.change(draftSeedInput, { target: { value: 'Agnostic Front; Cro-Mags' } });
    expect(screen.getByTestId('roots-mobile-tab-count')).toHaveTextContent('2');
    expect(screen.queryByTestId('roots-cta-count')).not.toBeInTheDocument();

    fireEvent.change(draftSeedInput, { target: { value: '' } });
    expect(screen.getByTestId('roots-mobile-tab-count')).toHaveTextContent('2');
    expect(screen.queryByTestId('roots-cta-count')).not.toBeInTheDocument();

    // DesignSystem.tsx documents formal 3-tier Accent / Active button variant and omits stale + Add Scene utility-pill mention
    const dsSrc = fs.readFileSync(path.resolve(__dirname, '../components/DesignSystem.tsx'), 'utf-8');
    const primitivesSrc = fs.readFileSync(path.resolve(__dirname, '../components/ui/Primitives.tsx'), 'utf-8');
    expect(primitivesSrc).toContain("variant?: 'primary' | 'accent' | 'secondary' | 'outline' | 'ghost'");
    expect(dsSrc).toContain('Accent / Active Buttons');
    expect(dsSrc).toContain('Button variant="accent"');
    const utilityPillSlice = dsSrc.slice(dsSrc.indexOf('Utility Pill Controls'), dsSrc.indexOf('Scene Tags (Interactive)'));
    expect(utilityPillSlice).not.toContain('+ Add Scene');
  });

  it('renders Import Library button with h-7 when libraryArtists is empty', () => {
    render(<GraphPage {...baseProps} libraryArtists={[]} />);

    const importBtn = screen.getByTitle('Import Music Library');
    expect(importBtn).toBeInTheDocument();
    expect(importBtn.className).toContain('h-7');
    expect(importBtn.className).toContain('rounded-xl');
    expect(importBtn.className).toContain('text-[11px]');
    expect(importBtn).toHaveTextContent('Import Library');
  });

  it('renders Add root artist input (h-10) and slimmer nested seed row (h-8) with internal close remove button and zero header chevron', () => {
    const onUpdateSeedArtists = vi.fn();
    const onUpdateDiscoveryFilters = vi.fn();
    render(
      <GraphPage
        {...baseProps}
        discoveryFilters={{ includeOrigins: ['United Kingdom'] }}
        onUpdateSeedArtists={onUpdateSeedArtists}
        onUpdateDiscoveryFilters={onUpdateDiscoveryFilters}
      />
    );

    // 1. Add root artist input
    const seedInput = screen.getByTestId('seed-input');
    expect(seedInput).toBeInTheDocument();
    expect(seedInput).toHaveAttribute('placeholder', 'Add root artist');
    expect(seedInput.className).toContain('h-10');
    expect(seedInput.className).toContain('rounded-xl');
    expect(seedInput.className).toContain('pr-11');

    // 2. Curate + button inside Add root artist
    const curateBtn = screen.getByTestId('curate-button');
    expect(curateBtn).toBeInTheDocument();
    expect(curateBtn.className).toContain('w-8');
    expect(curateBtn.className).toContain('h-8');
    expect(curateBtn.className).toContain('rounded-xl');
    // Empty state is quiet and borderless (lights up to Primary White once text is entered)
    expect(curateBtn.className).toContain('bg-transparent');
    expect(curateBtn.className).not.toContain('border');

    // 3. Slim nested seed artist row (32px h-8, no inline mute toggle or yellow check_circle, zero header chevron) with internal close remove button
    expect(screen.queryByTestId('scene-expand-toggle-scene-1')).not.toBeInTheDocument();
    const seedRow = screen.getByTestId('seed-artist-row');
    expect(seedRow).toBeInTheDocument();
    expect(seedRow.className).toContain('h-8');
    expect(seedRow.className).toContain('w-full');
    expect(seedRow.className).toContain('rounded-lg');
    expect(seedRow).toHaveTextContent('Dashboard Confessional');
    expect(seedRow).not.toHaveTextContent('check_circle');
    expect(seedRow).not.toHaveTextContent('remove_circle');

    // 4. Expanded ANCHORS omits Apply Style & pulsing dot, uses canonical square contextual indicator, unlocks 194-country portaled Origins, creatable custom Genres (without ENTER hint), and clear (×) controls
    const anchorsToggleBtn = screen.getByRole('button', { name: /Anchors/i });
    const anchorsIndicator = screen.getByTestId('anchors-count-indicator');
    expect(anchorsIndicator).toHaveTextContent('1');
    expect(anchorsIndicator.className).toContain('h-5');
    expect(anchorsIndicator.className).toContain('w-5');
    expect(anchorsIndicator.className).toContain('rounded-md');
    expect(anchorsToggleBtn.querySelector('.animate-pulse')).toBeNull();
    fireEvent.click(anchorsToggleBtn);
    expect(screen.queryByRole('button', { name: /Apply Style/i })).not.toBeInTheDocument();

    const originInput = screen.getByPlaceholderText('Select origins...');
    fireEvent.focus(originInput);
    fireEvent.change(originInput, { target: { value: 'Ice' } });
    expect(screen.getByLabelText('Clear origin search')).toBeInTheDocument();
    const originPopover = screen.getByTestId('anchor-popover-origin');
    expect(originPopover).toHaveTextContent('Iceland');
    fireEvent.click(screen.getByRole('button', { name: /Iceland/i }));
    expect(onUpdateDiscoveryFilters).toHaveBeenCalledWith(expect.objectContaining({ includeOrigins: ['United Kingdom', 'Iceland'] }));

    const genreInput = screen.getByPlaceholderText('Search genres...');
    fireEvent.focus(genreInput);
    fireEvent.change(genreInput, { target: { value: 'Math Rock' } });
    expect(screen.getByLabelText('Clear genre search')).toBeInTheDocument();
    const genrePopover = screen.getByTestId('anchor-popover-genre');
    expect(genrePopover).toHaveTextContent('Use custom genre');
    expect(genrePopover).not.toHaveTextContent('Enter');
    fireEvent.keyDown(genreInput, { key: 'Enter' });
    expect(onUpdateDiscoveryFilters).toHaveBeenCalledWith(expect.objectContaining({ includeGenres: ['Math Rock'] }));

    const labelInput = screen.getByPlaceholderText('Search or add label...');
    fireEvent.focus(labelInput);
    fireEvent.change(labelInput, { target: { value: 'Dischord' } });
    expect(screen.getByLabelText('Clear label search')).toBeInTheDocument();
    const labelPopover = screen.getByTestId('anchor-popover-label');
    expect(labelPopover).toHaveTextContent('Use custom label');
    expect(labelPopover).not.toHaveTextContent('Enter');
    fireEvent.click(screen.getByLabelText('Clear label search'));
    expect((labelInput as HTMLInputElement).value).toBe('');

    const removeBtn = screen.getByLabelText('Remove Dashboard Confessional');
    expect(removeBtn.className).toContain('w-8');
    expect(removeBtn.className).toContain('h-7');
    expect(removeBtn).toHaveTextContent('close');
    fireEvent.click(removeBtn);
    expect(onUpdateSeedArtists).toHaveBeenCalledWith('');
  });

  it('verifies InputSizes.md in DesignSystem.tsx includes h-10 in base, search, and magazineSearch', () => {
    expect(InputSizes.md.base).toContain('h-10');
    expect(InputSizes.md.search).toContain('h-10');
    expect(InputSizes.md.magazineSearch).toContain('h-10');
  });

  it('contains long artist names inside ROOTS Scene cards without clipping open dropdowns or pushing remove/input controls off-screen, and renders concentric mobile bottom nav', () => {
    const longBandName = 'The World Is A Beautiful Place & I Am No Longer Afraid to Die';
    render(
      <GraphPage
        {...baseProps}
        isSmallScreen={true}
        seedArtists={longBandName}
        scenes={[
          { sceneId: 'scene-1', title: 'Scene 1', seedArtists: longBandName, graphData: { nodes: [], links: [] } },
          { sceneId: 'scene-2', title: 'Scene 2', seedArtists: longBandName, graphData: { nodes: [], links: [] } },
        ]}
        activeSceneId="scene-1"
      />
    );

    // 1. Open Scene 1 card uses min-w-0 & zero overflow-hidden on card shell
    const scene1Card = screen.getByTestId('scene-pill-scene-1');
    expect(scene1Card.className).toContain('min-w-0');
    expect(scene1Card.className).not.toContain('overflow-hidden');

    // Accordion grid enforces grid-cols-1 (minmax(0,1fr)) and keeps overflow-visible when expanded
    const accordionGrid = scene1Card.querySelector('.grid');
    expect(accordionGrid).toBeTruthy();
    expect(accordionGrid!.className).toContain('grid-cols-1');
    const accordionInner = accordionGrid!.firstElementChild as HTMLElement;
    expect(accordionInner.className).toContain('min-w-0');
    expect(accordionInner.className).toContain('overflow-visible');
    expect(accordionInner.className).not.toContain('overflow-hidden');

    // Long band pill truncates with flex-1 min-w-0 and keeps shrink-0 close button + title tooltip
    const seedRow = screen.getByTestId('seed-artist-row');
    expect(seedRow.className).toContain('min-w-0');
    const pillLabel = seedRow.querySelector('span')!;
    expect(pillLabel.textContent).toBe(longBandName);
    expect(pillLabel.className).toContain('flex-1');
    expect(pillLabel.className).toContain('min-w-0');
    expect(pillLabel.className).toContain('truncate');
    expect(pillLabel).toHaveAttribute('title', longBandName);

    const removeBtn = screen.getByLabelText(`Remove ${longBandName}`);
    expect(removeBtn.className).toContain('shrink-0');

    // Sibling Add root artist input stays constrained via min-w-0 with symmetrical padding
    const seedInput = screen.getByTestId('seed-input');
    expect(seedInput.className).toContain('min-w-0');
    expect(seedInput.className).toContain('pl-4');
    expect(seedInput.className).toContain('pr-11');

    // Collapsed Scene 2 subtitle carries min-w-0 and title tooltip
    const collapsedSubtitle = screen.getByTestId('scene-roots-subtitle-scene-2');
    expect(collapsedSubtitle.className).toContain('min-w-0');
    expect(collapsedSubtitle).toHaveAttribute('title', longBandName);

    // 2. Mobile bottom nav bar uses symmetric 1rem+safe-area offset, concentric rounded-xl/p-1/rounded-lg geometry, and stronger dark glass
    const mobileNavWrapper = screen.getByTestId('mobile-bottom-nav');
    expect(mobileNavWrapper.className).toContain('bottom-[calc(1rem+env(safe-area-inset-bottom))]');
    const navEl = mobileNavWrapper.querySelector('nav')!;
    expect(navEl.className).toContain('p-1');
    expect(navEl.className).toContain('rounded-xl');
    expect(navEl.className).toContain('bg-zinc-950/95');
    expect(navEl.className).toContain('backdrop-blur-md');

    const activeTabBtn = screen.getByRole('button', { name: /Roots/i });
    expect(activeTabBtn.className).toContain('rounded-lg');
    expect(activeTabBtn.className).not.toContain('rounded-full');
    const navButtons = Array.from(navEl.querySelectorAll('button'));
    expect(navButtons).toHaveLength(3);
    navButtons.forEach(btn => {
      expect(btn.className).toContain('flex-auto');
      expect(btn.className.split(/\s+/)).not.toContain('flex-1');
      expect(btn.className).toContain('tracking-wide');
      expect(btn.className.split(/\s+/)).not.toContain('tracking-wider');
    });

    const pinnedFooter = screen.getByTestId('roots-pinned-cta-footer');
    expect(pinnedFooter.className).toContain('pb-[calc(env(safe-area-inset-bottom)+5rem)]');
  });
});

describe('V44 Blended Library + Global /artists Autocomplete & Deduplication', () => {
  beforeEach(() => {
    clearPrefixSuggestionCache();
    mockGetDocs.mockReset();
    mockGetDocs.mockResolvedValue({ docs: [], size: 0, empty: true });
    mockGetDoc.mockReset();
  });

  const baseProps: any = {
    data: { nodes: [], links: [] },
    baseGraph: null,
    libraryArtists: [],
    seedArtists: 'Dashboard Confessional',
    onRegenerate: vi.fn(),
    isLoading: false,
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
    user: null,
    profile: null,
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
        customName: 'Scene 1',
        seedArtists: ['Dashboard Confessional'],
        graphData: { nodes: [], links: [] },
      }
    ],
    activeSceneId: 'scene-1',
    onSelectScene: vi.fn(),
    onAddScene: vi.fn(),
  };

  it('deduplicates case variants of artists in personal library (e.g. Vision of Disorder vs Vision Of Disorder)', async () => {
    const libraryWithDuplicateCases = [
      { name: 'Vision of Disorder', dateAdded: new Date() },
      { name: 'Vision Of Disorder', dateAdded: new Date() },
      { name: 'Eighteen Visions', dateAdded: new Date() },
    ];

    render(<GraphPage {...baseProps} libraryArtists={libraryWithDuplicateCases} />);

    const seedInput = screen.getByTestId('seed-input');
    fireEvent.change(seedInput, { target: { value: 'vis' } });

    await waitFor(() => {
      expect(screen.getByRole('listbox')).toBeInTheDocument();
    });

    // Check options rendered
    const options = screen.getAllByRole('option');
    const optionTexts = options.map(o => o.textContent);

    // Should only have exactly ONE Vision of Disorder row, plus Eighteen Visions
    const vodMatches = optionTexts.filter(t => t?.toLowerCase().includes('vision of disorder'));
    expect(vodMatches).toHaveLength(1);
    expect(optionTexts.some(t => t?.includes('Eighteen Visions'))).toBe(true);
  });

  it('searchGlobalArtistSuggestions deduplicates router stub 25hours + canonical doc 25hours-th into a single suggestion', async () => {
    const mockDocs = [
      {
        id: '25hours',
        data: () => ({
          _isStub: true,
          isAmbiguous: false,
          artistId: '25hours',
          redirectTo: '25hours-th',
          candidates: [
            {
              id: '25hours-th',
              name: '25hours',
              origin: 'Thailand',
              genre: 'Indie Pop',
              disambiguationSnippet: 'Thai indie rock band formed in Bangkok.',
            }
          ]
        })
      },
      {
        id: '25hours-th',
        data: () => ({
          cacheKey: '25hours-th',
          artistId: '25hours',
          seedArtists: '25hours',
          detailsCache: JSON.stringify({
            details: {
              artist: '25hours',
              origin: 'Thailand',
              genre: 'Indie Pop',
            }
          })
        })
      }
    ];

    mockGetDocs.mockResolvedValueOnce({
      docs: mockDocs,
      size: mockDocs.length,
      empty: false,
    });

    const suggestions = await searchGlobalArtistSuggestions('25');

    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]).toMatchObject({
      id: '25hours-th',
      canonicalId: '25hours-th',
      name: '25hours',
      origin: 'Thailand',
      genre: 'INDIE POP',
      isStub: true,
      isAmbiguous: false,
    });
  });

  it('getPrimaryGenreLabel extracts uppercase primary genre before / or , and filters out unknowns', () => {
    expect(getPrimaryGenreLabel('Hardcore Punk / Metalcore')).toBe('HARDCORE PUNK');
    expect(getPrimaryGenreLabel('Post-Grunge, Alternative Rock')).toBe('POST-GRUNGE');
    expect(getPrimaryGenreLabel('Pop / Rock')).toBe('POP');
    expect(getPrimaryGenreLabel('Indie')).toBe('INDIE');
    expect(getPrimaryGenreLabel('Unknown')).toBeNull();
    expect(getPrimaryGenreLabel('Unknown Genre')).toBeNull();
    expect(getPrimaryGenreLabel('')).toBeNull();
    expect(getPrimaryGenreLabel(null)).toBeNull();
    expect(getPrimaryGenreLabel(undefined)).toBeNull();
  });

  it('searchGlobalArtistSuggestions deduplicates homonyms by normalized artist name into a single suggestion with primary genre (e.g. Paradox)', async () => {
    const mockDocs = [
      {
        id: 'paradox',
        data: () => ({
          _isStub: true,
          isAmbiguous: true,
          artistId: 'paradox',
          candidates: [
            {
              id: 'paradox-de',
              name: 'Paradox',
              origin: 'Germany',
              genre: 'Thrash Metal',
              disambiguationSnippet: 'Thrash metal band formed in Germany in 1986.',
            },
            {
              id: 'paradox-th',
              name: 'Paradox',
              origin: 'Thailand',
              genre: 'Indie Rock',
              disambiguationSnippet: 'Thai rock band formed in Bangkok in 1996.',
            }
          ]
        })
      },
      {
        id: 'paradox-de',
        data: () => ({
          cacheKey: 'paradox-de',
          artistId: 'paradox',
          detailsCache: JSON.stringify({
            details: {
              artist: 'Paradox',
              origin: 'Germany',
              genre: 'Thrash Metal',
            }
          })
        })
      }
    ];

    mockGetDocs.mockResolvedValueOnce({
      docs: mockDocs,
      size: mockDocs.length,
      empty: false,
    });

    const suggestions = await searchGlobalArtistSuggestions('para');

    expect(suggestions).toHaveLength(1);
    expect(suggestions[0].name).toBe('Paradox');
    expect(suggestions[0].genre).toBe('THRASH METAL');
    expect(suggestions[0].origin).toBe('Germany');
  });

  it('allows users with libraryArtists = [] to see Global Archive suggestions when typing into Add artist', async () => {
    const mockDocs = [
      {
        id: '25hours-th',
        data: () => ({
          cacheKey: '25hours-th',
          artistId: '25hours',
          seedArtists: '25hours',
          detailsCache: JSON.stringify({
            details: {
              artist: '25hours',
              origin: 'Thailand',
              genre: 'Indie Pop',
            }
          })
        })
      }
    ];

    mockGetDocs.mockResolvedValue({
      docs: mockDocs,
      size: mockDocs.length,
      empty: false,
    });

    render(<GraphPage {...baseProps} libraryArtists={[]} />);

    const seedInput = screen.getByTestId('seed-input');
    fireEvent.change(seedInput, { target: { value: '25' } });

    await waitFor(() => {
      expect(screen.getByRole('listbox')).toBeInTheDocument();
    });

    await waitFor(() => {
      expect(screen.getByText('25hours')).toBeInTheDocument();
      expect(screen.queryByText('Artists')).not.toBeInTheDocument();
      expect(screen.queryByText('From Your Library')).not.toBeInTheDocument();
      expect(screen.queryByText('INDIE POP')).not.toBeInTheDocument();
      expect(screen.queryByText('ARCHIVE')).not.toBeInTheDocument();
    });
  });

  describe('ROOTS Left Panel Collapse Initialization & Multi-Scene Hydration', () => {
    beforeEach(() => {
      Object.defineProperty(window, 'matchMedia', {
        writable: true,
        value: vi.fn().mockImplementation((query) => ({
          matches: true, // Desktop viewport: matches min-width: 768px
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
    it('initializes with the ROOTS panel collapsed when opening a completed multi-scene project', () => {
      const completedScenes: any = [
        {
          id: 'scene-1',
          sceneId: 'scene-1',
          customName: 'Dashboard 1',
          seedArtists: 'Dashboard Confessional',
          graphData: {
            nodes: [
              { id: 'scene-1::dashboard-confessional-us', name: 'Dashboard Confessional', type: 'artist' },
              { id: 'scene-1::further-seems-forever-us', name: 'Further Seems Forever', type: 'artist' },
            ],
            links: [],
          },
        },
        {
          id: 'scene-2',
          sceneId: 'scene-2',
          customName: 'Rocking Horse 1',
          seedArtists: 'Rocking Horse Winner',
          graphData: {
            nodes: [
              { id: 'scene-2::rocking-horse-winner-us', name: 'Rocking Horse Winner', type: 'artist' },
              { id: 'scene-2::dashboard-confessional-us', name: 'Dashboard Confessional', type: 'artist' },
            ],
            links: [],
          },
        },
      ];

      const { rerender } = render(
        <GraphPage
          {...baseProps}
          projectId="CNJLqzLsXvNv53xEC5xT"
          projectStatus="completed"
          scenes={completedScenes}
          seedArtists="Dashboard Confessional"
          data={{
            nodes: [
              { id: 'scene-1::dashboard-confessional-us', name: 'Dashboard Confessional', type: 'artist', x: 100, y: 100 },
              { id: 'scene-1::further-seems-forever-us', name: 'Further Seems Forever', type: 'artist', x: 200, y: 200 },
            ],
            links: [],
          }}
        />
      );

      // Panel starts collapsed into the left rail with board-wide deduplicated root count (2, not 1)
      expect(screen.getByLabelText('Expand Roots')).toBeInTheDocument();
      expect(screen.queryByTitle('Collapse Panel')).not.toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: /^roots$/i })).not.toBeInTheDocument();
      expect(screen.getByTestId('roots-collapsed-count')).toHaveTextContent('2');

      // Expanding reveals board-wide ROOTS header parity without duplicate CTA count badge
      fireEvent.click(screen.getByLabelText('Expand Roots'));
      expect(screen.getByTestId('roots-header-count')).toHaveTextContent('2');
      expect(screen.queryByTestId('roots-cta-count')).not.toBeInTheDocument();

      const curatedTriptychScenes: any = [
        {
          id: 'scene-1',
          sceneId: 'scene-1',
          sceneIndex: 0,
          customName: 'NYCHC',
          seedArtists: 'Madball',
          curatedSeedArtists: 'Madball',
          graphData: {
            nodes: [
              { id: 'scene-1::madball-us', label: 'Madball', type: 'artist', isSceneSeed: true },
              { id: 'scene-1::agnostic-front-us', label: 'Agnostic Front', type: 'artist' },
            ],
            links: [],
          },
        },
        {
          id: 'scene-2',
          sceneId: 'scene-2',
          sceneIndex: 1,
          customName: 'Crossover',
          seedArtists: 'Madball::Radiohead',
          curatedSeedArtists: 'Madball::Radiohead',
          graphData: {
            nodes: [
              { id: 'scene-2::madball-us', label: 'Madball', type: 'artist', isSceneSeed: true },
              { id: 'scene-2::radiohead-gb', label: 'Radiohead', type: 'artist', isSceneSeed: true },
            ],
            links: [],
          },
        },
        {
          id: 'scene-3',
          sceneId: 'scene-3',
          sceneIndex: 2,
          customName: 'Brit Indie',
          seedArtists: 'Radiohead',
          curatedSeedArtists: 'Radiohead',
          graphData: {
            nodes: [
              { id: 'scene-3::radiohead-gb', label: 'Radiohead', type: 'artist', isSceneSeed: true },
              { id: 'scene-3::blur-gb', label: 'Blur', type: 'artist' },
            ],
            links: [],
          },
        },
      ];
      const curatedTriptychData = {
        nodes: curatedTriptychScenes.flatMap((s: any) => s.graphData.nodes),
        links: [],
      };

      for (const [sceneId, seeds] of [
        ['scene-1', 'Madball'],
        ['scene-2', 'Madball::Radiohead'],
        ['scene-3', 'Radiohead'],
      ] as const) {
        rerender(
          <GraphPage
            {...baseProps}
            projectId="CNJLqzLsXvNv53xEC5xT"
            projectStatus="completed"
            scenes={curatedTriptychScenes}
            activeSceneId={sceneId}
            seedArtists={seeds}
            data={curatedTriptychData}
          />
        );
        expect(screen.getByTestId('roots-header-count')).toHaveTextContent('2');
        expect(screen.queryByTestId('roots-cta-count')).not.toBeInTheDocument();
        expect(screen.queryByTestId('scene-root-count-scene-2')).not.toBeInTheDocument();
      }

      fireEvent.click(screen.getByTitle('Collapse Panel'));
      expect(screen.getByTestId('roots-collapsed-count')).toHaveTextContent('2');
    });

    it('initializes with the ROOTS panel expanded for a blank new Zcene', () => {
      render(
        <GraphPage
          {...baseProps}
          projectId={undefined}
          projectStatus="idle"
          scenes={[]}
          seedArtists=""
          data={{ nodes: [], links: [] }}
        />
      );

      // Panel starts open for entering seed artists
      expect(screen.getByTitle('Collapse Panel')).toBeInTheDocument();
      expect(screen.queryByLabelText('Expand Roots')).not.toBeInTheDocument();
      expect(screen.getByRole('heading', { name: /^roots$/i })).toBeInTheDocument();
    });

    it('preserves single-seed step-zero expanded state when nodes count matches seeds count', () => {
      render(
        <GraphPage
          {...baseProps}
          projectId="new-step-zero"
          projectStatus="idle"
          scenes={[]}
          seedArtists="Dashboard Confessional"
          data={{
            nodes: [
              { id: 'dashboard-confessional-us', name: 'Dashboard Confessional', type: 'artist', x: 100, y: 100 },
            ],
            links: [],
          }}
        />
      );

      // Step-zero graph with single seed stays open
      expect(screen.getByTitle('Collapse Panel')).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: /^roots$/i })).toBeInTheDocument();
    });
  });

  describe('Input Character Limits & Filter Chip Overflow Guards', () => {
    beforeEach(() => {
      Object.defineProperty(window, 'matchMedia', {
        writable: true,
        value: vi.fn().mockImplementation((query) => ({
          matches: true,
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

    it('enforces shared INPUT_LIMITS on seed-input, Library search, Discovery Filters, and Scene Rename modal', () => {
      const onRenameScene = vi.fn();
      render(
        <GraphPage
          {...baseProps}
          libraryArtists={[{ name: 'Dashboard Confessional', playCount: 10, dateAdded: new Date() }]}
          projectId="limits-proj-1"
          projectStatus="idle"
          user={{ uid: 'u-1', email: 'test@zcene.online' }}
          scenes={[
            {
              sceneId: 'scene-1',
              title: 'Scene 1',
              seedArtists: 'Dashboard Confessional',
              graphData: { nodes: [], links: [] },
            } as any,
          ]}
          activeSceneId="scene-1"
          onRenameScene={onRenameScene}
          discoveryFilters={{
            foundedAfter: 1965,
            foundedBefore: 2026,
            includeOrigins: ['AnUnbrokenVeryLongOriginCountryNameWithNoSpacesForTestingOverflow'],
            includeGenres: ['AnUnbrokenVeryLongGenreNameWithNoSpacesForTestingOverflow'],
            anchorLabels: ['AnUnbrokenVeryLongRecordLabelNameWithNoSpacesForTestingOverflow'],
          }}
        />
      );

      // Root artist entry cap (160)
      const seedInput = screen.getByTestId('seed-input') as HTMLInputElement;
      expect(seedInput).toHaveAttribute('maxLength', '160');

      // Discovery Filter inputs (80) & filter chip truncation guards
      const anchorsBtn = screen.getByRole('button', { name: /anchors/i });
      fireEvent.click(anchorsBtn);
      expect(screen.getByPlaceholderText('Select origins...')).toHaveAttribute('maxLength', '80');
      expect(screen.getByPlaceholderText('Search genres...')).toHaveAttribute('maxLength', '80');
      expect(screen.getByPlaceholderText('Search or add label...')).toHaveAttribute('maxLength', '80');

      const originChipText = screen.getByText('AnUnbrokenVeryLongOriginCountryNameWithNoSpacesForTestingOverflow');
      expect(originChipText.className).toContain('truncate');
      expect(originChipText.parentElement?.className).toContain('max-w-full');

      const genreChipText = screen.getByText('AnUnbrokenVeryLongGenreNameWithNoSpacesForTestingOverflow');
      expect(genreChipText.className).toContain('truncate');
      expect(genreChipText.parentElement?.className).toContain('max-w-full');

      const labelChipText = screen.getByText('AnUnbrokenVeryLongRecordLabelNameWithNoSpacesForTestingOverflow');
      expect(labelChipText.className).toContain('truncate');
      expect(labelChipText.parentElement?.className).toContain('max-w-full');

      // Library modal search cap (100)
      fireEvent.click(screen.getByTitle('Open Music Library'));
      expect(screen.getByPlaceholderText('Search your library...')).toHaveAttribute('maxLength', '100');
      fireEvent.click(screen.getByRole('button', { name: 'Done' }));

      // Scene Rename modal cap (40) + live counter
      fireEvent.click(screen.getByTestId('scene-menu-trigger-scene-1'));
      fireEvent.click(screen.getByText('Rename'));
      const renameInput = screen.getByPlaceholderText('Scene 1') as HTMLInputElement;
      expect(renameInput).toHaveAttribute('maxLength', '40');
      fireEvent.change(renameInput, { target: { value: 'Shoegaze' } });
      expect(screen.getByText('8/40')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      expect(onRenameScene).toHaveBeenCalledWith('scene-1', 'Shoegaze');
    });

    it('auto-inserts collapsed Bridge Scenes with smart numbering, respects dismissed gaps, syncs/prunes pre-curation edits, and triggers via ROOTS Library pick', () => {
      // 1. Auto-insert collapsed Bridge Scene when 2nd standalone scene gets a root, preserving focus on Scene 2 -> Scene 3
      const s1 = { ...createEmptyProjectScene(0), seedArtists: 'Madball', seedIds: ['madball'] };
      const s2 = { ...createEmptyProjectScene(1), seedArtists: 'Radiohead', seedIds: ['radiohead'] };
      const firstPass = reconcileDraftBridgeScenes({
        scenes: [s1, s2],
        activeSceneId: 'scene-2',
        editedSceneId: 'scene-2',
        autoManagedBridgeIds: new Set(),
        dismissedBridgeGaps: new Set(),
      });
      expect(firstPass.didChange).toBe(true);
      expect(firstPass.scenes.map(s => s.customName || `Scene ${s.sceneIndex + 1}`)).toEqual(['Scene 1', 'Bridge Scene', 'Scene 3']);
      expect(firstPass.scenes[1].seedArtists).toBe('Madball::Radiohead');
      expect(firstPass.activeSceneId).toBe('scene-3');
      expect(Array.from(firstPass.autoManagedBridgeIds)).toEqual(['scene-2']);

      // 2. Adding Scene 3 ("Fugazi") inserts a 2nd Bridge Scene and smart-numbers to Bridge Scene 1 / Bridge Scene 2
      const s3 = { ...createEmptyProjectScene(3), id: 'scene-4', sceneId: 'scene-4', seedArtists: 'Fugazi', seedIds: ['fugazi'] };
      const secondPass = reconcileDraftBridgeScenes({
        scenes: [...firstPass.scenes, s3],
        activeSceneId: 'scene-4',
        editedSceneId: 'scene-4',
        autoManagedBridgeIds: firstPass.autoManagedBridgeIds,
        dismissedBridgeGaps: firstPass.dismissedBridgeGaps,
      });
      expect(secondPass.scenes.map(s => s.customName || `Scene ${s.sceneIndex + 1}`)).toEqual([
        'Scene 1',
        'Bridge Scene 1',
        'Scene 3',
        'Bridge Scene 2',
        'Scene 5',
      ]);
      expect(secondPass.activeSceneId).toBe('scene-5');

      // 3. Removing Bridge Scene 1 reverts Bridge Scene 2 back to "Bridge Scene" and remembers ONLY that unordered artist pair
      const afterDismissedBridge = [
        secondPass.scenes[0],
        { ...secondPass.scenes[2], id: 'scene-2', sceneId: 'scene-2', sceneIndex: 1 },
        { ...secondPass.scenes[3], id: 'scene-3', sceneId: 'scene-3', sceneIndex: 2 },
        { ...secondPass.scenes[4], id: 'scene-4', sceneId: 'scene-4', sceneIndex: 3 },
      ];
      const dismissedPairs = new Set([formatDismissedBridgePairKey(['Madball'], ['Radiohead'])]);
      const thirdPass = reconcileDraftBridgeScenes({
        scenes: renumberDefaultBridgeScenes(afterDismissedBridge),
        activeSceneId: 'scene-2',
        editedSceneId: 'scene-2',
        autoManagedBridgeIds: new Set(['scene-3']),
        dismissedBridgeGaps: dismissedPairs,
      });
      expect(thirdPass.scenes).toHaveLength(4);
      expect(thirdPass.scenes[2].customName).toBe('Bridge Scene');

      // Editing scene-3 (Fugazi -> Swans) does NOT respawn the dismissed Madball+Radiohead bridge while Madball+Radiohead remain unchanged
      const editedThirdStop = thirdPass.scenes.map((sc, i) => (i === 3 ? { ...sc, seedArtists: 'Swans', seedIds: ['swans'] } : sc));
      const stillSuppressedSamePair = reconcileDraftBridgeScenes({
        scenes: editedThirdStop,
        activeSceneId: 'scene-4',
        editedSceneId: 'scene-4',
        autoManagedBridgeIds: thirdPass.autoManagedBridgeIds,
        dismissedBridgeGaps: thirdPass.dismissedBridgeGaps,
      });
      expect(stillSuppressedSamePair.scenes).toHaveLength(4);
      expect(stillSuppressedSamePair.scenes[2].seedArtists).toBe('Radiohead::Swans');

      // Swapping Scene 2's artist (Radiohead -> The Cure) treats (Madball, The Cure) as a fresh pair and auto-injects a Bridge Scene
      const editedNeighbor = stillSuppressedSamePair.scenes.map((sc, i) =>
        i === 1 ? { ...sc, seedArtists: 'The Cure', seedIds: ['the-cure'] } : sc
      );
      const respawnOnSwap = reconcileDraftBridgeScenes({
        scenes: editedNeighbor,
        activeSceneId: 'scene-2',
        editedSceneId: 'scene-2',
        autoManagedBridgeIds: stillSuppressedSamePair.autoManagedBridgeIds,
        dismissedBridgeGaps: stillSuppressedSamePair.dismissedBridgeGaps,
      });
      expect(respawnOnSwap.scenes).toHaveLength(5);
      expect(respawnOnSwap.scenes.map(s => s.customName || `Scene ${s.sceneIndex + 1}`)).toEqual([
        'Scene 1',
        'Bridge Scene 1',
        'Scene 3',
        'Bridge Scene 2',
        'Scene 5',
      ]);
      expect(respawnOnSwap.scenes[1].seedArtists).toBe('Madball::The Cure');
      expect(respawnOnSwap.scenes[3].seedArtists).toBe('The Cure::Swans');
      expect(respawnOnSwap.dismissedBridgeGaps.size).toBe(0);

      // 4. Clearing a neighbor back to empty prunes its untouched auto-bridge; custom-named & legacy "Crossover" stay untouched
      const clearedRight = respawnOnSwap.scenes.map((sc, i) => (i === 4 ? { ...sc, seedArtists: '', seedIds: [] } : sc));
      const afterEmptyPrune = reconcileDraftBridgeScenes({
        scenes: clearedRight,
        activeSceneId: 'scene-5',
        editedSceneId: 'scene-5',
        autoManagedBridgeIds: respawnOnSwap.autoManagedBridgeIds,
        dismissedBridgeGaps: respawnOnSwap.dismissedBridgeGaps,
      });
      expect(afterEmptyPrune.scenes.map(s => s.sceneId)).toEqual(['scene-1', 'scene-2', 'scene-3', 'scene-4']);

      const customAndLegacy = renumberDefaultBridgeScenes([
        { ...createEmptyProjectScene(0), customName: 'Crossover', title: 'Crossover', name: 'Crossover' },
        { ...createEmptyProjectScene(1), customName: 'Bridge Scene 2', title: 'Bridge Scene 2', name: 'Bridge Scene 2' },
        { ...createEmptyProjectScene(2), customName: 'My Custom Bridge', title: 'My Custom Bridge', name: 'My Custom Bridge' },
      ]);
      expect(customAndLegacy.map(s => s.customName)).toEqual(['Crossover', 'Bridge Scene', 'My Custom Bridge']);

      // Deleting a standalone scene prunes a dangling untouched auto-bridge
      const danglingPruned = pruneDanglingAutoBridgesAfterRemoval({
        scenes: [firstPass.scenes[1], firstPass.scenes[2]],
        activeSceneId: 'scene-3',
        autoManagedBridgeIds: new Set(['scene-2']),
        dismissedBridgeGaps: new Set(),
      });
      expect(danglingPruned.scenes).toHaveLength(1);
      expect(danglingPruned.scenes[0].seedArtists).toBe('Radiohead');

      // 5. Selecting an artist from ROOTS Library modal invokes onUpdateSeedArtists cleanly
      const onUpdateSeedArtists = vi.fn();
      render(
        <GraphPage
          {...baseProps}
          libraryArtists={[{ name: 'Radiohead', playCount: 5, dateAdded: new Date() }]}
          seedArtists=""
          scenes={[{ ...createEmptyProjectScene(0), seedArtists: '' }]}
          activeSceneId="scene-1"
          onUpdateSeedArtists={onUpdateSeedArtists}
        />
      );
      fireEvent.click(screen.getByTitle('Open Music Library'));
      fireEvent.click(screen.getByText('Radiohead'));
      expect(onUpdateSeedArtists).toHaveBeenCalledWith('Radiohead');
    });

    it('renders untouched Bridge Scenes with full-width monochrome dashed charcoal styling and graduates permanently on user edit', () => {
      const baseScenes = [
        { ...createEmptyProjectScene(0), seedArtists: 'Miles Davis', seedIds: ['miles-davis'] },
        { ...createEmptyProjectScene(1), customName: 'Bridge Scene', title: 'Bridge Scene', name: 'Bridge Scene', seedArtists: 'Miles Davis::Willie Nelson', seedIds: ['miles-davis', 'willie-nelson'] },
        { ...createEmptyProjectScene(2), seedArtists: 'Willie Nelson', seedIds: ['willie-nelson'] },
      ];

      const { rerender } = render(
        <GraphPage
          {...baseProps}
          seedArtists="Miles Davis"
          scenes={baseScenes}
          activeSceneId="scene-1"
        />
      );

      // 1. Untouched unselected Bridge Scene uses WCAG AA monochrome dashed charcoal surface (no yellow while unselected)
      const bridgeCard = screen.getByTestId('scene-pill-scene-2');
      expect(bridgeCard.getAttribute('data-untouched-bridge')).toBe('true');
      expect(bridgeCard.className).toContain('bg-zinc-800/60');
      expect(bridgeCard.className).toContain('border-dashed');
      expect(bridgeCard.className).toContain('border-zinc-600/80');
      expect(bridgeCard.className).not.toContain('border-primary');

      // Legacy "Crossover" scene with pure bridged neighbor roots also adopts untouched bridge styling
      rerender(
        <GraphPage
          {...baseProps}
          seedArtists="Miles Davis"
          scenes={[
            baseScenes[0],
            { ...baseScenes[1], customName: 'Crossover', title: 'Crossover', name: 'Crossover' },
            baseScenes[2],
          ]}
          activeSceneId="scene-1"
        />
      );
      expect(screen.getByTestId('scene-pill-scene-2').getAttribute('data-untouched-bridge')).toBe('true');

      // Post-curation ISO-suffixed untouched Bridge Scene remains untouched when unselected
      rerender(
        <GraphPage
          {...baseProps}
          seedArtists="Miles Davis"
          scenes={[
            {
              ...baseScenes[0],
              seedArtists: 'miles-davis-us',
              graphData: { nodes: [{ id: 'scene-1::miles-davis-us', label: 'Miles Davis', type: 'artist', group: 1 }], links: [] },
            },
            {
              ...baseScenes[1],
              customName: 'Bridge Scene 1',
              seedArtists: 'miles-davis-us::willie-nelson-us',
              graphData: { nodes: [{ id: 'scene-2::miles-davis-us', label: 'Miles Davis', type: 'artist', group: 1 }], links: [] },
            },
            {
              ...baseScenes[2],
              seedArtists: 'willie-nelson-us',
              graphData: { nodes: [{ id: 'scene-3::willie-nelson-us', label: 'Willie Nelson', type: 'artist', group: 1 }], links: [] },
            },
          ]}
          activeSceneId="scene-1"
        />
      );
      expect(screen.getByTestId('scene-pill-scene-2').getAttribute('data-untouched-bridge')).toBe('true');

      // Selecting the untouched Bridge Scene while collapsed on an unmapped draft board settles into calm charcoal dashed styling (yellow only when expanded or mapped)
      rerender(
        <GraphPage
          {...baseProps}
          seedArtists="Miles Davis::Willie Nelson"
          scenes={baseScenes}
          activeSceneId="scene-2"
        />
      );
      const activeBridgeCard = screen.getByTestId('scene-pill-scene-2');
      expect(activeBridgeCard.getAttribute('data-untouched-bridge')).toBe('true');
      expect(activeBridgeCard.getAttribute('data-expanded')).toBe('false');
      expect(activeBridgeCard.getAttribute('aria-selected')).toBe('true');
      expect(activeBridgeCard.className).toContain('bg-zinc-800/60');
      expect(activeBridgeCard.className).toContain('border-dashed');
      expect(activeBridgeCard.className).toContain('border-zinc-600/80');
      expect(activeBridgeCard.className).not.toContain('border-primary');
      expect(activeBridgeCard.className).not.toContain('bg-zinc-950');
      const activeStopBadge = screen.getByTestId('scene-stop-badge-scene-2');
      expect(activeStopBadge.className).toContain('border-dashed');
      expect(activeStopBadge.className).toContain('border-zinc-600/80');
      expect(activeStopBadge.className).not.toContain('text-primary');

      // Clicking an untouched Bridge Scene in draft mode keeps it strictly non-editable and collapsed
      fireEvent.click(activeBridgeCard);
      expect(activeBridgeCard.getAttribute('data-expanded')).toBe('false');
      expect(activeBridgeCard.className).toContain('border-dashed');
      expect(activeBridgeCard.className).toContain('border-zinc-600/80');
      expect(activeBridgeCard.className).not.toContain('border-primary');
      expect(screen.queryByTestId('seed-input')).not.toBeInTheDocument();

      // On a mapped multi-scene Zcene, clicking a Bridge Scene focuses the camera and lights ONLY the stop circle badge
      rerender(
        <GraphPage
          {...baseProps}
          seedArtists="Miles Davis::Willie Nelson"
          scenes={[
            {
              ...baseScenes[0],
              seedArtists: 'miles-davis-us',
              graphData: { nodes: [{ id: 'scene-1::miles-davis-us', label: 'Miles Davis', type: 'artist', group: 1 }], links: [] },
            },
            {
              ...baseScenes[1],
              customName: 'Bridge Scene 1',
              seedArtists: 'miles-davis-us::willie-nelson-us',
              graphData: { nodes: [{ id: 'scene-2::miles-davis-us', label: 'Miles Davis', type: 'artist', group: 1 }], links: [] },
            },
            {
              ...baseScenes[2],
              seedArtists: 'willie-nelson-us',
              graphData: { nodes: [{ id: 'scene-3::willie-nelson-us', label: 'Willie Nelson', type: 'artist', group: 1 }], links: [] },
            },
          ]}
          activeSceneId="scene-2"
        />
      );
      const mappedBridgeCard = screen.getByTestId('scene-pill-scene-2');
      fireEvent.click(mappedBridgeCard);
      expect(mappedBridgeCard.getAttribute('data-expanded')).toBe('false');
      expect(mappedBridgeCard.getAttribute('data-camera-focused')).toBe('true');
      expect(mappedBridgeCard.className).not.toContain('border-primary');
      expect(screen.getByTestId('scene-stop-badge-scene-2').className).toContain('border-primary/60');
      expect(screen.getByTestId('scene-stop-badge-scene-2').className).toContain('text-primary');

      // 2. Graduation rules (custom rename, discovery anchors, altered roots) -> solid bg-zinc-950 border-zinc-800
      rerender(
        <GraphPage
          {...baseProps}
          seedArtists="Miles Davis"
          scenes={[
            baseScenes[0],
            { ...baseScenes[1], customName: 'Jazz & Country' },
            baseScenes[2],
          ]}
          activeSceneId="scene-1"
        />
      );
      const renamedCard = screen.getByTestId('scene-pill-scene-2');
      expect(renamedCard.getAttribute('data-untouched-bridge')).toBe('false');
      expect(renamedCard.className).toContain('bg-zinc-950');
      expect(renamedCard.className).toContain('border-zinc-800');
      expect(renamedCard.className).not.toContain('border-dashed');

      rerender(
        <GraphPage
          {...baseProps}
          seedArtists="Miles Davis"
          scenes={[
            baseScenes[0],
            { ...baseScenes[1], discoveryFilters: { includeOrigins: ['United States'] } },
            baseScenes[2],
          ]}
          activeSceneId="scene-1"
        />
      );
      expect(screen.getByTestId('scene-pill-scene-2').getAttribute('data-untouched-bridge')).toBe('false');

      rerender(
        <GraphPage
          {...baseProps}
          seedArtists="Miles Davis"
          scenes={[
            baseScenes[0],
            { ...baseScenes[1], seedArtists: 'Miles Davis::Willie Nelson::John Coltrane' },
            baseScenes[2],
          ]}
          activeSceneId="scene-1"
        />
      );
      expect(screen.getByTestId('scene-pill-scene-2').getAttribute('data-untouched-bridge')).toBe('false');

      // 3. Explicit isAutoBridge: true stays a dashed read-only connector even after a post-curation Zine rename
      rerender(
        <GraphPage
          {...baseProps}
          seedArtists="Miles Davis"
          scenes={[
            baseScenes[0],
            { ...baseScenes[1], isAutoBridge: true, customName: 'Jazz & Country' },
            baseScenes[2],
          ]}
          activeSceneId="scene-1"
        />
      );
      const renamedAutoBridgeCard = screen.getByTestId('scene-pill-scene-2');
      expect(renamedAutoBridgeCard.getAttribute('data-untouched-bridge')).toBe('true');
      expect(renamedAutoBridgeCard.className).toContain('border-dashed');
      fireEvent.click(renamedAutoBridgeCard);
      expect(renamedAutoBridgeCard.getAttribute('data-expanded')).toBe('false');
      expect(screen.queryByTestId('seed-input')).not.toBeInTheDocument();
    });

    it('reverts default Bridge Scene titles to Scene N upon customization while preserving custom titles and smart numbering', () => {
      const s1 = { ...createEmptyProjectScene(0), id: 'scene-1', sceneId: 'scene-1', seedArtists: 'Miles Davis' };
      const bridgeDraft = {
        ...createEmptyProjectScene(1),
        id: 'scene-2',
        sceneId: 'scene-2',
        customName: 'Bridge Scene',
        title: 'Bridge Scene',
        name: 'Bridge Scene',
        seedArtists: 'Miles Davis::Willie Nelson',
      };
      const s3 = { ...createEmptyProjectScene(2), id: 'scene-3', sceneId: 'scene-3', seedArtists: 'Willie Nelson' };

      // 1. Adding a discovery anchor on a default Bridge Scene clears customName -> Scene 2
      const anchored = graduateCustomizedBridgeSceneTitle({
        scenes: [s1, { ...bridgeDraft, discoveryFilters: { includeOrigins: ['United States'] } }, s3],
        editedSceneId: 'scene-2',
        activeFilters: { includeOrigins: ['United States'] },
      });
      expect(anchored[1].customName).toBeUndefined();
      expect(anchored[1].title).not.toMatch(/^bridge\s+scene/i);

      // 2. Adding a 3rd root on either draft or curated Bridge Scene clears customName -> Scene 2
      const curatedBridge = {
        ...bridgeDraft,
        seedArtists: 'Miles Davis::Willie Nelson::John Coltrane',
        curatedSeedArtists: 'Miles Davis::Willie Nelson',
        graphData: { nodes: [{ id: 'scene-2::miles-davis', label: 'Miles Davis', type: 'artist' as const, group: 1 }], links: [] },
      };
      const editedCurated = graduateCustomizedBridgeSceneTitle({
        scenes: [s1, curatedBridge, s3],
        editedSceneId: 'scene-2',
      });
      expect(editedCurated[1].customName).toBeUndefined();
      expect(editedCurated[1].title).not.toMatch(/^bridge\s+scene/i);

      // 3. When 2 default bridges exist, customizing Bridge Scene 1 smart-renumbers Bridge Scene 2 -> Bridge Scene
      const s4 = {
        ...createEmptyProjectScene(3),
        id: 'scene-4',
        sceneId: 'scene-4',
        customName: 'Bridge Scene 2',
        title: 'Bridge Scene 2',
        name: 'Bridge Scene 2',
        seedArtists: 'Willie Nelson::Johnny Cash',
      };
      const s5 = { ...createEmptyProjectScene(4), id: 'scene-5', sceneId: 'scene-5', seedArtists: 'Johnny Cash' };
      const twoBridges = graduateCustomizedBridgeSceneTitle({
        scenes: [
          s1,
          { ...bridgeDraft, customName: 'Bridge Scene 1', title: 'Bridge Scene 1', name: 'Bridge Scene 1', seedArtists: 'Miles Davis::Willie Nelson::John Coltrane' },
          s3,
          s4,
          s5,
        ],
        editedSceneId: 'scene-2',
      });
      expect(twoBridges[1].customName).toBeUndefined();
      expect(twoBridges[3].customName).toBe('Bridge Scene');

      // 4. User-typed custom names are preserved verbatim on root or anchor customization
      const customNamed = graduateCustomizedBridgeSceneTitle({
        scenes: [s1, { ...bridgeDraft, customName: 'Jazz & Country', seedArtists: 'Miles Davis::Willie Nelson::John Coltrane' }, s3],
        editedSceneId: 'scene-2',
      });
      expect(customNamed[1].customName).toBe('Jazz & Country');
    });

    it('inserts manual + Add Bridge Scene fallback collapsed and keeps it active with charcoal dashed yellow outline', () => {
      const ManualBridgeHarness: React.FC = () => {
        const [scenesState, setScenesState] = React.useState([
          { ...createEmptyProjectScene(0), id: 'scene-1', sceneId: 'scene-1', seedArtists: 'Miles Davis', seedIds: ['miles-davis'] },
          { ...createEmptyProjectScene(1), id: 'scene-2', sceneId: 'scene-2', seedArtists: 'Willie Nelson', seedIds: ['willie-nelson'] },
        ]);
        const [activeSceneIdState, setActiveSceneIdState] = React.useState('scene-2');
        const [seedArtistsState, setSeedArtistsState] = React.useState('Willie Nelson');

        const handleManualInsert = () => {
          const bridgeScene = {
            ...createEmptyProjectScene(1),
            id: 'scene-2',
            sceneId: 'scene-2',
            customName: 'Bridge Scene',
            title: 'Bridge Scene',
            name: 'Bridge Scene',
            seedArtists: 'Miles Davis::Willie Nelson',
            seedIds: ['miles-davis', 'willie-nelson'],
          };
          const shiftedRight = {
            ...scenesState[1],
            id: 'scene-3',
            sceneId: 'scene-3',
            sceneIndex: 2,
            title: 'Scene 3',
            name: 'Scene 3',
          };
          setScenesState([scenesState[0], bridgeScene, shiftedRight]);
          setActiveSceneIdState('scene-2');
          setSeedArtistsState('Miles Davis::Willie Nelson');
        };

        return (
          <GraphPage
            {...baseProps}
            scenes={scenesState}
            activeSceneId={activeSceneIdState}
            seedArtists={seedArtistsState}
            onSelectScene={setActiveSceneIdState}
            onInsertCrossoverScene={handleManualInsert}
          />
        );
      };

      render(<ManualBridgeHarness />);

      // Before manual bridge insertion: scene-2 (Willie Nelson) starts active and expanded
      expect(screen.getByTestId('scene-pill-scene-2').getAttribute('data-expanded')).toBe('true');
      expect(screen.getByTestId('seed-input')).toBeInTheDocument();

      // Click manual + Add Bridge Scene card in dismissed gap
      fireEvent.click(screen.getByTestId('add-crossover-after-scene-1'));

      // Newly inserted Bridge Scene becomes active (scene-2) in collapsed calm charcoal dashed state on unmapped draft board
      const bridgeCard = screen.getByTestId('scene-pill-scene-2');
      expect(bridgeCard.textContent).toContain('Bridge Scene');
      expect(bridgeCard.getAttribute('data-untouched-bridge')).toBe('true');
      expect(bridgeCard.getAttribute('data-expanded')).toBe('false');
      expect(bridgeCard.getAttribute('aria-expanded')).toBe('false');
      expect(bridgeCard.getAttribute('aria-selected')).toBe('true');
      expect(bridgeCard.className).toContain('bg-zinc-800/60');
      expect(bridgeCard.className).toContain('border-dashed');
      expect(bridgeCard.className).toContain('border-zinc-600/80');
      expect(bridgeCard.className).not.toContain('border-primary');
      expect(screen.queryByTestId('seed-input')).not.toBeInTheDocument();

      // Clicking the active Bridge Scene card in draft builder mode keeps it strictly non-editable and collapsed
      fireEvent.click(bridgeCard);
      expect(bridgeCard.getAttribute('data-expanded')).toBe('false');
      expect(bridgeCard.getAttribute('aria-expanded')).toBe('false');
      expect(bridgeCard.className).toContain('border-dashed');
      expect(bridgeCard.className).not.toContain('border-primary');
      expect(screen.queryByTestId('seed-input')).not.toBeInTheDocument();
    });

    it('renders zero 1-frame subtitle flicker or Bridge Scene solid-black flash when switching between curated scenes', () => {
      const curatedScenes = [
        {
          ...createEmptyProjectScene(0),
          id: 'scene-1',
          sceneId: 'scene-1',
          seedArtists: 'Miles Davis',
          curatedSeedArtists: 'Miles Davis',
          seedIds: ['miles-davis'],
          graphData: { nodes: [{ id: 'scene-1::miles-davis', label: 'Miles Davis', type: 'artist' as const, group: 1 }], links: [] },
        },
        {
          ...createEmptyProjectScene(1),
          id: 'scene-2',
          sceneId: 'scene-2',
          customName: 'Bridge Scene',
          title: 'Bridge Scene',
          name: 'Bridge Scene',
          seedArtists: 'Miles Davis::Willie Nelson',
          curatedSeedArtists: 'Miles Davis::Willie Nelson',
          seedIds: ['miles-davis', 'willie-nelson'],
          graphData: { nodes: [{ id: 'scene-2::miles-davis', label: 'Miles Davis', type: 'artist' as const, group: 1 }], links: [] },
        },
        {
          ...createEmptyProjectScene(2),
          id: 'scene-3',
          sceneId: 'scene-3',
          seedArtists: 'Willie Nelson',
          curatedSeedArtists: 'Willie Nelson',
          seedIds: ['willie-nelson'],
          graphData: { nodes: [{ id: 'scene-3::willie-nelson', label: 'Willie Nelson', type: 'artist' as const, group: 1 }], links: [] },
        },
      ];

      const snapshots: Array<{
        s1Text: string | null | undefined;
        s2Text: string | null | undefined;
        s3Text: string | null | undefined;
        bridgeUntouched: string | null | undefined;
        bridgeClass: string | undefined;
      }> = [];

      const containerRef: { current: HTMLElement | null } = { current: null };

      const SceneSwitchHarness: React.FC = () => {
        const [activeSceneIdState, setActiveSceneIdState] = React.useState('scene-1');
        const [seedArtistsState, setSeedArtistsState] = React.useState('Miles Davis');

        const handleSelectScene = (targetId: string) => {
          const target = curatedScenes.find(s => s.sceneId === targetId);
          setActiveSceneIdState(targetId);
          setSeedArtistsState(target?.seedArtists || '');
        };

        return (
          <React.Profiler
            id="roots-switch-profiler"
            onRender={() => {
              const rootEl = containerRef.current;
              if (!rootEl) return;
              const bridgeEl = rootEl.querySelector('[data-testid="scene-pill-scene-2"]');
              snapshots.push({
                s1Text: rootEl.querySelector('[data-testid="scene-roots-subtitle-scene-1"]')?.textContent,
                s2Text: rootEl.querySelector('[data-testid="scene-roots-subtitle-scene-2"]')?.textContent,
                s3Text: rootEl.querySelector('[data-testid="scene-roots-subtitle-scene-3"]')?.textContent,
                bridgeUntouched: bridgeEl?.getAttribute('data-untouched-bridge'),
                bridgeClass: bridgeEl?.className,
              });
            }}
          >
            <GraphPage
              {...baseProps}
              data={curatedScenes[0].graphData}
              scenes={curatedScenes}
              activeSceneId={activeSceneIdState}
              seedArtists={seedArtistsState}
              onSelectScene={handleSelectScene}
            />
          </React.Profiler>
        );
      };

      const { container } = render(<SceneSwitchHarness />);
      containerRef.current = container;

      // Capture initial frame explicitly and then toggle Scene 1 -> Bridge Scene -> Scene 3 -> Scene 1
      fireEvent.click(screen.getByTestId('scene-pill-scene-2'));
      fireEvent.click(screen.getByTestId('scene-pill-scene-3'));
      fireEvent.click(screen.getByTestId('scene-pill-scene-1'));

      expect(snapshots.length).toBeGreaterThanOrEqual(3);
      for (const snap of snapshots) {
        expect(snap.s1Text).toBe('Miles Davis');
        expect(snap.s2Text).toBe('Bridges Scene 1 & Scene 3');
        expect(snap.s3Text).toBe('Willie Nelson');
        expect(snap.bridgeUntouched).toBe('true');
        expect(snap.bridgeClass).toContain('bg-zinc-800/60');
        expect(snap.bridgeClass).toContain('border-dashed');
        expect(snap.bridgeClass).not.toContain('bg-zinc-950');
      }
    });
  });

  describe('Pass 4 Empty Draft Pruning, One-Shot Scene 2 Auto-Tease & Design System Sync', () => {
    it('fires onRegenerate("") instead of silently returning when Create Zcene is clicked with empty active Scene 2 or Scene 4', () => {
      const onRegenerate = vi.fn();
      const twoSceneDraftWithEmptyActive2: any[] = [
        {
          id: 'scene-1',
          sceneId: 'scene-1',
          sceneIndex: 0,
          title: 'Massive Attack',
          seedArtists: 'Massive Attack',
          graphData: { nodes: [], links: [] },
        },
        {
          id: 'scene-2',
          sceneId: 'scene-2',
          sceneIndex: 1,
          title: 'Scene 2',
          seedArtists: '',
          graphData: { nodes: [], links: [] },
        },
      ];

      const { rerender } = render(
        <GraphPage
          {...baseProps}
          user={{ uid: 'user-1' } as any}
          seedArtists=""
          scenes={twoSceneDraftWithEmptyActive2}
          activeSceneId="scene-2"
          onRegenerate={onRegenerate}
        />
      );

      const createBtn = screen.getByRole('button', { name: /Create Zcene/i });
      expect(createBtn).not.toBeDisabled();
      fireEvent.click(createBtn);
      expect(onRegenerate).toHaveBeenCalledTimes(1);
      expect(onRegenerate).toHaveBeenCalledWith('');

      onRegenerate.mockClear();

      const fourSceneDraftWithEmptyActive4: any[] = [
        {
          id: 'scene-1',
          sceneId: 'scene-1',
          sceneIndex: 0,
          title: 'Caliban',
          seedArtists: 'Caliban',
          graphData: { nodes: [], links: [] },
        },
        {
          id: 'scene-2',
          sceneId: 'scene-2',
          sceneIndex: 1,
          title: 'Bridge Scene',
          customName: 'Bridge Scene',
          seedArtists: 'Caliban::Mae',
          graphData: { nodes: [], links: [] },
        },
        {
          id: 'scene-3',
          sceneId: 'scene-3',
          sceneIndex: 2,
          title: 'Mae',
          seedArtists: 'Mae',
          graphData: { nodes: [], links: [] },
        },
        {
          id: 'scene-4',
          sceneId: 'scene-4',
          sceneIndex: 3,
          title: 'Scene 4',
          seedArtists: '',
          graphData: { nodes: [], links: [] },
        },
      ];

      rerender(
        <GraphPage
          {...baseProps}
          user={{ uid: 'user-1' } as any}
          seedArtists=""
          scenes={fourSceneDraftWithEmptyActive4}
          activeSceneId="scene-4"
          onRegenerate={onRegenerate}
        />
      );

      const createBtn4 = screen.getByRole('button', { name: /Create Zcene/i });
      expect(createBtn4).not.toBeDisabled();
      fireEvent.click(createBtn4);
      expect(onRegenerate).toHaveBeenCalledTimes(1);
      expect(onRegenerate).toHaveBeenCalledWith('');
    });

    it('pruneEmptyDraftScenes drops 0-root drafts, preserves populated/curated scenes, re-indexes canonically, and renumbers bridges', () => {
      const mixedScenes: any[] = [
        {
          id: 'scene-1',
          sceneId: 'scene-1',
          sceneIndex: 0,
          seedArtists: 'Caliban',
          graphData: { nodes: [], links: [] },
        },
        {
          id: 'scene-2',
          sceneId: 'scene-2',
          sceneIndex: 1,
          customName: 'Bridge Scene 1',
          seedArtists: 'Caliban::Mae',
          graphData: { nodes: [], links: [] },
        },
        {
          id: 'scene-3',
          sceneId: 'scene-3',
          sceneIndex: 2,
          seedArtists: 'Mae',
          graphData: { nodes: [], links: [] },
        },
        {
          id: 'scene-4',
          sceneId: 'scene-4',
          sceneIndex: 3,
          seedArtists: '',
          graphData: { nodes: [], links: [] },
        },
      ];

      const pruned = pruneEmptyDraftScenes(mixedScenes);
      expect(pruned.didPrune).toBe(true);
      expect(pruned.scenes).toHaveLength(3);
      expect(pruned.scenes.map(s => s.sceneId)).toEqual(['scene-1', 'scene-2', 'scene-3']);
      expect(pruned.scenes[1].customName).toBe('Bridge Scene');
      expect(pruned.sceneIdMap['scene-3']).toBe('scene-3');
      expect(pruned.sceneIdMap['scene-4']).toBeUndefined();
    });

    it('runs one-shot optional Scene 2 auto-tease on 0 -> 1 root add, uses hollow solid tokens on uncommitted empty scenes (no border-dashed), commits to solid Recessed Surface, and syncs DesignSystem.tsx', () => {
      const onAddScene = vi.fn();
      const onUpdateSeedArtists = vi.fn();
      const freshScenes: any[] = [
        {
          id: 'scene-1',
          sceneId: 'scene-1',
          sceneIndex: 0,
          title: 'Scene 1',
          seedArtists: '',
          graphData: { nodes: [], links: [] },
        },
      ];

      const { rerender } = render(
        <GraphPage
          {...baseProps}
          projectId="fresh-proj-1"
          seedArtists=""
          scenes={freshScenes}
          activeSceneId="scene-1"
          onAddScene={onAddScene}
          onUpdateSeedArtists={onUpdateSeedArtists}
        />
      );

      // Fresh empty Scene 1 on initial arrival renders hollow (bg-transparent + solid border + bg-zinc-900 input)
      const emptyScene1Card = screen.getByTestId('scene-pill-scene-1');
      expect(emptyScene1Card.getAttribute('data-uncommitted-empty')).toBe('true');
      expect(emptyScene1Card.className).toContain('bg-transparent');
      expect(emptyScene1Card.className).toContain('border-zinc-700/80');
      expect(emptyScene1Card.className).not.toContain('bg-zinc-950');
      expect(emptyScene1Card.className).not.toContain('border-dashed');
      expect(emptyScene1Card.className).not.toContain('border-primary');

      const input = screen.getByTestId('seed-input');
      expect(input).toHaveAttribute('placeholder', 'Add root artist');
      expect(input.className).toContain('bg-zinc-900');
      fireEvent.change(input, { target: { value: 'Massive Attack' } });
      fireEvent.submit(input.closest('form')!);

      expect(onUpdateSeedArtists).toHaveBeenCalledWith('Massive Attack');
      expect(onAddScene).toHaveBeenCalledTimes(1);

      // Rerender with Scene 1 committed and auto-teased empty Scene 2 active
      const teasedScenes: any[] = [
        {
          id: 'scene-1',
          sceneId: 'scene-1',
          sceneIndex: 0,
          title: 'Massive Attack',
          seedArtists: 'Massive Attack',
          graphData: { nodes: [], links: [] },
        },
        {
          id: 'scene-2',
          sceneId: 'scene-2',
          sceneIndex: 1,
          title: 'Scene 2',
          seedArtists: '',
          graphData: { nodes: [], links: [] },
        },
      ];

      rerender(
        <GraphPage
          {...baseProps}
          projectId="fresh-proj-1"
          seedArtists=""
          scenes={teasedScenes}
          activeSceneId="scene-2"
          onAddScene={onAddScene}
          onUpdateSeedArtists={onUpdateSeedArtists}
        />
      );

      const committedScene1Card = screen.getByTestId('scene-pill-scene-1');
      expect(committedScene1Card.getAttribute('data-uncommitted-empty')).toBe('false');
      expect(committedScene1Card.className).toContain('bg-zinc-950');
      expect(committedScene1Card.className).not.toContain('bg-transparent');

      const scene2Card = screen.getByTestId('scene-pill-scene-2');
      expect(scene2Card.getAttribute('data-uncommitted-empty')).toBe('true');
      expect(scene2Card.getAttribute('data-optional-draft')).toBe('true');
      expect(scene2Card.className).toContain('bg-transparent');
      expect(scene2Card.className).toContain('border-zinc-700/80');
      expect(scene2Card.className).not.toContain('bg-zinc-950');
      expect(scene2Card.className).not.toContain('border-dashed');
      expect(scene2Card.className).not.toContain('border-primary');

      const scene2Badge = screen.getByTestId('scene-stop-badge-scene-2');
      expect(scene2Badge.className).toContain('border-zinc-700');
      expect(scene2Badge.className).toContain('text-zinc-400');

      const scene2Input = screen.getByTestId('seed-input');
      expect(scene2Input).toHaveAttribute('placeholder', 'Add 2nd artist (optional)');
      expect(scene2Input.className).toContain('bg-zinc-900');
      expect(scene2Input.className).toContain('border-zinc-800');
      expect(scene2Input.className).toContain('focus:ring-1');
      expect(scene2Input.className).toContain('focus:ring-primary');
      expect(scene2Input.className).not.toContain('focus:ring-zinc-500/50');
      expect(scene2Input.className).not.toContain('focus:border-zinc-600');

      // Clicking back into Scene 1 and adding a 2nd root does NOT re-trigger onAddScene
      rerender(
        <GraphPage
          {...baseProps}
          projectId="fresh-proj-1"
          seedArtists="Massive Attack"
          scenes={teasedScenes.slice(0, 1)}
          activeSceneId="scene-1"
          onAddScene={onAddScene}
          onUpdateSeedArtists={onUpdateSeedArtists}
        />
      );
      const scene1Input = screen.getByTestId('seed-input');
      fireEvent.change(scene1Input, { target: { value: 'Portishead' } });
      fireEvent.submit(scene1Input.closest('form')!);
      expect(onAddScene).toHaveBeenCalledTimes(1);

      // DesignSystem.tsx documents hollow Uncommitted / Optional Empty Draft state + Recessed Surface + unified primary focus ring without em-dashes
      const dsSrc = fs.readFileSync(path.resolve(__dirname, '../components/DesignSystem.tsx'), 'utf-8');
      expect(dsSrc).toContain('Uncommitted / Optional Empty Draft (Hollow Solid)');
      expect(dsSrc).toContain('Recessed Surface');
      expect(dsSrc).toContain('#09090b');
      expect(dsSrc).toContain('Add 2nd artist (optional)');
      expect(dsSrc).not.toContain('neutral focus ring');
      const routeSectionSlice = dsSrc.slice(
        dsSrc.indexOf('Route / Stops Scene Cards &amp; Action Menu'),
        dsSrc.indexOf('Header Utility Button Parity')
      );
      expect(routeSectionSlice).not.toContain('\u2014');
    });

    it('auto-focuses Scene 1 on desktop fresh blank arrival without dismissing onboarding, keeps auto-teased Scene 2 unfocused, focuses explicit + Add Scene on desktop, and suppresses auto-focus on mobile/populated/guest boards', () => {
      const mockMatchMedia = (desktop: boolean, coarse = false) => {
        Object.defineProperty(window, 'matchMedia', {
          writable: true,
          value: vi.fn().mockImplementation((query: string) => ({
            matches: query.includes('min-width: 768px') ? desktop : query.includes('pointer: coarse') ? coarse : false,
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

      const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb: FrameRequestCallback) => {
        cb(0);
        return 0;
      });

      try {
        // 1. Desktop fresh blank arrival: focuses Scene 1 without firing onUpdateProfile (Onboarding Step 1 preserved)
        mockMatchMedia(true, false);
        const onUpdateProfile = vi.fn();
        const onAddScene = vi.fn();
        const onUpdateSeedArtists = vi.fn();
        const blankScenes: any[] = [
          {
            id: 'scene-1',
            sceneId: 'scene-1',
            sceneIndex: 0,
            title: 'Scene 1',
            seedArtists: '',
            graphData: { nodes: [], links: [] },
          },
        ];

        const { rerender, unmount } = render(
          <GraphPage
            {...baseProps}
            projectId="fresh-desktop-1"
            seedArtists=""
            scenes={blankScenes}
            activeSceneId="scene-1"
            user={{ uid: 'u1' }}
            profile={{ onboardingProgress: {} }}
            onUpdateProfile={onUpdateProfile}
            onAddScene={onAddScene}
            onUpdateSeedArtists={onUpdateSeedArtists}
          />
        );

        const scene1Input = screen.getByTestId('seed-input');
        expect(document.activeElement).toBe(scene1Input);
        expect(onUpdateProfile).not.toHaveBeenCalled();

        // 2. Auto-teased Scene 2 (0 -> 1 root on fresh board): stays quietly unfocused
        fireEvent.change(scene1Input, { target: { value: 'Massive Attack' } });
        fireEvent.submit(scene1Input.closest('form')!);
        expect(onAddScene).toHaveBeenCalledTimes(1);

        const teasedScenes: any[] = [
          {
            id: 'scene-1',
            sceneId: 'scene-1',
            sceneIndex: 0,
            title: 'Massive Attack',
            seedArtists: 'Massive Attack',
            graphData: { nodes: [], links: [] },
          },
          {
            id: 'scene-2',
            sceneId: 'scene-2',
            sceneIndex: 1,
            title: 'Scene 2',
            seedArtists: '',
            graphData: { nodes: [], links: [] },
          },
        ];

        rerender(
          <GraphPage
            {...baseProps}
            projectId="fresh-desktop-1"
            seedArtists=""
            scenes={teasedScenes}
            activeSceneId="scene-2"
            user={{ uid: 'u1' }}
            profile={{ onboardingProgress: { step1: true } }}
            onUpdateProfile={onUpdateProfile}
            onAddScene={onAddScene}
            onUpdateSeedArtists={onUpdateSeedArtists}
          />
        );

        const teasedScene2Input = screen.getByTestId('seed-input');
        expect(teasedScene2Input).toHaveAttribute('placeholder', 'Add 2nd artist (optional)');
        expect(document.activeElement).not.toBe(teasedScene2Input);

        // 3. Explicit + Add Scene click on desktop: focuses newly added empty scene input
        fireEvent.click(screen.getByTestId('scene-pill-scene-1'));
        rerender(
          <GraphPage
            {...baseProps}
            projectId="fresh-desktop-1"
            seedArtists="Massive Attack"
            scenes={teasedScenes.slice(0, 1)}
            activeSceneId="scene-1"
            user={{ uid: 'u1' }}
            profile={{ onboardingProgress: { step1: true } }}
            onUpdateProfile={onUpdateProfile}
            onAddScene={onAddScene}
            onUpdateSeedArtists={onUpdateSeedArtists}
          />
        );

        fireEvent.click(screen.getByTestId('add-scene-button'));
        rerender(
          <GraphPage
            {...baseProps}
            projectId="fresh-desktop-1"
            seedArtists=""
            scenes={teasedScenes}
            activeSceneId="scene-2"
            user={{ uid: 'u1' }}
            profile={{ onboardingProgress: { step1: true } }}
            onUpdateProfile={onUpdateProfile}
            onAddScene={onAddScene}
            onUpdateSeedArtists={onUpdateSeedArtists}
          />
        );
        expect(document.activeElement).toBe(screen.getByTestId('seed-input'));
        unmount();

        // 4. Transient hydrating project switching to fresh blank project: must still focus once settled
        const hydratingPopulated = render(
          <GraphPage
            {...baseProps}
            projectId="fresh-desktop-2"
            isHydrating={true}
            data={{ nodes: [], links: [] }}
            seedArtists=""
            scenes={teasedScenes}
            activeSceneId="scene-1"
          />
        );
        expect(document.activeElement).not.toBe(screen.getByTestId('seed-input'));
        hydratingPopulated.rerender(
          <GraphPage
            {...baseProps}
            projectId="fresh-desktop-2"
            isHydrating={false}
            data={{ nodes: [], links: [] }}
            seedArtists=""
            scenes={blankScenes}
            activeSceneId="scene-1"
          />
        );
        expect(document.activeElement).toBe(screen.getByTestId('seed-input'));
        hydratingPopulated.unmount();

        // 5. Populated / curated / guest boards never steal focus
        const populatedRender = render(
          <GraphPage
            {...baseProps}
            projectId="curated-proj-1"
            seedArtists="Massive Attack"
            scenes={[
              {
                id: 'scene-1',
                sceneId: 'scene-1',
                sceneIndex: 0,
                title: 'Massive Attack',
                seedArtists: 'Massive Attack',
                graphData: { nodes: [{ id: 'scene-1::massive-attack-gb', label: 'Massive Attack', type: 'artist', group: 1 }], links: [] },
              },
            ]}
            activeSceneId="scene-1"
          />
        );
        expect(screen.queryByTestId('seed-input')).not.toBeInTheDocument();
        populatedRender.unmount();

        // 6. Mobile viewport (< 768px): suppresses auto-focus on blank arrival and on explicit + Add Scene
        mockMatchMedia(false, true);
        const mobileOnAddScene = vi.fn();
        const mobileRender = render(
          <GraphPage
            {...baseProps}
            projectId="mobile-proj-1"
            seedArtists=""
            scenes={blankScenes}
            activeSceneId="scene-1"
            onAddScene={mobileOnAddScene}
          />
        );
        const mobileInput = screen.getByTestId('seed-input');
        expect(document.activeElement).not.toBe(mobileInput);

        mobileRender.rerender(
          <GraphPage
            {...baseProps}
            projectId="mobile-proj-1"
            seedArtists="Massive Attack"
            scenes={[
              {
                id: 'scene-1',
                sceneId: 'scene-1',
                sceneIndex: 0,
                title: 'Massive Attack',
                seedArtists: 'Massive Attack',
                graphData: { nodes: [], links: [] },
              },
            ]}
            activeSceneId="scene-1"
            onAddScene={mobileOnAddScene}
          />
        );
        fireEvent.click(screen.getByTestId('add-scene-button'));
        mobileRender.rerender(
          <GraphPage
            {...baseProps}
            projectId="mobile-proj-1"
            seedArtists=""
            scenes={teasedScenes}
            activeSceneId="scene-2"
            onAddScene={mobileOnAddScene}
          />
        );
        expect(document.activeElement).not.toBe(screen.getByTestId('seed-input'));
        mobileRender.unmount();
      } finally {
        rafSpy.mockRestore();
      }
    });

    it('prunes stranded untouched draft Bridge Scenes on neighbor deletion (even with empty autoManagedBridgeIds) while protecting customized and curated scenes', () => {
      const preRemovalScenes: any[] = [
        {
          ...createEmptyProjectScene(0),
          id: 'scene-1',
          sceneId: 'scene-1',
          title: 'Madball',
          seedArtists: 'Madball',
        },
        {
          ...createEmptyProjectScene(1),
          id: 'scene-2',
          sceneId: 'scene-2',
          customName: 'Bridge Scene',
          title: 'Bridge Scene',
          name: 'Bridge Scene',
          seedArtists: 'Madball::NAILS',
        },
        {
          ...createEmptyProjectScene(2),
          id: 'scene-3',
          sceneId: 'scene-3',
          title: 'NAILS',
          seedArtists: 'NAILS',
        },
      ];

      // 1. Delete Scene 1 (Madball) with empty autoManagedBridgeIds (e.g. reloaded draft) -> Bridge Scene pruned, Scene 1 becomes NAILS
      const { remainingScenes: afterLeftDelete } = shiftSceneClusterCoordinates({
        scenes: preRemovalScenes,
        removedSceneId: 'scene-1',
        canvasLayout: [],
      });
      const prunedAfterLeft = pruneDanglingAutoBridgesAfterRemoval({
        scenes: afterLeftDelete,
        activeSceneId: 'scene-1',
        autoManagedBridgeIds: new Set(),
        dismissedBridgeGaps: new Set(),
        preRemovalScenes,
        removedSceneId: 'scene-1',
      });
      expect(prunedAfterLeft.scenes).toHaveLength(1);
      expect(prunedAfterLeft.scenes[0].sceneId).toBe('scene-1');
      expect(prunedAfterLeft.scenes[0].seedArtists).toBe('NAILS');
      expect(prunedAfterLeft.autoManagedBridgeIds.size).toBe(0);

      // 2. Delete Scene 3 (NAILS) with autoManagedBridgeIds populated -> Bridge Scene pruned and removed from autoManagedBridgeIds
      const { remainingScenes: afterRightDelete } = shiftSceneClusterCoordinates({
        scenes: preRemovalScenes,
        removedSceneId: 'scene-3',
        canvasLayout: [],
      });
      const prunedAfterRight = pruneDanglingAutoBridgesAfterRemoval({
        scenes: afterRightDelete,
        activeSceneId: 'scene-2',
        autoManagedBridgeIds: new Set(['scene-2']),
        dismissedBridgeGaps: new Set(),
        preRemovalScenes,
        removedSceneId: 'scene-3',
      });
      expect(prunedAfterRight.scenes).toHaveLength(1);
      expect(prunedAfterRight.scenes[0].sceneId).toBe('scene-1');
      expect(prunedAfterRight.scenes[0].seedArtists).toBe('Madball');
      expect(prunedAfterRight.autoManagedBridgeIds.size).toBe(0);

      // 3. Guardrail: customized 3rd-root Bridge Scene, custom-named Bridge Scene, anchored Bridge Scene, and curated Bridge Scene are NEVER pruned
      const withThirdRoot: any[] = [
        preRemovalScenes[0],
        { ...preRemovalScenes[1], seedArtists: 'Madball::NAILS::Converge' },
        preRemovalScenes[2],
      ];
      const keptThirdRoot = pruneDanglingAutoBridgesAfterRemoval({
        scenes: shiftSceneClusterCoordinates({ scenes: withThirdRoot, removedSceneId: 'scene-1', canvasLayout: [] }).remainingScenes,
        activeSceneId: 'scene-1',
        autoManagedBridgeIds: new Set(),
        dismissedBridgeGaps: new Set(),
        preRemovalScenes: withThirdRoot,
        removedSceneId: 'scene-1',
      });
      expect(keptThirdRoot.scenes).toHaveLength(2);
      expect(keptThirdRoot.scenes[0].seedArtists).toBe('Madball::NAILS::Converge');

      const withCustomName: any[] = [
        preRemovalScenes[0],
        { ...preRemovalScenes[1], customName: 'Heavy Mix', title: 'Heavy Mix', name: 'Heavy Mix' },
        preRemovalScenes[2],
      ];
      const keptCustomName = pruneDanglingAutoBridgesAfterRemoval({
        scenes: shiftSceneClusterCoordinates({ scenes: withCustomName, removedSceneId: 'scene-1', canvasLayout: [] }).remainingScenes,
        activeSceneId: 'scene-1',
        autoManagedBridgeIds: new Set(['scene-1']),
        dismissedBridgeGaps: new Set(),
        preRemovalScenes: withCustomName,
        removedSceneId: 'scene-1',
      });
      expect(keptCustomName.scenes).toHaveLength(2);
      expect(keptCustomName.scenes[0].customName).toBe('Heavy Mix');

      const withAnchors: any[] = [
        preRemovalScenes[0],
        { ...preRemovalScenes[1], discoveryFilters: { includeOrigins: ['United States'] } },
        preRemovalScenes[2],
      ];
      const keptAnchors = pruneDanglingAutoBridgesAfterRemoval({
        scenes: shiftSceneClusterCoordinates({ scenes: withAnchors, removedSceneId: 'scene-1', canvasLayout: [] }).remainingScenes,
        activeSceneId: 'scene-1',
        autoManagedBridgeIds: new Set(['scene-1']),
        dismissedBridgeGaps: new Set(),
        preRemovalScenes: withAnchors,
        removedSceneId: 'scene-1',
      });
      expect(keptAnchors.scenes).toHaveLength(2);

      const withCuratedBridge: any[] = [
        preRemovalScenes[0],
        {
          ...preRemovalScenes[1],
          curatedSeedArtists: 'Madball::NAILS',
          graphData: { nodes: [{ id: 'scene-2::madball-us', type: 'artist', label: 'Madball' }], links: [] },
        },
        preRemovalScenes[2],
      ];
      const keptCurated = pruneDanglingAutoBridgesAfterRemoval({
        scenes: shiftSceneClusterCoordinates({ scenes: withCuratedBridge, removedSceneId: 'scene-1', canvasLayout: [] }).remainingScenes,
        activeSceneId: 'scene-1',
        autoManagedBridgeIds: new Set(['scene-1']),
        dismissedBridgeGaps: new Set(),
        preRemovalScenes: withCuratedBridge,
        removedSceneId: 'scene-1',
      });
      expect(keptCurated.scenes).toHaveLength(2);
    });

    it('resets auto-bridge suppression on normal root edits/deletes, handles duplicate roots, and reorders draft scenes across bridges cleanly', () => {
      // 1. Live repro: removing a Bridge Scene never leaves sticky suppression once user edits Scene 1 or drops to 1 scene
      const sMadball = { ...createEmptyProjectScene(0), seedArtists: 'Madball', seedIds: ['madball'] };
      const sFugazi = { ...createEmptyProjectScene(1), seedArtists: 'Fugazi', seedIds: ['fugazi'] };
      const bridgedInitial = reconcileDraftBridgeScenes({
        scenes: [sMadball, sFugazi],
        activeSceneId: 'scene-2',
        editedSceneId: 'scene-2',
        autoManagedBridgeIds: new Set(),
        dismissedBridgeGaps: new Set(),
      });
      expect(bridgedInitial.scenes).toHaveLength(3);

      // Suppose Bridge Scene was dismissed while Madball & Fugazi existed, then Scene 2 was removed (dropping to 1 scene)
      const dismissedOnBridgeDelete = new Set([formatDismissedBridgePairKey(['Madball'], ['Fugazi'])]);
      const droppedToOne = pruneDanglingAutoBridgesAfterRemoval({
        scenes: [bridgedInitial.scenes[0]],
        activeSceneId: 'scene-1',
        autoManagedBridgeIds: new Set(),
        dismissedBridgeGaps: dismissedOnBridgeDelete,
      });
      expect(droppedToOne.dismissedBridgeGaps.size).toBe(0);

      // Even WITHOUT dropping to 1 scene: swapping Madball -> Radiohead in Scene 1 creates a fresh bridge cleanly
      const swappedScene1 = [
        { ...createEmptyProjectScene(0), seedArtists: 'Radiohead', seedIds: ['radiohead'] },
        { ...createEmptyProjectScene(1), seedArtists: 'Fugazi', seedIds: ['fugazi'] },
      ];
      const freshAfterRootSwap = reconcileDraftBridgeScenes({
        scenes: swappedScene1,
        activeSceneId: 'scene-1',
        editedSceneId: 'scene-1',
        autoManagedBridgeIds: new Set(),
        dismissedBridgeGaps: dismissedOnBridgeDelete,
      });
      expect(freshAfterRootSwap.scenes).toHaveLength(3);
      expect(freshAfterRootSwap.scenes[1].seedArtists).toBe('Radiohead::Fugazi');

      // 2. Deleting a middle standalone scene (B from [A, Bridge(A,B), B, Bridge(B,C), C]) re-bridges remaining disjoint pair (A, C)
      const threeRoots = [
        { ...createEmptyProjectScene(0), id: 'scene-1', sceneId: 'scene-1', seedArtists: 'Madball', seedIds: ['madball'] },
        { ...createEmptyProjectScene(1), id: 'scene-2', sceneId: 'scene-2', customName: 'Bridge Scene 1', title: 'Bridge Scene 1', name: 'Bridge Scene 1', seedArtists: 'Madball::Radiohead', seedIds: ['madball', 'radiohead'] },
        { ...createEmptyProjectScene(2), id: 'scene-3', sceneId: 'scene-3', seedArtists: 'Radiohead', seedIds: ['radiohead'] },
        { ...createEmptyProjectScene(3), id: 'scene-4', sceneId: 'scene-4', customName: 'Bridge Scene 2', title: 'Bridge Scene 2', name: 'Bridge Scene 2', seedArtists: 'Radiohead::Fugazi', seedIds: ['radiohead', 'fugazi'] },
        { ...createEmptyProjectScene(4), id: 'scene-5', sceneId: 'scene-5', seedArtists: 'Fugazi', seedIds: ['fugazi'] },
      ];
      const { remainingScenes: afterMiddleRootRemoved } = shiftSceneClusterCoordinates({
        scenes: threeRoots,
        removedSceneId: 'scene-3',
        canvasLayout: [],
      });
      const prunedMiddle = pruneDanglingAutoBridgesAfterRemoval({
        scenes: afterMiddleRootRemoved,
        activeSceneId: 'scene-1',
        autoManagedBridgeIds: new Set(['scene-2', 'scene-3']),
        dismissedBridgeGaps: new Set(),
        preRemovalScenes: threeRoots,
        removedSceneId: 'scene-3',
      });
      const rebridgedAC = reconcileDraftBridgeScenes({
        scenes: prunedMiddle.scenes,
        activeSceneId: prunedMiddle.activeSceneId,
        editedSceneId: null,
        reconcileAllPairs: true,
        autoManagedBridgeIds: prunedMiddle.autoManagedBridgeIds,
        dismissedBridgeGaps: prunedMiddle.dismissedBridgeGaps,
      });
      expect(rebridgedAC.scenes.map(s => s.customName || `Scene ${s.sceneIndex + 1}`)).toEqual(['Scene 1', 'Bridge Scene', 'Scene 3']);
      expect(rebridgedAC.scenes[1].seedArtists).toBe('Madball::Fugazi');

      // 3. Duplicate roots edge case: shared root prunes/suppresses bridge with zero opt-out; diverges cleanly when edited
      const duplicateShare = reconcileDraftBridgeScenes({
        scenes: [
          { ...createEmptyProjectScene(0), seedArtists: 'Radiohead', seedIds: ['radiohead'] },
          { ...createEmptyProjectScene(1), customName: 'Bridge Scene', title: 'Bridge Scene', name: 'Bridge Scene', seedArtists: 'Radiohead::Fugazi', seedIds: ['radiohead', 'fugazi'] },
          { ...createEmptyProjectScene(2), seedArtists: 'Radiohead', seedIds: ['radiohead'] },
        ],
        activeSceneId: 'scene-3',
        editedSceneId: 'scene-3',
        autoManagedBridgeIds: new Set(['scene-2']),
        dismissedBridgeGaps: new Set(),
      });
      expect(duplicateShare.scenes).toHaveLength(2);
      expect(duplicateShare.dismissedBridgeGaps.size).toBe(0);

      const divergedAgain = reconcileDraftBridgeScenes({
        scenes: duplicateShare.scenes.map((sc, i) => (i === 1 ? { ...sc, seedArtists: 'Madball', seedIds: ['madball'] } : sc)),
        activeSceneId: 'scene-2',
        editedSceneId: 'scene-2',
        autoManagedBridgeIds: duplicateShare.autoManagedBridgeIds,
        dismissedBridgeGaps: duplicateShare.dismissedBridgeGaps,
      });
      expect(divergedAgain.scenes).toHaveLength(3);
      expect(divergedAgain.scenes[1].seedArtists).toBe('Radiohead::Madball');

      // 4. Smart draft reordering jumps untouched bridges cleanly, follows focus, preserves dismissed pairs, and enforces Law 44
      const reorderedUp = reorderDraftScenesWithBridgeReconcile({
        scenes: divergedAgain.scenes,
        sceneIdToMove: 'scene-3',
        direction: 'left',
        autoManagedBridgeIds: divergedAgain.autoManagedBridgeIds,
        dismissedBridgeGaps: new Set(),
      });
      expect(reorderedUp.didReorder).toBe(true);
      expect(reorderedUp.activeSceneId).toBe('scene-1');
      expect(reorderedUp.scenes.map(s => s.seedArtists)).toEqual(['Madball', 'Madball::Radiohead', 'Radiohead']);
      expect(reorderedUp.scenes[1].customName).toBe('Bridge Scene');

      // Dismissed unordered artist pair stays dismissed after swapping [Radiohead, Madball] <-> [Madball, Radiohead]
      const dismissedSwap = reorderDraftScenesWithBridgeReconcile({
        scenes: [
          { ...createEmptyProjectScene(0), seedArtists: 'Madball', seedIds: ['madball'] },
          { ...createEmptyProjectScene(1), seedArtists: 'Radiohead', seedIds: ['radiohead'] },
        ],
        sceneIdToMove: 'scene-2',
        direction: 'left',
        autoManagedBridgeIds: new Set(),
        dismissedBridgeGaps: new Set([formatDismissedBridgePairKey(['Madball'], ['Radiohead'])]),
      });
      expect(dismissedSwap.didReorder).toBe(true);
      expect(dismissedSwap.scenes.map(s => s.seedArtists)).toEqual(['Radiohead', 'Madball']);
      expect(dismissedSwap.dismissedBridgeGaps.has('madball||radiohead')).toBe(true);

      // Hybrid Law 44 guard: draft reordering must never cross curated scene-1 or mutate it
      const hybridCuratedBridgeDraft = [
        {
          ...createEmptyProjectScene(0),
          seedArtists: 'Madball',
          graphData: { nodes: [{ id: 'scene-1::madball', type: 'artist', label: 'Madball' }], links: [] },
        },
        { ...createEmptyProjectScene(1), customName: 'Bridge Scene', title: 'Bridge Scene', name: 'Bridge Scene', seedArtists: 'Madball::Radiohead' },
        { ...createEmptyProjectScene(2), seedArtists: 'Radiohead' },
      ];
      const blockedHybrid = reorderDraftScenesWithBridgeReconcile({
        scenes: hybridCuratedBridgeDraft as any,
        sceneIdToMove: 'scene-3',
        direction: 'left',
        autoManagedBridgeIds: new Set(['scene-2']),
        dismissedBridgeGaps: new Set(),
      });
      expect(blockedHybrid.didReorder).toBe(false);

      // 1) Hybrid without initial Curated<->Draft bridge: moving Draft scene-4 left places Fugazi ahead of Radiohead, injects fresh Madball::Fugazi bridge, and never mutates Curated scene-1
      const hybridSwappable = [
        hybridCuratedBridgeDraft[0],
        { ...createEmptyProjectScene(1), seedArtists: 'Radiohead' },
        { ...createEmptyProjectScene(2), customName: 'Bridge Scene', title: 'Bridge Scene', name: 'Bridge Scene', seedArtists: 'Radiohead::Fugazi' },
        { ...createEmptyProjectScene(3), seedArtists: 'Fugazi' },
      ];
      const allowedHybrid = reorderDraftScenesWithBridgeReconcile({
        scenes: hybridSwappable as any,
        sceneIdToMove: 'scene-4',
        direction: 'left',
        autoManagedBridgeIds: new Set(['scene-3']),
        dismissedBridgeGaps: new Set(),
      });
      expect(allowedHybrid.didReorder).toBe(true);
      expect(allowedHybrid.activeSceneId).toBe('scene-3');
      expect((allowedHybrid.scenes[0].graphData?.nodes?.length ?? 0)).toBe(1);
      expect(allowedHybrid.scenes.map(s => s.seedArtists)).toEqual([
        'Madball',
        'Madball::Fugazi',
        'Fugazi',
        'Fugazi::Radiohead',
        'Radiohead',
      ]);

      // 2) Full hybrid 5-stop board: moving Fugazi (scene-5) left jumps Bridge 2 to scene-3 and syncs both bridges in-place
      const hybridFiveStop = [
        hybridCuratedBridgeDraft[0],
        { ...createEmptyProjectScene(1), customName: 'Bridge Scene 1', title: 'Bridge Scene 1', name: 'Bridge Scene 1', seedArtists: 'Madball::Radiohead' },
        { ...createEmptyProjectScene(2), seedArtists: 'Radiohead' },
        { ...createEmptyProjectScene(3), customName: 'Bridge Scene 2', title: 'Bridge Scene 2', name: 'Bridge Scene 2', seedArtists: 'Radiohead::Fugazi' },
        { ...createEmptyProjectScene(4), seedArtists: 'Fugazi' },
      ];
      const allowedHybridFive = reorderDraftScenesWithBridgeReconcile({
        scenes: hybridFiveStop as any,
        sceneIdToMove: 'scene-5',
        direction: 'left',
        autoManagedBridgeIds: new Set(['scene-2', 'scene-4']),
        dismissedBridgeGaps: new Set(),
      });
      expect(allowedHybridFive.didReorder).toBe(true);
      expect(allowedHybridFive.activeSceneId).toBe('scene-3');
      expect((allowedHybridFive.scenes[0].graphData?.nodes?.length ?? 0)).toBe(1);
      expect(allowedHybridFive.scenes.map(s => s.seedArtists)).toEqual([
        'Madball',
        'Madball::Fugazi',
        'Fugazi',
        'Fugazi::Radiohead',
        'Radiohead',
      ]);
    });
  });

  describe('V49.3 Global Archive Surname SearchTokens & Surgical 0 -> 1 Auto-Collapse', () => {
    it('1. buildArtistSearchTokens, pickPrimarySearchToken, and matchesAllArtistQueryWords handle surnames, punctuation, acronyms, diacritics, and skip "th" stopword bloat', () => {
      const beethovenTokens = buildArtistSearchTokens(['Ludwig van Beethoven', 'ludwig-van-beethoven']);
      expect(beethovenTokens).toContain('be');
      expect(beethovenTokens).toContain('beet');
      expect(beethovenTokens).toContain('beethoven');
      expect(beethovenTokens).toContain('ludwig');

      const sakamotoTokens = buildArtistSearchTokens(['Ryuichi Sakamoto', 'ryuichi-sakamoto']);
      expect(sakamotoTokens).toContain('sa');
      expect(sakamotoTokens).toContain('saka');
      expect(sakamotoTokens).toContain('sakamoto');
      expect(sakamotoTokens).toContain('ryuichi');

      expect(buildArtistSearchTokens(['Wolfgang Amadeus Mozart'])).toContain('mozart');
      expect(buildArtistSearchTokens(['John Zorn'])).toContain('zorn');
      expect(buildArtistSearchTokens(['David Sylvian'])).toContain('sylvian');
      expect(buildArtistSearchTokens(['Nobukazu Takemura'])).toContain('takemura');

      const sigurTokens = buildArtistSearchTokens(['Sigur Rós']);
      expect(sigurTokens).toContain('sigur');
      expect(sigurTokens).toContain('ros');

      const remTokens = buildArtistSearchTokens(['R.E.M.', 'r-e-m']);
      expect(remTokens).toContain('re');
      expect(remTokens).toContain('rem');

      const bachTokens = buildArtistSearchTokens(['J. S. Bach', 'j-s-bach']);
      expect(bachTokens).toContain('js');
      expect(bachTokens).toContain('bach');

      const h2oTokens = buildArtistSearchTokens(['H2O', 'h2o']);
      expect(h2oTokens).toContain('h2');
      expect(h2oTokens).toContain('h2o');

      // Stopword "the" emits only "the" (never "th"), whereas real "th" words emit "th"
      const mcdTokens = buildArtistSearchTokens(['The Murder City Devils']);
      expect(mcdTokens).toContain('the');
      expect(mcdTokens).not.toContain('th');
      expect(mcdTokens).toContain('murder');
      expect(mcdTokens).toContain('devils');

      expect(buildArtistSearchTokens(['Thrice'])).toContain('th');
      expect(buildArtistSearchTokens(['Thursday'])).toContain('th');

      // Primary token selection & multi-word checks
      expect(pickPrimarySearchToken('beethoven')).toEqual({ primaryToken: 'beethoven', queryWords: ['beethoven'] });
      expect(pickPrimarySearchToken('R.E.M.')).toEqual({ primaryToken: 'rem', queryWords: ['rem'] });
      expect(pickPrimarySearchToken('J. S. Bach')).toEqual({ primaryToken: 'bach', queryWords: ['j', 's', 'bach'] });
      expect(pickPrimarySearchToken('the murder')).toEqual({ primaryToken: 'murder', queryWords: ['the', 'murder'] });
      expect(pickPrimarySearchToken('the m')).toEqual({ primaryToken: null, queryWords: ['the', 'm'] });
      expect(pickPrimarySearchToken('ludwig beet')).toEqual({ primaryToken: 'ludwig', queryWords: ['ludwig', 'beet'] });

      expect(matchesAllArtistQueryWords('Ludwig van Beethoven', ['ludwig', 'beet'])).toBe(true);
      expect(matchesAllArtistQueryWords('Ludwig van Beethoven', ['ludwig', 'mozart'])).toBe(false);
      expect(matchesAllArtistQueryWords('J. S. Bach', ['j', 's', 'bach'])).toBe(true);
      expect(matchesAllArtistQueryWords('J. S. Bach', ['js', 'bach'])).toBe(true);
      expect(matchesAllArtistQueryWords('R.E.M.', ['rem'])).toBe(true);
      expect(matchesAllArtistQueryWords('The Murder City Devils', ['murder', 'city'])).toBe(true);
    });

    it('2. searchGlobalArtistSuggestions matches surnames and partial surnames via searchTokens array-contains, ranks matches, and falls back to documentId() when < limitCount', async () => {
      const makeDoc = (id: string, name: string, genre: string, origin: string) => ({
        id,
        data: () => ({
          cacheKey: id,
          artistId: id.replace(/-[a-z]{2}$/, ''),
          seedArtists: name,
          detailsCache: JSON.stringify({ details: { artist: name, genre, origin } }),
        }),
      });

      // Surname query "beethoven" -> array-contains 'beethoven'
      mockGetDocs.mockResolvedValueOnce({
        docs: [makeDoc('ludwig-van-beethoven-de', 'Ludwig van Beethoven', 'Classical', 'Germany')],
        size: 1,
        empty: false,
      });
      const beethovenRes = await searchGlobalArtistSuggestions('beethoven');
      expect(where).toHaveBeenCalledWith('searchTokens', 'array-contains', 'beethoven');
      expect(beethovenRes.map((r) => r.name)).toEqual(['Ludwig van Beethoven']);

      // Partial surname "saka" -> array-contains 'saka'
      clearPrefixSuggestionCache();
      mockGetDocs.mockResolvedValueOnce({
        docs: [makeDoc('ryuichi-sakamoto-jp', 'Ryuichi Sakamoto', 'Ambient / Electronic', 'Japan')],
        size: 1,
        empty: false,
      });
      const sakaRes = await searchGlobalArtistSuggestions('saka');
      expect(where).toHaveBeenCalledWith('searchTokens', 'array-contains', 'saka');
      expect(sakaRes[0]).toMatchObject({ id: 'ryuichi-sakamoto-jp', name: 'Ryuichi Sakamoto' });

      // Multi-word partial "ludwig beet" filters out non-matching Ludwig artists
      clearPrefixSuggestionCache();
      mockGetDocs.mockResolvedValueOnce({
        docs: [
          makeDoc('ludwig-van-beethoven-de', 'Ludwig van Beethoven', 'Classical', 'Germany'),
          makeDoc('ludwig-goransson-se', 'Ludwig Goransson', 'Score', 'Sweden'),
        ],
        size: 2,
        empty: false,
      });
      const multiWordRes = await searchGlobalArtistSuggestions('ludwig beet');
      expect(multiWordRes.map((r) => r.name)).toEqual(['Ludwig van Beethoven']);

      // Omitted "The " multi-word "murder city"
      clearPrefixSuggestionCache();
      mockGetDocs.mockResolvedValueOnce({
        docs: [makeDoc('the-murder-city-devils-us', 'The Murder City Devils', 'Punk Rock', 'United States')],
        size: 1,
        empty: false,
      });
      const mcdRes = await searchGlobalArtistSuggestions('murder city');
      expect(mcdRes.map((r) => r.name)).toEqual(['The Murder City Devils']);

      // Legacy fallback: array-contains returns empty, documentId() range fallback returns unindexed doc
      clearPrefixSuggestionCache();
      mockGetDocs
        .mockResolvedValueOnce({ docs: [], size: 0, empty: true })
        .mockResolvedValueOnce({
          docs: [makeDoc('beethoven-unindexed-de', 'Beethoven Unindexed', 'Classical', 'Germany')],
          size: 1,
          empty: false,
        });
      const fallbackRes = await searchGlobalArtistSuggestions('beet');
      expect(documentId).toHaveBeenCalled();
      expect(fallbackRes.map((r) => r.name)).toEqual(['Beethoven Unindexed']);
    });

    it('3. multi-scene drafting auto-collapses Scene 2/3 on 0 -> 1 commit even when auto-Bridge shifts scene-2 -> scene-3', () => {
      Object.defineProperty(window, 'matchMedia', {
        writable: true,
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

      const MultiSceneDraftHarness: React.FC = () => {
        const [scenesState, setScenesState] = React.useState<any[]>([
          { ...createEmptyProjectScene(0), id: 'scene-1', sceneId: 'scene-1' },
        ]);
        const [activeSceneIdState, setActiveSceneIdState] = React.useState('scene-1');
        const [seedArtistsState, setSeedArtistsState] = React.useState('');
        const autoBridgeRef = React.useRef<Set<string>>(new Set());
        const dismissedRef = React.useRef<Set<string>>(new Set());
        const scenesRef = React.useRef(scenesState);
        const activeRef = React.useRef(activeSceneIdState);
        scenesRef.current = scenesState;
        activeRef.current = activeSceneIdState;

        const handleUpdateSeedArtists = (newSeeds: string) => {
          setSeedArtistsState(newSeeds);
          const idx = scenesRef.current.findIndex((s) => (s.sceneId || s.id) === activeRef.current);
          if (idx === -1) return;
          const updated = scenesRef.current.map((s, i) => (i === idx ? { ...s, seedArtists: newSeeds } : s));
          const reconciled = reconcileDraftBridgeScenes({
            scenes: updated,
            activeSceneId: activeRef.current,
            editedSceneId: activeRef.current,
            autoManagedBridgeIds: autoBridgeRef.current,
            dismissedBridgeGaps: dismissedRef.current,
          });
          autoBridgeRef.current = reconciled.autoManagedBridgeIds;
          dismissedRef.current = reconciled.dismissedBridgeGaps;
          scenesRef.current = reconciled.scenes;
          setScenesState(reconciled.scenes);
          if (reconciled.activeSceneId !== activeRef.current) {
            activeRef.current = reconciled.activeSceneId;
            setActiveSceneIdState(reconciled.activeSceneId);
          }
        };

        const handleAddScene = () => {
          const nextIdx = scenesRef.current.length;
          const nextScene = {
            ...createEmptyProjectScene(nextIdx),
            id: `scene-${nextIdx + 1}`,
            sceneId: `scene-${nextIdx + 1}`,
          };
          const nextScenes = [...scenesRef.current, nextScene];
          scenesRef.current = nextScenes;
          setScenesState(nextScenes);
          activeRef.current = nextScene.sceneId;
          setActiveSceneIdState(nextScene.sceneId);
          setSeedArtistsState('');
        };

        const handleSelectScene = (targetId: string) => {
          const target = scenesRef.current.find((s) => (s.sceneId || s.id) === targetId);
          if (!target) return;
          activeRef.current = targetId;
          setActiveSceneIdState(targetId);
          setSeedArtistsState(target.seedArtists || '');
        };

        return (
          <GraphPage
            {...baseProps}
            projectId="draft-triptych-1"
            seedArtists={seedArtistsState}
            scenes={scenesState}
            activeSceneId={activeSceneIdState}
            onUpdateSeedArtists={handleUpdateSeedArtists}
            onAddScene={handleAddScene}
            onSelectScene={handleSelectScene}
          />
        );
      };

      render(<MultiSceneDraftHarness />);

      // 1. Add Ryuichi Sakamoto to Scene 1 -> auto-teases optional Scene 2
      const scene1Input = screen.getByTestId('seed-input');
      fireEvent.change(scene1Input, { target: { value: 'Ryuichi Sakamoto' } });
      fireEvent.submit(scene1Input.closest('form')!);

      expect(screen.getByTestId('scene-pill-scene-1').getAttribute('data-expanded')).toBe('false');
      expect(screen.getByTestId('scene-pill-scene-2').getAttribute('data-expanded')).toBe('true');

      // 2. Add Madball to Scene 2 -> auto-inserts Bridge Scene at scene-2 and shifts Madball to scene-3
      const scene2Input = screen.getByTestId('seed-input');
      fireEvent.change(scene2Input, { target: { value: 'Madball' } });
      fireEvent.submit(scene2Input.closest('form')!);

      const scene3Card = screen.getByTestId('scene-pill-scene-3');
      expect(scene3Card.getAttribute('data-expanded')).toBe('false');
      expect(scene3Card.getAttribute('aria-expanded')).toBe('false');
      expect(screen.getByTestId('scene-pill-scene-2').textContent).toContain('Bridge Scene');
      expect(screen.getByTestId('scene-roots-subtitle-scene-3')).toHaveTextContent('Madball');
      expect(screen.queryByTestId('seed-input')).not.toBeInTheDocument();
    });

    it('4. keyboard Enter commit on Scene 2..5 collapses and blurs, while clicking + Add Scene expands and desktop-focuses Scene 4', () => {
      Object.defineProperty(window, 'matchMedia', {
        writable: true,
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

      const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb: FrameRequestCallback) => {
        cb(0);
        return 0;
      });

      try {
        const KeyboardHarness: React.FC = () => {
          const [scenesState, setScenesState] = React.useState<any[]>([
            { ...createEmptyProjectScene(0), id: 'scene-1', sceneId: 'scene-1', seedArtists: 'Ryuichi Sakamoto' },
            { ...createEmptyProjectScene(1), id: 'scene-2', sceneId: 'scene-2', seedArtists: '' },
          ]);
          const [activeSceneIdState, setActiveSceneIdState] = React.useState('scene-2');
          const [seedArtistsState, setSeedArtistsState] = React.useState('');
          const autoBridgeRef = React.useRef<Set<string>>(new Set());
          const dismissedRef = React.useRef<Set<string>>(new Set());
          const scenesRef = React.useRef(scenesState);
          const activeRef = React.useRef(activeSceneIdState);
          scenesRef.current = scenesState;
          activeRef.current = activeSceneIdState;

          const handleUpdateSeedArtists = (newSeeds: string) => {
            setSeedArtistsState(newSeeds);
            const idx = scenesRef.current.findIndex((s) => (s.sceneId || s.id) === activeRef.current);
            if (idx === -1) return;
            const updated = scenesRef.current.map((s, i) => (i === idx ? { ...s, seedArtists: newSeeds } : s));
            const reconciled = reconcileDraftBridgeScenes({
              scenes: updated,
              activeSceneId: activeRef.current,
              editedSceneId: activeRef.current,
              autoManagedBridgeIds: autoBridgeRef.current,
              dismissedBridgeGaps: dismissedRef.current,
            });
            autoBridgeRef.current = reconciled.autoManagedBridgeIds;
            dismissedRef.current = reconciled.dismissedBridgeGaps;
            scenesRef.current = reconciled.scenes;
            setScenesState(reconciled.scenes);
            if (reconciled.activeSceneId !== activeRef.current) {
              activeRef.current = reconciled.activeSceneId;
              setActiveSceneIdState(reconciled.activeSceneId);
            }
          };

          const handleAddScene = () => {
            const nextIdx = scenesRef.current.length;
            const nextScene = {
              ...createEmptyProjectScene(nextIdx),
              id: `scene-${nextIdx + 1}`,
              sceneId: `scene-${nextIdx + 1}`,
            };
            const nextScenes = [...scenesRef.current, nextScene];
            scenesRef.current = nextScenes;
            setScenesState(nextScenes);
            activeRef.current = nextScene.sceneId;
            setActiveSceneIdState(nextScene.sceneId);
            setSeedArtistsState('');
          };

          return (
            <GraphPage
              {...baseProps}
              projectId="keyboard-triptych-1"
              seedArtists={seedArtistsState}
              scenes={scenesState}
              activeSceneId={activeSceneIdState}
              onUpdateSeedArtists={handleUpdateSeedArtists}
              onAddScene={handleAddScene}
            />
          );
        };

        render(<KeyboardHarness />);

        const s2Input = screen.getByTestId('seed-input');
        act(() => {
          s2Input.focus();
        });
        expect(document.activeElement).toBe(s2Input);

        fireEvent.change(s2Input, { target: { value: 'Madball' } });
        fireEvent.submit(s2Input.closest('form')!);

        expect(screen.getByTestId('scene-pill-scene-3').getAttribute('data-expanded')).toBe('false');
        expect(screen.queryByTestId('seed-input')).not.toBeInTheDocument();
        expect(document.activeElement).not.toBe(s2Input);

        // Clicking + Add Scene opens Scene 4 and desktop-focuses its empty "Add root artist" input
        fireEvent.click(screen.getByTestId('add-scene-button'));
        const scene4Card = screen.getByTestId('scene-pill-scene-4');
        expect(scene4Card.getAttribute('data-expanded')).toBe('true');
        const scene4Input = screen.getByTestId('seed-input');
        expect(scene4Input).toHaveAttribute('placeholder', 'Add artist (optional)');
        expect(document.activeElement).toBe(scene4Input);
      } finally {
        rafSpy.mockRestore();
      }
    });

    it('5. re-opening collapsed populated scene keeps seed-input on top with "Add root artist", keeps 1 -> 2 additions open, and keeps 1 -> 0 removal open', () => {
      const ReopenHarness: React.FC = () => {
        const [scenesState, setScenesState] = React.useState<any[]>([
          { ...createEmptyProjectScene(0), id: 'scene-1', sceneId: 'scene-1', seedArtists: 'Ryuichi Sakamoto' },
          { ...createEmptyProjectScene(1), id: 'scene-2', sceneId: 'scene-2', customName: 'Bridge Scene', title: 'Bridge Scene', name: 'Bridge Scene', seedArtists: 'Ryuichi Sakamoto::Madball' },
          { ...createEmptyProjectScene(2), id: 'scene-3', sceneId: 'scene-3', seedArtists: '' },
        ]);
        const [activeSceneIdState, setActiveSceneIdState] = React.useState('scene-3');
        const [seedArtistsState, setSeedArtistsState] = React.useState('');
        const scenesRef = React.useRef(scenesState);
        const activeRef = React.useRef(activeSceneIdState);
        scenesRef.current = scenesState;
        activeRef.current = activeSceneIdState;

        const handleUpdateSeedArtists = (newSeeds: string) => {
          setSeedArtistsState(newSeeds);
          const nextScenes = scenesRef.current.map((s) =>
            (s.sceneId || s.id) === activeRef.current ? { ...s, seedArtists: newSeeds } : s
          );
          scenesRef.current = nextScenes;
          setScenesState(nextScenes);
        };

        return (
          <GraphPage
            {...baseProps}
            projectId="reopen-complex-1"
            seedArtists={seedArtistsState}
            scenes={scenesState}
            activeSceneId={activeSceneIdState}
            onUpdateSeedArtists={handleUpdateSeedArtists}
          />
        );
      };

      render(<ReopenHarness />);

      // Commit 1st root -> Scene 3 collapses
      const initialInput = screen.getByTestId('seed-input');
      fireEvent.change(initialInput, { target: { value: 'Madball' } });
      fireEvent.submit(initialInput.closest('form')!);
      const scene3Card = screen.getByTestId('scene-pill-scene-3');
      expect(scene3Card.getAttribute('data-expanded')).toBe('false');

      // Re-open Scene 3 intentionally -> existing layout kept intact (seed-input above seed-artist-row, "Add root artist" placeholder)
      fireEvent.click(scene3Card);
      expect(scene3Card.getAttribute('data-expanded')).toBe('true');

      const reopenedInput = screen.getByTestId('seed-input');
      expect(reopenedInput).toHaveAttribute('placeholder', 'Add root artist');
      const existingRow = screen.getByTestId('seed-artist-row');
      expect(existingRow).toHaveTextContent('Madball');
      expect(
        Boolean(reopenedInput.compareDocumentPosition(existingRow) & Node.DOCUMENT_POSITION_FOLLOWING)
      ).toBe(true);

      // 1 -> 2 intentional multi-root addition keeps the card expanded
      fireEvent.change(reopenedInput, { target: { value: 'Sick of It All' } });
      fireEvent.submit(reopenedInput.closest('form')!);
      expect(scene3Card.getAttribute('data-expanded')).toBe('true');
      expect(screen.getAllByTestId('seed-artist-row')).toHaveLength(2);

      // Removing down to 1 -> 0 keeps the card open so user can type a replacement root
      fireEvent.click(screen.getByLabelText('Remove Madball'));
      fireEvent.click(screen.getByLabelText('Remove Sick of It All'));
      expect(scene3Card.getAttribute('data-expanded')).toBe('true');
      expect(screen.queryAllByTestId('seed-artist-row')).toHaveLength(0);
      expect(screen.getByTestId('seed-input')).toBeInTheDocument();
    });

    it('6. DesignSystem.tsx documents searchTokens Global Archive search and 0 -> 1 auto-collapse with zero em-dashes', () => {
      const dsSrc = fs.readFileSync(path.resolve(__dirname, '../components/DesignSystem.tsx'), 'utf-8');
      const routeSectionSlice = dsSrc.slice(
        dsSrc.indexOf('Route / Stops Scene Cards &amp; Action Menu'),
        dsSrc.indexOf('Header Utility Button Parity')
      );
      const autocompleteSectionSlice = dsSrc.slice(
        dsSrc.indexOf('Blended Autocomplete Dropdown (ROOTS Panel)'),
        dsSrc.indexOf('Dropdowns & Selects')
      );

      expect(routeSectionSlice).toContain('0 -&gt; 1');
      expect(routeSectionSlice).not.toContain('\u2014');
      expect(autocompleteSectionSlice).toContain('searchTokens');
      expect(autocompleteSectionSlice).toContain('array-contains');
      expect(autocompleteSectionSlice).not.toContain('\u2014');
    });

    it('7. calm collapsed unmapped draft cards omit yellow highlight until expanded, while mapped boards retain yellow highlight when collapsed', () => {
      const CalmDraftHarness: React.FC = () => {
        const [scenesState, setScenesState] = React.useState<any[]>([
          { ...createEmptyProjectScene(0), id: 'scene-1', sceneId: 'scene-1', seedArtists: 'Ryuichi Sakamoto' },
          { ...createEmptyProjectScene(1), id: 'scene-2', sceneId: 'scene-2', customName: 'Bridge Scene 1', title: 'Bridge Scene 1', name: 'Bridge Scene 1', seedArtists: 'Ryuichi Sakamoto::Madball' },
          { ...createEmptyProjectScene(2), id: 'scene-3', sceneId: 'scene-3', seedArtists: '' },
        ]);
        const [activeSceneIdState, setActiveSceneIdState] = React.useState('scene-3');
        const [seedArtistsState, setSeedArtistsState] = React.useState('');
        const scenesRef = React.useRef(scenesState);
        const activeRef = React.useRef(activeSceneIdState);
        scenesRef.current = scenesState;
        activeRef.current = activeSceneIdState;

        const handleUpdateSeedArtists = (newSeeds: string) => {
          setSeedArtistsState(newSeeds);
          const nextScenes = scenesRef.current.map((s) =>
            (s.sceneId || s.id) === activeRef.current ? { ...s, seedArtists: newSeeds } : s
          );
          scenesRef.current = nextScenes;
          setScenesState(nextScenes);
        };

        return (
          <GraphPage
            {...baseProps}
            projectId="calm-draft-proj"
            seedArtists={seedArtistsState}
            scenes={scenesState}
            activeSceneId={activeSceneIdState}
            onUpdateSeedArtists={handleUpdateSeedArtists}
          />
        );
      };

      const { unmount } = render(<CalmDraftHarness />);

      // Auto-collapse Scene 3 on 0 -> 1 commit on unmapped board -> calm dark border/badge/title despite aria-selected="true"
      const s3Input = screen.getByTestId('seed-input');
      fireEvent.change(s3Input, { target: { value: 'Madball' } });
      fireEvent.submit(s3Input.closest('form')!);

      const s3Card = screen.getByTestId('scene-pill-scene-3');
      const s3Badge = screen.getByTestId('scene-stop-badge-scene-3');
      const s3Title = screen.getByTitle('Scene 3');
      expect(s3Card.getAttribute('aria-selected')).toBe('true');
      expect(s3Card.getAttribute('data-expanded')).toBe('false');
      expect(s3Card.className).toContain('bg-zinc-950');
      expect(s3Card.className).toContain('border-zinc-800');
      expect(s3Card.className).not.toContain('border-primary');
      expect(s3Badge.className).toContain('border-zinc-800');
      expect(s3Badge.className).not.toContain('text-primary');
      expect(s3Title.className).toContain('text-zinc-200');
      expect(s3Title.className).not.toContain('text-primary');

      // Clicking to expand Scene 3 keeps calm neutral border and white title (yellow stays reserved for focused inputs / camera-focused stop badges)
      fireEvent.click(s3Card);
      expect(s3Card.getAttribute('data-expanded')).toBe('true');
      expect(s3Card.className).toContain('border-zinc-700');
      expect(s3Card.className).not.toContain('border-primary');
      expect(s3Badge.className).toContain('text-zinc-200');
      expect(s3Title.className).toContain('text-white');
      expect(s3Title.className).not.toContain('text-primary');
      unmount();

      // Mapped multi-scene Zcene: clicking Scene 5 focuses camera truthfully and lights ONLY the stop circle badge (neutral container, white title)
      const mappedScenes = [
        { ...createEmptyProjectScene(0), id: 'scene-1', sceneId: 'scene-1', seedArtists: 'Ryuichi Sakamoto', graphData: { nodes: [{ id: 'scene-1::ryuichi-sakamoto-jp', label: 'Ryuichi Sakamoto', type: 'artist', group: 1 }], links: [] } },
        { ...createEmptyProjectScene(1), id: 'scene-2', sceneId: 'scene-2', customName: 'Bridge Scene 1', title: 'Bridge Scene 1', name: 'Bridge Scene 1', seedArtists: 'Ryuichi Sakamoto::Madball', graphData: { nodes: [{ id: 'scene-2::madball-us', label: 'Madball', type: 'artist', group: 1 }], links: [] } },
        { ...createEmptyProjectScene(2), id: 'scene-3', sceneId: 'scene-3', seedArtists: 'Madball', graphData: { nodes: [{ id: 'scene-3::madball-us', label: 'Madball', type: 'artist', group: 1 }], links: [] } },
        { ...createEmptyProjectScene(3), id: 'scene-4', sceneId: 'scene-4', customName: 'Bridge Scene 2', title: 'Bridge Scene 2', name: 'Bridge Scene 2', seedArtists: 'Madball::Ludwig van Beethoven', graphData: { nodes: [{ id: 'scene-4::madball-us', label: 'Madball', type: 'artist', group: 1 }], links: [] } },
        { ...createEmptyProjectScene(4), id: 'scene-5', sceneId: 'scene-5', seedArtists: 'Ludwig van Beethoven', graphData: { nodes: [{ id: 'scene-5::ludwig-van-beethoven-de', label: 'Ludwig van Beethoven', type: 'artist', group: 1 }], links: [] } },
      ];
      render(
        <GraphPage
          {...baseProps}
          projectId="mapped-triptych-proj"
          data={{ nodes: [{ id: 'scene-1::ryuichi-sakamoto-jp', label: 'Ryuichi Sakamoto', type: 'artist', group: 1 }], links: [] }}
          seedArtists="Ludwig van Beethoven"
          scenes={mappedScenes as any}
          activeSceneId="scene-5"
        />
      );
      const s5Card = screen.getByTestId('scene-pill-scene-5');
      const s5Badge = screen.getByTestId('scene-stop-badge-scene-5');
      const s5Title = screen.getByTitle('Scene 5');
      fireEvent.click(s5Card);
      expect(s5Card.getAttribute('aria-selected')).toBe('true');
      // Already-active scene-5 toggles open on click while keeping calm border-zinc-700 + yellow stop badge
      expect(s5Card.getAttribute('data-expanded')).toBe('true');
      expect(s5Card.getAttribute('data-camera-focused')).toBe('true');
      expect(s5Card.className).toContain('border-zinc-700');
      expect(s5Card.className).not.toContain('border-primary');
      expect(s5Badge.className).toContain('border-primary/50');
      expect(s5Badge.className).toContain('text-primary');
      expect(s5Title.className).toContain('text-white');
      expect(s5Title.className).not.toContain('text-primary');
      // Clicking header again collapses while keeping camera focus & calm border-zinc-700
      fireEvent.click(s5Card);
      expect(s5Card.getAttribute('data-expanded')).toBe('false');
      expect(s5Card.getAttribute('data-camera-focused')).toBe('true');
      expect(s5Card.className).toContain('border-zinc-700');
      expect(s5Card.className).not.toContain('border-primary');
      expect(s5Badge.className).toContain('border-primary/50');
      expect(s5Badge.className).toContain('text-primary');
      expect(s5Title.className).toContain('text-white');
      expect(s5Title.className).not.toContain('text-primary');
    });
  });

  describe('Artist Library Modal & Root Matching Parity (normalizeArtistMatchKey)', () => {
    const now = new Date('2026-01-01T00:00:00Z');
    const makeLib = (names: string[]) =>
      names.map((name, idx) => ({
        name,
        playCount: 10,
        dateAdded: new Date(now.getTime() - idx * 60_000),
      }));

    it('shows yellow checkmarks and floats snapped-case saved roots (SPACED, JIVEBOMB, GEL) on Sort by Selected', () => {
      render(
        <GraphPage
          {...baseProps}
          libraryArtists={makeLib(['Alpha', 'Spaced', 'Beta', 'Jivebomb', 'Gamma', 'Gel'])}
          seedArtists="SPACED::JIVEBOMB::GEL"
          scenes={[
            {
              sceneId: 'scene-1',
              title: 'Scene 1',
              customName: 'Scene 1',
              seedArtists: 'SPACED::JIVEBOMB::GEL',
              graphData: { nodes: [], links: [] },
            },
          ]}
        />
      );

      fireEvent.click(screen.getByTitle('Open Music Library'));
      const dialog = screen.getByText('Your Music Library (6)').closest('.flex.flex-col') as HTMLElement;
      expect(dialog).toBeTruthy();
      expect(within(dialog).queryByTestId('library-modal-target-scene')).not.toBeInTheDocument();

      for (const libName of ['Spaced', 'Jivebomb', 'Gel']) {
        const rowBtn = within(dialog).getByText(libName).closest('button') as HTMLButtonElement;
        expect(rowBtn.className).toContain('bg-zinc-700/80');
        const checkIcon = within(rowBtn).getByText('check_circle');
        expect(checkIcon.className).toContain('text-primary');
        const tagsWrap = within(rowBtn).getByTestId('library-row-scene-tags');
        const sceneLabel = within(tagsWrap).getByText('Scene 1');
        expect(sceneLabel.className).not.toContain('rounded-full');
        expect(tagsWrap.querySelectorAll('[data-hairline="true"]').length).toBeGreaterThanOrEqual(1);
        expect(tagsWrap.querySelectorAll('.rounded-full').length).toBe(0);
      }
      for (const otherName of ['Alpha', 'Beta', 'Gamma']) {
        const rowBtn = within(dialog).getByText(otherName).closest('button') as HTMLButtonElement;
        expect(rowBtn.className).not.toContain('bg-zinc-700/80');
        const checkIcon = within(rowBtn).getByText('check_circle');
        expect(checkIcon.className).toContain('text-transparent');
      }

      fireEvent.click(within(dialog).getByLabelText('Sort by Selected'));
      const listButtons = Array.from(dialog.querySelectorAll('button')).filter(btn =>
        ['Alpha', 'Spaced', 'Beta', 'Jivebomb', 'Gamma', 'Gel'].some(n => btn.textContent?.includes(n))
      );
      const renderedOrder = listButtons.map(btn => btn.querySelector('span.truncate')?.textContent);
      expect(renderedOrder.slice(0, 3)).toEqual(['Gel', 'Jivebomb', 'Spaced']);
      expect(renderedOrder.slice(3)).toEqual(['Alpha', 'Beta', 'Gamma']);
    });

    it('toggles snapped-case root SPACED off on first click and restores Spaced checked on second click', () => {
      const onUpdateSeedArtists = vi.fn();
      const Harness = () => {
        const [seeds, setSeeds] = React.useState('SPACED');
        return (
          <GraphPage
            {...baseProps}
            libraryArtists={makeLib(['Spaced', 'Fugazi'])}
            seedArtists={seeds}
            scenes={[
              {
                sceneId: 'scene-1',
                title: 'Scene 1',
                customName: 'Scene 1',
                seedArtists: seeds,
                graphData: { nodes: [], links: [] },
              },
            ]}
            onUpdateSeedArtists={(nextSeeds: string) => {
              onUpdateSeedArtists(nextSeeds);
              setSeeds(nextSeeds);
            }}
          />
        );
      };

      render(<Harness />);
      fireEvent.click(screen.getByTitle('Open Music Library'));
      const dialog = screen.getByText('Your Music Library (2)').closest('.flex.flex-col') as HTMLElement;

      const getSpacedRow = () => within(dialog).getByText('Spaced').closest('button') as HTMLButtonElement;
      expect(within(getSpacedRow()).getByText('check_circle').className).toContain('text-primary');

      fireEvent.click(getSpacedRow());
      expect(onUpdateSeedArtists).toHaveBeenNthCalledWith(1, '');
      expect(within(getSpacedRow()).getByText('check_circle').className).toContain('text-transparent');

      fireEvent.click(getSpacedRow());
      expect(onUpdateSeedArtists).toHaveBeenNthCalledWith(2, 'Spaced');
      expect(within(getSpacedRow()).getByText('check_circle').className).toContain('text-primary');
    });

    it('matches legacy country-suffixed root spaced-us in modal checkmark, Sort by Selected, and clean removal', () => {
      const onUpdateSeedArtists = vi.fn();
      const Harness = () => {
        const [seeds, setSeeds] = React.useState('spaced-us');
        return (
          <GraphPage
            {...baseProps}
            libraryArtists={makeLib(['Alpha', 'Spaced'])}
            seedArtists={seeds}
            scenes={[
              {
                sceneId: 'scene-1',
                title: 'Scene 1',
                customName: 'Scene 1',
                seedArtists: seeds,
                graphData: { nodes: [], links: [] },
              },
            ]}
            onUpdateSeedArtists={(nextSeeds: string) => {
              onUpdateSeedArtists(nextSeeds);
              setSeeds(nextSeeds);
            }}
          />
        );
      };

      render(<Harness />);
      fireEvent.click(screen.getByTitle('Open Music Library'));
      const dialog = screen.getByText('Your Music Library (2)').closest('.flex.flex-col') as HTMLElement;

      const spacedRow = within(dialog).getByText('Spaced').closest('button') as HTMLButtonElement;
      expect(within(spacedRow).getByText('check_circle').className).toContain('text-primary');

      fireEvent.click(within(dialog).getByLabelText('Sort by Selected'));
      const listButtons = Array.from(dialog.querySelectorAll('button')).filter(btn =>
        ['Alpha', 'Spaced'].some(n => btn.textContent?.includes(n))
      );
      expect(listButtons.map(btn => btn.querySelector('span.truncate')?.textContent)).toEqual(['Spaced', 'Alpha']);

      fireEvent.click(within(dialog).getByText('Spaced').closest('button') as HTMLButtonElement);
      expect(onUpdateSeedArtists).toHaveBeenCalledTimes(1);
      expect(onUpdateSeedArtists).toHaveBeenCalledWith('');
      expect(within(within(dialog).getByText('Spaced').closest('button') as HTMLButtonElement).getByText('check_circle').className).toContain('text-transparent');
    });

    it('shows project-wide checkmarks, live scene tags, and Sort by Selected across Scene 1 and Scene 2 regardless of activeSceneId', () => {
      const multiScenes = [
        {
          sceneId: 'scene-1',
          sceneIndex: 0,
          title: 'Scene 1',
          customName: 'Scene 1',
          seedArtists: 'SPACED',
          graphData: { nodes: [], links: [] },
        },
        {
          sceneId: 'scene-2',
          sceneIndex: 1,
          title: 'Scene 2',
          customName: 'Scene 2',
          seedArtists: 'JIVEBOMB::GEL',
          graphData: { nodes: [], links: [] },
        },
      ];

      const { rerender } = render(
        <GraphPage
          {...baseProps}
          libraryArtists={makeLib(['Spaced', 'Jivebomb', 'Gel', 'Turnstile'])}
          seedArtists="SPACED"
          scenes={multiScenes}
          activeSceneId="scene-1"
        />
      );

      fireEvent.click(screen.getByTitle('Open Music Library'));
      const dialog = screen.getByText('Your Music Library (4)').closest('.flex.flex-col') as HTMLElement;
      expect(within(dialog).getByTestId('library-modal-target-scene')).toHaveTextContent('Adding to Scene 1');
      fireEvent.click(within(dialog).getByLabelText('Sort by Selected'));

      const assertAllCheckedAndTagged = () => {
        const spacedBtn = within(dialog).getByText('Spaced').closest('button')!;
        const jivebombBtn = within(dialog).getByText('Jivebomb').closest('button')!;
        const gelBtn = within(dialog).getByText('Gel').closest('button')!;
        const turnstileBtn = within(dialog).getByText('Turnstile').closest('button')!;

        expect(within(spacedBtn).getByText('check_circle').className).toContain('text-primary');
        expect(within(jivebombBtn).getByText('check_circle').className).toContain('text-primary');
        expect(within(gelBtn).getByText('check_circle').className).toContain('text-primary');
        expect(within(turnstileBtn).getByText('check_circle').className).toContain('text-transparent');

        const spacedTags = within(spacedBtn).getByTestId('library-row-scene-tags');
        const spacedPill = within(spacedTags).getByText('Scene 1');
        const jivebombPill = within(within(jivebombBtn).getByTestId('library-row-scene-tags')).getByText('Scene 2');
        const gelPill = within(within(gelBtn).getByTestId('library-row-scene-tags')).getByText('Scene 2');
        expect(spacedPill).toHaveTextContent('Scene 1');
        expect(spacedPill.className).not.toContain('rounded-full');
        expect(spacedTags.querySelectorAll('[data-hairline="true"]').length).toBeGreaterThanOrEqual(1);
        expect(jivebombPill).toHaveTextContent('Scene 2');
        expect(gelPill).toHaveTextContent('Scene 2');
        expect(within(turnstileBtn).queryByTestId('library-row-scene-tags')).not.toBeInTheDocument();

        const listButtons = Array.from(dialog.querySelectorAll('button')).filter(btn =>
          ['Spaced', 'Jivebomb', 'Gel', 'Turnstile'].some(n => btn.textContent?.includes(n))
        );
        expect(listButtons.map(btn => btn.querySelector('span.truncate')?.textContent).slice(0, 3)).toEqual(['Gel', 'Jivebomb', 'Spaced']);
      };

      assertAllCheckedAndTagged();

      rerender(
        <GraphPage
          {...baseProps}
          libraryArtists={makeLib(['Spaced', 'Jivebomb', 'Gel', 'Turnstile'])}
          seedArtists="JIVEBOMB::GEL"
          scenes={multiScenes}
          activeSceneId="scene-2"
        />
      );

      expect(within(dialog).getByTestId('library-modal-target-scene')).toHaveTextContent('Adding to Scene 2');
      assertAllCheckedAndTagged();
    });

    it('dynamically updates checked row scene tag from Scene 1 pre-curation to Groove Hardcore post-curation', () => {
      const { rerender } = render(
        <GraphPage
          {...baseProps}
          libraryArtists={makeLib(['Spaced', 'Madball'])}
          seedArtists="SPACED"
          scenes={[
            {
              sceneId: 'scene-1',
              sceneIndex: 0,
              title: 'Scene 1',
              name: 'Scene 1',
              seedArtists: 'SPACED',
              graphData: { nodes: [], links: [] },
            },
          ]}
          activeSceneId="scene-1"
        />
      );

      fireEvent.click(screen.getByTitle('Open Music Library'));
      const dialog = screen.getByText('Your Music Library (2)').closest('.flex.flex-col') as HTMLElement;
      const getSpacedPill = () => within(within(dialog).getByText('Spaced').closest('button')!).getByTestId('library-row-scene-tags');
      expect(getSpacedPill()).toHaveTextContent('Scene 1');

      rerender(
        <GraphPage
          {...baseProps}
          data={{ nodes: [{ id: 'scene-1::spaced-us', canonicalId: 'spaced-us', type: 'artist', label: 'SPACED', group: 0 }], links: [] }}
          libraryArtists={makeLib(['Spaced', 'Madball'])}
          seedArtists="SPACED"
          scenes={[
            {
              sceneId: 'scene-1',
              sceneIndex: 0,
              title: 'SPACED',
              name: 'SPACED',
              curatedSceneName: 'Groove Hardcore',
              seedArtists: 'SPACED',
              curatedSeedArtists: 'SPACED',
              graphData: { nodes: [{ id: 'scene-1::spaced-us', canonicalId: 'spaced-us', type: 'artist', label: 'SPACED', group: 0 }], links: [] },
            },
          ]}
          activeSceneId="scene-1"
        />
      );

      expect(getSpacedPill()).not.toHaveTextContent('Scene 1');
      expect(getSpacedPill()).toHaveTextContent('Groove Hardcore');
    });

    it('renders multiple live scene badges for shared Bridge Scene artists and removes cleanly across draft and curated bridges', () => {
      const makeRemovalHarness = (initialScenes: any[], initialActiveSceneId: string) => {
        let state = {
          scenes: initialScenes,
          activeSceneId: initialActiveSceneId,
          autoManagedBridgeIds: new Set(
            initialScenes
              .filter((sc, idx) => (sc.graphData?.nodes?.length ?? 0) === 0 && isDraftUntouchedBridgeAtIndex(initialScenes, idx))
              .map((sc, idx) => sc.sceneId || sc.id || `scene-${idx + 1}`)
          ),
          dismissedBridgeGaps: new Set<string>(),
        };

        const onRemoveRootArtistFromScenes = vi.fn((artistName: string) => {
          const targetKey = normalizeArtistMatchKey(artistName);
          const prevScenes = state.scenes;
          const activeId = state.activeSceneId;
          const prevActiveIdx = prevScenes.findIndex(s => (s.sceneId || s.id) === activeId);
          const untouchedIdx = new Set<number>();
          prevScenes.forEach((sc, idx) => {
            const key = sc.sceneId || sc.id || `scene-${idx + 1}`;
            if ((sc.graphData?.nodes?.length ?? 0) === 0 && (state.autoManagedBridgeIds.has(key) || isDraftUntouchedBridgeAtIndex(prevScenes, idx))) {
              untouchedIdx.add(idx);
              state.autoManagedBridgeIds.add(key);
            }
          });

          const editedIds: string[] = [];
          let touchedAnyDraft = false;
          let nextScenes = prevScenes.map((sc, idx) => {
            const key = sc.sceneId || sc.id || `scene-${idx + 1}`;
            const seeds = toSeedArtistsArray(sc.seedArtists);
            if (!seeds.some(s => normalizeArtistMatchKey(s) === targetKey)) return sc;
            if ((sc.graphData?.nodes?.length ?? 0) === 0) touchedAnyDraft = true;
            if (untouchedIdx.has(idx)) return sc;
            const filtered = seeds.filter(s => normalizeArtistMatchKey(s) !== targetKey);
            const derivedIds = filtered.map(s => normalizeArtistId(s)).filter(Boolean);
            const existingIds = Array.isArray(sc.seedIds) ? sc.seedIds : [];
            const nextSeedIds = derivedIds.map((d, slotIdx) => {
              const slot = existingIds[slotIdx];
              if (slot && isCanonicalSeedMatch(slot, [d])) return slot;
              return existingIds.find(id => isCanonicalSeedMatch(id, [d])) || d;
            });
            editedIds.push(key);
            return normalizeProjectScene({
              ...sc,
              seedArtists: filtered.join('::'),
              seedIds: nextSeedIds,
              seedArtistIds: nextSeedIds,
            }, idx);
          });

          for (const eid of editedIds) {
            nextScenes = graduateCustomizedBridgeSceneTitle({ scenes: nextScenes, editedSceneId: eid });
          }

          let nextActiveId = activeId;
          if (touchedAnyDraft) {
            const reconciled = reconcileDraftBridgeScenes({
              scenes: nextScenes,
              activeSceneId: activeId,
              reconcileAllPairs: true,
              autoManagedBridgeIds: state.autoManagedBridgeIds,
              dismissedBridgeGaps: state.dismissedBridgeGaps,
            });
            state.autoManagedBridgeIds = reconciled.autoManagedBridgeIds;
            state.dismissedBridgeGaps = reconciled.dismissedBridgeGaps;
            nextScenes = reconciled.scenes;
            nextActiveId = reconciled.activeSceneId;
            const wasActiveUntouched = prevActiveIdx !== -1 && untouchedIdx.has(prevActiveIdx);
            const activeSurvived =
              nextScenes.some(s => (s.sceneId || s.id) === nextActiveId) &&
              (!wasActiveUntouched || reconciled.autoManagedBridgeIds.has(nextActiveId));
            if (!activeSurvived && nextScenes.length > 0) {
              const fallbackIdx = prevActiveIdx > 0 ? Math.min(prevActiveIdx - 1, nextScenes.length - 1) : 0;
              nextActiveId = nextScenes[fallbackIdx].sceneId || nextScenes[fallbackIdx].id || 'scene-1';
            }
          }
          state = { ...state, scenes: nextScenes, activeSceneId: nextActiveId };
        });

        const Harness = () => {
          const [, forceRender] = React.useReducer(x => x + 1, 0);
          const activeObj = state.scenes.find(s => (s.sceneId || s.id) === state.activeSceneId) || state.scenes[0];
          return (
            <GraphPage
              {...baseProps}
              libraryArtists={makeLib(['Spaced', 'Madball'])}
              seedArtists={toSeedArtistsString(activeObj?.seedArtists || '')}
              scenes={state.scenes}
              activeSceneId={state.activeSceneId}
              onRemoveRootArtistFromScenes={(name: string) => {
                onRemoveRootArtistFromScenes(name);
                forceRender();
              }}
            />
          );
        };
        return { Harness, getState: () => state, onRemoveRootArtistFromScenes };
      };

      // A. Draft board where active scene IS the untouched draft Bridge Scene (scene-2)
      const draftScenes = [
        { ...createEmptyProjectScene(0), seedArtists: 'Spaced', seedIds: ['spaced'] },
        { ...createEmptyProjectScene(1), customName: 'Bridge Scene', title: 'Bridge Scene', name: 'Bridge Scene', seedArtists: 'Spaced::Madball', seedIds: ['spaced', 'madball'] },
        { ...createEmptyProjectScene(2), seedArtists: 'Madball', seedIds: ['madball'] },
      ];
      const draftSetup = makeRemovalHarness(draftScenes, 'scene-2');
      const { unmount } = render(<draftSetup.Harness />);
      fireEvent.click(screen.getByTitle('Open Music Library'));
      const draftDialog = screen.getByText('Your Music Library (2)').closest('.flex.flex-col') as HTMLElement;
      const spacedDraftBtn = within(draftDialog).getByText('Spaced').closest('button')!;
      const spacedDraftTags = within(spacedDraftBtn).getByTestId('library-row-scene-tags');
      expect(within(spacedDraftBtn).queryByText('Scene 1 & Bridge Scene')).not.toBeInTheDocument();
      const draftPills = Array.from(spacedDraftTags.querySelectorAll('span[title]'));
      expect(draftPills.map(p => p.textContent)).toEqual(['Scene 1', 'Bridge Scene']);
      expect(draftPills[0]).toHaveAttribute('title', 'Scene 1');
      expect(draftPills[1]).toHaveAttribute('title', 'Bridge Scene');
      expect(spacedDraftTags.querySelectorAll('[data-hairline="true"]').length).toBeGreaterThanOrEqual(2);
      expect(spacedDraftTags.querySelectorAll('.rounded-full').length).toBe(0);

      fireEvent.click(spacedDraftBtn);
      expect(draftSetup.onRemoveRootArtistFromScenes).toHaveBeenCalledWith('Spaced');
      // Untouched draft Bridge Scene pruned cleanly and active scene fell back to surviving scene
      expect(draftSetup.getState().scenes.map(s => s.seedArtists)).toEqual(['', 'Madball']);
      expect(draftSetup.getState().activeSceneId).toBe('scene-1');
      expect(within(within(draftDialog).getByText('Spaced').closest('button')!).getByText('check_circle').className).toContain('text-transparent');
      expect(within(within(draftDialog).getByText('Madball').closest('button')!).getByText('check_circle').className).toContain('text-primary');
      unmount();

      // B. Curated board: removing Spaced clears both Groove Hardcore and Bridge Scene while preserving curated Bridge Scene
      const curatedScenes = [
        { ...createEmptyProjectScene(0), curatedSceneName: 'Groove Hardcore', seedArtists: 'SPACED', curatedSeedArtists: 'SPACED', seedIds: ['spaced-us'], graphData: { nodes: [{ id: 'scene-1::spaced-us', type: 'artist', label: 'SPACED', group: 0 }], links: [] } },
        { ...createEmptyProjectScene(1), customName: 'Bridge Scene', title: 'Bridge Scene', name: 'Bridge Scene', seedArtists: 'SPACED::Madball', curatedSeedArtists: 'SPACED::Madball', seedIds: ['spaced-us', 'madball-us'], graphData: { nodes: [{ id: 'scene-2::madball-us', type: 'artist', label: 'Madball', group: 0 }], links: [] } },
        { ...createEmptyProjectScene(2), curatedSceneName: 'NYHC', seedArtists: 'Madball', curatedSeedArtists: 'Madball', seedIds: ['madball-us'], graphData: { nodes: [{ id: 'scene-3::madball-us', type: 'artist', label: 'Madball', group: 0 }], links: [] } },
      ];
      const curatedSetup = makeRemovalHarness(curatedScenes, 'scene-3');
      render(<curatedSetup.Harness />);
      fireEvent.click(screen.getByTitle('Open Music Library'));
      const curatedDialog = screen.getByText('Your Music Library (2)').closest('.flex.flex-col') as HTMLElement;
      const spacedCuratedBtn = within(curatedDialog).getByText('Spaced').closest('button')!;
      const spacedCuratedTags = within(spacedCuratedBtn).getByTestId('library-row-scene-tags');
      expect(within(spacedCuratedBtn).queryByText('Groove Hardcore & Bridge Scene')).not.toBeInTheDocument();
      const curatedPills = Array.from(spacedCuratedTags.querySelectorAll('span[title]'));
      expect(curatedPills.map(p => p.textContent)).toEqual(['Groove Hardcore', 'Bridge Scene']);
      expect(curatedPills[0]).toHaveAttribute('title', 'Groove Hardcore');
      expect(curatedPills[1]).toHaveAttribute('title', 'Bridge Scene');

      fireEvent.click(spacedCuratedBtn);
      expect(curatedSetup.getState().scenes).toHaveLength(3);
      expect(curatedSetup.getState().scenes[0].seedArtists).toBe('');
      expect(curatedSetup.getState().scenes[1].seedArtists).toBe('Madball');
      expect(curatedSetup.getState().scenes[2].seedArtists).toBe('Madball');
      expect(within(within(curatedDialog).getByText('Spaced').closest('button')!).getByText('check_circle').className).toContain('text-transparent');
    });

    it('adds unchecked artists to active Scene 2 during auto-tease and enforces MAX_SEED_ARTISTS = 5 per active scene', () => {
      const onUpdateSeedArtists = vi.fn();
      const autoTeaseScenes = [
        { ...createEmptyProjectScene(0), seedArtists: 'SPACED', seedIds: ['spaced-us'] },
        { ...createEmptyProjectScene(1), seedArtists: '', seedIds: [] },
      ];
      const { rerender } = render(
        <GraphPage
          {...baseProps}
          libraryArtists={makeLib(['Spaced', 'Madball', 'Fugazi', 'Converge', 'Tragedy', 'Snapcase', 'Turnstile'])}
          seedArtists=""
          scenes={autoTeaseScenes}
          activeSceneId="scene-2"
          onUpdateSeedArtists={onUpdateSeedArtists}
        />
      );

      fireEvent.click(screen.getByTitle('Open Music Library'));
      const dialog = screen.getByText('Your Music Library (7)').closest('.flex.flex-col') as HTMLElement;
      expect(within(dialog).getByTestId('library-modal-target-scene')).toHaveTextContent('Adding to Scene 2');
      expect(within(within(dialog).getByText('Spaced').closest('button')!).getByText('check_circle').className).toContain('text-primary');

      fireEvent.click(within(dialog).getByText('Madball').closest('button')!);
      expect(onUpdateSeedArtists).toHaveBeenCalledWith('Madball');

      // Active Scene 2 full with 5 roots -> clicking unchecked Turnstile opens LimitReachedDialog without mutating Scene 1
      onUpdateSeedArtists.mockClear();
      const fullScenes = [
        { ...createEmptyProjectScene(0), seedArtists: 'SPACED', seedIds: ['spaced-us'] },
        { ...createEmptyProjectScene(1), seedArtists: 'Madball::Fugazi::Converge::Tragedy::Snapcase', seedIds: ['madball', 'fugazi', 'converge', 'tragedy', 'snapcase'] },
      ];
      rerender(
        <GraphPage
          {...baseProps}
          libraryArtists={makeLib(['Spaced', 'Madball', 'Fugazi', 'Converge', 'Tragedy', 'Snapcase', 'Turnstile'])}
          seedArtists="Madball::Fugazi::Converge::Tragedy::Snapcase"
          scenes={fullScenes}
          activeSceneId="scene-2"
          onUpdateSeedArtists={onUpdateSeedArtists}
        />
      );

      fireEvent.click(within(dialog).getByText('Turnstile').closest('button')!);
      expect(onUpdateSeedArtists).not.toHaveBeenCalled();
      expect(screen.getByText('Artist Limit Reached')).toBeInTheDocument();
      expect(screen.getByText('You can add up to 5 root artists per scene.')).toBeInTheDocument();
    });

    it('preserves hyphenated and 2-letter-ending display names while documenting stripCountrySlug bare-slug behavior', () => {
      expect(normalizeArtistMatchKey('At the Drive-In')).toBe('at-the-drive-in');
      expect(normalizeArtistMatchKey('at-the-drive-in-us')).toBe('at-the-drive-in');
      expect(normalizeArtistMatchKey('End It')).toBe('end-it');
      expect(normalizeArtistMatchKey('end-it-us')).toBe('end-it');
      expect(stripCountrySlug('At the Drive-In')).toBe('At the Drive-In');
      expect(stripCountrySlug('End It')).toBe('End It');
      expect(stripCountrySlug('end-it')).toBe('end');
      expect(stripCountrySlug('at-the-drive-in')).toBe('at-the-drive');

      render(
        <GraphPage
          {...baseProps}
          libraryArtists={makeLib(['At the Drive-In', 'End It', 'End'])}
          seedArtists="at-the-drive-in-us::end-it-us"
          scenes={[
            {
              sceneId: 'scene-1',
              title: 'Scene 1',
              customName: 'Scene 1',
              seedArtists: 'at-the-drive-in-us::end-it-us',
              graphData: { nodes: [], links: [] },
            },
          ]}
        />
      );

      fireEvent.click(screen.getByTitle('Open Music Library'));
      const dialog = screen.getByText('Your Music Library (3)').closest('.flex.flex-col') as HTMLElement;
      expect(within(within(dialog).getByText('At the Drive-In').closest('button')!).getByText('check_circle').className).toContain('text-primary');
      expect(within(within(dialog).getByText('End It').closest('button')!).getByText('check_circle').className).toContain('text-primary');
      expect(within(within(dialog).getByText('End').closest('button')!).getByText('check_circle').className).toContain('text-transparent');
    });

    it('renders the Deep Cut LIBRARY pill for snapped-case SPACED when libraryArtists contains Spaced', () => {
      const spacedNode = { id: 'spaced-us', canonicalId: 'spaced-us', type: 'artist' as const, label: 'SPACED', group: 0 };
      const detailsCache = new Map([
        [
          'spaced-us',
          {
            summary: 'Buffalo hardcore punk band.',
            details: { artist: 'SPACED', genre: 'Hardcore', origin: 'Buffalo, USA', founded: '2021' },
            links: [],
          },
        ],
      ]);

      render(
        <DetailsPanel
          selectedNode={spacedNode as any}
          activeNodes={[spacedNode as any]}
          detailsCache={detailsCache as any}
          loadingNodeIds={new Set()}
          onTogglePinNode={vi.fn()}
          pinnedNodes={new Set()}
          onRefreshNode={vi.fn()}
          error={null}
          systemError={null}
          graphData={{ nodes: [spacedNode as any], links: [] }}
          libraryArtists={['Spaced']}
          seedArtists={['SPACED']}
          onAddArtist={vi.fn()}
          isCollapsed={false}
          onToggleCollapse={vi.fn()}
          isSmallScreen={false}
          onNodeClick={vi.fn()}
          onNavigate={vi.fn()}
          isGlobalLoading={false}
          onCancelGlobalLoading={vi.fn()}
          unreadCount={0}
          isActive={true}
          isMagazineViewOpen={false}
          onMagazineViewToggle={vi.fn()}
          chatHistories={new Map()}
          onUpdateChatHistories={vi.fn()}
          onAddToStack={vi.fn()}
        />
      );

      expect(screen.getByText('LIBRARY')).toBeInTheDocument();
      expect(screen.getByText('ROOT')).toBeInTheDocument();
    });

    it('enforces rounded-full Pill shape contract across Pill tones/variants, ProjectStatusBadge, and DesignSystem/Ledger guardrails', () => {
      const tones: PillTone[] = ['neutral', 'primary', 'success', 'warning', 'danger'];
      const variants: PillVariant[] = ['soft', 'outlined', 'recessed'];
      const sizes: PillSize[] = ['xs', 'sm'];

      const { unmount } = render(
        <div>
          {tones.flatMap(tone =>
            variants.flatMap(variant =>
              sizes.map(size => (
                <Pill
                  key={`${tone}-${variant}-${size}`}
                  data-testid={`pill-${tone}-${variant}-${size}`}
                  tone={tone}
                  variant={variant}
                  size={size}
                >
                  {tone}
                </Pill>
              ))
            )
          )}
          <Pill
            data-testid="pill-preserve-case"
            tone="neutral"
            variant="recessed"
            size="sm"
            preserveCase
          >
            Groove Hardcore
          </Pill>
          <Pill
            data-testid="pill-preserve-case-xs"
            tone="neutral"
            variant="outlined"
            size="xs"
            preserveCase
          >
            Groove Hardcore
          </Pill>
          {(['completed', 'draft', 'curating', 'failed', 'trashed'] as const).map(status => (
            <React.Fragment key={status}>
              <div data-testid={`status-table-${status}`}>
                <ProjectStatusBadge status={status} daysLeft={24} variant="table" />
              </div>
              <div data-testid={`status-card-${status}`}>
                <ProjectStatusBadge status={status} daysLeft={24} variant="card" />
              </div>
            </React.Fragment>
          ))}
        </div>
      );

      for (const tone of tones) {
        for (const variant of variants) {
          for (const size of sizes) {
            const el = screen.getByTestId(`pill-${tone}-${variant}-${size}`);
            expect(el.className).toContain('rounded-full');
            expect(el.className).toContain('inline-block');
            expect(el.className).toContain('box-border');
            expect(el.className).toContain('truncate');
            expect(el.className).toContain('uppercase');
            expect(el.className).toContain('font-semibold');
            if (size === 'sm') {
              expect(el.className).toContain('h-5');
              expect(el.className).toContain('px-2.5');
            } else {
              expect(el.className).toContain('h-[18px]');
              expect(el.className).toContain('px-2');
            }
          }
        }
      }

      const preserveCasePill = screen.getByTestId('pill-preserve-case');
      expect(preserveCasePill.className).toContain('rounded-full');
      expect(preserveCasePill.className).toContain('h-5');
      expect(preserveCasePill.className).toContain('px-2.5');
      expect(preserveCasePill.className).toContain('text-[11px]');
      expect(preserveCasePill.className).toContain('pb-px');
      expect(preserveCasePill.className).toContain('leading-[19px]');
      expect(preserveCasePill.className).toContain('normal-case');
      expect(preserveCasePill.className).toContain('font-medium');
      expect(preserveCasePill.className).toContain('tracking-normal');
      expect(preserveCasePill.className).toContain('truncate');
      expect(preserveCasePill.className).not.toContain('uppercase');

      const preserveCaseXsPill = screen.getByTestId('pill-preserve-case-xs');
      expect(preserveCaseXsPill.className).toContain('h-[18px]');
      expect(preserveCaseXsPill.className).toContain('px-2');
      expect(preserveCaseXsPill.className).toContain('text-[10px]');
      expect(preserveCaseXsPill.className).toContain('pb-px');
      expect(preserveCaseXsPill.className).toContain('leading-[15px]');
      expect(preserveCaseXsPill.className).toContain('normal-case');

      for (const status of ['completed', 'draft', 'curating', 'failed', 'trashed'] as const) {
        const tableSpan = screen.getByTestId(`status-table-${status}`).querySelector('span')!;
        if (status === 'completed') {
          expect(tableSpan).toHaveTextContent('Mapped');
          expect(tableSpan.className).not.toContain('rounded-full');
        } else {
          expect(tableSpan.className).toContain('rounded-full');
          expect(tableSpan.className).not.toContain('rounded-md');
        }
        const cardEl = screen.getByTestId(`status-card-${status}`).querySelector('span');
        if (status === 'completed') {
          expect(cardEl).toBeNull();
        } else {
          expect(cardEl!.className).toContain('rounded-full');
          expect(cardEl!.className).not.toContain('rounded-md');
        }
      }
      unmount();

      const designSystemSrc = fs.readFileSync(path.resolve(__dirname, '../components/DesignSystem.tsx'), 'utf8');
      const analyticsSrc = fs.readFileSync(path.resolve(__dirname, '../components/UsageAnalyticsPage.tsx'), 'utf8');
      const graphPageSrc = fs.readFileSync(path.resolve(__dirname, '../components/GraphPage.tsx'), 'utf8');

      expect(designSystemSrc).toContain("{ id: 'badges-tags', title: 'Pills' }");
      expect(designSystemSrc).toContain('3-Way Shape Contract');
      expect(designSystemSrc).not.toContain('Live Scene Tag (Music Library Modal)');
      expect(designSystemSrc).not.toContain('<Badge');
      expect(graphPageSrc).not.toContain('<Badge');
      expect(analyticsSrc).not.toContain('purple-950/20');
      expect(analyticsSrc).not.toContain('teal-950/20');
    });
  });
});
