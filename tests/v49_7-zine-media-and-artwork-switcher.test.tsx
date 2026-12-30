import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import {
  searchWikimediaEditorialPhotos,
  isQualifyingWikimediaPhoto,
  scoreWikimediaPhotoCandidate,
  doesCommonsCandidateMatchArtist,
  stripHtmlToPlainText,
  clearWikimediaPhotoCacheForTests,
} from '../services/wikimediaImageService';
import {
  fetchVerifiedArtistAlbumsForArtworkSwitcher,
  buildUnifiedDiscographyWithCatalog,
  fetchEnrichedDiscographyForArtist,
  cleanAlbumDisplayTitle,
  getCachedArtistCatalogEntries,
  loadVerifiedArtistCatalogEntries,
  prewarmArtistCatalogsInBackground,
  isCatalogPrewarmCircuitOpen,
  clearArtistCatalogMemoryOnlyForTests,
  ARTIST_CATALOG_STORAGE_KEY,
  ARTIST_CATALOG_TTL_MS,
  ARTIST_CATALOG_MAX_STORED_ENTRIES,
  clearPreviewMemoryCacheForTests,
} from '../services/itunesPreviewService';
import { DetailsPanel, NodeDetailsCard, extractBlockArtistChips, buildGoogleImagesSearchUrl } from '../components/DetailsPanel';
import { ArtworkSwitcherPopover } from '../components/ArtworkSwitcherPopover';
import { AlbumAudioPreviewButton, audioController } from '../components/AudioPreviewPlayer';
import { applyArtistArtworkSwapToDetailsCache } from '../App';
import type { Node, NodeDetails } from '../types';

vi.mock('../services/firebase', () => ({
  db: {},
  auth: { currentUser: { uid: 'owner-1' } },
  functions: {},
  testConnection: vi.fn(),
  analytics: null,
}));

vi.mock('firebase/firestore', () => ({
  doc: vi.fn(),
  updateDoc: vi.fn().mockResolvedValue(undefined),
  setDoc: vi.fn().mockResolvedValue(undefined),
  getDoc: vi.fn(),
  collection: vi.fn(),
  getDocs: vi.fn().mockResolvedValue({ docs: [] }),
  query: vi.fn(),
  where: vi.fn(),
  orderBy: vi.fn(),
  limit: vi.fn(),
  onSnapshot: vi.fn(() => () => {}),
  serverTimestamp: vi.fn(() => ({ __sentinel: 'serverTimestamp' })),
  deleteField: vi.fn(() => ({ __sentinel: 'deleteField' })),
  increment: vi.fn((n: number) => n),
  arrayUnion: vi.fn(),
  arrayRemove: vi.fn(),
  Timestamp: { fromMillis: (ms: number) => ({ toMillis: () => ms }), now: () => ({ toMillis: () => Date.now() }) },
}));

vi.mock('firebase/functions', () => ({
  httpsCallable: vi.fn(() => vi.fn()),
}));

vi.mock('firebase/auth', () => ({
  onAuthStateChanged: vi.fn(() => () => {}),
  GoogleAuthProvider: vi.fn(),
  signInWithPopup: vi.fn(),
  signOut: vi.fn(),
  reauthenticateWithPopup: vi.fn(),
}));

const makeBaseDetailsPanelProps = (overrides: Record<string, any> = {}) => {
  const artistNode: Node = {
    id: 'glassjaw-us',
    canonicalId: 'glassjaw-us',
    label: 'Glassjaw',
    type: 'artist',
    group: 1,
    isSeed: true,
  };
  const labelNode: Node = {
    id: 'stones-throw',
    canonicalId: 'stones-throw',
    label: 'Stones Throw',
    type: 'label',
    group: 2,
  };
  const artistDetails: NodeDetails = {
    summary: 'Post-hardcore pioneers from Long Island with ferocious dynamics and elastic melodies.',
    imageUrl: 'https://is1-ssl.mzstatic.com/image/thumb/eye/600x600bb.jpg',
    itunesArtistId: 505050,
    heroItunesCollectionId: 1001,
    previewUrl: 'https://audio-ssl.itunes.apple.com/old-eye-preview.m4a',
    previewTrackName: 'Siberian Kiss',
    previewCollectionId: 1001,
    recommendationReason: 'A defining turn-of-the-century post-hardcore cornerstone.',
    details: {
      artist: 'Glassjaw',
      genre: 'Post-Hardcore',
      style: 'Melodic Post-Hardcore',
      origin: 'Hempstead, New York, USA',
      founded: '1993',
    },
    members: ['Daryl Palumbo (Vocals)', 'Justin Beck (Guitar)'],
    discography: [
      { albumName: 'Everything You Ever Wanted to Know About Silence', releaseYear: '2000', itunesCollectionId: 1001, isEssential: true },
      { albumName: 'Worship and Tribute', releaseYear: '2002', itunesCollectionId: 1002, isEssential: true },
    ],
    links: [],
  };
  const detailsCache = new Map<string, NodeDetails>([
    ['glassjaw-us', artistDetails],
    ['stones-throw', {
      summary: 'Independent Los Angeles hip-hop imprint founded by Peanut Butter Wolf.',
      imageUrl: null as any,
      details: { artist: 'Stones Throw', genre: 'Instrumental Hip Hop', origin: 'Los Angeles, USA', founded: '1996' },
      links: [],
    }],
  ]);
  return {
    selectedNode: artistNode,
    activeNodes: [artistNode, labelNode],
    detailsCache,
    onUpdateDetailsCache: vi.fn(),
    loadingNodeIds: new Set<string>(),
    onTogglePinNode: vi.fn(),
    pinnedNodes: new Set<string>(),
    onRefreshNode: vi.fn(),
    error: null,
    systemError: null,
    graphData: { nodes: [artistNode, labelNode], links: [] },
    libraryArtists: [],
    seedArtists: ['Glassjaw'],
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
    isMagazineViewOpen: false,
    onMagazineViewToggle: vi.fn(),
    chatHistories: new Map(),
    onUpdateChatHistories: vi.fn(),
    onAddToStack: vi.fn(),
    isGuest: false,
    user: { uid: 'owner-1', email: 'owner@example.com' },
    scenes: [
      {
        id: 'scene-1',
        sceneId: 'scene-1',
        sceneIndex: 0,
        title: 'Glassjaw',
        seedArtists: 'Glassjaw',
        seedIds: ['glassjaw-us'],
        discoveryFilters: {},
        graphData: { nodes: [artistNode, labelNode], links: [] },
        synthesisRationale: 'Block 1 covers **Glassjaw** alongside **Stones Throw**.',
        zineImages: [],
        centerOffset: { x: 1000, y: 1000 },
        status: 'completed' as const,
        updatedAt: Date.now(),
      },
    ],
    ...overrides,
  };
};

describe('V49.7 Zine 1-Tap Editorial Image Picker, Label Chip Fix & Deep Cut Artwork Switcher', () => {
  beforeEach(() => {
    clearWikimediaPhotoCacheForTests();
    clearPreviewMemoryCacheForTests();
    audioController.stop();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    audioController.stop();
    vi.restoreAllMocks();
  });

  describe('Feature 1: Wikimedia Commons Inline Image Picker', () => {
    it('strips HTML tags, entities, and em-dashes cleanly in attribution text', () => {
      expect(stripHtmlToPlainText('<a href="https://x.test">Jane &amp; John</a> \u2014 Photographer')).toBe(
        'Jane & John - Photographer'
      );
    });

    it('rejects SVGs, GIFs, logos, icons, tiny images, and extreme aspect ratios while keeping landscape photos', () => {
      expect(isQualifyingWikimediaPhoto({
        url: 'https://upload.wikimedia.org/wikipedia/commons/logo.svg',
        width: 1200,
        height: 800,
        mime: 'image/svg+xml',
        title: 'File:Band logo.svg',
      })).toBe(false);

      expect(isQualifyingWikimediaPhoto({
        url: 'https://upload.wikimedia.org/wikipedia/commons/a.gif',
        width: 1200,
        height: 800,
        mime: 'image/gif',
        title: 'File:Band.gif',
      })).toBe(false);

      expect(isQualifyingWikimediaPhoto({
        url: 'https://upload.wikimedia.org/wikipedia/commons/icon.png',
        width: 120,
        height: 120,
        mime: 'image/png',
        title: 'File:Tiny.png',
      })).toBe(false);

      expect(isQualifyingWikimediaPhoto({
        url: 'https://upload.wikimedia.org/wikipedia/commons/tall.jpg',
        width: 500,
        height: 1200,
        mime: 'image/jpeg',
        title: 'File:Tall portrait.jpg',
      })).toBe(false);

      expect(isQualifyingWikimediaPhoto({
        url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/band/800px-live.jpg',
        width: 1600,
        height: 1000,
        mime: 'image/jpeg',
        title: 'File:Glassjaw live 2018.jpg',
      })).toBe(true);
    });

    it('scores 16:10 live landscape photos ahead of near-square photos', () => {
      const landscape = scoreWikimediaPhotoCandidate({
        width: 1600,
        height: 1000,
        title: 'File:Glassjaw live at festival.jpg',
        source: 'commons',
      }, 'Glassjaw');
      const square = scoreWikimediaPhotoCandidate({
        width: 800,
        height: 800,
        title: 'File:Photo.jpg',
        source: 'commons',
      }, 'Glassjaw');
      expect(landscape).toBeGreaterThan(square);
    });

    it('fetches via origin=* direct CORS, deduplicates, uses exact thumburl, and caps at 5 candidates', async () => {
      const requestedUrls: string[] = [];
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        requestedUrls.push(url);
        if (url.includes('en.wikipedia.org')) {
          return {
            ok: true,
            json: async () => ({
              query: {
                pages: {
                  '1': {
                    title: 'Glassjaw',
                    pageimage: 'Glassjaw_live_2018.jpg',
                    thumbnail: { source: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/800px-Glassjaw_live_2018.jpg', width: 800, height: 500 },
                    original: { width: 1600, height: 1000 },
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
                '10': {
                  title: 'File:Glassjaw_live_2018.jpg',
                  imageinfo: [{
                    thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/800px-Glassjaw_live_2018.jpg',
                    url: 'https://upload.wikimedia.org/wikipedia/commons/a/Glassjaw_live_2018.jpg',
                    width: 1600,
                    height: 1000,
                    mime: 'image/jpeg',
                    extmetadata: {
                      Artist: { value: '<a>Jane Doe</a>' },
                      LicenseShortName: { value: 'CC BY-SA 4.0' },
                    },
                  }],
                },
                '11': {
                  title: 'File:Glassjaw_logo.svg',
                  imageinfo: [{
                    thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/logo.svg',
                    width: 1000,
                    height: 600,
                    mime: 'image/svg+xml',
                  }],
                },
                '12': {
                  title: 'File:Glassjaw_stage_1.jpg',
                  imageinfo: [{
                    thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/b/800px-stage1.jpg',
                    width: 1500,
                    height: 1000,
                    mime: 'image/jpeg',
                  }],
                },
                '13': {
                  title: 'File:Glassjaw_concert_2.jpg',
                  imageinfo: [{
                    thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/c/800px-stage2.jpg',
                    width: 1600,
                    height: 1000,
                    mime: 'image/jpeg',
                  }],
                },
                '14': {
                  title: 'File:Glassjaw_tour_3.jpg',
                  imageinfo: [{
                    thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/d/800px-stage3.jpg',
                    width: 1600,
                    height: 1000,
                    mime: 'image/jpeg',
                  }],
                },
                '15': {
                  title: 'File:Glassjaw_band_4.jpg',
                  imageinfo: [{
                    thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/e/800px-stage4.jpg',
                    width: 1600,
                    height: 1000,
                    mime: 'image/jpeg',
                  }],
                },
                '16': {
                  title: 'File:Glassjaw_guitar_5.jpg',
                  imageinfo: [{
                    thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/f/800px-stage5.jpg',
                    width: 1600,
                    height: 1000,
                    mime: 'image/jpeg',
                  }],
                },
              },
            },
          }),
        } as any;
      });

      const results = await searchWikimediaEditorialPhotos('Glassjaw', 'Post-Hardcore');
      expect(requestedUrls.length).toBe(2);
      expect(requestedUrls.every((u) => u.includes('origin=*'))).toBe(true);
      expect(requestedUrls[0]).toContain('pilicense=free');
      expect(requestedUrls[1]).toContain('iiurlwidth=800');
      expect(results.length).toBe(5);
      expect(results.every((r) => r.thumbUrl.includes('800px-'))).toBe(true);
      expect(results.every((r) => !r.thumbUrl.includes('logo'))).toBe(true);
      // Deduped Glassjaw_live_2018.jpg appears only once
      expect(results.filter((r) => r.thumbUrl.includes('Glassjaw_live_2018')).length).toBe(1);
    });

    it('parenthesizes Stage 2 OR fallback and strictly rejects unrelated Commons photos for unindexed bands', async () => {
      const requestedUrls: string[] = [];
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        requestedUrls.push(url);
        if (url.includes('en.wikipedia.org')) {
          return {
            ok: true,
            json: async () => ({ query: { pages: {} } }),
          } as any;
        }
        return {
          ok: true,
          json: async () => ({
            query: {
              pages: {
                '99': {
                  title: 'File:University_Marching_Band_Halftime_2022.jpg',
                  imageinfo: [{
                    thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/m/800px-marching.jpg',
                    width: 1600,
                    height: 1000,
                    mime: 'image/jpeg',
                    extmetadata: {
                      ImageDescription: { value: 'A marching band performing at halftime.' },
                    },
                  }],
                },
              },
            },
          }),
        } as any;
      });

      const results = await searchWikimediaEditorialPhotos('SPACED', 'Hardcore Punk');
      expect(results).toEqual([]);
      const decodedUrls = requestedUrls.map((u) => decodeURIComponent(u));
      expect(decodedUrls.some((u) => u.includes('"SPACED" (live OR concert OR band)'))).toBe(true);
      expect(doesCommonsCandidateMatchArtist({
        title: 'File:University_Marching_Band_Halftime_2022.jpg',
        description: 'A marching band performing at halftime.',
      }, 'SPACED')).toBe(false);
      expect(doesCommonsCandidateMatchArtist({
        title: 'File:Spaced_live_Buffalo_2024.jpg',
        description: 'Hardcore band performing live.',
      }, 'SPACED')).toBe(true);
    });

    it('enforces subject-level title/category matching, handles collapsed filenames and internal apostrophes, and rejects passing-mention prose', async () => {
      // Rejects Lady Gaga description-only mention
      expect(doesCommonsCandidateMatchArtist({
        title: 'File:Lady_Gaga_live_Sydney.jpg',
        categories: 'Lady Gaga|Concerts in Sydney',
        description: 'She has been influenced by Madonna, David Bowie, Judy Garland, Grace Jones.',
      }, 'Grace Jones')).toBe(false);

      // Rejects Sky Ferreira curated-event subcategory and description
      expect(doesCommonsCandidateMatchArtist({
        title: 'File:SkyFerrSthBnk160622-12.jpg',
        categories: "Sky Ferreira|Grace Jones' Meltdown",
        description: "Part of Grace Jones' Meltdown at Southbank Centre.",
      }, 'Grace Jones')).toBe(false);

      // Rejects trailing possessive inside title too
      expect(doesCommonsCandidateMatchArtist({
        title: "File:Sky_Ferreira_Grace_Jones'_Meltdown.jpg",
        categories: 'Sky Ferreira',
        description: 'Live at Southbank.',
      }, 'Grace Jones')).toBe(false);

      // Rejects passing-mention prose even when a subject category matches
      expect(doesCommonsCandidateMatchArtist({
        title: 'File:Opening_act_live_2024.jpg',
        categories: 'Grace Jones',
        description: 'Opening for Grace Jones on tour.',
      }, 'Grace Jones')).toBe(false);

      // Accepts collapsed CamelCase multi-word title and clean subject categories
      expect(doesCommonsCandidateMatchArtist({
        title: 'File:GraceJonesCPBowl260724-27.jpg',
        categories: 'Grace Jones in 2024|Concerts at Crystal Palace Bowl',
        description: 'Live performance in London.',
      }, 'Grace Jones')).toBe(true);

      expect(doesCommonsCandidateMatchArtist({
        title: 'File:Bob_Marley_Crystal_Palace_Bowl_1980.jpg',
        categories: 'Bob Marley',
        description: 'Crystal Palace Bowl.',
      }, 'Bob Marley')).toBe(true);

      expect(doesCommonsCandidateMatchArtist({
        title: 'File:Tuff_Gong_stage_1980.jpg',
        categories: 'Bob Marley|Concerts in London',
        description: 'Live at Crystal Palace Bowl.',
      }, 'Bob Marley')).toBe(true);

      expect(doesCommonsCandidateMatchArtist({
        title: 'File:BurningSpearLive2023.jpg',
        categories: 'Burning Spear',
        description: 'Performing live.',
      }, 'Burning Spear')).toBe(true);

      expect(doesCommonsCandidateMatchArtist({
        title: 'File:Fela_Kuti_1978.jpg',
        categories: 'Fela Kuti',
        description: 'Live in Lagos.',
      }, 'Fela Kuti')).toBe(true);

      // Internal-apostrophe artist sanity checks
      expect(doesCommonsCandidateMatchArtist({
        title: 'File:JanesAddiction2012.jpg',
        categories: "Jane's Addiction in 2012",
        description: 'Live on stage.',
      }, "Jane's Addiction")).toBe(true);

      expect(doesCommonsCandidateMatchArtist({
        title: 'File:Live_stage_2010.jpg',
        categories: "Jane's Addiction in 2010",
        description: 'Performing live at festival.',
      }, "Jane's Addiction")).toBe(true);

      expect(doesCommonsCandidateMatchArtist({
        title: "File:Destiny's_Child_live.jpg",
        categories: "Destiny's Child",
        description: 'Live.',
      }, "Destiny's Child")).toBe(true);

      expect(doesCommonsCandidateMatchArtist({
        title: "File:The_B-52's_live_2019.jpg",
        categories: "The B-52's",
        description: 'Live concert.',
      }, "B-52's")).toBe(true);

      // Trailing possessive after an internal-apostrophe artist is still rejected
      expect(doesCommonsCandidateMatchArtist({
        title: 'File:Other_Band_2015.jpg',
        categories: "Jane's Addiction's Festival",
        description: 'Festival opener.',
      }, "Jane's Addiction")).toBe(false);

      // End-to-end Quick Search ranking for Grace Jones
      const requestedUrls: string[] = [];
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        requestedUrls.push(url);
        if (url.includes('en.wikipedia.org')) {
          return {
            ok: true,
            json: async () => ({
              query: {
                pages: {
                  '1': {
                    title: "Grace Jones' Meltdown",
                    pageimage: 'SkyFerr.jpg',
                    thumbnail: { source: 'https://upload.wikimedia.org/wikipedia/commons/thumb/s/800px-SkyFerr.jpg', width: 800, height: 500 },
                    original: { width: 1600, height: 1000 },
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
                '10': {
                  title: 'File:Lady_Gaga_live_Sydney.jpg',
                  imageinfo: [{
                    thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/l/800px-Lady_Gaga.jpg',
                    width: 1600,
                    height: 1000,
                    mime: 'image/jpeg',
                    extmetadata: {
                      Artist: { value: 'Eva Rinaldi' },
                      LicenseShortName: { value: 'CC BY-SA 2.0' },
                      Categories: { value: 'Lady Gaga|Concerts' },
                      ImageDescription: { value: 'She has been influenced by Madonna, David Bowie, Judy Garland, Grace Jones.' },
                    },
                  }],
                },
                '11': {
                  title: 'File:SkyFerrSthBnk160622-12.jpg',
                  imageinfo: [{
                    thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/s/800px-SkyFerr.jpg',
                    width: 1600,
                    height: 1000,
                    mime: 'image/jpeg',
                    extmetadata: {
                      Artist: { value: 'Raph_PH' },
                      LicenseShortName: { value: 'CC BY 2.0' },
                      Categories: { value: "Sky Ferreira|Grace Jones' Meltdown" },
                      ImageDescription: { value: "Part of Grace Jones' Meltdown" },
                    },
                  }],
                },
                '12': {
                  title: 'File:GraceJonesCPBowl260724-27.jpg',
                  imageinfo: [{
                    thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/g/800px-GraceJonesCPBowl260724-27.jpg',
                    width: 1600,
                    height: 1000,
                    mime: 'image/jpeg',
                    extmetadata: {
                      Artist: { value: 'Raph_PH' },
                      LicenseShortName: { value: 'CC BY 2.0' },
                      Categories: { value: 'Grace Jones in 2024|Concerts' },
                      ImageDescription: { value: 'Grace Jones live at Crystal Palace Bowl.' },
                    },
                  }],
                },
              },
            },
          }),
        } as any;
      });

      const gjResults = await searchWikimediaEditorialPhotos('Grace Jones', 'Post-Disco');
      const decoded = requestedUrls.map((u) => decodeURIComponent(u));
      expect(decoded[0]).toContain('Grace Jones Post-Disco');
      expect(decoded[1]).toContain('intitle:"Grace Jones"');
      expect(decoded[1]).toContain('intitle:GraceJones');
      expect(decoded[1]).not.toContain('incategory:');
      expect(decoded[1]).not.toContain('GraceJones*');
      expect(gjResults.length).toBe(1);
      expect(gjResults[0].thumbUrl).toContain('GraceJonesCPBowl260724-27.jpg');
    });

    it('omits Wikimedia section silently on zero hits and toggles fallback CTA between More and Search on Google Images', async () => {
      const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
      vi.spyOn(globalThis, 'fetch').mockResolvedValue({
        ok: true,
        json: async () => ({ query: { pages: {} } }),
      } as any);

      render(
        <DetailsPanel
          {...makeBaseDetailsPanelProps({
            isMagazineViewOpen: true,
            onUpdateZineImages: vi.fn(),
          })}
        />
      );

      fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
      fireEvent.click(screen.getByTestId('zine-chip-search-scene-1-0-glassjaw-us'));

      await waitFor(() => {
        expect(screen.queryByTestId('zine-wikimedia-loading-scene-1-0')).not.toBeInTheDocument();
      });
      expect(screen.queryByTestId('zine-wikimedia-picker-scene-1-0')).not.toBeInTheDocument();
      expect(screen.queryByText(/No free Wikimedia photos found/i)).not.toBeInTheDocument();
      expect(screen.getByTestId('zine-google-images-fallback-scene-1-0')).toHaveTextContent('Search on Google Images');
      openSpy.mockRestore();
    });

    it('supports 1-tap inline thumbnail insertion, hides broken thumbnails, and preserves Google Images fallback', async () => {
      const onUpdateZineImages = vi.fn();
      const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('en.wikipedia.org')) {
          return { ok: true, json: async () => ({ query: { pages: {} } }) } as any;
        }
        return {
          ok: true,
          json: async () => ({
            query: {
              pages: {
                '1': {
                  title: 'File:Glassjaw_live_good.jpg',
                  imageinfo: [{
                    thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/g/800px-good.jpg',
                    width: 1600,
                    height: 1000,
                    mime: 'image/jpeg',
                    extmetadata: { LicenseShortName: { value: 'CC BY 4.0' } },
                  }],
                },
                '2': {
                  title: 'File:Glassjaw_live_broken.jpg',
                  imageinfo: [{
                    thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/b/800px-broken.jpg',
                    width: 1600,
                    height: 1000,
                    mime: 'image/jpeg',
                  }],
                },
              },
            },
          }),
        } as any;
      });

      render(
        <DetailsPanel
          {...makeBaseDetailsPanelProps({
            isMagazineViewOpen: true,
            onUpdateZineImages,
          })}
        />
      );

      fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
      fireEvent.click(screen.getByTestId('zine-chip-search-scene-1-0-glassjaw-us'));
      expect(openSpy).not.toHaveBeenCalled();

      const firstOption = await screen.findByTestId('zine-wikimedia-option-scene-1-0-0');
      const secondOption = screen.getByTestId('zine-wikimedia-option-scene-1-0-1');

      // Broken thumbnail hides cleanly on error
      const secondImg = secondOption.querySelector('img') as HTMLImageElement;
      fireEvent.error(secondImg);
      await waitFor(() => {
        expect(screen.queryByTestId('zine-wikimedia-option-scene-1-0-1')).not.toBeInTheDocument();
      });

      // Fallback button opens Google Images udm=2
      fireEvent.click(screen.getByTestId('zine-google-images-fallback-scene-1-0'));
      expect(openSpy).toHaveBeenCalledWith(
        expect.stringContaining('https://www.google.com/search?udm=2&q=Glassjaw%20band%20Post-Hardcore'),
        '_blank',
        'noopener,noreferrer'
      );

      // 1-tap thumbnail inserts exact thumburl + clean artist caption + separate sanitized CC credit into Tier 3 Zine images
      fireEvent.click(firstOption);
      expect(onUpdateZineImages).toHaveBeenCalledWith('scene-1', 0, {
        url: expect.stringContaining('https://upload.wikimedia.org/wikipedia/commons/thumb/'),
        caption: 'Glassjaw',
        credit: 'CC BY 4.0',
      });
    });
  });

  describe('Feature 2: Artist & Record Label Quick-Search Chips (Genres Excluded)', () => {
    it('emits label chips with entityType label and record label query while excluding genres', () => {
      const md = 'Beats from **Stones Throw**, **powerviolence**, and **J Dilla**.';
      const nodes: Node[] = [
        { id: 'j-dilla-us', canonicalId: 'j-dilla-us', label: 'J Dilla', type: 'artist', group: 1 },
        { id: 'stones-throw', canonicalId: 'stones-throw', label: 'Stones Throw', type: 'label', group: 2 },
        { id: 'powerviolence', canonicalId: 'powerviolence', label: 'Powerviolence', type: 'genre', group: 3 },
      ];
      const cache = new Map<string, NodeDetails>([
        ['j-dilla-us', {
          summary: 'Detroit producer.',
          imageUrl: 'https://is1-ssl.mzstatic.com/dilla.jpg',
          details: { artist: 'J Dilla', genre: 'Instrumental Hip Hop', style: 'Boom Bap' },
          links: [],
        }],
        ['stones-throw', {
          summary: 'Independent record label.',
          imageUrl: null as any,
          details: { artist: 'Stones Throw', genre: 'Instrumental Hip Hop' },
          links: [],
        }],
      ]);

      const chips = extractBlockArtistChips(md, nodes, cache);
      expect(chips.map((c) => ({ name: c.name, entityType: c.entityType }))).toEqual([
        { name: 'Stones Throw', entityType: 'label' },
        { name: 'J Dilla', entityType: 'artist' },
      ]);
      expect(buildGoogleImagesSearchUrl(chips[0].name, chips[0].genre, chips[0].entityType)).toBe(
        'https://www.google.com/search?udm=2&q=Stones%20Throw%20record%20label%20Instrumental%20Hip%20Hop'
      );
      expect(buildGoogleImagesSearchUrl(chips[1].name, chips[1].genre, chips[1].entityType)).toBe(
        'https://www.google.com/search?udm=2&q=J%20Dilla%20band%20Instrumental%20Hip%20Hop'
      );
    });

    it('matches label suffix variants via normalizeLabelId and skips Wikimedia silently when clicking a label chip', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
      const md = 'Released by **Stones Throw Records** and performed by **Glassjaw**.';
      const mixedNodes: Node[] = [
        { id: 'glassjaw-us', canonicalId: 'glassjaw-us', label: 'Glassjaw', type: 'artist', group: 1 },
        { id: 'stones-throw', canonicalId: 'stones-throw', label: 'Stones Throw', type: 'label', group: 2 },
      ];
      const cache = new Map<string, NodeDetails>([
        ['glassjaw-us', {
          summary: 'Post-hardcore band.',
          imageUrl: 'https://is1-ssl.mzstatic.com/gj.jpg',
          details: { artist: 'Glassjaw', genre: 'Post-Hardcore', style: 'Melodic Post-Hardcore' },
          links: [],
        }],
        ['stones-throw', {
          summary: 'LA record label.',
          imageUrl: null as any,
          details: { artist: 'Stones Throw', genre: 'Instrumental Hip Hop' },
          links: [],
        }],
      ]);

      const chips = extractBlockArtistChips(md, mixedNodes, cache);
      expect(chips.map((c) => ({ name: c.name, entityType: c.entityType }))).toEqual([
        { name: 'Stones Throw', entityType: 'label' },
        { name: 'Glassjaw', entityType: 'artist' },
      ]);

      render(
        <DetailsPanel
          {...makeBaseDetailsPanelProps({
            isMagazineViewOpen: true,
            onUpdateZineImages: vi.fn(),
          })}
        />
      );

      fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
      fireEvent.click(screen.getByTestId('zine-chip-search-scene-1-0-stones-throw'));
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(screen.queryByTestId('zine-wikimedia-picker-scene-1-0')).not.toBeInTheDocument();

      const fallbackBtn = screen.getByTestId('zine-google-images-fallback-scene-1-0');
      expect(fallbackBtn).toHaveTextContent('Search on Google Images');
      fireEvent.click(fallbackBtn);
      expect(openSpy).toHaveBeenCalledWith(
        'https://www.google.com/search?udm=2&q=Stones%20Throw%20record%20label%20Instrumental%20Hip%20Hop',
        '_blank',
        'noopener,noreferrer'
      );
      openSpy.mockRestore();
    });
  });

  describe('Feature 3: Deep Cut 1-Tap Album Artwork Switcher & Audio Preview Sync', () => {
    it('returns [] immediately when itunesArtistId is missing', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      const res = await fetchVerifiedArtistAlbumsForArtworkSwitcher({
        itunesArtistId: null,
        discography: [{ albumName: 'Test Album', itunesCollectionId: 123 }],
      });
      expect(res).toEqual([]);
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('filters strictly by itunesArtistId, upgrades artwork to 300/600, filters pre-formation conflation, and ranks studio albums cleanly', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue({
        ok: true,
        json: async () => ({
          results: [
            {
              wrapperType: 'collection',
              artistId: 505050,
              collectionId: 1001,
              collectionName: 'Everything You Ever Wanted to Know About Silence',
              artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/eye/100x100bb.jpg',
              releaseDate: '2000-05-09T07:00:00Z',
              trackCount: 13,
            },
            {
              wrapperType: 'collection',
              artistId: 505050,
              collectionId: 1002,
              collectionName: 'Worship and Tribute',
              artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/worship/100x100bb.jpg',
              releaseDate: '2002-07-09T07:00:00Z',
              trackCount: 11,
            },
            {
              wrapperType: 'collection',
              artistId: 505050,
              collectionId: 10029,
              collectionName: 'Worship and Tribute (Deluxe Edition)',
              artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/worship-dlx/100x100bb.jpg',
              releaseDate: '2002-07-09T07:00:00Z',
              trackCount: 10,
            },
            {
              wrapperType: 'collection',
              artistId: 999999,
              collectionId: 8888,
              collectionName: 'Wrong Homonym Band Album',
              artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/wrong/100x100bb.jpg',
              releaseDate: '2015-01-01T07:00:00Z',
              trackCount: 12,
            },
            {
              wrapperType: 'collection',
              artistId: 505050,
              collectionId: 7777,
              collectionName: 'Pre-Formation Mismatch',
              artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/old/100x100bb.jpg',
              releaseDate: '1980-01-01T07:00:00Z',
              trackCount: 10,
            },
          ],
        }),
      } as any);

      const covers = await fetchVerifiedArtistAlbumsForArtworkSwitcher({
        itunesArtistId: 505050,
        founded: '1993',
        currentCollectionId: 1001,
        discography: [
          { albumName: 'Everything You Ever Wanted to Know About Silence', itunesCollectionId: 1001, isEssential: true },
          { albumName: 'Worship and Tribute', itunesCollectionId: 1002, isEssential: true },
        ],
      });

      expect(covers.map((c) => c.collectionId)).toEqual([1001, 1002]);
      expect(covers[1].artworkUrl300).toContain('300x300bb');
      expect(covers[1].artworkUrl600).toContain('600x600bb');
    });

    it('updates all artist alias keys without touching label entries and supports Reset to default', () => {
      const initialCache = new Map<string, NodeDetails>([
        ['glassjaw-us', {
          summary: 'Band bio',
          imageUrl: 'https://is1-ssl.mzstatic.com/eye/600x600bb.jpg',
          heroItunesCollectionId: 1001,
          itunesArtistId: 505050,
          previewUrl: 'https://audio-ssl.itunes.apple.com/old.m4a',
          previewTrackName: 'Old Track',
          previewCollectionId: 1001,
          details: { artist: 'Glassjaw', style: 'Melodic Post-Hardcore' },
          links: [],
        }],
        ['glassjaw', {
          summary: 'Band bio alias',
          imageUrl: 'https://is1-ssl.mzstatic.com/eye/600x600bb.jpg',
          heroItunesCollectionId: 1001,
          itunesArtistId: 505050,
          details: { artist: 'Glassjaw', style: 'Melodic Post-Hardcore' },
          links: [],
        }],
        ['glassjaw-label', {
          summary: 'Hypothetical label',
          imageUrl: null as any,
          details: { artist: 'Glassjaw' },
          links: [],
        }],
      ]);

      const swapped = applyArtistArtworkSwapToDetailsCache(
        initialCache,
        'scene-1::glassjaw-us',
        'glassjaw-us',
        { imageUrl: 'https://is1-ssl.mzstatic.com/worship/600x600bb.jpg', heroItunesCollectionId: 1002 },
        [
          { id: 'scene-1::glassjaw-us', canonicalId: 'glassjaw-us', type: 'artist' },
          { id: 'scene-1::glassjaw-label', canonicalId: 'glassjaw-label', type: 'label' },
        ]
      );
      expect(swapped.updated).toBe(true);
      expect(swapped.nextCache.get('glassjaw-us')?.imageUrl).toBe('https://is1-ssl.mzstatic.com/worship/600x600bb.jpg');
      expect(swapped.nextCache.get('glassjaw-us')?.heroItunesCollectionId).toBe(1002);
      expect(swapped.nextCache.get('glassjaw-us')?.previewUrl).toBeNull();
      expect(swapped.nextCache.get('glassjaw-us')?.defaultImageUrl).toBe('https://is1-ssl.mzstatic.com/eye/600x600bb.jpg');
      expect(swapped.nextCache.get('glassjaw')?.heroItunesCollectionId).toBe(1002);
      expect(swapped.nextCache.get('glassjaw-label')?.imageUrl).toBeNull();

      const reset = applyArtistArtworkSwapToDetailsCache(
        swapped.nextCache,
        'glassjaw-us',
        'glassjaw-us',
        null
      );
      expect(reset.updated).toBe(true);
      expect(reset.nextCache.get('glassjaw-us')?.imageUrl).toBe('https://is1-ssl.mzstatic.com/eye/600x600bb.jpg');
      expect(reset.nextCache.get('glassjaw-us')?.heroItunesCollectionId).toBe(1001);
      expect(reset.nextCache.get('glassjaw-us')?.defaultImageUrl).toBeUndefined();
    });

    it('sorts verified album covers strictly chronologically ascending (oldest first) regardless of discography or active status', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue({
        ok: true,
        json: async () => ({
          results: [
            {
              wrapperType: 'collection',
              artistId: 707070,
              collectionId: 2025,
              collectionName: '2025 Album',
              artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/a2025/100x100bb.jpg',
              releaseDate: '2025-03-01T07:00:00Z',
              trackCount: 10,
            },
            {
              wrapperType: 'collection',
              artistId: 707070,
              collectionId: 2021,
              collectionName: '2021 Debut EP',
              artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/a2021/100x100bb.jpg',
              releaseDate: '2021-05-01T07:00:00Z',
              trackCount: 6,
            },
            {
              wrapperType: 'collection',
              artistId: 707070,
              collectionId: 2026,
              collectionName: '2026 LP',
              artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/a2026/100x100bb.jpg',
              releaseDate: '2026-01-15T07:00:00Z',
              trackCount: 11,
            },
            {
              wrapperType: 'collection',
              artistId: 707070,
              collectionId: 2024,
              collectionName: '2024 Full Length',
              artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/a2024/100x100bb.jpg',
              releaseDate: '2024-04-12T07:00:00Z',
              trackCount: 12,
            },
            {
              wrapperType: 'collection',
              artistId: 707070,
              collectionId: 2022,
              collectionName: '2022 LP',
              artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/a2022/100x100bb.jpg',
              releaseDate: '2022-09-09T07:00:00Z',
              trackCount: 10,
            },
          ],
        }),
      } as any);

      const covers = await fetchVerifiedArtistAlbumsForArtworkSwitcher({
        itunesArtistId: 707070,
        founded: '2020',
        currentCollectionId: 2025,
        discography: [
          { albumName: '2025 Album', itunesCollectionId: 2025, isEssential: true },
          { albumName: '2024 Full Length', itunesCollectionId: 2024 },
        ],
      });

      expect(covers.map((c) => c.releaseYear)).toEqual(['2021', '2022', '2024', '2025', '2026']);
    });

    it('renders swap button for owners on Deep Cuts AND Zine View (Reading and Edit Modes), hides on guests/labels, and calls onSwapArtistArtwork + stops audio', async () => {
      const onSwapArtistArtwork = vi.fn();
      const stopSpy = vi.spyOn(audioController, 'stop');
      vi.spyOn(audioController, 'getCurrentTrackId').mockReturnValue('glassjaw-us');
      vi.spyOn(globalThis, 'fetch').mockResolvedValue({
        ok: true,
        json: async () => ({
          results: [
            {
              wrapperType: 'collection',
              artistId: 505050,
              collectionId: 1001,
              collectionName: 'Everything You Ever Wanted to Know About Silence',
              artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/eye/100x100bb.jpg',
              releaseDate: '2000-05-09T07:00:00Z',
              trackCount: 13,
            },
            {
              wrapperType: 'collection',
              artistId: 505050,
              collectionId: 1002,
              collectionName: 'Worship and Tribute',
              artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/worship/100x100bb.jpg',
              releaseDate: '2002-07-09T07:00:00Z',
              trackCount: 11,
            },
          ],
        }),
      } as any);

      // 1. Owner in Deep Cuts panel: button visible with print:hidden and z-40
      const { rerender } = render(
        <DetailsPanel
          {...makeBaseDetailsPanelProps({
            onSwapArtistArtwork,
          })}
        />
      );
      const swapBtn = screen.getByTestId('artist-artwork-swap-btn');
      expect(swapBtn).toHaveClass('print:hidden', 'z-40');

      fireEvent.click(swapBtn);
      const coverOption = await screen.findByTestId('artwork-switcher-option-1002');
      fireEvent.click(coverOption);
      expect(stopSpy).toHaveBeenCalled();
      expect(onSwapArtistArtwork).toHaveBeenCalledWith('glassjaw-us', 'glassjaw-us', {
        imageUrl: 'https://is1-ssl.mzstatic.com/image/thumb/worship/600x600bb.jpg',
        heroItunesCollectionId: 1002,
      });

      // 2. Guest view: hidden
      rerender(
        <DetailsPanel
          {...makeBaseDetailsPanelProps({
            isGuest: true,
            onSwapArtistArtwork,
          })}
        />
      );
      expect(screen.queryByTestId('artist-artwork-swap-btn')).not.toBeInTheDocument();

      // 3. Zine Reading Mode AND Edit Mode: visible to owners in both modes
      rerender(
        <DetailsPanel
          {...makeBaseDetailsPanelProps({
            isMagazineViewOpen: true,
            isGuest: false,
            onUpdateZineImages: vi.fn(),
            onSwapArtistArtwork,
          })}
        />
      );
      expect(screen.getByTestId('artist-artwork-swap-btn')).toBeInTheDocument();
      fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
      expect(screen.getByTestId('artist-artwork-swap-btn')).toBeInTheDocument();
    });

    it('documents Zine Photo Picker and Album Cover Switcher in DesignSystem with print safety and zero em-dashes', () => {
      const dsSrc = fs.readFileSync(path.resolve(__dirname, '../components/DesignSystem.tsx'), 'utf8');
      expect(dsSrc).toContain("id: 'zine-photo-picker'");
      expect(dsSrc).toContain("id: 'album-cover-switcher'");
      expect(dsSrc).toContain('<section id="zine-photo-picker"');
      expect(dsSrc).toContain('<section id="album-cover-switcher"');
      const photoStart = dsSrc.indexOf('<section id="zine-photo-picker"');
      const archiveStart = dsSrc.indexOf('<section id="advertisement"');
      const slice = dsSrc.slice(photoStart, archiveStart);
      expect(slice).toContain('print-preserve-surface');
      expect(slice).toContain('zcene-print-keep');
      expect(slice).not.toContain('\u2014');
    });

    it('standardizes Option A hero artwork frame, micro-bleed hover, unified radial halo, and z-[25] inset glass bezel across Deep Cuts, Zine Reading, and Zine Edit', () => {
      const onSwapArtistArtwork = vi.fn();
      const assertArtworkStack = (modeLabel: string) => {
        const wrapper = screen.getByTestId('artist-artwork-wrapper');
        expect(wrapper.className, modeLabel).toContain('group/artwork');

        const halo = screen.getByTestId('artist-artwork-halo');
        expect(halo.className, modeLabel).toContain('print:hidden');
        expect(halo.className, modeLabel).toContain('rounded-full');
        expect(halo.className, modeLabel).toContain('opacity-30');
        expect(halo.className, modeLabel).toContain('group-hover/artwork:opacity-55');
        expect(halo.className, modeLabel).toContain('group-hover/artwork:scale-105');
        expect(halo.className, modeLabel).toContain('transition-[opacity,transform,scale]');
        expect(halo.getAttribute('style') || '', modeLabel).toContain('radial-gradient(circle at center, var(--scene-accent, transparent) 0%, transparent 72%)');

        const frame = screen.getByTestId('artist-artwork-frame');
        expect(frame.className, modeLabel).toContain('rounded-xl');
        expect(frame.className, modeLabel).toContain('bg-zinc-950');
        expect(frame.className, modeLabel).toContain('isolate');
        expect(frame.className, modeLabel).not.toContain('ring-inset');
        expect(frame.className, modeLabel).not.toContain('rounded-lg');

        const artworkImg = frame.querySelector('img[alt="Glassjaw"]') as HTMLImageElement;
        expect(artworkImg, modeLabel).not.toBeNull();
        expect(artworkImg.className, modeLabel).toContain('scale-[1.07]');
        expect(artworkImg.className, modeLabel).toContain('group-hover/artwork:scale-[1.10]');
        expect(artworkImg.className, modeLabel).toContain('transition-[opacity,transform,scale]');
        expect(artworkImg.className, modeLabel).toContain('duration-300');
        expect(artworkImg.className, modeLabel).not.toContain('rounded-[inherit]');
        expect(artworkImg.className, modeLabel).not.toContain('scale-105');
        expect(artworkImg.className, modeLabel).not.toContain('scale-[1.03]');
        expect(artworkImg.className, modeLabel).not.toContain('group-hover:scale-100');

        const bezel = screen.getByTestId('artist-artwork-bezel');
        expect(bezel.className, modeLabel).toContain('z-[25]');
        expect(bezel.className, modeLabel).toContain('pointer-events-none');
        expect(bezel.className, modeLabel).toContain('rounded-[inherit]');
        expect(bezel.className, modeLabel).toContain('ring-1');
        expect(bezel.className, modeLabel).toContain('ring-inset');
        expect(bezel.className, modeLabel).toContain('ring-black/60');
        expect(bezel.className, modeLabel).toContain('group-hover/artwork:ring-white/25');
        expect(bezel.className, modeLabel).toContain('print:ring-zinc-300');

        const swapBtn = screen.getByTestId('artist-artwork-swap-btn');
        expect(swapBtn.className, modeLabel).toContain('z-40');
        expect(swapBtn.className, modeLabel).toContain('rounded-md');
        expect(swapBtn.className, modeLabel).toContain('md:group-hover/artwork:opacity-100');
        expect(swapBtn.className, modeLabel).toContain('print:hidden');
      };

      const { rerender } = render(
        <DetailsPanel
          {...makeBaseDetailsPanelProps({
            onSwapArtistArtwork,
          })}
        />
      );
      assertArtworkStack('deep-cuts');

      rerender(
        <DetailsPanel
          {...makeBaseDetailsPanelProps({
            isMagazineViewOpen: true,
            isGuest: false,
            onUpdateZineImages: vi.fn(),
            onSwapArtistArtwork,
          })}
        />
      );
      assertArtworkStack('zine-reading');

      fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
      assertArtworkStack('zine-edit');
    });

    it('harmonizes AudioPreviewPlayer play disc hover, MusicGraph snippet z-[25] bezels, and DesignSystem artwork frame specs', () => {
      const audioSrc = fs.readFileSync(path.resolve(__dirname, '../components/AudioPreviewPlayer.tsx'), 'utf8');
      expect(audioSrc).toContain('group-hover/artwork:scale-105');

      const graphSrc = fs.readFileSync(path.resolve(__dirname, '../components/MusicGraph.tsx'), 'utf8');
      const snippetMatches = graphSrc.match(/data-testid="snippet-artist-thumbnail"[\s\S]{0,1500}?ring-white\/12/g) || [];
      expect(snippetMatches.length).toBe(2);
      for (const snippet of snippetMatches) {
        expect(snippet).toContain('relative isolate w-11 h-11 rounded-lg');
        expect(snippet).toContain('scale-[1.05]');
        expect(snippet).toContain('z-[25] rounded-[inherit] ring-1 ring-inset ring-white/12');
      }

      const dsSrc = fs.readFileSync(path.resolve(__dirname, '../components/DesignSystem.tsx'), 'utf8');
      expect(dsSrc).toContain('Album Artwork Frame &amp; Contextual Hover Effect');
      const sectionStart = dsSrc.indexOf('Album Artwork Frame &amp; Contextual Hover Effect');
      const sectionEnd = dsSrc.indexOf('Connections Feature Visual', sectionStart);
      const sectionSlice = dsSrc.slice(sectionStart, sectionEnd);
      expect(sectionSlice).toContain('ds-artwork-specimen-${specimen.id}');
      expect(sectionSlice).toContain("id: 'bright'");
      expect(sectionSlice).toContain("id: 'muted'");
      expect(sectionSlice).toContain('print-preserve-surface');
      expect(sectionSlice).toContain('zcene-print-keep');
      expect(sectionSlice).toContain('rounded-xl');
      expect(sectionSlice).toContain('rounded-md');
      expect(sectionSlice).toContain('z-[25]');
      expect(sectionSlice).not.toMatch(/https?:\/\//);
      expect(sectionSlice).not.toContain('\u2014');

      const switcherStart = dsSrc.indexOf('<section id="album-cover-switcher"');
      const switcherEnd = dsSrc.indexOf('<section id="advertisement"', switcherStart);
      const switcherSlice = dsSrc.slice(switcherStart, switcherEnd);
      expect(switcherSlice).toContain('rounded-xl overflow-hidden');
      expect(switcherSlice).toContain('rounded-md');
      expect(switcherSlice).toContain('z-[25] rounded-[inherit] ring-1 ring-inset ring-white/12');
      expect(switcherSlice).not.toContain('\u2014');
    });

    it('preserves compacted detailsCache inside handleSaveToDashboard for /z/:id clone parity', () => {
      const appSource = fs.readFileSync(path.resolve(__dirname, '../App.tsx'), 'utf8');
      const startIdx = appSource.indexOf('const handleSaveToDashboard = useCallback');
      const endIdx = appSource.indexOf('const handleDashboardRestartWalkthrough = useCallback');
      const slice = appSource.slice(startIdx, endIdx);
      expect(slice.length).toBeGreaterThan(100);
      expect(slice).not.toContain('delete docPayload.detailsCache;');
    });
  });

  describe('Feature 4: Choose Cover Art Copy Simplification & Unified Visual Selected Works', () => {
    it('renders Choose Cover Art header without subtitle, keeps Reset to default, and uses provider-neutral empty state', async () => {
      const onResetToDefault = vi.fn();
      vi.spyOn(globalThis, 'fetch').mockResolvedValue({
        ok: true,
        json: async () => ({ results: [] }),
      } as any);

      const anchorEl = document.createElement('button');
      document.body.appendChild(anchorEl);
      const anchorRef = { current: anchorEl };

      try {
        render(
          <ArtworkSwitcherPopover
            anchorRef={anchorRef}
            isOpen={true}
            onClose={vi.fn()}
            artistName="Buggin"
            itunesArtistId={900001}
            canResetToDefault={true}
            onSelectCover={vi.fn()}
            onResetToDefault={onResetToDefault}
          />
        );

        const dialog = screen.getByRole('dialog', { name: 'Choose cover art' });
        expect(dialog).toBeInTheDocument();
        expect(screen.getByText('Choose Cover Art')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Close cover art picker' })).toBeInTheDocument();
        expect(screen.queryByText(/Updates cover art and 30s audio preview/i)).not.toBeInTheDocument();

        const emptyMsg = await screen.findByTestId('artwork-switcher-empty');
        expect(emptyMsg).toHaveTextContent('No alternate verified covers found.');
        expect(emptyMsg.textContent).not.toMatch(/Apple Music|iTunes|\u2014/i);

        const resetBtn = screen.getByTestId('artwork-switcher-reset-btn');
        expect(resetBtn).toHaveTextContent('Reset to default');
        fireEvent.click(resetBtn);
        expect(onResetToDefault).toHaveBeenCalledTimes(1);
      } finally {
        anchorEl.remove();
      }
    });

    it('uses Choose cover art ARIA and title on the Deep Cuts artwork swap trigger button', () => {
      render(
        <DetailsPanel
          {...makeBaseDetailsPanelProps({
            onSwapArtistArtwork: vi.fn(),
          })}
        />
      );
      const swapBtn = screen.getByTestId('artist-artwork-swap-btn');
      expect(swapBtn).toHaveAttribute('aria-label', 'Choose cover art');
      expect(swapBtn).toHaveAttribute('title', 'Choose cover art');
    });

    it('backfills Buggin EPs and explicit 3-track Demo while filtering 1-3 track singles and sorting oldest-first', () => {
      const merged = buildUnifiedDiscographyWithCatalog({
        artistName: 'Buggin',
        founded: '2019',
        discography: [
          { albumName: 'Buggin Out', releaseYear: '2020' },
          { albumName: 'Concrete Cowboys', releaseYear: '2023', isEssential: true },
        ],
        catalogEntries: [
          {
            normName: 'demo2019',
            rawName: 'Demo 2019',
            collectionId: 101,
            artworkUrl100: 'https://is1-ssl.mzstatic.com/buggin/demo/100x100bb.jpg',
            releaseDate: '2019-06-01T07:00:00Z',
            trackCount: 3,
          },
          {
            normName: 'bugginout',
            rawName: 'Buggin Out - EP',
            collectionId: 102,
            artworkUrl100: 'https://is1-ssl.mzstatic.com/buggin/out/100x100bb.jpg',
            releaseDate: '2020-04-01T07:00:00Z',
            trackCount: 5,
          },
          {
            normName: 'brainfreeze',
            rawName: 'Brainfreeze - EP',
            collectionId: 103,
            artworkUrl100: 'https://is1-ssl.mzstatic.com/buggin/brain/100x100bb.jpg',
            releaseDate: '2021-08-01T07:00:00Z',
            trackCount: 4,
          },
          {
            normName: 'attitude',
            rawName: 'Attitude - Single',
            collectionId: 104,
            artworkUrl100: 'https://is1-ssl.mzstatic.com/buggin/att/100x100bb.jpg',
            releaseDate: '2022-01-01T07:00:00Z',
            trackCount: 1,
          },
          {
            normName: 'notyours',
            rawName: 'Not Yours',
            collectionId: 105,
            artworkUrl100: 'https://is1-ssl.mzstatic.com/buggin/ny/100x100bb.jpg',
            releaseDate: '2022-05-01T07:00:00Z',
            trackCount: 2,
          },
          {
            normName: 'concretecowboys',
            rawName: 'Concrete Cowboys',
            collectionId: 106,
            artworkUrl100: 'https://is1-ssl.mzstatic.com/buggin/cc/100x100bb.jpg',
            releaseDate: '2023-06-02T07:00:00Z',
            trackCount: 12,
          },
        ],
      });

      expect(merged.map((m) => m.albumName)).toEqual([
        'Demo 2019',
        'Buggin Out',
        'Brainfreeze',
        'Concrete Cowboys',
      ]);
      expect(merged.every((m) => m.artworkUrl100?.includes('100x100bb'))).toBe(true);
      expect(merged[0].itunesCollectionId).toBe(101);
      expect(merged[3].isEssential).toBe(true);
      expect(merged[3].itunesCollectionId).toBe(106);
    });

    it('backfills SPACED No Escape (2026 LP) and early 4+ track EP while excluding 1-track singles', () => {
      const merged = buildUnifiedDiscographyWithCatalog({
        artistName: 'SPACED',
        founded: '2021',
        discography: [
          { albumName: 'Spaced Jams', releaseYear: '2022' },
          { albumName: 'This Is All We Ever Get', releaseYear: '2024', isEssential: true },
        ],
        catalogEntries: [
          {
            normName: 'landslide',
            rawName: 'Landslide - EP',
            collectionId: 201,
            artworkUrl100: 'https://is1-ssl.mzstatic.com/spaced/land/100x100bb.jpg',
            releaseDate: '2021-09-10T07:00:00Z',
            trackCount: 4,
          },
          {
            normName: 'spacedjams',
            rawName: 'Spaced Jams',
            collectionId: 202,
            artworkUrl100: 'https://is1-ssl.mzstatic.com/spaced/jams/100x100bb.jpg',
            releaseDate: '2022-03-04T07:00:00Z',
            trackCount: 6,
          },
          {
            normName: 'boomerang',
            rawName: 'Boomerang - Single',
            collectionId: 203,
            artworkUrl100: 'https://is1-ssl.mzstatic.com/spaced/boom/100x100bb.jpg',
            releaseDate: '2023-02-01T07:00:00Z',
            trackCount: 1,
          },
          {
            normName: 'thisisallweeverget',
            rawName: 'This Is All We Ever Get',
            collectionId: 204,
            artworkUrl100: 'https://is1-ssl.mzstatic.com/spaced/tiaweg/100x100bb.jpg',
            releaseDate: '2024-03-22T07:00:00Z',
            trackCount: 10,
          },
          {
            normName: 'noescape',
            rawName: 'No Escape',
            collectionId: 205,
            artworkUrl100: 'https://is1-ssl.mzstatic.com/spaced/noesc/100x100bb.jpg',
            releaseDate: '2026-04-10T07:00:00Z',
            trackCount: 10,
          },
        ],
      });

      expect(merged.map((m) => `${m.albumName} (${m.releaseYear})`)).toEqual([
        'Landslide (2021)',
        'Spaced Jams (2022)',
        'This Is All We Ever Get (2024)',
        'No Escape (2026)',
      ]);
      expect(merged[2].isEssential).toBe(true);
      expect(merged[3].isBackfilled).toBe(true);
    });

    it('keeps Radiohead at 9 clean studio LPs and filters EPs, live albums, remixes, compilations, OKNOTOK, and KID A MNESIA', () => {
      const lps = [
        ['Pablo Honey', '1993', 301],
        ['The Bends', '1995', 302],
        ['OK Computer', '1997', 303],
        ['Kid A', '2000', 304],
        ['Amnesiac', '2001', 305],
        ['Hail to the Thief', '2003', 306],
        ['In Rainbows', '2007', 307],
        ['The King of Limbs', '2011', 308],
        ['A Moon Shaped Pool', '2016', 309],
      ] as const;

      const merged = buildUnifiedDiscographyWithCatalog({
        artistName: 'Radiohead',
        founded: '1985',
        discography: lps.map(([albumName, releaseYear, itunesCollectionId]) => ({
          albumName,
          releaseYear,
          itunesCollectionId,
          isEssential: albumName === 'OK Computer' || albumName === 'Kid A',
        })),
        catalogEntries: [
          ...lps.map(([rawName, yr, collectionId]) => ({
            normName: rawName.toLowerCase().replace(/[^a-z0-9]/g, ''),
            rawName,
            collectionId,
            artworkUrl100: `https://is1-ssl.mzstatic.com/rh/${collectionId}/100x100bb.jpg`,
            releaseDate: `${yr}-05-01T07:00:00Z`,
            trackCount: 10,
          })),
          {
            normName: 'myironlung',
            rawName: 'My Iron Lung - EP',
            collectionId: 401,
            artworkUrl100: 'https://is1-ssl.mzstatic.com/rh/401/100x100bb.jpg',
            releaseDate: '1994-09-26T07:00:00Z',
            trackCount: 5,
          },
          {
            normName: 'streetspirit',
            rawName: 'Street Spirit (Fade Out)',
            collectionId: 402,
            artworkUrl100: 'https://is1-ssl.mzstatic.com/rh/402/100x100bb.jpg',
            releaseDate: '1996-01-22T07:00:00Z',
            trackCount: 4,
          },
          {
            normName: 'imightbewronglive',
            rawName: 'I Might Be Wrong (Live Recordings)',
            collectionId: 403,
            artworkUrl100: 'https://is1-ssl.mzstatic.com/rh/403/100x100bb.jpg',
            releaseDate: '2001-11-12T07:00:00Z',
            trackCount: 8,
          },
          {
            normName: 'thebestof',
            rawName: 'The Best Of',
            collectionId: 404,
            artworkUrl100: 'https://is1-ssl.mzstatic.com/rh/404/100x100bb.jpg',
            releaseDate: '2008-06-02T07:00:00Z',
            trackCount: 16,
          },
          {
            normName: 'tkolrmx1234567',
            rawName: 'TKOL RMX 1234567',
            collectionId: 405,
            artworkUrl100: 'https://is1-ssl.mzstatic.com/rh/405/100x100bb.jpg',
            releaseDate: '2011-09-16T07:00:00Z',
            trackCount: 19,
          },
          {
            normName: 'okcomputeroknotok19972017',
            rawName: 'OK Computer OKNOTOK 1997 2017',
            collectionId: 406,
            artworkUrl100: 'https://is1-ssl.mzstatic.com/rh/406/100x100bb.jpg',
            releaseDate: '2017-06-23T07:00:00Z',
            trackCount: 23,
          },
          {
            normName: 'kidamnesia',
            rawName: 'KID A MNESIA',
            collectionId: 407,
            artworkUrl100: 'https://is1-ssl.mzstatic.com/rh/407/100x100bb.jpg',
            releaseDate: '2021-11-05T07:00:00Z',
            trackCount: 34,
          },
        ],
      });

      expect(merged.map((m) => m.albumName)).toEqual(lps.map(([name]) => name));
      expect(merged.every((m) => Boolean(m.artworkUrl100))).toBe(true);
    });

    it('shares artistAlbumCatalogCache between Selected Works and Choose Cover Art (1 fetch) with 1:1 parity excluding singles on full catalogs', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
        ok: true,
        json: async () => ({
          results: [
            {
              wrapperType: 'collection',
              artistId: 606060,
              collectionId: 601,
              collectionName: 'First Full Album',
              artworkUrl100: 'https://is1-ssl.mzstatic.com/s/601/100x100bb.jpg',
              releaseDate: '2022-01-01T07:00:00Z',
              trackCount: 10,
            },
            {
              wrapperType: 'collection',
              artistId: 606060,
              collectionId: 602,
              collectionName: 'Iconic Single - Single',
              artworkUrl100: 'https://is1-ssl.mzstatic.com/s/602/100x100bb.jpg',
              releaseDate: '2023-01-01T07:00:00Z',
              trackCount: 1,
            },
            {
              wrapperType: 'collection',
              artistId: 606060,
              collectionId: 603,
              collectionName: 'Second Full Album',
              artworkUrl100: 'https://is1-ssl.mzstatic.com/s/603/100x100bb.jpg',
              releaseDate: '2024-01-01T07:00:00Z',
              trackCount: 11,
            },
          ],
        }),
      } as any);

      const selectedWorks = await fetchEnrichedDiscographyForArtist({
        itunesArtistId: 606060,
        artistName: 'Test Band',
        founded: '2020',
        discography: [
          { albumName: 'First Full Album', releaseYear: '2022', itunesCollectionId: 601 },
          { albumName: 'Second Full Album', releaseYear: '2024', itunesCollectionId: 603 },
        ],
      });
      const coverArt = await fetchVerifiedArtistAlbumsForArtworkSwitcher({
        artistName: 'Test Band',
        itunesArtistId: 606060,
        founded: '2020',
        discography: [
          { albumName: 'First Full Album', releaseYear: '2022', itunesCollectionId: 601 },
          { albumName: 'Second Full Album', releaseYear: '2024', itunesCollectionId: 603 },
        ],
      });

      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(selectedWorks.map((r) => r.itunesCollectionId)).toEqual([601, 603]);
      expect(coverArt.map((r) => r.collectionId)).toEqual([601, 603]);
    });

    it('renders 36px sleeve thumbnail with z-[25] inset bezel, print-safe overlay separation, onError fallback, and IntersectionObserver gating', async () => {
      const originalIO = (globalThis as any).IntersectionObserver;
      let ioCallback: ((entries: Array<{ isIntersecting: boolean }>) => void) | null = null;
      const observeSpy = vi.fn();
      const disconnectSpy = vi.fn();
      class MockIO {
        constructor(cb: (entries: Array<{ isIntersecting: boolean }>) => void) {
          ioCallback = cb;
        }
        observe = observeSpy;
        disconnect = disconnectSpy;
        unobserve = vi.fn();
      }
      (globalThis as any).IntersectionObserver = MockIO;

      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('entity=song')) {
          return {
            ok: true,
            json: async () => ({
              results: [
                {
                  wrapperType: 'track',
                  kind: 'song',
                  artistId: 777777,
                  collectionId: 701,
                  trackName: 'Opening Track',
                  collectionName: 'First LP',
                  previewUrl: 'https://audio-ssl.itunes.apple.com/t/701.m4a',
                },
              ],
            }),
          } as any;
        }
        return {
          ok: true,
          json: async () => ({
            results: [
              {
                wrapperType: 'collection',
                artistId: 777777,
                collectionId: 701,
                collectionName: 'First LP',
                artworkUrl100: 'https://is1-ssl.mzstatic.com/t/701/100x100bb.jpg',
                releaseDate: '2021-01-01T07:00:00Z',
                trackCount: 9,
              },
            ],
          }),
        } as any;
      });

      const baseNode: Node = { id: 'test-band-us', canonicalId: 'test-band-us', label: 'Test Band', type: 'artist', group: 1 };
      const baseDetails: NodeDetails = {
        summary: 'Fast modern hardcore band from Chicago.',
        imageUrl: 'https://is1-ssl.mzstatic.com/t/701/600x600bb.jpg',
        itunesArtistId: 777777,
        details: { artist: 'Test Band', genre: 'Hardcore', style: 'DIY', origin: 'Chicago, USA', founded: '2020' },
        discography: [{ albumName: 'First LP', releaseYear: '2021', itunesCollectionId: 701 }],
        links: [],
      };
      const baseProps = {
        node: baseNode,
        details: baseDetails,
        isLoading: false,
        isGlobalLoading: false,
        graphData: { nodes: [baseNode], links: [] },
        libraryArtists: [],
        seedArtists: ['Test Band'],
        onAddArtist: vi.fn(),
        isSmallScreen: false,
        isPinned: false,
        onNodeClick: vi.fn(),
        onNavigate: vi.fn(),
        chatHistory: [],
        isChatLoading: false,
        chatMode: 'instant' as const,
        liveMessageCount: 0,
        onAddToStack: vi.fn(),
      };

      try {
        const albumCatalogCalls = () =>
          fetchSpy.mock.calls.filter(([url]) => String(url).includes('entity=album'));

        // Non-active buffered card skips IntersectionObserver and fires 0 entity=album catalog lookups
        const { rerender } = render(<NodeDetailsCard {...baseProps} isActive={false} />);
        expect(observeSpy).not.toHaveBeenCalled();
        expect(albumCatalogCalls()).toHaveLength(0);

        // Active modern artist observes Selected Works and enriches only on intersection
        rerender(<NodeDetailsCard {...baseProps} isActive={true} />);
        expect(screen.getByText('Selected Works')).toBeInTheDocument();
        expect(observeSpy).toHaveBeenCalledTimes(1);
        expect(albumCatalogCalls()).toHaveLength(0);

        ioCallback?.([{ isIntersecting: true }]);

        const sleeve = await screen.findByTestId('discography-sleeve-0');
        expect(albumCatalogCalls()).toHaveLength(1);
        expect(sleeve.className).toContain('w-9');
        expect(sleeve.className).toContain('h-9');
        expect(sleeve.className).toContain('rounded-md');
        expect(sleeve.className).not.toContain('print:hidden');
        expect(sleeve.querySelector('.z-\\[25\\]')).not.toBeNull();

        const playBtn = screen.getByTestId('album-preview-btn-0');
        expect(playBtn.className).toContain('print:hidden');
        expect(playBtn.className).toContain("before:inset-[-4px]");
        expect(sleeve.contains(playBtn)).toBe(true);
        const copyBtn = screen.getByLabelText('Copy album First LP');
        expect(copyBtn.contains(playBtn)).toBe(false);

        // Broken sleeve image falls back cleanly to plain play-circle row
        const img = sleeve.querySelector('img') as HTMLImageElement;
        fireEvent.error(img);
        await waitFor(() => {
          expect(screen.queryByTestId('discography-sleeve-0')).not.toBeInTheDocument();
        });
        expect(screen.getByTestId('album-preview-btn-0')).toBeInTheDocument();

        // Static mockup, Label, and Pre-1920 Classical issue 0 additional catalog lookups
        fetchSpy.mockClear();
        observeSpy.mockClear();
        rerender(<NodeDetailsCard {...baseProps} isActive={true} isStaticMockup={true} />);
        rerender(
          <NodeDetailsCard
            {...baseProps}
            isActive={true}
            node={{ id: 'test-label', label: 'Test Label', type: 'label', group: 2 }}
            details={{ ...baseDetails, itunesArtistId: 888888, details: { artist: 'Test Label', genre: 'Hardcore', origin: 'USA', founded: '2015' } }}
          />
        );
        expect(screen.getByText('Key Catalog Releases')).toBeInTheDocument();
        rerender(
          <NodeDetailsCard
            {...baseProps}
            isActive={true}
            node={{ id: 'bach-de', label: 'J.S. Bach', type: 'artist', group: 1 }}
            details={{
              ...baseDetails,
              itunesArtistId: 999999,
              details: { artist: 'J.S. Bach', genre: 'Classical', origin: 'Germany', founded: '1685' },
              discography: [{ albumName: 'Goldberg Variations', releaseYear: '1741' }],
            }}
          />
        );
        expect(screen.getByText('Selected Works')).toBeInTheDocument();
        expect(observeSpy).not.toHaveBeenCalled();
        expect(albumCatalogCalls()).toHaveLength(0);
      } finally {
        (globalThis as any).IntersectionObserver = originalIO;
      }
    });

    it('renders compact disabled slash overlay for unavailable tracks in AlbumAudioPreviewButton sleeve variant', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ results: [] }),
      } as any);

      render(
        <div className="relative w-9 h-9 rounded-md overflow-hidden">
          <AlbumAudioPreviewButton
            variant="sleeve"
            nodeId="no-prev-us"
            albumIndex={0}
            artistName="Quiet Band"
            albumName="Silent EP"
            itunesCollectionId={909090}
          />
        </div>
      );

      fireEvent.click(screen.getByTestId('album-preview-btn-0'));
      await waitFor(() => {
        const btn = screen.getByTestId('album-preview-btn-0') as HTMLButtonElement;
        expect(btn.disabled).toBe(true);
        expect(btn.textContent).toBe('');
        expect(btn.className).toContain('bg-zinc-950/65');
      });
    });

    it('keeps DesignSystem and HelpPage aligned on Choose Cover Art and Selected Works with zero em-dashes or provider branding', () => {
      const dsSrc = fs.readFileSync(path.resolve(__dirname, '../components/DesignSystem.tsx'), 'utf8');
      const switcherStart = dsSrc.indexOf('<section id="album-cover-switcher"');
      const switcherEnd = dsSrc.indexOf('<section id="advertisement"', switcherStart);
      const switcherSlice = dsSrc.slice(switcherStart, switcherEnd);
      expect(switcherSlice).toContain('Cover Art Switcher');
      expect(switcherSlice).toContain('Choose Cover Art');
      expect(switcherSlice).not.toContain('Updates cover art and 30s audio preview');
      expect(switcherSlice).toContain('Unified Visual Selected Works Rows');
      expect(switcherSlice).toContain('w-9 h-9 rounded-md');
      expect(switcherSlice).not.toContain('\u2014');

      const helpSrc = fs.readFileSync(path.resolve(__dirname, '../components/HelpPage.tsx'), 'utf8');
      const helpStart = helpSrc.indexOf('30-Second Audio Previews &amp; Selected Works');
      expect(helpStart).toBeGreaterThan(-1);
      const helpSlice = helpSrc.slice(helpStart, helpStart + 1200);
      expect(helpSlice).toContain('Choose Cover Art');
      expect(helpSlice).not.toMatch(/iTunes|Apple Music|\u2014/i);
    });

    it('persists artist catalog to 7-day localStorage, hydrates synchronously on reload, expires >7d entries, and enforces LRU cap of 150', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
        ok: true,
        json: async () => ({
          results: [
            {
              wrapperType: 'collection',
              artistId: 123123,
              collectionId: 901,
              collectionName: 'Persisted LP',
              artworkUrl100: 'https://is1-ssl.mzstatic.com/p/901/100x100bb.jpg',
              releaseDate: '2024-01-01T07:00:00Z',
              trackCount: 10,
            },
          ],
        }),
      } as any);

      // 1. Initial fetch populates both memory and localStorage
      await loadVerifiedArtistCatalogEntries({ itunesArtistId: 123123 });
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      const rawStored = window.localStorage.getItem(ARTIST_CATALOG_STORAGE_KEY);
      expect(rawStored).not.toBeNull();
      const parsed = JSON.parse(rawStored!);
      expect(parsed.v).toBe(1);
      expect(parsed.items['123123::US'].entries[0].collectionId).toBe(901);

      // 2. Simulate page reload (clear memory only) -> synchronous hit with 0 network calls
      clearArtistCatalogMemoryOnlyForTests();
      const hydrated = getCachedArtistCatalogEntries(123123);
      expect(hydrated).not.toBeNull();
      expect(hydrated![0].collectionId).toBe(901);
      await loadVerifiedArtistCatalogEntries({ itunesArtistId: 123123 });
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      // 3. Entries older than 7 days expire and are purged synchronously
      const expiredPayload = {
        v: 1,
        items: {
          '456456::US': {
            entries: [{ normName: 'oldlp', rawName: 'Old LP', collectionId: 456 }],
            savedAt: Date.now() - ARTIST_CATALOG_TTL_MS - 60_000,
            lastAccessedAt: Date.now() - ARTIST_CATALOG_TTL_MS - 60_000,
          },
        },
      };
      window.localStorage.setItem(ARTIST_CATALOG_STORAGE_KEY, JSON.stringify(expiredPayload));
      clearArtistCatalogMemoryOnlyForTests();
      expect(getCachedArtistCatalogEntries(456456)).toBeNull();
      const afterPurge = JSON.parse(window.localStorage.getItem(ARTIST_CATALOG_STORAGE_KEY) || '{"items":{}}');
      expect(afterPurge.items['456456::US']).toBeUndefined();

      // 4. LRU cap evicts the least-recently-used artist past 150 entries
      const now = Date.now();
      const fullItems: Record<string, any> = {};
      for (let i = 1; i <= ARTIST_CATALOG_MAX_STORED_ENTRIES; i++) {
        fullItems[`${1000 + i}::US`] = {
          entries: [{ normName: `lp${i}`, rawName: `LP ${i}`, collectionId: 2000 + i }],
          savedAt: now,
          lastAccessedAt: now - (ARTIST_CATALOG_MAX_STORED_ENTRIES - i) * 1000,
        };
      }
      window.localStorage.setItem(ARTIST_CATALOG_STORAGE_KEY, JSON.stringify({ v: 1, items: fullItems }));
      clearArtistCatalogMemoryOnlyForTests();
      // Touch oldest entry (1001) so 1002 becomes the least-recently-used victim
      expect(getCachedArtistCatalogEntries(1001)).not.toBeNull();

      fetchSpy.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          results: [
            {
              wrapperType: 'collection',
              artistId: 999001,
              collectionId: 999001,
              collectionName: 'Overflow LP',
              artworkUrl100: 'https://is1-ssl.mzstatic.com/p/999001/100x100bb.jpg',
              releaseDate: '2025-01-01T07:00:00Z',
              trackCount: 8,
            },
          ],
        }),
      } as any);
      await loadVerifiedArtistCatalogEntries({ itunesArtistId: 999001 });
      const capped = JSON.parse(window.localStorage.getItem(ARTIST_CATALOG_STORAGE_KEY)!);
      expect(Object.keys(capped.items).length).toBe(ARTIST_CATALOG_MAX_STORED_ENTRIES);
      expect(capped.items['1001::US']).toBeDefined();
      expect(capped.items['1002::US']).toBeUndefined();
      expect(capped.items['999001::US']).toBeDefined();
    });

    it('trips session pre-warm circuit breaker on HTTP 429 while allowing explicit high-priority Choose Cover Art requests', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('id=111')) {
          return { ok: false, status: 429, json: async () => ({}) } as any;
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            results: [
              {
                wrapperType: 'collection',
                artistId: 444,
                collectionId: 44401,
                collectionName: 'Cover Art LP',
                artworkUrl100: 'https://is1-ssl.mzstatic.com/c/444/100x100bb.jpg',
                releaseDate: '2022-01-01T07:00:00Z',
                trackCount: 10,
              },
            ],
          }),
        } as any;
      });

      expect(isCatalogPrewarmCircuitOpen()).toBe(false);
      const firstRun = await prewarmArtistCatalogsInBackground({
        artists: [
          { itunesArtistId: 111 },
          { itunesArtistId: 222 },
          { itunesArtistId: 333 },
        ],
        initialDelayMs: 0,
        spacingMs: 0,
      });

      expect(firstRun.stoppedByCircuitBreaker).toBe(true);
      expect(isCatalogPrewarmCircuitOpen()).toBe(true);
      // Stopped immediately after 111 hit 429; 222 and 333 were never fetched
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      // Subsequent background pre-warm is blocked immediately
      const secondRun = await prewarmArtistCatalogsInBackground({
        artists: [{ itunesArtistId: 444 }],
        initialDelayMs: 0,
        spacingMs: 0,
      });
      expect(secondRun.fetchedCount).toBe(0);
      expect(secondRun.stoppedByCircuitBreaker).toBe(true);
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      // Explicit high-priority Choose Cover Art request still works
      const covers = await fetchVerifiedArtistAlbumsForArtworkSwitcher({
        itunesArtistId: 444,
        founded: '2020',
      });
      expect(covers.map((c) => c.collectionId)).toEqual([44401]);
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });

    it('trips session pre-warm circuit breaker immediately on HTTP 403', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
        ok: false,
        status: 403,
        json: async () => ({}),
      } as any);

      const res = await prewarmArtistCatalogsInBackground({
        artists: [{ itunesArtistId: 551 }, { itunesArtistId: 552 }],
        initialDelayMs: 0,
        spacingMs: 0,
      });
      expect(res.stoppedByCircuitBreaker).toBe(true);
      expect(isCatalogPrewarmCircuitOpen()).toBe(true);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    it('caps background pre-warm at maxUncached (12), skips cached artists, and prioritizes high-priority lookups ahead of queued background tasks', async () => {
      const requestedIds: number[] = [];
      let releaseFirst!: () => void;
      let releaseSecond!: () => void;
      const firstGate = new Promise<void>((r) => { releaseFirst = r; });
      const secondGate = new Promise<void>((r) => { releaseSecond = r; });

      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const match = String(input).match(/id=(\d+)/);
        const id = match ? Number(match[1]) : 0;
        requestedIds.push(id);
        if (id === 801) await firstGate;
        if (id === 802) await secondGate;
        return {
          ok: true,
          status: 200,
          json: async () => ({
            results: [
              {
                wrapperType: 'collection',
                artistId: id,
                collectionId: id * 10,
                collectionName: `Album ${id}`,
                artworkUrl100: `https://is1-ssl.mzstatic.com/a/${id}/100x100bb.jpg`,
                releaseDate: '2023-01-01T07:00:00Z',
                trackCount: 9,
              },
            ],
          }),
        } as any;
      });

      // Fill both concurrent slots (801, 802), queue background (803), then high-priority (804)
      const p1 = loadVerifiedArtistCatalogEntries({ itunesArtistId: 801, priority: 'high' });
      const p2 = loadVerifiedArtistCatalogEntries({ itunesArtistId: 802, priority: 'high' });
      await new Promise((r) => setTimeout(r, 140));
      const pBg = loadVerifiedArtistCatalogEntries({ itunesArtistId: 803, priority: 'background' });
      const pHigh = loadVerifiedArtistCatalogEntries({ itunesArtistId: 804, priority: 'high' });

      releaseFirst();
      releaseSecond();
      await Promise.all([p1, p2, pBg, pHigh]);

      // 804 (high) must be dispatched before 803 (background)
      expect(requestedIds.indexOf(804)).toBeGreaterThan(-1);
      expect(requestedIds.indexOf(803)).toBeGreaterThan(-1);
      expect(requestedIds.indexOf(804)).toBeLessThan(requestedIds.indexOf(803));

      // Cap check: 15 uncached + 1 already cached (801) -> fetches strictly 12
      requestedIds.length = 0;
      const many = [
        { itunesArtistId: 801 },
        ...Array.from({ length: 15 }, (_, idx) => ({ itunesArtistId: 900 + idx })),
      ];
      const prewarmRes = await prewarmArtistCatalogsInBackground({
        artists: many,
        maxUncached: 12,
        initialDelayMs: 0,
        spacingMs: 0,
      });
      expect(prewarmRes.fetchedCount).toBe(12);
      expect(requestedIds).toHaveLength(12);
      expect(requestedIds).not.toContain(801);
    });

    it('uses 800px IntersectionObserver rootMargin in Zine View and refreshes sleeves live on background pre-warm', async () => {
      const originalIO = (globalThis as any).IntersectionObserver;
      const observedMargins: Array<string | undefined> = [];
      class CapturingIO {
        constructor(_cb: any, opts?: IntersectionObserverInit) {
          observedMargins.push(opts?.rootMargin);
        }
        observe = vi.fn();
        disconnect = vi.fn();
        unobserve = vi.fn();
      }
      (globalThis as any).IntersectionObserver = CapturingIO;

      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('entity=song')) {
          return {
            ok: true,
            json: async () => ({
              results: [
                {
                  wrapperType: 'track',
                  kind: 'song',
                  artistId: 334455,
                  collectionId: 3344,
                  trackName: 'Lead Track',
                  collectionName: 'Warm LP',
                  previewUrl: 'https://audio-ssl.itunes.apple.com/w/3344.m4a',
                },
              ],
            }),
          } as any;
        }
        return {
          ok: true,
          json: async () => ({
            results: [
              {
                wrapperType: 'collection',
                artistId: 334455,
                collectionId: 3344,
                collectionName: 'Warm LP',
                artworkUrl100: 'https://is1-ssl.mzstatic.com/w/3344/100x100bb.jpg',
                releaseDate: '2024-02-01T07:00:00Z',
                trackCount: 10,
              },
            ],
          }),
        } as any;
      });

      const node: Node = { id: 'warm-band-us', canonicalId: 'warm-band-us', label: 'Warm Band', type: 'artist', group: 1 };
      const details: NodeDetails = {
        summary: 'Modern indie band for pre-warm subscriber test.',
        imageUrl: 'https://is1-ssl.mzstatic.com/w/3344/600x600bb.jpg',
        itunesArtistId: 334455,
        details: { artist: 'Warm Band', genre: 'Indie Rock', style: 'DIY', origin: 'Seattle, USA', founded: '2022' },
        discography: [{ albumName: 'Warm LP', releaseYear: '2024', itunesCollectionId: 3344 }],
        links: [],
      };
      const props = {
        node,
        details,
        isLoading: false,
        isGlobalLoading: false,
        graphData: { nodes: [node], links: [] },
        libraryArtists: [],
        seedArtists: ['Warm Band'],
        onAddArtist: vi.fn(),
        isSmallScreen: false,
        isPinned: false,
        onNodeClick: vi.fn(),
        onNavigate: vi.fn(),
        chatHistory: [],
        isChatLoading: false,
        chatMode: 'instant' as const,
        liveMessageCount: 0,
        onAddToStack: vi.fn(),
        isActive: true,
      };

      try {
        const { rerender } = render(<NodeDetailsCard {...props} isFullScreenMode={false} />);
        expect(observedMargins).toContain('200px 0px');

        rerender(<NodeDetailsCard {...props} isFullScreenMode={true} />);
        expect(observedMargins).toContain('800px 0px');

        // Without triggering IntersectionObserver, background pre-warm updates this card live via subscriber
        await prewarmArtistCatalogsInBackground({
          artists: [{ itunesArtistId: 334455 }],
          initialDelayMs: 0,
          spacingMs: 0,
        });
        expect(await screen.findByTestId('discography-sleeve-0')).toBeInTheDocument();
      } finally {
        (globalThis as any).IntersectionObserver = originalIO;
      }
    });

    it('renders collapsed Selected Works overflow sleeves (rows 6+) eagerly with decoding="sync" for Save as PDF safety', async () => {
      const albums = Array.from({ length: 7 }, (_, idx) => ({
        albumName: `Studio LP ${idx + 1}`,
        releaseYear: String(2005 + idx),
        itunesCollectionId: 5000 + idx,
      }));
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('entity=song')) {
          return { ok: true, json: async () => ({ results: [] }) } as any;
        }
        return {
          ok: true,
          json: async () => ({
            results: albums.map((a) => ({
              wrapperType: 'collection',
              artistId: 505505,
              collectionId: a.itunesCollectionId,
              collectionName: a.albumName,
              artworkUrl100: `https://is1-ssl.mzstatic.com/pdf/${a.itunesCollectionId}/100x100bb.jpg`,
              releaseDate: `${a.releaseYear}-05-01T07:00:00Z`,
              trackCount: 10,
            })),
          }),
        } as any;
      });

      await loadVerifiedArtistCatalogEntries({ itunesArtistId: 505505 });

      const node: Node = { id: 'arctic-monkeys-gb', canonicalId: 'arctic-monkeys-gb', label: 'Arctic Monkeys', type: 'artist', group: 1 };
      const details: NodeDetails = {
        summary: 'Sheffield indie rock quartet.',
        imageUrl: 'https://is1-ssl.mzstatic.com/pdf/5000/600x600bb.jpg',
        itunesArtistId: 505505,
        details: { artist: 'Arctic Monkeys', genre: 'Indie Rock', style: 'Modern', origin: 'Sheffield, UK', founded: '2002' },
        discography: albums,
        links: [],
      };

      render(
        <NodeDetailsCard
          node={node}
          details={details}
          isLoading={false}
          isGlobalLoading={false}
          graphData={{ nodes: [node], links: [] }}
          libraryArtists={[]}
          seedArtists={['Arctic Monkeys']}
          onAddArtist={vi.fn()}
          isSmallScreen={false}
          isPinned={false}
          onNodeClick={vi.fn()}
          onNavigate={vi.fn()}
          chatHistory={[]}
          isChatLoading={false}
          chatMode="instant"
          liveMessageCount={0}
          onAddToStack={vi.fn()}
          isActive={true}
        />
      );

      expect(screen.getByTestId('essential-listening-row-5').className).toContain('hidden');
      expect(screen.getByTestId('essential-listening-row-5').className).toContain('print:flex');

      for (let i = 0; i < 7; i++) {
        const sleeve = screen.getByTestId(`discography-sleeve-${i}`);
        const img = sleeve.querySelector('img') as HTMLImageElement;
        expect(img, `row ${i}`).not.toBeNull();
        expect(img.getAttribute('loading'), `row ${i} loading`).toBeNull();
        expect(img.getAttribute('decoding'), `row ${i} decoding`).toBe('sync');
      }
    });

    it('excludes platform sessions, iTunes Originals, colon : Live, and DJ mix series from backfill while protecting legitimate studio titles', () => {
      const merged = buildUnifiedDiscographyWithCatalog({
        artistName: 'Test Rock Band',
        founded: '2000',
        discography: [
          { albumName: 'Debut Album', releaseYear: '2003', itunesCollectionId: 1001 },
        ],
        catalogEntries: [
          {
            normName: 'debutalbum',
            rawName: 'Debut Album',
            collectionId: 1001,
            artworkUrl100: 'https://is1-ssl.mzstatic.com/ex/1001/100x100bb.jpg',
            releaseDate: '2003-01-01T07:00:00Z',
            trackCount: 10,
          },
          {
            normName: 'itunessession',
            rawName: 'iTunes Session',
            collectionId: 1002,
            artworkUrl100: 'https://is1-ssl.mzstatic.com/ex/1002/100x100bb.jpg',
            releaseDate: '2010-01-01T07:00:00Z',
            trackCount: 7,
          },
          {
            normName: 'itunesoriginalsyeahyeahyeahs',
            rawName: 'iTunes Originals: Yeah Yeah Yeahs',
            collectionId: 1003,
            artworkUrl100: 'https://is1-ssl.mzstatic.com/ex/1003/100x100bb.jpg',
            releaseDate: '2009-01-01T07:00:00Z',
            trackCount: 22,
          },
          {
            normName: 'hiddeninpieceslive',
            rawName: 'Hidden in Pieces: Live',
            collectionId: 1004,
            artworkUrl100: 'https://is1-ssl.mzstatic.com/ex/1004/100x100bb.jpg',
            releaseDate: '2025-01-01T07:00:00Z',
            trackCount: 10,
          },
          {
            normName: 'latenighttalesarcticmonkeys',
            rawName: 'Late Night Tales: Arctic Monkeys (DJ Mix)',
            collectionId: 1005,
            artworkUrl100: 'https://is1-ssl.mzstatic.com/ex/1005/100x100bb.jpg',
            releaseDate: '2013-01-01T07:00:00Z',
            trackCount: 21,
          },
          {
            normName: 'livethroughthis',
            rawName: 'Live Through This',
            collectionId: 1006,
            artworkUrl100: 'https://is1-ssl.mzstatic.com/ex/1006/100x100bb.jpg',
            releaseDate: '2004-01-01T07:00:00Z',
            trackCount: 12,
          },
          {
            normName: 'thesmilesessions',
            rawName: 'The Smile Sessions',
            collectionId: 1007,
            artworkUrl100: 'https://is1-ssl.mzstatic.com/ex/1007/100x100bb.jpg',
            releaseDate: '2005-01-01T07:00:00Z',
            trackCount: 19,
          },
          {
            normName: 'theseegersessions',
            rawName: 'The Seeger Sessions',
            collectionId: 1008,
            artworkUrl100: 'https://is1-ssl.mzstatic.com/ex/1008/100x100bb.jpg',
            releaseDate: '2006-01-01T07:00:00Z',
            trackCount: 13,
          },
          {
            normName: 'actiiliveforever',
            rawName: 'Act II: Live Forever',
            collectionId: 1009,
            artworkUrl100: 'https://is1-ssl.mzstatic.com/ex/1009/100x100bb.jpg',
            releaseDate: '2007-01-01T07:00:00Z',
            trackCount: 10,
          },
        ],
      });

      expect(merged.map((m) => m.albumName)).toEqual([
        'Debut Album',
        'Live Through This',
        'The Smile Sessions',
        'The Seeger Sessions',
        'Act II: Live Forever',
      ]);
    });

    it('cleans storefront edition suffixes on modern spine rows while preserving regional/English parentheticals and classical titles', () => {
      // Stripped edition noise
      expect(cleanAlbumDisplayTitle('Contra (Bonus Track Version)')).toBe('Contra');
      expect(cleanAlbumDisplayTitle('Humbug (Bonus Track Version)')).toBe('Humbug');
      expect(cleanAlbumDisplayTitle('Bleed American (Deluxe Edition)')).toBe('Bleed American');
      expect(cleanAlbumDisplayTitle('OK Computer (2017 Remaster)')).toBe('OK Computer');
      expect(cleanAlbumDisplayTitle('Album (UK Edition)')).toBe('Album');
      expect(cleanAlbumDisplayTitle('Album [Explicit]')).toBe('Album');
      expect(cleanAlbumDisplayTitle('Album (Clean Version)')).toBe('Album');

      // Preserved non-edition parentheticals
      expect(cleanAlbumDisplayTitle('Track (Us and Them)')).toBe('Track (Us and Them)');
      expect(cleanAlbumDisplayTitle('Song (Used to Be)')).toBe('Song (Used to Be)');
      expect(cleanAlbumDisplayTitle('LP (Explicitly Yours)')).toBe('LP (Explicitly Yours)');
      expect(cleanAlbumDisplayTitle('Street Spirit (Fade Out)')).toBe('Street Spirit (Fade Out)');
      expect(cleanAlbumDisplayTitle("(What's the Story) Morning Glory?")).toBe("(What's the Story) Morning Glory?");
      expect(cleanAlbumDisplayTitle('( )')).toBe('( )');

      // Modern un-enriched spine row in NodeDetailsCard strips (Bonus Track Version)
      const vwNode: Node = { id: 'vampire-weekend-us', canonicalId: 'vampire-weekend-us', label: 'Vampire Weekend', type: 'artist', group: 1 };
      const { rerender } = render(
        <NodeDetailsCard
          node={vwNode}
          details={{
            summary: 'New York indie rock band.',
            details: { artist: 'Vampire Weekend', genre: 'Indie Rock', origin: 'New York, USA', founded: '2006' },
            discography: [
              { albumName: 'Contra (Bonus Track Version)', releaseYear: '2010' },
              { albumName: 'Humbug (Bonus Track Version)', releaseYear: '2009' },
            ],
            links: [],
          }}
          isLoading={false}
          isGlobalLoading={false}
          graphData={{ nodes: [vwNode], links: [] }}
          libraryArtists={[]}
          seedArtists={['Vampire Weekend']}
          onAddArtist={vi.fn()}
          isSmallScreen={false}
          isPinned={false}
          onNodeClick={vi.fn()}
          onNavigate={vi.fn()}
          chatHistory={[]}
          isChatLoading={false}
          chatMode="instant"
          liveMessageCount={0}
          onAddToStack={vi.fn()}
          isActive={true}
        />
      );
      expect(screen.getByTestId('essential-listening-row-0').textContent).toContain('Humbug');
      expect(screen.getByTestId('essential-listening-row-0').textContent).not.toContain('Bonus Track');
      expect(screen.getByTestId('essential-listening-row-1').textContent).toContain('Contra');
      expect(screen.getByTestId('essential-listening-row-1').textContent).not.toContain('Bonus Track');

      // Pre-1920 classical composer title stays verbatim
      const mozartNode: Node = { id: 'mozart-at', canonicalId: 'mozart-at', label: 'Wolfgang Amadeus Mozart', type: 'artist', group: 1 };
      rerender(
        <NodeDetailsCard
          node={mozartNode}
          details={{
            summary: 'Classical composer.',
            details: { artist: 'Wolfgang Amadeus Mozart', genre: 'Classical', origin: 'Austria', founded: '1756' },
            discography: [{ albumName: 'Symphony No. 40 in G minor, K. 550', releaseYear: '1788' }],
            links: [],
          }}
          isLoading={false}
          isGlobalLoading={false}
          graphData={{ nodes: [mozartNode], links: [] }}
          libraryArtists={[]}
          seedArtists={['Wolfgang Amadeus Mozart']}
          onAddArtist={vi.fn()}
          isSmallScreen={false}
          isPinned={false}
          onNodeClick={vi.fn()}
          onNavigate={vi.fn()}
          chatHistory={[]}
          isChatLoading={false}
          chatMode="instant"
          liveMessageCount={0}
          onAddToStack={vi.fn()}
          isActive={true}
        />
      );
      expect(screen.getByTestId('essential-listening-row-0').textContent).toContain('Symphony No. 40 in G minor, K. 550');
    });

    it('mirrors Selected Works in Choose Cover Art, excludes iTunes Live/Festival/Dub Mix/Play It Forward, dedupes identical sleeves, preserves ACTIVE cover, and falls back to clean singles when <2 core covers exist', async () => {
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('id=707100')) {
          return {
            ok: true,
            json: async () => ({
              results: [
                {
                  wrapperType: 'collection',
                  artistId: 707100,
                  collectionId: 1001,
                  collectionName: 'Core LP One',
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/u/shared-art/100x100bb.jpg',
                  releaseDate: '2018-01-01T07:00:00Z',
                  trackCount: 10,
                },
                {
                  wrapperType: 'collection',
                  artistId: 707100,
                  collectionId: 1002,
                  collectionName: 'Core LP Two',
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/u/lp2/100x100bb.jpg',
                  releaseDate: '2020-01-01T07:00:00Z',
                  trackCount: 11,
                },
                {
                  wrapperType: 'collection',
                  artistId: 707100,
                  collectionId: 1003,
                  collectionName: 'Core LP Three (Identical Sleeve)',
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/u/shared-art/100x100bb.jpg',
                  releaseDate: '2021-01-01T07:00:00Z',
                  trackCount: 9,
                },
                {
                  wrapperType: 'collection',
                  artistId: 707100,
                  collectionId: 1004,
                  collectionName: 'iTunes Live from London',
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/u/live/100x100bb.jpg',
                  releaseDate: '2019-01-01T07:00:00Z',
                  trackCount: 8,
                },
                {
                  wrapperType: 'collection',
                  artistId: 707100,
                  collectionId: 1005,
                  collectionName: 'iTunes Festival: London 2012',
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/u/fest/100x100bb.jpg',
                  releaseDate: '2012-01-01T07:00:00Z',
                  trackCount: 9,
                },
                {
                  wrapperType: 'collection',
                  artistId: 707100,
                  collectionId: 1006,
                  collectionName: 'Night Track (Dub Mix)',
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/u/dub/100x100bb.jpg',
                  releaseDate: '2022-01-01T07:00:00Z',
                  trackCount: 8,
                },
                {
                  wrapperType: 'collection',
                  artistId: 707100,
                  collectionId: 1007,
                  collectionName: 'Play It Forward Promo',
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/u/promo/100x100bb.jpg',
                  releaseDate: '2023-01-01T07:00:00Z',
                  trackCount: 7,
                },
                {
                  wrapperType: 'collection',
                  artistId: 707100,
                  collectionId: 1008,
                  collectionName: 'Active Non-Core Single - Single',
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/u/active-single/100x100bb.jpg',
                  releaseDate: '2024-01-01T07:00:00Z',
                  trackCount: 1,
                },
              ],
            }),
          } as any;
        }
        // Sparse artist with only 1 LP + clean singles + clutter single
        return {
          ok: true,
          json: async () => ({
            results: [
              {
                wrapperType: 'collection',
                artistId: 707200,
                collectionId: 2001,
                collectionName: 'Only EP - EP',
                artworkUrl100: 'https://is1-ssl.mzstatic.com/sp/ep/100x100bb.jpg',
                releaseDate: '2024-01-01T07:00:00Z',
                trackCount: 4,
              },
              {
                wrapperType: 'collection',
                artistId: 707200,
                collectionId: 2002,
                collectionName: 'Debut Single - Single',
                artworkUrl100: 'https://is1-ssl.mzstatic.com/sp/s1/100x100bb.jpg',
                releaseDate: '2023-01-01T07:00:00Z',
                trackCount: 1,
              },
              {
                wrapperType: 'collection',
                artistId: 707200,
                collectionId: 2003,
                collectionName: 'Duplicate Art Single - Single',
                artworkUrl100: 'https://is1-ssl.mzstatic.com/sp/s1/100x100bb.jpg',
                releaseDate: '2023-06-01T07:00:00Z',
                trackCount: 1,
              },
              {
                wrapperType: 'collection',
                artistId: 707200,
                collectionId: 2004,
                collectionName: 'Clutter (Dub Mix)',
                artworkUrl100: 'https://is1-ssl.mzstatic.com/sp/dub/100x100bb.jpg',
                releaseDate: '2025-01-01T07:00:00Z',
                trackCount: 1,
              },
            ],
          }),
        } as any;
      });

      // Full-catalog artist: filters out clutter, dedupes identical sleeve art (keeps 1001, drops 1003), preserves ACTIVE 1008
      const fullCovers = await fetchVerifiedArtistAlbumsForArtworkSwitcher({
        artistName: 'Unified Band',
        itunesArtistId: 707100,
        founded: '2010',
        currentCollectionId: 1008,
        currentImageUrl: 'https://is1-ssl.mzstatic.com/u/active-single/600x600bb.jpg',
        discography: [
          { albumName: 'Core LP One', releaseYear: '2018', itunesCollectionId: 1001 },
          { albumName: 'Core LP Two', releaseYear: '2020', itunesCollectionId: 1002 },
        ],
      });
      expect(fullCovers.map((c) => c.collectionId)).toEqual([1001, 1002, 1008]);

      // Sparse artist (< 2 core covers): falls back to clean single 2002, dedupes 2003, still excludes Dub Mix 2004
      const sparseCovers = await fetchVerifiedArtistAlbumsForArtworkSwitcher({
        artistName: 'New Band',
        itunesArtistId: 707200,
        founded: '2022',
        discography: [{ albumName: 'Only EP', releaseYear: '2024', itunesCollectionId: 2001 }],
      });
      expect(sparseCovers.map((c) => c.collectionId)).toEqual([2002, 2001]);
    });

    it('renders unified zero-jump No preview cue across sleeved and sleeveless Selected Works rows with w-9 rail alignment', async () => {
      clearPreviewMemoryCacheForTests();
      const originalIO = (globalThis as any).IntersectionObserver;
      let ioCallback: ((entries: Array<{ isIntersecting: boolean }>) => void) | null = null;
      (globalThis as any).IntersectionObserver = class {
        constructor(cb: any) {
          ioCallback = cb;
        }
        observe() {}
        disconnect() {}
      };

      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('id=555111&entity=album')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                {
                  wrapperType: 'collection',
                  artistId: 555111,
                  artistName: 'Femi Kuti',
                  collectionId: 101,
                  collectionName: 'Shoki Remixed',
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/fk/101/100x100bb.jpg',
                  releaseDate: '1999-01-01T00:00:00Z',
                  trackCount: 8,
                },
              ],
            }),
          } as any;
        }
        // Confirm no playable preview tracks for both albums
        return {
          ok: true,
          status: 200,
          json: async () => ({ results: [] }),
        } as any;
      });

      const node: Node = {
        id: 'femi-kuti-ng',
        canonicalId: 'femi-kuti-ng',
        label: 'Femi Kuti',
        type: 'artist',
        group: 1,
      };
      const details: NodeDetails = {
        summary: 'Nigerian Afrobeat musician.',
        imageUrl: 'https://is1-ssl.mzstatic.com/fk/hero/600x600bb.jpg',
        itunesArtistId: 555111,
        heroItunesCollectionId: 101,
        details: { artist: 'Femi Kuti', genre: 'Afrobeat', style: 'Modern', origin: 'Nigeria', founded: '1986' },
        discography: [
          { albumName: 'Shoki Remixed', releaseYear: '1999', itunesCollectionId: 101 },
          { albumName: 'Fight to Win', releaseYear: '2001', itunesCollectionId: 202, isEssential: true },
        ],
        links: [],
      };

      try {
        render(
          <NodeDetailsCard
            node={node}
            details={details}
            isLoading={false}
            isGlobalLoading={false}
            graphData={{ nodes: [node], links: [] }}
            libraryArtists={[]}
            seedArtists={['Femi Kuti']}
            onAddArtist={vi.fn()}
            isSmallScreen={false}
            isPinned={false}
            onNodeClick={vi.fn()}
            onNavigate={vi.fn()}
            chatHistory={[]}
            isChatLoading={false}
            chatMode="instant"
            liveMessageCount={0}
            onAddToStack={vi.fn()}
            isActive={true}
          />
        );

        ioCallback?.([{ isIntersecting: true }]);
        await waitFor(() => {
          expect(screen.getByTestId('discography-sleeve-0')).toBeInTheDocument();
        });

        // Mixed sleeved + sleeveless rows share gap-2.5 and wrap the sleeveless circle button in w-9
        expect(screen.getByTestId('essential-listening-row-0').className).toContain('gap-2.5');
        expect(screen.getByTestId('essential-listening-row-1').className).toContain('gap-2.5');
        const circleBtn = screen.getByTestId('album-preview-btn-1') as HTMLButtonElement;
        expect(circleBtn.parentElement?.className).toContain('w-9');

        fireEvent.click(screen.getByTestId('album-preview-btn-0'));
        fireEvent.click(screen.getByTestId('album-preview-btn-1'));

        await waitFor(() => {
          const sleeveBtn = screen.getByTestId('album-preview-btn-0') as HTMLButtonElement;
          const sleevelessBtn = screen.getByTestId('album-preview-btn-1') as HTMLButtonElement;
          expect(sleeveBtn.disabled).toBe(true);
          expect(sleeveBtn.textContent).toBe('');
          expect(sleevelessBtn.disabled).toBe(true);
          expect(sleevelessBtn.textContent).toBe('');
          expect(sleevelessBtn.className).toContain('w-7 h-7');

          const cue0 = screen.getByTestId('album-no-preview-0');
          const cue1 = screen.getByTestId('album-no-preview-1');
          expect(cue0.textContent).toBe('No preview');
          expect(cue1.textContent).toBe('No preview');
          expect(cue0.className).toContain('print:hidden');
          expect(cue1.className).toContain('print:hidden');
        });
      } finally {
        fetchSpy.mockRestore();
        (globalThis as any).IntersectionObserver = originalIO;
      }
    });

    it('protects details.itunesArtistId from guest Track 1 overwrite and keeps Tony Allen sleeves intact', async () => {
      clearPreviewMemoryCacheForTests();
      const originalIO = (globalThis as any).IntersectionObserver;
      let ioCallback: ((entries: Array<{ isIntersecting: boolean }>) => void) | null = null;
      (globalThis as any).IntersectionObserver = class {
        constructor(cb: any) {
          ioCallback = cb;
        }
        observe() {}
        disconnect() {}
      };

      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('id=78950562&entity=song')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                {
                  wrapperType: 'collection',
                  artistId: 172278322,
                  artistName: 'Tony Allen',
                  collectionId: 78950562,
                  collectionName: 'HomeCooking',
                },
                {
                  wrapperType: 'track',
                  kind: 'song',
                  artistId: 42105591,
                  artistName: 'Damon Albarn, Tony Allen & ty',
                  collectionId: 78950562,
                  trackName: 'Every Season Featuring Damon Albarn & Ty',
                  previewUrl: 'https://audio-ssl.itunes.apple.com/every-season.m4a',
                },
                {
                  wrapperType: 'track',
                  kind: 'song',
                  artistId: 172278322,
                  artistName: 'Tony Allen',
                  collectionId: 78950562,
                  trackName: 'Home Cooking',
                  previewUrl: 'https://audio-ssl.itunes.apple.com/home-cooking.m4a',
                },
              ],
            }),
          } as any;
        }
        if (url.includes('id=172278322&entity=album')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                {
                  wrapperType: 'collection',
                  artistId: 172278322,
                  artistName: 'Tony Allen',
                  collectionId: 269902234,
                  collectionName: 'Nepa (Never Expect Power Always)',
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/ta/269902234/100x100bb.jpg',
                  releaseDate: '1984-01-01T00:00:00Z',
                  trackCount: 5,
                },
                {
                  wrapperType: 'collection',
                  artistId: 172278322,
                  artistName: 'Tony Allen',
                  collectionId: 78954255,
                  collectionName: 'Black Voices',
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/ta/78954255/100x100bb.jpg',
                  releaseDate: '1999-12-14T00:00:00Z',
                  trackCount: 7,
                },
                {
                  wrapperType: 'collection',
                  artistId: 172278322,
                  artistName: 'Tony Allen',
                  collectionId: 78950562,
                  collectionName: 'HomeCooking',
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/ta/78950562/100x100bb.jpg',
                  releaseDate: '2002-09-02T00:00:00Z',
                  trackCount: 10,
                },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
      });

      const node: Node = {
        id: 'tony-allen-ng',
        canonicalId: 'tony-allen-ng',
        label: 'Tony Allen',
        type: 'artist',
        group: 1,
      };
      const details: NodeDetails = {
        summary: 'Nigerian Afrobeat drummer.',
        imageUrl: 'https://is1-ssl.mzstatic.com/ta/78950562/600x600bb.jpg',
        itunesArtistId: 172278322,
        heroItunesCollectionId: 78950562,
        details: { artist: 'Tony Allen', genre: 'Afrobeat', style: 'Modern', origin: 'Nigeria', founded: '1968' },
        discography: [
          { albumName: 'Nepa (Never Expect Power Always)', releaseYear: '1984', itunesCollectionId: 269902234 },
          { albumName: 'Black Voices', releaseYear: '1999', itunesCollectionId: 78954255 },
          { albumName: 'HomeCooking', releaseYear: '2002', itunesCollectionId: 78950562 },
        ],
        links: [],
      };

      try {
        render(
          <NodeDetailsCard
            node={node}
            details={details}
            isLoading={false}
            isGlobalLoading={false}
            graphData={{ nodes: [node], links: [] }}
            libraryArtists={[]}
            seedArtists={['Tony Allen']}
            onAddArtist={vi.fn()}
            isSmallScreen={false}
            isPinned={false}
            onNodeClick={vi.fn()}
            onNavigate={vi.fn()}
            chatHistory={[]}
            isChatLoading={false}
            chatMode="instant"
            liveMessageCount={0}
            onAddToStack={vi.fn()}
            isActive={true}
          />
        );

        ioCallback?.([{ isIntersecting: true }]);

        await waitFor(() => {
          expect(screen.getByTestId('discography-sleeve-0')).toBeInTheDocument();
          expect(screen.getByTestId('discography-sleeve-1')).toBeInTheDocument();
          expect(screen.getByTestId('discography-sleeve-2')).toBeInTheDocument();
        });

        // Hero audio preview is lazy-on-tap (zero preview fetch before clicking Play)
        expect(details.previewTrackName).toBeUndefined();
        await act(async () => {
          screen.getByTestId('audio-preview-button').click();
          await new Promise((r) => setTimeout(r, 25));
        });

        expect(details.itunesArtistId).toBe(172278322);
        expect(details.previewTrackName).toBe('Home Cooking');
        expect(screen.queryByText('Everyday Robots')).toBeNull();
        expect(fetchSpy.mock.calls.some(([u]) => String(u).includes('42105591'))).toBe(false);
      } finally {
        fetchSpy.mockRestore();
        (globalThis as any).IntersectionObserver = originalIO;
      }
    });

    it('blocks mismatched-artist catalog backfill in buildUnifiedDiscographyWithCatalog and artwork switcher while allowing co-billed and alias names', async () => {
      const mismatchedDamonCatalog = [
        {
          normName: 'everydayrobots',
          rawName: 'Everyday Robots',
          collectionId: 796955158,
          artistName: 'Damon Albarn',
          artworkUrl100: 'https://is1-ssl.mzstatic.com/da/796955158/100x100bb.jpg',
          releaseDate: '2014-04-25T07:00:00Z',
          trackCount: 12,
        },
        {
          normName: 'drdee',
          rawName: 'Dr Dee',
          collectionId: 850579835,
          artistName: 'Damon Albarn',
          artworkUrl100: 'https://is1-ssl.mzstatic.com/da/850579835/100x100bb.jpg',
          releaseDate: '2014-04-11T07:00:00Z',
          trackCount: 18,
        },
      ];

      // Zero spine matches + zero artistName matches -> skip backfill completely
      const tonyClean = buildUnifiedDiscographyWithCatalog({
        artistName: 'Tony Allen',
        founded: '1968',
        discography: [
          { albumName: 'Nepa (Never Expect Power Always)', releaseYear: '1984', itunesCollectionId: 269902234 },
          { albumName: 'Black Voices', releaseYear: '1999', itunesCollectionId: 78954255 },
          { albumName: 'HomeCooking', releaseYear: '2002', itunesCollectionId: 78950562 },
        ],
        catalogEntries: mismatchedDamonCatalog,
      });
      expect(tonyClean.map((a) => a.albumName)).toEqual([
        'Nepa (Never Expect Power Always)',
        'Black Voices',
        'HomeCooking',
      ]);
      expect(tonyClean.some((a) => a.artworkUrl100)).toBe(false);

      // Co-billed ("Tony Allen & Africa 70") still allowed
      const cobilled = buildUnifiedDiscographyWithCatalog({
        artistName: 'Tony Allen',
        founded: '1968',
        discography: [{ albumName: 'Nepa (Never Expect Power Always)', releaseYear: '1984' }],
        catalogEntries: [
          {
            normName: 'progressjealousy',
            rawName: 'Progress, Jealousy',
            collectionId: 269911847,
            artistName: 'Tony Allen & Africa 70',
            artworkUrl100: 'https://is1-ssl.mzstatic.com/ta/269911847/100x100bb.jpg',
            releaseDate: '1979-03-04T08:00:00Z',
            trackCount: 10,
          },
        ],
      });
      expect(cobilled.some((a) => a.itunesCollectionId === 269911847)).toBe(true);

      // Geographic alias ("Darko US") still allowed
      const geoAlias = buildUnifiedDiscographyWithCatalog({
        artistName: 'Darko',
        founded: '2020',
        discography: [{ albumName: 'Debut', releaseYear: '2020' }],
        catalogEntries: [
          {
            normName: 'oni',
            rawName: 'Oni',
            collectionId: 990001,
            artistName: 'Darko US',
            artworkUrl100: 'https://is1-ssl.mzstatic.com/du/990001/100x100bb.jpg',
            releaseDate: '2022-06-24T00:00:00Z',
            trackCount: 12,
          },
        ],
      });
      expect(geoAlias.some((a) => a.itunesCollectionId === 990001)).toBe(true);

      // Artwork switcher sparse single-only fallback also blocks mismatched catalog
      clearPreviewMemoryCacheForTests();
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          results: [
            {
              wrapperType: 'collection',
              artistId: 42105591,
              artistName: 'Damon Albarn',
              collectionId: 1573249239,
              collectionName: 'Polaris - Single',
              artworkUrl100: 'https://is1-ssl.mzstatic.com/da/1573249239/100x100bb.jpg',
              releaseDate: '2021-07-06T07:00:00Z',
              trackCount: 2,
            },
          ],
        }),
      } as any);
      try {
        const switcherCovers = await fetchVerifiedArtistAlbumsForArtworkSwitcher({
          artistName: 'Tony Allen',
          itunesArtistId: 42105591,
          discography: [{ albumName: 'HomeCooking', releaseYear: '2002', itunesCollectionId: 78950562 }],
        });
        expect(switcherCovers).toEqual([]);
      } finally {
        fetchSpy.mockRestore();
      }
    });
  });
});
