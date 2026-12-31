import React from 'react';
import fs from 'fs';
import path from 'path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import {
  DetailsPanel,
  ZineIntroNote,
  estimateEditorialBlockHeight,
  partitionBlockIndicesIntoThreeColumns,
} from '../components/DetailsPanel';
import { ArtworkSwitcherPopover } from '../components/ArtworkSwitcherPopover';
import { DashboardProjectCard } from '../components/DashboardProjectCard';
import { CreateProjectCard } from '../components/CreateProjectCard';
import {
  formatWikimediaCredit,
  formatAutoSeededZineCaption,
  fetchVerifiedWikidataArtistPhoto,
  clearWikimediaPhotoCacheForTests,
} from '../services/wikimediaImageService';
import {
  resolveZineImageSlot,
  serializeZineImageEntry,
  normalizeZineImages,
  normalizeProjectScene,
} from '../shared/multiSceneUtils';
import {
  computeAutosaveDocSnapshot,
  computeProjectHydrationFingerprint,
} from '../utils/projectHydrationFingerprint';
import { Node, NodeDetails, Project, ProjectScene } from '../types';

const makeBaseProject = (overrides: Partial<Project> = {}): Project => ({
  id: 'proj-spaced',
  name: 'SPACED',
  seedArtists: 'SPACED',
  activeNodes: ['spaced-us'],
  status: 'completed',
  seedImageUrls: ['https://is1-ssl.mzstatic.com/image/thumb/spaced/600x600bb.jpg'],
  scenes: [
    {
      sceneId: 'scene-1',
      sceneIndex: 0,
      title: 'SPACED',
      seedArtists: 'SPACED',
      seedIds: ['spaced-us'],
      discoveryFilters: {},
      graphData: {
        nodes: [{ id: 'spaced-us', canonicalId: 'spaced-us', type: 'artist', label: 'SPACED', group: 0 }],
        links: [],
      },
      synthesisRationale: 'Buffalo hardcore energy.',
      artistSnippets: {},
      centerOffset: { x: 1000, y: 1000 },
      status: 'completed',
      updatedAt: 1,
    },
  ],
  ...overrides,
});

const makeArtistNode = (id: string, label: string, group = 0): Node => ({
  id,
  canonicalId: id,
  type: 'artist',
  label,
  group,
});

const makeArtistDetails = (artist: string, itunesArtistId: number, extra: Partial<NodeDetails> = {}): NodeDetails => ({
  summary: `${artist} summary.`,
  imageUrl: `https://is1-ssl.mzstatic.com/image/thumb/${encodeURIComponent(artist)}/600x600bb.jpg`,
  details: { artist, genre: 'Hardcore', origin: 'United States', founded: '2000' },
  members: ['Alex (Vocals)'],
  links: [],
  itunesArtistId,
  discography: [],
  ...extra,
});

const makeDetailsPanelProps = (overrides: Record<string, any> = {}) => {
  const biohazard = makeArtistNode('biohazard-us', 'Biohazard', 0);
  return {
    selectedNode: biohazard,
    activeNodes: [biohazard],
    detailsCache: new Map<string, NodeDetails>([
      ['biohazard-us', makeArtistDetails('Biohazard', 1001)],
    ]),
    loadingNodeIds: new Set<string>(),
    onTogglePinNode: vi.fn(),
    pinnedNodes: new Set<string>(),
    onRefreshNode: vi.fn(),
    error: null,
    systemError: null,
    graphData: { nodes: [biohazard], links: [] },
    libraryArtists: [],
    seedArtists: ['Biohazard'],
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
    projectId: 'proj-test-v49-10',
    projectName: 'Heavy Scene',
    scenes: [] as ProjectScene[],
    onUpdateZineImages: vi.fn(),
    onApplyAutoSeededZineImages: vi.fn(),
    ...overrides,
  };
};

describe('V49.10 Artwork Overscan, Personal Note, Separate CC Credit, Wikidata P2850 & 3-Col Balance', () => {
  beforeEach(() => {
    clearWikimediaPhotoCacheForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    clearWikimediaPhotoCacheForTests();
  });

  describe('1. Artwork Edge-Bleed Overscan Across All Square Surfaces', () => {
    it('applies scale-[1.07] / group-hover/artwork:scale-[1.10] with dark edge-seal and scale transitions on hero artwork, and scale-[1.05] on Selected Works sleeves', () => {
      const node = makeArtistNode('verve-gb', 'The Verve', 0);
      render(
        <DetailsPanel
          {...makeDetailsPanelProps({
            isMagazineViewOpen: false,
            selectedNode: node,
            activeNodes: [node],
            seedArtists: ['The Verve'],
            graphData: { nodes: [node], links: [] },
            detailsCache: new Map([
              [
                'verve-gb',
                makeArtistDetails('The Verve', 2002, {
                  discography: [
                    {
                      albumName: 'A Northern Soul',
                      releaseYear: '1995',
                      itunesCollectionId: 901,
                      artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/verve/100x100bb.jpg',
                    } as any,
                  ],
                }),
              ],
            ]),
          })}
        />
      );

      const halo = screen.getByTestId('artist-artwork-halo');
      expect(halo.className).toContain('transition-[opacity,transform,scale]');

      const frame = screen.getByTestId('artist-artwork-frame');
      expect(frame.className).toContain('bg-zinc-950');
      const heroImg = frame.querySelector('img[alt="The Verve"]') as HTMLImageElement;
      expect(heroImg).not.toBeNull();
      expect(heroImg.className).toContain('scale-[1.07]');
      expect(heroImg.className).toContain('group-hover/artwork:scale-[1.10]');
      expect(heroImg.className).toContain('transition-[opacity,transform,scale]');
      expect(heroImg.className).not.toContain('rounded-[inherit]');

      const bezel = screen.getByTestId('artist-artwork-bezel');
      expect(bezel.className).toContain('ring-black/60');
      expect(bezel.className).toContain('group-hover/artwork:ring-white/25');

      const sleeve = screen.getByTestId('discography-sleeve-0');
      const sleeveImg = sleeve.querySelector('img') as HTMLImageElement;
      expect(sleeveImg).not.toBeNull();
      expect(sleeveImg.className).toContain('scale-[1.05]');
    });

    it('applies scale-[1.05] group-hover/cover:scale-[1.08] on ArtworkSwitcherPopover thumbnails', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue({
        ok: true,
        json: async () => ({
          results: [
            {
              wrapperType: 'collection',
              collectionType: 'Album',
              artistId: 2002,
              artistName: 'The Verve',
              collectionId: 901,
              collectionName: 'A Northern Soul',
              releaseDate: '1995-07-03T00:00:00Z',
              trackCount: 12,
              artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/verve/100x100bb.jpg',
            },
          ],
        }),
      } as any);

      const anchor = document.createElement('button');
      document.body.appendChild(anchor);
      try {
        render(
          <ArtworkSwitcherPopover
            anchorRef={{ current: anchor }}
            isOpen={true}
            onClose={vi.fn()}
            artistName="The Verve"
            itunesArtistId={2002}
            onSelectCover={vi.fn()}
            onResetToDefault={vi.fn()}
          />
        );
        const option = await screen.findByTestId('artwork-switcher-option-901');
        const img = option.querySelector('img') as HTMLImageElement;
        expect(img).not.toBeNull();
        expect(img.className).toContain('scale-[1.05]');
        expect(img.className).toContain('group-hover/cover:scale-[1.08]');
        expect(img.className).toContain('transition-[transform,scale]');
      } finally {
        document.body.removeChild(anchor);
      }
    });

    it('applies scale-[1.06] on DashboardProjectCard single-image and 2-image split cards, and scale-[1.05] on MusicGraph snippets', () => {
      const { rerender, container } = render(
        <DashboardProjectCard
          project={makeBaseProject()}
          onSelectProject={vi.fn()}
          activeMenuId={null}
          setActiveMenuId={vi.fn()}
          handleRenameClick={vi.fn()}
          setProjectToDelete={vi.fn()}
        />
      );
      const singleImgs = container.querySelectorAll('img');
      expect(singleImgs.length).toBe(1);
      expect(singleImgs[0].className).toContain('scale-[1.06]');

      rerender(
        <DashboardProjectCard
          project={makeBaseProject({
            seedImageUrls: [
              'https://is1-ssl.mzstatic.com/image/thumb/spaced/600x600bb.jpg',
              'https://is1-ssl.mzstatic.com/image/thumb/verve/600x600bb.jpg',
            ],
          })}
          onSelectProject={vi.fn()}
          activeMenuId={null}
          setActiveMenuId={vi.fn()}
          handleRenameClick={vi.fn()}
          setProjectToDelete={vi.fn()}
        />
      );
      const splitImgs = container.querySelectorAll('img');
      expect(splitImgs.length).toBe(2);
      expect(splitImgs[0].className).toContain('scale-[1.06]');
      expect(splitImgs[1].className).toContain('scale-[1.06]');

      const graphSrc = fs.readFileSync(path.resolve(__dirname, '../components/MusicGraph.tsx'), 'utf8');
      const snippets = graphSrc.match(/data-testid="snippet-artist-thumbnail"[\s\S]{0,1500}?ring-white\/12/g) || [];
      expect(snippets.length).toBe(2);
      for (const s of snippets) {
        expect(s).toContain('scale-[1.05]');
      }
    });

    it('uses artwork-zoom hover with neutral edges and keyboard-only yellow focus on DashboardProjectCard and idle CreateProjectCard', () => {
      const onSelectProject = vi.fn();
      const setActiveMenuId = vi.fn();
      const { rerender, container } = render(
        <DashboardProjectCard
          project={makeBaseProject()}
          onSelectProject={onSelectProject}
          activeMenuId={null}
          setActiveMenuId={setActiveMenuId}
          handleRenameClick={vi.fn()}
          setProjectToDelete={vi.fn()}
        />
      );

      const getCardRoot = () => container.querySelector('.group.relative.border') as HTMLElement;
      const singleCardRoot = getCardRoot();
      expect(singleCardRoot).not.toBeNull();
      expect(singleCardRoot.getAttribute('tabindex')).toBe('0');
      expect(singleCardRoot.className).toContain('hover:border-white/25');
      expect(singleCardRoot.className).toContain('focus-visible:border-primary');
      expect(singleCardRoot.className).toContain('focus-visible:ring-1');
      expect(singleCardRoot.className).toContain('focus-visible:ring-primary/70');
      expect(singleCardRoot.className).not.toContain('hover:border-primary');

      const singleImgs = container.querySelectorAll('img');
      expect(singleImgs.length).toBe(1);
      expect(singleImgs[0].className).toContain('scale-[1.06]');
      expect(singleImgs[0].className).toContain('group-hover:scale-[1.09]');
      expect(singleImgs[0].className).toContain('transition-[transform,scale]');

      // Pressing Enter on the card root opens the project, but pressing Enter on nested more_vert does not
      fireEvent.keyDown(singleCardRoot, { key: 'Enter' });
      expect(onSelectProject).toHaveBeenCalledTimes(1);
      expect(onSelectProject).toHaveBeenCalledWith('proj-spaced');
      const moreBtn = screen.getByRole('button', { name: 'more_vert' });
      fireEvent.keyDown(moreBtn, { key: 'Enter' });
      expect(onSelectProject).toHaveBeenCalledTimes(1);

      // 2-image split-cover card
      rerender(
        <DashboardProjectCard
          project={makeBaseProject({
            seedImageUrls: [
              'https://is1-ssl.mzstatic.com/image/thumb/spaced/600x600bb.jpg',
              'https://is1-ssl.mzstatic.com/image/thumb/verve/600x600bb.jpg',
            ],
          })}
          onSelectProject={onSelectProject}
          activeMenuId={null}
          setActiveMenuId={setActiveMenuId}
          handleRenameClick={vi.fn()}
          setProjectToDelete={vi.fn()}
        />
      );
      const splitImgs = container.querySelectorAll('img');
      expect(splitImgs.length).toBe(2);
      for (const img of Array.from(splitImgs)) {
        expect(img.className).toContain('scale-[1.06]');
        expect(img.className).toContain('group-hover:scale-[1.09]');
        expect(img.className).toContain('transition-[transform,scale]');
      }

      // 0-image monogram fallback
      rerender(
        <DashboardProjectCard
          project={makeBaseProject({ seedImageUrls: [] })}
          onSelectProject={onSelectProject}
          activeMenuId={null}
          setActiveMenuId={setActiveMenuId}
          handleRenameClick={vi.fn()}
          setProjectToDelete={vi.fn()}
        />
      );
      expect(container.querySelectorAll('img').length).toBe(0);
      expect(getCardRoot().className).toContain('hover:border-white/25');
      expect(getCardRoot().className).not.toContain('hover:border-primary');

      // CreateProjectCard: idle neutral hover vs. active curation lock retaining yellow
      rerender(<CreateProjectCard onCreateProject={vi.fn()} />);
      const idleCreateBtn = screen.getByTestId('create-project-card');
      expect(idleCreateBtn.className).toContain('hover:border-zinc-600');
      expect(idleCreateBtn.className).toContain('focus-visible:border-primary');
      expect(idleCreateBtn.className).not.toContain('hover:border-primary/50');

      rerender(
        <CreateProjectCard
          onCreateProject={vi.fn()}
          activeCuratingProject={makeBaseProject({ status: 'curating' })}
        />
      );
      const lockedCreateBtn = screen.getByTestId('create-project-card-curating-lock');
      expect(lockedCreateBtn.className).toContain('border-primary/40');
      expect(lockedCreateBtn.className).toContain('hover:border-primary/70');
    });

    it('leaves 16:10 Zine editorial photos at scale-100 without overscan', () => {
      const s1Node = makeArtistNode('biohazard-us', 'Biohazard', 0);
      const s2Node = makeArtistNode('black-keys-us', 'The Black Keys', 0);
      const twoScenes: ProjectScene[] = [
        {
          sceneId: 'scene-1',
          sceneIndex: 0,
          title: 'Biohazard',
          seedArtists: 'Biohazard',
          seedIds: ['biohazard-us'],
          discoveryFilters: {},
          graphData: { nodes: [s1Node], links: [] },
          synthesisRationale: 'Chapter one.',
          artistSnippets: {},
          centerOffset: { x: 1000, y: 1000 },
          status: 'completed',
          updatedAt: 1,
        },
        {
          sceneId: 'scene-2',
          sceneIndex: 1,
          title: 'The Black Keys',
          seedArtists: 'The Black Keys',
          seedIds: ['black-keys-us'],
          discoveryFilters: {},
          graphData: { nodes: [s2Node], links: [] },
          synthesisRationale: 'Chapter two.',
          artistSnippets: {},
          centerOffset: { x: 2050, y: 1000 },
          status: 'completed',
          updatedAt: 1,
        },
      ];
      render(
        <DetailsPanel
          {...makeDetailsPanelProps({
            scenes: twoScenes,
            overarchingRationale: 'Biohazard live in Brooklyn.\n\nSecond paragraph.\n\nThird paragraph.',
            overarchingZineImages: [{ url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/b/800px-live.jpg', caption: 'Biohazard' }],
            zineAutoImagesSeeded: true,
          })}
        />
      );
      const fig = screen.getByTestId('zine-image-figure-overarching-0');
      const img = fig.querySelector('img') as HTMLImageElement;
      expect(img).not.toBeNull();
      expect(img.className).not.toContain('scale-[1.05]');
      expect(img.className).not.toContain('scale-[1.06]');
    });
  });

  describe('2. Personal Note Redesign & Print CSS', () => {
    it('renders Personal Note in View and Edit modes with hug-width yellow underline, clean font-sans, and no kicker/serif/left-bar', () => {
      const { rerender } = render(
        <ZineIntroNote
          sectionKey="scene-1"
          intro="Late-night basement tape notes."
          isEditingZine={false}
          onSaveIntro={vi.fn()}
        />
      );
      const note = screen.getByTestId('zine-intro-note-scene-1');
      expect(note).toHaveTextContent('Late-night basement tape notes.');
      expect(note.className).toContain('w-fit');
      expect(note.className).toContain('max-w-2xl');
      expect(note.className).toContain('pb-2.5');
      expect(note.className).toContain('border-b-[3px]');
      expect(note.className).toContain('border-primary');
      expect(note.className).toContain('font-sans');
      expect(note.className).not.toContain('font-serif');
      expect(note.className).not.toContain('border-l-2');
      expect(screen.queryByTestId('zine-intro-kicker-scene-1')).not.toBeInTheDocument();

      rerender(
        <ZineIntroNote
          sectionKey="scene-1"
          intro="Late-night basement tape notes."
          isEditingZine={true}
          onSaveIntro={vi.fn()}
        />
      );
      expect(screen.getByTestId('zine-intro-note-scene-1').className).toContain('border-b-[3px]');
      expect(screen.getByTestId('zine-intro-edit-scene-1')).toBeInTheDocument();
      expect(screen.queryByTestId('zine-intro-remove-scene-1')).not.toBeInTheDocument();

      fireEvent.click(screen.getByTestId('zine-intro-edit-scene-1'));
      const form = screen.getByTestId('zine-intro-form-scene-1');
      expect(screen.getByTestId('zine-intro-remove-scene-1')).toBeInTheDocument();
      expect(form.textContent).toContain('Personal Note');
      expect((screen.getByTestId('zine-intro-input-scene-1') as HTMLTextAreaElement).placeholder).toBe(
        'A memory, a gig, or a quick intro for your Zine...'
      );
    });

    it('declares print-safe yellow underline and muted CC micro-credit ink rules in index.css', () => {
      const css = fs.readFileSync(path.resolve(__dirname, '../index.css'), 'utf8');
      expect(css).toContain('[data-testid^="zine-intro-note-"]');
      expect(css).toContain('border-bottom-color: #ca8a04 !important;');
      expect(css).toContain('print-color-adjust: exact !important;');
      expect(css).toContain('[data-testid^="zine-image-credit-"]');
      expect(css).toContain('color: #71717a !important;');
      expect(css).toContain('font-size: 7.5pt !important;');
    });
  });

  describe('3. Separate Sanitized CC Micro-Credit & Backward-Compatible Serialization', () => {
    it('sanitizes messy Wikimedia uploader strings and omits credit for CC0 / Public Domain', () => {
      expect(
        formatWikimediaCredit('The original uploader was Angular at English Wikipedia .', 'CC BY 2.0')
      ).toBe('Angular · CC BY 2.0');
      expect(formatWikimediaCredit('User:JaneDoe', 'CC BY-SA 4.0')).toBe('JaneDoe · CC BY-SA 4.0');
      expect(formatWikimediaCredit('Photographer Name', 'CC0')).toBeUndefined();
      expect(formatWikimediaCredit('Photographer Name', 'CC0 1.0')).toBeUndefined();
      expect(formatWikimediaCredit('Someone', 'Public domain')).toBeUndefined();
      expect(formatWikimediaCredit('Someone', 'PD-US')).toBeUndefined();
      expect(formatAutoSeededZineCaption('Boards of Canada', 'Author (CC BY 2.0)')).toBe('Boards of Canada');
    });

    it('round-trips plain URLs, legacy { url, caption }, { url, caption, credit }, and credit-only entries cleanly', () => {
      expect(resolveZineImageSlot('https://example.com/a.jpg')).toEqual({ url: 'https://example.com/a.jpg' });
      expect(serializeZineImageEntry({ url: 'https://example.com/a.jpg' })).toBe('https://example.com/a.jpg');
      expect(serializeZineImageEntry({ url: 'https://example.com/a.jpg', caption: 'Biohazard' })).toEqual({
        url: 'https://example.com/a.jpg',
        caption: 'Biohazard',
      });
      expect(
        serializeZineImageEntry({ url: 'https://example.com/a.jpg', caption: 'Biohazard', credit: 'Angular · CC BY 2.0' })
      ).toEqual({
        url: 'https://example.com/a.jpg',
        caption: 'Biohazard',
        credit: 'Angular · CC BY 2.0',
      });
      expect(serializeZineImageEntry({ url: 'https://example.com/a.jpg', credit: 'CC BY 2.0' })).toEqual({
        url: 'https://example.com/a.jpg',
        credit: 'CC BY 2.0',
      });
      expect(
        normalizeZineImages([{ url: 'https://example.com/a.jpg', caption: 'Biohazard', credit: 'Angular · CC BY 2.0' }])
      ).toEqual([{ url: 'https://example.com/a.jpg', caption: 'Biohazard', credit: 'Angular · CC BY 2.0' }]);

      const scene = normalizeProjectScene({ sceneId: 'scene-1', zineAutoImagesSeeded: true }, 0);
      expect(scene.zineAutoImagesSeeded).toBe(true);

      const snapA = computeAutosaveDocSnapshot({
        overarchingZineImages: [{ url: 'https://example.com/a.jpg', caption: 'Biohazard', credit: 'Angular · CC BY 2.0' }],
        zineAutoImagesSeeded: true,
      });
      const snapB = computeAutosaveDocSnapshot({
        overarchingZineImages: [{ url: 'https://example.com/a.jpg', caption: 'Biohazard' }],
        zineAutoImagesSeeded: false,
      });
      expect(snapA).not.toBe(snapB);
      expect(computeProjectHydrationFingerprint('p1', { zineAutoImagesSeeded: true })).not.toBe(
        computeProjectHydrationFingerprint('p1', { zineAutoImagesSeeded: false })
      );
    });

    it('renders credit whisper-quiet, preserves it on caption-only edit, and clears it on URL swap or removal', () => {
      const onUpdateZineImages = vi.fn();
      const s1Node = makeArtistNode('biohazard-us', 'Biohazard', 0);
      const s2Node = makeArtistNode('black-keys-us', 'The Black Keys', 0);
      const twoScenes: ProjectScene[] = [
        {
          sceneId: 'scene-1',
          sceneIndex: 0,
          title: 'Biohazard',
          seedArtists: 'Biohazard',
          seedIds: ['biohazard-us'],
          discoveryFilters: {},
          graphData: { nodes: [s1Node], links: [] },
          synthesisRationale: 'Chapter one.',
          zineAutoImagesSeeded: true,
          artistSnippets: {},
          centerOffset: { x: 1000, y: 1000 },
          status: 'completed',
          updatedAt: 1,
        },
        {
          sceneId: 'scene-2',
          sceneIndex: 1,
          title: 'The Black Keys',
          seedArtists: 'The Black Keys',
          seedIds: ['black-keys-us'],
          discoveryFilters: {},
          graphData: { nodes: [s2Node], links: [] },
          synthesisRationale: 'Chapter two.',
          zineAutoImagesSeeded: true,
          artistSnippets: {},
          centerOffset: { x: 2050, y: 1000 },
          status: 'completed',
          updatedAt: 1,
        },
      ];
      const { rerender } = render(
        <DetailsPanel
          {...makeDetailsPanelProps({
            scenes: twoScenes,
            zineAutoImagesSeeded: true,
            overarchingRationale: 'Biohazard block one.\n\nBlock two.\n\nBlock three.',
            overarchingZineImages: [
              {
                url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/b/800px-bio.jpg',
                caption: 'Biohazard',
                credit: 'Angular · CC BY 2.0',
              },
            ],
            onUpdateZineImages,
          })}
        />
      );

      const creditEl = screen.getByTestId('zine-image-credit-overarching-0');
      expect(creditEl).toHaveTextContent('Angular · CC BY 2.0');
      expect(creditEl.className).toContain('text-[9px]');
      expect(creditEl.className).toContain('text-zinc-500');

      // Caption-only edit preserves credit
      fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
      fireEvent.click(screen.getByTestId('zine-slot-change-overarching-0'));
      fireEvent.change(screen.getByTestId('zine-slot-caption-input-overarching-0'), {
        target: { value: 'Biohazard (Brooklyn)' },
      });
      fireEvent.click(screen.getByTestId('zine-slot-save-overarching-0'));
      expect(onUpdateZineImages).toHaveBeenLastCalledWith('overarching', 0, {
        url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/b/800px-bio.jpg',
        caption: 'Biohazard (Brooklyn)',
        credit: 'Angular · CC BY 2.0',
      });

      // Swapping URL clears credit automatically
      rerender(
        <DetailsPanel
          {...makeDetailsPanelProps({
            scenes: twoScenes,
            zineAutoImagesSeeded: true,
            overarchingRationale: 'Biohazard block one.\n\nBlock two.\n\nBlock three.',
            overarchingZineImages: [
              {
                url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/b/800px-bio.jpg',
                caption: 'Biohazard',
                credit: 'Angular · CC BY 2.0',
              },
            ],
            onUpdateZineImages,
          })}
        />
      );
      fireEvent.click(screen.getByTestId('zine-slot-change-overarching-0'));
      fireEvent.change(screen.getByTestId('zine-slot-input-overarching-0'), {
        target: { value: 'https://example.com/new-photo.jpg' },
      });
      fireEvent.click(screen.getByTestId('zine-slot-save-overarching-0'));
      expect(onUpdateZineImages).toHaveBeenLastCalledWith('overarching', 0, {
        url: 'https://example.com/new-photo.jpg',
        caption: 'Biohazard',
      });

      // Remove clears entire slot
      fireEvent.click(screen.getByTestId('zine-slot-remove-overarching-0'));
      expect(onUpdateZineImages).toHaveBeenLastCalledWith('overarching', 0, null);
    });
  });

  describe('4. Strict Wikidata P2850 Gold-Lock Verifier', () => {
    it('resolves exact P2850 -> preferred P18 -> Commons landscape JPEG with sanitized credit', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('www.wikidata.org') && url.includes('list=search')) {
          return { ok: true, json: async () => ({ query: { search: [{ title: 'Q12345' }] } }) } as any;
        }
        if (url.includes('www.wikidata.org') && url.includes('wbgetentities')) {
          return {
            ok: true,
            json: async () => ({
              entities: {
                Q12345: {
                  claims: {
                    P2850: [{ rank: 'normal', mainsnak: { datavalue: { value: '998877' } } }],
                    P31: [{ rank: 'normal', mainsnak: { datavalue: { value: { id: 'Q215380' } } } }],
                    P18: [
                      { rank: 'normal', mainsnak: { datavalue: { value: 'Old_Photo.jpg' } } },
                      { rank: 'preferred', mainsnak: { datavalue: { value: 'Live_Band.jpg' } } },
                    ],
                  },
                },
              },
            }),
          } as any;
        }
        return {
          ok: true,
          json: async () => ({
            query: {
              pages: {
                1: {
                  title: 'File:Live_Band.jpg',
                  imageinfo: [
                    {
                      mime: 'image/jpeg',
                      width: 1200,
                      height: 800,
                      thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/l/800px-Live_Band.jpg',
                      extmetadata: {
                        Artist: { value: 'The original uploader was Angular at English Wikipedia .' },
                        LicenseShortName: { value: 'CC BY 2.0' },
                        Categories: { value: 'Concerts' },
                      },
                    },
                  ],
                },
              },
            },
          }),
        } as any;
      });

      const result = await fetchVerifiedWikidataArtistPhoto('Biohazard', 998877);
      expect(result).not.toBeNull();
      expect(result?.url).toBe('https://upload.wikimedia.org/wikipedia/commons/thumb/l/800px-Live_Band.jpg');
      expect(result?.credit).toBe('Angular · CC BY 2.0');
      expect(fetchSpy).toHaveBeenCalledTimes(3);
    });

    it('fails closed on missing ID, disallowed P31, portrait ratio, non-JPEG MIME, width < 600, and logo metadata', async () => {
      expect(await fetchVerifiedWikidataArtistPhoto('SPACED', null)).toBeNull();
      expect(await fetchVerifiedWikidataArtistPhoto('SPACED', 0)).toBeNull();

      // Disallowed P31 (album Q482994)
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('list=search')) {
          return { ok: true, json: async () => ({ query: { search: [{ title: 'Q55' }] } }) } as any;
        }
        return {
          ok: true,
          json: async () => ({
            entities: {
              Q55: {
                claims: {
                  P2850: [{ rank: 'normal', mainsnak: { datavalue: { value: '111' } } }],
                  P31: [{ rank: 'normal', mainsnak: { datavalue: { value: { id: 'Q482994' } } } }],
                  P18: [{ rank: 'normal', mainsnak: { datavalue: { value: 'Cover.jpg' } } }],
                },
              },
            },
          }),
        } as any;
      });
      expect(await fetchVerifiedWikidataArtistPhoto('Some Album', 111)).toBeNull();

      // Portrait / non-JPEG / small / logo Commons rejection
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('list=search')) {
          return { ok: true, json: async () => ({ query: { search: [{ title: 'Q66' }] } }) } as any;
        }
        if (url.includes('wbgetentities')) {
          return {
            ok: true,
            json: async () => ({
              entities: {
                Q66: {
                  claims: {
                    P2850: [{ rank: 'normal', mainsnak: { datavalue: { value: '222' } } }],
                    P18: [{ rank: 'normal', mainsnak: { datavalue: { value: 'Portrait.jpg' } } }],
                  },
                },
              },
            }),
          } as any;
        }
        return {
          ok: true,
          json: async () => ({
            query: {
              pages: {
                1: {
                  title: 'File:Portrait.jpg',
                  imageinfo: [
                    {
                      mime: 'image/jpeg',
                      width: 600,
                      height: 900,
                      thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/p/600px-Portrait.jpg',
                      extmetadata: {},
                    },
                  ],
                },
              },
            },
          }),
        } as any;
      });
      expect(await fetchVerifiedWikidataArtistPhoto('Portrait Act', 222)).toBeNull();
    });

    it('falls back to P2850-locked sitelinks.enwiki lead pageimage when P18 fails Step C, and skips redundant Commons lookup when enwiki matches rejected P18', async () => {
      // Case 1 (Blur-style): P18 is a square PNG, enwiki lead pageimage is a valid landscape JPEG
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('www.wikidata.org') && url.includes('list=search')) {
          return { ok: true, json: async () => ({ query: { search: [{ title: 'Q485820' }] } }) } as any;
        }
        if (url.includes('www.wikidata.org') && url.includes('wbgetentities')) {
          return {
            ok: true,
            json: async () => ({
              entities: {
                Q485820: {
                  claims: {
                    P2850: [{ rank: 'normal', mainsnak: { datavalue: { value: '528564' } } }],
                    P31: [{ rank: 'normal', mainsnak: { datavalue: { value: { id: 'Q215380' } } } }],
                    P18: [{ rank: 'normal', mainsnak: { datavalue: { value: 'Blur (band).png' } } }],
                  },
                  sitelinks: {
                    enwiki: { title: 'Blur (band)' },
                  },
                },
              },
            }),
          } as any;
        }
        if (url.includes('en.wikipedia.org') && url.includes('prop=pageimages')) {
          return {
            ok: true,
            json: async () => ({
              query: {
                pages: {
                  1: { title: 'Blur (band)', pageimage: 'BlurWembley.jpg' },
                },
              },
            }),
          } as any;
        }
        if (url.includes('commons.wikimedia.org') && url.includes('Blur%20(band).png')) {
          return {
            ok: true,
            json: async () => ({
              query: {
                pages: {
                  1: {
                    title: 'File:Blur (band).png',
                    imageinfo: [
                      {
                        mime: 'image/png',
                        width: 827,
                        height: 827,
                        thumburl: 'https://upload.wikimedia.org/wikipedia/commons/d/d5/Blur_(band).png',
                        extmetadata: {},
                      },
                    ],
                  },
                },
              },
            }),
          } as any;
        }
        return {
          ok: true,
          json: async () => ({
            query: {
              pages: {
                2: {
                  title: 'File:BlurWembley.jpg',
                  imageinfo: [
                    {
                      mime: 'image/jpeg',
                      width: 3786,
                      height: 2130,
                      thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/b/800px-BlurWembley.jpg',
                      extmetadata: {
                        Artist: { value: 'Photo by Wembley Shooter' },
                        LicenseShortName: { value: 'CC BY 4.0' },
                      },
                    },
                  ],
                },
              },
            },
          }),
        } as any;
      });

      const blurPhoto = await fetchVerifiedWikidataArtistPhoto('Blur', 528564);
      expect(blurPhoto).not.toBeNull();
      expect(blurPhoto?.url).toBe('https://upload.wikimedia.org/wikipedia/commons/thumb/b/800px-BlurWembley.jpg');
      expect(blurPhoto?.credit).toBe('Wembley Shooter · CC BY 4.0');

      // Case 2 (Radiohead-style dedup): enwiki returns the exact same rejected P18 file
      vi.restoreAllMocks();
      clearWikimediaPhotoCacheForTests();
      let commonsCalls = 0;
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('www.wikidata.org') && url.includes('list=search')) {
          return { ok: true, json: async () => ({ query: { search: [{ title: 'Q44190' }] } }) } as any;
        }
        if (url.includes('www.wikidata.org') && url.includes('wbgetentities')) {
          return {
            ok: true,
            json: async () => ({
              entities: {
                Q44190: {
                  claims: {
                    P2850: [{ rank: 'normal', mainsnak: { datavalue: { value: '657515' } } }],
                    P31: [{ rank: 'normal', mainsnak: { datavalue: { value: { id: 'Q215380' } } } }],
                    P18: [{ rank: 'normal', mainsnak: { datavalue: { value: 'Radiohead_composite.jpg' } } }],
                  },
                  sitelinks: {
                    enwiki: { title: 'Radiohead' },
                  },
                },
              },
            }),
          } as any;
        }
        if (url.includes('en.wikipedia.org') && url.includes('prop=pageimages')) {
          return {
            ok: true,
            json: async () => ({
              query: {
                pages: {
                  1: { title: 'Radiohead', pageimage: 'Radiohead_composite.jpg' },
                },
              },
            }),
          } as any;
        }
        if (url.includes('commons.wikimedia.org')) {
          commonsCalls += 1;
          return {
            ok: true,
            json: async () => ({
              query: {
                pages: {
                  1: {
                    title: 'File:Radiohead_composite.jpg',
                    imageinfo: [
                      {
                        mime: 'image/jpeg',
                        width: 5940,
                        height: 2160,
                        thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/r/800px-Radiohead_composite.jpg',
                        extmetadata: {},
                      },
                    ],
                  },
                },
              },
            }),
          } as any;
        }
        return { ok: true, json: async () => ({}) } as any;
      });

      expect(await fetchVerifiedWikidataArtistPhoto('Radiohead', 657515)).toBeNull();
      expect(commonsCalls).toBe(1);
    });

    it('falls back to P2850-locked P373 deepcat live-concert search with memorabilia denylist, strict artist match, and transient error non-caching', async () => {
      let seenDeepcatUrl = '';
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('www.wikidata.org') && url.includes('list=search')) {
          return { ok: true, json: async () => ({ query: { search: [{ title: 'Q44190' }] } }) } as any;
        }
        if (url.includes('www.wikidata.org') && url.includes('wbgetentities')) {
          return {
            ok: true,
            json: async () => ({
              entities: {
                Q44190: {
                  claims: {
                    P2850: [{ rank: 'normal', mainsnak: { datavalue: { value: '657515' } } }],
                    P31: [{ rank: 'normal', mainsnak: { datavalue: { value: { id: 'Q215380' } } } }],
                    P18: [{ rank: 'normal', mainsnak: { datavalue: { value: 'Radiohead_composite.jpg' } } }],
                    P373: [{ rank: 'normal', mainsnak: { datavalue: { value: 'Radiohead' } } }],
                  },
                  sitelinks: {
                    enwiki: { title: 'Radiohead' },
                  },
                },
              },
            }),
          } as any;
        }
        if (url.includes('en.wikipedia.org') && url.includes('prop=pageimages')) {
          return {
            ok: true,
            json: async () => ({
              query: {
                pages: {
                  1: { title: 'Radiohead', pageimage: 'Radiohead_composite.jpg' },
                },
              },
            }),
          } as any;
        }
        if (url.includes('commons.wikimedia.org') && url.includes('generator=search')) {
          seenDeepcatUrl = url;
          return {
            ok: true,
            json: async () => ({
              query: {
                pages: {
                  1: {
                    title: 'File:The King Of Limbs Tree.jpg',
                    imageinfo: [
                      {
                        mime: 'image/jpeg',
                        width: 1200,
                        height: 800,
                        thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/t/800px-Tree.jpg',
                        extmetadata: {
                          Categories: { value: 'Radiohead|Trees' },
                          ImageDescription: { value: 'Radiohead stage tree inspiration' },
                        },
                      },
                    ],
                  },
                  2: {
                    title: 'File:Some Other Band live.jpg',
                    imageinfo: [
                      {
                        mime: 'image/jpeg',
                        width: 1600,
                        height: 1000,
                        thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/o/800px-Other.jpg',
                        extmetadata: {
                          Categories: { value: 'Concerts' },
                          ImageDescription: { value: 'Opening act live on stage' },
                        },
                      },
                    ],
                  },
                  3: {
                    title: 'File:Radiohead portrait studio.jpg',
                    imageinfo: [
                      {
                        mime: 'image/jpeg',
                        width: 1600,
                        height: 1000,
                        thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/s/800px-Studio.jpg',
                        extmetadata: {
                          Categories: { value: 'Radiohead' },
                          ImageDescription: { value: 'Radiohead press portrait' },
                        },
                      },
                    ],
                  },
                  4: {
                    title: 'File:RadioheadMadrid081125.jpg',
                    imageinfo: [
                      {
                        mime: 'image/jpeg',
                        width: 6000,
                        height: 3720,
                        thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/m/800px-RadioheadMadrid081125.jpg',
                        extmetadata: {
                          Artist: { value: 'Raph_PH' },
                          LicenseShortName: { value: 'CC BY 4.0' },
                          Categories: { value: 'Radiohead concerts' },
                          ImageDescription: { value: 'Radiohead live at Movistar Arena' },
                        },
                      },
                    ],
                  },
                },
              },
            }),
          } as any;
        }
        return {
          ok: true,
          json: async () => ({
            query: {
              pages: {
                1: {
                  title: 'File:Radiohead_composite.jpg',
                  imageinfo: [
                    {
                      mime: 'image/jpeg',
                      width: 5940,
                      height: 2160,
                      thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/r/800px-Radiohead_composite.jpg',
                      extmetadata: {},
                    },
                  ],
                },
              },
            },
          }),
        } as any;
      });

      const p373Photo = await fetchVerifiedWikidataArtistPhoto('Radiohead', 657515);
      expect(seenDeepcatUrl).toContain('deepcat');
      expect(p373Photo).not.toBeNull();
      expect(p373Photo?.url).toBe('https://upload.wikimedia.org/wikipedia/commons/thumb/m/800px-RadioheadMadrid081125.jpg');
      expect(p373Photo?.credit).toBe('Raph_PH · CC BY 4.0');

      // Transient error (HTTP 429) invokes callback, does not cache null, and succeeds on retry
      vi.restoreAllMocks();
      clearWikimediaPhotoCacheForTests();
      const onTransientError = vi.fn();
      let attempt = 0;
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (attempt === 0) {
          attempt += 1;
          return { ok: false, status: 429 } as any;
        }
        if (url.includes('www.wikidata.org') && url.includes('list=search')) {
          return { ok: true, json: async () => ({ query: { search: [{ title: 'Q44190' }] } }) } as any;
        }
        if (url.includes('www.wikidata.org') && url.includes('wbgetentities')) {
          return {
            ok: true,
            json: async () => ({
              entities: {
                Q44190: {
                  claims: {
                    P2850: [{ rank: 'normal', mainsnak: { datavalue: { value: '657515' } } }],
                    P18: [{ rank: 'preferred', mainsnak: { datavalue: { value: 'Radiohead_Retry.jpg' } } }],
                  },
                },
              },
            }),
          } as any;
        }
        return {
          ok: true,
          json: async () => ({
            query: {
              pages: {
                1: {
                  title: 'File:Radiohead_Retry.jpg',
                  imageinfo: [
                    {
                      mime: 'image/jpeg',
                      width: 1600,
                      height: 1000,
                      thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/r/800px-Radiohead_Retry.jpg',
                      extmetadata: { Artist: { value: 'Live Shooter' }, LicenseShortName: { value: 'CC BY 2.0' } },
                    },
                  ],
                },
              },
            },
          }),
        } as any;
      });

      expect(await fetchVerifiedWikidataArtistPhoto('Radiohead', 657515, undefined, { onTransientError })).toBeNull();
      expect(onTransientError).toHaveBeenCalledTimes(1);

      const retried = await fetchVerifiedWikidataArtistPhoto('Radiohead', 657515, undefined, { onTransientError });
      expect(retried).not.toBeNull();
      expect(retried?.url).toBe('https://upload.wikimedia.org/wikipedia/commons/thumb/r/800px-Radiohead_Retry.jpg');
    });

    it('rejects Sky Ferreira Meltdown subcategory match and selects collapsed GraceJonesCPBowl photo in P373 Step B3', async () => {
      let seenDeepcatQuery = '';
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('www.wikidata.org') && url.includes('list=search')) {
          return { ok: true, json: async () => ({ query: { search: [{ title: 'Q215364' }] } }) } as any;
        }
        if (url.includes('www.wikidata.org') && url.includes('wbgetentities')) {
          return {
            ok: true,
            json: async () => ({
              entities: {
                Q215364: {
                  claims: {
                    P2850: [{ rank: 'normal', mainsnak: { datavalue: { value: '32200' } } }],
                    P31: [{ rank: 'normal', mainsnak: { datavalue: { value: { id: 'Q5' } } } }],
                    P373: [{ rank: 'normal', mainsnak: { datavalue: { value: 'Grace Jones' } } }],
                  },
                },
              },
            }),
          } as any;
        }
        if (url.includes('commons.wikimedia.org') && url.includes('generator=search')) {
          seenDeepcatQuery = decodeURIComponent(url);
          return {
            ok: true,
            json: async () => ({
              query: {
                pages: {
                  1: {
                    title: 'File:SkyFerrSthBnk160622-12.jpg',
                    imageinfo: [
                      {
                        mime: 'image/jpeg',
                        width: 6000,
                        height: 3750,
                        thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/s/800px-SkyFerrSthBnk160622-12.jpg',
                        extmetadata: {
                          Artist: { value: 'Raph_PH' },
                          LicenseShortName: { value: 'CC BY 2.0' },
                          Categories: { value: "Sky Ferreira|Grace Jones' Meltdown" },
                          ImageDescription: { value: "Part of Grace Jones' Meltdown at Southbank Centre." },
                        },
                      },
                    ],
                  },
                  2: {
                    title: 'File:GraceJonesCPBowl260724-27.jpg',
                    imageinfo: [
                      {
                        mime: 'image/jpeg',
                        width: 4800,
                        height: 3200,
                        thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/g/800px-GraceJonesCPBowl260724-27.jpg',
                        extmetadata: {
                          Artist: { value: 'Raph_PH' },
                          LicenseShortName: { value: 'CC BY 2.0' },
                          Categories: { value: 'Grace Jones|Concerts at Crystal Palace Bowl' },
                          ImageDescription: { value: 'Grace Jones live at Crystal Palace Bowl.' },
                        },
                      },
                    ],
                  },
                },
              },
            }),
          } as any;
        }
        return { ok: true, json: async () => ({ query: { pages: {} } }) } as any;
      });

      const gjPhoto = await fetchVerifiedWikidataArtistPhoto('Grace Jones', 32200);
      expect(seenDeepcatQuery).toContain('deepcat:"Grace Jones"');
      expect(seenDeepcatQuery).toContain('"Grace Jones"');
      expect(seenDeepcatQuery).not.toContain('intitle:gracejones*');
      expect(gjPhoto).not.toBeNull();
      expect(gjPhoto?.url).toBe('https://upload.wikimedia.org/wikipedia/commons/thumb/g/800px-GraceJonesCPBowl260724-27.jpg');
    });
  });

  describe('5. Owner-Only Read-Mode Lazy Auto-Seed & Zero-Duplication Allocation', () => {
    it('allocates Overarching -> non-bridge chapters without duplicates, leaves Bridge blank, and never fires for guests or already-seeded projects', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('haswbstatement%3AP2850%3D1001') || url.includes('P2850=1001')) {
          return { ok: true, json: async () => ({ query: { search: [{ title: 'Q1001' }] } }) } as any;
        }
        if (url.includes('haswbstatement%3AP2850%3D1002') || url.includes('P2850=1002')) {
          return { ok: true, json: async () => ({ query: { search: [{ title: 'Q1002' }] } }) } as any;
        }
        if (url.includes('haswbstatement%3AP2850%3D1003') || url.includes('P2850=1003')) {
          return { ok: true, json: async () => ({ query: { search: [{ title: 'Q1003' }] } }) } as any;
        }
        if (url.includes('wbgetentities')) {
          const idMatch = url.match(/ids=(Q\d+)/);
          const qid = idMatch ? idMatch[1] : 'Q1001';
          const num = qid.replace('Q', '');
          return {
            ok: true,
            json: async () => ({
              entities: {
                [qid]: {
                  claims: {
                    P2850: [{ rank: 'normal', mainsnak: { datavalue: { value: num } } }],
                    P18: [{ rank: 'preferred', mainsnak: { datavalue: { value: `Band_${num}.jpg` } } }],
                  },
                },
              },
            }),
          } as any;
        }
        const fileMatch = url.match(/Band_(\d+)\.jpg/);
        const num = fileMatch ? fileMatch[1] : '1001';
        return {
          ok: true,
          json: async () => ({
            query: {
              pages: {
                1: {
                  title: `File:Band_${num}.jpg`,
                  imageinfo: [
                    {
                      mime: 'image/jpeg',
                      width: 1200,
                      height: 800,
                      thumburl: `https://upload.wikimedia.org/wikipedia/commons/thumb/b/800px-Band_${num}.jpg`,
                      extmetadata: {
                        Artist: { value: 'The original uploader was Shooter at English Wikipedia .' },
                        LicenseShortName: { value: 'CC BY 2.0' },
                      },
                    },
                  ],
                },
              },
            },
          }),
        } as any;
      });

      const bio = makeArtistNode('biohazard-us', 'Biohazard', 0);
      const madball = makeArtistNode('madball-us', 'Madball', 1);
      const keys = makeArtistNode('black-keys-us', 'The Black Keys', 0);
      const scenes: ProjectScene[] = [
        {
          sceneId: 'scene-1',
          sceneIndex: 0,
          title: 'Biohazard',
          seedArtists: 'Biohazard',
          seedIds: ['biohazard-us'],
          discoveryFilters: {},
          graphData: { nodes: [bio, madball], links: [] },
          synthesisRationale: 'Chapter one covers Biohazard and Madball.',
          artistSnippets: {},
          centerOffset: { x: 1000, y: 1000 },
          status: 'completed',
          updatedAt: 1,
        },
        {
          sceneId: 'scene-2',
          sceneIndex: 1,
          title: 'The Black Keys',
          seedArtists: 'The Black Keys',
          seedIds: ['black-keys-us'],
          discoveryFilters: {},
          graphData: { nodes: [keys], links: [] },
          synthesisRationale: 'Chapter two covers The Black Keys.',
          artistSnippets: {},
          centerOffset: { x: 2050, y: 1000 },
          status: 'completed',
          updatedAt: 1,
        },
      ];

      const onApplyAutoSeededZineImages = vi.fn();
      const detailsCache = new Map<string, NodeDetails>([
        ['biohazard-us', makeArtistDetails('Biohazard', 1001)],
        ['madball-us', makeArtistDetails('Madball', 1002)],
        ['black-keys-us', makeArtistDetails('The Black Keys', 1003)],
      ]);

      // Guest mode must NOT fire
      const { rerender } = render(
        <DetailsPanel
          {...makeDetailsPanelProps({
            isGuest: true,
            scenes,
            detailsCache,
            overarchingRationale: 'Overarching spread linking both chapters.',
            onApplyAutoSeededZineImages,
          })}
        />
      );
      const wikimediaCalls = () =>
        fetchSpy.mock.calls.filter(([input]) => {
          const u = String(input);
          return u.includes('wikidata.org') || u.includes('commons.wikimedia.org');
        });
      expect(wikimediaCalls().length).toBe(0);

      // Owner Read Mode triggers zero-duplication allocation:
      // Overarching -> Biohazard (1001); scene-1 falls back to Madball (1002); scene-2 -> The Black Keys (1003)
      rerender(
        <DetailsPanel
          {...makeDetailsPanelProps({
            isGuest: false,
            scenes,
            detailsCache,
            overarchingRationale: 'Overarching spread linking both chapters.',
            onApplyAutoSeededZineImages,
          })}
        />
      );

      await waitFor(() => {
        expect(onApplyAutoSeededZineImages).toHaveBeenCalledTimes(1);
      });
      const [updates, seededTargets] = onApplyAutoSeededZineImages.mock.calls[0];
      expect(seededTargets).toEqual(['overarching', 'scene-1', 'scene-2']);
      expect(updates).toEqual([
        {
          target: 'overarching',
          entry: {
            url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/b/800px-Band_1001.jpg',
            caption: 'Biohazard',
            credit: 'Shooter · CC BY 2.0',
          },
        },
        {
          target: 'scene-1',
          entry: {
            url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/b/800px-Band_1002.jpg',
            caption: 'Madball',
            credit: 'Shooter · CC BY 2.0',
          },
        },
        {
          target: 'scene-2',
          entry: {
            url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/b/800px-Band_1003.jpg',
            caption: 'The Black Keys',
            credit: 'Shooter · CC BY 2.0',
          },
        },
      ]);
    });

    it('walks single-scene editorial blocks and scene graph nodes up to 5 attempts, and skips permanent zineAutoImagesSeeded lockout on transient fetch errors', async () => {
      const radiohead = makeArtistNode('radiohead-gb', 'Radiohead', 0);
      const blur = makeArtistNode('blur-gb', 'Blur', 0);
      const pulp = makeArtistNode('pulp-gb', 'Pulp', 0);
      const verve = makeArtistNode('the-verve-gb', 'The Verve', 0);
      const muse = makeArtistNode('muse-gb', 'Muse', 0);
      const coldplay = makeArtistNode('coldplay-gb', 'Coldplay', 0);
      const singleNodes = [radiohead, blur, pulp, verve, muse, coldplay];

      const singleDetails = new Map<string, NodeDetails>([
        ['radiohead-gb', makeArtistDetails('Radiohead', 657515)],
        ['blur-gb', makeArtistDetails('Blur', 528564)],
        ['pulp-gb', makeArtistDetails('Pulp', 312518)],
        ['the-verve-gb', makeArtistDetails('The Verve', 528110)],
        ['muse-gb', makeArtistDetails('Muse', 1093360)],
        ['coldplay-gb', makeArtistDetails('Coldplay', 471744)],
      ]);

      const singleRationale = [
        'The late 1990s fractured the traditional guitar band into cinematic strings and digital dread.',
        '**Radiohead** and **Blur** pushed British rock in different directions.',
        '**Pulp** added sharp theatricality to the era.',
      ].join('\n\n');

      const singleScene: ProjectScene = {
        sceneId: 'scene-1',
        sceneIndex: 0,
        title: 'Widescreen Alt Rock',
        seedArtists: 'Radiohead',
        seedIds: ['radiohead-gb'],
        discoveryFilters: {},
        graphData: { nodes: singleNodes, links: [] },
        synthesisRationale: singleRationale,
        artistSnippets: {},
        centerOffset: { x: 1000, y: 1000 },
        status: 'completed',
        updatedAt: 1,
      };

      // Subcase A: Attempts 1-4 (Radiohead, Blur, Pulp, The Verve) cleanly miss; Attempt #5 (Muse) wins!
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('list=search')) {
          if (url.includes('1093360')) {
            return { ok: true, json: async () => ({ query: { search: [{ title: 'Q22151' }] } }) } as any;
          }
          return { ok: true, json: async () => ({ query: { search: [] } }) } as any;
        }
        if (url.includes('wbgetentities')) {
          return {
            ok: true,
            json: async () => ({
              entities: {
                Q22151: {
                  claims: {
                    P2850: [{ rank: 'normal', mainsnak: { datavalue: { value: '1093360' } } }],
                    P18: [{ rank: 'preferred', mainsnak: { datavalue: { value: 'Muse_Live.jpg' } } }],
                  },
                },
              },
            }),
          } as any;
        }
        return {
          ok: true,
          json: async () => ({
            query: {
              pages: {
                1: {
                  title: 'File:Muse_Live.jpg',
                  imageinfo: [
                    {
                      mime: 'image/jpeg',
                      width: 1600,
                      height: 1000,
                      thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/m/800px-Muse_Live.jpg',
                      extmetadata: {
                        Artist: { value: 'Muse Photographer' },
                        LicenseShortName: { value: 'CC BY 3.0' },
                      },
                    },
                  ],
                },
              },
            },
          }),
        } as any;
      });

      const onApplySuccess = vi.fn();
      const { unmount } = render(
        <DetailsPanel
          {...makeDetailsPanelProps({
            projectId: 'proj-single-5-attempt',
            selectedNode: radiohead,
            activeNodes: singleNodes,
            seedArtists: ['Radiohead'],
            graphData: { nodes: singleNodes, links: [], synthesisRationale: singleRationale },
            detailsCache: singleDetails,
            scenes: [singleScene],
            zineAutoImagesSeeded: false,
            onApplyAutoSeededZineImages: onApplySuccess,
          })}
        />
      );

      await waitFor(() => {
        expect(onApplySuccess).toHaveBeenCalledTimes(1);
      });
      const [updates, seededTargets] = onApplySuccess.mock.calls[0];
      expect(seededTargets).toEqual(['scene-1']);
      expect(updates).toEqual([
        {
          target: 'scene-1',
          entry: {
            url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/m/800px-Muse_Live.jpg',
            caption: 'Muse',
            credit: 'Muse Photographer · CC BY 3.0',
          },
        },
      ]);
      unmount();

      // Subcase B: Transient HTTP 429 across all candidates skips permanent zineAutoImagesSeeded stamp
      vi.restoreAllMocks();
      clearWikimediaPhotoCacheForTests();
      const fetch429Spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: false, status: 429 } as any);
      const onApply429 = vi.fn();

      render(
        <DetailsPanel
          {...makeDetailsPanelProps({
            projectId: 'proj-single-transient-429',
            selectedNode: radiohead,
            activeNodes: singleNodes,
            seedArtists: ['Radiohead'],
            graphData: { nodes: singleNodes, links: [], synthesisRationale: singleRationale },
            detailsCache: singleDetails,
            scenes: [singleScene],
            zineAutoImagesSeeded: false,
            onApplyAutoSeededZineImages: onApply429,
          })}
        />
      );

      await waitFor(() => {
        expect(fetch429Spy.mock.calls.length).toBeGreaterThanOrEqual(5);
      });
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(onApply429).not.toHaveBeenCalled();
    });
  });

  describe('6. Image-Aware 3-Column Editorial Balancing (H1 >= H2 >= H3)', () => {
    it('strictly preserves H1 >= H2 >= H3 across single-photo 5, 6, 7, and 8-block spreads', () => {
      const configs = [
        [350, 310, 310, 310, 260],
        [310, 310, 310, 310, 310, 310],
        [260, 260, 260, 260, 260, 260, 260],
        [310, 260, 260, 260, 260, 260, 260, 220],
      ];
      for (const lens of configs) {
        const blocks = lens.map((len) => 'x'.repeat(len));
        const images = [{ url: 'https://example.com/hero.jpg' }, ...Array(blocks.length - 1).fill(null)];
        const [c1, c2, c3] = partitionBlockIndicesIntoThreeColumns(blocks, images);
        const h = (idxs: number[]) =>
          idxs.reduce((sum, idx) => sum + estimateEditorialBlockHeight(blocks[idx], idx === 0), 0);
        expect(h(c1)).toBeGreaterThanOrEqual(h(c2));
        expect(h(c2)).toBeGreaterThanOrEqual(h(c3));
      }
      // 8-block single-photo spread distributes [0,1], [2,3,4], [5,6,7] without starving Col 3
      const eightBlocks = [310, 260, 260, 260, 260, 260, 260, 220].map((len) => 'x'.repeat(len));
      const eightImages = [{ url: 'https://example.com/hero.jpg' }, ...Array(7).fill(null)];
      expect(partitionBlockIndicesIntoThreeColumns(eightBlocks, eightImages)).toEqual([
        [0, 1],
        [2, 3, 4],
        [5, 6, 7],
      ]);
    });

    it('rescues starved Column 3 on 6-block bullet-heavy spreads (Slot 1 and Slot 2 images) without regressing balanced spreads', () => {
      const widescreenBlocks = [
        'The late 1990s fractured the traditional guitar band into a kaleidoscope of existential anxiety, cinematic strings, and digital dread.',
        'Radiohead dismantled the era from the inside out, abandoning standard rock formats to build avant-garde architecture out of modern alienation. Their evolution mapped the transition from underground distortion to global scale, mirroring the path carved by American jangle-pop pioneers R.E.M. on Warner Bros. Records. Together, they proved that uncompromising independent visions could thrive within the major label machine.',
        'In the UK, the Britpop boom and its subsequent comedown reshaped the cultural landscape. Blur subverted British pop traditions via Food, while Pulp brought sharp working-class theatricality to the masses on Island. Supergrass injected the scene with pure kinetic power-pop on Parlophone, just as the Manic Street Preachers channeled aggressive political post-punk into literate arena rock anthems for Columbia.',
        'Simultaneously, a distinctly darker, atmospheric underground was brewing. Down in Bristol, Massive Attack reshaped the sonic palette on Virgin, filtering deep dub basslines into the nocturnal trip-hop blueprint. Portishead expanded this dread on Go! Beat with haunted vocals and vinyl crackle, while Spiritualized used their home at Dedicated to push rock into the cosmos with gospel choirs and hypnotic drones.',
        [
          'This collision of electronic experimentation, grand orchestration, and raw emotion birthed a new generation of cinematic rock:',
          '',
          '* The Verve merged neo-psychedelia with sweeping pop hooks under the guidance of Hut.',
          '* Muse weaponized classical arpeggios and sci-fi fuzz riffs into maximalist theater.',
          '* Coldplay transformed acoustic intimacy into room-filling stadium anthems, dominating the post-2000s Parlophone roster.',
          '* Doves pulled rave culture into lush, melancholic epics through Heavenly.',
          '* Elbow found a global platform on V2 for their conversational, warm orchestral narratives.',
          '* PJ Harvey slashed through the alternative fringes on Island with feral, avant-garde blues.',
        ].join('\n'),
        'This web of sounds reveals a generation that refused to choose between the intimate and the infinite. They proved that commercial rock could deconstruct its own identity, absorbing electronic paranoia and orchestral grace to build enduring monuments out of modern alienation.',
      ];

      const slot1Images = [{ url: 'https://example.com/radiohead.jpg' }, null, null, null, null, null];
      const slot2Images = [null, { url: 'https://example.com/radiohead.jpg' }, null, null, null, null];

      expect(partitionBlockIndicesIntoThreeColumns(widescreenBlocks, slot1Images)).toEqual([
        [0, 1],
        [2, 3],
        [4, 5],
      ]);
      expect(partitionBlockIndicesIntoThreeColumns(widescreenBlocks, slot2Images)).toEqual([
        [0, 1],
        [2, 3],
        [4, 5],
      ]);

      // Already-balanced 6-block spread still obeys strict H1 >= H2 >= H3
      const balancedBlocks = Array(6).fill('x'.repeat(310));
      const balancedCut = partitionBlockIndicesIntoThreeColumns(balancedBlocks, slot1Images);
      const bh = (idxs: number[]) =>
        idxs.reduce((sum, idx) => sum + estimateEditorialBlockHeight(balancedBlocks[idx], idx === 0), 0);
      expect(bh(balancedCut[0])).toBeGreaterThanOrEqual(bh(balancedCut[1]));
      expect(bh(balancedCut[1])).toBeGreaterThanOrEqual(bh(balancedCut[2]));
    });

    it('matches all four /engine Diagnostic #3 fixtures (HW, TK, AF, 4-Blk) without turning 4-block spreads into a Col 3 tower', () => {
      const harmsWayBlocks = [
        "Harm's Way chicago powerviolence...",
        'Nails full of hell aggression...',
        'Jesus piece xibalba beatdown...',
        'Code orange vein.fm mathcore...',
        'Knocked loose incendiary groove...',
        'Closed Casket Activities label list\n- Item 1\n- Item 2\n- Item 3\n- Item 4',
        'Closing summary text paragraph.',
      ];
      const harmsWayImages = [
        { url: 'https://example.com/1.jpg' },
        { url: 'https://example.com/2.jpg' },
        { url: 'https://example.com/3.jpg' },
        { url: 'https://example.com/4.jpg' },
        { url: 'https://example.com/5.jpg' },
        { url: 'https://example.com/6.jpg' },
        null,
      ];
      expect(partitionBlockIndicesIntoThreeColumns(harmsWayBlocks, harmsWayImages)).toEqual([
        [0, 1, 2],
        [3, 4],
        [5, 6],
      ]);

      const toKillBlocks = [
        "To Kill emerged from Rome's blistering straight edge hardcore lineage in the early 2000s, weaponizing heavy metallic breakdowns, fast European thrash tempo, and uncompromising ethical vegan straight edge lyricism. Their relentless tour ethic placed them at the crossroads of European and American hardcore.",
        'To map their sonic coordinates, look directly to Converge and Integrity. The chaotic dissonance of Salem, Massachusetts and the dark apocalyptic metallic terror of Cleveland provided the bedrock for modern metallic hardcore velocity and explosive live ferocity across continental Europe.',
        "Meanwhile, melodic hardcore counterweights like Shai Hulud expanded the vocabulary of emotive, intricate guitar counterpoints that influenced Rome's songwriting dynamics.",
        "European counterparts created a vibrant transatlantic touring network that amplified To Kill's international reach:\n\n- Arkangel defined the Belgian H8000 edge-metal fury that swept across mainland Europe.\n- Maroon brought punishing German metalcore grooves to shared festival stages.\n- Purified in Blood synthesized Norwegian metal velocity with unrelenting hardcore ethics.\n- Sunrise and Born From Pain solidified the Eastern European and Dutch connections.\n- Gather established deep DIY solidarity across underground activist communities.",
        'Century Media and GSR Music recognized the explosive power of this European movement, signing flagship heavy artists and cementing the distribution pipeline between underground European venues and global festival stages.',
        'Decades later, the legacy of Rome straight edge endures as proof that urgent hardcore conviction and metallic weight can transcend regional scenes to inspire a global movement.',
      ];
      const toKillImages = [
        { url: 'https://example.com/tk.jpg' },
        { url: 'https://example.com/cv.jpg' },
        null,
        null,
        { url: 'https://example.com/cm.jpg' },
        null,
      ];
      expect(partitionBlockIndicesIntoThreeColumns(toKillBlocks, toKillImages)).toEqual([
        [0, 1],
        [2, 3],
        [4, 5],
      ]);

      const americanFootballBlocks = [
        'Emo was not born in a vacuum; it was a beautiful accident of hardcore kids discovering open tunings and slowing down their heart rates.',
        'Map the early shift away from aggressive youth crew punk. Revelation Records laid the foundation for heavy music, but bands like Sunny Day Real Estate and Texas Is the Reason pulled apart that aggression to uncover soaring, vulnerable post-hardcore.',
        "Trace this evolution to Chicago, where Cap'n Jazz created the frantic big bang of Midwest Emo. Their eventual collapse birthed a sprawling family tree of experimental indie rock. Tim Kinsella dismantled song structures entirely with the avant-garde Joan of Arc and deconstructed rhythm alongside his old bandmates in Owls.",
        'Meanwhile, his brother Mike Kinsella pivoted toward meticulous restraint. He formed American Football, blending Math Rock time signatures with quiet, melancholic lyricism. Their defining masterpiece was perfectly preserved by Polyvinyl Record Co., establishing a new sonic blueprint for intricate guitar music.',
        'The surrounding Midwest ecosystem was boiling over with kindred spirits challenging punk velocity. Braid engineered sharp, jagged math-rock guitar angles across Champaign, while The Promise Ring brought bright power-pop hooks and melodic heart to Milwaukee.',
        "Regional labels acted as vital cultural anchors for this sensitive revolution:\n\n- Jade Tree documented the emotional dissonance of Promise Ring and Cap'n Jazz.\n- Polyvinyl Record Co. captured the subtle technical intimacy of American Football.\n- Deep Elm Records packaged the movement for suburban youth through their seminal The Emo Diaries compilations.\n- Crank! A Record Company bridged West Coast indie sensibility with Midwestern vulnerability.",
        'Pull the scene apart, and you realize that Midwest emo is not just a localized genre. It is a sprawling, interconnected network of punk veterans, avant-garde experimenters, and poetic kids who collectively decided that emotional vulnerability was heavier than distortion.',
      ];
      const americanFootballImages = [
        { url: 'https://example.com/af.jpg' },
        null,
        null,
        null,
        null,
        null,
        null,
      ];
      expect(partitionBlockIndicesIntoThreeColumns(americanFootballBlocks, americanFootballImages)).toEqual([
        [0, 1],
        [2, 3, 4],
        [5, 6],
      ]);

      const emoBlocks = [
        'The story of modern alternative music is a tale of hardcore kids learning how to whisper...',
        'Meanwhile, a parallel mutation was gestating in the humid basements of South Florida...',
        'This regional incubator ultimately produced the massive commercial explosion of the early 2000s...',
        'The secret architecture of this evolution relies on a few critical crossover points:\n- The Get Up Kids\n- Rainer Maria\n- Vagrant and Drive-Thru',
      ];
      const emoImages = [
        { url: 'https://example.com/af.jpg' },
        { url: 'https://example.com/rhw.jpg' },
        { url: 'https://example.com/dc.jpg' },
        null,
      ];
      expect(partitionBlockIndicesIntoThreeColumns(emoBlocks, emoImages)).toEqual([
        [0, 1],
        [2],
        [3],
      ]);
    });
  });

  describe('7. Phase 2 Docs Sync & Hygiene Locks', () => {
    it('syncs V49.10 specs across DesignSystem, HelpPage, EnginePage, and architecture_truth with zero new em-dashes', () => {
      const dsSrc = fs.readFileSync(path.resolve(__dirname, '../components/DesignSystem.tsx'), 'utf8');
      const helpSrc = fs.readFileSync(path.resolve(__dirname, '../components/HelpPage.tsx'), 'utf8');
      const engineSrc = fs.readFileSync(path.resolve(__dirname, '../components/EnginePage.tsx'), 'utf8');
      const truthSrc = fs.readFileSync(path.resolve(__dirname, '../architecture_truth.md'), 'utf8');

      for (const token of ['scale-[1.07]', 'ring-black/60', 'scale-[1.05]', 'scale-[1.06]', 'Personal Note', 'P2850', 'zineAutoImagesSeeded']) {
        expect(dsSrc, `DesignSystem missing ${token}`).toContain(token);
        expect(engineSrc, `EnginePage missing ${token}`).toContain(token);
        expect(truthSrc, `architecture_truth missing ${token}`).toContain(token);
      }
      expect(dsSrc).not.toContain('4-track CSS subgrid');
      expect(helpSrc).toContain('Personal Notes');
      expect(helpSrc).toContain('micro-credits');

      const v4910Line = truthSrc.split('\n').find((l) => l.includes('`v49.10` Hosting-Only Upgrade')) || '';
      expect(v4910Line.length).toBeGreaterThan(50);
      expect(v4910Line).not.toContain('\u2014');
    });
  });

  describe('8. Zine Subgrid Removal & Edit Mode Reorder Follow-Scroll', () => {
    it('removes all 4-track CSS subgrid classes and keeps natural items-start / space-y-6 card flow', () => {
      const cssSrc = fs.readFileSync(path.resolve(__dirname, '../index.css'), 'utf8');
      const detailsSrc = fs.readFileSync(path.resolve(__dirname, '../components/DetailsPanel.tsx'), 'utf8');
      expect(cssSrc).not.toContain('zine-subgrid');
      expect(cssSrc).not.toContain('zine-cards-subgrid');
      expect(detailsSrc).not.toContain('zine-subgrid');
      expect(detailsSrc).not.toContain('zine-cards-subgrid');

      const rootNode = makeArtistNode('bayside-us', 'Bayside', 0);
      render(
        <DetailsPanel
          {...makeDetailsPanelProps({
            selectedNode: rootNode,
            activeNodes: [rootNode],
            seedArtists: ['Bayside'],
            graphData: { nodes: [rootNode], links: [] },
            detailsCache: new Map([['bayside-us', makeArtistDetails('Bayside', 4001)]]),
            zineAutoImagesSeeded: true,
          })}
        />
      );

      const container = screen.getByTestId('deep-cut-cards-container');
      expect(container.className).toContain('items-start');
      const card = document.getElementById('magazine-card-bayside-us')!;
      expect(card).not.toBeNull();
      expect(card.querySelector('[data-testid="artist-artwork-frame"]')).not.toBeNull();
      expect(card.querySelector('[data-testid="gravity-readout"]')).toBeNull();
      expect(card.querySelector('.zine-subgrid-track-gravity')).toBeNull();
    });

    it('scrolls to follow moved Edit Mode photos inside #magazine-scroll-container, respects reduced motion, and clears highlight after 1100ms or exiting Edit Mode', () => {
      const rafCallbacks: FrameRequestCallback[] = [];
      vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
        rafCallbacks.push(cb);
        return rafCallbacks.length;
      });
      vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
      vi.useFakeTimers();

      const originalMatchMedia = window.matchMedia;
      let reduceMotion = false;
      window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        matches: query.includes('prefers-reduced-motion') ? reduceMotion : false,
        media: query,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })) as any;

      try {
        const s1Node = makeArtistNode('biohazard-us', 'Biohazard', 0);
        const s2Node = makeArtistNode('black-keys-us', 'The Black Keys', 0);
        const makeScenes = (overarchingImgs: any[]): ProjectScene[] => [
          {
            sceneId: 'scene-1',
            sceneIndex: 0,
            title: 'Biohazard',
            seedArtists: 'Biohazard',
            seedIds: ['biohazard-us'],
            discoveryFilters: {},
            graphData: { nodes: [s1Node], links: [] },
            synthesisRationale: 'Chapter one.',
            artistSnippets: {},
            centerOffset: { x: 1000, y: 1000 },
            status: 'completed',
            updatedAt: 1,
          },
          {
            sceneId: 'scene-2',
            sceneIndex: 1,
            title: 'The Black Keys',
            seedArtists: 'The Black Keys',
            seedIds: ['black-keys-us'],
            discoveryFilters: {},
            graphData: { nodes: [s2Node], links: [] },
            synthesisRationale: 'Chapter two.',
            artistSnippets: {},
            centerOffset: { x: 2050, y: 1000 },
            status: 'completed',
            updatedAt: 1,
          },
        ];
        const onSwapZineImages = vi.fn();
        const overarchingRationale = 'First paragraph.\n\nSecond paragraph.\n\nThird paragraph.';
        const photoEntry = {
          url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/b/800px-live.jpg',
          caption: 'Biohazard',
        };

        const { rerender } = render(
          <DetailsPanel
            {...makeDetailsPanelProps({
              scenes: makeScenes([photoEntry, null]),
              overarchingRationale,
              overarchingZineImages: [photoEntry, null],
              onSwapZineImages,
              zineAutoImagesSeeded: true,
            })}
          />
        );

        fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
        const scrollContainer = document.getElementById('magazine-scroll-container') as HTMLElement;
        const scrollToSpy = vi.fn();
        Object.defineProperty(scrollContainer, 'scrollTo', { value: scrollToSpy, configurable: true });
        Object.defineProperty(scrollContainer, 'scrollHeight', { value: 2000, configurable: true });
        Object.defineProperty(scrollContainer, 'clientHeight', { value: 500, configurable: true });
        scrollContainer.scrollTop = 0;
        vi.spyOn(scrollContainer, 'getBoundingClientRect').mockReturnValue({
          top: 0,
          bottom: 500,
          left: 0,
          right: 1200,
          width: 1200,
          height: 500,
          x: 0,
          y: 0,
          toJSON: () => {},
        } as DOMRect);

        fireEvent.click(screen.getByTestId('zine-slot-swap-right-overarching-0'));
        expect(onSwapZineImages).toHaveBeenCalledWith('overarching', 0, 1);

        rerender(
          <DetailsPanel
            {...makeDetailsPanelProps({
              scenes: makeScenes([null, photoEntry]),
              overarchingRationale,
              overarchingZineImages: [null, photoEntry],
              onSwapZineImages,
              zineAutoImagesSeeded: true,
            })}
          />
        );

        const movedFigure = screen.getByTestId('zine-image-figure-overarching-1');
        expect(movedFigure.getAttribute('data-recently-moved')).toBe('true');
        expect(movedFigure.className).toContain('ring-primary/60');

        vi.spyOn(movedFigure, 'getBoundingClientRect').mockReturnValue({
          top: 900,
          bottom: 1120,
          left: 0,
          right: 320,
          width: 320,
          height: 220,
          x: 0,
          y: 900,
          toJSON: () => {},
        } as DOMRect);

        const firstRaf = rafCallbacks.shift();
        expect(firstRaf).toBeDefined();
        firstRaf!(16);
        expect(scrollToSpy).toHaveBeenCalledWith({ top: 760, behavior: 'smooth' });

        act(() => {
          vi.advanceTimersByTime(1100);
        });
        expect(movedFigure.getAttribute('data-recently-moved')).toBeNull();

        // Reduced motion uses 'auto' behavior and exiting Edit Mode clears highlight immediately
        reduceMotion = true;
        scrollToSpy.mockClear();
        fireEvent.click(screen.getByTestId('zine-slot-swap-left-overarching-1'));
        rerender(
          <DetailsPanel
            {...makeDetailsPanelProps({
              scenes: makeScenes([photoEntry, null]),
              overarchingRationale,
              overarchingZineImages: [photoEntry, null],
              onSwapZineImages,
              zineAutoImagesSeeded: true,
            })}
          />
        );
        const movedBack = screen.getByTestId('zine-image-figure-overarching-0');
        expect(movedBack.getAttribute('data-recently-moved')).toBe('true');
        vi.spyOn(movedBack, 'getBoundingClientRect').mockReturnValue({
          top: -300,
          bottom: -80,
          left: 0,
          right: 320,
          width: 320,
          height: 220,
          x: 0,
          y: -300,
          toJSON: () => {},
        } as DOMRect);
        const secondRaf = rafCallbacks.shift();
        expect(secondRaf).toBeDefined();
        secondRaf!(32);
        expect(scrollToSpy).toHaveBeenCalledWith({ top: 0, behavior: 'auto' });

        fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
        expect(screen.getByTestId('zine-image-figure-overarching-0').getAttribute('data-recently-moved')).toBeNull();
      } finally {
        window.matchMedia = originalMatchMedia;
        vi.useRealTimers();
      }
    });
  });

  describe('7. Eligible-Only Slot 0 Shimmer Loader & Safe Cached Hero Fade-In', () => {
    it('renders Slot 0 shimmer across desktop, tablet, and mobile while auto-seed is in flight and collapses to zero dead space on no-match', async () => {
      const originalInnerWidth = window.innerWidth;
      let resolvePendingFetch!: () => void;
      const pendingFetchGate = new Promise<void>((resolve) => {
        resolvePendingFetch = resolve;
      });

      vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
        await pendingFetchGate;
        return { ok: true, json: async () => ({ query: { search: [] } }) } as any;
      });

      const radiohead = makeArtistNode('radiohead-gb', 'Radiohead', 0);
      const singleScene: ProjectScene = {
        sceneId: 'scene-1',
        sceneIndex: 0,
        title: 'Oxford Alt Rock',
        seedArtists: 'Radiohead',
        seedIds: ['radiohead-gb'],
        discoveryFilters: {},
        graphData: { nodes: [radiohead], links: [] },
        synthesisRationale: [
          'First paragraph introducing Radiohead.',
          'Second paragraph on guitars and tape loops.',
          'Third paragraph on orchestral arrangements.',
          'Fourth paragraph on lasting influence.',
        ].join('\n\n'),
        artistSnippets: {},
        centerOffset: { x: 1000, y: 1000 },
        status: 'completed',
        updatedAt: 1,
      };
      const detailsCache = new Map<string, NodeDetails>([
        ['radiohead-gb', makeArtistDetails('Radiohead', 657515)],
      ]);

      try {
        // Desktop (1280px)
        Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true });
        const { rerender } = render(
          <DetailsPanel
            {...makeDetailsPanelProps({
              projectId: 'proj-shimmer-test',
              scenes: [singleScene],
              activeNodes: [radiohead],
              selectedNode: radiohead,
              seedArtists: ['Radiohead'],
              graphData: { nodes: [radiohead], links: [] },
              detailsCache,
            })}
          />
        );

        const shimmer = await screen.findByTestId('zine-image-shimmer-scene-1-0');
        expect(shimmer).toHaveAttribute('aria-busy', 'true');
        expect(shimmer.className).toContain('print:hidden');
        expect(shimmer.className).toContain('aspect-[16/10]');
        const shimmerSpinner = shimmer.querySelector('.animate-spin');
        expect(shimmerSpinner).not.toBeNull();
        expect(shimmerSpinner?.className).toContain('w-8');
        expect(shimmerSpinner?.className).toContain('border-t-zinc-200');
        expect(shimmerSpinner?.parentElement?.getAttribute('aria-hidden')).toBe('true');
        expect(screen.getByTestId('zine-editorial-grid-scene-1')).toBeInTheDocument();

        // Tablet (820px)
        act(() => {
          Object.defineProperty(window, 'innerWidth', { value: 820, configurable: true });
          window.dispatchEvent(new Event('resize'));
        });
        expect(screen.getByTestId('zine-image-shimmer-scene-1-0')).toBeInTheDocument();
        expect(screen.getByTestId('zine-editorial-tablet-columns-scene-1')).toBeInTheDocument();

        // Mobile (isSmallScreen=true)
        rerender(
          <DetailsPanel
            {...makeDetailsPanelProps({
              projectId: 'proj-shimmer-test',
              scenes: [singleScene],
              activeNodes: [radiohead],
              selectedNode: radiohead,
              seedArtists: ['Radiohead'],
              graphData: { nodes: [radiohead], links: [] },
              detailsCache,
              isSmallScreen: true,
            })}
          />
        );
        expect(screen.getByTestId('zine-image-shimmer-scene-1-0')).toBeInTheDocument();

        // Resolve lookup with no matching photo -> shimmer collapses cleanly to zero dead space
        await act(async () => {
          resolvePendingFetch();
          await Promise.resolve();
        });

        await waitFor(() => {
          expect(screen.queryByTestId('zine-image-shimmer-scene-1-0')).toBeNull();
        });
        expect(screen.queryByTestId('zine-image-figure-scene-1-0')).toBeNull();
        expect(screen.queryByTestId('zine-editorial-grid-scene-1')).toBeNull();
      } finally {
        Object.defineProperty(window, 'innerWidth', { value: originalInnerWidth, configurable: true });
      }
    });

    it('never renders shimmer on 0-node DIRECT CONNECTION bridge interludes or candidate-less classical scenes', async () => {
      vi.spyOn(globalThis, 'fetch').mockImplementation(
        () => new Promise(() => {}) // Keep any network call pending forever to prove ineligible targets stay shimmer-free
      );

      // 1. Candidate-less classical composer (no itunesArtistId)
      const bach = makeArtistNode('johann-sebastian-bach-de', 'Johann Sebastian Bach', 0);
      const classicalScene: ProjectScene = {
        sceneId: 'scene-classical',
        sceneIndex: 0,
        title: 'Baroque Counterpoint',
        seedArtists: 'Johann Sebastian Bach',
        seedIds: ['johann-sebastian-bach-de'],
        discoveryFilters: {},
        graphData: { nodes: [bach], links: [] },
        synthesisRationale: 'Polyphonic fugues built mathematical architecture for Western music.',
        artistSnippets: {},
        centerOffset: { x: 1000, y: 1000 },
        status: 'completed',
        updatedAt: 1,
      };
      const classicalDetails = new Map<string, NodeDetails>([
        [
          'johann-sebastian-bach-de',
          {
            summary: 'Baroque composer.',
            imageUrl: '',
            details: { artist: 'Johann Sebastian Bach', genre: 'Baroque Classical', origin: 'Germany', founded: '1685' },
            members: [],
            links: [],
            discography: [],
          },
        ],
      ]);

      const { unmount } = render(
        <DetailsPanel
          {...makeDetailsPanelProps({
            projectId: 'proj-classical-no-shimmer',
            scenes: [classicalScene],
            activeNodes: [bach],
            selectedNode: bach,
            seedArtists: ['Johann Sebastian Bach'],
            graphData: { nodes: [bach], links: [] },
            detailsCache: classicalDetails,
          })}
        />
      );

      await act(async () => {
        await Promise.resolve();
      });
      expect(screen.queryByTestId('zine-image-shimmer-scene-classical-0')).toBeNull();
      unmount();

      // 2. Multi-scene with 0-node DIRECT CONNECTION bridge interlude
      const s1Node = makeArtistNode('radiohead-gb', 'Radiohead', 0);
      const s2Node = makeArtistNode('the-smile-gb', 'The Smile', 0);
      const bridgeScenes: ProjectScene[] = [
        {
          sceneId: 'scene-1',
          sceneIndex: 0,
          title: 'Radiohead',
          seedArtists: 'Radiohead',
          seedIds: ['radiohead-gb'],
          discoveryFilters: {},
          graphData: { nodes: [s1Node], links: [] },
          synthesisRationale: 'Scene one essay.',
          artistSnippets: {},
          centerOffset: { x: 1000, y: 1000 },
          status: 'completed',
          updatedAt: 1,
        },
        {
          sceneId: 'bridge-1',
          sceneIndex: 1,
          title: 'Bridge Scene',
          seedArtists: 'Radiohead::The Smile',
          seedIds: ['radiohead-gb', 'the-smile-gb'],
          isAutoBridge: true,
          bridgeOutcome: 'direct_connection',
          bridgeSourceSceneIds: ['scene-1', 'scene-2'],
          discoveryFilters: {},
          graphData: { nodes: [], links: [] },
          synthesisRationale: 'Direct lineage connecting Radiohead and The Smile.',
          artistSnippets: {},
          centerOffset: { x: 2050, y: 1000 },
          status: 'completed',
          updatedAt: 1,
        },
        {
          sceneId: 'scene-2',
          sceneIndex: 2,
          title: 'The Smile',
          seedArtists: 'The Smile',
          seedIds: ['the-smile-gb'],
          discoveryFilters: {},
          graphData: { nodes: [s2Node], links: [] },
          synthesisRationale: 'Scene two essay.',
          artistSnippets: {},
          centerOffset: { x: 3100, y: 1000 },
          status: 'completed',
          updatedAt: 1,
        },
      ];
      const bridgeDetails = new Map<string, NodeDetails>([
        ['radiohead-gb', makeArtistDetails('Radiohead', 657515)],
        ['the-smile-gb', makeArtistDetails('The Smile', 1599999)],
      ]);

      render(
        <DetailsPanel
          {...makeDetailsPanelProps({
            projectId: 'proj-bridge-no-shimmer',
            scenes: bridgeScenes,
            activeNodes: [s1Node, s2Node],
            selectedNode: s1Node,
            seedArtists: ['Radiohead', 'The Smile'],
            graphData: { nodes: [s1Node, s2Node], links: [] },
            detailsCache: bridgeDetails,
            overarchingRationale: 'Two chapters connected directly.',
          })}
        />
      );

      await waitFor(() => {
        expect(screen.getByTestId('zine-image-shimmer-overarching-0')).toBeInTheDocument();
      });
      // Eligible chapters shimmer, 0-node bridge interlude NEVER shimmers
      expect(screen.getByTestId('zine-image-shimmer-scene-1-0')).toBeInTheDocument();
      expect(screen.getByTestId('zine-image-shimmer-scene-2-0')).toBeInTheDocument();
      expect(screen.queryByTestId('zine-image-shimmer-bridge-1-0')).toBeNull();
    });

    it('shows uncached hero image loading overlay until onLoad, and displays already-cached hero images at opacity-100 immediately', () => {
      const node = makeArtistNode('radiohead-gb', 'Radiohead', 0);
      const cachedUrl = 'https://upload.wikimedia.org/wikipedia/commons/thumb/r/800px-Cached.jpg';
      const uncachedUrl = 'https://upload.wikimedia.org/wikipedia/commons/thumb/r/800px-Uncached.jpg';

      // Save original HTMLImageElement property descriptors
      const origComplete = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'complete');
      const origNaturalWidth = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'naturalWidth');

      try {
        // First mount with uncached image (complete: false, naturalWidth: 0)
        Object.defineProperty(HTMLImageElement.prototype, 'complete', { get: () => false, configurable: true });
        Object.defineProperty(HTMLImageElement.prototype, 'naturalWidth', { get: () => 0, configurable: true });

        const { unmount } = render(
          <DetailsPanel
            {...makeDetailsPanelProps({
              projectId: 'proj-img-fade',
              scenes: [
                {
                  sceneId: 'scene-1',
                  sceneIndex: 0,
                  title: 'Oxford Alt Rock',
                  seedArtists: 'Radiohead',
                  seedIds: ['radiohead-gb'],
                  discoveryFilters: {},
                  graphData: { nodes: [node], links: [] },
                  synthesisRationale: 'Chapter essay.',
                  zineImages: [{ url: uncachedUrl, caption: 'Radiohead' }],
                  zineAutoImagesSeeded: true,
                  artistSnippets: {},
                  centerOffset: { x: 1000, y: 1000 },
                  status: 'completed',
                  updatedAt: 1,
                },
              ],
              activeNodes: [node],
              selectedNode: node,
              seedArtists: ['Radiohead'],
              graphData: { nodes: [node], links: [] },
              detailsCache: new Map([['radiohead-gb', makeArtistDetails('Radiohead', 657515)]]),
              zineAutoImagesSeeded: true,
            })}
          />
        );

        const uncachedImg = document.querySelector('img[data-zine-hero-img="true"]') as HTMLImageElement;
        expect(uncachedImg.className).toContain('opacity-0');
        const loadingOverlay = screen.getByTestId('zine-image-loading-overlay-scene-1-0');
        expect(loadingOverlay.className).toContain('print:hidden');
        expect(loadingOverlay.className).toContain('flex');
        expect(loadingOverlay.className).toContain('items-center');
        expect(loadingOverlay.className).toContain('justify-center');
        const overlaySpinner = loadingOverlay.querySelector('.animate-spin');
        expect(overlaySpinner).not.toBeNull();
        expect(overlaySpinner?.className).toContain('w-8');
        expect(overlaySpinner?.className).toContain('border-t-zinc-200');

        fireEvent.load(uncachedImg);
        expect(uncachedImg.className).toContain('opacity-100');
        expect(screen.queryByTestId('zine-image-loading-overlay-scene-1-0')).toBeNull();
        unmount();

        // Mount Edit Mode preview with uncached image -> shows Spinner until onLoad, clears on onError
        const { unmount: unmountEdit } = render(
          <DetailsPanel
            {...makeDetailsPanelProps({
              projectId: 'proj-img-edit-spinner',
              scenes: [
                {
                  sceneId: 'scene-1',
                  sceneIndex: 0,
                  title: 'Oxford Alt Rock',
                  seedArtists: 'Radiohead',
                  seedIds: ['radiohead-gb'],
                  discoveryFilters: {},
                  graphData: { nodes: [node], links: [] },
                  synthesisRationale: 'Chapter essay.',
                  zineImages: [{ url: uncachedUrl, caption: 'Radiohead' }],
                  zineAutoImagesSeeded: true,
                  artistSnippets: {},
                  centerOffset: { x: 1000, y: 1000 },
                  status: 'completed',
                  updatedAt: 1,
                },
              ],
              activeNodes: [node],
              selectedNode: node,
              seedArtists: ['Radiohead'],
              graphData: { nodes: [node], links: [] },
              detailsCache: new Map([['radiohead-gb', makeArtistDetails('Radiohead', 657515)]]),
              zineAutoImagesSeeded: true,
            })}
          />
        );
        fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
        const editFig = screen.getByTestId('zine-image-figure-scene-1-0');
        const editImg = editFig.querySelector('img') as HTMLImageElement;
        expect(editImg.className).toContain('opacity-0');
        const editOverlay = screen.getByTestId('zine-image-loading-overlay-scene-1-0');
        expect(editOverlay.className).toContain('print:hidden');
        expect(editOverlay.querySelector('.animate-spin')?.className).toContain('border-t-zinc-200');
        fireEvent.load(editImg);
        expect(editImg.className).toContain('opacity-100');
        expect(screen.queryByTestId('zine-image-loading-overlay-scene-1-0')).toBeNull();
        // Simulate error after reload/swap -> spinner never gets stuck, recovery card shows
        fireEvent.error(editImg);
        expect(screen.queryByTestId('zine-image-loading-overlay-scene-1-0')).toBeNull();
        expect(screen.getByTestId('zine-slot-broken-scene-1-0')).toBeInTheDocument();
        unmountEdit();

        // Mount with already-cached image (complete: true, naturalWidth: 800) -> opacity-100 immediately
        Object.defineProperty(HTMLImageElement.prototype, 'complete', { get: () => true, configurable: true });
        Object.defineProperty(HTMLImageElement.prototype, 'naturalWidth', { get: () => 800, configurable: true });

        render(
          <DetailsPanel
            {...makeDetailsPanelProps({
              projectId: 'proj-img-cached',
              scenes: [
                {
                  sceneId: 'scene-1',
                  sceneIndex: 0,
                  title: 'Oxford Alt Rock',
                  seedArtists: 'Radiohead',
                  seedIds: ['radiohead-gb'],
                  discoveryFilters: {},
                  graphData: { nodes: [node], links: [] },
                  synthesisRationale: 'Chapter essay.',
                  zineImages: [{ url: cachedUrl, caption: 'Radiohead' }],
                  zineAutoImagesSeeded: true,
                  artistSnippets: {},
                  centerOffset: { x: 1000, y: 1000 },
                  status: 'completed',
                  updatedAt: 1,
                },
              ],
              activeNodes: [node],
              selectedNode: node,
              seedArtists: ['Radiohead'],
              graphData: { nodes: [node], links: [] },
              detailsCache: new Map([['radiohead-gb', makeArtistDetails('Radiohead', 657515)]]),
              zineAutoImagesSeeded: true,
            })}
          />
        );

        const cachedImg = document.querySelector('img[data-zine-hero-img="true"]') as HTMLImageElement;
        expect(cachedImg.className).toContain('opacity-100');
        expect(screen.queryByTestId('zine-image-loading-overlay-scene-1-0')).toBeNull();
      } finally {
        if (origComplete) {
          Object.defineProperty(HTMLImageElement.prototype, 'complete', origComplete);
        } else {
          delete (HTMLImageElement.prototype as any).complete;
        }
        if (origNaturalWidth) {
          Object.defineProperty(HTMLImageElement.prototype, 'naturalWidth', origNaturalWidth);
        } else {
          delete (HTMLImageElement.prototype as any).naturalWidth;
        }
      }
    });
  });
});
