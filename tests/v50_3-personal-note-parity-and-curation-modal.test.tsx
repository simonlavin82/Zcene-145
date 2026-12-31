import React, { useRef, useState } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import '@testing-library/jest-dom';
import fs from 'node:fs';
import path from 'node:path';
import { DetailsPanel, ZineIntroNote } from '../components/DetailsPanel';
import { CurationPersonalNoteModal } from '../components/SharedModals';
import { PersonalNoteComposer, type PersonalNoteComposerHandle } from '../components/ui/Primitives';
import { INPUT_LIMITS } from '../shared/inputLimits';
import type { ProjectScene } from '../types';

vi.mock('../services/firebase', () => ({
  db: {},
  auth: { currentUser: null },
  functions: {},
  storage: {},
}));

vi.mock('firebase/firestore', () => ({
  doc: vi.fn(),
  updateDoc: vi.fn(),
  getDoc: vi.fn(),
  collection: vi.fn(),
}));

vi.mock('firebase/functions', () => ({
  httpsCallable: vi.fn(() => vi.fn()),
}));

vi.mock('../services/itunesPreviewService', async () => {
  const actual = await vi.importActual<typeof import('../services/itunesPreviewService')>(
    '../services/itunesPreviewService'
  );
  return {
    ...actual,
    getCachedArtistCatalogEntries: () => null,
    loadVerifiedArtistCatalogEntries: vi.fn(async () => []),
    subscribeArtistCatalogUpdates: () => () => {},
    prewarmArtistCatalogsInBackground: vi.fn(),
  };
});

const readRepoFile = (relPath: string): string =>
  fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');

const buildSingleSceneFixture = (overrides?: Partial<ProjectScene>): ProjectScene => ({
  id: 'scene-1',
  sceneId: 'scene-1',
  sceneIndex: 0,
  title: 'American Football',
  name: 'American Football',
  customName: 'Champaign 1999',
  seedArtists: 'American Football',
  curatedSeedArtists: 'American Football',
  seedIds: ['american-football-us'],
  seedArtistIds: ['american-football-us'],
  discoveryFilters: {},
  graphData: {
    nodes: [
      { id: 'american-football-us', canonicalId: 'american-football-us', label: 'American Football', type: 'artist', group: 0 },
    ],
    links: [],
  },
  synthesisRationale:
    '## Champaign Roots\n\nAmerican Football shaped Midwest emo with clean guitar tunings and intimate horn arrangements.',
  centerOffset: { x: 1000, y: 1000 },
  status: 'completed',
  updatedAt: 1,
  ...overrides,
});

const makeSingleSceneDetailsProps = (opts: {
  overarchingZineIntro?: string;
  sceneIntro?: string;
  isOwner?: boolean;
  onUpdateZineIntro?: (target: 'overarching' | string, intro: string | null) => void;
}) => {
  const singleScene = buildSingleSceneFixture({ zineIntro: opts.sceneIntro });
  const rootNode = singleScene.graphData.nodes[0];
  return {
    selectedNode: rootNode,
    activeNodes: [rootNode],
    detailsCache: new Map<string, any>([
      [
        'american-football-us',
        {
          summary: 'Midwest emo trio from Urbana, Illinois.',
          details: { artist: 'American Football', genre: 'Emo', origin: 'United States', founded: '1997' },
          links: [],
        },
      ],
    ]),
    loadingNodeIds: new Set<string>(),
    onTogglePinNode: vi.fn(),
    pinnedNodes: new Set<string>(),
    onRefreshNode: vi.fn(),
    error: null,
    systemError: null,
    graphData: singleScene.graphData,
    libraryArtists: [],
    seedArtists: ['American Football'],
    onAddArtist: vi.fn(),
    isCollapsed: false,
    onToggleCollapse: vi.fn(),
    isSmallScreen: false,
    onNodeClick: vi.fn(),
    onNavigate: vi.fn(),
    isGlobalLoading: false,
    onCancelGlobalLoading: vi.fn(),
    unreadCount: 0,
    isActive: true,
    isMagazineViewOpen: true,
    onMagazineViewToggle: vi.fn(),
    chatHistories: new Map(),
    onUpdateChatHistories: vi.fn(),
    onAddToStack: vi.fn(),
    isGuest: false,
    user: { uid: 'owner-1', email: 'owner@zcene.test' },
    projectId: 'proj-test-v50-3',
    projectName: 'Midwest Tape Study',
    scenes: [singleScene],
    activeSceneId: 'scene-1',
    overarchingZineIntro: opts.overarchingZineIntro || '',
    isOwner: opts.isOwner ?? true,
    onUpdateZineIntro: opts.onUpdateZineIntro || vi.fn(),
    onUpdateZineImages: vi.fn(),
    onApplyAutoSeededZineImages: vi.fn(),
  };
};

const renderSingleSceneZine = (opts: {
  overarchingZineIntro?: string;
  sceneIntro?: string;
  isOwner?: boolean;
  onUpdateZineIntro?: (target: 'overarching' | string, intro: string | null) => void;
}) => render(<DetailsPanel {...(makeSingleSceneDetailsProps(opts) as any)} />);

class MockSpeechRecognition {
  static instances: MockSpeechRecognition[] = [];
  continuous = false;
  interimResults = false;
  lang = '';
  onresult: any = null;
  onerror: any = null;
  onend: any = null;
  start = vi.fn();
  stop = vi.fn();
  constructor() {
    MockSpeechRecognition.instances.push(this);
  }
}

describe('V50.3 Personal Note Parity, Zine Edit Button Cleanup & Curation Personal Note Modal', () => {
  afterEach(() => {
    MockSpeechRecognition.instances = [];
    delete (window as any).SpeechRecognition;
    vi.clearAllMocks();
  });

  describe('1. Single-Scene Zine Two-Level Personal Note Parity', () => {
    it('renders both top-level Project Personal Note (under H1) and Scene 1 chapter note independently in View and Edit modes', () => {
      const onUpdateZineIntro = vi.fn();
      const { rerender } = renderSingleSceneZine({
        overarchingZineIntro: 'Project-wide liner note for my 1999 drive.',
        sceneIntro: 'Scene 1 chapter dedication.',
        isOwner: true,
        onUpdateZineIntro,
      });

      const projectNote = screen.getByTestId('zine-intro-note-overarching');
      const sceneNote = screen.getByTestId('zine-intro-note-scene-1');
      expect(projectNote).toHaveTextContent('Project-wide liner note for my 1999 drive.');
      expect(sceneNote).toHaveTextContent('Scene 1 chapter dedication.');

      // Verify exact DOM order: Project H1 -> Project Personal Note -> Scene 1 Heading -> Scene 1 Note
      const projectHeading = screen.getByTestId('zine-heading-overarching');
      const sceneHeading = screen.getByTestId('zine-heading-scene-1');
      expect(Boolean(projectHeading.compareDocumentPosition(projectNote) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
      expect(Boolean(projectNote.compareDocumentPosition(sceneHeading) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
      expect(Boolean(sceneHeading.compareDocumentPosition(sceneNote) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);

      // Edit mode shows separate Edit Note buttons for both slots
      fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
      expect(screen.getByTestId('zine-intro-edit-overarching')).toBeInTheDocument();
      expect(screen.getByTestId('zine-intro-edit-scene-1')).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('zine-intro-edit-overarching'));
      const projectInput = screen.getByTestId('zine-intro-input-overarching') as HTMLTextAreaElement;
      fireEvent.change(projectInput, { target: { value: 'Updated project note.' } });
      fireEvent.click(screen.getByTestId('zine-intro-save-overarching'));
      expect(onUpdateZineIntro).toHaveBeenCalledWith('overarching', 'Updated project note.');

      // Print CSS hides open note forms defensively
      const css = readRepoFile('index.css');
      expect(css).toContain('[data-testid^="zine-intro-form-"]');
      expect(css).toContain('[data-testid^="zine-intro-note-"]');

      rerender(
        <DetailsPanel
          {...(makeSingleSceneDetailsProps({
            overarchingZineIntro: '',
            sceneIntro: '',
            isOwner: true,
            onUpdateZineIntro,
          }) as any)}
        />
      );
      expect(screen.getByTestId('zine-intro-add-overarching')).toBeInTheDocument();
      expect(screen.getByTestId('zine-intro-add-scene-1')).toBeInTheDocument();
    });
  });

  describe('2. Unified Zine Edit Note Button Grammar & Shared PersonalNoteComposer', () => {
    it('uses single Plus icon + Add Note (empty) and edit pencil + Edit Note (saved) matching Edit Title', () => {
      const { rerender } = render(
        <ZineIntroNote sectionKey="overarching" isEditingZine={true} onSaveIntro={vi.fn()} />
      );

      const addBtn = screen.getByTestId('zine-intro-add-overarching');
      expect(addBtn).toHaveTextContent('Add Note');
      expect(addBtn.textContent).not.toContain('+ Add Note');
      expect(addBtn.textContent).not.toContain('edit_note');
      expect(addBtn.querySelector('svg')).not.toBeNull();

      const onSaveIntro = vi.fn();
      rerender(
        <ZineIntroNote
          sectionKey="overarching"
          intro="Saved note copy."
          isEditingZine={true}
          onSaveIntro={onSaveIntro}
        />
      );

      const editBtn = screen.getByTestId('zine-intro-edit-overarching');
      expect(editBtn).toHaveTextContent('edit');
      expect(editBtn).toHaveTextContent('Edit Note');
      expect(screen.queryByTestId('zine-intro-remove-overarching')).not.toBeInTheDocument();

      fireEvent.click(editBtn);
      const removeBtn = screen.getByTestId('zine-intro-remove-overarching');
      expect(removeBtn).toHaveAttribute('aria-label', 'Remove note');
      fireEvent.click(removeBtn);
      expect(onSaveIntro).toHaveBeenCalledWith(null);
    });

    it('enforces 0/600 clamp, clear (×) resetting committed + interim text, and flushAndStop dictation', () => {
      (window as any).SpeechRecognition = MockSpeechRecognition;
      let lastFlushed = '';

      const Harness: React.FC = () => {
        const [val, setVal] = useState('');
        const ref = useRef<PersonalNoteComposerHandle | null>(null);
        return (
          <div>
            <PersonalNoteComposer
              ref={ref}
              value={val}
              onChange={setVal}
              textareaTestId="shared-note-input"
              footerRight={
                <button
                  type="button"
                  onClick={() => {
                    lastFlushed = ref.current?.flushAndStop() ?? '';
                  }}
                >
                  Flush
                </button>
              }
            />
          </div>
        );
      };

      render(<Harness />);
      const textarea = screen.getByTestId('shared-note-input') as HTMLTextAreaElement;
      const oversized = 'A'.repeat(INPUT_LIMITS.ZINE_INTRO + 45);
      fireEvent.change(textarea, { target: { value: oversized } });
      expect(textarea.value.length).toBe(INPUT_LIMITS.ZINE_INTRO);
      expect(screen.getByText(`${INPUT_LIMITS.ZINE_INTRO}/${INPUT_LIMITS.ZINE_INTRO}`)).toBeInTheDocument();

      fireEvent.click(screen.getByLabelText('Clear note'));
      expect(textarea.value).toBe('');

      fireEvent.click(screen.getByLabelText('Start dictation'));
      act(() => {
        MockSpeechRecognition.instances[0].onresult?.({
          resultIndex: 0,
          results: [
            Object.assign([{ transcript: 'Opening phrase.' }], { isFinal: true }),
            Object.assign([{ transcript: 'live tail' }], { isFinal: false }),
          ],
        });
      });
      expect(textarea.value).toBe('Opening phrase. Live tail');
      expect(screen.getByText('Listening...')).toBeInTheDocument();

      fireEvent.click(screen.getByText('Flush'));
      expect(lastFlushed).toBe('Opening phrase. Live tail');
      expect(MockSpeechRecognition.instances[0].stop).toHaveBeenCalled();
    });
  });

  describe('3. CurationPersonalNoteModal States & Draft Protection', () => {
    it('supports curating and ready phases, instant copy, 1-click Open Zcene when empty, and draft protection while drafting', () => {
      const onSaveNote = vi.fn();
      const onSkip = vi.fn();
      const onDraftActivityChange = vi.fn();

      const { rerender } = render(
        <CurationPersonalNoteModal
          isOpen
          phase="curating"
          expectedSpeed="instant"
          onDraftActivityChange={onDraftActivityChange}
          onSaveNote={onSaveNote}
          onSkip={onSkip}
        />
      );

      expect(screen.getByTestId('curation-note-progress-status')).toHaveTextContent('Loading your Zcene now.');
      expect(screen.queryByText(/Appears directly below/i)).not.toBeInTheDocument();
      expect((screen.getByTestId('curation-personal-note-input') as HTMLTextAreaElement).placeholder).toBe(
        'A memory, a gig, or a quick intro for your Zine...'
      );
      expect(screen.getByTestId('curation-note-skip-btn')).toHaveTextContent('Skip');
      expect(screen.getByTestId('curation-note-save-btn')).toHaveTextContent('Save Note');
      expect(screen.getByTestId('curation-note-save-btn')).toBeDisabled();

      // Untouched: Escape & backdrop click dismiss cleanly
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(onSkip).toHaveBeenCalledTimes(1);

      const backdrop = document.querySelector('[data-modal-backdrop="true"]') as HTMLElement;
      fireEvent.click(backdrop);
      expect(onSkip).toHaveBeenCalledTimes(2);

      // Ready phase with empty draft shows single 1-click Open Zcene primary button
      rerender(
        <CurationPersonalNoteModal
          isOpen
          phase="ready"
          expectedSpeed="instant"
          onDraftActivityChange={onDraftActivityChange}
          onSaveNote={onSaveNote}
          onSkip={onSkip}
        />
      );
      expect(screen.getByTestId('curation-note-ready-status')).toHaveTextContent('Your Zcene is ready');
      expect(screen.queryByText(/Appears directly below/i)).not.toBeInTheDocument();
      expect((screen.getByTestId('curation-personal-note-input') as HTMLTextAreaElement).placeholder).toBe(
        'A memory, a gig, or a quick intro for your Zine...'
      );
      expect(screen.getByTestId('curation-note-open-btn')).toHaveTextContent('Open Zcene');
      expect(screen.queryByTestId('curation-note-save-btn')).not.toBeInTheDocument();
      expect(screen.queryByTestId('curation-note-skip-btn')).not.toBeInTheDocument();

      fireEvent.click(screen.getByTestId('curation-note-open-btn'));
      expect(onSkip).toHaveBeenCalledTimes(3);

      // Type text -> switches to Skip & Open + Save & Open Zcene, and blocks backdrop & Escape
      const input = screen.getByTestId('curation-personal-note-input') as HTMLTextAreaElement;
      fireEvent.change(input, { target: { value: 'Drafted during curation' } });
      expect(onDraftActivityChange).toHaveBeenLastCalledWith({
        hasText: true,
        isDictating: false,
        draftText: 'Drafted during curation',
      });
      expect(screen.getByTestId('curation-note-skip-btn')).toHaveTextContent('Skip & Open');
      expect(screen.getByTestId('curation-note-save-btn')).toHaveTextContent('Save & Open Zcene');
      expect(screen.getByTestId('curation-note-save-btn')).toBeEnabled();

      fireEvent.keyDown(window, { key: 'Escape' });
      fireEvent.click(backdrop);
      expect(onSkip).toHaveBeenCalledTimes(3);

      // Explicit Save & Open Zcene flushes normalized note
      fireEvent.click(screen.getByTestId('curation-note-save-btn'));
      expect(onSaveNote).toHaveBeenCalledWith('Drafted during curation');

      // Explicit Skip & Open still dismisses even with text
      fireEvent.click(screen.getByTestId('curation-note-skip-btn'));
      expect(onSkip).toHaveBeenCalledTimes(4);
    });

    it('renders inline without backdrop portal for the DesignSystem showcase', () => {
      render(
        <CurationPersonalNoteModal
          isOpen
          inline
          phase="ready"
          onSaveNote={vi.fn()}
          onSkip={vi.fn()}
        />
      );
      expect(screen.getByTestId('curation-personal-note-modal')).toBeInTheDocument();
      expect(document.querySelector('[data-modal-backdrop="true"]')).toBeNull();
    });
  });

  describe('4. App.tsx Lifecycle Safeguards, Persistence Parity & Living Docs', () => {
    it('wires post-Pass-2 open guard, existing-note skip, local-only early save, failure unwind, and 1->2 / 2->1 intro preservation', () => {
      const appSrc = readRepoFile('App.tsx');
      // 1 -> 2 fork preserves overarchingZineIntro on single-scene projects
      expect(appSrc).toContain(
        "const forkOverarchingIntro = settledForkScenes.length >= 1 ? (normalizeZineIntro(overarchingZineIntroRef.current) || '') : '';"
      );
      // 2 -> 1 removal preserves overarchingZineIntro
      expect(appSrc).toContain(
        "const preservedProjectIntro = normalizeZineIntro(overarchingZineIntroRef.current) || '';"
      );
      // First-time-only eligibility predicate latched on Pass 1 (excludes shares, updates, add-scene, forks, existing notes)
      // Must NOT gate on `!isRegeneration` because handleGraphRegenerate passes true for brand-new Create Zcene builds.
      const predicateStart = appSrc.indexOf('curationNoteEligibleForRunRef.current =\n');
      expect(predicateStart).toBeGreaterThan(0);
      const predicateBlock = appSrc.slice(predicateStart, appSrc.indexOf(';', predicateStart) + 1);
      expect(predicateBlock).toContain('!isViewingShare &&');
      expect(predicateBlock).not.toContain('!isRegeneration');
      expect(predicateBlock).toContain('!graphToEnhance &&');
      expect(predicateBlock).toContain('!pendingForkOriginIdRef.current &&');
      expect(predicateBlock).toContain('!hasAnyMappedSceneOnBoard &&');
      expect(predicateBlock).toContain('!normalizeZineIntro(overarchingZineIntroRef.current)');
      expect(appSrc).toContain('if (!curationNoteEligibleForRunRef.current) return;');
      // handleGenerateGraph deps include isViewingShare and curation note callbacks (no stale closures)
      expect(appSrc).toContain('    isViewingShare,\n    openCurationPersonalNoteForJob,\n    handleCurationFinishedForPersonalNote,\n    discardCurationPersonalNote');
      // Opens on Direct Cache Hit path AND transitions cleanly to ready when no background job runs
      expect(appSrc).toContain('openCurationPersonalNoteForJob(directHitProjectId);');
      expect(appSrc).toContain('handleCurationFinishedForPersonalNote(resolvedDirectHitProjectId);');
      // Failure unwind discards local draft
      expect(appSrc).toContain('discardCurationPersonalNote();');
      // Completion handler executes after incoming overarchingZineIntro sync
      const syncIdx = appSrc.indexOf('const nextOverarchingIntro = normalizeZineIntro(data.overarchingZineIntro)');
      const finishIdx = appSrc.indexOf('handleCurationFinishedForPersonalNote(currentProjectId);', syncIdx);
      expect(syncIdx).toBeGreaterThan(0);
      expect(finishIdx).toBeGreaterThan(syncIdx);
      // Anti-stacking with CurationFailureModal
      expect(appSrc).toContain('!curationNoteState?.isOpen');
    });

    it('keeps Living Docs synced, preserves V49.0 / 50 Laws headings, and introduces zero em-dashes in v50.3 files', () => {
      const designSrc = readRepoFile('components/DesignSystem.tsx');
      const helpSrc = readRepoFile('components/HelpPage.tsx');
      const engineSrc = readRepoFile('components/EnginePage.tsx');
      const truthSrc = readRepoFile('architecture_truth.md');
      const runbookSrc = readRepoFile('docs/backend-regression-runbook.ts');
      const composerSrc = readRepoFile('components/ui/PersonalNoteComposer.tsx');

      expect(designSrc).toContain('design-system-curation-note-modal-preview');
      expect(designSrc).toContain('PersonalNoteComposer');
      expect(helpSrc).toContain('While a brand-new Zcene loads for the first time (cached or fresh)');
      expect(engineSrc).toContain('CurationPersonalNoteModal');
      expect(truthSrc).toContain('v50.3');
      expect(runbookSrc).toContain('v50_3-personal-note-parity-and-curation-modal.test.tsx');

      // Locked V49.0 / 50 Laws headings preserved
      expect(engineSrc).toContain('50 Laws');
      expect(engineSrc).toContain('Engine V49.0');
      expect(truthSrc).toContain('V49.0, 50 Laws');
      expect(runbookSrc).toContain('# V49.0 Regression Suite (Full-Stack)');

      // Zero em-dashes in new PersonalNoteComposer
      expect(composerSrc).not.toContain('\u2014');
    });
  });
});
