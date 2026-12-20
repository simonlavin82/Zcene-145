import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import {
  searchWikimediaEditorialPhotos,
  isQualifyingWikimediaPhoto,
  scoreWikimediaPhotoCandidate,
  stripHtmlToPlainText,
  clearWikimediaPhotoCacheForTests,
} from '../services/wikimediaImageService';
import {
  fetchVerifiedArtistAlbumsForArtworkSwitcher,
  clearPreviewMemoryCacheForTests,
} from '../services/itunesPreviewService';
import { DetailsPanel, extractBlockArtistChips } from '../components/DetailsPanel';
import { audioController } from '../components/AudioPreviewPlayer';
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

      // 1-tap thumbnail inserts exact thumburl + artist caption into Tier 3 Zine images
      fireEvent.click(firstOption);
      expect(onUpdateZineImages).toHaveBeenCalledWith('scene-1', 0, {
        url: expect.stringContaining('https://upload.wikimedia.org/wikipedia/commons/thumb/'),
        caption: 'Glassjaw',
      });
    });
  });

  describe('Feature 2 (Option A): Strict Artist-Only Zine Block Chips', () => {
    it('excludes cached record labels even when artistNodes contains only artists', () => {
      const md = 'Beats from **Stones Throw**, **Warp**, and **Brainfeeder** alongside **J Dilla**.';
      const artistOnlyNodes: Node[] = [
        { id: 'j-dilla-us', canonicalId: 'j-dilla-us', label: 'J Dilla', type: 'artist', group: 1 },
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
        ['warp', {
          summary: 'British electronic label.',
          imageUrl: null as any,
          details: { artist: 'Warp', genre: 'IDM' },
          links: [],
        }],
        ['brainfeeder', {
          summary: 'LA independent label.',
          imageUrl: null as any,
          details: { artist: 'Brainfeeder', genre: 'Electronic' },
          links: [],
        }],
      ]);

      const chips = extractBlockArtistChips(md, artistOnlyNodes, cache);
      expect(chips.map((c) => c.name)).toEqual(['J Dilla']);
    });

    it('matches label suffix variants via normalizeLabelId and rejects them in DetailsPanel runtime', () => {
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
      expect(chips.map((c) => c.name)).toEqual(['Glassjaw']);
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

    it('renders swap button for owners on Deep Cuts (and Zine Edit Mode only), hides on guests/labels, and calls onSwapArtistArtwork + stops audio', async () => {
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

      // 3. Zine reading mode: hidden until Edit Mode is toggled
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
      expect(screen.queryByTestId('artist-artwork-swap-btn')).not.toBeInTheDocument();
      fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
      expect(screen.getByTestId('artist-artwork-swap-btn')).toBeInTheDocument();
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
});
