import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import { DetailsPanel, ZineEditorialHeading, ZineIntroNote } from '../components/DetailsPanel';
import { PersonalNoteComposer } from '../components/ui/PersonalNoteComposer';
import { StickyNotePopover } from '../components/ui/StickyNotePopover';
import type { GraphData, Node as ZceneNode, NodeDetails, ProjectScene } from '../types';

const readRepoFile = (relPath: string): string =>
  fs.readFileSync(path.resolve(__dirname, '..', relPath), 'utf8');

const makeArtistNode = (id: string, label: string, sceneId = 'scene-1', isSceneSeed = false): ZceneNode =>
  ({
    id,
    canonicalId: id,
    sceneId,
    label,
    type: 'artist',
    isSceneSeed,
    isSeed: isSceneSeed,
    group: 1,
  }) as ZceneNode;

const makeLabelNode = (id: string, label: string, sceneId = 'scene-1'): ZceneNode =>
  ({
    id,
    canonicalId: id,
    sceneId,
    label,
    type: 'label',
    group: 3,
  }) as ZceneNode;

const makeDetails = (overrides: Partial<NodeDetails> = {}): NodeDetails => ({
  summary:
    'Formed in 2019 in Buffalo, SPACED deliver high-voltage hardcore punk built for packed rooms.',
  imageUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music125/v4/spaced/600x600bb.jpg',
  itunesArtistId: 99111,
  itunesScrapeVersion: 4,
  details: {
    artist: 'SPACED',
    genre: 'Hardcore Punk',
    style: 'Energetic',
    origin: 'Buffalo, United States',
    founded: '2019',
    labels: ['Revelation Records'],
    notableArtists: [],
  },
  members: ['Lexi Reyngoudt (Vocals)'],
  memberSlugs: ['lexi-reyngoudt'],
  producers: [],
  producerSlugs: [],
  discography: [{ albumName: 'This Is All We Ever Get', releaseYear: '2024' }],
  links: [],
  recommendationReason: 'Electric live presence and hook-heavy Buffalo hardcore.',
  ...overrides,
});

function buildDetailsPanelProps(overrides: Record<string, any> = {}) {
  const spaced = makeArtistNode('spaced-us', 'SPACED', 'scene-1', true);
  const flatspot = makeLabelNode('flatspot', 'Flatspot Records', 'scene-1');

  const graphData: GraphData = {
    nodes: [spaced, flatspot],
    links: [{ source: 'spaced-us', target: 'flatspot', value: 1 }],
  };

  const detailsCache = new Map<string, NodeDetails>([
    ['spaced-us', makeDetails()],
    [
      'flatspot',
      {
        summary: 'Baltimore hardcore imprint known for relentless modern releases.',
        details: {
          genre: 'Hardcore',
          origin: 'Baltimore, United States',
          founded: '2004',
          notableArtists: ['SPACED'],
        },
        links: [],
        recommendationReason: 'Flatspot has shaped modern hardcore.',
      },
    ],
  ]);

  const scenes: ProjectScene[] = [
    {
      sceneId: 'scene-1',
      sceneIndex: 0,
      title: 'SPACED',
      curatedSceneName: 'Buffalo Wave',
      seedArtists: 'SPACED',
      seedIds: ['spaced-us'],
      discoveryFilters: {},
      graphData,
      synthesisRationale: 'Buffalo hardcore energy across packed basement rooms.',
      centerOffset: { x: 1000, y: 1000 },
      status: 'completed',
      updatedAt: 1,
    },
  ];

  return {
    selectedNode: spaced,
    activeNodes: [spaced, flatspot],
    detailsCache,
    onUpdateDetailsCache: vi.fn(),
    loadingNodeIds: new Set<string>(),
    onTogglePinNode: vi.fn(),
    onReorderPinNode: vi.fn(),
    pinnedNodes: new Set<string>(),
    onRefreshNode: vi.fn(),
    error: null,
    systemError: null,
    graphData,
    libraryArtists: [],
    seedArtists: 'SPACED',
    onAddArtist: vi.fn(),
    isCollapsed: false,
    onToggleCollapse: vi.fn(),
    isSmallScreen: false,
    onNodeClick: vi.fn(),
    onNavigate: vi.fn(),
    isGlobalLoading: false,
    unreadCount: 0,
    isMagazineViewOpen: false,
    onMagazineViewToggle: vi.fn(),
    chatHistories: new Map(),
    onUpdateChatHistories: vi.fn(),
    onAddToStack: vi.fn(),
    isGuest: false,
    user: { uid: 'u-owner', email: 'curator@zcene.online' } as any,
    onAuthRequest: vi.fn(),
    userTaste: [],
    isAdmin: false,
    tokenBalance: 10,
    projectId: 'proj-v50-21',
    projectName: 'SPACED + Flatspot',
    scenes,
    activeSceneId: 'scene-1',
    onUpdateZineTitle: vi.fn(),
    onUpdateZineIntro: vi.fn(),
    onUpdateZineImages: vi.fn(),
    entityNotes: {},
    onSaveEntityNote: vi.fn(),
    ...overrides,
  };
}

describe('v50.21 Zine True-Inline Editing & Visible Tactile Deep Cut Notes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('1. ZineEditorialHeading true-inline textarea & Done-button commit guard', () => {
    it('opens true-inline auto-growing textarea at heading scale on direct click, strips pasted newlines, commits on Enter, and cancels on Escape', () => {
      const onSaveTitle = vi.fn();
      render(
        <ZineEditorialHeading
          level="h1"
          sectionKey="overarching"
          defaultTitle="Korn + Radiohead"
          isEditingZine={true}
          onSaveTitle={onSaveTitle}
        />
      );

      const restingHeading = screen.getByTestId('zine-heading-overarching');
      expect(restingHeading).toHaveAttribute('role', 'button');
      expect(restingHeading.className).toContain('px-2');
      expect(restingHeading.className).toContain('-mx-2');

      // Direct click on heading opens true-inline textarea synchronously
      fireEvent.click(restingHeading);
      const form = screen.getByTestId('zine-heading-form-overarching');
      expect(form.className).not.toContain('bg-zinc-900/90');
      expect(form.className).not.toContain('border-zinc-700/80');

      const textarea = screen.getByTestId('zine-heading-input-overarching') as HTMLTextAreaElement;
      expect(textarea.tagName).toBe('TEXTAREA');
      expect(textarea.getAttribute('rows')).toBe('1');
      expect(textarea.className).toContain('text-4xl');
      expect(textarea.className).toContain('lg:text-7xl');
      expect(textarea.className).toContain('px-2');
      expect(textarea.className).toContain('-mx-2');
      expect(textarea.className).toContain('focus:bg-zinc-950/75');
      expect(textarea.className).toContain('focus:ring-1');
      expect(textarea.className).toContain('focus:ring-primary');

      // Strips \r\n newlines from pasted content and commits on Enter
      fireEvent.change(textarea, { target: { value: 'Alt Metal\r\nMeets Art Rock' } });
      expect(textarea.value).toBe('Alt Metal Meets Art Rock');
      fireEvent.keyDown(textarea, { key: 'Enter' });
      expect(onSaveTitle).toHaveBeenCalledWith('Alt Metal Meets Art Rock');

      // Escape cancels without saving
      onSaveTitle.mockClear();
      fireEvent.click(screen.getByTestId('zine-heading-overarching'));
      const reopen = screen.getByTestId('zine-heading-input-overarching') as HTMLTextAreaElement;
      fireEvent.change(reopen, { target: { value: 'Unsaved draft' } });
      fireEvent.keyDown(reopen, { key: 'Escape' });
      expect(onSaveTitle).not.toHaveBeenCalled();
      expect(screen.getByTestId('zine-heading-overarching')).toHaveTextContent('Korn + Radiohead');
    });

    it('commits dirty heading drafts when clicking sticky Zine Done button and avoids spurious saves when clean', () => {
      const onUpdateZineTitle = vi.fn();
      render(
        <DetailsPanel
          {...buildDetailsPanelProps({
            isMagazineViewOpen: true,
            onUpdateZineTitle,
          })}
        />
      );

      // 1. Open Edit Mode -> open H1 editor -> click Done WITHOUT changes (no spurious save)
      fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
      fireEvent.click(screen.getByTestId('zine-heading-overarching'));
      expect(screen.getByTestId('zine-heading-input-overarching')).toBeInTheDocument();
      fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
      expect(onUpdateZineTitle).not.toHaveBeenCalled();

      // 2. Re-enter Edit Mode -> edit H2 scene title -> click Done while focused (commits cleanly)
      fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
      fireEvent.click(screen.getByTestId('zine-heading-scene-1'));
      const sceneInput = screen.getByTestId('zine-heading-input-scene-1') as HTMLTextAreaElement;
      expect(sceneInput.className).toContain('text-3xl');
      expect(sceneInput.className).toContain('lg:text-5xl');
      fireEvent.change(sceneInput, { target: { value: 'Buffalo Hardcore 101' } });
      fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));

      expect(onUpdateZineTitle).toHaveBeenCalledTimes(1);
      expect(onUpdateZineTitle).toHaveBeenCalledWith('scene-1', 'Buffalo Hardcore 101');
    });
  });

  describe('2. Un-nested ZineIntroNote & iOS zoom-safe PersonalNoteComposer', () => {
    it('removes the redundant outer double-box card from ZineIntroNote and uses text-base on mobile', () => {
      render(
        <ZineIntroNote
          sectionKey="overarching"
          intro="Opening sleeve dedication."
          isEditingZine={true}
          onSaveIntro={vi.fn()}
        />
      );

      // Direct click on resting saved note opens un-nested composer
      fireEvent.click(screen.getByTestId('zine-intro-note-overarching'));
      const form = screen.getByTestId('zine-intro-form-overarching');
      expect(form.className).not.toContain('bg-zinc-900/90');
      expect(form.className).not.toContain('border-zinc-700/80');
      expect(form.className).not.toContain('rounded-xl');

      const zineTextarea = screen.getByTestId('zine-intro-input-overarching');
      expect(zineTextarea.className).toContain('text-base');
      expect(zineTextarea.className).toContain('md:text-lg');

      const defaultComposer = render(
        <PersonalNoteComposer value="" onChange={vi.fn()} textareaTestId="default-composer-ta" />
      );
      expect(screen.getByTestId('default-composer-ta').className).toContain('text-base');
      expect(screen.getByTestId('default-composer-ta').className).toContain('sm:text-sm');
      defaultComposer.unmount();
    });
  });

  describe('3. Visible Tactile Deep Cut Curator Notes (Option 2 placement & print safety)', () => {
    it('renders visibly below AI quote and above metadata in Workspace and Zine (Read & Edit) with print:hidden', () => {
      const noteText = 'Saw them tear up a packed VFW hall.';
      const { rerender } = render(
        <DetailsPanel
          {...buildDetailsPanelProps({
            isMagazineViewOpen: false,
            entityNotes: {
              'spaced-us': noteText,
              flatspot: 'Zero misses catalog.',
            },
          })}
        />
      );

      const assertOption2Order = (card: HTMLElement, testId: string, metaLabel: string) => {
        const quote = within(card).getByTestId('curator-summary-quote');
        const noteEl = within(card).getByTestId(testId);
        const metaHeading = within(card).getByRole('heading', { name: metaLabel });

        // DOM order: quote -> note -> metadata heading
        expect(quote.compareDocumentPosition(noteEl) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(noteEl.compareDocumentPosition(metaHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

        expect(noteEl.className).toContain('print:hidden');
        expect(noteEl.className).toContain('bg-zinc-950/70');
        expect(noteEl.className).toContain('border-zinc-800');
        expect(noteEl.className).toContain('border-l-2');
        expect(noteEl.className).toContain('border-l-primary');
        expect(noteEl.className).toContain('rounded-r-xl');
        expect(noteEl.textContent).toContain('Note');
      };

      // Workspace panel (Artist card)
      const wsCard = document.getElementById('magazine-card-spaced-us') as HTMLElement;
      assertOption2Order(wsCard, 'card-curator-note-spaced-us', 'Label');

      // Zine Web Spread: Read Mode (Artist + Label) & Print box coexistence
      rerender(
        <DetailsPanel
          {...buildDetailsPanelProps({
            isMagazineViewOpen: true,
            entityNotes: {
              'spaced-us': noteText,
              flatspot: 'Zero misses catalog.',
            },
          })}
        />
      );

      const zineArtist = document.getElementById('magazine-card-spaced-us') as HTMLElement;
      const zineLabel = document.getElementById('magazine-card-flatspot') as HTMLElement;
      assertOption2Order(zineArtist, 'card-curator-note-spaced-us', 'Label');
      assertOption2Order(zineLabel, 'card-curator-note-flatspot', 'Genre');
      expect(within(zineArtist).getByTestId('card-sticky-note-print-spaced-us').className).toContain('hidden');
      expect(within(zineArtist).getByTestId('card-sticky-note-print-spaced-us').className).toContain('print:block');

      // Zine Web Spread: Edit Mode keeps visible note intact
      fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
      assertOption2Order(zineArtist, 'card-curator-note-spaced-us', 'Label');
    });

    it('renders cleanly between artwork and metadata when recommendationReason quote is absent', () => {
      const spaced = makeArtistNode('spaced-us', 'SPACED', 'scene-1', true);
      const detailsCache = new Map<string, NodeDetails>([
        ['spaced-us', makeDetails({ recommendationReason: '', summary: '' })],
      ]);
      render(
        <DetailsPanel
          {...buildDetailsPanelProps({
            selectedNode: spaced,
            activeNodes: [spaced],
            graphData: { nodes: [spaced], links: [] },
            detailsCache,
            entityNotes: { 'spaced-us': 'No-quote fallback check.' },
          })}
        />
      );
      const card = document.getElementById('magazine-card-spaced-us') as HTMLElement;
      expect(within(card).queryByTestId('curator-summary-quote')).toBeNull();
      const artwork = within(card).getByTestId('artist-artwork-wrapper');
      const noteEl = within(card).getByTestId('card-curator-note-spaced-us');
      const metaHeading = within(card).getByRole('heading', { name: 'Label' });
      expect(artwork.compareDocumentPosition(noteEl) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(noteEl.compareDocumentPosition(metaHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('supports owner click-to-edit inline anchoring with zero double-toggle race and guest selectable prose', () => {
      const { rerender } = render(
        <DetailsPanel
          {...buildDetailsPanelProps({
            isMagazineViewOpen: true,
            entityNotes: { 'spaced-us': 'Owner editable note.' },
          })}
        />
      );

      const inlineBtn = screen.getByTestId('card-curator-note-spaced-us');
      expect(inlineBtn.tagName).toBe('BUTTON');
      expect(inlineBtn.getAttribute('data-sticky-note-trigger')).toBe('spaced-us');

      // Simulate full pointerdown -> pointerup -> click sequence to open
      fireEvent.pointerDown(inlineBtn);
      fireEvent.pointerUp(inlineBtn);
      fireEvent.click(inlineBtn);
      expect(screen.getByTestId('sticky-note-popover')).toBeInTheDocument();
      expect((screen.getByTestId('sticky-note-textarea') as HTMLTextAreaElement).value).toBe(
        'Owner editable note.'
      );

      // Same full sequence while open must close cleanly (NOT close on pointerup and reopen on click)
      fireEvent.pointerDown(inlineBtn);
      fireEvent.pointerUp(inlineBtn);
      fireEvent.click(inlineBtn);
      expect(screen.queryByTestId('sticky-note-popover')).toBeNull();

      // Guest /z/:id renders calm selectable <aside> prose while toolbar icon holds read-only nudge
      rerender(
        <DetailsPanel
          {...buildDetailsPanelProps({
            isMagazineViewOpen: true,
            isGuest: true,
            user: null,
            entityNotes: { 'spaced-us': 'Guest readable note.' },
          })}
        />
      );

      const guestNote = screen.getByTestId('card-curator-note-spaced-us');
      expect(guestNote.tagName).toBe('ASIDE');
      expect(guestNote.className).toContain('select-text');
      fireEvent.click(guestNote);
      expect(screen.queryByTestId('sticky-note-popover')).toBeNull();

      fireEvent.click(screen.getByTestId('card-sticky-note-btn'));
      expect(screen.getByTestId('sticky-note-readonly-text')).toHaveTextContent('Guest readable note.');
      expect(screen.getByTestId('sticky-note-guest-nudge-btn')).toBeInTheDocument();
    });

    it('aligns StickyNotePopover left edge to inline anchor when anchorAlign="start"', () => {
      const anchorEl = document.createElement('button');
      anchorEl.getBoundingClientRect = () =>
        ({ top: 120, bottom: 180, left: 60, right: 420, width: 360, height: 60 } as DOMRect);
      document.body.appendChild(anchorEl);
      const anchorRef = { current: anchorEl };

      const { unmount } = render(
        <StickyNotePopover
          anchorRef={anchorRef}
          anchorAlign="start"
          isOpen={true}
          onClose={vi.fn()}
          entityName="SPACED"
          note="Aligned left"
          isReadOnly={false}
          onSave={vi.fn()}
        />
      );

      const popover = screen.getByTestId('sticky-note-popover');
      expect(popover.style.left).toBe('60px');

      unmount();
      anchorEl.remove();
    });
  });

  describe('4. DesignSystem #note-composer sync & zero em-dash hygiene', () => {
    it('keeps DesignSystem un-nested composer and curator note specimen synced with zero literal em-dashes', () => {
      const dsSrc = readRepoFile('components/DesignSystem.tsx');
      expect(dsSrc).toContain('design-system-curator-note-specimen');
      expect(dsSrc).toContain('print-preserve-surface');
      expect(dsSrc).not.toContain(
        '<div className="max-w-2xl rounded-xl border border-zinc-700/80 bg-zinc-900/90 p-4">'
      );

      const governedFiles = [
        'components/ui/PersonalNoteComposer.tsx',
        'components/ui/StickyNotePopover.tsx',
        'tests/v50_21-zine-inline-editing-and-visible-notes.test.tsx',
      ];
      for (const rel of governedFiles) {
        expect(readRepoFile(rel), `${rel} must not contain literal em-dashes`).not.toContain('\u2014');
      }
    });
  });
});
