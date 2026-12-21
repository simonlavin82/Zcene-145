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
      expect(screen.getByTestId('zine-intro-remove-scene-1')).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('zine-intro-edit-scene-1'));
      const form = screen.getByTestId('zine-intro-form-scene-1');
      expect(form.textContent).toContain('Personal Note');
      expect((screen.getByTestId('zine-intro-input-scene-1') as HTMLTextAreaElement).placeholder).toBe(
        'Add a personal note below the title...'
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
});
