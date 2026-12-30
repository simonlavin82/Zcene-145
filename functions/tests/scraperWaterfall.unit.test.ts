import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { describe, it, expect, vi } from 'vitest';
import {
  scrapeImageUrlBackend,
  reconcileDiscographyWithITunes,
  filterConflatedArtistCollections,
  deduplicateDiscographyItems,
  cleanCollectionTitle,
  normalizeSymbolTitle,
  cleanSongQueryAlbumTitle,
  evaluateGenreMatch,
  evaluateGenreDistanceScore,
  isAppleElectronicHardcoreGenre,
  isCatalogCorroboratedNonHostileGenre,
  CATALOG_CORROBORATED_APPLE_GEOGRAPHIC_UMBRELLAS,
  normalizeGenreText,
  passesUncorroboratedEraGate,
  COMPILATION_COLLECTION_RE,
  selectBestArtistArtwork,
  selectBestArtistArtworkWithCollection,
  CURRENT_ITUNES_SCRAPE_VERSION,
  shouldRunRule38NotFoundUpgrade,
  shouldRunRule38ArtistNameUpgrade,
  resolveVerifiedItunesArtistDisplayName,
  resolveItunesCanonicalArtistNameBackend,
  verifySeedInItunesCatalogBackend,
  artistNamesMatchWithOptionalThe,
  isFrontmanBackingBandMatch,
  normalizeScraperArtistName,
  sanitizeTextOnlyDiscography,
  createItunesPacer,
  getArtistScrapeCapOptions,
  isCorroboratedDistributorHardcoreMistag,
  isVerifiedItunesArtworkUrl,
  isUnverifiedWikimediaUrl,
  sanitizeImageUrl,
  resolveGenreFamilies,
  parseClassicalComposerIdentity,
  matchesClassicalComposerCollection,
  scoreClassicalComposerCollection,
} from '../src/services/curatorService';
import {
  stripCountrySlug,
  extractTrailingCountryIso,
  resolveExpectedOriginIsos,
} from '../src/shared/isoCountries';
import { isCanonicalSeedMatch } from '../src/shared/multiSceneUtils';
import { CANONICAL_STYLES_FLAT } from '../src/types';

describe('Rule 38: Offline Unit Tests — Scraper Waterfall, Artwork Priority & iTunes Resilience', () => {
  it('Guardrails: Label entities bypass image scraping and retain catalog releases unchanged', async () => {
    const labelDiscography = [
      { albumName: 'Step 2 Rhythm', releaseYear: '2013' },
      { albumName: 'Pressure to Succeed', releaseYear: '2011' }
    ];
    const result = await scrapeImageUrlBackend(
      'Triple B Records',
      'label',
      'Hardcore Punk',
      'Triple B Records is an American independent record label based in Boston.',
      'Boston, USA',
      labelDiscography
    );

    expect(result.imageUrl).toBeNull();
    expect(result.reconciledDiscography).toEqual(labelDiscography);
  });

  describe('Unit: reconcileDiscographyWithITunes and cleanCollectionTitle', () => {
    it('cleanCollectionTitle strips structural noise, format markers, and edition suffixes', () => {
      expect(cleanCollectionTitle('To Live and Withstand - EP')).toBe('To Live and Withstand');
      expect(cleanCollectionTitle('Demo 2022 - Single')).toBe('Demo 2022');
      expect(cleanCollectionTitle('Phantom Limb [Remastered]')).toBe('Phantom Limb');
      expect(cleanCollectionTitle('Starfire (Deluxe Edition)')).toBe('Starfire');
      expect(cleanCollectionTitle('Live at Flywheel')).toBe('Live at Flywheel');
    });

    it('evaluateGenreDistanceScore prioritizes direct and keyword matches over umbrella bridges', () => {
      const punkScore = evaluateGenreDistanceScore('Punk', 'Hardcore Punk', '');
      const altScore = evaluateGenreDistanceScore('Alternative', 'Hardcore Punk', '');
      expect(punkScore).toBe(8);
      expect(altScore).toBe(3);
      expect(punkScore).toBeGreaterThan(altScore);
    });

    it('reconcileDiscographyWithITunes drops hallucinations and backfills real releases', () => {
      const mockITunesAlbums = [
        { wrapperType: 'collection', collectionName: 'To Live and Withstand - EP', releaseDate: '2023-04-14T07:00:00Z', trackCount: 5 },
        { wrapperType: 'collection', collectionName: 'Live at Flywheel', releaseDate: '2023-01-20T07:00:00Z', trackCount: 8 },
        { wrapperType: 'collection', collectionName: 'Demo 2022 - Single', releaseDate: '2022-06-03T07:00:00Z', trackCount: 3 }
      ];

      const llmInput = [
        { albumName: 'Demo', releaseYear: '2022' },
        { albumName: 'To Live and Die in New England', releaseYear: '2023' } // Hallucinated title
      ];

      const reconciled = reconcileDiscographyWithITunes(llmInput, mockITunesAlbums, 'Anklebiter');

      // Must not contain hallucinated title
      expect(reconciled.some(r => r.albumName === 'To Live and Die in New England')).toBe(false);
      // Must contain auto-corrected/backfilled real releases
      expect(reconciled.some(r => r.albumName === 'Demo 2022')).toBe(true);
      expect(reconciled.some(r => r.albumName === 'To Live and Withstand')).toBe(true);
      expect(reconciled.find(r => r.albumName === 'To Live and Withstand')?.releaseYear).toBe('2023');
    });

    it('Zero-Match Backfill Prohibition: reconcileDiscographyWithITunes returns [] when 0 releases match and does not backfill impostor albums', () => {
      const impostorItunesAlbums = [
        { wrapperType: 'collection', collectionName: 'Live from Snake River', releaseDate: '2025-10-11T07:00:00Z', trackCount: 9 },
        { wrapperType: 'collection', collectionName: '4 Decades', releaseDate: '2026-03-15T07:00:00Z', trackCount: 10 }
      ];

      const realLLMDiscography = [
        { albumName: 'Next Time From the Heart', releaseYear: '1988' },
        { albumName: 'When the World Stood Still', releaseYear: '1990' }
      ];

      const reconciled = reconcileDiscographyWithITunes(realLLMDiscography, impostorItunesAlbums, 'Reason to Believe');
      expect(reconciled).toEqual([]);
    });
  });

  describe('V45.10 Studio-Album Artwork Priority, Spacing-Collapsed Fallback & iTunes 403/429 Backoff', () => {
    it('selectBestArtistArtwork picks latest verified album when unflagged (Mondo cane 2010 over 1997 debut & OSTs) and prioritizes isEssential when flagged', () => {
      const mikePattonAlbums = [
        {
          wrapperType: 'collection',
          artistId: 2987396,
          collectionName: 'Crank: High Voltage (Original Motion Picture Soundtrack)',
          primaryGenreName: 'Soundtrack',
          releaseDate: '2009-04-07T07:00:00Z',
          trackCount: 32,
          artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music/crank/100x100bb.jpg',
        },
        {
          wrapperType: 'collection',
          artistId: 2987396,
          collectionName: 'The Place Beyond the Pines (Original Motion Picture Soundtrack)',
          primaryGenreName: 'Soundtrack',
          releaseDate: '2013-01-01T08:00:00Z',
          trackCount: 17,
          artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music/pines/100x100bb.jpg',
        },
        {
          wrapperType: 'collection',
          artistId: 2987396,
          collectionName: 'Adult Themes for Voice',
          primaryGenreName: 'Rock',
          releaseDate: '1997-04-22T07:00:00Z',
          trackCount: 34,
          artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music/adult-themes/100x100bb.jpg',
        },
        {
          wrapperType: 'collection',
          artistId: 2987396,
          collectionName: 'Mondo cane',
          primaryGenreName: 'Alternative',
          releaseDate: '2010-05-04T07:00:00Z',
          trackCount: 11,
          artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music/mondo-cane/100x100bb.jpg',
        },
      ];

      const reconciled = [
        { albumName: 'Adult Themes for Voice', releaseYear: '1997' },
        { albumName: 'Pranzo Oltranzista', releaseYear: '1997' },
        { albumName: 'Mondo cane', releaseYear: '2010' },
      ];

      const selectedLatest = selectBestArtistArtwork(mikePattonAlbums, reconciled);
      expect(selectedLatest).toBe('https://is1-ssl.mzstatic.com/image/thumb/Music/mondo-cane/600x600bb.jpg');

      const essentialReconciled = [
        { albumName: 'Adult Themes for Voice', releaseYear: '1997', isEssential: true },
        { albumName: 'Pranzo Oltranzista', releaseYear: '1997' },
        { albumName: 'Mondo cane', releaseYear: '2010' },
      ];
      const selectedEssential = selectBestArtistArtwork(mikePattonAlbums, essentialReconciled);
      expect(selectedEssential).toBe('https://is1-ssl.mzstatic.com/image/thumb/Music/adult-themes/600x600bb.jpg');
    });

    it('selectBestArtistArtwork deprioritizes Greatest Hits / Live / Single behind studio LPs, and falls back to soundtrack if only soundtracks exist', () => {
      const mixedAlbums = [
        {
          wrapperType: 'collection',
          collectionName: 'Greatest Hits',
          primaryGenreName: 'Rock',
          trackCount: 18,
          artworkUrl100: 'https://example.com/greatest/100x100bb.jpg',
        },
        {
          wrapperType: 'collection',
          collectionName: 'Live at the Fillmore',
          primaryGenreName: 'Rock',
          trackCount: 14,
          artworkUrl100: 'https://example.com/live/100x100bb.jpg',
        },
        {
          wrapperType: 'collection',
          collectionName: 'Lead Track - Single',
          primaryGenreName: 'Rock',
          trackCount: 1,
          artworkUrl100: 'https://example.com/single/100x100bb.jpg',
        },
        {
          wrapperType: 'collection',
          collectionName: 'Core Studio Record',
          primaryGenreName: 'Rock',
          trackCount: 11,
          artworkUrl100: 'https://example.com/studio/100x100bb.jpg',
        },
      ];

      expect(selectBestArtistArtwork(mixedAlbums, [])).toBe('https://example.com/studio/600x600bb.jpg');

      const soundtrackOnlyAlbums = [
        {
          wrapperType: 'collection',
          collectionName: 'Noir Film (Original Motion Picture Soundtrack)',
          primaryGenreName: 'Soundtrack',
          trackCount: 16,
          artworkUrl100: 'https://example.com/ost-only/100x100bb.jpg',
        },
      ];

      expect(selectBestArtistArtwork(soundtrackOnlyAlbums, [])).toBe('https://example.com/ost-only/600x600bb.jpg');
    });

    it('recovers spacing-collapsed LungLeg (artistId 2893998) when spaced query returns 0 hits, and recovers from transient HTTP 429 via retry', async () => {
      let lookupAttempts = 0;
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        // Spaced "Lung Leg" returns 0 hits -> triggers spacing-collapsed "LungLeg" fallback
        if (url.includes('term=Lung%20Leg&entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ resultCount: 0, results: [] }),
          } as any;
        }
        if (url.includes('term=LungLeg&entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              resultCount: 1,
              results: [
                {
                  wrapperType: 'artist',
                  artistId: 2893998,
                  artistName: 'Lung Leg',
                  primaryGenreName: 'Alternative',
                },
              ],
            }),
          } as any;
        }
        // Lookup simulates transient HTTP 429 on attempt 1, then HTTP 200 on retry
        if (url.includes('lookup?id=2893998&entity=album')) {
          lookupAttempts++;
          if (lookupAttempts === 1) {
            return { ok: false, status: 429, json: async () => ({}) } as any;
          }
          return {
            ok: true,
            status: 200,
            json: async () => ({
              resultCount: 3,
              results: [
                { wrapperType: 'artist', artistId: 2893998, artistName: 'Lung Leg' },
                {
                  wrapperType: 'collection',
                  artistId: 2893998,
                  collectionName: 'Girls (feat. Essential Logic) - Single',
                  primaryGenreName: 'Alternative',
                  releaseDate: '2025-10-24T07:00:00Z',
                  trackCount: 1,
                  artworkUrl100: 'https://example.com/girls-single/100x100bb.jpg',
                },
                {
                  wrapperType: 'collection',
                  artistId: 2893998,
                  collectionName: 'Maid to Minx',
                  primaryGenreName: 'Alternative',
                  releaseDate: '1999-05-11T07:00:00Z',
                  trackCount: 15,
                  artworkUrl100: 'https://example.com/maid-to-minx/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, json: async () => ({ resultCount: 0, results: [] }) } as any;
      });

      try {
        const result = await scrapeImageUrlBackend(
          'Lung Leg',
          'artist',
          'Indie Rock',
          'Lung Leg was a 1990s Scottish indie rock band from Glasgow.',
          'Glasgow, United Kingdom',
          [{ albumName: 'Maid to Minx', releaseYear: '1997' }],
          'gb'
        );

        expect(lookupAttempts).toBe(2);
        expect(result.itunesArtistId).toBe(2893998);
        expect(result.imageUrl).toBe('https://example.com/maid-to-minx/600x600bb.jpg');
        expect(result.reconciledDiscography.some((d) => d.albumName === 'Maid to Minx')).toBe(true);
      } finally {
        fetchSpy.mockRestore();
      }
    });
  });

  describe('V45.17 Rule 38 itunesCollectionId Stamping & Holiday Artwork Penalty', () => {
    it('reconcileDiscographyWithITunes stamps optional itunesCollectionId on matched and backfilled releases, and omits it when absent', () => {
      const mockITunesAlbums = [
        {
          wrapperType: 'collection',
          collectionId: 1485042718,
          collectionName: 'No Control',
          releaseDate: '1989-11-02T08:00:00Z',
          trackCount: 15,
        },
        {
          wrapperType: 'collection',
          collectionId: 1485042900,
          collectionName: 'Suffer (Remastered)',
          releaseDate: '1988-09-08T07:00:00Z',
          trackCount: 15,
        },
        {
          wrapperType: 'collection',
          collectionName: 'Against the Grain', // No collectionId provided
          releaseDate: '1990-11-23T08:00:00Z',
          trackCount: 17,
        },
      ];

      const llmInput = [
        { albumName: 'No Control', releaseYear: '1989' },
      ];

      const reconciled = reconcileDiscographyWithITunes(llmInput, mockITunesAlbums, 'Bad Religion');

      const noControl = reconciled.find((r) => r.albumName === 'No Control');
      const suffer = reconciled.find((r) => r.albumName === 'Suffer');
      const against = reconciled.find((r) => r.albumName === 'Against the Grain');

      expect(noControl?.itunesCollectionId).toBe(1485042718);
      expect(suffer?.itunesCollectionId).toBe(1485042900);
      expect(against).toBeDefined();
      expect('itunesCollectionId' in (against || {})).toBe(false);
    });

    it('selectBestArtistArtwork penalizes holiday/seasonal albums (Christmas Songs) even without reconciledDiscography while preserving holiday-only fallback', () => {
      const badReligionAlbums = [
        {
          wrapperType: 'collection',
          artistId: 2568989,
          collectionId: 1485077777,
          collectionName: 'Christmas Songs',
          primaryGenreName: 'Holiday',
          releaseDate: '2013-10-29T07:00:00Z',
          trackCount: 9,
          artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/christmas/100x100bb.jpg',
        },
        {
          wrapperType: 'collection',
          artistId: 2568989,
          collectionId: 1485042700,
          collectionName: 'How Could Hell Be Any Worse?',
          primaryGenreName: 'Punk',
          releaseDate: '1982-01-19T08:00:00Z',
          trackCount: 14,
          artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/how-could-hell/100x100bb.jpg',
        },
      ];

      // Even with empty reconciledDiscography and Christmas Songs at index 0, studio LP MUST win
      expect(selectBestArtistArtwork(badReligionAlbums, [])).toBe(
        'https://is1-ssl.mzstatic.com/image/thumb/how-could-hell/600x600bb.jpg'
      );

      // Holiday title marker with non-Holiday genre (e.g., Punk) must also be penalized
      const punkTaggedXmas = [
        {
          wrapperType: 'collection',
          collectionName: 'A Punk Xmas Special',
          primaryGenreName: 'Punk',
          trackCount: 10,
          artworkUrl100: 'https://example.com/xmas/100x100bb.jpg',
        },
        {
          wrapperType: 'collection',
          collectionName: 'No Control',
          primaryGenreName: 'Punk',
          trackCount: 15,
          artworkUrl100: 'https://example.com/no-control/100x100bb.jpg',
        },
      ];
      expect(selectBestArtistArtwork(punkTaggedXmas, [])).toBe('https://example.com/no-control/600x600bb.jpg');

      // Graceful fallback: if an artist ONLY has holiday releases, still return its cover
      const holidayOnlyAlbums = [
        {
          wrapperType: 'collection',
          collectionName: 'Yuletide Noel Classics',
          primaryGenreName: 'Holiday',
          trackCount: 12,
          artworkUrl100: 'https://example.com/yuletide/100x100bb.jpg',
        },
      ];
      expect(selectBestArtistArtwork(holidayOnlyAlbums, [])).toBe('https://example.com/yuletide/600x600bb.jpg');
    });
  });

  describe('V47.8 Rule 38: Tier 3B Album-Anchored Fallback, Conflation Guard & One-Time Upgrade', () => {
    it('1. Tier 3B album-anchored entity=song recovery rescues buried bare-name artists and caps at 3 album queries', async () => {
      const songQueries: string[] = [];
      const fetchSpy = vi.spyOn(global, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        // Bare artist search & Tier 2 geographic search both miss (buried homonym)
        if (url.includes('entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 9001, artistName: 'Exhibition Tribute', primaryGenreName: 'Pop' },
              ],
            }),
          } as any;
        }
        // Tier 3B album-anchored entity=song query
        if (url.includes('entity=song&limit=15')) {
          songQueries.push(url);
          if (url.includes('The%20Last%20Laugh')) {
            return {
              ok: true,
              status: 200,
              json: async () => ({
                results: [
                  {
                    wrapperType: 'track',
                    kind: 'song',
                    artistId: 1511350574,
                    artistName: 'Exhibition',
                    collectionId: 1670765896,
                    collectionName: 'The Last Laugh',
                    primaryGenreName: 'Punk',
                    releaseDate: '2023-02-17T08:00:00Z',
                    previewUrl: 'https://audio-ssl.itunes.apple.com/last-laugh.m4a',
                  },
                ],
              }),
            } as any;
          }
          return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
        }
        if (url.includes('lookup?id=1511350574&entity=album')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 1511350574, artistName: 'Exhibition', primaryGenreName: 'Punk' },
                {
                  wrapperType: 'collection',
                  artistId: 1511350574,
                  collectionId: 1670765896,
                  collectionName: 'The Last Laugh',
                  primaryGenreName: 'Punk',
                  releaseDate: '2023-02-17T08:00:00Z',
                  trackCount: 10,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/exhibition/last-laugh/100x100bb.jpg',
                },
                {
                  wrapperType: 'collection',
                  artistId: 1511350574,
                  collectionId: 1587594003,
                  collectionName: "You'll Be Next - EP",
                  primaryGenreName: 'Punk',
                  releaseDate: '2021-10-01T07:00:00Z',
                  trackCount: 4,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/exhibition/youll-be-next/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
      });

      try {
        // Supply 5 non-generic albums to verify Tier 3B strictly caps at 4 queries (V47.12)
        const result = await scrapeImageUrlBackend(
          'Exhibition',
          'artist',
          'Hardcore Punk',
          'Buffalo NY metallic hardcore band on Triple B Records.',
          'Buffalo, USA',
          [
            { albumName: 'Unindexed Promo Tape', releaseYear: '2020' },
            { albumName: 'The Last Laugh', releaseYear: '2023' },
            { albumName: 'Another Unindexed Split', releaseYear: '2022' },
            { albumName: 'Third Unindexed Tape', releaseYear: '2022' },
            { albumName: 'Fifth Release Beyond Cap', releaseYear: '2024' },
          ],
          'us',
          '2021'
        );

        expect(songQueries.length).toBe(4);
        expect(songQueries.some((u) => u.includes('Fifth%20Release'))).toBe(false);
        expect(result.itunesArtistId).toBe(1511350574);
        expect(result.imageUrl).toBe('https://is1-ssl.mzstatic.com/exhibition/last-laugh/600x600bb.jpg');
        expect(result.reconciledDiscography.some((d) => d.albumName === 'The Last Laugh' && d.itunesCollectionId === 1670765896)).toBe(true);
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('2. Tier 3B fail-closed guards reject Various Artists, substring artists, hostile genres, year drift & multi-artistId ambiguity', async () => {
      const fetchSpy = vi.spyOn(global, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('entity=musicArtist')) {
          return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
        }
        if (url.includes('entity=song&limit=15')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                // Various Artists must be rejected
                {
                  wrapperType: 'track',
                  kind: 'song',
                  artistId: 36270,
                  artistName: 'Various Artists',
                  collectionName: 'The Last Laugh',
                  primaryGenreName: 'Punk',
                  releaseDate: '2023-02-17T08:00:00Z',
                },
                // Substring / tribute artist must be rejected
                {
                  wrapperType: 'track',
                  kind: 'song',
                  artistId: 88801,
                  artistName: 'Exhibition Tribute Band',
                  collectionName: 'The Last Laugh',
                  primaryGenreName: 'Punk',
                  releaseDate: '2023-02-17T08:00:00Z',
                },
                // Hostile genre must be rejected
                {
                  wrapperType: 'track',
                  kind: 'song',
                  artistId: 88802,
                  artistName: 'Exhibition',
                  collectionName: 'The Last Laugh',
                  primaryGenreName: 'Classical',
                  releaseDate: '2023-02-17T08:00:00Z',
                },
                // Release-year drift (>2 years) & pre-formation must be rejected
                {
                  wrapperType: 'track',
                  kind: 'song',
                  artistId: 88803,
                  artistName: 'Exhibition',
                  collectionName: 'The Last Laugh',
                  primaryGenreName: 'Punk',
                  releaseDate: '2015-01-01T08:00:00Z',
                },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
      });

      try {
        const rejected = await scrapeImageUrlBackend(
          'Exhibition',
          'artist',
          'Hardcore Punk',
          'Buffalo NY hardcore band.',
          'Buffalo, USA',
          [{ albumName: 'The Last Laugh', releaseYear: '2023' }],
          'us',
          '2021'
        );
        expect(rejected).toEqual({
          imageUrl: null,
          reconciledDiscography: [{ albumName: 'The Last Laugh', releaseYear: '2023' }],
          itunesArtistId: null,
        });
      } finally {
        fetchSpy.mockRestore();
      }

      // Ambiguous multi-artistId collision on the same query must fail closed to Tier 4
      const ambigSpy = vi.spyOn(global, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('entity=musicArtist')) {
          return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
        }
        if (url.includes('entity=song&limit=15')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                {
                  wrapperType: 'track',
                  kind: 'song',
                  artistId: 111111,
                  artistName: 'Exhibition',
                  collectionName: 'The Last Laugh',
                  primaryGenreName: 'Punk',
                  releaseDate: '2023-02-17T08:00:00Z',
                },
                {
                  wrapperType: 'track',
                  kind: 'song',
                  artistId: 222222,
                  artistName: 'Exhibition',
                  collectionName: 'The Last Laugh',
                  primaryGenreName: 'Punk',
                  releaseDate: '2023-03-01T08:00:00Z',
                },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
      });

      try {
        const ambigResult = await scrapeImageUrlBackend(
          'Exhibition',
          'artist',
          'Hardcore Punk',
          'Buffalo NY hardcore band.',
          'Buffalo, USA',
          [{ albumName: 'The Last Laugh', releaseYear: '2023' }],
          'us',
          '2021'
        );
        expect(ambigResult).toEqual({
          imageUrl: null,
          reconciledDiscography: [{ albumName: 'The Last Laugh', releaseYear: '2023' }],
          itunesArtistId: null,
        });
      } finally {
        ambigSpy.mockRestore();
      }
    });

    it('3. Exact #1511350574 Exhibition conflated catalog defense strips 1994-2003 Christian/New Age 1-track singles and surfaces Punk LP/EPs', () => {
      const exhibitionConflatedCatalog = [
        // 4 genuine Buffalo hardcore Punk releases
        {
          wrapperType: 'collection',
          artistId: 1511350574,
          collectionId: 1670765896,
          collectionName: 'The Last Laugh',
          primaryGenreName: 'Punk',
          releaseDate: '2023-02-17T08:00:00Z',
          trackCount: 10,
          artworkUrl100: 'https://is1-ssl.mzstatic.com/exhibition/last-laugh/100x100bb.jpg',
        },
        {
          wrapperType: 'collection',
          artistId: 1511350574,
          collectionId: 1666377208,
          collectionName: 'On the Run - EP',
          primaryGenreName: 'Punk',
          releaseDate: '2023-01-20T08:00:00Z',
          trackCount: 4,
          artworkUrl100: 'https://is1-ssl.mzstatic.com/exhibition/on-the-run/100x100bb.jpg',
        },
        {
          wrapperType: 'collection',
          artistId: 1511350574,
          collectionId: 1587594003,
          collectionName: "You'll Be Next - EP",
          primaryGenreName: 'Punk',
          releaseDate: '2021-10-01T07:00:00Z',
          trackCount: 4,
          artworkUrl100: 'https://is1-ssl.mzstatic.com/exhibition/youll-be-next/100x100bb.jpg',
        },
        {
          wrapperType: 'collection',
          artistId: 1511350574,
          collectionId: 1641164901,
          collectionName: 'Back For More - Single',
          primaryGenreName: 'Punk',
          releaseDate: '2022-08-24T07:00:00Z',
          trackCount: 3,
          artworkUrl100: 'https://is1-ssl.mzstatic.com/exhibition/back-for-more/100x100bb.jpg',
        },
        // Merged/conflated Apple Music 1994-2003 Christian & New Age 1-track singles
        {
          wrapperType: 'collection',
          artistId: 1511350574,
          collectionId: 1851895731,
          collectionName: 'Etude of Memory - Single',
          primaryGenreName: 'New Age',
          releaseDate: '1994-05-01T07:00:00Z',
          trackCount: 1,
          artworkUrl100: 'https://is1-ssl.mzstatic.com/conflated/etude/100x100bb.jpg',
        },
        {
          wrapperType: 'collection',
          artistId: 1511350574,
          collectionId: 1851886828,
          collectionName: 'Stranger - Single',
          primaryGenreName: 'New Age',
          releaseDate: '1996-04-01T08:00:00Z',
          trackCount: 1,
          artworkUrl100: 'https://is1-ssl.mzstatic.com/conflated/stranger/100x100bb.jpg',
        },
        {
          wrapperType: 'collection',
          artistId: 1511350574,
          collectionId: 1864404156,
          collectionName: 'American Life - Single',
          primaryGenreName: 'Christian',
          releaseDate: '2003-11-04T08:00:00Z',
          trackCount: 1,
          artworkUrl100: 'https://is1-ssl.mzstatic.com/conflated/american-life/100x100bb.jpg',
        },
      ];

      const sanityContext = {
        genre: 'Hardcore Punk',
        summary: 'Buffalo NY hardcore punk band on Triple B Records.',
        foundedYear: '2021',
      };

      const reconciled = reconcileDiscographyWithITunes([], exhibitionConflatedCatalog, 'Exhibition', sanityContext);
      const titles = reconciled.map((r) => r.albumName);

      expect(titles).toEqual(["You'll Be Next", 'On the Run', 'The Last Laugh']);
      expect(reconciled.find((r) => r.albumName === 'The Last Laugh')?.itunesCollectionId).toBe(1670765896);
      expect(titles).not.toContain('Etude of Memory');
      expect(titles).not.toContain('Stranger');
      expect(titles).not.toContain('American Life');
      expect(titles).not.toContain('Back For More');

      const heroArtwork = selectBestArtistArtwork(exhibitionConflatedCatalog, reconciled, sanityContext);
      expect(heroArtwork).not.toContain('conflated');
      expect(heroArtwork).toContain('exhibition');
    });

    it('4. Generic-only "Demo" Tier 1 safeguard preserves clear Tier 1 Genre-Distance winner while non-generic wrong titles still fail Mandatory Catalog Corroboration', async () => {
      const fetchSpy = vi.spyOn(global, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('term=Exhibition&entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 1511350574, artistName: 'Exhibition', primaryGenreName: 'Punk' },
                { wrapperType: 'artist', artistId: 5903214, artistName: 'Exhibition', primaryGenreName: 'Rock' },
              ],
            }),
          } as any;
        }
        if (url.includes('lookup?id=1511350574&entity=album')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 1511350574, artistName: 'Exhibition', primaryGenreName: 'Punk' },
                {
                  wrapperType: 'collection',
                  artistId: 1511350574,
                  collectionId: 1670765896,
                  collectionName: 'The Last Laugh',
                  primaryGenreName: 'Punk',
                  releaseDate: '2023-02-17T08:00:00Z',
                  trackCount: 10,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/exhibition/last-laugh/100x100bb.jpg',
                },
                {
                  wrapperType: 'collection',
                  artistId: 1511350574,
                  collectionId: 1587594003,
                  collectionName: "You'll Be Next - EP",
                  primaryGenreName: 'Punk',
                  releaseDate: '2021-10-01T07:00:00Z',
                  trackCount: 4,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/exhibition/youll-be-next/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }
        if (url.includes('term=Reason%20to%20Believe&entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 999999, artistName: 'Reason to Believe', primaryGenreName: 'Punk' },
              ],
            }),
          } as any;
        }
        if (url.includes('lookup?id=999999&entity=album')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                {
                  wrapperType: 'collection',
                  artistId: 999999,
                  collectionId: 555555,
                  collectionName: 'Live from Snake River',
                  primaryGenreName: 'Punk',
                  releaseDate: '2025-10-11T07:00:00Z',
                  trackCount: 9,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/impostor/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
      });

      try {
        // Generic-only "Demo" must NOT sabotage clear Tier 1 Genre-Distance winner (Punk=8 vs Rock=3)
        const demoSafeResult = await scrapeImageUrlBackend(
          'Exhibition',
          'artist',
          'Hardcore Punk',
          'Buffalo NY hardcore punk band.',
          'Buffalo, USA',
          [{ albumName: 'Demo', releaseYear: '2020' }],
          'us',
          '2021'
        );
        expect(demoSafeResult.itunesArtistId).toBe(1511350574);
        expect(demoSafeResult.imageUrl).toContain('exhibition');
        expect(demoSafeResult.reconciledDiscography.some((d) => d.albumName === 'The Last Laugh')).toBe(true);

        // Non-generic wrong/unindexed titles MUST still fail Mandatory Catalog Corroboration (Reason to Believe defense)
        const uncorroboratedResult = await scrapeImageUrlBackend(
          'Reason to Believe',
          'artist',
          'Hardcore Punk',
          'Classic 1980s California melodic hardcore band.',
          'California, USA',
          [{ albumName: 'Next Time From the Heart', releaseYear: '1988' }],
          'us',
          '1986'
        );
        expect(uncorroboratedResult).toEqual({
          imageUrl: null,
          reconciledDiscography: [{ albumName: 'Next Time From the Heart', releaseYear: '1988' }],
          itunesArtistId: null,
        });
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('5. Step 2 itunesScrapeVersion: 4 one-time $0.00 upgrade runs once for anchored legacy not-found artists, never loops, and leaves healOrphanedAsset untouched', () => {
      expect(CURRENT_ITUNES_SCRAPE_VERSION).toBe(4);

      // Legacy artist doc with not-found and valid founded year (or qualifying discography) -> eligible
      expect(shouldRunRule38NotFoundUpgrade({ imageUrl: 'not-found', discography: [], details: { founded: '2021' } }, false)).toBe(true);
      expect(shouldRunRule38NotFoundUpgrade({ imageUrl: 'not-found', itunesScrapeVersion: 1, details: { founded: '1993' } }, false)).toBe(true);
      expect(shouldRunRule38NotFoundUpgrade({ imageUrl: 'not-found', itunesScrapeVersion: 2, details: { founded: '1994' } }, false)).toBe(true);
      expect(shouldRunRule38NotFoundUpgrade({ imageUrl: 'not-found', discography: [{ albumName: 'The Last Laugh', releaseYear: '2023' }] }, false)).toBe(true);

      // Unanchored legacy doc with empty discography AND missing founded year -> strictly bypassed (V47.9)
      expect(shouldRunRule38NotFoundUpgrade({ imageUrl: 'not-found', discography: [] }, false)).toBe(false);
      expect(shouldRunRule38NotFoundUpgrade({ imageUrl: 'not-found', itunesScrapeVersion: 1, details: { founded: 'Unknown' } }, false)).toBe(false);

      // Already stamped v3 -> strictly bypassed (no repeat scraping on genuinely unindexed underground bands)
      expect(shouldRunRule38NotFoundUpgrade({ imageUrl: 'not-found', itunesScrapeVersion: 3, details: { founded: '2021' } }, false)).toBe(false);

      // Already has verified https:// imageUrl -> strictly bypassed
      expect(shouldRunRule38NotFoundUpgrade({ imageUrl: 'https://is1-ssl.mzstatic.com/art/600x600bb.jpg', details: { founded: '2021' } }, false)).toBe(false);

      // Label entities -> strictly bypassed
      expect(shouldRunRule38NotFoundUpgrade({ imageUrl: 'not-found', details: { founded: '2007' } }, true)).toBe(false);

      // Verify Step 2 wiring in processCurationJob.ts and 1:1 scrape-version stamping (without sweep upgrades) in healOrphanedAsset.ts
      const workerSrc = fs.readFileSync(path.resolve(__dirname, '../src/processCurationJob.ts'), 'utf-8');
      const jitSrc = fs.readFileSync(path.resolve(__dirname, '../src/healOrphanedAsset.ts'), 'utf-8');
      expect(workerSrc).toContain('shouldRunRule38NotFoundUpgrade(details, isLabel)');
      expect(workerSrc).toContain('details.itunesScrapeVersion = CURRENT_ITUNES_SCRAPE_VERSION');
      expect(jitSrc).toContain('synthesizedDetails.itunesScrapeVersion = CURRENT_ITUNES_SCRAPE_VERSION');
      expect(jitSrc).not.toContain('shouldRunRule38NotFoundUpgrade');
      expect(jitSrc).not.toContain('shouldRunRule38ArtistNameUpgrade');
    });
  });

  describe('V47.9 Rule 38 Guard Hardening: Apple Electronic "Hardcore", Uncorroborated Debut-Era Gate & Empty-Catalog Fail-Closed', () => {
    it('1. Apple bare "Hardcore" maps exclusively to Electronic/Dance/Gabber and blocks panic-us (#15241026) false positive', async () => {
      expect(isAppleElectronicHardcoreGenre('Hardcore')).toBe(true);
      expect(isAppleElectronicHardcoreGenre('Hardcore Punk')).toBe(false);

      // Non-electronic hardcore subgenres must NEVER match bare Apple "Hardcore" (even with "hardcore" in summary)
      const nonElectronicGenres = [
        'Hardcore Punk',
        'Post-Hardcore',
        'Melodic Hardcore',
        'Youth Crew Hardcore',
        'Metalcore',
        'Hardcore Rap',
      ];
      for (const zceneGenre of nonElectronicGenres) {
        expect(evaluateGenreMatch('Hardcore', zceneGenre, 'Seminal hardcore band from Boston.')).toBe(false);
        expect(evaluateGenreDistanceScore('Hardcore', zceneGenre, 'Seminal hardcore band from Boston.')).toBe(0);
      }

      // Authentic Electronic/Gabber/Happy Hardcore artists STILL match bare Apple "Hardcore"
      expect(evaluateGenreMatch('Hardcore', 'Gabber / Happy Hardcore', '')).toBe(true);
      expect(evaluateGenreDistanceScore('Hardcore', 'Gabber / Happy Hardcore', '')).toBe(10);
      expect(evaluateGenreMatch('Hardcore', 'Electronic', '')).toBe(true);
      expect(evaluateGenreDistanceScore('Hardcore', 'Electronic', '')).toBe(8);

      // Zero regressions on real hardcore punk bands tagged "Punk" / "Rock" / "Alternative" by Apple
      expect(evaluateGenreMatch('Punk', 'Hardcore Punk', '')).toBe(true);
      expect(evaluateGenreDistanceScore('Punk', 'Hardcore Punk', '')).toBe(8);
      expect(evaluateGenreMatch('Punk', 'Youth Crew Hardcore', '')).toBe(true);
      expect(evaluateGenreMatch('Alternative', 'Hardcore Punk', '')).toBe(true);

      // Full panic-us offline scrape regression: #15241026 ('Hardcore' Gabber DJ) must NOT win Tier 1 Genre-Distance
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('term=Panic&entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 15241026, artistName: 'Panic', primaryGenreName: 'Hardcore' },
                { wrapperType: 'artist', artistId: 200001, artistName: 'Panic', primaryGenreName: 'Rock' },
                { wrapperType: 'artist', artistId: 200002, artistName: 'Panic', primaryGenreName: 'Alternative' },
              ],
            }),
          } as any;
        }
        if (url.includes('lookup?id=15241026&entity=album')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                {
                  wrapperType: 'collection',
                  artistId: 15241026,
                  collectionId: 1728272549,
                  collectionName: 'Early Rave Addict',
                  primaryGenreName: 'Hardcore',
                  releaseDate: '2024-05-01T07:00:00Z',
                  trackCount: 6,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/panic-gabber/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
      });

      try {
        const result = await scrapeImageUrlBackend(
          'Panic',
          'artist',
          'Hardcore Punk',
          'Panic was a Boston hardcore punk band founded in 2000 on Bridge Nine Records.',
          'Boston, USA',
          [],
          'us',
          '2000'
        );
        expect(result).toEqual({ imageUrl: null, reconciledDiscography: [], itunesArtistId: null });
      } finally {
        fetchSpy.mockRestore();
      }

      // Locked distributor-mistag rescue inside filterConflatedArtistCollections / reconcileDiscographyWithITunes:
      // On a verified Madball catalog (genreMatched.length > 0), rescues "Hold It Down" (2000, mistagged "Hardcore")
      // while rejecting uncorroborated Gabber singles, hallucinated LLM titles, year mismatches, non-hardcore artists,
      // and all-Gabber catalogs (genreMatched.length === 0).
      const madballCatalog = [
        {
          wrapperType: 'collection',
          artistId: 7255611,
          collectionId: 214479221,
          collectionName: 'Demonstrating My Style',
          primaryGenreName: 'Rock',
          releaseDate: '1996-07-02T07:00:00Z',
          trackCount: 14,
        },
        {
          wrapperType: 'collection',
          artistId: 7255611,
          collectionId: 1702060545,
          collectionName: 'Hold It Down',
          primaryGenreName: 'Hardcore',
          releaseDate: '2000-06-20T07:00:00Z',
          trackCount: 15,
        },
        {
          wrapperType: 'collection',
          artistId: 7255611,
          collectionId: 999999001,
          collectionName: 'Early Rave Terror',
          primaryGenreName: 'Hardcore',
          releaseDate: '2000-05-01T07:00:00Z',
          trackCount: 8,
        },
      ];
      const madballLlmDisco = [
        { albumName: 'Demonstrating My Style', releaseYear: '1996' },
        { albumName: 'Hold It Down', releaseYear: '2000' },
        { albumName: 'Look at Still', releaseYear: '1998' },
      ];
      const reconciledMadball = reconcileDiscographyWithITunes(
        madballLlmDisco,
        madballCatalog,
        'Madball',
        { genre: 'Hardcore Punk', summary: 'New York hardcore band formed in 1988.', foundedYear: '1988' }
      );
      expect(reconciledMadball.map((d) => d.albumName)).toEqual(['Demonstrating My Style', 'Hold It Down']);
      expect(reconciledMadball[1].itunesCollectionId).toBe(1702060545);

      // Lock #3 (year lock): >1 year drift blocks mistag rescue
      const yearMismatchFiltered = filterConflatedArtistCollections(
        madballCatalog,
        { genre: 'Hardcore Punk', summary: 'NYHC', foundedYear: '1988' },
        [{ albumName: 'Hold It Down', releaseYear: '2005' }]
      );
      expect(yearMismatchFiltered.map((a) => a.collectionName)).toEqual(['Demonstrating My Style']);

      // Lock #2 (punk/metal hardcore context lock): non-hardcore genre/summary blocks mistag rescue
      const nonHardcoreFiltered = filterConflatedArtistCollections(
        madballCatalog,
        { genre: 'Indie Rock', summary: 'British guitar band.', foundedYear: '1988' },
        [{ albumName: 'Hold It Down', releaseYear: '2000' }]
      );
      expect(nonHardcoreFiltered.map((a) => a.collectionName)).toEqual(['Demonstrating My Style']);

      // Verified-catalog lock (genreMatched.length > 0): all-Gabber catalog MUST NOT rescue even with exact title+year
      const allGabberCatalog = madballCatalog.filter((a) => a.primaryGenreName === 'Hardcore');
      const allGabberFiltered = filterConflatedArtistCollections(
        allGabberCatalog,
        { genre: 'Hardcore Punk', summary: 'NYHC', foundedYear: '1988' },
        [{ albumName: 'Hold It Down', releaseYear: '2000' }]
      );
      expect(allGabberFiltered).toEqual([]);
    });

    it('2. passesUncorroboratedEraGate enforces both debut-era ceiling (<=10 yrs), pre-formation floor (>=founded-1), non-empty catalog, and valid foundedYear', () => {
      // Valid debut-era lags
      expect(passesUncorroboratedEraGate([{ albumName: "You'll Be Next", releaseYear: '2021' }], '2021')).toBe(true);
      expect(passesUncorroboratedEraGate([{ albumName: 'Stereo', releaseYear: '1997' }], '1993')).toBe(true);
      expect(passesUncorroboratedEraGate([{ albumName: 'Pre-Formation Promo', releaseYear: '1992' }], '1993')).toBe(true);
      expect(passesUncorroboratedEraGate([{ albumName: 'Ten Year Debut', releaseYear: '2003' }], '1993')).toBe(true);

      // Exceeds 10-year debut-era ceiling
      expect(passesUncorroboratedEraGate([{ albumName: 'Through the Wreckage EP', releaseYear: '2010' }], '1996')).toBe(false);
      expect(passesUncorroboratedEraGate([{ albumName: 'Absolute Clarity', releaseYear: '2016' }], '1995')).toBe(false);
      expect(passesUncorroboratedEraGate([{ albumName: 'Declaration Of Faith / The Empty Sea', releaseYear: '2026' }], '2001')).toBe(false);
      expect(passesUncorroboratedEraGate([{ albumName: 'Live from Snake River', releaseYear: '2025' }], '1986')).toBe(false);

      // Violates pre-formation floor (< founded - 1, older homonym)
      expect(passesUncorroboratedEraGate([{ albumName: '1995 Homonym LP', releaseYear: '1995' }], '2021')).toBe(false);

      // Empty reconciled catalog or missing/invalid foundedYear fails closed
      expect(passesUncorroboratedEraGate([], '2012')).toBe(false);
      expect(passesUncorroboratedEraGate([{ albumName: 'Some LP', releaseYear: '2021' }], undefined)).toBe(false);
      expect(passesUncorroboratedEraGate([{ albumName: 'Some LP', releaseYear: '2021' }], 'Unknown')).toBe(false);
    });

    it('3. Uncorroborated debut-era gate rejects reason-to-believe-us, sunrise-pl, hands-tied-us, zwan-us, pre-formation homonyms & missing foundedYear', async () => {
      const falsePositiveCases = [
        {
          name: 'Reason To Believe',
          genre: 'Hardcore Punk',
          origin: 'Orange County, California, USA',
          iso: 'us',
          founded: '1986',
          artistId: 1832738374,
          itunesGenre: 'Rock',
          albumName: 'Live from Snake River',
          releaseDate: '2025-10-11T07:00:00Z',
        },
        {
          name: 'Sunrise',
          genre: 'Metalcore',
          origin: 'Poznań, Poland',
          iso: 'pl',
          founded: '1995',
          artistId: 1490229573,
          itunesGenre: 'Metal',
          albumName: 'Absolute Clarity (Japan Edition)',
          releaseDate: '2016-01-15T08:00:00Z',
        },
        {
          name: 'Hands Tied',
          genre: 'Hardcore Punk',
          origin: 'New Jersey, USA',
          iso: 'us',
          founded: '1996',
          artistId: 39275704,
          itunesGenre: 'Alternative',
          albumName: 'Through the Wreckage EP',
          releaseDate: '2010-05-01T07:00:00Z',
        },
        {
          name: 'Zwan',
          genre: 'Alternative Rock',
          origin: 'Chicago, USA',
          iso: 'us',
          founded: '2001',
          artistId: 2092397,
          itunesGenre: 'Rock',
          albumName: 'Declaration Of Faith / The Empty Sea',
          releaseDate: '2026-01-01T08:00:00Z',
        },
        {
          // Pre-formation floor check: modern 2021 band vs 1995 homonym (-26 yrs)
          name: 'PreFormationHomonym',
          genre: 'Hardcore Punk',
          origin: 'Chicago, USA',
          iso: 'us',
          founded: '2021',
          artistId: 777001,
          itunesGenre: 'Punk',
          albumName: 'Ancient Cassette LP',
          releaseDate: '1995-03-01T08:00:00Z',
        },
        {
          // Missing foundedYear with empty discography must fail closed
          name: 'NoFoundedBand',
          genre: 'Hardcore Punk',
          origin: 'Boston, USA',
          iso: 'us',
          founded: undefined,
          artistId: 777002,
          itunesGenre: 'Punk',
          albumName: 'Unverified Record',
          releaseDate: '2022-03-01T08:00:00Z',
        },
      ];

      for (const tc of falsePositiveCases) {
        const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
          const url = String(input);
          if (url.includes(`term=${encodeURIComponent(tc.name)}&entity=musicArtist`)) {
            return {
              ok: true,
              status: 200,
              json: async () => ({
                results: [
                  { wrapperType: 'artist', artistId: tc.artistId, artistName: tc.name, primaryGenreName: tc.itunesGenre },
                ],
              }),
            } as any;
          }
          if (url.includes(`lookup?id=${tc.artistId}&entity=album`)) {
            return {
              ok: true,
              status: 200,
              json: async () => ({
                results: [
                  { wrapperType: 'artist', artistId: tc.artistId, artistName: tc.name, primaryGenreName: tc.itunesGenre },
                  {
                    wrapperType: 'collection',
                    artistId: tc.artistId,
                    collectionId: 990001,
                    collectionName: tc.albumName,
                    primaryGenreName: tc.itunesGenre,
                    releaseDate: tc.releaseDate,
                    trackCount: 8,
                    artworkUrl100: 'https://is1-ssl.mzstatic.com/false-pos/100x100bb.jpg',
                  },
                ],
              }),
            } as any;
          }
          return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
        });

        try {
          const res = await scrapeImageUrlBackend(
            tc.name,
            'artist',
            tc.genre,
            `${tc.name} is an underground band from ${tc.origin}.`,
            tc.origin,
            [],
            tc.iso,
            tc.founded
          );
          expect(res).toEqual({ imageUrl: null, reconciledDiscography: [], itunesArtistId: null });
        } finally {
          fetchSpy.mockRestore();
        }
      }
    });

    it('4. Verified legacy not-found positives (exhibition-us & christie-front-drive-us) pass uncorroborated debut-era gate cleanly', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('term=Exhibition&entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 1511350574, artistName: 'Exhibition', primaryGenreName: 'Punk' },
                { wrapperType: 'artist', artistId: 5903214, artistName: 'Exhibition', primaryGenreName: 'Rock' },
              ],
            }),
          } as any;
        }
        if (url.includes('lookup?id=1511350574&entity=album')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                { wrapperType: 'collection', artistId: 1511350574, collectionId: 1587594003, collectionName: "You'll Be Next - EP", primaryGenreName: 'Punk', releaseDate: '2021-10-01T07:00:00Z', trackCount: 4, artworkUrl100: 'https://is1-ssl.mzstatic.com/exhibition/100x100bb.jpg' },
                { wrapperType: 'collection', artistId: 1511350574, collectionId: 1670765896, collectionName: 'The Last Laugh', primaryGenreName: 'Punk', releaseDate: '2023-02-17T08:00:00Z', trackCount: 10, artworkUrl100: 'https://is1-ssl.mzstatic.com/exhibition/last-laugh/100x100bb.jpg' },
                { wrapperType: 'collection', artistId: 1511350574, collectionId: 1851895731, collectionName: 'Etude of Memory - Single', primaryGenreName: 'New Age', releaseDate: '1994-05-01T07:00:00Z', trackCount: 1, artworkUrl100: 'https://is1-ssl.mzstatic.com/conflated/100x100bb.jpg' },
              ],
            }),
          } as any;
        }
        if (url.includes('term=Christie%20Front%20Drive&entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 18380995, artistName: 'Christie Front Drive', primaryGenreName: 'Rock' },
              ],
            }),
          } as any;
        }
        if (url.includes('lookup?id=18380995&entity=album')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                { wrapperType: 'collection', artistId: 18380995, collectionId: 363669509, collectionName: 'Stereo', primaryGenreName: 'Rock', releaseDate: '1997-01-01T08:00:00Z', trackCount: 9, artworkUrl100: 'https://is1-ssl.mzstatic.com/cfd/stereo/100x100bb.jpg' },
                { wrapperType: 'collection', artistId: 18380995, collectionId: 367490902, collectionName: 'S/T', primaryGenreName: 'Rock', releaseDate: '2010-01-01T08:00:00Z', trackCount: 8, artworkUrl100: 'https://is1-ssl.mzstatic.com/cfd/st/100x100bb.jpg' },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
      });

      try {
        const exhibitionRes = await scrapeImageUrlBackend(
          'Exhibition',
          'artist',
          'Hardcore Punk',
          'Buffalo hardcore band on Triple B Records.',
          'Buffalo, USA',
          [],
          'us',
          '2021'
        );
        expect(exhibitionRes.itunesArtistId).toBe(1511350574);
        expect(exhibitionRes.imageUrl).toContain('exhibition');
        expect(exhibitionRes.reconciledDiscography.map((d) => d.albumName)).toEqual(["You'll Be Next", 'The Last Laugh']);

        const cfdRes = await scrapeImageUrlBackend(
          'Christie Front Drive',
          'artist',
          'Emo / Post-Hardcore',
          'Denver 1990s emo pioneers.',
          'Denver, USA',
          [],
          'us',
          '1993'
        );
        expect(cfdRes.itunesArtistId).toBe(18380995);
        expect(cfdRes.imageUrl).toContain('cfd');
        expect(cfdRes.reconciledDiscography.map((d) => d.albumName)).toEqual(['Stereo', 'S/T']);
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('5. Empty-catalog artwork-only fail-closed: certain-people-i-know-us (#551925469) fails closed when 0 collections survive reconciliation', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('term=Certain%20People%20I%20Know&entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 551925469, artistName: 'Certain People I Know', primaryGenreName: 'Alternative' },
              ],
            }),
          } as any;
        }
        if (url.includes('lookup?id=551925469&entity=album')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                {
                  wrapperType: 'collection',
                  artistId: 551925469,
                  collectionId: 551925470,
                  collectionName: 'Certain People I Know',
                  primaryGenreName: 'Alternative',
                  releaseDate: '2012-08-01T07:00:00Z',
                  trackCount: 7,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/cpik/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
      });

      try {
        const res = await scrapeImageUrlBackend(
          'Certain People I Know',
          'artist',
          'Emo / Indie Rock',
          'Chicago emo band founded in 2012.',
          'Chicago, Illinois, USA',
          [],
          'us',
          '2012'
        );
        expect(res).toEqual({ imageUrl: null, reconciledDiscography: [], itunesArtistId: null });
      } finally {
        fetchSpy.mockRestore();
      }
    });
  });

  describe('V47.10 Rule 38: Compilation Track-Match Rescue, Multi-Album Reissue Drift & Leading "The " Fallback', () => {
    it('1. Conflation-Pinned Compilation Rescue recovers mouthpiece-us (#161072028) pinned strictly to #300974664 and blocks 2025 feat. single + Hip-Hop/Christian albums', async () => {
      expect(COMPILATION_COLLECTION_RE.test("Can't Kill What's Inside: The Complete Discography")).toBe(true);

      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('term=Mouthpiece&entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 161072028, artistName: 'Mouthpiece', primaryGenreName: 'Hip-Hop/Rap' },
                { wrapperType: 'artist', artistId: 1679167303, artistName: 'Mouthpiece', primaryGenreName: 'Afrobeats' },
              ],
            }),
          } as any;
        }
        if (url.includes('entity=song&limit=15')) {
          if (url.includes('Face%20Tomorrow')) {
            return {
              ok: true,
              status: 200,
              json: async () => ({
                results: [
                  {
                    wrapperType: 'track',
                    kind: 'song',
                    artistId: 161072028,
                    artistName: 'Mouthpiece',
                    collectionId: 300974664,
                    collectionName: "Can't Kill What's Inside: The Complete Discography",
                    trackName: 'Face Tomorrow',
                    primaryGenreName: 'Alternative',
                    releaseDate: '2009-01-20T08:00:00Z',
                  },
                ],
              }),
            } as any;
          }
          if (url.includes('What%20Was%20Said')) {
            return {
              ok: true,
              status: 200,
              json: async () => ({
                results: [
                  {
                    wrapperType: 'track',
                    kind: 'song',
                    artistId: 161072028,
                    artistName: 'Mouthpiece',
                    collectionId: 300974664,
                    collectionName: "Can't Kill What's Inside: The Complete Discography",
                    trackName: 'What Was Said',
                    primaryGenreName: 'Alternative',
                    releaseDate: '2009-01-20T08:00:00Z',
                  },
                ],
              }),
            } as any;
          }
          return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
        }
        if (url.includes('lookup?id=300974664&entity=album')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                {
                  wrapperType: 'collection',
                  artistId: 161072028,
                  collectionId: 300974664,
                  collectionName: "Can't Kill What's Inside: The Complete Discography",
                  primaryGenreName: 'Alternative',
                  releaseDate: '2009-01-20T08:00:00Z',
                  trackCount: 38,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/mouthpiece/complete-discog/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
      });

      try {
        const res = await scrapeImageUrlBackend(
          'Mouthpiece',
          'artist',
          'Youth Crew Hardcore',
          'New Jersey straight-edge hardcore band founded in 1991 on New Age and Revelation Records.',
          'New Jersey, USA',
          [
            { albumName: 'What Was Said', releaseYear: '1994' },
            { albumName: 'Face Tomorrow', releaseYear: '1995' },
          ],
          'us',
          '1991'
        );

        expect(res.itunesArtistId).toBe(161072028);
        expect(res.imageUrl).toBe('https://is1-ssl.mzstatic.com/mouthpiece/complete-discog/600x600bb.jpg');
        expect(res.reconciledDiscography).toEqual([
          {
            albumName: "Can't Kill What's Inside: The Complete Discography",
            releaseYear: '2009',
            itunesCollectionId: 300974664,
          },
        ]);
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('2. Conflation-Pinned Compilation Rescue recovers friction-us (#4940290) pinned strictly to #1653010702 and excludes Japanese Friction Alternative LPs', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('term=Friction&entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 4940290, artistName: 'Friction', primaryGenreName: 'Alternative' },
                { wrapperType: 'artist', artistId: 1640912527, artistName: 'Friction', primaryGenreName: 'Punk' },
              ],
            }),
          } as any;
        }
        // Tier 3A lookup on #4940290 returns compilation + Japanese Friction albums (none match "Blurred in Six" or "The Makeshift Chimney" as collectionName)
        if (url.includes('lookup?id=4940290&entity=album')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                { wrapperType: 'collection', artistId: 4940290, collectionId: 260169621, collectionName: '軋轢', primaryGenreName: 'Alternative', releaseDate: '2005-05-20T07:00:00Z', trackCount: 10, artworkUrl100: 'https://is1-ssl.mzstatic.com/jp-friction/100x100bb.jpg' },
                { wrapperType: 'collection', artistId: 4940290, collectionId: 1653010702, collectionName: 'Hours of Operation: Discography 1991 - 1994', primaryGenreName: 'Alternative', releaseDate: '2002-04-16T07:00:00Z', trackCount: 32, artworkUrl100: 'https://is1-ssl.mzstatic.com/us-friction/hours/100x100bb.jpg' },
                { wrapperType: 'collection', artistId: 4940290, collectionId: 1537156474, collectionName: 'SKIN DEEP', primaryGenreName: 'Rock', releaseDate: '2006-08-21T07:00:00Z', trackCount: 8, artworkUrl100: 'https://is1-ssl.mzstatic.com/jp-friction-2/100x100bb.jpg' },
              ],
            }),
          } as any;
        }
        if (url.includes('entity=song&limit=15')) {
          if (url.includes('Blurred%20in%20Six')) {
            return {
              ok: true,
              status: 200,
              json: async () => ({
                results: [
                  {
                    wrapperType: 'track',
                    kind: 'song',
                    artistId: 4940290,
                    artistName: 'Friction',
                    collectionId: 1653010702,
                    collectionName: 'Hours of Operation: Discography 1991 - 1994',
                    trackName: 'Blurred in Six',
                    primaryGenreName: 'Alternative',
                    releaseDate: '2002-04-16T07:00:00Z',
                  },
                ],
              }),
            } as any;
          }
          if (url.includes('The%20Makeshift%20Chimney')) {
            return {
              ok: true,
              status: 200,
              json: async () => ({
                results: [
                  {
                    wrapperType: 'track',
                    kind: 'song',
                    artistId: 4940290,
                    artistName: 'Friction',
                    collectionId: 1653010702,
                    collectionName: 'Hours of Operation: Discography 1991 - 1994',
                    trackName: 'The Makeshift Chimney',
                    primaryGenreName: 'Alternative',
                    releaseDate: '2002-04-16T07:00:00Z',
                  },
                ],
              }),
            } as any;
          }
          return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
        }
        if (url.includes('lookup?id=1653010702&entity=album')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                {
                  wrapperType: 'collection',
                  artistId: 4940290,
                  collectionId: 1653010702,
                  collectionName: 'Hours of Operation: Discography 1991 - 1994',
                  primaryGenreName: 'Alternative',
                  releaseDate: '2002-04-16T07:00:00Z',
                  trackCount: 32,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/us-friction/hours/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
      });

      try {
        const res = await scrapeImageUrlBackend(
          'Friction',
          'artist',
          'Post-Hardcore',
          'Chicago post-hardcore band active from 1991 to 1994.',
          'Chicago, USA',
          [
            { albumName: 'Blurred in Six', releaseYear: '1993' },
            { albumName: 'The Makeshift Chimney', releaseYear: '1994' },
          ],
          'us',
          '1991'
        );

        expect(res.itunesArtistId).toBe(4940290);
        expect(res.imageUrl).toBe('https://is1-ssl.mzstatic.com/us-friction/hours/600x600bb.jpg');
        expect(res.reconciledDiscography).toEqual([
          {
            albumName: 'Hours of Operation: Discography 1991 - 1994',
            releaseYear: '2002',
            itunesCollectionId: 1653010702,
          },
        ]);
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('3. Compilation negative guards: 1-of-2 track coincidence, same-track duplicate, or <8-track EP all fail closed to Tier 4', async () => {
      // Case A: Only 1 of 2 Gemini titles matches a track on the compilation -> fail closed
      const oneOfTwoSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('entity=song&limit=15') && url.includes('Face%20Tomorrow')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                {
                  wrapperType: 'track',
                  kind: 'song',
                  artistId: 161072028,
                  artistName: 'Mouthpiece',
                  collectionId: 300974664,
                  collectionName: "Can't Kill What's Inside: The Complete Discography",
                  trackName: 'Face Tomorrow',
                  primaryGenreName: 'Alternative',
                  releaseDate: '2009-01-20T08:00:00Z',
                },
                {
                  wrapperType: 'track',
                  kind: 'song',
                  artistId: 161072028,
                  artistName: 'Mouthpiece',
                  collectionId: 300974664,
                  collectionName: "Can't Kill What's Inside: The Complete Discography",
                  trackName: 'Face Tomorrow (Live)',
                  primaryGenreName: 'Alternative',
                  releaseDate: '2009-01-20T08:00:00Z',
                },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
      });

      try {
        const oneMatchRes = await scrapeImageUrlBackend(
          'Mouthpiece',
          'artist',
          'Youth Crew Hardcore',
          'NJ hardcore band.',
          'New Jersey, USA',
          [
            { albumName: 'Face Tomorrow', releaseYear: '1995' },
            { albumName: 'Nonexistent Second Record', releaseYear: '1996' },
          ],
          'us',
          '1991'
        );
        expect(oneMatchRes).toEqual({
          imageUrl: null,
          reconciledDiscography: [
            { albumName: 'Face Tomorrow', releaseYear: '1995' },
            { albumName: 'Nonexistent Second Record', releaseYear: '1996' },
          ],
          itunesArtistId: null,
        });
      } finally {
        oneOfTwoSpy.mockRestore();
      }

      // Case B: Short <8-track EP masquerading with "Complete" in title -> rejected by trackCount >= 8 check
      const shortEpSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('entity=song&limit=15')) {
          const isFirst = url.includes('Track%20Alpha');
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                {
                  wrapperType: 'track',
                  kind: 'song',
                  artistId: 500001,
                  artistName: 'Mouthpiece',
                  collectionId: 600001,
                  collectionName: 'Complete Control - EP',
                  trackName: isFirst ? 'Track Alpha' : 'Track Bravo',
                  primaryGenreName: 'Alternative',
                  releaseDate: '2009-01-20T08:00:00Z',
                },
              ],
            }),
          } as any;
        }
        if (url.includes('lookup?id=600001&entity=album')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                {
                  wrapperType: 'collection',
                  artistId: 500001,
                  collectionId: 600001,
                  collectionName: 'Complete Control - EP',
                  primaryGenreName: 'Alternative',
                  releaseDate: '2009-01-20T08:00:00Z',
                  trackCount: 4, // < 8 tracks -> must fail closed
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/short-ep/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
      });

      try {
        const shortEpRes = await scrapeImageUrlBackend(
          'Mouthpiece',
          'artist',
          'Youth Crew Hardcore',
          'NJ hardcore band.',
          'New Jersey, USA',
          [
            { albumName: 'Track Alpha', releaseYear: '1994' },
            { albumName: 'Track Bravo', releaseYear: '1995' },
          ],
          'us',
          '1991'
        );
        expect(shortEpRes).toEqual({
          imageUrl: null,
          reconciledDiscography: [
            { albumName: 'Track Alpha', releaseYear: '1994' },
            { albumName: 'Track Bravo', releaseYear: '1995' },
          ],
          itunesArtistId: null,
        });
      } finally {
        shortEpSpy.mockRestore();
      }
    });

    it('4. Multi-Album Reissue Year-Drift Relaxation rescues jejune-us (#1457025031, 1997/1998 -> 2025) while single-album year drift still fails closed', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('entity=musicArtist')) {
          return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
        }
        if (url.includes('entity=song&limit=15')) {
          if (url.includes('Malady')) {
            return {
              ok: true,
              status: 200,
              json: async () => ({
                results: [
                  {
                    wrapperType: 'track',
                    kind: 'song',
                    artistId: 1457025031,
                    artistName: 'Jejune',
                    collectionId: 1835015465,
                    collectionName: 'This Afternoons Malady',
                    trackName: 'Morale Is Low',
                    primaryGenreName: 'Rock',
                    releaseDate: '2025-09-05T07:00:00Z',
                  },
                ],
              }),
            } as any;
          }
          if (url.includes('Junk')) {
            return {
              ok: true,
              status: 200,
              json: async () => ({
                results: [
                  {
                    wrapperType: 'track',
                    kind: 'song',
                    artistId: 1457025031,
                    artistName: 'Jejune',
                    collectionId: 1824532811,
                    collectionName: 'Junk',
                    trackName: 'Coping With Senility',
                    primaryGenreName: 'Indie Rock',
                    releaseDate: '2025-07-18T07:00:00Z',
                  },
                ],
              }),
            } as any;
          }
          return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
        }
        if (url.includes('lookup?id=1457025031&entity=album')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                { wrapperType: 'collection', artistId: 1457025031, collectionId: 1835015465, collectionName: 'This Afternoons Malady', primaryGenreName: 'Rock', releaseDate: '2025-09-05T07:00:00Z', trackCount: 12, artworkUrl100: 'https://is1-ssl.mzstatic.com/jejune/malady/100x100bb.jpg' },
                { wrapperType: 'collection', artistId: 1457025031, collectionId: 1824532811, collectionName: 'Junk', primaryGenreName: 'Indie Rock', releaseDate: '2025-07-18T07:00:00Z', trackCount: 8, artworkUrl100: 'https://is1-ssl.mzstatic.com/jejune/junk/100x100bb.jpg' },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
      });

      try {
        // Multi-album (2 distinct albums matching 2025 reissues on #1457025031) -> passes
        const multiRes = await scrapeImageUrlBackend(
          'Jejune',
          'artist',
          'Emo / Indie Rock',
          'Boston 1990s emo band.',
          'Boston, USA',
          [
            { albumName: 'Junk', releaseYear: '1997' },
            { albumName: "This Afternoon's Malady", releaseYear: '1998' },
          ],
          'us',
          '1996'
        );
        expect(multiRes.itunesArtistId).toBe(1457025031);
        expect(multiRes.imageUrl).toContain('jejune');
        expect(multiRes.reconciledDiscography.map((d) => d.albumName)).toEqual(['Junk', 'This Afternoons Malady']);

        // Single-album >2 yr drift (only 1 album provided: 1998 vs 2025) -> still fails closed!
        const singleDriftRes = await scrapeImageUrlBackend(
          'Jejune',
          'artist',
          'Emo / Indie Rock',
          'Boston 1990s emo band.',
          'Boston, USA',
          [{ albumName: "This Afternoon's Malady", releaseYear: '1998' }],
          'us',
          '1996'
        );
        expect(singleDriftRes).toEqual({
          imageUrl: null,
          reconciledDiscography: [{ albumName: "This Afternoon's Malady", releaseYear: '1998' }],
          itunesArtistId: null,
        });
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('5. Tier 1 Leading "The " Fallback rescues the-rocking-horse-winner-us (#31536457) when bare query misses and never double-prefixes "The "', async () => {
      const queriedTerms: string[] = [];
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('entity=musicArtist')) {
          queriedTerms.push(url);
          if (url.includes('term=The%20Rocking%20Horse%20Winner&')) {
            return {
              ok: true,
              status: 200,
              json: async () => ({
                results: [
                  { wrapperType: 'artist', artistId: 31536457, artistName: 'The Rocking Horse Winner', primaryGenreName: 'Rock' },
                ],
              }),
            } as any;
          }
          return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
        }
        if (url.includes('lookup?id=31536457&entity=album')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                { wrapperType: 'collection', artistId: 31536457, collectionId: 555153017, collectionName: 'State of Feeling Concentration', primaryGenreName: 'Rock', releaseDate: '2000-06-12T07:00:00Z', trackCount: 10, artworkUrl100: 'https://is1-ssl.mzstatic.com/trhw/state/100x100bb.jpg' },
                { wrapperType: 'collection', artistId: 31536457, collectionId: 493669654, collectionName: 'Horizon', primaryGenreName: 'Rock', releaseDate: '2002-01-01T08:00:00Z', trackCount: 10, artworkUrl100: 'https://is1-ssl.mzstatic.com/trhw/horizon/100x100bb.jpg' },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
      });

      try {
        const res = await scrapeImageUrlBackend(
          'Rocking Horse Winner',
          'artist',
          'Emo / Indie Rock',
          'Florida indie emo band on Equal Vision Records.',
          'Coral Springs, Florida, USA',
          [],
          'us',
          '1999'
        );

        expect(res.itunesArtistId).toBe(31536457);
        expect(res.imageUrl).toBe('https://is1-ssl.mzstatic.com/trhw/horizon/600x600bb.jpg');
        expect(res.reconciledDiscography.map((d) => d.albumName)).toEqual(['State of Feeling Concentration', 'Horizon']);

        // Calling with an input that already starts with "The " must NEVER query "The The ..."
        queriedTerms.length = 0;
        await scrapeImageUrlBackend(
          'The Nonexistent Band',
          'artist',
          'Indie Rock',
          'Indie rock band.',
          'USA',
          [],
          'us',
          '1999'
        );
        expect(queriedTerms.some((u) => u.includes('The%20The'))).toBe(false);
      } finally {
        fetchSpy.mockRestore();
      }
    });
  });

  describe('V47.11 Rule 38: Tier 3B Compilation Rescue — Collection+Track Corroboration & Cross-Title Track Scanning', () => {
    it('1. rescues mouthpiece-us (#161072028 -> pinned strictly to #300974664) on live 4-album payload ["Mouthpiece" (1991), "Demo" (1991), "What Was Said" (1994), "Can\'t Kill What\'s Inside" (1995)] via 1 collectionName + 1 distinct trackName', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('term=Mouthpiece&entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 161072028, artistName: 'Mouthpiece', primaryGenreName: 'Hip-Hop/Rap' },
                { wrapperType: 'artist', artistId: 174787020, artistName: 'Mouthpiece', primaryGenreName: 'Hip-Hop/Rap' },
              ],
            }),
          } as any;
        }
        if (url.includes('lookup?id=161072028&entity=album')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                {
                  wrapperType: 'collection',
                  artistId: 161072028,
                  collectionId: 300974664,
                  collectionName: "Can't Kill What's Inside: The Complete Discography",
                  primaryGenreName: 'Alternative',
                  releaseDate: '2009-01-20T08:00:00Z',
                  trackCount: 38,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/mouthpiece/cant-kill/100x100bb.jpg',
                },
                {
                  wrapperType: 'collection',
                  artistId: 161072028,
                  collectionId: 1214141023,
                  collectionName: 'Disperse',
                  primaryGenreName: 'Christian',
                  releaseDate: '2017-03-10T08:00:00Z',
                  trackCount: 10,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/mouthpiece/disperse/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }
        if (url.includes('entity=song')) {
          if (url.includes('What%20Was%20Said')) {
            return {
              ok: true,
              status: 200,
              json: async () => ({
                results: [
                  {
                    wrapperType: 'track',
                    kind: 'song',
                    artistId: 161072028,
                    artistName: 'Mouthpiece',
                    collectionId: 300974664,
                    collectionName: "Can't Kill What's Inside: The Complete Discography",
                    trackName: 'What Was Said',
                    primaryGenreName: 'Alternative',
                    releaseDate: '2009-01-20T08:00:00Z',
                  },
                ],
              }),
            } as any;
          }
          if (url.includes('Can%27t%20Kill%20What%27s%20Inside')) {
            return {
              ok: true,
              status: 200,
              json: async () => ({
                results: [
                  {
                    wrapperType: 'track',
                    kind: 'song',
                    artistId: 161072028,
                    artistName: 'Mouthpiece',
                    collectionId: 300974664,
                    collectionName: "Can't Kill What's Inside: The Complete Discography",
                    trackName: 'Abandon',
                    primaryGenreName: 'Alternative',
                    releaseDate: '2009-01-20T08:00:00Z',
                  },
                ],
              }),
            } as any;
          }
          return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
        }
        if (url.includes('lookup?id=300974664&entity=album')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                {
                  wrapperType: 'collection',
                  artistId: 161072028,
                  collectionId: 300974664,
                  collectionName: "Can't Kill What's Inside: The Complete Discography",
                  primaryGenreName: 'Alternative',
                  releaseDate: '2009-01-20T08:00:00Z',
                  trackCount: 38,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/mouthpiece/cant-kill/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
      });

      try {
        const res = await scrapeImageUrlBackend(
          'Mouthpiece',
          'artist',
          'Hardcore Punk',
          'Mouthpiece bridged early 90s youth crew with modern straight edge hardcore.',
          'United States',
          [
            { albumName: 'Mouthpiece', releaseYear: '1991' },
            { albumName: 'Demo', releaseYear: '1991' },
            { albumName: 'What Was Said', releaseYear: '1994' },
            { albumName: "Can't Kill What's Inside", releaseYear: '1995' },
          ],
          'us',
          '1991'
        );

        expect(res.itunesArtistId).toBe(161072028);
        expect(res.imageUrl).toBe('https://is1-ssl.mzstatic.com/mouthpiece/cant-kill/600x600bb.jpg');
        expect(res.reconciledDiscography).toEqual([
          {
            albumName: "Can't Kill What's Inside: The Complete Discography",
            releaseYear: '2009',
            itunesCollectionId: 300974664,
          },
        ]);
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('2. cross-matches returned compilation song rows against a 5th qualifying title beyond .slice(0, 4) at 0 extra HTTP cost', async () => {
      let songQueryCount = 0;
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('entity=song')) {
          songQueryCount++;
          if (url.includes('What%20Was%20Said')) {
            return {
              ok: true,
              status: 200,
              json: async () => ({
                results: [
                  {
                    wrapperType: 'track',
                    kind: 'song',
                    artistId: 161072028,
                    artistName: 'Mouthpiece',
                    collectionId: 300974664,
                    collectionName: 'Complete Anthology 1991-1995',
                    trackName: 'What Was Said',
                    primaryGenreName: 'Alternative',
                    releaseDate: '2009-01-20T08:00:00Z',
                  },
                  // 5th qualifying title ("Face Tomorrow") appears inside the 15 song rows returned for query #4
                  {
                    wrapperType: 'track',
                    kind: 'song',
                    artistId: 161072028,
                    artistName: 'Mouthpiece',
                    collectionId: 300974664,
                    collectionName: 'Complete Anthology 1991-1995',
                    trackName: 'Face Tomorrow',
                    primaryGenreName: 'Alternative',
                    releaseDate: '2009-01-20T08:00:00Z',
                  },
                ],
              }),
            } as any;
          }
          return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
        }
        if (url.includes('lookup?id=300974664&entity=album')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                {
                  wrapperType: 'collection',
                  artistId: 161072028,
                  collectionId: 300974664,
                  collectionName: 'Complete Anthology 1991-1995',
                  primaryGenreName: 'Alternative',
                  releaseDate: '2009-01-20T08:00:00Z',
                  trackCount: 24,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/mouthpiece/anthology/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
      });

      try {
        const res = await scrapeImageUrlBackend(
          'Mouthpiece',
          'artist',
          'Hardcore Punk',
          'New Jersey straight edge youth crew hardcore band.',
          'United States',
          [
            { albumName: 'New Horizons', releaseYear: '1992' },
            { albumName: 'Lost Tape Sessions', releaseYear: '1993' },
            { albumName: 'Out of the Shadows', releaseYear: '1993' },
            { albumName: 'What Was Said', releaseYear: '1994' },
            { albumName: 'Face Tomorrow', releaseYear: '1995' }, // 5th qualifying title (beyond .slice(0, 4))
          ],
          'us',
          '1991'
        );

        expect(songQueryCount).toBe(4); // Capped strictly at 4 entity=song HTTP calls
        expect(res.itunesArtistId).toBe(161072028);
        expect(res.reconciledDiscography).toEqual([
          {
            albumName: 'Complete Anthology 1991-1995',
            releaseYear: '2009',
            itunesCollectionId: 300974664,
          },
        ]);
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('3. negative guard: 1 compilation collectionName match with 0 trackName matches still fails closed to Tier 4', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('entity=song')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                {
                  wrapperType: 'track',
                  kind: 'song',
                  artistId: 161072028,
                  artistName: 'Mouthpiece',
                  collectionId: 300974664,
                  collectionName: "Can't Kill What's Inside: The Complete Discography",
                  trackName: 'Unrelated Song Title',
                  primaryGenreName: 'Alternative',
                  releaseDate: '2009-01-20T08:00:00Z',
                },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
      });

      try {
        const res = await scrapeImageUrlBackend(
          'Mouthpiece',
          'artist',
          'Hardcore Punk',
          'New Jersey straight edge youth crew hardcore band.',
          'United States',
          [
            { albumName: 'New Horizons', releaseYear: '1993' },
            { albumName: "Can't Kill What's Inside", releaseYear: '1995' },
          ],
          'us',
          '1991'
        );

        expect(res).toEqual({
          imageUrl: null,
          reconciledDiscography: [
            { albumName: 'New Horizons', releaseYear: '1993' },
            { albumName: "Can't Kill What's Inside", releaseYear: '1995' },
          ],
          itunesArtistId: null,
        });
      } finally {
        fetchSpy.mockRestore();
      }
    });
  });

  describe('V47.12 Rule 38: Tier 3B Format-Stripping, Core Release Prioritization & Straight Edge / Youth Crew Taxonomy', () => {
    it('1. cleanSongQueryAlbumTitle strips trailing/parenthetical format descriptors (EP, LP, 7", 7-inch, (EP)) and rescues format-suffixed Mouthpiece payload', async () => {
      expect(cleanSongQueryAlbumTitle('What Was Said EP')).toBe('What Was Said');
      expect(cleanSongQueryAlbumTitle('What Was Said LP')).toBe('What Was Said');
      expect(cleanSongQueryAlbumTitle('What Was Said (LP)')).toBe('What Was Said');
      expect(cleanSongQueryAlbumTitle('Face Tomorrow 7-inch')).toBe('Face Tomorrow');
      expect(cleanSongQueryAlbumTitle('Face Tomorrow (EP)')).toBe('Face Tomorrow');
      expect(cleanSongQueryAlbumTitle('Face Tomorrow 7"')).toBe('Face Tomorrow');
      expect(cleanSongQueryAlbumTitle('Mouthpiece EP')).toBe('Mouthpiece');

      const songUrlsQueried: string[] = [];
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('entity=song')) {
          songUrlsQueried.push(url);
          // Simulate Apple's strict token-AND behavior: returns 0 if "EP", "LP", or "7-inch" is in term!
          if (url.includes('EP') || url.includes('LP') || url.includes('7-inch')) {
            return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
          }
          if (url.includes('term=Mouthpiece%20What%20Was%20Said&')) {
            return {
              ok: true,
              status: 200,
              json: async () => ({
                results: [
                  {
                    wrapperType: 'track',
                    kind: 'song',
                    artistId: 161072028,
                    artistName: 'Mouthpiece',
                    collectionId: 300974664,
                    collectionName: "Can't Kill What's Inside: The Complete Discography",
                    trackName: 'What Was Said',
                    primaryGenreName: 'Alternative',
                    releaseDate: '2009-01-20T08:00:00Z',
                  },
                ],
              }),
            } as any;
          }
          if (url.includes('term=Mouthpiece%20Face%20Tomorrow&')) {
            return {
              ok: true,
              status: 200,
              json: async () => ({
                results: [
                  {
                    wrapperType: 'track',
                    kind: 'song',
                    artistId: 161072028,
                    artistName: 'Mouthpiece',
                    collectionId: 300974664,
                    collectionName: "Can't Kill What's Inside: The Complete Discography",
                    trackName: 'Face Tomorrow',
                    primaryGenreName: 'Alternative',
                    releaseDate: '2009-01-20T08:00:00Z',
                  },
                ],
              }),
            } as any;
          }
          return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
        }
        if (url.includes('lookup?id=300974664&entity=album')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                {
                  wrapperType: 'collection',
                  artistId: 161072028,
                  collectionId: 300974664,
                  collectionName: "Can't Kill What's Inside: The Complete Discography",
                  primaryGenreName: 'Alternative',
                  releaseDate: '2009-01-20T08:00:00Z',
                  trackCount: 38,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/mouthpiece/cant-kill/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
      });

      try {
        const res = await scrapeImageUrlBackend(
          'Mouthpiece',
          'artist',
          'Straight Edge Hardcore',
          'Mouthpiece bridged early 90s youth crew with modern straight edge hardcore.',
          'United States',
          [
            { albumName: 'What Was Said EP', releaseYear: '1994' },
            { albumName: 'Face Tomorrow 7-inch', releaseYear: '1995' },
          ],
          'us',
          '1991'
        );

        expect(songUrlsQueried.some((u) => u.includes('term=Mouthpiece%20What%20Was%20Said&'))).toBe(true);
        expect(songUrlsQueried.some((u) => u.includes('term=Mouthpiece%20Face%20Tomorrow&'))).toBe(true);
        expect(res.itunesArtistId).toBe(161072028);
        expect(res.reconciledDiscography).toEqual([
          {
            albumName: "Can't Kill What's Inside: The Complete Discography",
            releaseYear: '2009',
            itunesCollectionId: 300974664,
          },
        ]);
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('2. chronological 4-item payload ["Mouthpiece EP" (1991), "Demo 1991" (1991), "What Was Said" (1994), "Face Tomorrow" (1995)] blocks collapsed self-titled/demo entries and rescues via "What Was Said" + "Face Tomorrow"', async () => {
      const songUrlsQueried: string[] = [];
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('entity=song')) {
          songUrlsQueried.push(url);
          if (url.includes('term=Mouthpiece%20What%20Was%20Said&')) {
            return {
              ok: true,
              status: 200,
              json: async () => ({
                results: [
                  {
                    wrapperType: 'track',
                    kind: 'song',
                    artistId: 161072028,
                    artistName: 'Mouthpiece',
                    collectionId: 300974664,
                    collectionName: "Can't Kill What's Inside: The Complete Discography",
                    trackName: 'What Was Said',
                    primaryGenreName: 'Alternative',
                    releaseDate: '2009-01-20T08:00:00Z',
                  },
                ],
              }),
            } as any;
          }
          if (url.includes('term=Mouthpiece%20Face%20Tomorrow&')) {
            return {
              ok: true,
              status: 200,
              json: async () => ({
                results: [
                  {
                    wrapperType: 'track',
                    kind: 'song',
                    artistId: 161072028,
                    artistName: 'Mouthpiece',
                    collectionId: 300974664,
                    collectionName: "Can't Kill What's Inside: The Complete Discography",
                    trackName: 'Face Tomorrow',
                    primaryGenreName: 'Alternative',
                    releaseDate: '2009-01-20T08:00:00Z',
                  },
                ],
              }),
            } as any;
          }
          return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
        }
        if (url.includes('lookup?id=300974664&entity=album')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                {
                  wrapperType: 'collection',
                  artistId: 161072028,
                  collectionId: 300974664,
                  collectionName: "Can't Kill What's Inside: The Complete Discography",
                  primaryGenreName: 'Alternative',
                  releaseDate: '2009-01-20T08:00:00Z',
                  trackCount: 38,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/mouthpiece/cant-kill/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
      });

      try {
        const res = await scrapeImageUrlBackend(
          'Mouthpiece',
          'artist',
          'Straight Edge Hardcore',
          'Mouthpiece bridged early 90s youth crew with modern straight edge hardcore.',
          'United States',
          [
            { albumName: 'Mouthpiece EP', releaseYear: '1991' },
            { albumName: 'Demo 1991', releaseYear: '1991' },
            { albumName: 'What Was Said', releaseYear: '1994' },
            { albumName: 'Face Tomorrow', releaseYear: '1995' },
          ],
          'us',
          '1991'
        );

        // Collapsed "Mouthpiece EP" and "Demo 1991" must NOT be queried in Tier 3B
        expect(songUrlsQueried).toHaveLength(2);
        expect(songUrlsQueried.some((u) => u.includes('Mouthpiece%20EP') || u.includes('Demo'))).toBe(false);
        expect(res.itunesArtistId).toBe(161072028);
        expect(res.reconciledDiscography).toEqual([
          {
            albumName: "Can't Kill What's Inside: The Complete Discography",
            releaseYear: '2009',
            itunesCollectionId: 300974664,
          },
        ]);

        // Negative check: ["Mouthpiece EP" (1991), "What Was Said" (1994)] must NOT use "Mouthpiece EP" as a 2nd proof even if a track is named "Mouthpiece"
        const negativeRes = await scrapeImageUrlBackend(
          'Mouthpiece',
          'artist',
          'Straight Edge Hardcore',
          'Mouthpiece bridged early 90s youth crew with modern straight edge hardcore.',
          'United States',
          [
            { albumName: 'Mouthpiece EP', releaseYear: '1991' },
            { albumName: 'What Was Said', releaseYear: '1994' },
          ],
          'us',
          '1991'
        );
        expect(negativeRes).toEqual({
          imageUrl: null,
          reconciledDiscography: [
            { albumName: 'Mouthpiece EP', releaseYear: '1991' },
            { albumName: 'What Was Said', releaseYear: '1994' },
          ],
          itunesArtistId: null,
        });
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('3. bare "Straight Edge" and "Youth Crew" genres match Apple "Alternative" / "Punk" / "Rock" while returning false / 0 against bare Apple Electronic "Hardcore"', () => {
      for (const bareGenre of ['Straight Edge', 'Youth Crew', 'Straight Edge Hardcore', 'Youth Crew Hardcore']) {
        expect(evaluateGenreMatch('Alternative', bareGenre, '')).toBe(true);
        expect(evaluateGenreMatch('Punk', bareGenre, '')).toBe(true);
        expect(evaluateGenreMatch('Rock', bareGenre, '')).toBe(true);
        expect(evaluateGenreMatch('Hardcore', bareGenre, 'Straight edge youth crew band.')).toBe(false);
        expect(evaluateGenreDistanceScore('Hardcore', bareGenre, 'Straight edge youth crew band.')).toBe(0);
      }
    });
  });

  describe('V47.14 Rule 38: Mutual Non-Hostile Catalog-Corroborated Genre Guard, Emo/Rock Taxonomy Parity & Year-Aware Discography Deduplication', () => {
    it('1. rescues live Fairweather (#31535979, genre="Emo", founded="1999") across mixed "Rock"/"Punk" iTunes catalog, preserving Alaska (2001) + Lusitania (2003)', async () => {
      expect(evaluateGenreMatch('Rock', 'Emo', 'East Coast emo band on Equal Vision.')).toBe(true);
      expect(evaluateGenreMatch('Alternative', 'Emo', 'East Coast emo band on Equal Vision.')).toBe(true);
      expect(evaluateGenreMatch('Rock', 'Screamo', '')).toBe(true);
      expect(evaluateGenreMatch('Rock', 'Post-Hardcore', '')).toBe(true);
      expect(evaluateGenreMatch('Rock', 'Shoegaze', '')).toBe(true);
      expect(evaluateGenreMatch('Rock', 'Math Rock', '')).toBe(true);
      expect(evaluateGenreMatch('Rock', 'Pop Punk', '')).toBe(true);

      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('term=Fairweather&entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 31535979, artistName: 'Fairweather', primaryGenreName: 'Rock' },
                { wrapperType: 'artist', artistId: 1502437416, artistName: 'Fairweather', primaryGenreName: 'Singer/Songwriter' },
                { wrapperType: 'artist', artistId: 342696241, artistName: 'Fairweather', primaryGenreName: 'Rock' },
              ],
            }),
          } as any;
        }
        if (url.includes('lookup?id=31535979&entity=album')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                {
                  wrapperType: 'collection',
                  artistId: 31535979,
                  collectionId: 493670001,
                  collectionName: 'Alaska',
                  primaryGenreName: 'Rock',
                  releaseDate: '2001-03-20T08:00:00Z',
                  trackCount: 11,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/fairweather/alaska/100x100bb.jpg',
                },
                {
                  wrapperType: 'collection',
                  artistId: 31535979,
                  collectionId: 493670002,
                  collectionName: 'Lusitania',
                  primaryGenreName: 'Rock',
                  releaseDate: '2003-10-07T07:00:00Z',
                  trackCount: 12,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/fairweather/lusitania/100x100bb.jpg',
                },
                {
                  wrapperType: 'collection',
                  artistId: 31535979,
                  collectionId: 840123456,
                  collectionName: 'Fairweather',
                  primaryGenreName: 'Punk',
                  releaseDate: '2014-04-01T07:00:00Z',
                  trackCount: 10,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/fairweather/st/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
      });

      try {
        const res = await scrapeImageUrlBackend(
          'Fairweather',
          'artist',
          'Emo',
          'Their work on major independent punk imprints cemented their reputation as a beloved fixture of the early 2000s East Coast emo scene.',
          'Virginia, USA',
          [
            { albumName: 'Alaska', releaseYear: '2001' },
            { albumName: 'Lusitania', releaseYear: '2003' },
            { albumName: 'Fairweather', releaseYear: '2014' },
          ],
          'us',
          '1999'
        );

        expect(res.itunesArtistId).toBe(31535979);
        expect(res.imageUrl).toBe('https://is1-ssl.mzstatic.com/fairweather/st/600x600bb.jpg');
        expect(res.reconciledDiscography).toEqual([
          { albumName: 'Alaska', releaseYear: '2001', itunesCollectionId: 493670001 },
          { albumName: 'Lusitania', releaseYear: '2003', itunesCollectionId: 493670002 },
          { albumName: 'Fairweather', releaseYear: '2014', itunesCollectionId: 840123456 },
        ]);
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('2. Mutual Non-Hostility Catalog-Corroborated Genre Guard rescues unmapped editorial subgenres (>=2 albums) in Tier 3A & Tier 3B while blocking cross-family Zcene genres, hostile Apple genres, bare Hardcore 1050 & 1-album unmapped matches', async () => {
      // Unmapped underground subgenres pass against non-hostile Apple umbrella buckets
      expect(isCatalogCorroboratedNonHostileGenre('Rock', 'Sasscore / Nintendocore')).toBe(true);
      expect(isCatalogCorroboratedNonHostileGenre('Alternative', 'Orgcore / Egg Punk')).toBe(true);
      expect(isCatalogCorroboratedNonHostileGenre('Metal', 'Djent / Thall')).toBe(true);

      // Legitimate crossover genres pass
      expect(isCatalogCorroboratedNonHostileGenre('Rock', 'Rap Rock')).toBe(true);
      expect(isCatalogCorroboratedNonHostileGenre('Rock', 'Jazz Rock')).toBe(true);
      expect(isCatalogCorroboratedNonHostileGenre('Rock', 'Electronic Rock')).toBe(true);
      expect(isCatalogCorroboratedNonHostileGenre('Rock', 'Folk Rock')).toBe(true);
      expect(isCatalogCorroboratedNonHostileGenre('Rock', 'Post-Rock')).toBe(true);
      expect(isCatalogCorroboratedNonHostileGenre('Alternative', 'Soul Punk')).toBe(true);

      // Pure non-umbrella Zcene genres MUST return false against Apple 'Rock' / 'Pop' / 'Alternative'
      for (const incompatibleZceneGenre of [
        'Hip-Hop',
        'Rap',
        'Hardcore Rap',
        'Classical',
        'Opera',
        'Country',
        'Bluegrass',
        'Jazz',
        'Bebop',
        'Electronic',
        'Techno',
        'House',
        'EDM',
        'Happy Hardcore',
        'Hardcore Techno',
        'UK Hardcore',
        'R&B',
        'Neo-Soul',
      ]) {
        expect(isCatalogCorroboratedNonHostileGenre('Rock', incompatibleZceneGenre)).toBe(false);
        expect(isCatalogCorroboratedNonHostileGenre('Pop', incompatibleZceneGenre)).toBe(false);
        expect(isCatalogCorroboratedNonHostileGenre('Alternative', incompatibleZceneGenre)).toBe(false);
      }

      // Hostile Apple genres and bare Apple Electronic 'Hardcore' (ID 1050) always return false
      for (const hostileAppleGenre of [
        'Hip-Hop/Rap',
        'Country',
        'Christian',
        'Classical',
        'New Age',
        "Children's Music",
        'Comedy',
        'Holiday',
        'Soundtrack',
        'Hardcore',
      ]) {
        expect(isCatalogCorroboratedNonHostileGenre(hostileAppleGenre, 'Sasscore')).toBe(false);
      }

      // Tier 3B rescue with unmapped editorial subgenre ("Sasscore / Nintendocore") + 2 distinct albums on 1 unambiguous artistId
      const tier3bUnmappedSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('entity=musicArtist')) {
          return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
        }
        if (url.includes('entity=song')) {
          if (url.includes('Alaska')) {
            return {
              ok: true,
              status: 200,
              json: async () => ({
                results: [
                  {
                    wrapperType: 'track',
                    kind: 'song',
                    artistId: 31535979,
                    artistName: 'Fairweather',
                    collectionId: 493670001,
                    collectionName: 'Alaska',
                    trackName: 'If They Move... Kill Them',
                    primaryGenreName: 'Rock',
                    releaseDate: '2001-03-20T08:00:00Z',
                  },
                ],
              }),
            } as any;
          }
          if (url.includes('Lusitania')) {
            return {
              ok: true,
              status: 200,
              json: async () => ({
                results: [
                  {
                    wrapperType: 'track',
                    kind: 'song',
                    artistId: 31535979,
                    artistName: 'Fairweather',
                    collectionId: 493670002,
                    collectionName: 'Lusitania',
                    trackName: ' Lusitania',
                    primaryGenreName: 'Rock',
                    releaseDate: '2003-10-07T07:00:00Z',
                  },
                ],
              }),
            } as any;
          }
          return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
        }
        if (url.includes('lookup?id=31535979&entity=album')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                {
                  wrapperType: 'collection',
                  artistId: 31535979,
                  collectionId: 493670001,
                  collectionName: 'Alaska',
                  primaryGenreName: 'Rock',
                  releaseDate: '2001-03-20T08:00:00Z',
                  trackCount: 11,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/fairweather/alaska/100x100bb.jpg',
                },
                {
                  wrapperType: 'collection',
                  artistId: 31535979,
                  collectionId: 493670002,
                  collectionName: 'Lusitania',
                  primaryGenreName: 'Rock',
                  releaseDate: '2003-10-07T07:00:00Z',
                  trackCount: 12,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/fairweather/lusitania/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
      });

      try {
        // 2 distinct albums with unmapped subgenre -> succeeds via multi-album catalog proof
        const multiAlbumUnmappedRes = await scrapeImageUrlBackend(
          'Fairweather',
          'artist',
          'Sasscore / Nintendocore',
          'Underground DIY band founded in 1999.',
          'Virginia, USA',
          [
            { albumName: 'Alaska', releaseYear: '2001' },
            { albumName: 'Lusitania', releaseYear: '2003' },
          ],
          'us',
          '1999'
        );
        expect(multiAlbumUnmappedRes.itunesArtistId).toBe(31535979);
        expect(multiAlbumUnmappedRes.reconciledDiscography.map((d) => d.albumName)).toEqual(['Alaska', 'Lusitania']);

        // Single-album (1 album only) with unmapped subgenre -> MUST still fail closed!
        const singleAlbumUnmappedRes = await scrapeImageUrlBackend(
          'Fairweather',
          'artist',
          'Sasscore / Nintendocore',
          'Underground DIY band founded in 1999.',
          'Virginia, USA',
          [{ albumName: 'Alaska', releaseYear: '2001' }],
          'us',
          '1999'
        );
        expect(singleAlbumUnmappedRes).toEqual({
          imageUrl: null,
          reconciledDiscography: [{ albumName: 'Alaska', releaseYear: '2001' }],
          itunesArtistId: null,
        });

        // Cross-family Zcene genre ('Hip-Hop') against 'Rock' homonym with 2 matching album titles -> MUST fail closed!
        const crossFamilyRejectRes = await scrapeImageUrlBackend(
          'Fairweather',
          'artist',
          'Hip-Hop',
          'Underground boom bap duo founded in 1999.',
          'Virginia, USA',
          [
            { albumName: 'Alaska', releaseYear: '2001' },
            { albumName: 'Lusitania', releaseYear: '2003' },
          ],
          'us',
          '1999'
        );
        expect(crossFamilyRejectRes).toEqual({
          imageUrl: null,
          reconciledDiscography: [
            { albumName: 'Alaska', releaseYear: '2001' },
            { albumName: 'Lusitania', releaseYear: '2003' },
          ],
          itunesArtistId: null,
        });
      } finally {
        tier3bUnmappedSpy.mockRestore();
      }
    });

    it('3. Year-Aware Deterministic Discography Deduplication eliminates duplicate Horizon (#493669654), Turning Point (#1537004455), Good Apollo Vol 1/2 collisions & yearless duplicates while preserving multi-year self-titled albums (American Football / Weezer)', () => {
      // Case A: The Rocking Horse Winner — duplicate Horizon (#493669654) in llmDiscography deduplicates and backfills State of Feeling Concentration (#555153017)
      const trhwItunesAlbums = [
        {
          wrapperType: 'collection',
          artistId: 31536457,
          collectionId: 493669654,
          collectionName: 'Horizon',
          primaryGenreName: 'Rock',
          releaseDate: '2002-04-09T07:00:00Z',
          trackCount: 10,
        },
        {
          wrapperType: 'collection',
          artistId: 31536457,
          collectionId: 555153017,
          collectionName: 'State of Feeling Concentration',
          primaryGenreName: 'Rock',
          releaseDate: '2000-06-12T07:00:00Z',
          trackCount: 10,
        },
      ];
      const trhwReconciled = reconcileDiscographyWithITunes(
        [
          { albumName: 'Horizon', releaseYear: '2002' },
          { albumName: 'Horizon EP', releaseYear: '2002' },
        ],
        trhwItunesAlbums,
        'The Rocking Horse Winner',
        { genre: 'Indie Rock', foundedYear: '1999' }
      );
      expect(trhwReconciled).toEqual([
        { albumName: 'Horizon', releaseYear: '2002', itunesCollectionId: 493669654 },
        { albumName: 'State of Feeling Concentration', releaseYear: '2000', itunesCollectionId: 555153017 },
      ]);

      // Case B: Turning Point — two LLM variants matching compilation #1537004455 output #1537004455 exactly once
      const tpItunesAlbums = [
        {
          wrapperType: 'collection',
          artistId: 20112233,
          collectionId: 1537004455,
          collectionName: '1988-1991 Discography',
          primaryGenreName: 'Punk',
          releaseDate: '2000-01-01T08:00:00Z',
          trackCount: 25,
        },
      ];
      const tpReconciled = reconcileDiscographyWithITunes(
        [
          { albumName: '1988-1991', releaseYear: '2000' },
          { albumName: '1988-1991 Discography', releaseYear: '2000' },
        ],
        tpItunesAlbums,
        'Turning Point',
        { genre: 'Youth Crew Hardcore', foundedYear: '1988' }
      );
      expect(tpReconciled).toEqual([
        { albumName: '1988-1991 Discography', releaseYear: '2000', itunesCollectionId: 1537004455 },
      ]);

      // Case C: Coheed and Cambria — Good Apollo Volume One (2005) vs. Volume Two (2007) sharing 12-char prefix
      const coheedItunesAlbums = [
        {
          wrapperType: 'collection',
          artistId: 547891,
          collectionId: 100001,
          collectionName: "Good Apollo, I'm Burning Star IV, Volume One: From Fear Through the Eyes of Madness",
          primaryGenreName: 'Rock',
          releaseDate: '2005-09-20T07:00:00Z',
          trackCount: 15,
        },
        {
          wrapperType: 'collection',
          artistId: 547891,
          collectionId: 100002,
          collectionName: "Good Apollo, I'm Burning Star IV, Volume Two: No World for Tomorrow",
          primaryGenreName: 'Rock',
          releaseDate: '2007-10-23T07:00:00Z',
          trackCount: 13,
        },
      ];
      const coheedReconciled = reconcileDiscographyWithITunes(
        [
          {
            albumName: "Good Apollo, I'm Burning Star IV, Volume One: From Fear Through the Eyes of Madness",
            releaseYear: '2005',
          },
          {
            albumName: "Good Apollo, I'm Burning Star IV, Volume Two: No World for Tomorrow",
            releaseYear: '2007',
          },
        ],
        coheedItunesAlbums,
        'Coheed and Cambria',
        { genre: 'Progressive Rock', foundedYear: '1995' }
      );
      expect(coheedReconciled).toEqual([
        {
          albumName: "Good Apollo, I'm Burning Star IV, Volume One: From Fear Through the Eyes of Madness",
          releaseYear: '2005',
          itunesCollectionId: 100001,
        },
        {
          albumName: "Good Apollo, I'm Burning Star IV, Volume Two: No World for Tomorrow",
          releaseYear: '2007',
          itunesCollectionId: 100002,
        },
      ]);

      // Case D: Empty-year guard in deduplicateDiscographyItems (dated-then-yearless AND yearless-then-dated)
      expect(
        deduplicateDiscographyItems([
          { albumName: 'Horizon', releaseYear: '2002', itunesCollectionId: 493669654 },
          { albumName: 'Horizon', releaseYear: '' },
        ])
      ).toEqual([{ albumName: 'Horizon', releaseYear: '2002', itunesCollectionId: 493669654 }]);

      expect(
        deduplicateDiscographyItems([
          { albumName: 'Horizon', releaseYear: '' },
          { albumName: 'Horizon', releaseYear: '2002', itunesCollectionId: 493669654 },
        ])
      ).toEqual([{ albumName: 'Horizon', releaseYear: '2002', itunesCollectionId: 493669654 }]);

      // Case E: Multi-year self-titled / same-title albums (American Football 1999 vs 2016 vs 2019; Weezer 1994 vs 2001) are preserved!
      const multiYearSelfTitled = deduplicateDiscographyItems(
        [
          { albumName: 'American Football', releaseYear: '1999', itunesCollectionId: 3001 },
          { albumName: 'American Football', releaseYear: '2016', itunesCollectionId: 3002 },
          { albumName: 'American Football', releaseYear: '2019', itunesCollectionId: 3003 },
        ],
        'American Football'
      );
      expect(multiYearSelfTitled).toHaveLength(3);
      expect(multiYearSelfTitled.map((d) => d.releaseYear)).toEqual(['1999', '2016', '2019']);

      const weezerItunesAlbums = [
        {
          wrapperType: 'collection',
          artistId: 115234,
          collectionId: 9001,
          collectionName: 'Weezer - EP',
          primaryGenreName: 'Rock',
          releaseDate: '1994-05-10T07:00:00Z',
          trackCount: 10,
        },
        {
          wrapperType: 'collection',
          artistId: 115234,
          collectionId: 9002,
          collectionName: 'Weezer (Live)',
          primaryGenreName: 'Rock',
          releaseDate: '2001-05-15T07:00:00Z',
          trackCount: 10,
        },
      ];
      const weezerReconciled = reconcileDiscographyWithITunes(
        [
          { albumName: 'Weezer - EP', releaseYear: '1994' },
          { albumName: 'Weezer (Live)', releaseYear: '2001' },
        ],
        weezerItunesAlbums,
        'Weezer',
        { genre: 'Alternative Rock', foundedYear: '1992' }
      );
      expect(weezerReconciled).toEqual([
        { albumName: 'Weezer', releaseYear: '1994', itunesCollectionId: 9001 },
        { albumName: 'Weezer', releaseYear: '2001', itunesCollectionId: 9002 },
      ]);
    });
  });

  describe('V47.16 Rule 38 & Structural Country-Suffix / Seed Boundary Suite', () => {
    it('1. P1.1 Structural Country-Suffix Boundary & US State Guard: preserves display names ("At the Drive-In", "Lo-Fi"), guards bare slugs with origin locks, rejects 2-letter US state tokens ("Indianapolis, IN", "Portland, ME"), and enforces collision-free isCanonicalSeedMatch', () => {
      // Check 3: 2-letter US state abbreviations after a comma must NOT resolve to India ('in'), Montenegro ('me'), Germany ('de'), or Canada ('ca')
      expect(resolveExpectedOriginIsos('Indianapolis, IN')).toEqual([]);
      expect(resolveExpectedOriginIsos('Portland, ME')).toEqual([]);
      expect(resolveExpectedOriginIsos('Wilmington, DE')).toEqual([]);
      expect(resolveExpectedOriginIsos('Los Angeles, CA')).toEqual(['us']);
      expect(resolveExpectedOriginIsos('Brighton, UK')).toEqual(['gb']);
      expect(resolveExpectedOriginIsos('El Paso, USA')).toEqual(['us']);
      expect(resolveExpectedOriginIsos('El Paso, Texas, United States')).toEqual(['us']);
      expect(resolveExpectedOriginIsos('Umeå, Sweden')).toEqual(['se']);
      expect(resolveExpectedOriginIsos('us')).toEqual(['us']);
      expect(resolveExpectedOriginIsos('Unknown')).toEqual([]);

      // Rule 1A: Human display names are NEVER stripped of 2-letter hyphenated title words
      expect(stripCountrySlug('At the Drive-In')).toBe('At the Drive-In');
      expect(stripCountrySlug('Lo-Fi')).toBe('Lo-Fi');
      expect(stripCountrySlug('End It')).toBe('End It');
      expect(stripCountrySlug('As It Is')).toBe('As It Is');
      expect(stripCountrySlug('Against Me!')).toBe('Against Me!');
      expect(extractTrailingCountryIso('At the Drive-In')).toBeNull();
      expect(extractTrailingCountryIso('Lo-Fi')).toBeNull();

      // Rule 1B: Context-aware stripCountrySlug preserves bare lowercase slugs when trailing token != known origin ISO
      expect(stripCountrySlug('at-the-drive-in', 'El Paso, Texas, United States')).toBe('at-the-drive-in');
      expect(stripCountrySlug('at-the-drive-in-us', 'El Paso, Texas, United States')).toBe('at-the-drive-in');
      expect(stripCountrySlug('end-it', 'us')).toBe('end-it');
      expect(stripCountrySlug('end-it-us', 'us')).toBe('end-it');
      expect(stripCountrySlug('as-it-is', 'Brighton, United Kingdom')).toBe('as-it-is');
      expect(stripCountrySlug('refused-se')).toBe('refused');
      expect(stripCountrySlug('refused-se', 'Umeå, Sweden')).toBe('refused');

      // Check 1: isCanonicalSeedMatch matches canonical IDs <-> display names & legacy bare slugs without "End It" vs "END" collisions
      expect(isCanonicalSeedMatch('at-the-drive-in-us', ['At the Drive-In'])).toBe(true);
      expect(isCanonicalSeedMatch('At the Drive-In', ['at-the-drive-in-us'])).toBe(true);
      expect(isCanonicalSeedMatch('at-the-drive-in-us', ['at-the-drive-in'])).toBe(true);
      expect(isCanonicalSeedMatch('end-it-us', ['End It'])).toBe(true);
      expect(isCanonicalSeedMatch('End It', ['END'])).toBe(false);
      expect(isCanonicalSeedMatch('end-it-us', ['END'])).toBe(false);
      expect(isCanonicalSeedMatch('end-us', ['end-it'])).toBe(false);
      expect(isCanonicalSeedMatch('Cave In', ['Cave'])).toBe(false);
      expect(isCanonicalSeedMatch('cave-in-us', ['Cave'])).toBe(false);
      expect(isCanonicalSeedMatch('Against Me!', ['Against'])).toBe(false);
    });

    it('2. P1.2 Bidirectional Leading "The " Matching rescues "Murder City Devils" <-> "The Murder City Devils" (#3116895) in Tier 1 (even past a 0-album bare stub) and Tier 3B while guarding "The The" and 1-word uncorroborated names', async () => {
      expect(artistNamesMatchWithOptionalThe('The Murder City Devils', 'Murder City Devils')).toBe(true);
      expect(artistNamesMatchWithOptionalThe('Murder City Devils', 'The Murder City Devils')).toBe(true);
      expect(artistNamesMatchWithOptionalThe('The The', 'The')).toBe(false);
      expect(artistNamesMatchWithOptionalThe('The The', 'The The')).toBe(true);
      expect(artistNamesMatchWithOptionalThe('The Band', 'Band', { requireMultiWordForOptionalThe: true })).toBe(false);
      expect(artistNamesMatchWithOptionalThe('The Who', 'Who', { requireMultiWordForOptionalThe: true })).toBe(false);

      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('term=Murder%20City%20Devils&entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                // 0-album bare stub alongside the real "The Murder City Devils"
                { wrapperType: 'artist', artistId: 99990001, artistName: 'Murder City Devils', primaryGenreName: 'Alternative' },
                { wrapperType: 'artist', artistId: 3116895, artistName: 'The Murder City Devils', primaryGenreName: 'Alternative' },
              ],
            }),
          } as any;
        }
        if (url.includes('lookup?id=99990001&entity=album')) {
          return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
        }
        if (url.includes('lookup?id=3116895&entity=album')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                {
                  wrapperType: 'collection',
                  artistId: 3116895,
                  collectionId: 3116901,
                  collectionName: 'Empty Bottles, Broken Hearts',
                  primaryGenreName: 'Alternative',
                  releaseDate: '1998-05-05T07:00:00Z',
                  trackCount: 10,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/mcd/empty-bottles/100x100bb.jpg',
                },
                {
                  wrapperType: 'collection',
                  artistId: 3116895,
                  collectionId: 3116902,
                  collectionName: 'In Name and Blood',
                  primaryGenreName: 'Alternative',
                  releaseDate: '2000-06-06T07:00:00Z',
                  trackCount: 11,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/mcd/in-name/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
      });

      try {
        const res = await scrapeImageUrlBackend(
          'Murder City Devils',
          'artist',
          'Garage Punk',
          'Seattle garage punk band founded in 1996 on Sub Pop.',
          'Seattle, Washington, United States',
          [
            { albumName: 'Empty Bottles, Broken Hearts', releaseYear: '1998' },
            { albumName: 'In Name and Blood', releaseYear: '2000' },
          ],
          'us',
          '1996'
        );
        expect(res.itunesArtistId).toBe(3116895);
        expect(res.imageUrl).toBe('https://is1-ssl.mzstatic.com/mcd/in-name/600x600bb.jpg');
        expect(res.reconciledDiscography.map((d) => d.albumName)).toEqual([
          'Empty Bottles, Broken Hearts',
          'In Name and Blood',
        ]);
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('3. P1.3 Rule 38 Relaxation & v3 Self-Heal: preserves sanitized text-only discography on Tier 4 miss and self-heals At the Drive-In (#159444) from a v2 empty-discography cache doc', async () => {
      // sanitizeTextOnlyDiscography strips unverified itunesCollectionId and deduplicates
      expect(
        sanitizeTextOnlyDiscography([
          { albumName: 'In/Casino/Out', releaseYear: '1998', itunesCollectionId: 999 },
          { albumName: 'In/Casino/Out', releaseYear: '1998' },
          { albumName: 'Relationship of Command', releaseYear: '2000' },
        ])
      ).toEqual([
        { albumName: 'In/Casino/Out', releaseYear: '1998' },
        { albumName: 'Relationship of Command', releaseYear: '2000' },
      ]);

      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        // Because stripCountrySlug("At the Drive-In", "us") preserves "At the Drive-In", iTunes receives the full name!
        if (url.includes('term=At%20the%20Drive-In&entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 159444, artistName: 'At the Drive-In', primaryGenreName: 'Alternative' },
              ],
            }),
          } as any;
        }
        if (url.includes('lookup?id=159444&entity=album')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                {
                  wrapperType: 'collection',
                  artistId: 159444,
                  collectionId: 1440850001,
                  collectionName: 'Acrobatic Tenement',
                  primaryGenreName: 'Alternative',
                  releaseDate: '1997-08-18T07:00:00Z',
                  trackCount: 11,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/atdi/acrobatic/100x100bb.jpg',
                },
                {
                  wrapperType: 'collection',
                  artistId: 159444,
                  collectionId: 1440850002,
                  collectionName: 'In/Casino/Out',
                  primaryGenreName: 'Alternative',
                  releaseDate: '1998-08-18T07:00:00Z',
                  trackCount: 11,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/atdi/incasinoout/100x100bb.jpg',
                },
                {
                  wrapperType: 'collection',
                  artistId: 159444,
                  collectionId: 1440850003,
                  collectionName: 'Relationship of Command',
                  primaryGenreName: 'Alternative',
                  releaseDate: '2000-09-12T07:00:00Z',
                  trackCount: 11,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/atdi/roc/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
      });

      try {
        // Simulate v2 poisoned doc with discography: [] and founded: "1994" running $0.00 v3 self-heal
        const res = await scrapeImageUrlBackend(
          'At the Drive-In',
          'artist',
          'Post-Hardcore',
          'El Paso post-hardcore pioneers founded in 1994.',
          'El Paso, Texas, United States',
          [],
          'us',
          '1994'
        );
        expect(res.itunesArtistId).toBe(159444);
        expect(res.imageUrl).toContain('atdi');
        expect(res.reconciledDiscography).toHaveLength(3);
        expect(res.reconciledDiscography.map((d) => d.albumName)).toEqual([
          'Acrobatic Tenement',
          'In/Casino/Out',
          'Relationship of Command',
        ]);
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('4. P1.4 Tier 3A -> Tier 3B Hostile-Profile Conflation Guard rescues Radon (#75264551) with >=2 verified non-hostile releases while blocking 1-release flukes and stripping Hip-Hop collections', async () => {
      const makeRadonFetchMock = (includeSecondPunkAlbum: boolean) =>
        vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
          const url = String(input);
          if (url.includes('term=Radon&entity=musicArtist')) {
            return {
              ok: true,
              status: 200,
              json: async () => ({
                results: [
                  // Conflated Apple Music profile flagged with artist-level 'Hip-Hop/Rap'
                  { wrapperType: 'artist', artistId: 75264551, artistName: 'Radon', primaryGenreName: 'Hip-Hop/Rap' },
                ],
              }),
            } as any;
          }
          if (url.includes('entity=song&limit=15') && url.includes('Radon')) {
            return {
              ok: true,
              status: 200,
              json: async () => ({
                results: [
                  {
                    wrapperType: 'track',
                    kind: 'song',
                    artistId: 75264551,
                    artistName: 'Radon',
                    collectionId: 75264602,
                    collectionName: 'Gainesville EP',
                    trackName: 'Metric Buttload',
                    primaryGenreName: 'Rock',
                    releaseDate: '1999-06-01T08:00:00Z',
                  },
                ],
              }),
            } as any;
          }
          if (url.includes('lookup?id=75264551&entity=album')) {
            const collections: any[] = [
              {
                wrapperType: 'collection',
                artistId: 75264551,
                collectionId: 75264602,
                collectionName: 'Gainesville EP',
                primaryGenreName: 'Rock',
                releaseDate: '1999-06-01T08:00:00Z',
                trackCount: 6,
                artworkUrl100: 'https://is1-ssl.mzstatic.com/radon/ep/100x100bb.jpg',
              },
              // Conflated Hip-Hop collection on the same artistId
              {
                wrapperType: 'collection',
                artistId: 75264551,
                collectionId: 75264999,
                collectionName: 'Trap Chronicles - Single',
                primaryGenreName: 'Hip-Hop/Rap',
                releaseDate: '2024-01-01T08:00:00Z',
                trackCount: 1,
                artworkUrl100: 'https://is1-ssl.mzstatic.com/radon/trap/100x100bb.jpg',
              },
            ];
            if (includeSecondPunkAlbum) {
              collections.push({
                wrapperType: 'collection',
                artistId: 75264551,
                collectionId: 75264601,
                collectionName: '28',
                primaryGenreName: 'Alternative',
                releaseDate: '1998-01-01T08:00:00Z',
                trackCount: 12,
                artworkUrl100: 'https://is1-ssl.mzstatic.com/radon/28/100x100bb.jpg',
              });
            }
            return {
              ok: true,
              status: 200,
              json: async () => ({ results: collections }),
            } as any;
          }
          return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
        });

      // Case A: Conflated profile with >=2 verified non-hostile releases (like Radon #75264551) -> RESCUED, Hip-Hop stripped!
      const spyRescue = makeRadonFetchMock(true);
      try {
        const rescued = await scrapeImageUrlBackend(
          'Radon',
          'artist',
          'Punk Rock',
          'Gainesville, Florida punk rock band on No Idea Records.',
          'Gainesville, Florida, USA',
          [
            { albumName: '28', releaseYear: '1998' },
            { albumName: 'Gainesville EP', releaseYear: '1999' },
          ],
          'us',
          '1991'
        );
        expect(rescued.itunesArtistId).toBe(75264551);
        expect(rescued.imageUrl).toBe('https://is1-ssl.mzstatic.com/radon/ep/600x600bb.jpg');
        expect(rescued.reconciledDiscography.map((d) => d.albumName)).toEqual(['28', 'Gainesville EP']);
        expect(rescued.reconciledDiscography.some((d) => d.albumName.includes('Trap'))).toBe(false);
      } finally {
        spyRescue.mockRestore();
      }

      // Case B: Conflated hostile profile with only 1 non-hostile release on the profile -> REJECTED in Tier 3B (<2 required)!
      const spyFluke = makeRadonFetchMock(false);
      try {
        const blockedFluke = await scrapeImageUrlBackend(
          'Radon',
          'artist',
          'Punk Rock',
          'Gainesville, Florida punk rock band on No Idea Records.',
          'Gainesville, Florida, USA',
          [{ albumName: 'Gainesville EP', releaseYear: '1999' }],
          'us',
          '1991'
        );
        expect(blockedFluke.imageUrl).toBeNull();
        expect(blockedFluke.itunesArtistId).toBeNull();
        expect(blockedFluke.reconciledDiscography).toEqual([{ albumName: 'Gainesville EP', releaseYear: '1999' }]);
      } finally {
        spyFluke.mockRestore();
      }
    });

    it('5. P2.5 removes truncated "Post-" and "Proto-" tokens from CANONICAL_STYLES_FLAT', () => {
      expect(CANONICAL_STYLES_FLAT).not.toContain('Post-');
      expect(CANONICAL_STYLES_FLAT).not.toContain('Proto-');
      expect(CANONICAL_STYLES_FLAT).toContain('Midwest');
      expect(CANONICAL_STYLES_FLAT).toContain('Underground');
    });

    it('6. V47.17 Canonical Verified iTunes artistName Adoption & v3 -> v4 Self-Heal: adopts "The Murder City Devils" (#3269301) and "At the Drive-In" (#41990355), skips "Various Artists", rejects Tier 2 geo suffixes ("Klear TH") and multi-artist credits, and gates shouldRunRule38ArtistNameUpgrade strictly on itunesScrapeVersion === 3', async () => {
      // 1. resolveVerifiedItunesArtistDisplayName unit guards
      expect(
        resolveVerifiedItunesArtistDisplayName(
          ['The Murder City Devils', 'Murder City Devils'],
          'Murder City Devils'
        )
      ).toBe('The Murder City Devils');
      expect(
        resolveVerifiedItunesArtistDisplayName(
          ['At the Drive-In'],
          'At The Drive-In'
        )
      ).toBe('At the Drive-In');
      // Skips "Various Artists" on compilation albums and rescues the real track artistName
      expect(
        resolveVerifiedItunesArtistDisplayName(
          ['Various Artists', 'The Murder City Devils'],
          'Murder City Devils'
        )
      ).toBe('The Murder City Devils');
      // Rejects Tier 2 geographic suffix tags ("Klear TH") and multi-artist collaborations
      expect(resolveVerifiedItunesArtistDisplayName(['Klear TH'], 'Klear')).toBeNull();
      expect(resolveVerifiedItunesArtistDisplayName(['Klear', 'Klear TH'], 'Klear')).toBe('Klear');
      expect(
        resolveVerifiedItunesArtistDisplayName(
          ['At the Drive-In & The Mars Volta'],
          'At the Drive-In'
        )
      ).toBeNull();

      // 2. shouldRunRule38ArtistNameUpgrade gates strictly on imaged artist docs at itunesScrapeVersion === 3
      expect(
        shouldRunRule38ArtistNameUpgrade(
          { imageUrl: 'https://is1-ssl.mzstatic.com/mcd/600x600bb.jpg', itunesScrapeVersion: 3 },
          false
        )
      ).toBe(true);
      expect(
        shouldRunRule38ArtistNameUpgrade(
          { imageUrl: 'https://is1-ssl.mzstatic.com/mcd/600x600bb.jpg', itunesScrapeVersion: 4 },
          false
        )
      ).toBe(false);
      expect(
        shouldRunRule38ArtistNameUpgrade(
          { imageUrl: 'not-found', itunesScrapeVersion: 3 },
          false
        )
      ).toBe(false);
      expect(
        shouldRunRule38ArtistNameUpgrade(
          { imageUrl: 'https://is1-ssl.mzstatic.com/mcd/600x600bb.jpg', itunesScrapeVersion: 3 },
          true
        )
      ).toBe(false);

      // 3. End-to-end scrapeImageUrlBackend returns verifiedArtistName: "The Murder City Devils" (#3269301) when queried with "Murder City Devils"
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('term=Murder%20City%20Devils&entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 3269301, artistName: 'The Murder City Devils', primaryGenreName: 'Alternative' },
              ],
            }),
          } as any;
        }
        if (url.includes('lookup?id=3269301&entity=album')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                {
                  wrapperType: 'collection',
                  artistId: 3269301,
                  artistName: 'The Murder City Devils',
                  collectionId: 3116901,
                  collectionName: 'Empty Bottles, Broken Hearts',
                  primaryGenreName: 'Alternative',
                  releaseDate: '1998-05-05T07:00:00Z',
                  trackCount: 10,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/mcd/empty-bottles/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
      });

      try {
        const res = await scrapeImageUrlBackend(
          'Murder City Devils',
          'artist',
          'Garage Punk',
          'Seattle garage punk band founded in 1996 on Sub Pop.',
          'Seattle, Washington, United States',
          [{ albumName: 'Empty Bottles, Broken Hearts', releaseYear: '1998' }],
          'us',
          '1996'
        );
        expect(res.itunesArtistId).toBe(3269301);
        expect(res.verifiedArtistName).toBe('The Murder City Devils');
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('7. V47.18 Pillar A (resolveItunesCanonicalArtistNameBackend): snaps "Murder City Devils" -> "The Murder City Devils" (#3269301) and "At The Drive In" -> "At the Drive-In" (#41990355), enforces Pass 1 exact-match priority ("Supersuckers" / "Deftones"), routes regional storefronts first, and fails open on DIY misses or timeouts', async () => {
      const queriedUrls: string[] = [];
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        queriedUrls.push(url);

        // 1. "Murder City Devils" -> returns "The Murder City Devils" (#3269301) in primary payload
        if (url.includes('term=Murder%20City%20Devils&entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 3269301, artistName: 'The Murder City Devils', primaryGenreName: 'Alternative' },
              ],
            }),
          } as any;
        }

        // 2. "At The Drive In" -> Pass 1 exact norm match ("atthedrivein") returns "At the Drive-In" (#41990355)
        if (url.includes('term=At%20The%20Drive%20In&entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 41990355, artistName: 'At the Drive-In', primaryGenreName: 'Alternative' },
              ],
            }),
          } as any;
        }

        // 3. "Supersuckers" -> Pass 1 exact norm match ("supersuckers") takes priority over a "The Supersuckers" row
        if (url.includes('term=Supersuckers&entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 999999, artistName: 'The Supersuckers', primaryGenreName: 'Rock' },
                { wrapperType: 'artist', artistId: 158101, artistName: 'Supersuckers', primaryGenreName: 'Rock' },
              ],
            }),
          } as any;
        }

        // 4. "Klear" (Bangkok, Thailand) -> Regional storefront &country=TH queried first
        if (url.includes('term=Klear&entity=musicArtist&limit=15&country=TH')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 571882910, artistName: 'Klear', primaryGenreName: 'Alternative' },
              ],
            }),
          } as any;
        }

        // 5. Hostile genre rejection (Hip-Hop artist returned for Hardcore Punk query)
        if (url.includes('term=Hostile%20Homonym&entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 777777, artistName: 'The Hostile Homonym', primaryGenreName: 'Hip-Hop/Rap' },
              ],
            }),
          } as any;
        }

        return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
      });

      try {
        // Case A: Snaps "Murder City Devils" -> "The Murder City Devils"
        const mcd = await resolveItunesCanonicalArtistNameBackend(
          'Murder City Devils',
          'Garage Rock',
          'USA',
          'American garage punk band from Seattle.'
        );
        expect(mcd).toBe('The Murder City Devils');

        // Case B: Snaps "At The Drive In" -> "At the Drive-In"
        const atdi = await resolveItunesCanonicalArtistNameBackend(
          'At The Drive In',
          'Post-Hardcore',
          'USA',
          'El Paso post-hardcore band.'
        );
        expect(atdi).toBe('At the Drive-In');

        // Case C: Pass 1 exact-match priority preserves "Supersuckers" (never flips to "The Supersuckers")
        const supersuckers = await resolveItunesCanonicalArtistNameBackend(
          'Supersuckers',
          'Garage Punk',
          'USA',
          'Tucson/Seattle cowpunk and garage rock band.'
        );
        expect(supersuckers).toBe('Supersuckers');
        expect(queriedUrls.some((u) => u.includes('term=The%20Supersuckers'))).toBe(false);

        // Case D: Regional storefront priority (&country=TH)
        queriedUrls.length = 0;
        const klear = await resolveItunesCanonicalArtistNameBackend(
          'Klear',
          'Alternative Rock',
          'Bangkok, Thailand',
          'Thai alternative rock band.'
        );
        expect(klear).toBe('Klear');
        expect(queriedUrls[0]).toContain('&country=TH');

        // Case E: Hostile genre rejected -> returns null (fail-open to Flash)
        const hostile = await resolveItunesCanonicalArtistNameBackend(
          'Hostile Homonym',
          'Hardcore Punk',
          'USA',
          'American hardcore punk band.'
        );
        expect(hostile).toBeNull();

        // Case F: Underground DIY band absent from iTunes -> returns null cleanly
        const diy = await resolveItunesCanonicalArtistNameBackend(
          'Certain People I Know',
          'Emo',
          'USA',
          '90s underground DIY emo band.'
        );
        expect(diy).toBeNull();
      } finally {
        fetchSpy.mockRestore();
      }
    });
  });

  describe('V49 Batch 2: Corroborated Self-Titled LP, Symbol-Only Title, Drop Diagnostics & Secondary Storefront Reconciliation', () => {
    it('1. recovers corroborated bare self-titled LPs (Portishead, Deftones, Vision of Disorder) while failing closed on uncorroborated homonym impostors', () => {
      // Portishead: corroborated by Dummy (1994) & Third (2008) -> bare self-titled Portishead (1997) recovered in order
      const portisheadAlbums = [
        { wrapperType: 'collection', artistId: 853090, collectionId: 1440653096, collectionName: 'Dummy', primaryGenreName: 'Electronic', releaseDate: '1994-08-22T07:00:00Z', trackCount: 11 },
        { wrapperType: 'collection', artistId: 853090, collectionId: 1440812345, collectionName: 'Portishead', primaryGenreName: 'Electronic', releaseDate: '1997-09-29T07:00:00Z', trackCount: 11 },
        { wrapperType: 'collection', artistId: 853090, collectionId: 1440899999, collectionName: 'Third', primaryGenreName: 'Electronic', releaseDate: '2008-04-28T07:00:00Z', trackCount: 11 },
      ];
      const portisheadReconciled = reconcileDiscographyWithITunes(
        [
          { albumName: 'Dummy', releaseYear: '1994' },
          { albumName: 'Portishead', releaseYear: '1997' },
          { albumName: 'Third', releaseYear: '2008' },
        ],
        portisheadAlbums,
        'Portishead',
        { genre: 'Trip Hop', summary: 'Bristol electronic trip-hop group.', foundedYear: '1991' }
      );
      expect(portisheadReconciled).toEqual([
        { albumName: 'Dummy', releaseYear: '1994', itunesCollectionId: 1440653096 },
        { albumName: 'Portishead', releaseYear: '1997', itunesCollectionId: 1440812345 },
        { albumName: 'Third', releaseYear: '2008', itunesCollectionId: 1440899999 },
      ]);

      // Deftones: corroborated by Around the Fur & White Pony -> bare self-titled Deftones (2003) recovered
      const deftonesAlbums = [
        { wrapperType: 'collection', artistId: 1092903, collectionId: 1099848709, collectionName: 'Around the Fur', primaryGenreName: 'Rock', releaseDate: '1997-10-28T08:00:00Z', trackCount: 10 },
        { wrapperType: 'collection', artistId: 1092903, collectionId: 1099848710, collectionName: 'White Pony', primaryGenreName: 'Rock', releaseDate: '2000-06-20T07:00:00Z', trackCount: 11 },
        { wrapperType: 'collection', artistId: 1092903, collectionId: 1099848711, collectionName: 'Deftones', primaryGenreName: 'Rock', releaseDate: '2003-05-20T07:00:00Z', trackCount: 11 },
      ];
      const deftonesReconciled = reconcileDiscographyWithITunes(
        [
          { albumName: 'Around the Fur', releaseYear: '1997' },
          { albumName: 'White Pony', releaseYear: '2000' },
          { albumName: 'Deftones', releaseYear: '2003' },
        ],
        deftonesAlbums,
        'Deftones',
        { genre: 'Alternative Metal', summary: 'Sacramento alternative metal band.', foundedYear: '1988' }
      );
      expect(deftonesReconciled.map((d) => `${d.albumName} (${d.releaseYear})`)).toEqual([
        'Around the Fur (1997)',
        'White Pony (2000)',
        'Deftones (2003)',
      ]);

      // Vision of Disorder: corroborated by Imprint (1998) -> bare self-titled LP (reissue year drift, >=4 tracks) recovered
      const vodAlbums = [
        { wrapperType: 'collection', artistId: 400123, collectionId: 5001, collectionName: 'Vision of Disorder', primaryGenreName: 'Rock', releaseDate: '2001-01-01T08:00:00Z', trackCount: 12 },
        { wrapperType: 'collection', artistId: 400123, collectionId: 5002, collectionName: 'Imprint', primaryGenreName: 'Rock', releaseDate: '1998-06-16T07:00:00Z', trackCount: 12 },
      ];
      const vodReconciled = reconcileDiscographyWithITunes(
        [
          { albumName: 'Vision of Disorder', releaseYear: '1996' },
          { albumName: 'Imprint', releaseYear: '1998' },
        ],
        vodAlbums,
        'Vision of Disorder',
        { genre: 'Hardcore Punk', summary: 'Long Island metallic hardcore band.', foundedYear: '1992' }
      );
      expect(vodReconciled.map((d) => d.albumName)).toEqual(['Vision of Disorder', 'Imprint']);
      expect(vodReconciled[0].itunesCollectionId).toBe(5001);

      // Self-titled-only artist catalog (qualifyingLlmTitles.length === 0, e.g. American Football)
      // recovers exact ±1 year matches while rejecting an impostor homonym from a different year
      const afRealAlbums = [
        { wrapperType: 'collection', artistId: 2001, collectionId: 6001, collectionName: 'American Football', primaryGenreName: 'Alternative', releaseDate: '1999-09-14T07:00:00Z', trackCount: 9 },
        { wrapperType: 'collection', artistId: 2001, collectionId: 6002, collectionName: 'American Football', primaryGenreName: 'Alternative', releaseDate: '2016-10-21T07:00:00Z', trackCount: 9 },
        { wrapperType: 'collection', artistId: 2001, collectionId: 6003, collectionName: 'American Football', primaryGenreName: 'Alternative', releaseDate: '2019-03-22T07:00:00Z', trackCount: 8 },
      ];
      const afReconciled = reconcileDiscographyWithITunes(
        [
          { albumName: 'American Football', releaseYear: '1999' },
          { albumName: 'American Football', releaseYear: '2016' },
          { albumName: 'American Football', releaseYear: '2019' },
        ],
        afRealAlbums,
        'American Football',
        { genre: 'Emo', summary: 'Urbana Midwest emo band.', foundedYear: '1997' }
      );
      expect(afReconciled.map((d) => d.releaseYear)).toEqual(['1999', '2016', '2019']);

      const afImpostorAlbums = [
        { wrapperType: 'collection', artistId: 99999, collectionId: 6099, collectionName: 'American Football', primaryGenreName: 'Alternative', releaseDate: '2024-05-01T07:00:00Z', trackCount: 8 },
      ];
      const afImpostorReconciled = reconcileDiscographyWithITunes(
        [
          { albumName: 'American Football', releaseYear: '1999' },
          { albumName: 'American Football', releaseYear: '2016' },
        ],
        afImpostorAlbums,
        'American Football',
        { genre: 'Emo', summary: 'Urbana Midwest emo band.', foundedYear: '1997' }
      );
      expect(afImpostorReconciled).toEqual([]);

      // Negative Security Lock: uncorroborated impostor homonym with ONLY a bare self-titled release in a different year
      // (while qualifying normal albums failed to match) MUST yield [] and NEVER match via year-blind Pass 2 or backfill.
      const impostorPortisheadAlbums = [
        { wrapperType: 'collection', artistId: 998877, collectionId: 9101, collectionName: 'Portishead', primaryGenreName: 'Electronic', releaseDate: '2022-03-01T08:00:00Z', trackCount: 10 },
        { wrapperType: 'collection', artistId: 998877, collectionId: 9102, collectionName: 'Club Nights 2022', primaryGenreName: 'Electronic', releaseDate: '2022-07-01T07:00:00Z', trackCount: 9 },
      ];
      const impostorPortisheadReconciled = reconcileDiscographyWithITunes(
        [
          { albumName: 'Dummy', releaseYear: '1994' },
          { albumName: 'Portishead', releaseYear: '1997' },
          { albumName: 'Third', releaseYear: '2008' },
        ],
        impostorPortisheadAlbums,
        'Portishead',
        { genre: 'Trip Hop', summary: 'Bristol electronic trip-hop group.', foundedYear: '1991' }
      );
      expect(impostorPortisheadReconciled).toEqual([]);

      // Backfill Exclusion Lock: bare self-titled and symbol-only collections are never backfilled as fillers
      const backfillOnlyCheck = reconcileDiscographyWithITunes(
        [{ albumName: 'Dummy', releaseYear: '1994' }],
        [
          { wrapperType: 'collection', artistId: 853090, collectionId: 1440653096, collectionName: 'Dummy', primaryGenreName: 'Electronic', releaseDate: '1994-08-22T07:00:00Z', trackCount: 11 },
          { wrapperType: 'collection', artistId: 853090, collectionId: 1440812345, collectionName: 'Portishead', primaryGenreName: 'Electronic', releaseDate: '1997-09-29T07:00:00Z', trackCount: 11 },
          { wrapperType: 'collection', artistId: 853090, collectionId: 1440812346, collectionName: '( )', primaryGenreName: 'Electronic', releaseDate: '2002-10-28T08:00:00Z', trackCount: 8 },
        ],
        'Portishead',
        { genre: 'Trip Hop', summary: 'Bristol electronic trip-hop group.', foundedYear: '1991' }
      );
      expect(backfillOnlyCheck.map((d) => d.albumName)).toEqual(['Dummy']);
    });

    it('2. recovers corroborated symbol-only LPs like Sigur Ros "( )" (2002) while rejecting wrong-year or uncorroborated symbol matches', () => {
      expect(normalizeSymbolTitle('( )')).toBe('()');
      expect(normalizeSymbolTitle('( ) (20th Anniversary Edition)')).toBe('()');
      expect(normalizeSymbolTitle('( ) [Remastered]')).toBe('()');

      const sigurRosAlbums = [
        { wrapperType: 'collection', artistId: 73720797, collectionId: 7101, collectionName: 'Ágætis byrjun', primaryGenreName: 'Alternative', releaseDate: '1999-06-12T07:00:00Z', trackCount: 10 },
        { wrapperType: 'collection', artistId: 73720797, collectionId: 7102, collectionName: '( )', primaryGenreName: 'Alternative', releaseDate: '2002-10-28T08:00:00Z', trackCount: 8 },
        { wrapperType: 'collection', artistId: 73720797, collectionId: 7103, collectionName: 'Takk...', primaryGenreName: 'Alternative', releaseDate: '2005-09-12T07:00:00Z', trackCount: 11 },
      ];

      // Happy path: corroborated by normal albums + exact ±1 year match
      const reconciled = reconcileDiscographyWithITunes(
        [
          { albumName: 'Ágætis byrjun', releaseYear: '1999' },
          { albumName: '( )', releaseYear: '2002' },
          { albumName: 'Takk...', releaseYear: '2005' },
        ],
        sigurRosAlbums,
        'Sigur Rós',
        { genre: 'Post-Rock', summary: 'Icelandic atmospheric post-rock band.', foundedYear: '1994' }
      );
      expect(reconciled).toEqual([
        { albumName: 'Ágætis byrjun', releaseYear: '1999', itunesCollectionId: 7101 },
        { albumName: '( )', releaseYear: '2002', itunesCollectionId: 7102 },
        { albumName: 'Takk...', releaseYear: '2005', itunesCollectionId: 7103 },
      ]);

      // Wrong year lock: "( )" (2012) does NOT match iTunes "( )" (2002)
      const wrongYear = reconcileDiscographyWithITunes(
        [
          { albumName: 'Ágætis byrjun', releaseYear: '1999' },
          { albumName: '( )', releaseYear: '2012' },
        ],
        sigurRosAlbums,
        'Sigur Rós',
        { genre: 'Post-Rock', summary: 'Icelandic atmospheric post-rock band.', foundedYear: '1994' }
      );
      expect(wrongYear.some((d) => d.albumName === '( )')).toBe(false);

      // Uncorroborated symbol lock: 0 normal matches when qualifying titles exist -> fails closed to []
      const uncorroboratedSymbol = reconcileDiscographyWithITunes(
        [
          { albumName: 'Ágætis byrjun', releaseYear: '1999' },
          { albumName: '( )', releaseYear: '2002' },
        ],
        [
          { wrapperType: 'collection', artistId: 888888, collectionId: 7999, collectionName: '( )', primaryGenreName: 'Alternative', releaseDate: '2002-10-28T08:00:00Z', trackCount: 8 },
        ],
        'Sigur Rós',
        { genre: 'Post-Rock', summary: 'Icelandic atmospheric post-rock band.', foundedYear: '1994' }
      );
      expect(uncorroboratedSymbol).toEqual([]);
    });

    it('3. logs enriched drop reasons distinguishing not_in_itunes_catalog vs filtered_by_genre_or_era', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        reconcileDiscographyWithITunes(
          [
            { albumName: 'Demonstrating My Style', releaseYear: '1996' },
            { albumName: 'Set It Off', releaseYear: '1994' },
            { albumName: 'Hallucinated LP', releaseYear: '1995' },
          ],
          [
            { wrapperType: 'collection', artistId: 7255611, collectionId: 214479221, collectionName: 'Demonstrating My Style', primaryGenreName: 'Rock', releaseDate: '1996-07-02T07:00:00Z', trackCount: 14 },
            // Filtered out by distributor-mistag Lock #3 (year drift 2009 vs 1994 on Apple Electronic "Hardcore")
            { wrapperType: 'collection', artistId: 7255611, collectionId: 214479299, collectionName: 'Set It Off', primaryGenreName: 'Hardcore', releaseDate: '2009-01-01T08:00:00Z', trackCount: 14 },
          ],
          'Madball',
          { genre: 'Hardcore Punk', summary: 'New York hardcore band.', foundedYear: '1988' }
        );

        const messages = warnSpy.mock.calls.map((c) => String(c[0]));
        expect(
          messages.some(
            (m) =>
              m.includes('Dropping unverified hallucinated album "Set It Off"') &&
              m.includes('filtered_by_genre_or_era') &&
              m.includes('genre="Hardcore"') &&
              m.includes('year=2009')
          )
        ).toBe(true);
        expect(
          messages.some(
            (m) =>
              m.includes('Dropping unverified hallucinated album "Hallucinated LP"') &&
              m.includes('not_in_itunes_catalog')
          )
        ).toBe(true);
      } finally {
        warnSpy.mockRestore();
      }
    });

    it('4. executes at most 1 secondary storefront reconciliation lookup (GB for US / US for non-US) only when verified artists have unmatched albums', async () => {
      // Case A: US artist (Madball) missing "Set It Off" (1994) on US storefront -> recovered via 1 GB lookup
      const madballLookups: string[] = [];
      const madballFetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('term=Madball&entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [{ wrapperType: 'artist', artistId: 7255611, artistName: 'Madball', primaryGenreName: 'Punk' }],
            }),
          } as any;
        }
        if (url.includes('lookup?id=7255611&entity=album')) {
          madballLookups.push(url);
          if (url.includes('country=GB')) {
            return {
              ok: true,
              status: 200,
              json: async () => ({
                results: [
                  { wrapperType: 'artist', artistId: 7255611, artistName: 'Madball' },
                  { wrapperType: 'collection', artistId: 7255611, collectionId: 214479221, collectionName: 'Demonstrating My Style', primaryGenreName: 'Rock', releaseDate: '1996-07-02T07:00:00Z', trackCount: 14, artworkUrl100: 'https://example.com/dms-gb/100x100bb.jpg' },
                  { wrapperType: 'collection', artistId: 7255611, collectionId: 214479100, collectionName: 'Set It Off', primaryGenreName: 'Metal', releaseDate: '1994-10-04T07:00:00Z', trackCount: 14, artworkUrl100: 'https://example.com/sio-gb/100x100bb.jpg' },
                ],
              }),
            } as any;
          }
          // Primary US storefront lacks "Set It Off"
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 7255611, artistName: 'Madball' },
                { wrapperType: 'collection', artistId: 7255611, collectionId: 214479221, collectionName: 'Demonstrating My Style', primaryGenreName: 'Rock', releaseDate: '1996-07-02T07:00:00Z', trackCount: 14, artworkUrl100: 'https://example.com/dms-us/100x100bb.jpg' },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
      });

      try {
        const res = await scrapeImageUrlBackend(
          'Madball',
          'artist',
          'Hardcore Punk',
          'New York hardcore band formed in 1988.',
          'New York, USA',
          [
            { albumName: 'Set It Off', releaseYear: '1994' },
            { albumName: 'Demonstrating My Style', releaseYear: '1996' },
            { albumName: 'Fake Hallucinated Album', releaseYear: '1999' },
          ],
          'us',
          '1988'
        );

        expect(madballLookups).toHaveLength(2);
        expect(madballLookups[0]).not.toContain('country=');
        expect(madballLookups[1]).toContain('country=GB');
        expect(res.itunesArtistId).toBe(7255611);
        // Latest verified album (Demonstrating My Style, 1996) wins over Set It Off (1994)
        expect(res.imageUrl).toBe('https://example.com/dms-us/600x600bb.jpg');
        expect(res.reconciledDiscography).toEqual([
          { albumName: 'Set It Off', releaseYear: '1994', itunesCollectionId: 214479100 },
          { albumName: 'Demonstrating My Style', releaseYear: '1996', itunesCollectionId: 214479221 },
        ]);
        expect(res.reconciledDiscography.some((d) => d.albumName === 'Fake Hallucinated Album')).toBe(false);
      } finally {
        madballFetchSpy.mockRestore();
      }

      // Case B: Non-US artist (GB) missing an album on GB storefront -> recovered via 1 US lookup,
      // and ZERO secondary lookup when all LLM albums already matched on primary storefront
      const ukLookups: string[] = [];
      const ukFetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('term=Portishead&entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [{ wrapperType: 'artist', artistId: 853090, artistName: 'Portishead', primaryGenreName: 'Electronic' }],
            }),
          } as any;
        }
        if (url.includes('lookup?id=853090&entity=album')) {
          ukLookups.push(url);
          if (url.includes('country=GB')) {
            return {
              ok: true,
              status: 200,
              json: async () => ({
                results: [
                  { wrapperType: 'artist', artistId: 853090, artistName: 'Portishead' },
                  { wrapperType: 'collection', artistId: 853090, collectionId: 1440653096, collectionName: 'Dummy', primaryGenreName: 'Electronic', releaseDate: '1994-08-22T07:00:00Z', trackCount: 11, artworkUrl100: 'https://example.com/dummy-gb/100x100bb.jpg' },
                ],
              }),
            } as any;
          }
          // US secondary storefront carries "Third"
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 853090, artistName: 'Portishead' },
                { wrapperType: 'collection', artistId: 853090, collectionId: 1440899999, collectionName: 'Third', primaryGenreName: 'Electronic', releaseDate: '2008-04-28T07:00:00Z', trackCount: 11, artworkUrl100: 'https://example.com/third-us/100x100bb.jpg' },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, json: async () => ({ results: [] }) } as any;
      });

      try {
        // Subcase B1: Missing "Third" on GB -> 1 US secondary lookup recovers it
        const resMissing = await scrapeImageUrlBackend(
          'Portishead',
          'artist',
          'Trip Hop',
          'Bristol electronic trip-hop band.',
          'Bristol, United Kingdom',
          [
            { albumName: 'Dummy', releaseYear: '1994' },
            { albumName: 'Third', releaseYear: '2008' },
          ],
          'gb',
          '1991'
        );
        expect(ukLookups).toHaveLength(2);
        expect(ukLookups[0]).toContain('country=GB');
        expect(ukLookups[1]).not.toContain('country=');
        expect(resMissing.imageUrl).toBe('https://example.com/third-us/600x600bb.jpg');
        expect(resMissing.reconciledDiscography.map((d) => d.albumName)).toEqual(['Dummy', 'Third']);

        // Subcase B2: All LLM albums matched on GB -> 0 secondary lookup
        ukLookups.length = 0;
        const resComplete = await scrapeImageUrlBackend(
          'Portishead',
          'artist',
          'Trip Hop',
          'Bristol electronic trip-hop band.',
          'Bristol, United Kingdom',
          [{ albumName: 'Dummy', releaseYear: '1994' }],
          'gb',
          '1991'
        );
        expect(ukLookups).toHaveLength(1);
        expect(resComplete.reconciledDiscography.map((d) => d.albumName)).toEqual(['Dummy']);
      } finally {
        ukFetchSpy.mockRestore();
      }
    });

    it('Shared ItunesPacer serializes parallel scrapes, pauses once on 429/403 cooldown, and short-circuits US fallback on persistent block', async () => {
      let nowMs = 10_000;
      const sleeps: number[] = [];
      const pacer = createItunesPacer({
        minIntervalMs: 3500,
        cooldownMs: 50_000,
        maxCooldownRetries: 1,
        sleepFn: async (ms: number) => {
          sleeps.push(ms);
          nowMs += ms;
        },
        nowFn: () => nowMs,
      });

      const dispatchTimes: number[] = [];
      const requestedUrls: string[] = [];
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        dispatchTimes.push(nowMs);
        requestedUrls.push(String(input));
        if (dispatchTimes.length === 1) {
          return {
            ok: false,
            status: 429,
            headers: { get: () => null },
            json: async () => ({ results: [] }),
          } as any;
        }
        return {
          ok: true,
          status: 200,
          headers: { get: () => null },
          json: async () => ({ results: [] }),
        } as any;
      });

      try {
        const [res1, res2] = await Promise.all([
          scrapeImageUrlBackend(
            'Ramos, Supreme & Sunset Regime',
            'artist',
            'Happy Hardcore',
            'UK 90s happy hardcore collective from London.',
            'London, UK',
            [
              { albumName: 'Sunshine / Crowd Control', releaseYear: '1994' },
              { albumName: "Disセンス / Don't Do It", releaseYear: '1995' },
            ],
            'gb',
            '1993',
            { pacer }
          ),
          scrapeImageUrlBackend(
            'DJ Vibes',
            'artist',
            'Happy Hardcore',
            'UK 90s happy hardcore producer and DJ.',
            'London, UK',
            [{ albumName: 'Obsession', releaseYear: '1994' }],
            'gb',
            '1993',
            { pacer }
          ),
        ]);

        // Cooldown pause triggered cleanly at least once for 429
        expect(sleeps.some((ms) => ms >= 50_000)).toBe(true);
        // Verified spacing >= 3500ms between consecutive dispatches across parallel callers
        expect(dispatchTimes.length).toBeGreaterThanOrEqual(4);
        for (let idx = 1; idx < dispatchTimes.length; idx++) {
          expect(dispatchTimes[idx] - dispatchTimes[idx - 1]).toBeGreaterThanOrEqual(3500);
        }
        // Tier 1 collaborative/DJ variant trimming: no spacing-collapsed or "The ..." queries
        expect(requestedUrls.some((u) => decodeURIComponent(u).includes('Ramos,Supreme&SunsetRegime'))).toBe(false);
        expect(requestedUrls.some((u) => decodeURIComponent(u).includes('The Ramos'))).toBe(false);
        expect(res1.imageUrl).toBeNull();
        expect(res2.imageUrl).toBeNull();
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('Persistent 403/429 short-circuits Tier 3A tracks and skips duplicate US(default) sweep with rateLimited: true', async () => {
      let nowMs = 0;
      const pacer = createItunesPacer({
        minIntervalMs: 3500,
        cooldownMs: 50_000,
        maxCooldownRetries: 1,
        sleepFn: async (ms: number) => {
          nowMs += ms;
        },
        nowFn: () => nowMs,
      });

      const requestedUrls: string[] = [];
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        requestedUrls.push(String(input));
        return {
          ok: false,
          status: 403,
          headers: { get: () => null },
          json: async () => ({ results: [] }),
        } as any;
      });

      try {
        const res = await scrapeImageUrlBackend(
          'DJ Red Alert & Mike Slammer',
          'artist',
          'Breakbeat Hardcore',
          'UK breakbeat hardcore duo.',
          'London, UK',
          [
            { albumName: 'In Effect', releaseYear: '1993' },
            { albumName: 'Ruffer!!', releaseYear: '1993' },
            { albumName: 'Ganja Man', releaseYear: '1993' },
            { albumName: "Disセンス / Don't Do It", releaseYear: '1994' },
          ],
          'gb',
          '1992',
          { pacer }
        );

        expect(res.rateLimited).toBe(true);
        expect(res.imageUrl).toBeNull();
        // Should stop quickly on the initial 403 + 1 cooldown retry (2 HTTP calls total),
        // without running Tier 2/3A/3B or a duplicate US(default) fallback sweep.
        expect(requestedUrls.length).toBeLessThanOrEqual(2);
        expect(requestedUrls.every((u) => u.includes('country=GB'))).toBe(true);
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('Tier 3B vinyl A/B-side slash & mixed-script cleanup recovers clean 12-inch sides while blocking Wikimedia URLs', async () => {
      let nowMs = 0;
      const pacer = createItunesPacer({
        minIntervalMs: 0,
        cooldownMs: 1000,
        maxCooldownRetries: 1,
        sleepFn: async (ms: number) => {
          nowMs += ms;
        },
        nowFn: () => nowMs,
      });

      expect(cleanSongQueryAlbumTitle("Disセンス / Don't Do It")).not.toMatch(/センス/);
      expect(cleanSongQueryAlbumTitle('Sunshine / Crowd Control')).toBe('Sunshine');

      expect(isUnverifiedWikimediaUrl('https://upload.wikimedia.org/wikipedia/commons/b/b6/Vinyl_record.svg')).toBe(true);
      expect(isUnverifiedWikimediaUrl('https://en.wikipedia.org/wiki/File:Slipmatt.jpg')).toBe(true);
      expect(isVerifiedItunesArtworkUrl('https://is1-ssl.mzstatic.com/image/thumb/Music124/rave/600x600bb.jpg')).toBe(true);
      expect(isVerifiedItunesArtworkUrl('https://upload.wikimedia.org/wikipedia/commons/b/b6/Vinyl_record.svg')).toBe(false);
      expect(sanitizeImageUrl('https://upload.wikimedia.org/wikipedia/commons/b/b6/Vinyl_record.svg')).toBe('');

      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('lookup?id=777123')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                {
                  wrapperType: 'artist',
                  artistId: 777123,
                  artistName: 'Jimmy J & Cru-L-T',
                  primaryGenreName: 'Electronic',
                },
                {
                  wrapperType: 'collection',
                  collectionType: 'Album',
                  artistId: 777123,
                  artistName: 'Jimmy J & Cru-L-T',
                  collectionId: 999111,
                  collectionName: 'Sunshine / Crowd Control - Single',
                  primaryGenreName: 'Electronic',
                  releaseDate: '1994-05-01T07:00:00Z',
                  trackCount: 2,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music/rave1994/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }
        if (url.includes('entity=song') && decodeURIComponent(url).includes('Sunshine')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                {
                  wrapperType: 'track',
                  kind: 'song',
                  artistId: 777123,
                  artistName: 'Jimmy J & Cru-L-T',
                  collectionId: 999111,
                  collectionName: 'Sunshine / Crowd Control - Single',
                  trackName: 'Sunshine',
                  primaryGenreName: 'Electronic',
                  releaseDate: '1994-05-01T07:00:00Z',
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music/rave1994/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }
        return {
          ok: true,
          status: 200,
          headers: { get: () => null },
          json: async () => ({ results: [] }),
        } as any;
      });

      try {
        const res = await scrapeImageUrlBackend(
          'Jimmy J & Cru-L-T',
          'artist',
          'Happy Hardcore',
          'UK electronic happy hardcore duo active in 1994.',
          'London, UK',
          [{ albumName: 'Sunshine / Crowd Control', releaseYear: '1994' }],
          'gb',
          '1993',
          { pacer }
        );

        expect(res.imageUrl).toContain('600x600bb.jpg');
        expect(isVerifiedItunesArtworkUrl(res.imageUrl)).toBe(true);
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('21-category compound-first genre taxonomy cleanly separates electronic hardcore from rock/metal and supports unlisted micro-genres', () => {
      // Check 1: Electronic hardcore compounds map strictly to electronic and never rock/metal/punk
      for (const electronicCompound of [
        'Happy Hardcore',
        'Breakbeat Hardcore',
        'UK Hardcore',
        'Hardcore Techno',
        'Gabber',
      ]) {
        const resolved = resolveGenreFamilies(electronicCompound.toLowerCase());
        expect(resolved.families.has('electronic')).toBe(true);
        expect(resolved.families.has('punk')).toBe(false);
        expect(resolved.families.has('rock')).toBe(false);
        expect(resolved.families.has('metal')).toBe(false);

        expect(evaluateGenreMatch('Dance', electronicCompound, 'UK rave producer.')).toBe(true);
        expect(evaluateGenreMatch('Electronic', electronicCompound, 'UK rave producer.')).toBe(true);
        expect(evaluateGenreMatch('Hardcore', electronicCompound, 'UK rave producer.')).toBe(true);
        expect(evaluateGenreMatch('Metal', electronicCompound, 'UK rave duo.')).toBe(false);
        expect(evaluateGenreMatch('Rock', electronicCompound, 'UK rave DJ.')).toBe(false);
        expect(evaluateGenreMatch('Punk', electronicCompound, 'UK rave act.')).toBe(false);
      }

      // Guitar hardcore and bare hardcore with rock/punk/band context stay in rock/punk/metal and reject Apple ID 1050 Hardcore
      for (const guitarHardcore of ['Hardcore Punk', 'Post-Hardcore', 'Metalcore', 'NYHC']) {
        expect(evaluateGenreMatch('Rock', guitarHardcore, 'Underground band.')).toBe(true);
        expect(evaluateGenreMatch('Punk', guitarHardcore, 'Underground band.')).toBe(true);
        expect(evaluateGenreMatch('Hardcore', guitarHardcore, 'Underground punk band.')).toBe(false);
      }
      expect(evaluateGenreMatch('Punk', 'Hardcore', 'New York hardcore band active in 1984.')).toBe(true);
      expect(evaluateGenreMatch('Rock', 'Hardcore', 'New York hardcore band active in 1984.')).toBe(true);
      expect(evaluateGenreMatch('Hardcore', 'Hardcore', 'New York hardcore band active in 1984.')).toBe(false);
      expect(evaluateGenreMatch('Hardcore', 'Hardcore', '1993 UK rave breakbeat hardcore DJ and vinyl producer.')).toBe(true);

      // Apple 21-category taxonomy + compound crossovers
      expect(evaluateGenreMatch('Blues', 'Delta Blues', '')).toBe(true);
      expect(evaluateGenreMatch('Folk', 'Folk Metal', '')).toBe(true);
      expect(evaluateGenreMatch('Metal', 'Folk Metal', '')).toBe(true);
      expect(evaluateGenreMatch('Country', 'Country Rock', '')).toBe(true);
      expect(evaluateGenreMatch('Rock', 'Country Rock', '')).toBe(true);
      expect(evaluateGenreMatch('Jazz', 'Jazz Rap', '')).toBe(true);
      expect(evaluateGenreMatch('Hip-Hop/Rap', 'Jazz Rap', '')).toBe(true);
      expect(evaluateGenreMatch('Pop', 'Synth Pop', '')).toBe(true);
      expect(evaluateGenreMatch('Electronic', 'Synth Pop', '')).toBe(true);
      expect(evaluateGenreMatch('Reggae', 'Dub', '')).toBe(true);
      expect(evaluateGenreMatch('Latin', 'Bossa Nova', '')).toBe(true);
      expect(evaluateGenreMatch('Worldwide', 'Afrobeat', '')).toBe(true);
      expect(evaluateGenreMatch('Classical', 'Chamber Music', '')).toBe(true);
      expect(evaluateGenreMatch('Soundtrack', 'Film Score', '')).toBe(true);
      expect(evaluateGenreMatch('New Age', 'Meditation', '')).toBe(true);
      expect(evaluateGenreMatch('Singer/Songwriter', 'Acoustic', '')).toBe(true);

      // Obscure / unlisted micro-genres
      expect(evaluateGenreMatch('Dance', 'Bouncy Techno', '')).toBe(true);
      expect(evaluateGenreMatch('Electronic', 'Dungeon Synth', '')).toBe(true);
      expect(evaluateGenreMatch('Electronic', 'Hauntology', '')).toBe(true);
      expect(isCatalogCorroboratedNonHostileGenre('Dance', 'Dungeon Synth')).toBe(true);
      expect(isCatalogCorroboratedNonHostileGenre('Electronic', 'Hauntology')).toBe(true);
      expect(isCatalogCorroboratedNonHostileGenre('Dance', 'Sasscore')).toBe(false);
    });

    it('Tier 3B recovers Jimmy J & Cru-L-T (Dance) vinyl slash tracks and Tier 1 backfills Dougal & pre-digital DJ Sy safely', async () => {
      // Case A: Jimmy J & Cru-L-T (#1458396908, iTunes 'Dance', vinyl slash titles)
      const jimmySpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('entity=song') && decodeURIComponent(url).includes('Six Days')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                {
                  wrapperType: 'track',
                  kind: 'song',
                  artistId: 1458396908,
                  artistName: 'Jimmy J & Cru-L-T',
                  collectionId: 1458397001,
                  collectionName: 'Six Days',
                  trackName: 'Six Days',
                  primaryGenreName: 'Dance',
                  releaseDate: '1994-06-01T07:00:00Z',
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music/sixdays/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }
        if (url.includes('lookup?id=1458396908')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 1458396908, artistName: 'Jimmy J & Cru-L-T', primaryGenreName: 'Dance' },
                {
                  wrapperType: 'collection',
                  artistId: 1458396908,
                  collectionId: 1458397001,
                  collectionName: 'Six Days - Single',
                  primaryGenreName: 'Dance',
                  releaseDate: '1994-06-01T07:00:00Z',
                  trackCount: 2,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music/sixdays/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ results: [] }) } as any;
      });

      try {
        const jimmyRes = await scrapeImageUrlBackend(
          'Jimmy J & Cru-L-T',
          'artist',
          'Happy Hardcore',
          'Early 1990s UK happy hardcore and breakbeat rave production duo.',
          'UK',
          [{ albumName: 'Six Days / Take Me Away', releaseYear: '1994' }],
          'gb',
          '1993'
        );
        expect(jimmyRes.itunesArtistId).toBe(1458396908);
        expect(jimmyRes.imageUrl).toContain('600x600bb.jpg');
        expect(jimmyRes.reconciledDiscography[0].itunesCollectionId).toBe(1458397001);
      } finally {
        jimmySpy.mockRestore();
      }

      // Case B: DJ Sy (#1586516742, Apple 'Hardcore', foundedYear='1989') with 2010s digital solo releases
      // plus Dougal (#256685011, 'Hardcore') whose Gemini titles are mix compilations ("Bonkers")
      const djSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('term=DJ%20Sy&entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [{ wrapperType: 'artist', artistId: 1586516742, artistName: 'DJ Sy', primaryGenreName: 'Hardcore' }],
            }),
          } as any;
        }
        if (url.includes('lookup?id=1586516742')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                {
                  wrapperType: 'collection',
                  artistId: 1586516742,
                  collectionId: 1586516801,
                  collectionName: 'Ready to Go',
                  primaryGenreName: 'Hardcore',
                  releaseDate: '2012-03-01T08:00:00Z',
                  trackCount: 4,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music/djsy1/100x100bb.jpg',
                },
                {
                  wrapperType: 'collection',
                  artistId: 1586516742,
                  collectionId: 1586516802,
                  collectionName: 'Haunted Memories',
                  primaryGenreName: 'Hardcore',
                  releaseDate: '2014-06-01T07:00:00Z',
                  trackCount: 4,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music/djsy2/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }
        if (url.includes('term=Dougal&entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [{ wrapperType: 'artist', artistId: 256685011, artistName: 'Dougal', primaryGenreName: 'Hardcore' }],
            }),
          } as any;
        }
        if (url.includes('lookup?id=256685011')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                {
                  wrapperType: 'collection',
                  artistId: 256685011,
                  collectionId: 256685101,
                  collectionName: 'Focus',
                  primaryGenreName: 'Hardcore',
                  releaseDate: '1996-05-01T07:00:00Z',
                  trackCount: 2,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music/dougal1/100x100bb.jpg',
                },
                {
                  wrapperType: 'collection',
                  artistId: 256685011,
                  collectionId: 256685102,
                  collectionName: 'Collected Anthems',
                  primaryGenreName: 'Hardcore',
                  releaseDate: '2010-08-01T07:00:00Z',
                  trackCount: 12,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music/dougal2/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ results: [] }) } as any;
      });

      try {
        const syRes = await scrapeImageUrlBackend(
          'DJ Sy',
          'artist',
          'Happy Hardcore',
          'Veteran UK hardcore DJ.',
          'Birmingham, UK',
          [{ albumName: 'Quosh Records 1995 Mix', releaseYear: '1995' }],
          'gb',
          '1989'
        );
        expect(syRes.itunesArtistId).toBe(1586516742);
        expect(syRes.imageUrl).toContain('600x600bb.jpg');
        expect(syRes.reconciledDiscography).toHaveLength(2);

        const dougalRes = await scrapeImageUrlBackend(
          'Dougal',
          'artist',
          'Happy Hardcore',
          'UK happy hardcore pioneer behind Bonkers.',
          'UK',
          [{ albumName: 'Bonkers Vol. 1', releaseYear: '1996' }],
          'gb',
          '1991'
        );
        expect(dougalRes.itunesArtistId).toBe(256685011);
        expect(dougalRes.imageUrl).toContain('600x600bb.jpg');
        expect(dougalRes.reconciledDiscography).toHaveLength(2);
      } finally {
        djSpy.mockRestore();
      }
    });

    it('Pacer deadlineReached is reported distinctly from rateLimited when budget expires with 0 HTTP 403/429s', async () => {
      let nowMs = 500_000;
      const pacer = createItunesPacer({
        minIntervalMs: 3500,
        cooldownMs: 50_000,
        maxCooldownRetries: 1,
        deadlineMs: 499_000,
        sleepFn: async (ms: number) => {
          nowMs += ms;
        },
        nowFn: () => nowMs,
      });

      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
        throw new Error('should not dispatch past deadline');
      });

      try {
        const res = await scrapeImageUrlBackend(
          'Billy Bunter',
          'artist',
          'Happy Hardcore',
          'UK rave DJ.',
          'London, UK',
          [{ albumName: 'Keep On Reaching', releaseYear: '1995' }],
          'gb',
          '1993',
          { pacer }
        );
        expect(fetchSpy).not.toHaveBeenCalled();
        expect(res.imageUrl).toBeNull();
        expect(res.deadlineReached).toBe(true);
        expect(res.rateLimited).toBeUndefined();
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('5. Tier-1 Phase 1.5 triple-locked exact-title + exact-year rescue recovers all 6 observed landmark albums while keeping homonyms, 1-yr drift, live/karaoke/tribute, and backfills strictly blocked', async () => {
      // Positive rescues across all 6 observed Miles Davis + Willie Nelson Tier-1 cases:
      const positiveCases = [
        {
          artist: 'Willie Nelson',
          artistId: 71676,
          artistGenre: 'Country',
          zceneGenre: 'Country',
          foundedYear: '1956',
          corroborated: { collectionId: 7167601, collectionName: 'Red Headed Stranger', primaryGenreName: 'Country', releaseDate: '1975-05-01T07:00:00Z', trackCount: 15 },
          rescuedLlm: { albumName: 'Stardust', releaseYear: '1978' },
          rescuedItunes: { collectionId: 7167602, collectionName: 'Stardust', primaryGenreName: 'Pop', releaseDate: '1978-04-01T07:00:00Z', trackCount: 10 },
          expectedAlbumName: 'Stardust',
        },
        {
          artist: 'George Jones',
          artistId: 17488,
          artistGenre: 'Country',
          zceneGenre: 'Country',
          foundedYear: '1954',
          corroborated: { collectionId: 1748801, collectionName: 'I Am What I Am', primaryGenreName: 'Country', releaseDate: '1980-09-01T07:00:00Z', trackCount: 10 },
          rescuedLlm: { albumName: 'Cold Hard Truth', releaseYear: '1999' },
          rescuedItunes: { collectionId: 1748802, collectionName: 'Cold Hard Truth', primaryGenreName: 'Pop', releaseDate: '1999-06-22T07:00:00Z', trackCount: 10 },
          expectedAlbumName: 'Cold Hard Truth',
        },
        {
          artist: 'Jerry Jeff Walker',
          artistId: 25410,
          artistGenre: 'Country',
          zceneGenre: 'Outlaw Country',
          foundedYear: '1967',
          corroborated: { collectionId: 2541001, collectionName: 'Viva Terlingua', primaryGenreName: 'Country', releaseDate: '1973-09-01T07:00:00Z', trackCount: 9 },
          rescuedLlm: { albumName: "Driftin' Way of Life", releaseYear: '1969' },
          rescuedItunes: { collectionId: 2541002, collectionName: "Driftin' Way of Life", primaryGenreName: 'Singer/Songwriter', releaseDate: '1969-05-01T07:00:00Z', trackCount: 11 },
          expectedAlbumName: "Driftin' Way of Life",
        },
        {
          artist: 'Ray Wylie Hubbard',
          artistId: 2563259,
          artistGenre: 'Country',
          zceneGenre: 'Outlaw Country',
          foundedYear: '1975',
          corroborated: { collectionId: 256325901, collectionName: 'Loco Gringo\'s Lament', primaryGenreName: 'Country', releaseDate: '1994-01-01T08:00:00Z', trackCount: 11 },
          rescuedLlm: { albumName: 'Eternal & Lowdown', releaseYear: '2001' },
          rescuedItunes: { collectionId: 256325902, collectionName: 'Eternal and Lowdown', primaryGenreName: 'Folk', releaseDate: '2001-09-18T07:00:00Z', trackCount: 10 },
          expectedAlbumName: 'Eternal and Lowdown',
        },
        {
          artist: 'Guy Clark',
          artistId: 193674,
          artistGenre: 'Country',
          zceneGenre: 'Outlaw Country',
          foundedYear: '1971',
          corroborated: { collectionId: 19367401, collectionName: 'Old No. 1', primaryGenreName: 'Country', releaseDate: '1975-11-01T08:00:00Z', trackCount: 10 },
          rescuedLlm: { albumName: 'Dublin Blues', releaseYear: '1995' },
          rescuedItunes: { collectionId: 19367402, collectionName: 'Dublin Blues', primaryGenreName: 'New Age', releaseDate: '1995-05-02T07:00:00Z', trackCount: 10 },
          expectedAlbumName: 'Dublin Blues',
        },
        {
          artist: 'Jessi Colter',
          artistId: 330917,
          artistGenre: 'Country',
          zceneGenre: 'Outlaw Country',
          foundedYear: '1970',
          corroborated: { collectionId: 33091701, collectionName: "I'm Jessi Colter", primaryGenreName: 'Country', releaseDate: '1975-01-01T08:00:00Z', trackCount: 10 },
          rescuedLlm: { albumName: 'Edge of Forever', releaseYear: '2023' },
          rescuedItunes: { collectionId: 33091702, collectionName: 'Edge of Forever', primaryGenreName: 'Rock', releaseDate: '2023-10-27T07:00:00Z', trackCount: 10 },
          expectedAlbumName: 'Edge of Forever',
        },
      ];

      for (const tc of positiveCases) {
        const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
          const url = String(input);
          if (url.includes('entity=musicArtist')) {
            return {
              ok: true,
              status: 200,
              headers: { get: () => null },
              json: async () => ({
                results: [{ wrapperType: 'artist', artistId: tc.artistId, artistName: tc.artist, primaryGenreName: tc.artistGenre }],
              }),
            } as any;
          }
          if (url.includes(`lookup?id=${tc.artistId}&entity=album`)) {
            return {
              ok: true,
              status: 200,
              headers: { get: () => null },
              json: async () => ({
                results: [
                  { wrapperType: 'artist', artistId: tc.artistId, artistName: tc.artist },
                  { wrapperType: 'collection', artistId: tc.artistId, ...tc.corroborated, artworkUrl100: 'https://example.com/ok/100x100bb.jpg' },
                  { wrapperType: 'collection', artistId: tc.artistId, ...tc.rescuedItunes, artworkUrl100: 'https://example.com/rescued/100x100bb.jpg' },
                ],
              }),
            } as any;
          }
          return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ results: [] }) } as any;
        });

        try {
          const res = await scrapeImageUrlBackend(
            tc.artist,
            'artist',
            tc.zceneGenre,
            `${tc.artist} country pioneer.`,
            'Texas, USA',
            [
              { albumName: tc.corroborated.collectionName, releaseYear: tc.corroborated.releaseDate.slice(0, 4) },
              tc.rescuedLlm,
            ],
            'us',
            tc.foundedYear
          );
          expect(res.itunesArtistId).toBe(tc.artistId);
          expect(res.reconciledDiscography.some((d) => d.albumName === tc.expectedAlbumName && d.releaseYear === tc.rescuedLlm.releaseYear)).toBe(true);
        } finally {
          fetchSpy.mockRestore();
        }
      }

      // Fail-closed negative checks:
      // 1) Jerry Jeff Walker self-titled (1972) vs 2013 Live album remains blocked
      // 2) +-1 year drift (1998 vs 1999) is strictly rejected under delta === 0
      // 3) Karaoke, Tribute, Live parenthetical, 1-track conflated single, and fuzzy partial title remain blocked
      // 4) Unprompted backfill never pulls rescued/wrong-genre albums
      const negativeFetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [{ wrapperType: 'artist', artistId: 25410, artistName: 'Jerry Jeff Walker', primaryGenreName: 'Country' }],
            }),
          } as any;
        }
        if (url.includes('lookup?id=25410&entity=album')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 25410, artistName: 'Jerry Jeff Walker' },
                { wrapperType: 'collection', artistId: 25410, collectionId: 9001, collectionName: 'Viva Terlingua', primaryGenreName: 'Country', releaseDate: '1973-09-01T07:00:00Z', trackCount: 9, artworkUrl100: 'https://example.com/vt/100x100bb.jpg' },
                // Wrong-era live self-titled (2013 vs 1972)
                { wrapperType: 'collection', artistId: 25410, collectionId: 9002, collectionName: "Jerry Jeff Walker (Live at Dixie's Bar & Bus Stop)", primaryGenreName: 'Rock & Roll', releaseDate: '2013-01-01T08:00:00Z', trackCount: 12, artworkUrl100: 'https://example.com/live/100x100bb.jpg' },
                // 1-year drift (1970 vs 1969) -> rejected by delta === 0
                { wrapperType: 'collection', artistId: 25410, collectionId: 9003, collectionName: 'Bein Free', primaryGenreName: 'Folk', releaseDate: '1970-01-01T08:00:00Z', trackCount: 10, artworkUrl100: 'https://example.com/bf/100x100bb.jpg' },
                // Karaoke/Tribute disguised under matching year
                { wrapperType: 'collection', artistId: 25410, collectionId: 9004, collectionName: 'Mr Bojangles (Karaoke Version)', primaryGenreName: 'Pop', releaseDate: '1968-01-01T08:00:00Z', trackCount: 8, artworkUrl100: 'https://example.com/kar/100x100bb.jpg' },
                // 1-track conflated single on hostile genre with matching year
                { wrapperType: 'collection', artistId: 25410, collectionId: 9005, collectionName: 'Gypsy Songman', primaryGenreName: 'New Age', releaseDate: '1989-01-01T08:00:00Z', trackCount: 1, artworkUrl100: 'https://example.com/1tr/100x100bb.jpg' },
                // Wrong-genre album NOT proposed by LLM (must NEVER be pulled into unprompted backfill)
                { wrapperType: 'collection', artistId: 25410, collectionId: 9006, collectionName: 'Unprompted Pop Album', primaryGenreName: 'Pop', releaseDate: '1974-01-01T08:00:00Z', trackCount: 10, artworkUrl100: 'https://example.com/up/100x100bb.jpg' },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ results: [] }) } as any;
      });

      try {
        const negRes = await scrapeImageUrlBackend(
          'Jerry Jeff Walker',
          'artist',
          'Outlaw Country',
          'Outlaw country pioneer.',
          'Austin, Texas, USA',
          [
            { albumName: 'Viva Terlingua', releaseYear: '1973' },
            { albumName: 'Jerry Jeff Walker', releaseYear: '1972' },
            { albumName: 'Bein Free', releaseYear: '1969' },
            { albumName: 'Mr Bojangles', releaseYear: '1968' },
            { albumName: 'Gypsy Songman', releaseYear: '1989' },
          ],
          'us',
          '1967'
        );
        expect(negRes.reconciledDiscography).toEqual([
          { albumName: 'Viva Terlingua', releaseYear: '1973', itunesCollectionId: 9001 },
        ]);
      } finally {
        negativeFetchSpy.mockRestore();
      }

      // Direct reconcileDiscographyWithITunes() without Tier-1 flag stays 100% strict (0 rescues)
      const directStrict = reconcileDiscographyWithITunes(
        [
          { albumName: 'I Am What I Am', releaseYear: '1980' },
          { albumName: 'Cold Hard Truth', releaseYear: '1999' },
        ],
        [
          { wrapperType: 'collection', artistId: 17488, collectionId: 1748801, collectionName: 'I Am What I Am', primaryGenreName: 'Country', releaseDate: '1980-09-01T07:00:00Z', trackCount: 10 },
          { wrapperType: 'collection', artistId: 17488, collectionId: 1748802, collectionName: 'Cold Hard Truth', primaryGenreName: 'Pop', releaseDate: '1999-06-22T07:00:00Z', trackCount: 10 },
        ],
        'George Jones',
        { genre: 'Country', summary: 'Country singer.', foundedYear: '1954' }
      );
      expect(directStrict.map((d) => d.albumName)).toEqual(['I Am What I Am']);
    });

    it('6. eliminates duplicate Reconciled/Backfilled logs when GB returns identical collections (Tompall Glaser) while preserving novel GB recovery (Jessi Colter)', async () => {
      // Case A: Tompall Glaser - US has 1 match + 2 backfill collections; GB returns identical collectionIds
      const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      const tompallFetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [{ wrapperType: 'artist', artistId: 534505, artistName: 'Tompall Glaser', primaryGenreName: 'Country' }],
            }),
          } as any;
        }
        if (url.includes('lookup?id=534505&entity=album')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 534505, artistName: 'Tompall Glaser' },
                { wrapperType: 'collection', artistId: 534505, collectionId: 5341, collectionName: 'Nights on the Borderline (Remastered)', primaryGenreName: 'Country', releaseDate: '1975-01-01T08:00:00Z', trackCount: 10, artworkUrl100: 'https://example.com/tg1/100x100bb.jpg' },
                { wrapperType: 'collection', artistId: 534505, collectionId: 5342, collectionName: 'Take the Singer with the Song (Live in London, England 1974)', primaryGenreName: 'Country', releaseDate: '1974-01-01T08:00:00Z', trackCount: 12, artworkUrl100: 'https://example.com/tg2/100x100bb.jpg' },
                { wrapperType: 'collection', artistId: 534505, collectionId: 5343, collectionName: 'Tompall Sings the Songs of Shel Silverstein Flight 741', primaryGenreName: 'Country', releaseDate: '1974-06-01T07:00:00Z', trackCount: 10, artworkUrl100: 'https://example.com/tg3/100x100bb.jpg' },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ results: [] }) } as any;
      });

      try {
        const tgRes = await scrapeImageUrlBackend(
          'Tompall Glaser',
          'artist',
          'Outlaw Country',
          'Outlaw country pioneer.',
          'Spalding, Nebraska, USA',
          [
            { albumName: 'Nights on the Borderline', releaseYear: '1975' },
            { albumName: 'Charlie', releaseYear: '1973' },
          ],
          'us',
          '1957'
        );
        expect(tgRes.reconciledDiscography).toHaveLength(3);
        const backfillLogs = logSpy.mock.calls
          .map((c) => String(c[0]))
          .filter((m) => m.includes('Reconciled/Backfilled 3 verified collections from iTunes for Tompall Glaser'));
        expect(backfillLogs).toHaveLength(1);
      } finally {
        tompallFetchSpy.mockRestore();
        logSpy.mockRestore();
      }

      // Case B: Jessi Colter - GB returns a novel collectionId matching an unmatched LLM album -> recovers +1 release
      const jessiLogSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      const jessiFetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [{ wrapperType: 'artist', artistId: 330917, artistName: 'Jessi Colter', primaryGenreName: 'Country' }],
            }),
          } as any;
        }
        if (url.includes('lookup?id=330917&entity=album')) {
          const base = [
            { wrapperType: 'artist', artistId: 330917, artistName: 'Jessi Colter' },
            { wrapperType: 'collection', artistId: 330917, collectionId: 3301, collectionName: "I'm Jessi Colter", primaryGenreName: 'Country', releaseDate: '1975-01-01T08:00:00Z', trackCount: 10, artworkUrl100: 'https://example.com/jc1/100x100bb.jpg' },
            { wrapperType: 'collection', artistId: 330917, collectionId: 3302, collectionName: 'Edge of Forever', primaryGenreName: 'Rock', releaseDate: '2023-10-27T07:00:00Z', trackCount: 10, artworkUrl100: 'https://example.com/jc2/100x100bb.jpg' },
          ];
          if (url.includes('country=GB')) {
            base.push({ wrapperType: 'collection', artistId: 330917, collectionId: 3303, collectionName: 'Diamond in the Rough', primaryGenreName: 'Country', releaseDate: '1976-01-01T08:00:00Z', trackCount: 10, artworkUrl100: 'https://example.com/jc3/100x100bb.jpg' });
          }
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({ results: base }),
          } as any;
        }
        return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ results: [] }) } as any;
      });

      try {
        const jcRes = await scrapeImageUrlBackend(
          'Jessi Colter',
          'artist',
          'Outlaw Country',
          'Outlaw country pioneer.',
          'Phoenix, Arizona, USA',
          [
            { albumName: "I'm Jessi Colter", releaseYear: '1975' },
            { albumName: 'Diamond in the Rough', releaseYear: '1976' },
            { albumName: 'Edge of Forever', releaseYear: '2023' },
          ],
          'us',
          '1970'
        );
        expect(jcRes.reconciledDiscography.map((d) => d.albumName)).toEqual([
          "I'm Jessi Colter",
          'Diamond in the Rough',
          'Edge of Forever',
        ]);
        expect(
          jessiLogSpy.mock.calls.some((c) => String(c[0]).includes('[Secondary Storefront Reconciliation | GB]') && String(c[0]).includes('recovered 1 additional verified release(s)'))
        ).toBe(true);
      } finally {
        jessiFetchSpy.mockRestore();
        jessiLogSpy.mockRestore();
      }
    });
  });

  describe('V49 Conjunction Normalization, Tier 1 Filter Observability & Backfill Rule 38 Guard', () => {
    it('1. normalizeScraperArtistName edge-case truth table handles infix &/+ while guarding +44, A+, +/-, &ME, 2+2, Sam Dave, and Mars Volta', () => {
      expect(normalizeScraperArtistName('+44')).toBe('44');
      expect(normalizeScraperArtistName('44')).toBe('44');
      expect(normalizeScraperArtistName('A+')).toBe('a');
      expect(normalizeScraperArtistName('A +')).toBe('a');
      expect(normalizeScraperArtistName('C++')).toBe('c');
      expect(normalizeScraperArtistName('+/-')).toBe('');
      expect(normalizeScraperArtistName('&ME')).toBe('me');
      expect(normalizeScraperArtistName('A && B')).toBe('ab');
      expect(normalizeScraperArtistName('2+2')).toBe('22');
      expect(normalizeScraperArtistName('A+B')).toBe('ab');

      expect(normalizeScraperArtistName('Sunn O)))')).toBe('sunno');
      expect(normalizeScraperArtistName('Sunn O))) & Boris')).toBe('sunnoandboris');
      expect(normalizeScraperArtistName('Sunn O))) and Boris')).toBe('sunnoandboris');

      expect(normalizeScraperArtistName('Florence + the Machine')).toBe('florenceandthemachine');
      expect(normalizeScraperArtistName('Florence and the Machine')).toBe('florenceandthemachine');
      expect(normalizeScraperArtistName('Dan + Shay')).toBe('danandshay');
      expect(normalizeScraperArtistName('Dan and Shay')).toBe('danandshay');

      expect(normalizeScraperArtistName('X&Y')).toBe('xandy');
      expect(normalizeScraperArtistName('X & Y')).toBe('xandy');
      expect(normalizeScraperArtistName('X and Y')).toBe('xandy');

      expect(normalizeScraperArtistName('B.B. & Q. Band')).toBe('bbandqband');
      expect(normalizeScraperArtistName('B.B. and Q. Band')).toBe('bbandqband');

      expect(normalizeScraperArtistName('Sam & Dave')).toBe('samanddave');
      expect(normalizeScraperArtistName('Sam and Dave')).toBe('samanddave');
      expect(normalizeScraperArtistName('Sam Dave')).toBe('samdave');
      expect(normalizeScraperArtistName('Sam & Dave')).not.toBe(normalizeScraperArtistName('Sam Dave'));

      expect(normalizeScraperArtistName('Lloyd Cole & The Commotions')).toBe('lloydcoleandthecommotions');
      expect(normalizeScraperArtistName('Lloyd Cole and the Commotions')).toBe('lloydcoleandthecommotions');
      expect(normalizeScraperArtistName('Lloyd Cole')).toBe('lloydcole');
      expect(normalizeScraperArtistName('Lloyd Cole & Lloyd Cole & The Commotions')).toBe('lloydcoleandlloydcoleandthecommotions');

      expect(normalizeScraperArtistName('At the Drive-In & The Mars Volta')).toBe('atthedriveinandthemarsvolta');
      expect(normalizeScraperArtistName('At the Drive-In')).toBe('atthedrivein');
      expect(normalizeScraperArtistName('At the Drive-In & The Mars Volta')).not.toBe(
        normalizeScraperArtistName('At the Drive-In')
      );
    });

    it('2. keeps front-door resolver and display-name adoption strictly isolated from conjunction normalization', async () => {
      // Default artistNamesMatchWithOptionalThe preserves pre-existing strictness
      expect(artistNamesMatchWithOptionalThe('Lloyd Cole & The Commotions', 'Lloyd Cole and the Commotions')).toBe(false);
      // Opt-in normalizeConjunctions handles "&" <-> "and" + optional leading "The " while keeping "The The" guarded
      expect(
        artistNamesMatchWithOptionalThe('Lloyd Cole & The Commotions', 'Lloyd Cole and the Commotions', {
          normalizeConjunctions: true,
        })
      ).toBe(true);
      expect(
        artistNamesMatchWithOptionalThe('The B.B. & Q. Band', 'B.B. and Q. Band', {
          normalizeConjunctions: true,
        })
      ).toBe(true);
      expect(
        artistNamesMatchWithOptionalThe('The The', 'The', {
          normalizeConjunctions: true,
        })
      ).toBe(false);

      // Display-name adoption stays untouched (returns null when spelling differs by & vs and)
      expect(
        resolveVerifiedItunesArtistDisplayName(['Lloyd Cole & The Commotions'], 'Lloyd Cole and the Commotions')
      ).toBeNull();

      // Front-door resolver stays untouched (does not snap "Lloyd Cole and the Commotions" -> "Lloyd Cole & The Commotions")
      const frontDoorFetchSpy = vi.spyOn(global, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 273751183, artistName: 'Lloyd Cole & The Commotions', primaryGenreName: 'Pop' },
                { wrapperType: 'artist', artistId: 530142, artistName: 'Lloyd Cole', primaryGenreName: 'Rock' },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ results: [] }) } as any;
      });
      try {
        const canonical = await resolveItunesCanonicalArtistNameBackend(
          'Lloyd Cole and the Commotions',
          'Indie Pop',
          'Glasgow, Scotland, UK',
          'Scottish indie pop band',
          1500
        );
        expect(canonical).toBeNull();
      } finally {
        frontDoorFetchSpy.mockRestore();
      }
    });

    it('3. rescues Lloyd Cole and the Commotions via Tier 1 Hit in GB (#273751183) with US secondary Mainstream reconciliation and 0 wasted fallbacks', async () => {
      const requestedUrls: string[] = [];
      const fetchSpy = vi.spyOn(global, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        requestedUrls.push(url);
        if (url.includes('entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 273751183, artistName: 'Lloyd Cole & The Commotions', primaryGenreName: 'Pop' },
                { wrapperType: 'artist', artistId: 530142, artistName: 'Lloyd Cole', primaryGenreName: 'Rock' },
              ],
            }),
          } as any;
        }
        if (url.includes('lookup?id=273751183&entity=album') && url.includes('country=GB')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 273751183, artistName: 'Lloyd Cole & The Commotions', primaryGenreName: 'Pop' },
                { wrapperType: 'collection', artistId: 273751183, collectionId: 1444138482, collectionName: 'Rattlesnakes (Remastered)', primaryGenreName: 'Pop', releaseDate: '1984-10-12T08:00:00Z', trackCount: 10, artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/rattlesnakes/100x100bb.jpg' },
                { wrapperType: 'collection', artistId: 273751183, collectionId: 1444022888, collectionName: 'Easy Pieces (Remastered)', primaryGenreName: 'Pop', releaseDate: '1985-11-22T08:00:00Z', trackCount: 10, artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/easypieces/100x100bb.jpg' },
              ],
            }),
          } as any;
        }
        if (url.includes('lookup?id=273751183&entity=album')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 273751183, artistName: 'Lloyd Cole & The Commotions', primaryGenreName: 'Pop' },
                { wrapperType: 'collection', artistId: 273751183, collectionId: 1444138482, collectionName: 'Rattlesnakes (Remastered)', primaryGenreName: 'Pop', releaseDate: '1984-10-12T08:00:00Z', trackCount: 10, artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/rattlesnakes/100x100bb.jpg' },
                { wrapperType: 'collection', artistId: 273751183, collectionId: 1444022888, collectionName: 'Easy Pieces (Remastered)', primaryGenreName: 'Pop', releaseDate: '1985-11-22T08:00:00Z', trackCount: 10, artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/easypieces/100x100bb.jpg' },
                { wrapperType: 'collection', artistId: 273751183, collectionId: 716099289, collectionName: 'Mainstream', primaryGenreName: 'Pop', releaseDate: '1987-10-26T08:00:00Z', trackCount: 10, artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/mainstream/100x100bb.jpg' },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ results: [] }) } as any;
      });

      try {
        const res = await scrapeImageUrlBackend(
          'Lloyd Cole and the Commotions',
          'artist',
          'Indie Pop',
          'Lloyd Cole and the Commotions brought an urbane, cinematic sophistication to guitar pop.',
          'Glasgow, Scotland, UK',
          [
            { albumName: 'Rattlesnakes', releaseYear: '1984' },
            { albumName: 'Easy Pieces', releaseYear: '1985' },
            { albumName: 'Mainstream', releaseYear: '1987' },
          ],
          'gb',
          '1982'
        );

        expect(res.itunesArtistId).toBe(273751183);
        expect(res.imageUrl).toMatch(/^https:\/\/is1-ssl\.mzstatic\.com\/.*600x600bb\.jpg$/);
        expect(res.verifiedArtistName).toBeNull();
        expect(res.reconciledDiscography).toEqual([
          { albumName: 'Rattlesnakes', releaseYear: '1984', itunesCollectionId: 1444138482 },
          { albumName: 'Easy Pieces', releaseYear: '1985', itunesCollectionId: 1444022888 },
          { albumName: 'Mainstream', releaseYear: '1987', itunesCollectionId: 716099289 },
        ]);
        // Only 3 HTTP calls: Tier 1 GB search, GB lookup, US secondary reconciliation lookup
        expect(requestedUrls).toHaveLength(3);
        expect(requestedUrls.some((u) => u.includes('The%20Lloyd%20Cole'))).toBe(false);
        expect(requestedUrls.some((u) => u.includes('UK&'))).toBe(false);
        expect(requestedUrls.some((u) => u.includes('entity=song'))).toBe(false);
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('4. Tier 3B rescues Lloyd Cole & The Commotions (#273751183) while blocking solo #530142 on single-album Mainstream GB', async () => {
      // Case A: musicArtist returns [] -> Tier 3B song queries return mixed #273751183 and solo #530142 ("Lloyd Cole & Lloyd Cole & The Commotions")
      const mixedSpy = vi.spyOn(global, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('entity=musicArtist')) {
          return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ results: [] }) } as any;
        }
        if (url.includes('entity=song&limit=15')) {
          if (url.includes('Rattlesnakes')) {
            return {
              ok: true,
              status: 200,
              headers: { get: () => null },
              json: async () => ({
                results: [
                  { wrapperType: 'track', kind: 'song', artistId: 273751183, artistName: 'Lloyd Cole & The Commotions', collectionId: 1444138482, collectionName: 'Rattlesnakes (Remastered)', trackName: 'Rattlesnakes', primaryGenreName: 'Pop', releaseDate: '1984-10-12T08:00:00Z' },
                  { wrapperType: 'track', kind: 'song', artistId: 530142, artistName: 'Lloyd Cole & Lloyd Cole & The Commotions', collectionId: 1452867765, collectionName: 'Rattlesnakes', trackName: 'Rattlesnakes', primaryGenreName: 'Rock', releaseDate: '1984-10-12T08:00:00Z' },
                ],
              }),
            } as any;
          }
          if (url.includes('Easy%20Pieces')) {
            return {
              ok: true,
              status: 200,
              headers: { get: () => null },
              json: async () => ({
                results: [
                  { wrapperType: 'track', kind: 'song', artistId: 273751183, artistName: 'Lloyd Cole & The Commotions', collectionId: 1444022888, collectionName: 'Easy Pieces (Remastered)', trackName: 'Lost Weekend', primaryGenreName: 'Pop', releaseDate: '1985-11-22T08:00:00Z' },
                ],
              }),
            } as any;
          }
          if (url.includes('Mainstream')) {
            return {
              ok: true,
              status: 200,
              headers: { get: () => null },
              json: async () => ({
                results: [
                  { wrapperType: 'track', kind: 'song', artistId: 530142, artistName: 'Lloyd Cole & Lloyd Cole & The Commotions', collectionId: 1442246476, collectionName: 'Mainstream', trackName: 'Mainstream', primaryGenreName: 'Rock', releaseDate: '1987-10-26T08:00:00Z' },
                ],
              }),
            } as any;
          }
        }
        if (url.includes('lookup?id=273751183&entity=album')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 273751183, artistName: 'Lloyd Cole & The Commotions', primaryGenreName: 'Pop' },
                { wrapperType: 'collection', artistId: 273751183, collectionId: 1444138482, collectionName: 'Rattlesnakes (Remastered)', primaryGenreName: 'Pop', releaseDate: '1984-10-12T08:00:00Z', trackCount: 10, artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/rattlesnakes/100x100bb.jpg' },
                { wrapperType: 'collection', artistId: 273751183, collectionId: 1444022888, collectionName: 'Easy Pieces (Remastered)', primaryGenreName: 'Pop', releaseDate: '1985-11-22T08:00:00Z', trackCount: 10, artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/easypieces/100x100bb.jpg' },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ results: [] }) } as any;
      });

      try {
        const res = await scrapeImageUrlBackend(
          'Lloyd Cole and the Commotions',
          'artist',
          'Indie Pop',
          'Scottish indie pop band.',
          'Glasgow, Scotland, UK',
          [
            { albumName: 'Rattlesnakes', releaseYear: '1984' },
            { albumName: 'Easy Pieces', releaseYear: '1985' },
            { albumName: 'Mainstream', releaseYear: '1987' },
          ],
          'gb',
          '1982'
        );
        expect(res.itunesArtistId).toBe(273751183);
        expect(res.imageUrl).toContain('600x600bb.jpg');
      } finally {
        mixedSpy.mockRestore();
      }

      // Case B: Single-album GB "Mainstream" returning ONLY solo #530142 must fail closed to Tier 4 (never attach solo #530142)
      const soloOnlySpy = vi.spyOn(global, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [{ wrapperType: 'artist', artistId: 530142, artistName: 'Lloyd Cole', primaryGenreName: 'Rock' }],
            }),
          } as any;
        }
        if (url.includes('entity=song&limit=15')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'track', kind: 'song', artistId: 530142, artistName: 'Lloyd Cole & Lloyd Cole & The Commotions', collectionId: 1442246476, collectionName: 'Mainstream', trackName: 'Mainstream', primaryGenreName: 'Rock', releaseDate: '1987-10-26T08:00:00Z' },
                { wrapperType: 'track', kind: 'song', artistId: 530142, artistName: 'Lloyd Cole', collectionId: 1442246476, collectionName: 'Mainstream', trackName: 'My Bag', primaryGenreName: 'Rock', releaseDate: '1987-10-26T08:00:00Z' },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ results: [] }) } as any;
      });

      try {
        const soloRejected = await scrapeImageUrlBackend(
          'Lloyd Cole and the Commotions',
          'artist',
          'Indie Pop',
          'Scottish indie pop band.',
          'Glasgow, Scotland, UK',
          [{ albumName: 'Mainstream', releaseYear: '1987' }],
          'gb',
          '1982'
        );
        expect(soloRejected).toEqual({
          imageUrl: null,
          reconciledDiscography: [{ albumName: 'Mainstream', releaseYear: '1987' }],
          itunesArtistId: null,
        });
      } finally {
        soloOnlySpy.mockRestore();
      }
    });

    it('5. recovers Florence + the Machine, Sam & Dave without Sam Dave collision, and Echo and the Bunnymen without Spoken Word homonym', async () => {
      const fetchSpy = vi.spyOn(global, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('entity=musicArtist')) {
          if (url.includes('Florence')) {
            return {
              ok: true,
              status: 200,
              headers: { get: () => null },
              json: async () => ({
                results: [
                  { wrapperType: 'artist', artistId: 281070699, artistName: 'Florence + the Machine', primaryGenreName: 'Alternative' },
                  { wrapperType: 'artist', artistId: 924551002, artistName: 'Conway the Machine', primaryGenreName: 'Hip-Hop/Rap' },
                ],
              }),
            } as any;
          }
          if (url.includes('Sam')) {
            return {
              ok: true,
              status: 200,
              headers: { get: () => null },
              json: async () => ({
                results: [
                  { wrapperType: 'artist', artistId: 721242, artistName: 'Sam & Dave', primaryGenreName: 'R&B/Soul' },
                  { wrapperType: 'artist', artistId: 1399216754, artistName: 'Sam Dave', primaryGenreName: 'R&B/Soul' },
                ],
              }),
            } as any;
          }
          if (url.includes('Echo')) {
            return {
              ok: true,
              status: 200,
              headers: { get: () => null },
              json: async () => ({
                results: [
                  { wrapperType: 'artist', artistId: 829532, artistName: 'Echo & The Bunnymen', primaryGenreName: 'Alternative' },
                  { wrapperType: 'artist', artistId: 1531322991, artistName: 'Echo and the Bunnymen', primaryGenreName: 'Spoken Word' },
                ],
              }),
            } as any;
          }
        }
        if (url.includes('lookup?id=281070699&entity=album')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 281070699, artistName: 'Florence + the Machine', primaryGenreName: 'Alternative' },
                { wrapperType: 'collection', artistId: 281070699, collectionId: 1440765580, collectionName: 'Lungs', primaryGenreName: 'Alternative', releaseDate: '2009-07-03T08:00:00Z', trackCount: 13, artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/lungs/100x100bb.jpg' },
              ],
            }),
          } as any;
        }
        if (url.includes('lookup?id=721242&entity=album')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 721242, artistName: 'Sam & Dave', primaryGenreName: 'R&B/Soul' },
                { wrapperType: 'collection', artistId: 721242, collectionId: 58325412, collectionName: 'Hold On, I’m Comin’', primaryGenreName: 'R&B/Soul', releaseDate: '1966-03-01T08:00:00Z', trackCount: 12, artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/holdon/100x100bb.jpg' },
              ],
            }),
          } as any;
        }
        if (url.includes('lookup?id=829532&entity=album')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 829532, artistName: 'Echo & The Bunnymen', primaryGenreName: 'Alternative' },
                { wrapperType: 'collection', artistId: 829532, collectionId: 40014200, collectionName: 'Ocean Rain', primaryGenreName: 'Alternative', releaseDate: '1984-05-04T08:00:00Z', trackCount: 9, artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/oceanrain/100x100bb.jpg' },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ results: [] }) } as any;
      });

      try {
        const florence = await scrapeImageUrlBackend(
          'Florence and the Machine',
          'artist',
          'Indie Rock',
          'British indie rock band.',
          'London, UK',
          [{ albumName: 'Lungs', releaseYear: '2009' }],
          'gb',
          '2007'
        );
        expect(florence.itunesArtistId).toBe(281070699);

        const samAndDave = await scrapeImageUrlBackend(
          'Sam and Dave',
          'artist',
          'Soul',
          'American soul duo.',
          'Miami, Florida, USA',
          [{ albumName: "Hold On, I'm Comin'", releaseYear: '1966' }],
          'us',
          '1961'
        );
        expect(samAndDave.itunesArtistId).toBe(721242);

        const echo = await scrapeImageUrlBackend(
          'Echo and the Bunnymen',
          'artist',
          'Post-Punk',
          'Liverpool post-punk band.',
          'Liverpool, UK',
          [{ albumName: 'Ocean Rain', releaseYear: '1984' }],
          'gb',
          '1978'
        );
        expect(echo.itunesArtistId).toBe(829532);
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('6. emits Tier 1 Name Filter Miss diagnostic log when raw iTunes hits exist but 0 pass name matching', async () => {
      const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      const fetchSpy = vi.spyOn(global, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 99001, artistName: 'Unrelated Tribute Act', primaryGenreName: 'Rock' },
                { wrapperType: 'artist', artistId: 99002, artistName: 'Another Mismatch', primaryGenreName: 'Pop' },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ results: [] }) } as any;
      });

      try {
        const res = await scrapeImageUrlBackend(
          'Obscure Local Band',
          'artist',
          'Indie Rock',
          'Underground act.',
          'London, UK',
          [],
          'gb',
          '1995'
        );
        expect(res.imageUrl).toBeNull();
        expect(
          logSpy.mock.calls.some((c) => {
            const msg = String(c[0]);
            return (
              msg.includes('[Tier 1 Name Filter Miss | GB]') &&
              msg.includes('had 2 raw iTunes result(s) but 0 exact name matches') &&
              msg.includes("'Unrelated Tribute Act'#99001")
            );
          })
        ).toBe(true);
      } finally {
        fetchSpy.mockRestore();
        logSpy.mockRestore();
      }
    });

    it('7. scripts/backfillNotFoundItunes.cjs computeBackfillUpdate preserves Rule 38 text-only discography on not-found and guards version on rateLimit/deadline', () => {
      const require = createRequire(import.meta.url);
      const { computeBackfillUpdate } = require(path.resolve(__dirname, '../../scripts/backfillNotFoundItunes.cjs'));

      const textDiscog = [
        { albumName: 'Rattlesnakes', releaseYear: '1984', itunesCollectionId: 99999 },
        { albumName: 'Easy Pieces', releaseYear: '1985' },
      ];

      // (a) Repeated not-found: preserves sanitized text-only discography (never wipes to []), stamps version
      const repeatedNotFound = computeBackfillUpdate(
        { imageUrl: null, reconciledDiscography: undefined, itunesArtistId: null },
        textDiscog,
        3,
        CURRENT_ITUNES_SCRAPE_VERSION,
        sanitizeTextOnlyDiscography
      );
      expect(repeatedNotFound.nextImageUrl).toBe('not-found');
      expect(repeatedNotFound.nextArtistId).toBeNull();
      expect(repeatedNotFound.nextDiscog).toEqual([
        { albumName: 'Rattlesnakes', releaseYear: '1984' },
        { albumName: 'Easy Pieces', releaseYear: '1985' },
      ]);
      expect(repeatedNotFound.nextScrapeVersion).toBe(CURRENT_ITUNES_SCRAPE_VERSION);

      // (b) Transient rateLimited / deadlineReached: preserves existingScrapeVersion and text-only discography
      const rateLimitedRes = computeBackfillUpdate(
        { imageUrl: null, reconciledDiscography: [{ albumName: 'Rattlesnakes', releaseYear: '1984' }], itunesArtistId: null, rateLimited: true },
        textDiscog,
        2,
        CURRENT_ITUNES_SCRAPE_VERSION,
        sanitizeTextOnlyDiscography
      );
      expect(rateLimitedRes.nextScrapeVersion).toBe(2);
      expect(rateLimitedRes.isTransientAbort).toBe(true);
      expect(rateLimitedRes.nextDiscog).toEqual([{ albumName: 'Rattlesnakes', releaseYear: '1984' }]);

      const deadlineRes = computeBackfillUpdate(
        { imageUrl: null, reconciledDiscography: [{ albumName: 'Rattlesnakes', releaseYear: '1984' }], itunesArtistId: null, deadlineReached: true },
        textDiscog,
        0,
        CURRENT_ITUNES_SCRAPE_VERSION,
        sanitizeTextOnlyDiscography
      );
      expect(deadlineRes.nextScrapeVersion).toBe(0);
      expect(deadlineRes.isTransientAbort).toBe(true);

      // (c) Verified hit: writes verified artwork, reconciled discography, artistId, and current version
      const verifiedHit = computeBackfillUpdate(
        {
          imageUrl: 'https://is1-ssl.mzstatic.com/image/thumb/lloyd/600x600bb.jpg',
          reconciledDiscography: [{ albumName: 'Rattlesnakes', releaseYear: '1984', itunesCollectionId: 1444138482 }],
          itunesArtistId: 273751183,
        },
        textDiscog,
        4,
        CURRENT_ITUNES_SCRAPE_VERSION,
        sanitizeTextOnlyDiscography
      );
      expect(verifiedHit.nextImageUrl).toBe('https://is1-ssl.mzstatic.com/image/thumb/lloyd/600x600bb.jpg');
      expect(verifiedHit.nextArtistId).toBe(273751183);
      expect(verifiedHit.nextDiscog).toEqual([{ albumName: 'Rattlesnakes', releaseYear: '1984', itunesCollectionId: 1444138482 }]);
      expect(verifiedHit.nextScrapeVersion).toBe(CURRENT_ITUNES_SCRAPE_VERSION);
    });
  });
});

describe('Phase 2 (Track 1): Isolated Pre-Recording Classical Fast-Path (Option A-Lite)', () => {
  it('resolves Beethoven, Mozart, and Joseph Haydn ("Franz Joseph Haydn") via 1-call US Classical search with heroItunesCollectionId and decorated Selected Works', async () => {
    const requestedUrls: string[] = [];
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
      const url = String(input);
      requestedUrls.push(url);

      if (url.includes('term=Ludwig%20van%20Beethoven&entity=album')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            resultCount: 2,
            results: [
              {
                wrapperType: 'collection',
                collectionId: 900111,
                artistName: 'Various Artists',
                collectionName: '100 Best Beethoven Relaxing Study Music',
                primaryGenreName: 'Classical',
                trackCount: 40,
                artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/junk/100x100bb.jpg',
              },
              {
                wrapperType: 'collection',
                collectionId: 1452189999,
                artistName: 'Wiener Philharmoniker & Christian Thielemann',
                collectionName: 'Beethoven: Symphonies Nos. 1-9',
                primaryGenreName: 'Classical',
                trackCount: 36,
                artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/beethoven/100x100bb.jpg',
              },
            ],
          }),
        } as any;
      }

      if (url.includes('term=Joseph%20Haydn&entity=album')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            resultCount: 2,
            results: [
              {
                wrapperType: 'collection',
                collectionId: 900222,
                artistName: 'Michael Haydn Ensemble',
                collectionName: 'Michael Haydn: Symphonies',
                primaryGenreName: 'Classical',
                trackCount: 12,
                artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/michael-haydn/100x100bb.jpg',
              },
              {
                wrapperType: 'collection',
                collectionId: 1452999888,
                artistName: 'Quatuor Mosaiques',
                collectionName: 'Franz Joseph Haydn: String Quartets, Op. 76',
                primaryGenreName: 'Classical',
                trackCount: 24,
                artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/haydn/100x100bb.jpg',
              },
            ],
          }),
        } as any;
      }

      return { ok: true, status: 200, json: async () => ({ resultCount: 0, results: [] }) } as any;
    });

    try {
      const beethovenWorks = [
        { albumName: 'Symphony No. 5 in C minor, Op. 67', releaseYear: '1808', itunesCollectionId: 77777 },
        { albumName: 'Symphony No. 9 in D minor, Op. 125', releaseYear: '1824' },
        { albumName: 'Piano Sonata No. 14 in C-sharp minor ("Moonlight")', releaseYear: '1802' },
        { albumName: 'String Quartet No. 14 in C-sharp minor, Op. 131', releaseYear: '1826' },
      ];

      const beethovenResult = await scrapeImageUrlBackend(
        'Ludwig van Beethoven',
        'artist',
        'Classical',
        'German composer bridging Classical and Romantic eras.',
        'Bonn, Germany',
        beethovenWorks,
        'de',
        '1770',
        { essentialAlbums: ['Symphony No. 9', 'Symphony No. 5'] }
      );

      expect(requestedUrls).toHaveLength(1);
      expect(requestedUrls[0]).toContain('entity=album');
      expect(requestedUrls[0]).not.toContain('country=');
      expect(requestedUrls[0]).not.toContain('entity=musicArtist');
      expect(beethovenResult.imageUrl).toBe('https://is1-ssl.mzstatic.com/image/thumb/beethoven/600x600bb.jpg');
      expect(beethovenResult.itunesArtistId).toBeNull();
      expect(beethovenResult.heroItunesCollectionId).toBe(1452189999);
      expect(beethovenResult.reconciledDiscography).toEqual([
        { albumName: 'Piano Sonata No. 14 in C-sharp minor ("Moonlight")', releaseYear: '1802' },
        { albumName: 'Symphony No. 5 in C minor, Op. 67', releaseYear: '1808', isEssential: true },
        { albumName: 'Symphony No. 9 in D minor, Op. 125', releaseYear: '1824', isEssential: true },
        { albumName: 'String Quartet No. 14 in C-sharp minor, Op. 131', releaseYear: '1826' },
      ]);

      const haydnResult = await scrapeImageUrlBackend(
        'Joseph Haydn',
        'artist',
        'Classical',
        'Austrian Classical-era master of symphony and string quartet.',
        'Vienna, Austria',
        [{ albumName: 'String Quartets, Op. 76', releaseYear: '1799' }],
        'at',
        '1732'
      );

      expect(haydnResult.imageUrl).toBe('https://is1-ssl.mzstatic.com/image/thumb/haydn/600x600bb.jpg');
      expect(haydnResult.itunesArtistId).toBeNull();
      expect(haydnResult.heroItunesCollectionId).toBe(1452999888);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('enforces shared-surname disambiguation (J.S. Bach vs. C.P.E. Bach, Robert vs. Clara Schumann, Joseph vs. Michael Haydn) and junk-compilation rejection', () => {
    const jsBach = parseClassicalComposerIdentity('J.S. Bach');
    expect(
      matchesClassicalComposerCollection(
        {
          wrapperType: 'collection',
          artistName: 'Glenn Gould',
          collectionName: 'Bach: Goldberg Variations, BWV 988',
          primaryGenreName: 'Classical',
          trackCount: 32,
          artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/jsbach/100x100bb.jpg',
        },
        jsBach
      )
    ).toBe(true);
    expect(
      matchesClassicalComposerCollection(
        {
          wrapperType: 'collection',
          artistName: 'Andras Schiff',
          collectionName: 'Johann Sebastian Bach: Goldberg Variations',
          primaryGenreName: 'Classical',
          trackCount: 32,
          artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/jsbach2/100x100bb.jpg',
        },
        jsBach
      )
    ).toBe(true);
    expect(
      matchesClassicalComposerCollection(
        {
          wrapperType: 'collection',
          artistName: 'Julian Ensemble',
          collectionName: 'Julian Bach: Keyboard Works',
          primaryGenreName: 'Classical',
          trackCount: 10,
          artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/julian/100x100bb.jpg',
        },
        jsBach
      )
    ).toBe(false);
    expect(
      matchesClassicalComposerCollection(
        {
          wrapperType: 'collection',
          artistName: 'Concerto Koln',
          collectionName: 'C.P.E. Bach: Symphonies',
          primaryGenreName: 'Classical',
          trackCount: 12,
          artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/cpe/100x100bb.jpg',
        },
        jsBach
      )
    ).toBe(false);
    expect(
      matchesClassicalComposerCollection(
        {
          wrapperType: 'collection',
          artistName: 'Academy of Ancient Music',
          collectionName: 'Johann Christian Bach: Concertos',
          primaryGenreName: 'Classical',
          trackCount: 12,
          artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/jcb/100x100bb.jpg',
        },
        jsBach
      )
    ).toBe(false);

    const cpeBach = parseClassicalComposerIdentity('C.P.E. Bach');
    expect(
      matchesClassicalComposerCollection(
        {
          wrapperType: 'collection',
          artistName: 'Andras Schiff',
          collectionName: 'Bach: Well-Tempered Clavier',
          primaryGenreName: 'Classical',
          trackCount: 48,
          artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/wtc/100x100bb.jpg',
        },
        cpeBach
      )
    ).toBe(false);
    expect(
      matchesClassicalComposerCollection(
        {
          wrapperType: 'collection',
          artistName: 'Les Amis de Philippe',
          collectionName: 'Carl Philipp Emanuel Bach: Cello Concertos',
          primaryGenreName: 'Classical',
          trackCount: 9,
          artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/cpe2/100x100bb.jpg',
        },
        cpeBach
      )
    ).toBe(true);

    const robertSchumann = parseClassicalComposerIdentity('Robert Schumann');
    expect(
      matchesClassicalComposerCollection(
        {
          wrapperType: 'collection',
          artistName: 'Beatrice Rana',
          collectionName: 'Clara Schumann: Piano Concerto in A minor',
          primaryGenreName: 'Classical',
          trackCount: 6,
          artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/clara/100x100bb.jpg',
        },
        robertSchumann
      )
    ).toBe(false);

    const mozart = parseClassicalComposerIdentity('Wolfgang Amadeus Mozart');
    const junk = {
      wrapperType: 'collection',
      artistName: 'Royal Philharmonic Orchestra',
      collectionName: 'Mozart: 50 Essential Relaxing Study Music Lullabies',
      primaryGenreName: 'Classical',
      trackCount: 50,
      artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/junk/100x100bb.jpg',
    };
    const dedicated = {
      wrapperType: 'collection',
      artistName: 'Scottish Chamber Orchestra',
      collectionName: 'Mozart: Symphonies Nos. 40 & 41',
      primaryGenreName: 'Classical',
      trackCount: 8,
      artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/mozart/100x100bb.jpg',
    };
    expect(matchesClassicalComposerCollection(junk, mozart)).toBe(false);
    expect(matchesClassicalComposerCollection(dedicated, mozart)).toBe(true);
    expect(scoreClassicalComposerCollection(dedicated, mozart)).toBeGreaterThan(0);
  });

  it('fails closed in <= 2 US calls on clean classical misses without setting rateLimited or deadlineReached', async () => {
    const calls: string[] = [];
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
      calls.push(String(input));
      return {
        ok: true,
        status: 200,
        json: async () => ({
          resultCount: 1,
          results: [
            {
              wrapperType: 'collection',
              collectionId: 9901,
              artistName: 'Various Artists',
              collectionName: 'Classical Relaxation 100 Best',
              primaryGenreName: 'Classical',
              trackCount: 50,
              artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/junk/100x100bb.jpg',
            },
          ],
        }),
      } as any;
    });

    try {
      const works = [
        { albumName: 'Keyboard Sonata in D minor', releaseYear: '1775', itunesCollectionId: 1234 },
      ];
      const res = await scrapeImageUrlBackend(
        'Ferdinand Ries',
        'artist',
        'Classical',
        'German composer and student of Beethoven.',
        'Bonn, Germany',
        works,
        'de',
        '1784'
      );

      expect(calls.length).toBeLessThanOrEqual(2);
      expect(res.imageUrl).toBeNull();
      expect(res.itunesArtistId).toBeNull();
      expect(res.heroItunesCollectionId).toBeNull();
      expect(res.rateLimited).toBeUndefined();
      expect(res.deadlineReached).toBeUndefined();
      expect(res.reconciledDiscography).toEqual([{ albumName: 'Keyboard Sonata in D minor', releaseYear: '1775' }]);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('keeps modern and post-1920 neoclassical composers (Max Richter 1966, Philip Glass 1937) out of the classical fast-path', async () => {
    const requestedUrls: string[] = [];
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
      requestedUrls.push(String(input));
      return { ok: true, status: 200, json: async () => ({ resultCount: 0, results: [] }) } as any;
    });

    try {
      await scrapeImageUrlBackend(
        'Max Richter',
        'artist',
        'Neoclassical',
        'German-born British composer blending classical orchestration and electronics.',
        'London, UK',
        [{ albumName: 'The Blue Notebooks', releaseYear: '2004' }],
        'gb',
        '1966'
      );

      expect(requestedUrls.some((u) => u.includes('entity=musicArtist'))).toBe(true);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('sorts sanitizeTextOnlyDiscography ascending by historical year (undated last, stable ties) while preserving isEssential badges', () => {
    const mozartOutOfOrder = [
      { albumName: 'Symphony No. 40 in G minor, K. 550', releaseYear: '1788', isEssential: true },
      { albumName: 'Symphony No. 41 in C major, K. 551', releaseYear: '1788' },
      { albumName: 'Le nozze di Figaro, K. 492', releaseYear: '1786', isEssential: true },
      { albumName: 'Don Giovanni, K. 527', releaseYear: '1787' },
      { albumName: 'Die Zauberflote, K. 620', releaseYear: '1791' },
      { albumName: 'Requiem in D minor, K. 626', releaseYear: '1791' },
      { albumName: 'Early Fragment', releaseYear: 'Unknown' },
    ];
    const mozartSorted = sanitizeTextOnlyDiscography(mozartOutOfOrder);
    expect(mozartSorted).toEqual([
      { albumName: 'Le nozze di Figaro, K. 492', releaseYear: '1786', isEssential: true },
      { albumName: 'Don Giovanni, K. 527', releaseYear: '1787' },
      { albumName: 'Symphony No. 40 in G minor, K. 550', releaseYear: '1788', isEssential: true },
      { albumName: 'Symphony No. 41 in C major, K. 551', releaseYear: '1788' },
      { albumName: 'Die Zauberflote, K. 620', releaseYear: '1791' },
      { albumName: 'Requiem in D minor, K. 626', releaseYear: '1791' },
      { albumName: 'Early Fragment', releaseYear: 'Unknown' },
    ]);

    const lisztOutOfOrder = [
      { albumName: 'Transcendental Etudes', releaseYear: '1852', itunesCollectionId: 999 },
      { albumName: 'Piano Sonata in B minor', releaseYear: '1853', isEssential: true },
      { albumName: 'Les Preludes', releaseYear: '1854' },
      { albumName: 'Hungarian Rhapsodies', releaseYear: '1853' },
      { albumName: 'Faust Symphony', releaseYear: '1857', isEssential: true },
    ];
    expect(sanitizeTextOnlyDiscography(lisztOutOfOrder)).toEqual([
      { albumName: 'Transcendental Etudes', releaseYear: '1852' },
      { albumName: 'Piano Sonata in B minor', releaseYear: '1853', isEssential: true },
      { albumName: 'Hungarian Rhapsodies', releaseYear: '1853' },
      { albumName: 'Les Preludes', releaseYear: '1854' },
      { albumName: 'Faust Symphony', releaseYear: '1857', isEssential: true },
    ]);
  });
});

describe('International Taxonomy: Worldwide Catch-All, Shibuya-kei/Art Pop & Leading-The Ambiguity Guard', () => {
  it('allows Worldwide/World as non-hostile catalog-corroborated umbrella for Midori Takada (#741998752) in Tier 3 while blocking Tier 1 free passes and 1-album homonyms', async () => {
    expect(evaluateGenreMatch('Worldwide', 'Ambient', '')).toBe(false);
    expect(isCatalogCorroboratedNonHostileGenre('Worldwide', 'Ambient')).toBe(true);
    expect(isCatalogCorroboratedNonHostileGenre('World', 'Ambient')).toBe(true);
    expect(isCatalogCorroboratedNonHostileGenre('Worldwide Karaoke', 'Ambient')).toBe(false);
    expect(isCatalogCorroboratedNonHostileGenre('Worldwide', 'unknown')).toBe(false);

    let nowMs = 0;
    const pacer = createItunesPacer({
      minIntervalMs: 0,
      cooldownMs: 1000,
      maxCooldownRetries: 1,
      sleepFn: async (ms: number) => {
        nowMs += ms;
      },
      nowFn: () => nowMs,
    });

    const requestedUrls: string[] = [];
    const midoriSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
      const url = String(input);
      requestedUrls.push(url);
      if (url.includes('entity=musicArtist')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => null },
          json: async () => ({
            results: [
              {
                wrapperType: 'artist',
                artistId: 741998752,
                artistName: 'Midori Takada',
                primaryGenreName: 'Worldwide',
              },
            ],
          }),
        } as any;
      }
      if (url.includes('lookup?id=741998752')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => null },
          json: async () => ({
            results: [
              {
                wrapperType: 'artist',
                artistId: 741998752,
                artistName: 'Midori Takada',
                primaryGenreName: 'Worldwide',
              },
              {
                wrapperType: 'collection',
                collectionType: 'Album',
                artistId: 741998752,
                artistName: 'Midori Takada',
                collectionId: 901001,
                collectionName: 'Through the Looking Glass',
                primaryGenreName: 'Worldwide',
                releaseDate: '1983-01-01T00:00:00Z',
                artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music124/midori1/100x100bb.jpg',
              },
              {
                wrapperType: 'collection',
                collectionType: 'Album',
                artistId: 741998752,
                artistName: 'Midori Takada',
                collectionId: 901002,
                collectionName: 'Tree of Life',
                primaryGenreName: 'Electronic',
                releaseDate: '1999-05-01T00:00:00Z',
                artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music124/midori2/100x100bb.jpg',
              },
            ],
          }),
        } as any;
      }
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: async () => ({ results: [] }),
      } as any;
    });

    try {
      const res = await scrapeImageUrlBackend(
        'Midori Takada',
        'artist',
        'Ambient',
        'Japanese ambient and minimalist percussion pioneer.',
        'Tokyo, Japan',
        [
          { albumName: 'Through the Looking Glass', releaseYear: '1983' },
          { albumName: 'Tree of Life', releaseYear: '1999' },
        ],
        'jp',
        '1981',
        { pacer }
      );
      expect(res.itunesArtistId).toBe(741998752);
      expect(res.imageUrl).toContain('600x600bb.jpg');
      expect(res.reconciledDiscography).toHaveLength(2);
      expect(requestedUrls.every((u) => u.includes('country=JP'))).toBe(true);
    } finally {
      midoriSpy.mockRestore();
    }

    // Negative test: a 1-album 'Worldwide' homonym stays blocked in Tier 3 (requires >= 2 matches)
    const homonymSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
      const url = String(input);
      if (url.includes('entity=musicArtist')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => null },
          json: async () => ({
            results: [
              {
                wrapperType: 'artist',
                artistId: 888999,
                artistName: 'Obscure Homonym Band',
                primaryGenreName: 'Worldwide',
              },
            ],
          }),
        } as any;
      }
      if (url.includes('lookup?id=888999')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => null },
          json: async () => ({
            results: [
              {
                wrapperType: 'artist',
                artistId: 888999,
                artistName: 'Obscure Homonym Band',
                primaryGenreName: 'Worldwide',
              },
              {
                wrapperType: 'collection',
                collectionType: 'Album',
                artistId: 888999,
                artistName: 'Obscure Homonym Band',
                collectionId: 888001,
                collectionName: 'First Steps',
                primaryGenreName: 'Worldwide',
                releaseDate: '2005-01-01T00:00:00Z',
                artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music/homonym/100x100bb.jpg',
              },
            ],
          }),
        } as any;
      }
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: async () => ({ results: [] }),
      } as any;
    });

    try {
      const homonymRes = await scrapeImageUrlBackend(
        'Obscure Homonym Band',
        'artist',
        'Ambient',
        'Atmospheric ambient project from Berlin.',
        'Berlin, Germany',
        [
          { albumName: 'First Steps', releaseYear: '2005' },
          { albumName: 'Second Horizon', releaseYear: '2008' },
        ],
        'de',
        '2003',
        { pacer }
      );
      expect(homonymRes.imageUrl).toBeNull();
      expect(homonymRes.itunesArtistId).toBeNull();
    } finally {
      homonymSpy.mockRestore();
    }
  });

  it('supports Shibuya-kei and Art Pop crossovers, preserves pure Electronic/Experimental isolation, and skips Tier 1 Leading-The on Tier 1 Ambiguity (Cornelius)', async () => {
    for (const appleGenre of ['Alternative', 'Rock', 'J-Pop', 'Electronic']) {
      expect(evaluateGenreMatch(appleGenre, 'Shibuya-kei / Electronic / Experimental', '')).toBe(true);
      expect(isCatalogCorroboratedNonHostileGenre(appleGenre, 'Shibuya-kei / Electronic / Experimental')).toBe(true);
    }
    for (const appleGenre of ['Rock', 'Alternative', 'Pop']) {
      expect(evaluateGenreMatch(appleGenre, 'Art Pop', '')).toBe(true);
      expect(isCatalogCorroboratedNonHostileGenre(appleGenre, 'Art Pop')).toBe(true);
    }

    // Non-regression: pure Electronic / Experimental stays strictly blocked against Rock / Pop / Alternative
    for (const appleGenre of ['Rock', 'Pop', 'Alternative']) {
      expect(evaluateGenreMatch(appleGenre, 'Electronic / Experimental', '')).toBe(false);
      expect(isCatalogCorroboratedNonHostileGenre(appleGenre, 'Electronic / Experimental')).toBe(false);
    }

    let nowMs = 0;
    const pacer = createItunesPacer({
      minIntervalMs: 0,
      cooldownMs: 1000,
      maxCooldownRetries: 1,
      sleepFn: async (ms: number) => {
        nowMs += ms;
      },
      nowFn: () => nowMs,
    });

    const requestedUrls: string[] = [];
    const corneliusSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
      const url = String(input);
      requestedUrls.push(url);
      if (url.includes('entity=musicArtist') && decodeURIComponent(url).includes('term=Cornelius')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => null },
          json: async () => ({
            results: [
              { wrapperType: 'artist', artistId: 111001, artistName: 'Cornelius', primaryGenreName: 'Electronic' },
              { wrapperType: 'artist', artistId: 111002, artistName: 'Cornelius', primaryGenreName: 'Electronic' },
              { wrapperType: 'artist', artistId: 111003, artistName: 'Cornelius', primaryGenreName: 'Dance' },
            ],
          }),
        } as any;
      }
      if (url.includes('entity=song')) {
        const decoded = decodeURIComponent(url);
        if (decoded.includes('Fantasma')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                {
                  wrapperType: 'track',
                  kind: 'song',
                  artistId: 280673,
                  artistName: 'Cornelius',
                  collectionId: 500101,
                  collectionName: 'Fantasma',
                  trackName: 'Mic Check',
                  primaryGenreName: 'Alternative',
                  releaseDate: '1997-08-06T00:00:00Z',
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music124/fantasma/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }
        if (decoded.includes('Point')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                {
                  wrapperType: 'track',
                  kind: 'song',
                  artistId: 280673,
                  artistName: 'Cornelius',
                  collectionId: 500102,
                  collectionName: 'Point',
                  trackName: 'Drop',
                  primaryGenreName: 'J-Pop',
                  releaseDate: '2001-10-24T00:00:00Z',
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music124/point/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }
      }
      if (url.includes('lookup?id=280673')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => null },
          json: async () => ({
            results: [
              { wrapperType: 'artist', artistId: 280673, artistName: 'Cornelius', primaryGenreName: 'Alternative' },
              {
                wrapperType: 'collection',
                collectionType: 'Album',
                artistId: 280673,
                artistName: 'Cornelius',
                collectionId: 500101,
                collectionName: 'Fantasma',
                primaryGenreName: 'Alternative',
                releaseDate: '1997-08-06T00:00:00Z',
                artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music124/fantasma/100x100bb.jpg',
              },
              {
                wrapperType: 'collection',
                collectionType: 'Album',
                artistId: 280673,
                artistName: 'Cornelius',
                collectionId: 500102,
                collectionName: 'Point',
                primaryGenreName: 'J-Pop',
                releaseDate: '2001-10-24T00:00:00Z',
                artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music124/point/100x100bb.jpg',
              },
            ],
          }),
        } as any;
      }
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: async () => ({ results: [] }),
      } as any;
    });

    try {
      const res = await scrapeImageUrlBackend(
        'Cornelius',
        'artist',
        'Shibuya-kei / Electronic / Experimental',
        'Keigo Oyamada project blending Shibuya-kei sampling, electronics, and indie pop.',
        'Tokyo, Japan',
        [
          { albumName: 'Fantasma', releaseYear: '1997' },
          { albumName: 'Point', releaseYear: '2001' },
        ],
        'jp',
        '1989',
        { pacer }
      );
      expect(res.itunesArtistId).toBe(280673);
      expect(res.imageUrl).toContain('600x600bb.jpg');
      expect(res.reconciledDiscography).toHaveLength(2);
      // Primary Tier 1 Ambiguity (3 exact 'Cornelius' matches) must skip Leading-The ("The Cornelius")
      expect(requestedUrls.some((u) => decodeURIComponent(u).includes('The Cornelius'))).toBe(false);
    } finally {
      corneliusSpy.mockRestore();
    }
  });

  it('Pillar 2A: deduplicates Tier 1 -> Tier 3A rejected artistId and continues US fallback tiers without re-fetching rejected regional ID', async () => {
    const pacer = createItunesPacer({ minIntervalMs: 0, cooldownMs: 10, maxCooldownRetries: 0 });
    const lookupAlbumUrls: string[] = [];
    const requestedUrls: string[] = [];

    const dedupeSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
      const url = typeof input === 'string' ? input : String(input?.url || '');
      requestedUrls.push(url);
      const parsed = new URL(url);
      const term = parsed.searchParams.get('term') || '';
      const entity = parsed.searchParams.get('entity') || '';
      if (entity === 'musicArtist' && term === 'Oxxo Xoox') {
        return {
          ok: true,
          status: 200,
          headers: { get: () => null },
          json: async () => ({
            results: [
              { wrapperType: 'artist', artistId: 951828680, artistName: 'Oxxo Xoox', primaryGenreName: 'Metal' },
            ],
          }),
        } as any;
      }
      if (url.includes('lookup?id=951828680')) {
        lookupAlbumUrls.push(url);
        return {
          ok: true,
          status: 200,
          headers: { get: () => null },
          json: async () => ({
            results: [
              { wrapperType: 'artist', artistId: 951828680, artistName: 'Oxxo Xoox', primaryGenreName: 'Metal' },
              {
                wrapperType: 'collection',
                collectionType: 'Album',
                artistId: 951828680,
                artistName: 'Oxxo Xoox',
                collectionId: 999001,
                collectionName: 'Other Unrelated Album',
                primaryGenreName: 'Metal',
                releaseDate: '2015-01-01T00:00:00Z',
                artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music124/other/100x100bb.jpg',
              },
            ],
          }),
        } as any;
      }
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: async () => ({ results: [] }),
      } as any;
    });

    try {
      const res = await scrapeImageUrlBackend(
        'Oxxo Xoox',
        'artist',
        'Avant-Garde Metal',
        'French experimental metal duo.',
        'France',
        [{ albumName: 'Nemenidah', releaseYear: '2015' }],
        'fr',
        '2011',
        { pacer }
      );
      expect(res.imageUrl).toBeNull();
      // #951828680 was looked up once on FR Tier 1, skipped in FR Tier 3A and US Tier 1/3A/3B,
      // while US fallback tiers (e.g. US Tier 3B entity=song) are still allowed to execute.
      expect(lookupAlbumUrls).toHaveLength(1);
      expect(requestedUrls.some((u) => !u.includes('country=FR') && u.includes('entity=song'))).toBe(true);
    } finally {
      dedupeSpy.mockRestore();
    }
  });

  it('Pillar 2A: enforces per-artist maxCallsPerArtist cap (9) cleanly returning perArtistCapReached without tripping job-wide deadlineReached or rateLimited', async () => {
    const pacer = createItunesPacer({
      minIntervalMs: 0,
      cooldownMs: 10,
      maxCooldownRetries: 0,
      deadlineMs: Date.now() + 60_000,
    });
    let fetchCount = 0;

    const capSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      fetchCount += 1;
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: async () => ({ results: [] }),
      } as any;
    });

    try {
      const peerCapOptions = getArtistScrapeCapOptions(false);
      expect(peerCapOptions).toEqual({ maxCallsPerArtist: 9, perArtistMaxElapsedMs: 90_000 });
      const res = await scrapeImageUrlBackend(
        'Obscure Peer Band',
        'artist',
        'Breakcore',
        'Obscure underground breakcore outfit.',
        'France',
        [
          { albumName: 'First Obscure Record', releaseYear: '2007' },
          { albumName: 'Second Obscure Record', releaseYear: '2009' },
          { albumName: 'Third Obscure Record', releaseYear: '2011' },
          { albumName: 'Fourth Obscure Record', releaseYear: '2013' },
        ],
        'fr',
        '2005',
        { pacer, ...peerCapOptions }
      );
      expect(res.imageUrl).toBeNull();
      expect(fetchCount).toBeLessThanOrEqual(peerCapOptions.maxCallsPerArtist);
      expect(res.perArtistCapReached).toBe(true);
      expect(res.deadlineReached).toBeUndefined();
      expect(res.rateLimited).toBeUndefined();
    } finally {
      capSpy.mockRestore();
    }
  });

  it('Artist Artwork Priority: selects verified isEssential over newer albums, falls back to latest verified releaseYear (never debut), and requires zero extra fetch calls', async () => {
    // 1. Direct unit check: <= 3 albums (no isEssential allowed) -> latest verified album wins over earliest debut
    const smallCatalogAlbums = [
      {
        wrapperType: 'collection',
        collectionId: 1001,
        collectionName: 'Obscure Debut',
        primaryGenreName: 'Rock',
        releaseDate: '2001-03-01T08:00:00Z',
        trackCount: 9,
        artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/debut/100x100bb.jpg',
      },
      {
        wrapperType: 'collection',
        collectionId: 1002,
        collectionName: 'Middle Album',
        primaryGenreName: 'Rock',
        releaseDate: '2006-05-01T07:00:00Z',
        trackCount: 10,
        artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/middle/100x100bb.jpg',
      },
      {
        wrapperType: 'collection',
        collectionId: 1003,
        collectionName: 'Latest Record',
        primaryGenreName: 'Rock',
        releaseDate: '2019-09-12T07:00:00Z',
        trackCount: 11,
        artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/latest/100x100bb.jpg',
      },
    ];
    const smallDiscog = [
      { albumName: 'Obscure Debut', releaseYear: '2001', itunesCollectionId: 1001 },
      { albumName: 'Middle Album', releaseYear: '2006', itunesCollectionId: 1002 },
      { albumName: 'Latest Record', releaseYear: '2019', itunesCollectionId: 1003 },
    ];
    expect(selectBestArtistArtwork(smallCatalogAlbums, smallDiscog)).toBe(
      'https://is1-ssl.mzstatic.com/image/thumb/latest/600x600bb.jpg'
    );

    // 2. Non-Apple / disallowed host on essential album is ignored in favor of valid Apple CDN verified artwork
    const mixedHostAlbums = [
      {
        wrapperType: 'collection',
        collectionId: 2001,
        collectionName: 'Essential Non Apple',
        primaryGenreName: 'Rock',
        releaseDate: '2005-01-01T08:00:00Z',
        trackCount: 10,
        artworkUrl100: 'https://upload.wikimedia.org/fake-cover.jpg',
      },
      {
        wrapperType: 'collection',
        collectionId: 2002,
        collectionName: 'Verified Modern LP',
        primaryGenreName: 'Rock',
        releaseDate: '2018-01-01T08:00:00Z',
        trackCount: 10,
        artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/modern/100x100bb.jpg',
      },
    ];
    const mixedDiscog = [
      { albumName: 'Essential Non Apple', releaseYear: '2005', itunesCollectionId: 2001, isEssential: true },
      { albumName: 'Verified Modern LP', releaseYear: '2018', itunesCollectionId: 2002 },
    ];
    expect(selectBestArtistArtwork(mixedHostAlbums, mixedDiscog)).toBe(
      'https://is1-ssl.mzstatic.com/image/thumb/modern/600x600bb.jpg'
    );

    // 3. Full scrapeImageUrlBackend integration: essentialAlbums selects Essential artwork with zero extra fetch calls
    const pacer = createItunesPacer({
      minIntervalMs: 0,
      cooldownMs: 10,
      maxCooldownRetries: 0,
      deadlineMs: Date.now() + 60_000,
    });
    let callCount = 0;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
      callCount += 1;
      const url = String(input);
      if (url.includes('entity=musicArtist')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => null },
          json: async () => ({
            results: [{ wrapperType: 'artist', artistId: 901234, artistName: 'Title Fight', primaryGenreName: 'Alternative' }],
          }),
        } as any;
      }
      if (url.includes('lookup?id=901234')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => null },
          json: async () => ({
            results: [
              {
                wrapperType: 'collection',
                artistId: 901234,
                collectionId: 501,
                collectionName: 'Shed',
                primaryGenreName: 'Alternative',
                releaseDate: '2011-05-03T07:00:00Z',
                trackCount: 12,
                artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/shed/100x100bb.jpg',
              },
              {
                wrapperType: 'collection',
                artistId: 901234,
                collectionId: 502,
                collectionName: 'Floral Green',
                primaryGenreName: 'Alternative',
                releaseDate: '2012-09-18T07:00:00Z',
                trackCount: 11,
                artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/floral-green/100x100bb.jpg',
              },
              {
                wrapperType: 'collection',
                artistId: 901234,
                collectionId: 503,
                collectionName: 'Hyperview',
                primaryGenreName: 'Alternative',
                releaseDate: '2015-02-03T08:00:00Z',
                trackCount: 10,
                artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/hyperview/100x100bb.jpg',
              },
              {
                wrapperType: 'collection',
                artistId: 901234,
                collectionId: 504,
                collectionName: 'The Last Thing You Forget',
                primaryGenreName: 'Alternative',
                releaseDate: '2009-06-01T07:00:00Z',
                trackCount: 12,
                artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/last-thing/100x100bb.jpg',
              },
            ],
          }),
        } as any;
      }
      return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ results: [] }) } as any;
    });

    try {
      const res = await scrapeImageUrlBackend(
        'Title Fight',
        'artist',
        'Post-Hardcore',
        'Kingston, PA melodic hardcore band.',
        'Kingston, PA, USA',
        [
          { albumName: 'The Last Thing You Forget', releaseYear: '2009' },
          { albumName: 'Shed', releaseYear: '2011' },
          { albumName: 'Floral Green', releaseYear: '2012' },
          { albumName: 'Hyperview', releaseYear: '2015' },
        ],
        'us',
        '2003',
        { pacer, essentialAlbums: ['Floral Green', 'Hyperview'] }
      );
      expect(callCount).toBe(2);
      expect(res.imageUrl).toBe('https://is1-ssl.mzstatic.com/image/thumb/floral-green/600x600bb.jpg');
      expect(res.reconciledDiscography.find((d) => d.albumName === 'Floral Green')?.isEssential).toBe(true);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('Alkaline Trio Past Live regression: exact verified itunesCollectionId studio LP beats earlier-indexed Past Live / (Live) edition without penalizing studio titles containing live', () => {
    const alkalineAlbums = [
      {
        wrapperType: 'collection',
        artistId: 6366194,
        collectionId: 1438000999,
        collectionName: 'Past Live: From Here to Infirmary',
        primaryGenreName: 'Punk',
        releaseDate: '2018-11-30T08:00:00Z',
        trackCount: 12,
        artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/alkaline-past-live/100x100bb.jpg',
      },
      {
        wrapperType: 'collection',
        artistId: 6366194,
        collectionId: 1440999888,
        collectionName: 'From Here to Infirmary (Live)',
        primaryGenreName: 'Punk',
        releaseDate: '2018-11-30T08:00:00Z',
        trackCount: 12,
        artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/alkaline-live-paren/100x100bb.jpg',
      },
      {
        wrapperType: 'collection',
        artistId: 6366194,
        collectionId: 1485042701,
        collectionName: 'From Here to Infirmary',
        primaryGenreName: 'Punk',
        releaseDate: '2001-04-03T07:00:00Z',
        trackCount: 12,
        artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/alkaline-studio-2001/100x100bb.jpg',
      },
      {
        wrapperType: 'collection',
        artistId: 6366194,
        collectionId: 1700000001,
        collectionName: 'Blood, Hair, And Eyeballs',
        primaryGenreName: 'Punk',
        releaseDate: '2024-01-26T08:00:00Z',
        trackCount: 11,
        artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/alkaline-2024/100x100bb.jpg',
      },
    ];

    const reconciled = [
      { albumName: 'From Here to Infirmary', releaseYear: '2001', itunesCollectionId: 1485042701, isEssential: true },
      { albumName: 'Blood, Hair, And Eyeballs', releaseYear: '2024', itunesCollectionId: 1700000001 },
    ];

    expect(selectBestArtistArtwork(alkalineAlbums, reconciled)).toBe(
      'https://is1-ssl.mzstatic.com/image/thumb/alkaline-studio-2001/600x600bb.jpg'
    );

    // Ordinary studio titles containing the word "live" must NOT be penalized behind older releases
    const studioLiveWordAlbums = [
      {
        wrapperType: 'collection',
        collectionId: 3001,
        collectionName: 'Older Debut',
        primaryGenreName: 'Rock',
        releaseDate: '1991-01-01T08:00:00Z',
        trackCount: 10,
        artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/older-debut/100x100bb.jpg',
      },
      {
        wrapperType: 'collection',
        collectionId: 3002,
        collectionName: 'Live Through This',
        primaryGenreName: 'Rock',
        releaseDate: '1994-04-12T07:00:00Z',
        trackCount: 12,
        artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/live-through-this/100x100bb.jpg',
      },
      {
        wrapperType: 'collection',
        collectionId: 3003,
        collectionName: 'Celebrity Skin (Live)',
        primaryGenreName: 'Rock',
        releaseDate: '2020-01-01T08:00:00Z',
        trackCount: 12,
        artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/celebrity-live/100x100bb.jpg',
      },
    ];
    const studioLiveWordReconciled = [
      { albumName: 'Older Debut', releaseYear: '1991', itunesCollectionId: 3001 },
      { albumName: 'Live Through This', releaseYear: '1994', itunesCollectionId: 3002 },
    ];
    expect(selectBestArtistArtwork(studioLiveWordAlbums, studioLiveWordReconciled)).toBe(
      'https://is1-ssl.mzstatic.com/image/thumb/live-through-this/600x600bb.jpg'
    );

    // Live-only fallback still returns valid artwork gracefully
    const liveOnlyAlbums = [
      {
        wrapperType: 'collection',
        collectionId: 4001,
        collectionName: 'Past Live: From Here to Infirmary',
        primaryGenreName: 'Punk',
        releaseDate: '2018-11-30T08:00:00Z',
        trackCount: 12,
        artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/alkaline-past-live/100x100bb.jpg',
      },
    ];
    expect(selectBestArtistArtwork(liveOnlyAlbums, [])).toBe(
      'https://is1-ssl.mzstatic.com/image/thumb/alkaline-past-live/600x600bb.jpg'
    );
  });

  it('selectBestArtistArtworkWithCollection returns winning collectionId across Priority 1, 2, and 3', () => {
    const albums = [
      {
        wrapperType: 'collection',
        collectionId: 1001,
        collectionName: 'Where We Stand',
        primaryGenreName: 'Rock',
        releaseDate: '1999-07-20T07:00:00Z',
        trackCount: 10,
        artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/where-we-stand/100x100bb.jpg',
      },
      {
        wrapperType: 'collection',
        collectionId: 1002,
        collectionName: 'Ocean Avenue',
        primaryGenreName: 'Rock',
        releaseDate: '2003-07-22T07:00:00Z',
        trackCount: 13,
        artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/ocean-avenue/100x100bb.jpg',
      },
      {
        wrapperType: 'collection',
        collectionId: 1003,
        collectionName: 'Southern Air',
        primaryGenreName: 'Rock',
        releaseDate: '2012-08-14T07:00:00Z',
        trackCount: 10,
        artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/southern-air/100x100bb.jpg',
      },
    ];

    expect(
      selectBestArtistArtworkWithCollection(albums, [
        { albumName: 'Where We Stand', releaseYear: '1999', itunesCollectionId: 1001 },
        { albumName: 'Ocean Avenue', releaseYear: '2003', itunesCollectionId: 1002, isEssential: true },
        { albumName: 'Southern Air', releaseYear: '2012', itunesCollectionId: 1003 },
      ])
    ).toEqual({
      imageUrl: 'https://is1-ssl.mzstatic.com/image/thumb/ocean-avenue/600x600bb.jpg',
      collectionId: 1002,
    });

    expect(
      selectBestArtistArtworkWithCollection(albums, [
        { albumName: 'Where We Stand', releaseYear: '1999', itunesCollectionId: 1001 },
        { albumName: 'Ocean Avenue', releaseYear: '2003', itunesCollectionId: 1002 },
        { albumName: 'Southern Air', releaseYear: '2012', itunesCollectionId: 1003 },
      ])
    ).toEqual({
      imageUrl: 'https://is1-ssl.mzstatic.com/image/thumb/southern-air/600x600bb.jpg',
      collectionId: 1003,
    });

    expect(selectBestArtistArtworkWithCollection(albums, [])).toEqual({
      imageUrl: 'https://is1-ssl.mzstatic.com/image/thumb/where-we-stand/600x600bb.jpg',
      collectionId: 1001,
    });
  });

  it('non-classical scrapeImageUrlBackend returns heroItunesCollectionId matching the selected hero artwork', async () => {
    const fetchMock = vi.fn().mockImplementation(async (input: any) => {
      const url = String(input);
      if (url.includes('entity=musicArtist')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            results: [{
              wrapperType: 'artist',
              artistId: 28881,
              artistName: 'Yellowcard',
              primaryGenreName: 'Alternative',
            }],
          }),
        };
      }
      if (url.includes('lookup?id=28881&entity=album')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            results: [
              { wrapperType: 'artist', artistId: 28881, artistName: 'Yellowcard' },
              {
                wrapperType: 'collection',
                artistId: 28881,
                artistName: 'Yellowcard',
                collectionId: 1001,
                collectionName: 'Where We Stand',
                primaryGenreName: 'Rock',
                releaseDate: '1999-07-20T07:00:00Z',
                trackCount: 10,
                artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/where-we-stand/100x100bb.jpg',
              },
              {
                wrapperType: 'collection',
                artistId: 28881,
                artistName: 'Yellowcard',
                collectionId: 1002,
                collectionName: 'Ocean Avenue',
                primaryGenreName: 'Rock',
                releaseDate: '2003-07-22T07:00:00Z',
                trackCount: 13,
                artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/ocean-avenue/100x100bb.jpg',
              },
            ],
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({ results: [] }) };
    });

    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetchMock as any;

    try {
      const res = await scrapeImageUrlBackend(
        'Yellowcard',
        'artist',
        'Pop Punk',
        'American pop punk band formed in Jacksonville, Florida.',
        'Jacksonville, USA',
        [
          { albumName: 'Where We Stand', releaseYear: '1999' },
          { albumName: 'Ocean Avenue', releaseYear: '2003' },
        ],
        'us',
        '1997',
        { essentialAlbums: ['Ocean Avenue'] }
      );

      expect(res.imageUrl).toBe('https://is1-ssl.mzstatic.com/image/thumb/ocean-avenue/600x600bb.jpg');
      expect(res.heroItunesCollectionId).toBe(1002);
      expect(res.itunesArtistId).toBe(28881);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  describe('Precision + Recall Canary Roster & Concurrent Batch Shared-Pacer Contract', () => {
    it('1. Canary Recall: Spy (6 taxonomy homonyms, real band #5 after Punk sort) verifies at exact cap (6) without Tier 2 waste or post-fetch cap discard', async () => {
      const requestedUrls: string[] = [];
      const pacer = createItunesPacer({ minIntervalMs: 0, cooldownMs: 10, maxCooldownRetries: 0 });
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        requestedUrls.push(url);
        if (url.includes('term=Spy&entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 1018391676, artistName: 'Spy', primaryGenreName: 'Alternative' },
                { wrapperType: 'artist', artistId: 1640729117, artistName: 'Spy', primaryGenreName: 'Alternative' },
                { wrapperType: 'artist', artistId: 1289590629, artistName: 'Spy', primaryGenreName: 'Rock' },
                { wrapperType: 'artist', artistId: 1999000001, artistName: 'Spy', primaryGenreName: 'Rock' },
                { wrapperType: 'artist', artistId: 1584189389, artistName: 'Spy', primaryGenreName: 'Punk' },
                { wrapperType: 'artist', artistId: 1522585562, artistName: 'Spy', primaryGenreName: 'Punk' },
              ],
            }),
          } as any;
        }
        // Candidate #1522585562 is the real hardcore punk Spy (sorts into top-5 ahead of 1999000001 Rock, and is 5th lookup = Call #6)
        if (url.includes('lookup?id=1522585562&entity=album')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 1522585562, artistName: 'Spy', primaryGenreName: 'Punk' },
                {
                  wrapperType: 'collection',
                  artistId: 1522585562,
                  artistName: 'Spy',
                  collectionId: 1584189401,
                  collectionName: 'Service Weapon - EP',
                  primaryGenreName: 'Punk',
                  releaseDate: '2020-10-02T07:00:00Z',
                  trackCount: 5,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/spy-service-weapon/100x100bb.jpg',
                },
                {
                  wrapperType: 'collection',
                  artistId: 1522585562,
                  artistName: 'Spy',
                  collectionId: 1681234567,
                  collectionName: 'Satisfaction',
                  primaryGenreName: 'Punk',
                  releaseDate: '2023-06-02T07:00:00Z',
                  trackCount: 10,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/spy-satisfaction/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }
        if (url.includes('lookup?id=')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                {
                  wrapperType: 'collection',
                  artistId: Number(new URL(url).searchParams.get('id')),
                  artistName: 'Spy',
                  collectionId: 880001,
                  collectionName: 'Unrelated Homonym Album',
                  primaryGenreName: 'Rock',
                  releaseDate: '2019-01-01T00:00:00Z',
                  trackCount: 8,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/homonym/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ results: [] }) } as any;
      });

      try {
        // Exact boundary cap=6 (1 Tier 1 search + 5 Tier 3A lookups = 6 calls; Tier 2 Spy US must be skipped)
        const tightRes = await scrapeImageUrlBackend(
          'Spy',
          'artist',
          'Hardcore Punk',
          'Bay Area hardcore punk band founded in 2019.',
          'Oakland, USA',
          [
            { albumName: 'Service Weapon', releaseYear: '2020' },
            { albumName: 'Satisfaction', releaseYear: '2023' },
          ],
          'us',
          '2019',
          { pacer, maxCallsPerArtist: 6, perArtistMaxElapsedMs: 90_000 }
        );
        expect(tightRes.imageUrl).toBe('https://is1-ssl.mzstatic.com/image/thumb/spy-satisfaction/600x600bb.jpg');
        expect(tightRes.itunesArtistId).toBe(1522585562);
        expect(tightRes.perArtistCapReached).toBeUndefined();
        expect(requestedUrls.some((u) => u.includes('Spy%20US'))).toBe(false);
        expect(requestedUrls.some((u) => u.includes('lookup?id=1999000001'))).toBe(false);
        expect(requestedUrls).toHaveLength(6);

        // Production peer cap helper also passes cleanly
        requestedUrls.length = 0;
        const prodCapRes = await scrapeImageUrlBackend(
          'Spy',
          'artist',
          'Hardcore Punk',
          'Bay Area hardcore punk band founded in 2019.',
          'Oakland, USA',
          [
            { albumName: 'Service Weapon', releaseYear: '2020' },
            { albumName: 'Satisfaction', releaseYear: '2023' },
          ],
          'us',
          '2019',
          { pacer, ...getArtistScrapeCapOptions(false) }
        );
        expect(prodCapRes.itunesArtistId).toBe(1522585562);
        expect(prodCapRes.imageUrl).toBe('https://is1-ssl.mzstatic.com/image/thumb/spy-satisfaction/600x600bb.jpg');
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('2. Canary Recall + Precision: Combust (#1226712991) 4-lock Hardcore mistag verifies in Tier 3A while Gabber homonyms & 1-fluke conflations stay blocked', async () => {
      const peerCaps = getArtistScrapeCapOptions(false);
      const pacer = createItunesPacer({ minIntervalMs: 0, cooldownMs: 10, maxCooldownRetries: 0 });

      // Direct unit check on shared helper
      expect(
        isCorroboratedDistributorHardcoreMistag(
          { collectionName: 'Belly of the Beast', primaryGenreName: 'Hardcore', releaseDate: '2025-03-07T08:00:00Z' },
          { genre: 'Hardcore Punk', summary: 'NYHC band from New York.' },
          [{ albumName: 'Belly of the Beast', releaseYear: '2025' }]
        )
      ).toBe(true);
      expect(
        isCorroboratedDistributorHardcoreMistag(
          { collectionName: 'Early Rave Terror', primaryGenreName: 'Hardcore', releaseDate: '2025-03-07T08:00:00Z' },
          { genre: 'Gabber / Happy Hardcore', summary: 'Dutch rave DJ.' },
          [{ albumName: 'Early Rave Terror', releaseYear: '2025' }]
        )
      ).toBe(false);

      // A. Combust #1226712991 verifies in Tier 3A (0 Tier 3B song calls) with both Another Life (Punk) and Belly of the Beast (Hardcore)
      const combustUrls: string[] = [];
      const combustSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        combustUrls.push(url);
        if (url.includes('term=Combust&entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [{ wrapperType: 'artist', artistId: 1226712991, artistName: 'Combust', primaryGenreName: 'Hardcore' }],
            }),
          } as any;
        }
        if (url.includes('lookup?id=1226712991&entity=album')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 1226712991, artistName: 'Combust', primaryGenreName: 'Hardcore' },
                {
                  wrapperType: 'collection',
                  artistId: 1226712991,
                  artistName: 'Combust',
                  collectionId: 1600000001,
                  collectionName: 'Another Life',
                  primaryGenreName: 'Punk',
                  releaseDate: '2022-03-04T08:00:00Z',
                  trackCount: 11,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/combust-another-life/100x100bb.jpg',
                },
                {
                  wrapperType: 'collection',
                  artistId: 1226712991,
                  artistName: 'Combust',
                  collectionId: 1793740920,
                  collectionName: 'Belly of the Beast',
                  primaryGenreName: 'Hardcore',
                  releaseDate: '2025-03-07T08:00:00Z',
                  trackCount: 12,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/combust-belly/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ results: [] }) } as any;
      });

      try {
        const res = await scrapeImageUrlBackend(
          'Combust',
          'artist',
          'Hardcore Punk',
          'New York hardcore punk band on Triple B Records.',
          'New York, USA',
          [
            { albumName: 'Another Life', releaseYear: '2022' },
            { albumName: 'Belly of the Beast', releaseYear: '2025' },
          ],
          'us',
          '2017',
          { pacer, ...peerCaps }
        );
        expect(res.itunesArtistId).toBe(1226712991);
        expect(res.imageUrl).toBe('https://is1-ssl.mzstatic.com/image/thumb/combust-belly/600x600bb.jpg');
        expect(res.reconciledDiscography.map((d) => d.albumName)).toEqual(['Another Life', 'Belly of the Beast']);
        expect(combustUrls.some((u) => u.includes('entity=song'))).toBe(false);
      } finally {
        combustSpy.mockRestore();
      }

      // B. Negative Precision Control 1: All-Hardcore Gabber homonym (0 Punk/Rock/Metal/Alt albums) stays blocked even with title+year match
      const gabberSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('term=GabberTrap&entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [{ wrapperType: 'artist', artistId: 555111222, artistName: 'GabberTrap', primaryGenreName: 'Hardcore' }],
            }),
          } as any;
        }
        if (url.includes('lookup?id=555111222&entity=album')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                {
                  wrapperType: 'collection',
                  artistId: 555111222,
                  artistName: 'GabberTrap',
                  collectionId: 555111333,
                  collectionName: 'Belly of the Beast',
                  primaryGenreName: 'Hardcore',
                  releaseDate: '2025-03-07T08:00:00Z',
                  trackCount: 8,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/gabber-trap/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ results: [] }) } as any;
      });
      try {
        const blockedGabber = await scrapeImageUrlBackend(
          'GabberTrap',
          'artist',
          'Hardcore Punk',
          'New York hardcore punk band.',
          'New York, USA',
          [{ albumName: 'Belly of the Beast', releaseYear: '2025' }],
          'us',
          '2020',
          { pacer, ...peerCaps }
        );
        expect(blockedGabber.imageUrl).toBeNull();
      } finally {
        gabberSpy.mockRestore();
      }

      // C. Negative Precision Control 2: Conflated Hardcore profile with 1 Punk fluke + 1 year-mismatched Hardcore release stays blocked (< 2 matches)
      const flukeSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('term=FlukeBand&entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [{ wrapperType: 'artist', artistId: 666111222, artistName: 'FlukeBand', primaryGenreName: 'Hardcore' }],
            }),
          } as any;
        }
        if (url.includes('lookup?id=666111222&entity=album')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                {
                  wrapperType: 'collection',
                  artistId: 666111222,
                  artistName: 'FlukeBand',
                  collectionId: 666111333,
                  collectionName: 'Real Punk Single',
                  primaryGenreName: 'Punk',
                  releaseDate: '2021-01-01T08:00:00Z',
                  trackCount: 4,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/fluke-punk/100x100bb.jpg',
                },
                {
                  wrapperType: 'collection',
                  artistId: 666111222,
                  artistName: 'FlukeBand',
                  collectionId: 666111444,
                  collectionName: 'Wrong Year Rave',
                  primaryGenreName: 'Hardcore',
                  releaseDate: '2020-01-01T08:00:00Z',
                  trackCount: 10,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/fluke-rave/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ results: [] }) } as any;
      });
      try {
        const blockedFluke = await scrapeImageUrlBackend(
          'FlukeBand',
          'artist',
          'Hardcore Punk',
          'Hardcore punk band.',
          'Boston, USA',
          [
            { albumName: 'Real Punk Single', releaseYear: '2021' },
            { albumName: 'Wrong Year Rave', releaseYear: '2025' },
          ],
          'us',
          '2019',
          { pacer, ...peerCaps }
        );
        expect(blockedFluke.imageUrl).toBeNull();
      } finally {
        flukeSpy.mockRestore();
      }
    });

    it('3. Canary Recall: Clean Tier 1 hit and pre-1920 Classical fast-path both verify cleanly under live peer caps', async () => {
      const peerCaps = getArtistScrapeCapOptions(false);
      const pacer = createItunesPacer({ minIntervalMs: 0, cooldownMs: 10, maxCooldownRetries: 0 });

      const cleanSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('term=Restraining%20Order&entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [{ wrapperType: 'artist', artistId: 147123456, artistName: 'Restraining Order', primaryGenreName: 'Punk' }],
            }),
          } as any;
        }
        if (url.includes('lookup?id=147123456&entity=album')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                {
                  wrapperType: 'collection',
                  artistId: 147123456,
                  artistName: 'Restraining Order',
                  collectionId: 147123999,
                  collectionName: 'This World Is Too Much',
                  primaryGenreName: 'Punk',
                  releaseDate: '2019-09-20T07:00:00Z',
                  trackCount: 11,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/ro-2019/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }
        if (url.includes('term=Claude%20Debussy&entity=album')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                {
                  wrapperType: 'collection',
                  artistId: 334455,
                  artistName: 'Claude Debussy',
                  collectionId: 998877,
                  collectionName: 'Debussy: Complete Works for Piano',
                  primaryGenreName: 'Classical',
                  releaseDate: '1999-01-01T08:00:00Z',
                  trackCount: 24,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/debussy/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ results: [] }) } as any;
      });

      try {
        const tier1Hit = await scrapeImageUrlBackend(
          'Restraining Order',
          'artist',
          'Hardcore Punk',
          'Massachusetts hardcore punk band.',
          'Holyoke, USA',
          [{ albumName: 'This World Is Too Much', releaseYear: '2019' }],
          'us',
          '2017',
          { pacer, ...peerCaps }
        );
        expect(tier1Hit.itunesArtistId).toBe(147123456);
        expect(tier1Hit.imageUrl).toBe('https://is1-ssl.mzstatic.com/image/thumb/ro-2019/600x600bb.jpg');

        const classicalHit = await scrapeImageUrlBackend(
          'Claude Debussy',
          'artist',
          'Impressionist Classical',
          'French composer active in the late 19th and early 20th centuries.',
          'France',
          [{ albumName: 'La Mer', releaseYear: '1905' }],
          'fr',
          '1862',
          { pacer, ...peerCaps }
        );
        expect(classicalHit.imageUrl).toBe('https://is1-ssl.mzstatic.com/image/thumb/debussy/600x600bb.jpg');
        expect(classicalHit.heroItunesCollectionId).toBe(998877);
      } finally {
        cleanSpy.mockRestore();
      }
    });

    it('4. Concurrent batchSize=3 Shared-Pacer Virtual-Clock Contract: Spy, Drain, and Combust verify concurrently through 3500ms pacer without queue-wait cap false prunes', async () => {
      let virtualNow = 1_000_000;
      const pacer = createItunesPacer({
        minIntervalMs: 3500,
        cooldownMs: 50_000,
        maxCooldownRetries: 1,
        deadlineMs: virtualNow + 300_000,
        nowFn: () => virtualNow,
        sleepFn: async (ms: number) => {
          virtualNow += Math.max(0, ms);
        },
      });
      const peerCaps = getArtistScrapeCapOptions(false);

      const batchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        const parsed = new URL(url);
        const term = parsed.searchParams.get('term') || '';
        const id = parsed.searchParams.get('id') || '';

        if (term === 'Spy') {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 101, artistName: 'Spy', primaryGenreName: 'Punk' },
                { wrapperType: 'artist', artistId: 102, artistName: 'Spy', primaryGenreName: 'Alternative' },
                { wrapperType: 'artist', artistId: 103, artistName: 'Spy', primaryGenreName: 'Alternative' },
                { wrapperType: 'artist', artistId: 104, artistName: 'Spy', primaryGenreName: 'Rock' },
                { wrapperType: 'artist', artistId: 1522585562, artistName: 'Spy', primaryGenreName: 'Punk' },
              ],
            }),
          } as any;
        }
        if (term === 'Drain') {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 201, artistName: 'Drain', primaryGenreName: 'Metal' },
                { wrapperType: 'artist', artistId: 202, artistName: 'Drain', primaryGenreName: 'Rock' },
                { wrapperType: 'artist', artistId: 203, artistName: 'Drain', primaryGenreName: 'Rock' },
                { wrapperType: 'artist', artistId: 204, artistName: 'Drain', primaryGenreName: 'Alternative' },
                { wrapperType: 'artist', artistId: 1115849199, artistName: 'Drain', primaryGenreName: 'Metal' },
              ],
            }),
          } as any;
        }
        if (term === 'Combust') {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [{ wrapperType: 'artist', artistId: 1226712991, artistName: 'Combust', primaryGenreName: 'Hardcore' }],
            }),
          } as any;
        }

        if (id === '1522585562') {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [{
                wrapperType: 'collection',
                artistId: 1522585562,
                artistName: 'Spy',
                collectionId: 9001,
                collectionName: 'Satisfaction',
                primaryGenreName: 'Punk',
                releaseDate: '2023-06-02T07:00:00Z',
                trackCount: 10,
                artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/spy-batch/100x100bb.jpg',
              }],
            }),
          } as any;
        }
        if (id === '1115849199') {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [{
                wrapperType: 'collection',
                artistId: 1115849199,
                artistName: 'Drain',
                collectionId: 9002,
                collectionName: 'California Cursed',
                primaryGenreName: 'Metal',
                releaseDate: '2020-04-10T07:00:00Z',
                trackCount: 10,
                artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/drain-batch/100x100bb.jpg',
              }],
            }),
          } as any;
        }
        if (id === '1226712991') {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                {
                  wrapperType: 'collection',
                  artistId: 1226712991,
                  artistName: 'Combust',
                  collectionId: 9003,
                  collectionName: 'Another Life',
                  primaryGenreName: 'Punk',
                  releaseDate: '2022-03-04T08:00:00Z',
                  trackCount: 11,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/combust-batch-1/100x100bb.jpg',
                },
                {
                  wrapperType: 'collection',
                  artistId: 1226712991,
                  artistName: 'Combust',
                  collectionId: 9004,
                  collectionName: 'Belly of the Beast',
                  primaryGenreName: 'Hardcore',
                  releaseDate: '2025-03-07T08:00:00Z',
                  trackCount: 12,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/combust-batch-2/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }

        return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ results: [] }) } as any;
      });

      try {
        const startVirtual = virtualNow;
        const [spyRes, drainRes, combustRes] = await Promise.all([
          scrapeImageUrlBackend(
            'Spy',
            'artist',
            'Hardcore Punk',
            'Bay Area hardcore punk band.',
            'Oakland, USA',
            [{ albumName: 'Satisfaction', releaseYear: '2023' }],
            'us',
            '2019',
            { pacer, ...peerCaps }
          ),
          scrapeImageUrlBackend(
            'Drain',
            'artist',
            'Hardcore Punk',
            'Santa Cruz hardcore crossover band.',
            'Santa Cruz, USA',
            [{ albumName: 'California Cursed', releaseYear: '2020' }],
            'us',
            '2014',
            { pacer, ...peerCaps }
          ),
          scrapeImageUrlBackend(
            'Combust',
            'artist',
            'Hardcore Punk',
            'New York hardcore punk band.',
            'New York, USA',
            [
              { albumName: 'Another Life', releaseYear: '2022' },
              { albumName: 'Belly of the Beast', releaseYear: '2025' },
            ],
            'us',
            '2017',
            { pacer, ...peerCaps }
          ),
        ]);

        const totalVirtualElapsedMs = virtualNow - startVirtual;
        expect(totalVirtualElapsedMs).toBeGreaterThan(40_000);
        expect(totalVirtualElapsedMs).toBeLessThan(90_000);
        expect(spyRes.itunesArtistId).toBe(1522585562);
        expect(spyRes.perArtistCapReached).toBeUndefined();
        expect(drainRes.itunesArtistId).toBe(1115849199);
        expect(drainRes.perArtistCapReached).toBeUndefined();
        expect(combustRes.itunesArtistId).toBe(1226712991);
        expect(combustRes.perArtistCapReached).toBeUndefined();
      } finally {
        batchSpy.mockRestore();
      }
    });
  });

  describe('Stylized-Glyph & NFD Diacritic Folding in normalizeScraperArtistName (Rule 38)', () => {
    it('1. folds NFD diacritics, letter-flanked ! -> i, and run-aware letter-adjacent $ -> s while guarding trailing/standalone punctuation and keeping display-name/front-door resolvers isolated', async () => {
      // Positive stylized-glyph pairs (case-invariant)
      expect(normalizeScraperArtistName('The Chesterf!elds')).toBe('thechesterfields');
      expect(normalizeScraperArtistName('The Chesterfields')).toBe('thechesterfields');
      expect(normalizeScraperArtistName('THE CHESTERF!ELDS')).toBe('thechesterfields');
      expect(normalizeScraperArtistName('P!nk')).toBe('pink');
      expect(normalizeScraperArtistName('P!NK')).toBe('pink');
      expect(normalizeScraperArtistName('Pink')).toBe('pink');
      expect(normalizeScraperArtistName('Ke$ha')).toBe('kesha');
      expect(normalizeScraperArtistName('Kesha')).toBe('kesha');
      expect(normalizeScraperArtistName('A$AP Rocky')).toBe('asaprocky');
      expect(normalizeScraperArtistName('ASAP Rocky')).toBe('asaprocky');
      expect(normalizeScraperArtistName('Curren$y')).toBe('currensy');
      expect(normalizeScraperArtistName('Currensy')).toBe('currensy');
      expect(normalizeScraperArtistName('Ma$e')).toBe('mase');
      expect(normalizeScraperArtistName('Mase')).toBe('mase');
      expect(normalizeScraperArtistName('Joey Bada$$')).toBe('joeybadass');
      expect(normalizeScraperArtistName('Joey Badass')).toBe('joeybadass');
      expect(normalizeScraperArtistName('$uicideboy$')).toBe('suicideboys');
      expect(normalizeScraperArtistName('Suicideboys')).toBe('suicideboys');
      expect(normalizeScraperArtistName('Too $hort')).toBe('tooshort');
      expect(normalizeScraperArtistName('Too Short')).toBe('tooshort');
      expect(normalizeScraperArtistName('Ty Dolla $ign')).toBe('tydollasign');
      expect(normalizeScraperArtistName('Ty Dolla Sign')).toBe('tydollasign');
      expect(normalizeScraperArtistName('Travi$ Scott')).toBe('travisscott');
      expect(normalizeScraperArtistName('Travis Scott')).toBe('travisscott');

      // Positive NFD diacritic folding pairs
      expect(normalizeScraperArtistName('Motörhead')).toBe('motorhead');
      expect(normalizeScraperArtistName('Motorhead')).toBe('motorhead');
      expect(normalizeScraperArtistName('Hüsker Dü')).toBe('huskerdu');
      expect(normalizeScraperArtistName('Husker Du')).toBe('huskerdu');
      expect(normalizeScraperArtistName('Sigur Rós')).toBe('sigurros');
      expect(normalizeScraperArtistName('Sigur Ros')).toBe('sigurros');

      // Negative & guardrail cases: trailing/standalone punctuation, digits, symbol-only, and case-invariant P!ATD
      expect(normalizeScraperArtistName('Whaam!')).toBe('whaam');
      expect(normalizeScraperArtistName('Biff Bang Pow!')).toBe('biffbangpow');
      expect(normalizeScraperArtistName('Panic! at the Disco')).toBe('panicatthedisco');
      expect(normalizeScraperArtistName('Godspeed You! Black Emperor')).toBe('godspeedyoublackemperor');
      expect(normalizeScraperArtistName('!!!')).toBe('');
      expect(normalizeScraperArtistName('$100')).toBe('100');
      expect(normalizeScraperArtistName('$$$')).toBe('');
      expect(normalizeScraperArtistName('A $ B')).toBe('ab');
      expect(normalizeScraperArtistName('P!ATD')).toBe('piatd');
      expect(normalizeScraperArtistName('P!ATD')).not.toBe(normalizeScraperArtistName('PATD'));
      expect(normalizeScraperArtistName('P!ATD')).not.toBe(normalizeScraperArtistName('Panic! at the Disco'));

      // Strict isolation: default artistNamesMatchWithOptionalThe, resolveVerifiedItunesArtistDisplayName, and front-door resolver stay untouched
      expect(artistNamesMatchWithOptionalThe('The Chesterfields', 'The Chesterf!elds')).toBe(false);
      expect(
        artistNamesMatchWithOptionalThe('The Chesterfields', 'The Chesterf!elds', {
          normalizeConjunctions: true,
        })
      ).toBe(true);
      expect(
        artistNamesMatchWithOptionalThe('Chesterfields', 'The Chesterf!elds', {
          normalizeConjunctions: true,
        })
      ).toBe(true);
      expect(resolveVerifiedItunesArtistDisplayName(['The Chesterfields'], 'The Chesterf!elds')).toBeNull();

      const frontDoorFetchSpy = vi.spyOn(global, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 5040363, artistName: 'The Chesterfields', primaryGenreName: 'Alternative' },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ results: [] }) } as any;
      });
      try {
        const canonical = await resolveItunesCanonicalArtistNameBackend(
          'The Chesterf!elds',
          'Indie Pop',
          'Yeovil, Somerset, UK',
          'British indie pop band from Yeovil formed in 1984.',
          1500
        );
        expect(canonical).toBeNull();
      } finally {
        frontDoorFetchSpy.mockRestore();
      }
    });

    it('2. resolves "The Chesterf!elds" against "The Chesterfields"#5040363 via Tier 1 Hit in GB in <= 2 calls without display-name or slug drift', async () => {
      const requestedUrls: string[] = [];
      const fetchSpy = vi.spyOn(global, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        requestedUrls.push(url);
        if (url.includes('entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 5040363, artistName: 'The Chesterfields', primaryGenreName: 'Alternative' },
              ],
            }),
          } as any;
        }
        if (url.includes('lookup?id=5040363&entity=album') && url.includes('country=GB')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 5040363, artistName: 'The Chesterfields', primaryGenreName: 'Alternative' },
                { wrapperType: 'collection', artistId: 5040363, collectionId: 5040364, collectionName: 'Kettle', primaryGenreName: 'Alternative', releaseDate: '1987-01-01T08:00:00Z', trackCount: 10, artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/kettle/100x100bb.jpg' },
                { wrapperType: 'collection', artistId: 5040363, collectionId: 5040365, collectionName: 'Crocodile Tears', primaryGenreName: 'Alternative', releaseDate: '1988-01-01T08:00:00Z', trackCount: 12, artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/crocodile/100x100bb.jpg' },
                { wrapperType: 'collection', artistId: 5040363, collectionId: 5040366, collectionName: 'Flood', primaryGenreName: 'Alternative', releaseDate: '1994-01-01T08:00:00Z', trackCount: 11, artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/flood/100x100bb.jpg' },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ results: [] }) } as any;
      });

      try {
        const res = await scrapeImageUrlBackend(
          'The Chesterf!elds',
          'artist',
          'Indie Pop',
          'English indie pop band formed in Yeovil in 1984, associated with Subway Organization.',
          'Yeovil, UK',
          [
            { albumName: 'Kettle', releaseYear: '1987' },
            { albumName: 'Crocodile Tears', releaseYear: '1988' },
            { albumName: 'Flood', releaseYear: '1994' },
          ],
          'gb',
          '1984'
        );

        expect(res.itunesArtistId).toBe(5040363);
        expect(res.imageUrl).toContain('600x600bb.jpg');
        expect(res.verifiedArtistName).toBeNull();
        expect(res.perArtistCapReached).toBeUndefined();
        expect(res.reconciledDiscography).toEqual([
          { albumName: 'Kettle', releaseYear: '1987', itunesCollectionId: 5040364 },
          { albumName: 'Crocodile Tears', releaseYear: '1988', itunesCollectionId: 5040365 },
          { albumName: 'Flood', releaseYear: '1994', itunesCollectionId: 5040366 },
        ]);
        expect(requestedUrls.length).toBeLessThanOrEqual(2);
        expect(requestedUrls.some((u) => u.includes('UK&'))).toBe(false);
        expect(requestedUrls.some((u) => u.includes('entity=song'))).toBe(false);
        expect(requestedUrls.every((u) => u.includes('country=GB'))).toBe(true);
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('3. rejects cross-genre homonyms even when stylized-glyph folding matches (zero Rule 38 relaxation)', async () => {
      const fetchSpy = vi.spyOn(global, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 999999, artistName: 'The Chesterfields', primaryGenreName: 'Hip-Hop/Rap' },
              ],
            }),
          } as any;
        }
        if (url.includes('lookup?id=999999&entity=album')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 999999, artistName: 'The Chesterfields', primaryGenreName: 'Hip-Hop/Rap' },
                { wrapperType: 'collection', artistId: 999999, collectionId: 888888, collectionName: 'Trap Money Vol. 1', primaryGenreName: 'Hip-Hop/Rap', releaseDate: '2023-05-01T08:00:00Z', trackCount: 10, artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/trap/100x100bb.jpg' },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ results: [] }) } as any;
      });

      try {
        const res = await scrapeImageUrlBackend(
          'The Chesterf!elds',
          'artist',
          'Indie Pop',
          'English indie pop band formed in Yeovil in 1984.',
          'Yeovil, UK',
          [{ albumName: 'Kettle', releaseYear: '1987' }],
          'gb',
          '1984'
        );
        expect(res.imageUrl).toBeNull();
        expect(res.itunesArtistId).toBeNull();
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('4. passes front-door verifySeedInItunesCatalogBackend for stylized names ("The Chesterf!elds", "A$AP Rocky", "Ke$ha") with verifiedDisplayName: null', async () => {
      const fetchSpy = vi.spyOn(global, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('entity=musicArtist')) {
          if (url.includes('Chesterf!elds')) {
            return {
              ok: true,
              status: 200,
              headers: { get: () => null },
              json: async () => ({
                results: [
                  { wrapperType: 'artist', artistId: 5040363, artistName: 'The Chesterfields', primaryGenreName: 'Alternative' },
                ],
              }),
            } as any;
          }
          if (url.includes('A%24AP')) {
            return {
              ok: true,
              status: 200,
              headers: { get: () => null },
              json: async () => ({
                results: [
                  { wrapperType: 'artist', artistId: 446738714, artistName: 'ASAP Rocky', primaryGenreName: 'Hip-Hop/Rap' },
                ],
              }),
            } as any;
          }
          if (url.includes('Ke%24ha')) {
            return {
              ok: true,
              status: 200,
              headers: { get: () => null },
              json: async () => ({
                results: [
                  { wrapperType: 'artist', artistId: 334854763, artistName: 'Kesha', primaryGenreName: 'Pop' },
                ],
              }),
            } as any;
          }
        }
        if (url.includes('lookup?id=5040363&entity=album')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'collection', artistId: 5040363, artistName: 'The Chesterfields', collectionId: 5040364, collectionName: 'Kettle', primaryGenreName: 'Alternative', releaseDate: '1987-01-01T08:00:00Z', trackCount: 10 },
              ],
            }),
          } as any;
        }
        if (url.includes('lookup?id=446738714&entity=album')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'collection', artistId: 446738714, artistName: 'ASAP Rocky', collectionId: 590089823, collectionName: 'Long.Live.A$AP', primaryGenreName: 'Hip-Hop/Rap', releaseDate: '2013-01-15T08:00:00Z', trackCount: 12 },
              ],
            }),
          } as any;
        }
        if (url.includes('lookup?id=334854763&entity=album')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'collection', artistId: 334854763, artistName: 'Kesha', collectionId: 348063638, collectionName: 'Animal', primaryGenreName: 'Pop', releaseDate: '2010-01-05T08:00:00Z', trackCount: 14 },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ results: [] }) } as any;
      });

      try {
        const chesterfieldsProof = await verifySeedInItunesCatalogBackend({
          artistName: 'The Chesterf!elds',
          genre: 'Indie Pop',
          origin: 'Yeovil, UK',
          foundedYear: '1984',
          knownReleases: [{ title: 'Kettle', year: '1987' }],
        });
        expect(chesterfieldsProof.verified).toBe(true);
        expect(chesterfieldsProof.itunesArtistId).toBe(5040363);
        expect(chesterfieldsProof.verifiedDisplayName).toBeNull();

        const asapProof = await verifySeedInItunesCatalogBackend({
          artistName: 'A$AP Rocky',
          genre: 'Hip-Hop',
          origin: 'Harlem, New York, USA',
          foundedYear: '2007',
          knownReleases: [{ title: 'Long.Live.A$AP', year: '2013' }],
        });
        expect(asapProof.verified).toBe(true);
        expect(asapProof.itunesArtistId).toBe(446738714);
        expect(asapProof.verifiedDisplayName).toBeNull();

        const keshaProof = await verifySeedInItunesCatalogBackend({
          artistName: 'Ke$ha',
          genre: 'Pop',
          origin: 'Los Angeles, USA',
          foundedYear: '2005',
          knownReleases: [{ title: 'Animal', year: '2010' }],
        });
        expect(keshaProof.verified).toBe(true);
        expect(keshaProof.itunesArtistId).toBe(334854763);
        expect(keshaProof.verifiedDisplayName).toBeNull();
      } finally {
        fetchSpy.mockRestore();
      }
    });
  });

  describe('Production Pipeline Fixes (Items 1, 3 & 4)', () => {
    it('Item 1: static guard ensures dynamic template .replace() interpolations use callback replacements', () => {
      const curatorSrc = fs.readFileSync(path.resolve(__dirname, '../src/services/curatorService.ts'), 'utf8');
      const geminiSrc = fs.readFileSync(path.resolve(__dirname, '../../services/geminiService.ts'), 'utf8');
      const serverSrc = fs.readFileSync(path.resolve(__dirname, '../../server.js'), 'utf8');

      expect(curatorSrc).toContain(".replace('{{nodeIdentifier}}', () => searchArtistName)");
      expect(curatorSrc).toContain(".replace(/{{#if originHint}}[\\s\\S]*?{{\\/if}}/g, () => identityLockBlock)");
      expect(curatorSrc).toContain(".replace(/{{artists}}/g, () => artists)");
      expect(curatorSrc).toContain(".replace('{{existingNodeIds}}', () => existingNodeIds)");

      expect(geminiSrc).toContain(".replace('{{nodeIdentifier}}', () => node.id)");
      expect(geminiSrc).toContain(".replace(/{{artists}}/g, () => artists)");
      expect(geminiSrc).toContain(".replace('{{existingNodeIds}}', () => existingNodeIds)");

      expect(serverSrc).not.toContain("triggerReSynthesis");
      expect(serverSrc).toContain("html.replace('</head>', () => `${ogTags}</head>`)");
    });

    it('Item 3: indie/alt/guitar Pop compounds overlap Alternative & Rock while pure mainstream Pop stays isolated, rescuing Talulah Gosh at Tier 1', async () => {
      const altPopSubgenres = [
        'Twee Pop', 'Jangle Pop', 'Noise Pop', 'Power Pop', 'Chamber Pop',
        'Baroque Pop', 'Bedroom Pop', 'Psychedelic Pop', 'Psych Pop',
        'Dream Pop', 'Indie Pop', 'Alt-Pop', 'C86',
      ];
      for (const g of altPopSubgenres) {
        expect(evaluateGenreMatch('Alternative', g, ''), `Alternative vs ${g}`).toBe(true);
        expect(evaluateGenreMatch('Rock', g, ''), `Rock vs ${g}`).toBe(true);
      }

      const purePopSubgenres = ['Pop', 'Teen Pop', 'K-Pop', 'J-Pop', 'C-Pop', 'Europop', 'Dance Pop'];
      for (const g of purePopSubgenres) {
        expect(evaluateGenreMatch('Alternative', g, ''), `Alternative must reject ${g}`).toBe(false);
      }

      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('term=Talulah%20Gosh&entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 259777592, artistName: 'Talulah Gosh', primaryGenreName: 'Alternative' },
              ],
            }),
          } as any;
        }
        if (url.includes('lookup?id=259777592&entity=album')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                {
                  wrapperType: 'collection',
                  artistId: 259777592,
                  artistName: 'Talulah Gosh',
                  collectionId: 259777600,
                  collectionName: 'Backwash',
                  primaryGenreName: 'Alternative',
                  releaseDate: '1996-01-01T08:00:00Z',
                  trackCount: 24,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/talulah/backwash/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }
        return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ results: [] }) } as any;
      });

      try {
        const res = await scrapeImageUrlBackend(
          'Talulah Gosh',
          'artist',
          'Twee Pop',
          'Oxford twee pop band central to the C86 scene.',
          'Oxford, United Kingdom',
          [{ albumName: 'Backwash', releaseYear: '1996' }],
          'gb',
          '1986'
        );
        expect(res.itunesArtistId).toBe(259777592);
        expect(res.imageUrl).toBe('https://is1-ssl.mzstatic.com/talulah/backwash/600x600bb.jpg');
        expect(res.reconciledDiscography).toEqual([
          { albumName: 'Backwash', releaseYear: '1996', itunesCollectionId: 259777600 },
        ]);
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('Item 4: deduplicateDiscographyItems collapses non-self-titled reissues while preserving multi-year bare self-titled LPs, and backfill skips duplicate reissues', () => {
      // Non-self-titled reissues collapse to 1 item while preserving isEssential
      const flatmatesDeduped = deduplicateDiscographyItems(
        [
          { albumName: "Potpourri: Hits, Mixes and Demos '85-'74", releaseYear: '1988', itunesCollectionId: 1001 },
          { albumName: "Potpourri: Hits, Mixes and Demos '85-'74", releaseYear: '2005', itunesCollectionId: 2002, isEssential: true },
        ],
        'The Flatmates'
      );
      expect(flatmatesDeduped).toEqual([
        { albumName: "Potpourri: Hits, Mixes and Demos '85-'74", releaseYear: '1988', itunesCollectionId: 1001, isEssential: true },
      ]);

      const shopDeduped = deduplicateDiscographyItems(
        [
          { albumName: 'Will Anything Happen', releaseYear: '1986', itunesCollectionId: 101 },
          { albumName: 'Will Anything Happen', releaseYear: '2006', itunesCollectionId: 202 },
        ],
        'Shop Assistants'
      );
      expect(shopDeduped).toHaveLength(1);
      expect(shopDeduped[0].releaseYear).toBe('1986');

      // Bare self-titled albums stay distinct across release years
      const weezerDeduped = deduplicateDiscographyItems(
        [
          { albumName: 'Weezer', releaseYear: '1994', itunesCollectionId: 1 },
          { albumName: 'Weezer', releaseYear: '2001', itunesCollectionId: 2 },
          { albumName: 'Weezer', releaseYear: '2008', itunesCollectionId: 3 },
        ],
        'Weezer'
      );
      expect(weezerDeduped.map((d) => d.releaseYear)).toEqual(['1994', '2001', '2008']);

      const afDeduped = deduplicateDiscographyItems(
        [
          { albumName: 'American Football', releaseYear: '1999', itunesCollectionId: 11 },
          { albumName: 'American Football', releaseYear: '2016', itunesCollectionId: 22 },
          { albumName: 'American Football', releaseYear: '2019', itunesCollectionId: 33 },
        ],
        'American Football'
      );
      expect(afDeduped.map((d) => d.releaseYear)).toEqual(['1999', '2016', '2019']);

      // Reconcile backfill skips the 2006 duplicate reissue (cid 202) and pulls 2 genuinely distinct albums
      const shopReconciled = reconcileDiscographyWithITunes(
        [{ albumName: 'Will Anything Happen', releaseYear: '1986' }],
        [
          { wrapperType: 'collection', artistId: 500, collectionId: 101, collectionName: 'Will Anything Happen', primaryGenreName: 'Alternative', releaseDate: '1986-01-01T08:00:00Z', trackCount: 12 },
          { wrapperType: 'collection', artistId: 500, collectionId: 202, collectionName: 'Will Anything Happen', primaryGenreName: 'Alternative', releaseDate: '2006-01-01T08:00:00Z', trackCount: 12 },
          { wrapperType: 'collection', artistId: 500, collectionId: 303, collectionName: 'Safety Net', primaryGenreName: 'Alternative', releaseDate: '1986-04-01T08:00:00Z', trackCount: 4 },
          { wrapperType: 'collection', artistId: 500, collectionId: 404, collectionName: "I Don't Wanna Be Friends With You", primaryGenreName: 'Alternative', releaseDate: '1986-09-01T08:00:00Z', trackCount: 4 },
        ],
        'Shop Assistants',
        { genre: 'Indie Pop', summary: 'Scottish indie-pop band.', foundedYear: '1984' }
      );
      expect(shopReconciled.map((d) => d.itunesCollectionId)).toEqual([101, 303, 404]);
      expect(shopReconciled.map((d) => d.albumName)).toEqual([
        'Will Anything Happen',
        'Safety Net',
        "I Don't Wanna Be Friends With You",
      ]);
    });
  });

  describe('Systemic Regional Apple Music Umbrella Genres (Buckets A/B/C & Brazilian Homonym Precision)', () => {
    it('1. normalizes localized Bucket A/B/C Apple genre labels and keeps hostile genres blocked', () => {
      // Bucket A: geographic / national catch-all umbrellas
      expect(normalizeGenreText('Brasileira')).toBe('brazilian');
      expect(normalizeGenreText('Musique brésilienne')).toBe('brazilian');
      expect(normalizeGenreText('ブラジル')).toBe('brazilian');
      expect(normalizeGenreText('Musique du monde')).toBe('worldwide');
      expect(normalizeGenreText('Weltmusik')).toBe('worldwide');
      expect(normalizeGenreText('ワールド')).toBe('worldwide');
      expect(normalizeGenreText('Africaine')).toBe('african');
      expect(normalizeGenreText('Indienne')).toBe('indian');
      expect(normalizeGenreText('Arabe')).toBe('arabic');
      expect(normalizeGenreText('Chinoise')).toBe('chinese');
      expect(normalizeGenreText('Música latina')).toBe('latin');

      for (const umbrella of ['worldwide', 'world', 'brazilian', 'african', 'indian', 'arabic', 'chinese', 'latin', 'mpb']) {
        expect(CATALOG_CORROBORATED_APPLE_GEOGRAPHIC_UMBRELLAS.has(umbrella)).toBe(true);
      }

      // Bucket B: regional Pop tags route strictly through 'pop' (not geographic catch-alls)
      expect(normalizeGenreText('Variété française')).toBe('french pop');
      expect(normalizeGenreText('Deutschpop')).toBe('german pop');
      expect(normalizeGenreText('Cantopop')).toBe('c pop');
      expect(normalizeGenreText('Mandopop')).toBe('c pop');
      expect(normalizeGenreText('粤语流行')).toBe('c pop');
      expect(normalizeGenreText('国语流行')).toBe('c pop');
      expect(CATALOG_CORROBORATED_APPLE_GEOGRAPHIC_UMBRELLAS.has('french pop')).toBe(false);
      expect(CATALOG_CORROBORATED_APPLE_GEOGRAPHIC_UMBRELLAS.has('german pop')).toBe(false);
      expect(CATALOG_CORROBORATED_APPLE_GEOGRAPHIC_UMBRELLAS.has('c pop')).toBe(false);

      // Bucket C: specific regional Latin stays in latin taxonomy only
      expect(normalizeGenreText('Música Mexicana')).toBe('regional mexican');
      expect(CATALOG_CORROBORATED_APPLE_GEOGRAPHIC_UMBRELLAS.has('regional mexican')).toBe(false);
      expect(evaluateGenreMatch('Música Mexicana', 'Latin', '')).toBe(true);
      expect(evaluateGenreMatch('Música Mexicana', 'Rock', '')).toBe(false);

      // Hostile & compound tags stay strictly blocked even when paired with geographic words
      for (const hostile of ['Enka', '演歌', 'Bollywood', 'Brazilian Karaoke', 'Latin Reggaeton', 'Indian Bollywood']) {
        expect(isCatalogCorroboratedNonHostileGenre(hostile, 'Psychedelic Rock')).toBe(false);
      }
      // Tier 1 stays strict for Brazilian / MPB on Rock
      expect(evaluateGenreMatch('Brasileira', 'Psychedelic Rock / Tropicalia', '')).toBe(false);
      expect(evaluateGenreMatch('Brazilian', 'Psychedelic Rock / Tropicalia', '')).toBe(false);
      expect(evaluateGenreMatch('MPB', 'Psychedelic Rock / Tropicalia', '')).toBe(false);
    });

    it('2. isolates Bucket B regional Pop umbrellas (allowed for Indie Pop / Art Pop, blocked for Death Metal / Hip-Hop / Jazz)', () => {
      for (const regionalPop of ['Variété française', 'Deutschpop', 'Mandopop', 'Cantopop', '粤语流行']) {
        expect(isCatalogCorroboratedNonHostileGenre(regionalPop, 'Indie Pop')).toBe(true);
        expect(isCatalogCorroboratedNonHostileGenre(regionalPop, 'Art Pop')).toBe(true);
        expect(isCatalogCorroboratedNonHostileGenre(regionalPop, 'Death Metal')).toBe(false);
        expect(isCatalogCorroboratedNonHostileGenre(regionalPop, 'Hip-Hop')).toBe(false);
        expect(isCatalogCorroboratedNonHostileGenre(regionalPop, 'Jazz')).toBe(false);
      }
    });

    it('3. mocked Os Mutantes (#82945, BR) resolves via Tier 3A with 0 US fallback, Phase 2 self-titled recovery, and verified MPB/Brasileira artwork', async () => {
      let nowMs = 0;
      const pacer = createItunesPacer({
        minIntervalMs: 0,
        cooldownMs: 1000,
        maxCooldownRetries: 1,
        sleepFn: async (ms: number) => {
          nowMs += ms;
        },
        nowFn: () => nowMs,
      });

      const requestedUrls: string[] = [];
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        requestedUrls.push(url);
        if (url.includes('entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                {
                  wrapperType: 'artist',
                  artistId: 82945,
                  artistName: 'Os Mutantes',
                  primaryGenreName: 'Brasileira',
                },
              ],
            }),
          } as any;
        }
        if (url.includes('lookup?id=82945')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                {
                  wrapperType: 'artist',
                  artistId: 82945,
                  artistName: 'Os Mutantes',
                  primaryGenreName: 'Brasileira',
                },
                {
                  wrapperType: 'collection',
                  collectionType: 'Album',
                  artistId: 82945,
                  artistName: 'Os Mutantes',
                  collectionId: 8294501,
                  collectionName: 'Os Mutantes',
                  primaryGenreName: 'Brasileira',
                  releaseDate: '1968-06-01T00:00:00Z',
                  trackCount: 11,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music/mutantes-1968/100x100bb.jpg',
                },
                {
                  wrapperType: 'collection',
                  collectionType: 'Album',
                  artistId: 82945,
                  artistName: 'Os Mutantes',
                  collectionId: 8294502,
                  collectionName: 'A Divina Comédia ou Ando Meio Desligado',
                  primaryGenreName: 'Rock',
                  releaseDate: '1970-03-01T00:00:00Z',
                  trackCount: 11,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music/mutantes-1970/100x100bb.jpg',
                },
                {
                  wrapperType: 'collection',
                  collectionType: 'Album',
                  artistId: 82945,
                  artistName: 'Os Mutantes',
                  collectionId: 8294503,
                  collectionName: 'Jardim Elétrico',
                  primaryGenreName: 'MPB',
                  releaseDate: '1971-04-01T00:00:00Z',
                  trackCount: 11,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music/mutantes-1971/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }
        return {
          ok: true,
          status: 200,
          headers: { get: () => null },
          json: async () => ({ results: [] }),
        } as any;
      });

      try {
        const res = await scrapeImageUrlBackend(
          'Os Mutantes',
          'artist',
          'Psychedelic Rock / Tropicalia',
          'Os Mutantes anchored Brazilian Tropicalia with inventive psychedelic rock.',
          'Sao Paulo, Brazil',
          [
            { albumName: 'Os Mutantes', releaseYear: '1968' },
            { albumName: 'A Divina Comédia ou Ando Meio Desligado', releaseYear: '1970' },
            { albumName: 'Jardim Elétrico', releaseYear: '1971' },
          ],
          'BR',
          '1966',
          { pacer }
        );
        expect(res.itunesArtistId).toBe(82945);
        expect(res.reconciledDiscography).toHaveLength(3);
        expect(res.reconciledDiscography.some((d) => d.albumName === 'Os Mutantes')).toBe(true);
        expect(res.imageUrl).toContain('600x600bb.jpg');
        expect(requestedUrls.every((u) => u.includes('country=BR'))).toBe(true);

        // Verify selectBestArtistArtworkWithCollection preserves verified 'MPB' studio LP over older 'Rock' album
        const hero = selectBestArtistArtworkWithCollection(
          [
            {
              wrapperType: 'collection',
              collectionType: 'Album',
              artistId: 82945,
              collectionId: 8294502,
              collectionName: 'A Divina Comédia ou Ando Meio Desligado',
              primaryGenreName: 'Rock',
              releaseDate: '1970-03-01T00:00:00Z',
              trackCount: 11,
              artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music/mutantes-1970/100x100bb.jpg',
            },
            {
              wrapperType: 'collection',
              collectionType: 'Album',
              artistId: 82945,
              collectionId: 8294503,
              collectionName: 'Jardim Elétrico',
              primaryGenreName: 'MPB',
              releaseDate: '1971-04-01T00:00:00Z',
              trackCount: 11,
              artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music/mutantes-1971/100x100bb.jpg',
            },
          ],
          res.reconciledDiscography,
          { genre: 'Psychedelic Rock / Tropicalia', foundedYear: '1966' }
        );
        expect(hero.collectionId).toBe(8294503);
        expect(hero.imageUrl).toContain('mutantes-1971/600x600bb.jpg');
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('4. Precision Guardrail A: 0-album Brazilian homonym fails closed in both Front-Door and Scraper', async () => {
      let nowMs = 0;
      const pacer = createItunesPacer({
        minIntervalMs: 0,
        cooldownMs: 1000,
        maxCooldownRetries: 1,
        sleepFn: async (ms: number) => {
          nowMs += ms;
        },
        nowFn: () => nowMs,
      });

      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                {
                  wrapperType: 'artist',
                  artistId: 777001,
                  artistName: 'Noite Fantasma',
                  primaryGenreName: 'Brasileira',
                },
              ],
            }),
          } as any;
        }
        if (url.includes('lookup?id=777001')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                {
                  wrapperType: 'artist',
                  artistId: 777001,
                  artistName: 'Noite Fantasma',
                  primaryGenreName: 'Brasileira',
                },
                {
                  wrapperType: 'collection',
                  collectionType: 'Album',
                  artistId: 777001,
                  artistName: 'Noite Fantasma',
                  collectionId: 7770011,
                  collectionName: 'Completely Unrelated Samba Album',
                  primaryGenreName: 'Brasileira',
                  releaseDate: '2018-01-01T00:00:00Z',
                  trackCount: 10,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music/unrelated/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }
        return {
          ok: true,
          status: 200,
          headers: { get: () => null },
          json: async () => ({ results: [] }),
        } as any;
      });

      try {
        const fdRes = await verifySeedInItunesCatalogBackend({
          artistName: 'Noite Fantasma',
          genre: 'Psychedelic Rock',
          origin: 'Sao Paulo, Brazil',
          foundedYear: '2015',
          knownReleases: [
            { title: 'Electric Shadows', year: '2017' },
            { title: 'Static Mirrors', year: '2019' },
          ],
          disambiguationSnippet: 'Brazilian psychedelic rock band.',
        });
        expect(fdRes.verified).toBe(false);
        expect(fdRes.itunesArtistId).toBeNull();

        const scRes = await scrapeImageUrlBackend(
          'Noite Fantasma',
          'artist',
          'Psychedelic Rock',
          'Brazilian psychedelic rock band.',
          'Sao Paulo, Brazil',
          [
            { albumName: 'Electric Shadows', releaseYear: '2017' },
            { albumName: 'Static Mirrors', releaseYear: '2019' },
          ],
          'BR',
          '2015',
          { pacer }
        );
        expect(scRes.imageUrl).toBeNull();
        expect(scRes.itunesArtistId).toBeNull();
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('5. Precision Guardrail B: 1-album Brazilian homonym stays blocked in Scraper (strict Tier 1 & >=2 Tier 3A bar)', async () => {
      let nowMs = 0;
      const pacer = createItunesPacer({
        minIntervalMs: 0,
        cooldownMs: 1000,
        maxCooldownRetries: 1,
        sleepFn: async (ms: number) => {
          nowMs += ms;
        },
        nowFn: () => nowMs,
      });

      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                {
                  wrapperType: 'artist',
                  artistId: 777002,
                  artistName: 'Sol Vermelho',
                  primaryGenreName: 'Brasileira',
                },
              ],
            }),
          } as any;
        }
        if (url.includes('lookup?id=777002')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                {
                  wrapperType: 'artist',
                  artistId: 777002,
                  artistName: 'Sol Vermelho',
                  primaryGenreName: 'Brasileira',
                },
                {
                  wrapperType: 'collection',
                  collectionType: 'Album',
                  artistId: 777002,
                  artistName: 'Sol Vermelho',
                  collectionId: 7770021,
                  collectionName: 'Mirage Days',
                  primaryGenreName: 'Brasileira',
                  releaseDate: '2016-01-01T00:00:00Z',
                  trackCount: 9,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music/sol1/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }
        return {
          ok: true,
          status: 200,
          headers: { get: () => null },
          json: async () => ({ results: [] }),
        } as any;
      });

      try {
        const scRes = await scrapeImageUrlBackend(
          'Sol Vermelho',
          'artist',
          'Psychedelic Rock',
          'Brazilian psychedelic rock trio.',
          'Rio de Janeiro, Brazil',
          [
            { albumName: 'Mirage Days', releaseYear: '2016' },
            { albumName: 'Echoes of Guanabara', releaseYear: '2018' },
          ],
          'BR',
          '2014',
          { pacer }
        );
        expect(scRes.imageUrl).toBeNull();
        expect(scRes.itunesArtistId).toBeNull();
      } finally {
        fetchSpy.mockRestore();
      }
    });
  });

  describe('Frontman vs. Backing-Band Catalog Corroboration & US Fallback Continuation', () => {
    const BOB_MARLEY_DISCOGRAPHY = [
      { albumName: 'Catch a Fire', releaseYear: '1973' },
      { albumName: "Burnin'", releaseYear: '1973' },
      { albumName: 'Natty Dread', releaseYear: '1974' },
      { albumName: 'Rastaman Vibration', releaseYear: '1976' },
      { albumName: 'Exodus', releaseYear: '1977' },
      { albumName: 'Kaya', releaseYear: '1978' },
      { albumName: 'Survival', releaseYear: '1979' },
      { albumName: 'Uprising', releaseYear: '1980' },
    ];

    const BOB_MARLEY_WAILERS_COLLECTIONS = BOB_MARLEY_DISCOGRAPHY.map((d, idx) => ({
      wrapperType: 'collection',
      collectionType: 'Album',
      artistId: 121989,
      artistName: 'Bob Marley & The Wailers',
      collectionId: 900100 + idx,
      collectionName: d.albumName,
      primaryGenreName: 'Reggae',
      releaseDate: `${d.releaseYear}-05-01T00:00:00Z`,
      trackCount: 10,
      artworkUrl100: `https://is1-ssl.mzstatic.com/image/thumb/Music/bmw${idx}/100x100bb.jpg`,
    }));

    const BOB_MARLEY_STUB_COLLECTIONS = [
      {
        wrapperType: 'collection',
        collectionType: 'Album',
        artistId: 121982,
        artistName: 'Bob Marley',
        collectionId: 800101,
        collectionName: 'Early Demos',
        primaryGenreName: 'Reggae',
        releaseDate: '1971-01-01T00:00:00Z',
        trackCount: 8,
        artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music/bmstub/100x100bb.jpg',
      },
    ];

    it('Group 1: isFrontmanBackingBandMatch accepts split-credit backing bands and rejects tributes, karaoke, features, splits, and short tokens', () => {
      // Positive split-credit cases
      expect(isFrontmanBackingBandMatch('Bob Marley & The Wailers', 'Bob Marley')).toBe(true);
      expect(isFrontmanBackingBandMatch('Tom Petty and the Heartbreakers', 'Tom Petty')).toBe(true);
      expect(isFrontmanBackingBandMatch('Nick Cave & The Bad Seeds', 'Nick Cave')).toBe(true);
      expect(isFrontmanBackingBandMatch('Prince & The Revolution', 'Prince')).toBe(true);
      expect(isFrontmanBackingBandMatch('Bruce Springsteen & The E Street Band', 'Bruce Springsteen')).toBe(true);
      expect(isFrontmanBackingBandMatch('Joan Jett & the Blackhearts', 'Joan Jett')).toBe(true);
      expect(isFrontmanBackingBandMatch('Patti Smith Group', 'Patti Smith')).toBe(true);
      expect(isFrontmanBackingBandMatch('Fela Kuti & Africa 70', 'Fela Kuti')).toBe(true);
      expect(isFrontmanBackingBandMatch('The Jimi Hendrix Experience', 'Jimi Hendrix')).toBe(true);

      // Negative cases
      expect(isFrontmanBackingBandMatch('Various Artists', 'Bob Marley')).toBe(false);
      expect(isFrontmanBackingBandMatch('Tribute to Bob Marley', 'Bob Marley')).toBe(false);
      expect(isFrontmanBackingBandMatch('Bob Marley Tribute Band', 'Bob Marley')).toBe(false);
      expect(isFrontmanBackingBandMatch('Bob Marley Karaoke', 'Bob Marley')).toBe(false);
      expect(isFrontmanBackingBandMatch('Bob Marley feat. Lauryn Hill', 'Bob Marley')).toBe(false);
      expect(isFrontmanBackingBandMatch('Bob Marley vs. Funkstar', 'Bob Marley')).toBe(false);
      expect(isFrontmanBackingBandMatch('Bob Marley, Bunny Wailer & Peter Tosh', 'Bob Marley')).toBe(false);
      expect(isFrontmanBackingBandMatch('Ziggy Marley', 'Bob Marley')).toBe(false);
      expect(isFrontmanBackingBandMatch('Princes', 'Prince')).toBe(false);
      expect(isFrontmanBackingBandMatch('Bob Marley Jr.', 'Bob Marley')).toBe(false);
      expect(isFrontmanBackingBandMatch('U2 & The Band', 'U2')).toBe(false);
      expect(isFrontmanBackingBandMatch('Nick Cave & The Bad Seeds & Friends', 'Nick Cave & The Bad Seeds')).toBe(false);
    });

    it('Group 2: Tier 3A backing-band rescue resolves Bob Marley (JM) to Bob Marley & The Wailers with zero Tier 3B song calls and preserves display name', async () => {
      const pacer = createItunesPacer({ minIntervalMs: 0, cooldownMs: 10, maxCooldownRetries: 0 });
      const requestedUrls: string[] = [];
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        requestedUrls.push(url);
        if (url.includes('entity=musicArtist') && url.includes('term=Bob%20Marley')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 121982, artistName: 'Bob Marley', primaryGenreName: 'Reggae' },
                { wrapperType: 'artist', artistId: 121989, artistName: 'Bob Marley & The Wailers', primaryGenreName: 'Reggae' },
              ],
            }),
          } as any;
        }
        if (url.includes('lookup?id=121982')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 121982, artistName: 'Bob Marley', primaryGenreName: 'Reggae' },
                ...BOB_MARLEY_STUB_COLLECTIONS,
              ],
            }),
          } as any;
        }
        if (url.includes('lookup?id=121989')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 121989, artistName: 'Bob Marley & The Wailers', primaryGenreName: 'Reggae' },
                ...BOB_MARLEY_WAILERS_COLLECTIONS,
              ],
            }),
          } as any;
        }
        return {
          ok: true,
          status: 200,
          headers: { get: () => null },
          json: async () => ({ results: [] }),
        } as any;
      });

      try {
        const res = await scrapeImageUrlBackend(
          'Bob Marley',
          'artist',
          'Reggae',
          'Jamaican reggae pioneer.',
          'Kingston, Jamaica',
          BOB_MARLEY_DISCOGRAPHY,
          'JM',
          '1963',
          { pacer }
        );
        expect(res.itunesArtistId).toBe(121989);
        expect(res.imageUrl).toContain('600x600bb');
        expect(res.reconciledDiscography).toHaveLength(8);
        expect(res.verifiedArtistName).toBeNull();
        expect(requestedUrls.some((u) => u.includes('entity=song'))).toBe(false);
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('Group 3: Tier 3B backing-band rescue recovers Bob Marley & The Wailers when absent from top-20 musicArtist, and rejects 1-album duets and unanchored cover bands', async () => {
      // (a) Happy path: backing band absent from Tier 1 top 20, corroborated across 2 album queries in Tier 3B
      const pacerA = createItunesPacer({ minIntervalMs: 0, cooldownMs: 10, maxCooldownRetries: 0 });
      const spyA = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 121982, artistName: 'Bob Marley', primaryGenreName: 'Reggae' },
              ],
            }),
          } as any;
        }
        if (url.includes('lookup?id=121982')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 121982, artistName: 'Bob Marley', primaryGenreName: 'Reggae' },
                ...BOB_MARLEY_STUB_COLLECTIONS,
              ],
            }),
          } as any;
        }
        if (url.includes('entity=song') && url.includes('Catch%20a%20Fire')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                {
                  wrapperType: 'track',
                  kind: 'song',
                  artistId: 121989,
                  artistName: 'Bob Marley & The Wailers',
                  collectionId: 900100,
                  collectionName: 'Catch a Fire',
                  trackName: 'Concrete Jungle',
                  primaryGenreName: 'Reggae',
                  releaseDate: '1973-04-13T00:00:00Z',
                },
              ],
            }),
          } as any;
        }
        if (url.includes('entity=song') && url.includes('Natty%20Dread')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                {
                  wrapperType: 'track',
                  kind: 'song',
                  artistId: 121989,
                  artistName: 'Bob Marley & The Wailers',
                  collectionId: 900102,
                  collectionName: 'Natty Dread',
                  trackName: 'Lively Up Yourself',
                  primaryGenreName: 'Reggae',
                  releaseDate: '1974-10-25T00:00:00Z',
                },
              ],
            }),
          } as any;
        }
        if (url.includes('lookup?id=121989')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 121989, artistName: 'Bob Marley & The Wailers', primaryGenreName: 'Reggae' },
                ...BOB_MARLEY_WAILERS_COLLECTIONS,
              ],
            }),
          } as any;
        }
        return {
          ok: true,
          status: 200,
          headers: { get: () => null },
          json: async () => ({ results: [] }),
        } as any;
      });

      try {
        const res = await scrapeImageUrlBackend(
          'Bob Marley',
          'artist',
          'Reggae',
          'Jamaican reggae pioneer.',
          'Kingston, Jamaica',
          BOB_MARLEY_DISCOGRAPHY.slice(0, 3),
          'JM',
          '1963',
          { pacer: pacerA }
        );
        expect(res.itunesArtistId).toBe(121989);
        expect(res.reconciledDiscography.length).toBeGreaterThanOrEqual(2);
        expect(res.verifiedArtistName).toBeNull();
      } finally {
        spyA.mockRestore();
      }

      // (b) Negative path: 1-album duet (#888001) + modern 2022 cover band without year/reissue anchors (#888002)
      const pacerB = createItunesPacer({ minIntervalMs: 0, cooldownMs: 10, maxCooldownRetries: 0 });
      const spyB = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('entity=song') && url.includes('Catch%20a%20Fire')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                {
                  wrapperType: 'track',
                  kind: 'song',
                  artistId: 888001,
                  artistName: 'Bob Marley & Lauryn Hill',
                  collectionId: 888101,
                  collectionName: 'Catch a Fire',
                  trackName: 'Turn Your Lights Down Low',
                  primaryGenreName: 'Reggae',
                  releaseDate: '1973-04-13T00:00:00Z',
                },
              ],
            }),
          } as any;
        }
        if (url.includes('entity=song') && url.includes('Natty%20Dread')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                {
                  wrapperType: 'track',
                  kind: 'song',
                  artistId: 888002,
                  artistName: 'Bob Marley & The Cover Project',
                  collectionId: 888201,
                  collectionName: 'Natty Dread',
                  trackName: 'Track 1',
                  primaryGenreName: 'Reggae',
                  releaseDate: '2022-01-01T00:00:00Z',
                },
              ],
            }),
          } as any;
        }
        if (url.includes('entity=song') && url.includes('Exodus')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                {
                  wrapperType: 'track',
                  kind: 'song',
                  artistId: 888002,
                  artistName: 'Bob Marley & The Cover Project',
                  collectionId: 888202,
                  collectionName: 'Exodus',
                  trackName: 'Track 2',
                  primaryGenreName: 'Reggae',
                  releaseDate: '2022-06-01T00:00:00Z',
                },
              ],
            }),
          } as any;
        }
        return {
          ok: true,
          status: 200,
          headers: { get: () => null },
          json: async () => ({ results: [] }),
        } as any;
      });

      try {
        const res = await scrapeImageUrlBackend(
          'Bob Marley',
          'artist',
          'Reggae',
          'Jamaican reggae pioneer.',
          'Kingston, Jamaica',
          [
            { albumName: 'Catch a Fire', releaseYear: '1973' },
            { albumName: 'Natty Dread', releaseYear: '1974' },
            { albumName: 'Exodus', releaseYear: '1977' },
          ],
          'JM',
          '1963',
          { pacer: pacerB }
        );
        expect(res.imageUrl).toBeNull();
        expect(res.itunesArtistId).toBeNull();
      } finally {
        spyB.mockRestore();
      }
    });

    it('Group 4: US fallback continues past rejected regional Tier 1 ID to rescue via US Tier 3B, and exact solo Tier 1 profiles remain preserved', async () => {
      // (a) JM fails completely (#121982 rejected), US Tier 1 sees #121982 again (skipped, never re-fetched), US Tier 3B rescues #121989
      const pacerUs = createItunesPacer({ minIntervalMs: 0, cooldownMs: 10, maxCooldownRetries: 0 });
      const stubLookups: string[] = [];
      const spyUs = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        const isRegionalJm = url.includes('country=JM');
        if (url.includes('entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 121982, artistName: 'Bob Marley', primaryGenreName: 'Reggae' },
              ],
            }),
          } as any;
        }
        if (url.includes('lookup?id=121982')) {
          stubLookups.push(url);
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 121982, artistName: 'Bob Marley', primaryGenreName: 'Reggae' },
                ...BOB_MARLEY_STUB_COLLECTIONS,
              ],
            }),
          } as any;
        }
        if (!isRegionalJm && url.includes('entity=song') && url.includes('Catch%20a%20Fire')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                {
                  wrapperType: 'track',
                  kind: 'song',
                  artistId: 121989,
                  artistName: 'Bob Marley & The Wailers',
                  collectionId: 900100,
                  collectionName: 'Catch a Fire',
                  trackName: 'Concrete Jungle',
                  primaryGenreName: 'Reggae',
                  releaseDate: '1973-04-13T00:00:00Z',
                },
              ],
            }),
          } as any;
        }
        if (!isRegionalJm && url.includes('entity=song') && url.includes('Exodus')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                {
                  wrapperType: 'track',
                  kind: 'song',
                  artistId: 121989,
                  artistName: 'Bob Marley & The Wailers',
                  collectionId: 900104,
                  collectionName: 'Exodus',
                  trackName: 'Jamming',
                  primaryGenreName: 'Reggae',
                  releaseDate: '1977-06-03T00:00:00Z',
                },
              ],
            }),
          } as any;
        }
        if (url.includes('lookup?id=121989')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 121989, artistName: 'Bob Marley & The Wailers', primaryGenreName: 'Reggae' },
                ...BOB_MARLEY_WAILERS_COLLECTIONS,
              ],
            }),
          } as any;
        }
        return {
          ok: true,
          status: 200,
          headers: { get: () => null },
          json: async () => ({ results: [] }),
        } as any;
      });

      try {
        const res = await scrapeImageUrlBackend(
          'Bob Marley',
          'artist',
          'Reggae',
          'Jamaican reggae pioneer.',
          'Kingston, Jamaica',
          [
            { albumName: 'Catch a Fire', releaseYear: '1973' },
            { albumName: 'Exodus', releaseYear: '1977' },
          ],
          'JM',
          '1963',
          { pacer: pacerUs }
        );
        expect(stubLookups).toHaveLength(1);
        expect(res.itunesArtistId).toBe(121989);
        expect(res.verifiedArtistName).toBeNull();
      } finally {
        spyUs.mockRestore();
      }

      // (b) Exact solo Tier 1 profile (Bruce Springsteen #178834) still wins directly over E Street Band
      const pacerSolo = createItunesPacer({ minIntervalMs: 0, cooldownMs: 10, maxCooldownRetries: 0 });
      const spySolo = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 178834, artistName: 'Bruce Springsteen', primaryGenreName: 'Rock' },
                { wrapperType: 'artist', artistId: 178899, artistName: 'Bruce Springsteen & The E Street Band', primaryGenreName: 'Rock' },
              ],
            }),
          } as any;
        }
        if (url.includes('lookup?id=178834')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 178834, artistName: 'Bruce Springsteen', primaryGenreName: 'Rock' },
                {
                  wrapperType: 'collection',
                  collectionType: 'Album',
                  artistId: 178834,
                  artistName: 'Bruce Springsteen',
                  collectionId: 500101,
                  collectionName: 'Born to Run',
                  primaryGenreName: 'Rock',
                  releaseDate: '1975-08-25T00:00:00Z',
                  trackCount: 8,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music/btr/100x100bb.jpg',
                },
                {
                  wrapperType: 'collection',
                  collectionType: 'Album',
                  artistId: 178834,
                  artistName: 'Bruce Springsteen',
                  collectionId: 500102,
                  collectionName: 'Nebraska',
                  primaryGenreName: 'Rock',
                  releaseDate: '1982-09-30T00:00:00Z',
                  trackCount: 10,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music/neb/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }
        throw new Error(`Unexpected call to ${url}`);
      });

      try {
        const res = await scrapeImageUrlBackend(
          'Bruce Springsteen',
          'artist',
          'Rock',
          'American rock songwriter.',
          'Long Branch, USA',
          [
            { albumName: 'Born to Run', releaseYear: '1975' },
            { albumName: 'Nebraska', releaseYear: '1982' },
          ],
          'US',
          '1965',
          { pacer: pacerSolo }
        );
        expect(res.itunesArtistId).toBe(178834);
        expect(res.verifiedArtistName).toBe('Bruce Springsteen');
      } finally {
        spySolo.mockRestore();
      }
    });

    it('Group 5: verifySeedInItunesCatalogBackend prefers corroborated Bob Marley & The Wailers over uncorroborated bare stub #121982', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 121982, artistName: 'Bob Marley', primaryGenreName: 'Reggae' },
                { wrapperType: 'artist', artistId: 121989, artistName: 'Bob Marley & The Wailers', primaryGenreName: 'Reggae' },
              ],
            }),
          } as any;
        }
        if (url.includes('lookup?id=121982')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 121982, artistName: 'Bob Marley', primaryGenreName: 'Reggae' },
                ...BOB_MARLEY_STUB_COLLECTIONS,
              ],
            }),
          } as any;
        }
        if (url.includes('lookup?id=121989')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 121989, artistName: 'Bob Marley & The Wailers', primaryGenreName: 'Reggae' },
                ...BOB_MARLEY_WAILERS_COLLECTIONS,
              ],
            }),
          } as any;
        }
        return {
          ok: true,
          status: 200,
          headers: { get: () => null },
          json: async () => ({ results: [] }),
        } as any;
      });

      try {
        const proof = await verifySeedInItunesCatalogBackend({
          artistName: 'Bob Marley',
          genre: 'Reggae',
          origin: 'Kingston, Jamaica',
          foundedYear: '1963',
          knownReleases: [
            { title: 'Catch a Fire', year: '1973' },
            { title: 'Exodus', year: '1977' },
          ],
          timeoutMs: 3000,
        });
        expect(proof.verified).toBe(true);
        expect(proof.itunesArtistId).toBe(121989);
        expect(proof.verifiedDisplayName).toBeNull();
        expect(proof.matchedReleases.length).toBeGreaterThanOrEqual(2);
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('Group 6: partial regional backing-band catalog (1/8 on JM) does not poison US escalation, and pre-flight rejects foreign artistId leakage and defers uncorroborated fallback', async () => {
      const makeWailersUsCols = () =>
        BOB_MARLEY_DISCOGRAPHY.map((d, idx) => ({
          wrapperType: 'collection',
          collectionType: 'Album',
          artistId: 3174628,
          artistName: 'Bob Marley & The Wailers',
          collectionId: 910100 + idx,
          collectionName: `${d.albumName} (2013 Remaster)`,
          primaryGenreName: 'Reggae',
          releaseDate: `${d.releaseYear}-05-01T00:00:00Z`,
          trackCount: 10,
          artworkUrl100: `https://is1-ssl.mzstatic.com/image/thumb/Music/bmwus${idx}/100x100bb.jpg`,
        }));

      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        const isJm = url.includes('country=JM');
        if (url.includes('entity=musicArtist')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 121982, artistName: 'Bob Marley', primaryGenreName: 'Reggae' },
                { wrapperType: 'artist', artistId: 3174628, artistName: 'Bob Marley & The Wailers', primaryGenreName: 'Reggae' },
              ],
            }),
          } as any;
        }
        if (url.includes('lookup?id=121982')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 121982, artistName: 'Bob Marley', primaryGenreName: 'Reggae' },
                {
                  wrapperType: 'collection',
                  collectionType: 'Album',
                  artistId: 461717,
                  artistName: 'Peter Tosh',
                  collectionId: 700001,
                  collectionName: 'Honorary Citizen',
                  primaryGenreName: 'Reggae',
                  releaseDate: '1997-01-01T00:00:00Z',
                  trackCount: 12,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music/tosh/100x100bb.jpg',
                },
                {
                  wrapperType: 'collection',
                  collectionType: 'Album',
                  artistId: 121982,
                  artistName: 'Bob Marley',
                  collectionId: 700002,
                  collectionName: 'Collections',
                  primaryGenreName: 'Reggae',
                  releaseDate: '2007-01-01T00:00:00Z',
                  trackCount: 10,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music/col/100x100bb.jpg',
                },
              ],
            }),
          } as any;
        }
        if (url.includes('lookup?id=3174628')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 3174628, artistName: 'Bob Marley & The Wailers', primaryGenreName: 'Reggae' },
                ...(isJm
                  ? [
                      {
                        wrapperType: 'collection',
                        collectionType: 'Album',
                        artistId: 3174628,
                        artistName: 'Bob Marley & The Wailers',
                        collectionId: 910103,
                        collectionName: 'Rastaman Vibration',
                        primaryGenreName: 'Reggae',
                        releaseDate: '1976-04-30T00:00:00Z',
                        trackCount: 10,
                        artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music/rv/100x100bb.jpg',
                      },
                    ]
                  : makeWailersUsCols()),
              ],
            }),
          } as any;
        }
        return {
          ok: true,
          status: 200,
          headers: { get: () => null },
          json: async () => ({ results: [] }),
        } as any;
      });

      try {
        const pacer = createItunesPacer({ minIntervalMs: 0, cooldownMs: 10, maxCooldownRetries: 0 });
        const scRes = await scrapeImageUrlBackend(
          'Bob Marley',
          'artist',
          'Reggae',
          'Jamaican reggae pioneer.',
          'Kingston, Jamaica',
          BOB_MARLEY_DISCOGRAPHY,
          'JM',
          '1963',
          { pacer }
        );
        expect(scRes.itunesArtistId).toBe(3174628);
        expect(scRes.reconciledDiscography).toHaveLength(8);
        expect(scRes.verifiedArtistName).toBeNull();

        const proof = await verifySeedInItunesCatalogBackend({
          artistName: 'Bob Marley',
          genre: 'Reggae',
          origin: 'Kingston, Jamaica',
          foundedYear: '1963',
          knownReleases: BOB_MARLEY_DISCOGRAPHY.map((d) => ({ title: d.albumName, year: d.releaseYear })),
          timeoutMs: 3000,
        });
        expect(proof.verified).toBe(true);
        expect(proof.itunesArtistId).toBe(3174628);
        expect(proof.verifiedDisplayName).toBeNull();
        expect(proof.matchedReleases.length).toBeGreaterThanOrEqual(2);
        expect(proof.matchedReleases).not.toContain('Honorary Citizen');
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('Group 7: cold Bob Marley (JM, no preferredItunesArtistId) resolves #3174628 in <= 7 calls via secondary-US backing-band check under both seed (12) and peer (9) caps', async () => {
      const makeWailersUsCols = () =>
        BOB_MARLEY_DISCOGRAPHY.map((d, idx) => ({
          wrapperType: 'collection',
          collectionType: 'Album',
          artistId: 3174628,
          artistName: 'Bob Marley & The Wailers',
          collectionId: 920100 + idx,
          collectionName: `${d.albumName} (2013 Remaster)`,
          primaryGenreName: 'Reggae',
          releaseDate: `${d.releaseYear}-05-01T00:00:00Z`,
          trackCount: 10,
          artworkUrl100: `https://is1-ssl.mzstatic.com/image/thumb/Music/bmw7_${idx}/100x100bb.jpg`,
        }));

      for (const isSeed of [true, false]) {
        const requestedUrls: string[] = [];
        const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
          const url = String(input);
          requestedUrls.push(url);
          const isJm = url.includes('country=JM');
          if (url.includes('entity=musicArtist') && url.includes('term=Bob%20Marley') && !url.includes('Bob%20Marley%20JM')) {
            return {
              ok: true,
              status: 200,
              headers: { get: () => null },
              json: async () => ({
                results: [
                  { wrapperType: 'artist', artistId: 121982, artistName: 'Bob Marley', primaryGenreName: 'Reggae' },
                  { wrapperType: 'artist', artistId: 3174628, artistName: 'Bob Marley & The Wailers', primaryGenreName: 'Reggae' },
                  { wrapperType: 'artist', artistId: 1555470413, artistName: 'Bob Marley Experience', primaryGenreName: 'Reggae' },
                ],
              }),
            } as any;
          }
          if (url.includes('lookup?id=121982')) {
            return {
              ok: true,
              status: 200,
              headers: { get: () => null },
              json: async () => ({
                results: [
                  { wrapperType: 'artist', artistId: 121982, artistName: 'Bob Marley', primaryGenreName: 'Reggae' },
                  ...BOB_MARLEY_STUB_COLLECTIONS,
                ],
              }),
            } as any;
          }
          if (url.includes('lookup?id=3174628')) {
            return {
              ok: true,
              status: 200,
              headers: { get: () => null },
              json: async () => ({
                results: [
                  { wrapperType: 'artist', artistId: 3174628, artistName: 'Bob Marley & The Wailers', primaryGenreName: 'Reggae' },
                  ...(isJm
                    ? [
                        {
                          wrapperType: 'collection',
                          collectionType: 'Album',
                          artistId: 3174628,
                          artistName: 'Bob Marley & The Wailers',
                          collectionId: 920103,
                          collectionName: 'Rastaman Vibration',
                          primaryGenreName: 'Reggae',
                          releaseDate: '1976-04-30T00:00:00Z',
                          trackCount: 10,
                          artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music/rv7/100x100bb.jpg',
                        },
                      ]
                    : makeWailersUsCols()),
                ],
              }),
            } as any;
          }
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({ results: [] }),
          } as any;
        });

        try {
          const pacer = createItunesPacer({ minIntervalMs: 0, cooldownMs: 10, maxCooldownRetries: 0 });
          const res = await scrapeImageUrlBackend(
            'Bob Marley',
            'artist',
            'Reggae',
            'Jamaican reggae pioneer.',
            'Kingston, Jamaica',
            BOB_MARLEY_DISCOGRAPHY,
            'JM',
            '1963',
            { pacer, ...getArtistScrapeCapOptions(isSeed) }
          );
          expect(res.itunesArtistId).toBe(3174628);
          expect(res.reconciledDiscography).toHaveLength(8);
          expect(res.verifiedArtistName).toBeNull();
          expect(res.perArtistCapReached).toBeUndefined();
          expect(requestedUrls.length).toBeLessThanOrEqual(7);
          expect(requestedUrls.some((u) => u.includes('entity=song'))).toBe(false);
        } finally {
          fetchSpy.mockRestore();
        }
      }
    });

    it('Group 8: Priority-0 preferredItunesArtistId resolves Bob Marley in <= 2 calls and falls through cleanly on unverified or foreign IDs', async () => {
      const makeWailersUsCols = () =>
        BOB_MARLEY_DISCOGRAPHY.map((d, idx) => ({
          wrapperType: 'collection',
          collectionType: 'Album',
          artistId: 3174628,
          artistName: 'Bob Marley & The Wailers',
          collectionId: 930100 + idx,
          collectionName: `${d.albumName} (2013 Remaster)`,
          primaryGenreName: 'Reggae',
          releaseDate: `${d.releaseYear}-05-01T00:00:00Z`,
          trackCount: 10,
          artworkUrl100: `https://is1-ssl.mzstatic.com/image/thumb/Music/bmw8_${idx}/100x100bb.jpg`,
        }));

      // (a) Valid pre-flight backing-band ID #3174628 resolves in 2 calls (JM partial + US merge)
      const callsA: string[] = [];
      const spyA = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        callsA.push(url);
        const isJm = url.includes('country=JM');
        if (url.includes('lookup?id=3174628')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 3174628, artistName: 'Bob Marley & The Wailers', primaryGenreName: 'Reggae' },
                ...(isJm
                  ? [
                      {
                        wrapperType: 'collection',
                        collectionType: 'Album',
                        artistId: 3174628,
                        artistName: 'Bob Marley & The Wailers',
                        collectionId: 930103,
                        collectionName: 'Rastaman Vibration',
                        primaryGenreName: 'Reggae',
                        releaseDate: '1976-04-30T00:00:00Z',
                        trackCount: 10,
                        artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music/rv8/100x100bb.jpg',
                      },
                    ]
                  : makeWailersUsCols()),
              ],
            }),
          } as any;
        }
        throw new Error(`Unexpected extra call: ${url}`);
      });

      try {
        const pacer = createItunesPacer({ minIntervalMs: 0, cooldownMs: 10, maxCooldownRetries: 0 });
        const res = await scrapeImageUrlBackend(
          'Bob Marley',
          'artist',
          'Reggae',
          'Jamaican reggae pioneer.',
          'Kingston, Jamaica',
          BOB_MARLEY_DISCOGRAPHY,
          'JM',
          '1963',
          { pacer, preferredItunesArtistId: 3174628, ...getArtistScrapeCapOptions(true) }
        );
        expect(res.itunesArtistId).toBe(3174628);
        expect(res.reconciledDiscography).toHaveLength(8);
        expect(res.verifiedArtistName).toBeNull();
        expect(callsA.length).toBeLessThanOrEqual(2);
      } finally {
        spyA.mockRestore();
      }

      // (b) Bad/unverified ID (#121982 bare stub) and foreign ID (#461717 Peter Tosh) fall through to rescue #3174628
      for (const badId of [121982, 461717]) {
        const spyB = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
          const url = String(input);
          const isJm = url.includes('country=JM');
          if (url.includes('lookup?id=461717')) {
            return {
              ok: true,
              status: 200,
              headers: { get: () => null },
              json: async () => ({
                results: [
                  { wrapperType: 'artist', artistId: 461717, artistName: 'Peter Tosh', primaryGenreName: 'Reggae' },
                  {
                    wrapperType: 'collection',
                    collectionType: 'Album',
                    artistId: 461717,
                    artistName: 'Peter Tosh',
                    collectionId: 4617171,
                    collectionName: 'Legalize It',
                    primaryGenreName: 'Reggae',
                    releaseDate: '1976-01-01T00:00:00Z',
                    trackCount: 9,
                    artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music/pt/100x100bb.jpg',
                  },
                ],
              }),
            } as any;
          }
          if (url.includes('lookup?id=121982')) {
            return {
              ok: true,
              status: 200,
              headers: { get: () => null },
              json: async () => ({
                results: [
                  { wrapperType: 'artist', artistId: 121982, artistName: 'Bob Marley', primaryGenreName: 'Reggae' },
                  ...BOB_MARLEY_STUB_COLLECTIONS,
                ],
              }),
            } as any;
          }
          if (url.includes('entity=musicArtist') && url.includes('term=Bob%20Marley') && !url.includes('Bob%20Marley%20JM')) {
            return {
              ok: true,
              status: 200,
              headers: { get: () => null },
              json: async () => ({
                results: [
                  { wrapperType: 'artist', artistId: 121982, artistName: 'Bob Marley', primaryGenreName: 'Reggae' },
                  { wrapperType: 'artist', artistId: 3174628, artistName: 'Bob Marley & The Wailers', primaryGenreName: 'Reggae' },
                ],
              }),
            } as any;
          }
          if (url.includes('lookup?id=3174628')) {
            return {
              ok: true,
              status: 200,
              headers: { get: () => null },
              json: async () => ({
                results: [
                  { wrapperType: 'artist', artistId: 3174628, artistName: 'Bob Marley & The Wailers', primaryGenreName: 'Reggae' },
                  ...(isJm
                    ? [
                        {
                          wrapperType: 'collection',
                          collectionType: 'Album',
                          artistId: 3174628,
                          artistName: 'Bob Marley & The Wailers',
                          collectionId: 930103,
                          collectionName: 'Rastaman Vibration',
                          primaryGenreName: 'Reggae',
                          releaseDate: '1976-04-30T00:00:00Z',
                          trackCount: 10,
                          artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music/rv8/100x100bb.jpg',
                        },
                      ]
                    : makeWailersUsCols()),
                ],
              }),
            } as any;
          }
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({ results: [] }),
          } as any;
        });

        try {
          const pacer = createItunesPacer({ minIntervalMs: 0, cooldownMs: 10, maxCooldownRetries: 0 });
          const res = await scrapeImageUrlBackend(
            'Bob Marley',
            'artist',
            'Reggae',
            'Jamaican reggae pioneer.',
            'Kingston, Jamaica',
            BOB_MARLEY_DISCOGRAPHY,
            'JM',
            '1963',
            { pacer, preferredItunesArtistId: badId, ...getArtistScrapeCapOptions(true) }
          );
          expect(res.itunesArtistId).toBe(3174628);
          expect(res.reconciledDiscography).toHaveLength(8);
          expect(res.verifiedArtistName).toBeNull();
          expect(res.perArtistCapReached).toBeUndefined();
        } finally {
          spyB.mockRestore();
        }
      }
    });
  });
});
