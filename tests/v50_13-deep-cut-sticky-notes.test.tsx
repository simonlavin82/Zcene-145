import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within, act } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import { INPUT_LIMITS } from '../shared/inputLimits';
import {
  MAX_ENTITY_NOTES_PER_PROJECT,
  normalizeEntityNoteKey,
  normalizeEntityNoteText,
  normalizeEntityNotes,
  areEntityNotesEqual,
  pruneEntityNotes,
} from '../shared/entityNotes';
import { computeAutosaveDocSnapshot } from '../utils/projectHydrationFingerprint';
import { extractAllowedZineNarrationTextsFromDoc } from '../shared/zineAudioText';
import { StickyNotePopover } from '../components/ui/StickyNotePopover';
import { DetailsPanel } from '../components/DetailsPanel';
import type { GraphData, Node as ZceneNode, NodeDetails, ProjectScene, UserTaste } from '../types';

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
    'Formed in 2019 in Buffalo, SPACED deliver high-voltage hardcore punk built for packed rooms. Released on Revelation Records.',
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
    notableArtists: ['Buggin'],
  },
  members: ['Lexi Reyngoudt (Vocals)'],
  memberSlugs: ['lexi-reyngoudt'],
  producers: ['Jay Zubricky'],
  producerSlugs: ['jay-zubricky'],
  discography: [{ albumName: 'This Is All We Ever Get', releaseYear: '2024' }],
  links: [],
  recommendationReason: 'Electric live presence and hook-heavy Buffalo hardcore.',
  sonicDna: {
    aggression: 8,
    atmosphere: 4,
    melody: 7,
    experimentation: 5,
    electronic: 1,
    drive: 9,
  },
  ...overrides,
});

const SAMPLE_TASTE: UserTaste = [
  {
    id: 'm-hc',
    name: 'Hardcore',
    color: 'teal',
    isActive: true,
    favoriteLabel: 'Revelation',
    favoriteGenre: 'Hardcore Punk',
    style: 'Energetic',
    favoriteOrigin: 'United States',
    eraMin: 2010,
    eraMax: 2025,
  },
];

function buildDetailsPanelProps(overrides: Record<string, any> = {}) {
  const spaced = makeArtistNode('spaced-us', 'SPACED', 'scene-1', true);
  const buggin = makeArtistNode('buggin-us', 'Buggin', 'scene-1', false);
  const flatspot = makeLabelNode('flatspot', 'Flatspot Records', 'scene-1');

  const graphData: GraphData = {
    nodes: [spaced, buggin, flatspot],
    links: [
      { source: 'spaced-us', target: 'buggin-us', value: 1 },
      { source: 'buggin-us', target: 'flatspot', value: 1 },
    ],
  };

  const detailsCache = new Map<string, NodeDetails>([
    ['spaced-us', makeDetails()],
    [
      'buggin-us',
      makeDetails({
        details: {
          artist: 'Buggin',
          genre: 'Hardcore Punk',
          style: 'Raw',
          origin: 'Chicago, United States',
          founded: '2018',
          labels: ['Flatspot Records'],
          notableArtists: ['SPACED'],
        },
        recommendationReason: 'Chicago stomp with unstoppable groove.',
      }),
    ],
    [
      'flatspot',
      {
        summary: 'Baltimore hardcore imprint known for relentless modern releases.',
        details: {
          genre: 'Hardcore',
          origin: 'Baltimore, United States',
          founded: '2004',
          notableArtists: ['Buggin', 'SPACED'],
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
      seedArtists: 'SPACED',
      seedIds: ['spaced-us'],
      discoveryFilters: {},
      graphData,
      synthesisRationale: 'Buffalo and Chicago collide in a relentless new wave of hardcore.',
      centerOffset: { x: 1000, y: 1000 },
      status: 'completed',
      updatedAt: 1,
    },
  ];

  return {
    selectedNode: spaced,
    activeNodes: [spaced, buggin, flatspot],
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
    user: { uid: 'owner-1', email: 'owner@zcene.online' },
    onAuthRequest: vi.fn(),
    userTaste: SAMPLE_TASTE,
    isAdmin: false,
    tokenBalance: 10,
    projectId: 'proj-sticky-1',
    projectName: 'Hardcore Wave',
    scenes,
    activeSceneId: 'scene-1',
    entityNotes: {},
    onSaveEntityNote: vi.fn(),
    ...overrides,
  };
}

describe('v50.13 Deep Cut Sticky Notes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('1. Pure helpers & autosave snapshot', () => {
    it('exports INPUT_LIMITS.ENTITY_NOTE = 280 and MAX_ENTITY_NOTES_PER_PROJECT = 200', () => {
      expect(INPUT_LIMITS.ENTITY_NOTE).toBe(280);
      expect(MAX_ENTITY_NOTES_PER_PROJECT).toBe(200);
    });

    it('normalizes canonical keys by stripping scene namespaces and lowercasing', () => {
      expect(normalizeEntityNoteKey('scene-2::SPACED-US')).toBe('spaced-us');
      expect(normalizeEntityNoteKey('  Flatspot  ')).toBe('flatspot');
      expect(normalizeEntityNoteKey(null)).toBe('');
    });

    it('sanitizes plain text: strips control chars, preserves newlines, collapses 3+ newlines, clamps to 280', () => {
      expect(normalizeEntityNoteText('Hello\u0007\tWorld\r\n\r\n\r\nLine 2')).toBe('Hello World\n\nLine 2');
      expect(normalizeEntityNoteText('   \n\t  ')).toBeUndefined();
      const longText = 'x'.repeat(350);
      expect(normalizeEntityNoteText(longText)?.length).toBe(280);
    });

    it('normalizes, sorts, deduplicates, and caps entityNotes at 200 entries', () => {
      const normalized = normalizeEntityNotes({
        'scene-2::Zebra': 'Last',
        'alpha-us': 'First',
        'empty-us': '   ',
        'scene-1::Alpha-US': 'First canonical',
      });
      expect(Object.keys(normalized)).toEqual(['alpha-us', 'zebra']);
      expect(normalized['alpha-us']).toBe('First canonical');

      const oversized: Record<string, string> = {};
      for (let i = 0; i < 230; i++) {
        oversized[`artist-${String(i).padStart(3, '0')}`] = `Note ${i}`;
      }
      expect(Object.keys(normalizeEntityNotes(oversized)).length).toBe(200);
    });

    it('compares equality and prunes removed entities while preserving surviving multi-scene entities', () => {
      expect(
        areEntityNotesEqual(
          { 'spaced-us': 'Saw live', flatspot: 'Never misses' },
          { flatspot: 'Never misses', 'scene-3::SPACED-US': 'Saw live' }
        )
      ).toBe(true);
      expect(areEntityNotesEqual({ 'spaced-us': 'A' }, { 'spaced-us': 'B' })).toBe(false);

      const pruned = pruneEntityNotes(
        {
          'spaced-us': 'Keep me',
          flatspot: 'Keep label',
          'removed-band-us': 'Drop me',
        },
        [
          { id: 'scene-2::spaced-us', canonicalId: 'spaced-us', type: 'artist' },
          { id: 'scene-1::flatspot', canonicalId: 'flatspot', type: 'label' },
          { id: 'scene-1::hardcore', type: 'genre' },
        ]
      );
      expect(pruned).toEqual({
        flatspot: 'Keep label',
        'spaced-us': 'Keep me',
      });
      expect(pruneEntityNotes({ 'spaced-us': 'Keep' }, [])).toEqual({});
    });

    it('registers entityNotes changes in computeAutosaveDocSnapshot', () => {
      const base = {
        name: 'Test',
        seedArtists: 'SPACED',
        activeNodes: ['spaced-us'],
        pinnedNodes: ['spaced-us'],
        gravityRootOverrides: {},
        entityNotes: {},
      };
      expect(computeAutosaveDocSnapshot(base)).not.toBe(
        computeAutosaveDocSnapshot({
          ...base,
          entityNotes: { 'spaced-us': 'Unreal live set' },
        })
      );
    });
  });

  describe('2. Toolbar order & Owner/Guest visual states', () => {
    it('renders Artist toolbar in exact [Stack] [Marker] [Sticky Note] [Pin] order and Label as [Stack] [Sticky Note] [Pin]', () => {
      const { rerender } = render(<DetailsPanel {...buildDetailsPanelProps()} />);
      const spacedCard = document.getElementById('magazine-card-spaced-us') as HTMLElement;
      const artistActions = within(spacedCard).getByTestId('deep-cuts-sticky-actions');
      const artistButtons = within(artistActions).getAllByRole('button');
      expect(artistButtons.map((b) => b.getAttribute('title'))).toEqual([
        'Save to My Stack',
        'Add to Markers',
        'Add note',
        'Pin Card',
      ]);

      const flatspotNode = makeLabelNode('flatspot', 'Flatspot Records');
      rerender(
        <DetailsPanel
          {...buildDetailsPanelProps({
            selectedNode: flatspotNode,
            entityNotes: { flatspot: 'Flatspot has not missed once in 5 years.' },
          })}
        />
      );
      const flatspotCard = document.getElementById('magazine-card-flatspot') as HTMLElement;
      const labelActions = within(flatspotCard).getByTestId('deep-cuts-sticky-actions');
      const labelButtons = within(labelActions).getAllByRole('button');
      expect(labelButtons.map((b) => b.getAttribute('title'))).toEqual([
        'Save to My Stack',
        'Edit note',
        'Pin Card',
      ]);
      const stickyBtn = within(labelActions).getByTestId('card-sticky-note-btn');
      expect(stickyBtn.getAttribute('data-has-note')).toBe('true');
      expect(stickyBtn.className).toContain('bg-zinc-900');
      expect(stickyBtn.className).toContain('border-zinc-700');
      expect(stickyBtn.className).not.toContain('border-zinc-700/50');
      expect(stickyBtn.className).toContain('text-primary');
      expect(stickyBtn.className).not.toContain('bg-primary/10');
      expect(stickyBtn.className).not.toContain('border-primary/40');
      expect(stickyBtn.textContent).toContain('sticky_note_2');
    });

    it('hides Sticky Note on Guest/shared cards when empty and renders Bordered Variant selected toggle when populated', () => {
      const { rerender } = render(
        <DetailsPanel
          {...buildDetailsPanelProps({
            isGuest: true,
            user: null,
            entityNotes: {},
          })}
        />
      );
      expect(screen.queryByTestId('card-sticky-note-btn')).toBeNull();

      rerender(
        <DetailsPanel
          {...buildDetailsPanelProps({
            isGuest: true,
            user: null,
            entityNotes: { 'spaced-us': 'Saw them open for SPACED, unreal live.' },
          })}
        />
      );
      const guestBtn = screen.getByTestId('card-sticky-note-btn');
      expect(guestBtn.getAttribute('title')).toBe('View note');
      expect(guestBtn.className).toContain('bg-zinc-900');
      expect(guestBtn.className).toContain('border-zinc-700');
      expect(guestBtn.className).not.toContain('border-zinc-700/50');
      expect(guestBtn.className).toContain('text-primary');
      expect(guestBtn.className).not.toContain('bg-primary/10');
      expect(guestBtn.className).not.toContain('border-primary/40');
    });
  });

  describe('3. StickyNotePopover UX & UX refinements', () => {
    it('supports owner save, Cmd/Ctrl+Enter, counter, Remove, and empty-save-removes existing notes', () => {
      const onSave = vi.fn();
      const onClose = vi.fn();
      const { rerender } = render(
        <StickyNotePopover
          isOpen={true}
          onClose={onClose}
          entityName="SPACED"
          note=""
          isReadOnly={false}
          onSave={onSave}
          inlinePreview={true}
        />
      );

      // Brand-new empty note uses slim NOTE + counter header (no header close X, no redundant icon)
      const ownerPopover = screen.getByTestId('sticky-note-popover');
      expect(screen.queryByTestId('sticky-note-close-btn')).toBeNull();
      expect(ownerPopover.textContent).not.toContain('sticky_note_2');
      const saveBtn = screen.getByTestId('sticky-note-save-btn') as HTMLButtonElement;
      expect(saveBtn.disabled).toBe(true);
      expect(screen.queryByTestId('sticky-note-remove-btn')).toBeNull();
      expect(screen.getByTestId('sticky-note-char-count').textContent).toBe('0/280');

      const textarea = screen.getByTestId('sticky-note-textarea') as HTMLTextAreaElement;
      fireEvent.change(textarea, { target: { value: 'Unreal opener energy' } });
      expect(screen.getByTestId('sticky-note-char-count').textContent).toBe('20/280');
      expect(saveBtn.disabled).toBe(false);

      // Clicking inline clear X does not close popover
      fireEvent.click(screen.getByLabelText('Clear note'));
      expect(onClose).not.toHaveBeenCalled();
      expect(textarea.value).toBe('');

      fireEvent.change(textarea, { target: { value: 'Unreal opener energy' } });
      fireEvent.keyDown(textarea, { key: 'Enter', metaKey: true });
      expect(onSave).toHaveBeenCalledWith('Unreal opener energy');
      expect(onClose).toHaveBeenCalledTimes(1);

      // UX refinement 1: clearing an existing note keeps Save enabled and removes it cleanly
      onSave.mockClear();
      onClose.mockClear();
      rerender(
        <StickyNotePopover
          isOpen={false}
          onClose={onClose}
          entityName="SPACED"
          note="Old note"
          isReadOnly={false}
          onSave={onSave}
          inlinePreview={true}
        />
      );
      rerender(
        <StickyNotePopover
          isOpen={true}
          onClose={onClose}
          entityName="SPACED"
          note="Old note"
          isReadOnly={false}
          onSave={onSave}
          inlinePreview={true}
        />
      );
      const removeBtn = screen.getByTestId('sticky-note-remove-btn');
      expect(removeBtn).toBeInTheDocument();
      expect(removeBtn.getAttribute('title')).toBe('Remove note');
      expect(removeBtn.getAttribute('aria-label')).toBe('Remove note');
      expect(removeBtn.className).toContain('text-zinc-500');
      expect(removeBtn.className).toContain('hover:text-red-400');
      expect(removeBtn.className).toContain('hover:bg-zinc-800/80');
      expect(removeBtn.className).not.toContain('text-red-300');
      expect(removeBtn.className).not.toContain('border-zinc-700');
      const saveExistingBtn = screen.getByTestId('sticky-note-save-btn') as HTMLButtonElement;
      expect(saveExistingBtn.disabled).toBe(true);
      fireEvent.change(screen.getByTestId('sticky-note-textarea'), { target: { value: '   ' } });
      expect(saveExistingBtn.disabled).toBe(false);
      fireEvent.click(saveExistingBtn);
      expect(onSave).toHaveBeenCalledWith(null);
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('portals to document.body, dismisses on Escape, and keeps dirty owner drafts open on scroll', () => {
      const anchorEl = document.createElement('button');
      anchorEl.getBoundingClientRect = () =>
        ({ top: 100, bottom: 132, left: 200, right: 232, width: 32, height: 32 } as DOMRect);
      document.body.appendChild(anchorEl);
      const anchorRef = { current: anchorEl };
      const onClose = vi.fn();

      const { unmount } = render(
        <StickyNotePopover
          anchorRef={anchorRef}
          isOpen={true}
          onClose={onClose}
          entityName="SPACED"
          note="Saved"
          isReadOnly={false}
          onSave={vi.fn()}
        />
      );

      const popover = screen.getByTestId('sticky-note-popover');
      expect(popover.parentElement).toBe(document.body);
      expect(popover.getAttribute('data-sticky-note-popover')).toBe('true');

      // UX refinement 2: dirty draft does NOT close even if anchor scrolls off-screen
      fireEvent.change(screen.getByTestId('sticky-note-textarea'), { target: { value: 'Draft edit' } });
      anchorEl.getBoundingClientRect = () =>
        ({ top: -200, bottom: -168, left: 200, right: 232, width: 32, height: 32 } as DOMRect);
      fireEvent.scroll(window);
      expect(onClose).not.toHaveBeenCalled();

      // Escape still dismisses cleanly
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(onClose).toHaveBeenCalledTimes(1);

      unmount();
      anchorEl.remove();
    });

    it('renders shared /z/:id read-only mode with zero writes and Save/Sign-in nudge', () => {
      const onRequestSaveClone = vi.fn();
      const { rerender } = render(
        <StickyNotePopover
          isOpen={true}
          onClose={vi.fn()}
          entityName="SPACED"
          note="Best live set of the year."
          isReadOnly={true}
          isSignedIn={false}
          onRequestSaveClone={onRequestSaveClone}
          inlinePreview={true}
        />
      );

      expect(screen.queryByTestId('sticky-note-textarea')).toBeNull();
      expect(screen.getByTestId('sticky-note-close-btn')).toBeInTheDocument();
      expect(screen.getByTestId('sticky-note-popover').textContent).not.toContain('sticky_note_2');
      expect(screen.getByTestId('sticky-note-readonly-text').textContent).toBe('Best live set of the year.');
      const nudgeSignedOut = screen.getByTestId('sticky-note-guest-nudge-btn');
      expect(nudgeSignedOut.textContent).toContain('Sign in to save & add notes');
      fireEvent.click(nudgeSignedOut);
      expect(onRequestSaveClone).toHaveBeenCalledTimes(1);

      rerender(
        <StickyNotePopover
          isOpen={true}
          onClose={vi.fn()}
          entityName="SPACED"
          note="Best live set of the year."
          isReadOnly={true}
          isSignedIn={true}
          onRequestSaveClone={onRequestSaveClone}
          inlinePreview={true}
        />
      );
      expect(screen.getByTestId('sticky-note-guest-nudge-btn').textContent).toContain('Save to edit');
    });

    it('manages continuous voice dictation cleanly inside portaled StickyNotePopover across Save, Cancel, Escape, outside tap, and unmount', () => {
      const stopCalls: number[] = [];
      let latestInstance: any = null;
      class MockSpeechRecognition {
        continuous = false;
        interimResults = false;
        lang = 'en-US';
        onresult: any = null;
        onerror: any = null;
        onend: any = null;
        constructor() {
          latestInstance = this;
        }
        start() {}
        stop() {
          stopCalls.push(1);
        }
      }
      const prevSR = (window as any).SpeechRecognition;
      (window as any).SpeechRecognition = MockSpeechRecognition;

      const anchorEl = document.createElement('button');
      anchorEl.getBoundingClientRect = () =>
        ({ top: 100, bottom: 132, left: 200, right: 232, width: 32, height: 32 } as DOMRect);
      document.body.appendChild(anchorEl);
      const anchorRef = { current: anchorEl };

      try {
        const onSave = vi.fn();
        const onClose = vi.fn();

        // 1. Start dictation, receive interim + final transcript, verify scroll resilience & Save flush
        const { unmount } = render(
          <StickyNotePopover
            anchorRef={anchorRef}
            isOpen={true}
            onClose={onClose}
            entityName="SPACED"
            note=""
            isReadOnly={false}
            onSave={onSave}
          />
        );
        fireEvent.click(screen.getByLabelText('Start dictation'));
        expect(onClose).not.toHaveBeenCalled();
        expect(screen.getByText('Listening...')).toBeInTheDocument();

        // Scroll off-screen while listening must NOT close popover
        anchorEl.getBoundingClientRect = () =>
          ({ top: -400, bottom: -368, left: 200, right: 232, width: 32, height: 32 } as DOMRect);
        fireEvent.scroll(window);
        expect(onClose).not.toHaveBeenCalled();

        // Fire final transcript from SpeechRecognition
        act(() => {
          latestInstance.onresult({
            resultIndex: 0,
            results: [{ isFinal: true, 0: { transcript: 'great live band' } }],
          });
        });
        expect((screen.getByTestId('sticky-note-textarea') as HTMLTextAreaElement).value).toContain('Great live band');
        expect((screen.getByTestId('sticky-note-save-btn') as HTMLButtonElement).disabled).toBe(false);

        const beforeSaveStops = stopCalls.length;
        fireEvent.click(screen.getByTestId('sticky-note-save-btn'));
        expect(stopCalls.length).toBeGreaterThan(beforeSaveStops);
        expect(onSave).toHaveBeenCalledWith('Great live band');
        expect(onClose).toHaveBeenCalledTimes(1);
        unmount();

        // 2. Verify stop() on Cancel, Escape, and unmount
        onClose.mockClear();
        const r2 = render(
          <StickyNotePopover
            anchorRef={anchorRef}
            isOpen={true}
            onClose={onClose}
            entityName="SPACED"
            note=""
            isReadOnly={false}
            onSave={onSave}
          />
        );
        fireEvent.click(screen.getByLabelText('Start dictation'));
        const beforeCancelStops = stopCalls.length;
        fireEvent.click(screen.getByTestId('sticky-note-cancel-btn'));
        expect(stopCalls.length).toBeGreaterThan(beforeCancelStops);
        expect(onClose).toHaveBeenCalledTimes(1);
        r2.unmount();

        onClose.mockClear();
        const r3 = render(
          <StickyNotePopover
            anchorRef={anchorRef}
            isOpen={true}
            onClose={onClose}
            entityName="SPACED"
            note=""
            isReadOnly={false}
            onSave={onSave}
          />
        );
        fireEvent.click(screen.getByLabelText('Start dictation'));
        const beforeEscStops = stopCalls.length;
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(stopCalls.length).toBeGreaterThan(beforeEscStops);
        expect(onClose).toHaveBeenCalledTimes(1);
        r3.unmount();

        // Outside tap calls stop() cleanly
        onClose.mockClear();
        const rOutside = render(
          <StickyNotePopover
            anchorRef={anchorRef}
            isOpen={true}
            onClose={onClose}
            entityName="SPACED"
            note=""
            isReadOnly={false}
            onSave={onSave}
          />
        );
        fireEvent.click(screen.getByLabelText('Start dictation'));
        const beforeOutsideStops = stopCalls.length;
        fireEvent.click(document.body);
        expect(stopCalls.length).toBeGreaterThan(beforeOutsideStops);
        expect(onClose).toHaveBeenCalledTimes(1);
        rOutside.unmount();

        onClose.mockClear();
        const r4 = render(
          <StickyNotePopover
            anchorRef={anchorRef}
            isOpen={true}
            onClose={onClose}
            entityName="SPACED"
            note=""
            isReadOnly={false}
            onSave={onSave}
          />
        );
        fireEvent.click(screen.getByLabelText('Start dictation'));
        const beforeUnmountStops = stopCalls.length;
        r4.unmount();
        expect(stopCalls.length).toBeGreaterThan(beforeUnmountStops);

        // 3. Far-left Trash2 remove icon yields cleanly to Listening... during dictation and reappears on stop
        onClose.mockClear();
        const rYield = render(
          <StickyNotePopover
            anchorRef={anchorRef}
            isOpen={true}
            onClose={onClose}
            entityName="SPACED"
            note="Existing note"
            isReadOnly={false}
            onSave={onSave}
          />
        );
        expect(screen.getByTestId('sticky-note-remove-btn')).toBeInTheDocument();
        fireEvent.click(screen.getByLabelText('Start dictation'));
        expect(screen.getByText('Listening...')).toBeInTheDocument();
        expect(screen.queryByTestId('sticky-note-remove-btn')).toBeNull();
        fireEvent.click(screen.getByLabelText('Stop dictation'));
        expect(screen.getByTestId('sticky-note-remove-btn')).toBeInTheDocument();
        rYield.unmount();
      } finally {
        (window as any).SpeechRecognition = prevSR;
        anchorEl.remove();
      }
    });
  });

  describe('4. Mutual exclusion across Zine cards, MarkerInkPopover & PinSlotPopover', () => {
    it('closes card A note when opening card B note in Zine View, and closes MarkerInkPopover / PinSlotPopover', () => {
      render(
        <DetailsPanel
          {...buildDetailsPanelProps({
            isMagazineViewOpen: true,
            pinnedNodes: new Set(['spaced-us', 'buggin-us']),
            entityNotes: {
              'spaced-us': 'Card A note',
              'buggin-us': 'Card B note',
            },
          })}
        />
      );

      const cardA = document.getElementById('magazine-card-spaced-us') as HTMLElement;
      const cardB = document.getElementById('magazine-card-buggin-us') as HTMLElement;

      // Open Sticky Note on card A
      fireEvent.click(within(cardA).getByTestId('card-sticky-note-btn'));
      expect((screen.getByTestId('sticky-note-textarea') as HTMLTextAreaElement).value).toBe('Card A note');

      // Open Sticky Note on card B -> replaces card A popover cleanly
      fireEvent.click(within(cardB).getByTestId('card-sticky-note-btn'));
      expect(screen.getAllByTestId('sticky-note-popover')).toHaveLength(1);
      expect((screen.getByTestId('sticky-note-textarea') as HTMLTextAreaElement).value).toBe('Card B note');

      // Opening PinSlotPopover on card B closes StickyNotePopover
      fireEvent.click(within(cardB).getByTestId('card-pin-btn'));
      expect(screen.queryByTestId('sticky-note-popover')).toBeNull();
      expect(screen.getByTestId('pin-slot-popover')).toBeInTheDocument();

      // Clicking Sticky Note again closes PinSlotPopover
      fireEvent.click(within(cardB).getByTestId('card-sticky-note-btn'));
      expect(screen.queryByTestId('pin-slot-popover')).toBeNull();
      expect(screen.getByTestId('sticky-note-popover')).toBeInTheDocument();

      // Activating Marker ink closes StickyNotePopover
      const markerInkEl = within(cardA).getAllByTestId(/metadata-loop-/)[0];
      fireEvent.click(markerInkEl);
      expect(screen.queryByTestId('sticky-note-popover')).toBeNull();
    });
  });

  describe('5. Pin decoupling & Zine search', () => {
    it('allows editing notes on unpinned cards and keeps notes when unpinning', () => {
      const onSaveEntityNote = vi.fn();
      const onTogglePinNode = vi.fn();
      const { unmount: unmountFirst } = render(
        <DetailsPanel
          {...buildDetailsPanelProps({
            pinnedNodes: new Set(['spaced-us']),
            entityNotes: { 'spaced-us': 'Keep after unpin' },
            onSaveEntityNote,
            onTogglePinNode,
          })}
        />
      );

      const spacedCard = document.getElementById('magazine-card-spaced-us') as HTMLElement;
      fireEvent.click(within(spacedCard).getByTestId('card-pin-btn'));
      expect(onTogglePinNode).toHaveBeenCalledWith('spaced-us');
      expect(onSaveEntityNote).not.toHaveBeenCalled();
      unmountFirst();

      // Unpinned card (buggin-us) can open and save a sticky note freely
      const { unmount } = render(
        <DetailsPanel
          {...buildDetailsPanelProps({
            selectedNode: makeArtistNode('buggin-us', 'Buggin'),
            pinnedNodes: new Set(),
            entityNotes: {},
            onSaveEntityNote,
          })}
        />
      );
      const bugginCard = document.getElementById('magazine-card-buggin-us') as HTMLElement;
      fireEvent.click(within(bugginCard).getByTestId('card-sticky-note-btn'));
      fireEvent.change(screen.getByTestId('sticky-note-textarea'), { target: { value: 'Chicago stomp!' } });
      fireEvent.click(screen.getByTestId('sticky-note-save-btn'));
      expect(onSaveEntityNote).toHaveBeenCalledWith('buggin-us', 'Chicago stomp!');
      unmount();
    });

    it('matches sticky note text in Find in zine... search', () => {
      render(
        <DetailsPanel
          {...buildDetailsPanelProps({
            isMagazineViewOpen: true,
            entityNotes: { flatspot: 'secret-sleeve-note-token' },
          })}
        />
      );
      const searchInput = screen.getByTestId('zine-search-input');
      fireEvent.change(searchInput, { target: { value: 'secret-sleeve-note-token' } });
      expect(document.getElementById('magazine-card-flatspot')).toBeTruthy();
      expect(document.getElementById('magazine-card-spaced-us')).toBeNull();
    });
  });

  describe('6. Persistence, Sharing, Security Rules, Curation & Audio isolation', () => {
    it('includes entityNotes in PUBLIC_SHARED_ZCENE_ALLOWLIST and Dashboard projects snapshot mapper', () => {
      const appSrc = readRepoFile('App.tsx');
      const allowlistBlock = appSrc.split('const PUBLIC_SHARED_ZCENE_ALLOWLIST = [')[1]?.split('] as const;')[0] || '';
      expect(allowlistBlock).toContain("'entityNotes'");
      expect(appSrc).toContain('entityNotes: normalizeEntityNotes(data.entityNotes)');
      expect(appSrc).toContain("mergeFields: ['entityNotes', 'updatedAt']");
    });

    it('validates entityNotes map/size and keys().size() <= 55 in firestore.rules', () => {
      const rulesSrc = readRepoFile('firestore.rules');
      expect(rulesSrc).toContain('data.keys().size() <= 55');
      const matches = rulesSrc.match(/entityNotes is map && data\.entityNotes\.size\(\) <= 200/g) || [];
      expect(matches.length).toBe(2);
    });

    it('guarantees background curation jobs and Chirp 3: HD audio ignore entityNotes', () => {
      const jobSrc = readRepoFile('functions/src/processCurationJob.ts');
      const pipeSrc = readRepoFile('functions/src/executeCurationPipeline.ts');
      expect(jobSrc).not.toContain('entityNotes');
      expect(pipeSrc).not.toContain('entityNotes');

      const docA = {
        overarchingRationale: 'An overarching editorial exploring two thriving hardcore waves.',
        scenes: [
          {
            synthesisRationale: 'Scene one essay about Buffalo hardcore punk and energetic touring.',
          },
        ],
      };
      const docB = {
        ...docA,
        entityNotes: { 'spaced-us': 'Saw them open in a basement with 50 people.' },
      };
      expect(Array.from(extractAllowedZineNarrationTextsFromDoc(docA))).toEqual(
        Array.from(extractAllowedZineNarrationTextsFromDoc(docB))
      );
    });
  });

  describe('7. PDF Print markup & CSS', () => {
    it('renders hidden print:block top-right sticky-note box inside zine-expanded-header on populated Artist & Label cards only', () => {
      render(
        <DetailsPanel
          {...buildDetailsPanelProps({
            isMagazineViewOpen: true,
            entityNotes: {
              'spaced-us': 'Unreal Buffalo hardcore opener.',
              flatspot: 'Relentless modern hardcore label.',
            },
          })}
        />
      );

      const artistPrint = screen.getByTestId('card-sticky-note-print-spaced-us');
      expect(artistPrint.className).toContain('hidden');
      expect(artistPrint.className).toContain('print:block');
      expect(artistPrint.className).toContain('zine-print-keep');
      expect(artistPrint.className).toContain('zine-print-sticky-note');
      expect(artistPrint.getAttribute('data-note-color')).toBe('yellow');
      expect(artistPrint.querySelector('.zine-print-sticky-note-fold')).not.toBeNull();
      expect(artistPrint.querySelector('.zine-print-sticky-note-label')).toBeNull();
      expect(artistPrint.querySelector('.zine-print-sticky-note-body')?.textContent).toBe('Unreal Buffalo hardcore opener.');
      const artistHeader = artistPrint.closest('[data-testid="zine-expanded-header"]') as HTMLElement | null;
      expect(artistHeader).not.toBeNull();
      expect(artistHeader?.className).toContain('zine-print-card-header-with-note');

      const labelPrint = screen.getByTestId('card-sticky-note-print-flatspot');
      expect(labelPrint.className).toContain('zine-print-sticky-note');
      expect(labelPrint.getAttribute('data-note-color')).toBe('yellow');
      expect(labelPrint.querySelector('.zine-print-sticky-note-fold')).not.toBeNull();
      expect(labelPrint.querySelector('.zine-print-sticky-note-label')).toBeNull();
      expect(labelPrint.querySelector('.zine-print-sticky-note-body')?.textContent).toBe('Relentless modern hardcore label.');
      const labelHeader = labelPrint.closest('[data-testid="zine-expanded-header"]') as HTMLElement | null;
      expect(labelHeader).not.toBeNull();
      expect(labelHeader?.className).toContain('zine-print-card-header-with-note');

      expect(screen.queryByTestId('card-sticky-note-print-buggin-us')).toBeNull();
      const unpopulatedCard = document.getElementById('magazine-card-buggin-us');
      expect(unpopulatedCard).not.toBeNull();
      const unpopulatedHeader = unpopulatedCard?.querySelector('[data-testid="zine-expanded-header"]') as HTMLElement | null;
      expect(unpopulatedHeader).not.toBeNull();
      expect(unpopulatedHeader?.className).not.toContain('zine-print-card-header-with-note');

      const cssSrc = readRepoFile('index.css');
      expect(cssSrc).toContain('.zine-print-root .zine-print-card-header-with-note');
      expect(cssSrc).toContain('display: flex !important;');
      expect(cssSrc).toContain('.zine-print-root .zine-print-sticky-note');
      expect(cssSrc).toContain('background-color: var(--postit-bg, #EFE3A1) !important;');
      expect(cssSrc).toContain('border-radius: 0 !important;');
      expect(cssSrc).toContain('print-color-adjust: exact !important;');
      expect(cssSrc).toContain('.zine-print-root .zine-print-sticky-note-fold');
      expect(cssSrc).toContain('.zine-print-root .zine-print-sticky-note-body');
      expect(cssSrc).not.toContain('.zine-print-sticky-note-label');
      expect(cssSrc).not.toContain('border-left-color: #ca8a04 !important;');
    });

    it('formalizes Note Composer in DesignSystem.tsx and keeps Bordered Variant sticky_note_2 parity across docs', () => {
      const designSrc = readRepoFile('components/DesignSystem.tsx');
      expect(designSrc).toContain("{ id: 'note-composer', title: 'Note Composer' }");
      expect(designSrc).toContain('<section id="note-composer">');
      expect(designSrc).toContain('design-system-inline-note-composer');
      expect(designSrc).toContain('design-system-sticky-note-owner');
      expect(designSrc).toContain('design-system-sticky-note-readonly');
      expect(designSrc).toContain('SurfaceBorderTokens.cardActionSelected');
      expect(designSrc).toContain('border-zinc-700 text-primary');

      const helpSrc = readRepoFile('components/HelpPage.tsx');
      const stickyMockLine = helpSrc.split('\n').find((l) => l.includes('title="Edit note"')) || '';
      expect(stickyMockLine).toContain('bg-zinc-800 border border-zinc-700');
      expect(stickyMockLine).not.toContain('bg-primary/10');
      expect(stickyMockLine).not.toContain('border-primary/40');

      const composerSrc = readRepoFile('components/ui/PersonalNoteComposer.tsx');
      expect(composerSrc).toContain('block w-full');
      expect(composerSrc).toContain('pb-12');
      expect(composerSrc).toContain('absolute right-2.5 bottom-2.5');
      expect(composerSrc).toContain('absolute right-2.5 top-2.5');
      expect(composerSrc).toContain('Trash2');

      const stickySrc = readRepoFile('components/ui/StickyNotePopover.tsx');
      expect(stickySrc).toContain('onRemove=');
      expect(stickySrc).not.toContain('!text-red-300');

      const detailsSrc = readRepoFile('components/DetailsPanel.tsx');
      const introFormSlice =
        detailsSrc.split('data-testid={`zine-intro-form-${sectionKey}`}')[1]?.split('</form>')[0] || '';
      expect(introFormSlice).toContain('removeTestId={`zine-intro-remove-${sectionKey}`}');
      expect(introFormSlice).not.toContain('hover:!border-red-500/60');
    });
  });
});
