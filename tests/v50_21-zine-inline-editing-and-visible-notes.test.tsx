import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import { DetailsPanel, ZineEditorialHeading, ZineIntroNote } from '../components/DetailsPanel';
import { PersonalNoteComposer } from '../components/ui/PersonalNoteComposer';
import { StickyNotePopover } from '../components/ui/StickyNotePopover';
import {
  STICKY_NOTE_COLOR_ORDER,
  STICKY_NOTE_COLORS,
  resolveStickyNoteColor,
} from '../shared/stickyNoteColors';
import {
  resolveEntityNote,
  serializeEntityNote,
  normalizeEntityNotes,
  areEntityNotesEqual,
  pruneEntityNotes,
} from '../shared/entityNotes';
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

describe('v50.21 Tactile Colorable Post-it Deep Cut Notes & Zine Inline Editing Polish', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('1. Option A Matte Post-it Color Registry & Persistence', () => {
    it('defines 7 matte archival paper swatches with #18181b ink and backward-compatible Option A serialization', () => {
      expect(STICKY_NOTE_COLOR_ORDER).toEqual([
        'yellow',
        'pink',
        'orange',
        'teal',
        'sky',
        'purple',
        'white',
      ]);
      for (const key of STICKY_NOTE_COLOR_ORDER) {
        const token = STICKY_NOTE_COLORS[key];
        expect(token.inkHex).toBe('#18181b');
        expect(token.paperHex).toMatch(/^#[0-9A-F]{6}$/i);
        expect(token.foldHex).toMatch(/^#[0-9A-F]{6}$/i);
      }
      expect(resolveStickyNoteColor('unknown').key).toBe('yellow');

      // Default yellow serializes as plain string (100% backward compatible)
      expect(serializeEntityNote('Plain yellow note', 'yellow')).toBe('Plain yellow note');
      expect(serializeEntityNote('Default note')).toBe('Default note');
      // Non-default colors serialize as { text, color }
      expect(serializeEntityNote('Rose slip', 'pink')).toEqual({ text: 'Rose slip', color: 'pink' });

      expect(resolveEntityNote('Legacy text')).toEqual({ text: 'Legacy text', color: 'yellow' });
      expect(resolveEntityNote({ text: 'Mint note', color: 'teal' })).toEqual({
        text: 'Mint note',
        color: 'teal',
      });
      expect(resolveEntityNote({ text: '   ', color: 'pink' })).toBeUndefined();

      const normalized = normalizeEntityNotes({
        'scene-2::B': { text: 'Rose note', color: 'pink' },
        'scene-1::A': { text: 'Yellow note', color: 'yellow' },
        C: 'Plain string',
      });
      expect(normalized).toEqual({
        a: 'Yellow note',
        b: { text: 'Rose note', color: 'pink' },
        c: 'Plain string',
      });

      expect(areEntityNotesEqual({ a: 'Hi' }, { a: { text: 'Hi', color: 'yellow' } })).toBe(true);
      expect(areEntityNotesEqual({ a: 'Hi' }, { a: { text: 'Hi', color: 'sky' } })).toBe(false);

      expect(
        pruneEntityNotes(
          { 'spaced-us': { text: 'Keep rose', color: 'pink' }, gone: 'Drop me' },
          [{ id: 'scene-1::spaced-us', canonicalId: 'spaced-us', type: 'artist' }]
        )
      ).toEqual({
        'spaced-us': { text: 'Keep rose', color: 'pink' },
      });
    });
  });

  describe('2. ZineEditorialHeading hug-width inline-grid, blur/Enter commit & Escape guard', () => {
    it('auto-sizes via inline-grid mirror with symmetrical px-2.5/-mx-2.5, commits on blur & Enter, reverts on Escape without blur commit, and removes Cancel/Save/Clear chrome', () => {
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
      expect(restingHeading.className).toContain('px-2.5');
      expect(restingHeading.className).toContain('-mx-2.5');

      // Direct click opens hug-width inline-grid editor
      fireEvent.click(restingHeading);
      const form = screen.getByTestId('zine-heading-form-overarching');
      expect(form.querySelector('.inline-grid')).not.toBeNull();
      expect(screen.queryByTestId('zine-heading-save-btn-overarching')).not.toBeInTheDocument();
      expect(screen.queryByTestId('zine-heading-cancel-btn-overarching')).not.toBeInTheDocument();
      expect(screen.queryByLabelText('Clear headline')).not.toBeInTheDocument();
      expect(screen.getByTestId('zine-heading-counter-overarching')).toBeInTheDocument();

      const textarea = screen.getByTestId('zine-heading-input-overarching') as HTMLTextAreaElement;
      expect(textarea.tagName).toBe('TEXTAREA');
      expect(textarea.getAttribute('rows')).toBe('1');
      expect(textarea.className).toContain('px-2.5');
      expect(textarea.className).toContain('-mx-2.5');
      expect(textarea.className).toContain('focus:bg-zinc-950/75');
      expect(textarea.className).toContain('focus:ring-1');
      expect(textarea.className).toContain('focus:ring-primary');

      // Enter strips \r\n and commits
      fireEvent.change(textarea, { target: { value: 'Alt Metal\r\nMeets Art Rock' } });
      expect(textarea.value).toBe('Alt Metal Meets Art Rock');
      fireEvent.keyDown(textarea, { key: 'Enter' });
      expect(onSaveTitle).toHaveBeenCalledWith('Alt Metal Meets Art Rock');

      // Blur commits dirty edits
      onSaveTitle.mockClear();
      fireEvent.click(screen.getByTestId('zine-heading-overarching'));
      const blurEdit = screen.getByTestId('zine-heading-input-overarching') as HTMLTextAreaElement;
      fireEvent.change(blurEdit, { target: { value: 'Committed On Blur' } });
      fireEvent.blur(blurEdit);
      expect(onSaveTitle).toHaveBeenCalledWith('Committed On Blur');

      // Escape cancels and subsequent blur must NOT commit
      onSaveTitle.mockClear();
      fireEvent.click(screen.getByTestId('zine-heading-overarching'));
      const escEdit = screen.getByTestId('zine-heading-input-overarching') as HTMLTextAreaElement;
      fireEvent.change(escEdit, { target: { value: 'Discarded On Escape' } });
      fireEvent.keyDown(escEdit, { key: 'Escape' });
      fireEvent.blur(escEdit);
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

      fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
      fireEvent.click(screen.getByTestId('zine-heading-overarching'));
      expect(screen.getByTestId('zine-heading-input-overarching')).toBeInTheDocument();
      fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
      expect(onUpdateZineTitle).not.toHaveBeenCalled();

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

  describe('3. ZineIntroNote editorial variant vs. default/compact PersonalNoteComposer', () => {
    it('uses borderless yellow-underlined rows=1 editorial variant inside ZineIntroNote while preserving recessed boxes for default/compact', () => {
      render(
        <ZineIntroNote
          sectionKey="overarching"
          intro="Opening sleeve dedication."
          isEditingZine={true}
          onSaveIntro={vi.fn()}
        />
      );

      fireEvent.click(screen.getByTestId('zine-intro-note-overarching'));
      const form = screen.getByTestId('zine-intro-form-overarching');
      expect(form.className).not.toContain('bg-zinc-900/90');
      expect(form.className).not.toContain('border-zinc-700/80');

      const editorialTa = screen.getByTestId('zine-intro-input-overarching') as HTMLTextAreaElement;
      expect(editorialTa.getAttribute('rows')).toBe('1');
      expect(editorialTa.className).toContain('bg-transparent');
      expect(editorialTa.className).toContain('border-b-[3px]');
      expect(editorialTa.className).toContain('border-primary');
      expect(editorialTa.className).toContain('text-base');
      expect(editorialTa.className).toContain('md:text-lg');
      expect(editorialTa.className.split(/\s+/)).not.toContain('bg-zinc-950');
      expect(editorialTa.className).not.toContain('border-zinc-700');

      const defaultView = render(
        <PersonalNoteComposer value="" onChange={vi.fn()} textareaTestId="default-composer-ta" />
      );
      const defaultTa = screen.getByTestId('default-composer-ta');
      expect(defaultTa.className).toContain('bg-zinc-950');
      expect(defaultTa.className).toContain('border-zinc-700');
      expect(defaultTa.className).toContain('text-base');
      expect(defaultTa.className).toContain('sm:text-sm');
      defaultView.unmount();
    });
  });

  describe('4. Tactile Post-it Deep Cut Notes (Above GRAVITY, Dog-Ear, Color Picker, PDF Parity)', () => {
    it('renders sharp dog-ear matte Post-it above GRAVITY (Artist) and above quote (Label) with upright serif, print:hidden, and 1:1 PDF print box', () => {
      const { rerender } = render(
        <DetailsPanel
          {...buildDetailsPanelProps({
            isMagazineViewOpen: false,
            entityNotes: {
              'spaced-us': { text: 'Rose slip opener.', color: 'pink' },
              flatspot: { text: 'Mint catalog.', color: 'teal' },
            },
          })}
        />
      );

      const assertPostIt = (
        card: HTMLElement,
        testId: string,
        colorKey: string,
        paperHex: string,
        followingEl: HTMLElement
      ) => {
        const noteEl = within(card).getByTestId(testId);
        expect(noteEl.compareDocumentPosition(followingEl) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(noteEl.getAttribute('data-note-color')).toBe(colorKey);
        expect(noteEl.className).toContain('print:hidden');
        expect(noteEl.className).toContain('rounded-none');
        expect(noteEl.className).toContain('w-fit');
        expect(noteEl.style.clipPath).toContain('10px');
        expect(noteEl.querySelector('svg polygon')).not.toBeNull();
        expect(noteEl.querySelector('svg')?.getAttribute('viewBox')).toBe('0 0 10 10');
        expect(noteEl.textContent).not.toContain('sticky_note_2');
        const p = noteEl.querySelector('p') as HTMLElement;
        expect(p.className).toContain('font-handwriting');
        expect(p.className).toContain('text-[15px]');
        expect(paperHex).toMatch(/^#/);
      };

      // Workspace panel (Artist): Post-it directly above artwork/quote/metadata (and GravityReadout when rendered)
      const wsArtist = document.getElementById('magazine-card-spaced-us') as HTMLElement;
      assertPostIt(
        wsArtist,
        'card-curator-note-spaced-us',
        'pink',
        STICKY_NOTE_COLORS.pink.paperHex,
        within(wsArtist).getByTestId('artist-artwork-wrapper')
      );

      // Zine Web Spread: Read & Edit modes + 1:1 PDF Post-it parity
      rerender(
        <DetailsPanel
          {...buildDetailsPanelProps({
            isMagazineViewOpen: true,
            entityNotes: {
              'spaced-us': { text: 'Rose slip opener.', color: 'pink' },
              flatspot: { text: 'Mint catalog.', color: 'teal' },
            },
          })}
        />
      );

      const zineArtist = document.getElementById('magazine-card-spaced-us') as HTMLElement;
      const zineLabel = document.getElementById('magazine-card-flatspot') as HTMLElement;
      assertPostIt(
        zineArtist,
        'card-curator-note-spaced-us',
        'pink',
        STICKY_NOTE_COLORS.pink.paperHex,
        within(zineArtist).getByTestId('artist-artwork-wrapper')
      );
      assertPostIt(
        zineLabel,
        'card-curator-note-flatspot',
        'teal',
        STICKY_NOTE_COLORS.teal.paperHex,
        within(zineLabel).getByTestId('curator-summary-quote')
      );

      const printArtist = within(zineArtist).getByTestId('card-sticky-note-print-spaced-us');
      expect(printArtist.getAttribute('data-note-color')).toBe('pink');
      expect(printArtist.querySelector('.zine-print-sticky-note-fold')).not.toBeNull();
      expect(printArtist.querySelector('.zine-print-sticky-note-fold')?.getAttribute('viewBox')).toBe('0 0 10 10');
      expect(printArtist.querySelector('.zine-print-sticky-note-label')).toBeNull();
      expect(printArtist.style.clipPath).toContain('10px');

      fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
      assertPostIt(
        zineArtist,
        'card-curator-note-spaced-us',
        'pink',
        STICKY_NOTE_COLORS.pink.paperHex,
        within(zineArtist).getByTestId('artist-artwork-wrapper')
      );
    });

    it('switches existing note color instantly without closing popover, preserves unsaved text draft on swatch click, handles brand-new note swatch feedback, and matches Find in zine... search', () => {
      const onSave = vi.fn();
      const onClose = vi.fn();
      const { rerender, unmount } = render(
        <StickyNotePopover
          isOpen={true}
          onClose={onClose}
          entityName="SPACED"
          note="Existing yellow note"
          noteColor="yellow"
          isReadOnly={false}
          onSave={onSave}
          inlinePreview={true}
        />
      );

      const picker = screen.getByTestId('sticky-note-color-picker');
      expect(within(picker).getAllByRole('radio')).toHaveLength(7);

      const saveBtn = screen.getByTestId('sticky-note-save-btn') as HTMLButtonElement;
      expect(saveBtn.disabled).toBe(true);

      // 1. Existing saved note, clean text: swatch click persists color instantly without closing popover
      fireEvent.click(screen.getByTestId('sticky-note-swatch-sky'));
      expect(onSave).toHaveBeenCalledWith('Existing yellow note', 'sky');
      expect(onClose).not.toHaveBeenCalled();

      // Re-render synced prop -> Save remains disabled
      rerender(
        <StickyNotePopover
          isOpen={true}
          onClose={onClose}
          entityName="SPACED"
          note="Existing yellow note"
          noteColor="sky"
          isReadOnly={false}
          onSave={onSave}
          inlinePreview={true}
        />
      );
      expect(saveBtn.disabled).toBe(true);

      // 2. Unsaved text edits + swatch click: persists new color against saved text, keeps draft intact & Save enabled
      onSave.mockClear();
      const textarea = screen.getByTestId('sticky-note-textarea') as HTMLTextAreaElement;
      fireEvent.change(textarea, { target: { value: 'Unsaved edited draft' } });
      expect(saveBtn.disabled).toBe(false);

      fireEvent.click(screen.getByTestId('sticky-note-swatch-teal'));
      expect(onSave).toHaveBeenCalledWith('Existing yellow note', 'teal');
      expect(onClose).not.toHaveBeenCalled();
      expect(textarea.value).toBe('Unsaved edited draft');

      // Sync live color prop from parent -> textarea draft is STILL intact and Save stays enabled
      rerender(
        <StickyNotePopover
          isOpen={true}
          onClose={onClose}
          entityName="SPACED"
          note="Existing yellow note"
          noteColor="teal"
          isReadOnly={false}
          onSave={onSave}
          inlinePreview={true}
        />
      );
      expect(textarea.value).toBe('Unsaved edited draft');
      expect(saveBtn.disabled).toBe(false);

      // Clicking Save now commits the edited text in the newly selected color
      onSave.mockClear();
      fireEvent.click(saveBtn);
      expect(onSave).toHaveBeenCalledWith('Unsaved edited draft', 'teal');
      expect(onClose).toHaveBeenCalledTimes(1);
      unmount();

      // 3. Brand-new empty note: swatch click updates header indicator chip without calling onSave
      const onNewSave = vi.fn();
      render(
        <StickyNotePopover
          isOpen={true}
          onClose={vi.fn()}
          entityName="SPACED"
          note=""
          noteColor="yellow"
          isReadOnly={false}
          onSave={onNewSave}
          inlinePreview={true}
        />
      );
      fireEvent.click(screen.getByTestId('sticky-note-swatch-pink'));
      expect(onNewSave).not.toHaveBeenCalled();
      expect(screen.getByTestId('sticky-note-paper-indicator').style.backgroundColor).toBe('rgb(245, 198, 214)');
      expect((screen.getByTestId('sticky-note-save-btn') as HTMLButtonElement).disabled).toBe(true);
      fireEvent.change(screen.getByTestId('sticky-note-textarea'), { target: { value: 'New rose note' } });
      fireEvent.click(screen.getByTestId('sticky-note-save-btn'));
      expect(onNewSave).toHaveBeenCalledWith('New rose note', 'pink');

      // 4. Find in zine... matches structured { text, color } records
      render(
        <DetailsPanel
          {...buildDetailsPanelProps({
            isMagazineViewOpen: true,
            entityNotes: {
              flatspot: { text: 'mint-unique-record-token', color: 'teal' },
            },
          })}
        />
      );
      fireEvent.change(screen.getByTestId('zine-search-input'), {
        target: { value: 'mint-unique-record-token' },
      });
      expect(document.getElementById('magazine-card-flatspot')).toBeTruthy();
      expect(document.getElementById('magazine-card-spaced-us')).toBeNull();
    });

    it('renders cleaned Zine photo slots with + Add Photo, decluttered Add/Edit Photo headers, and zero Block N or 16:10 chrome', () => {
      render(
        <DetailsPanel
          {...buildDetailsPanelProps({
            isMagazineViewOpen: true,
            scenes: [
              {
                sceneId: 'scene-1',
                sceneIndex: 0,
                title: 'SPACED',
                curatedSceneName: 'Buffalo Wave',
                seedArtists: 'SPACED',
                seedIds: ['spaced-us'],
                discoveryFilters: {},
                graphData: { nodes: [makeArtistNode('spaced-us', 'SPACED', 'scene-1', true)], links: [] },
                synthesisRationale: 'First block paragraph.\n\nSecond block paragraph.\n\nThird block paragraph.',
                zineImages: ['https://example.com/photo-1.jpg'],
                centerOffset: { x: 1000, y: 1000 },
                status: 'completed',
                updatedAt: 1,
              },
            ],
          })}
        />
      );

      fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
      const filledFig = screen.getByTestId('zine-image-figure-scene-1-0');
      expect(filledFig.textContent).not.toContain('Block 1');
      expect(within(filledFig).getByTestId('zine-slot-change-scene-1-0')).toBeInTheDocument();
      const filledClearBtn = within(filledFig).getByTestId('zine-slot-remove-scene-1-0');
      expect(filledClearBtn).toBeInTheDocument();
      expect(filledClearBtn).toHaveAttribute('aria-label', 'Clear photo');
      expect(filledClearBtn).toHaveAttribute('title', 'Clear photo');
      expect(filledClearBtn.className).toContain('text-zinc-400');
      expect(filledClearBtn.className).toContain('hover:text-red-400');
      expect(filledClearBtn.className).not.toContain('text-red-300');

      const emptySlot = screen.getByTestId('zine-slot-add-scene-1-1');
      expect(emptySlot).toHaveTextContent('+ Add Photo');
      expect(emptySlot.textContent).not.toContain('Add Image');
      expect(emptySlot.textContent).not.toContain('16:10');
      expect(emptySlot.textContent).not.toContain('Block ');

      fireEvent.click(emptySlot);
      const addForm = screen.getByTestId('zine-slot-form-scene-1-1');
      expect(addForm).toHaveTextContent('Add Photo');
      expect(addForm.textContent).not.toContain('Block ');
      expect(addForm.textContent).not.toContain('1-tap or https://');
      expect(addForm.textContent).not.toContain('Quick search:');

      fireEvent.click(within(filledFig).getByTestId('zine-slot-change-scene-1-0'));
      const editForm = screen.getByTestId('zine-slot-form-scene-1-0');
      expect(editForm).toHaveTextContent('Edit Photo');
      expect(editForm.textContent).not.toContain('Block ');
      expect(editForm.textContent).not.toContain('1-tap or https://');
      expect(editForm.textContent).not.toContain('Quick search:');
      const formClearBtn = within(editForm).getByTestId('zine-slot-remove-scene-1-0');
      expect(formClearBtn).toHaveAttribute('aria-label', 'Clear photo');
      expect(formClearBtn.className).not.toContain('text-red-300');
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

      fireEvent.pointerDown(inlineBtn);
      fireEvent.pointerUp(inlineBtn);
      fireEvent.click(inlineBtn);
      expect(screen.getByTestId('sticky-note-popover')).toBeInTheDocument();

      fireEvent.pointerDown(inlineBtn);
      fireEvent.pointerUp(inlineBtn);
      fireEvent.click(inlineBtn);
      expect(screen.queryByTestId('sticky-note-popover')).toBeNull();

      rerender(
        <DetailsPanel
          {...buildDetailsPanelProps({
            isMagazineViewOpen: true,
            isGuest: true,
            user: null,
            entityNotes: { 'spaced-us': { text: 'Guest cream note.', color: 'white' } },
          })}
        />
      );

      const guestNote = screen.getByTestId('card-curator-note-spaced-us');
      expect(guestNote.tagName).toBe('ASIDE');
      expect(guestNote.getAttribute('data-note-color')).toBe('white');
      expect(guestNote.className).toContain('select-text');
      fireEvent.click(guestNote);
      expect(screen.queryByTestId('sticky-note-popover')).toBeNull();

      fireEvent.click(screen.getByTestId('card-sticky-note-btn'));
      expect(screen.getByTestId('sticky-note-readonly-text')).toHaveTextContent('Guest cream note.');
    });
  });

  describe('5. Kalam typography token, DesignSystem sync & zero em-dash hygiene', () => {
    it('keeps Kalam token parity across index.html, index.css, typographyTokens.ts, and DesignSystem.tsx with zero literal em-dashes', () => {
      const htmlSrc = readRepoFile('index.html');
      expect(htmlSrc).toContain('Kalam:wght@400;700');

      const cssSrc = readRepoFile('index.css');
      expect(cssSrc).toContain('--font-handwriting: "Kalam", cursive;');
      expect(cssSrc).toContain('font-family: "Kalam", cursive !important;');
      expect(cssSrc).toContain('font-size: 9.5pt !important;');
      expect(cssSrc).toContain('width: 10px !important;');

      const typoSrc = readRepoFile('components/ui/typographyTokens.ts');
      expect(typoSrc).toContain("stickyNote: 'font-handwriting text-[15px] leading-snug font-normal'");

      const dsSrc = readRepoFile('components/DesignSystem.tsx');
      expect(dsSrc).toContain('TypographyTokens.stickyNote');
      expect(dsSrc).toContain('Handwritten Note Font');
      expect(dsSrc).toContain('variant="editorial"');
      expect(dsSrc).toContain('design-system-curator-note-specimen');
      expect(dsSrc).toContain('STICKY_NOTE_COLOR_LIST');
      expect(dsSrc).toContain('print-preserve-surface');
      expect(dsSrc).not.toContain('Block 1 Photo');

      const governedFiles = [
        'shared/stickyNoteColors.ts',
        'shared/entityNotes.ts',
        'components/ui/typographyTokens.ts',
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
