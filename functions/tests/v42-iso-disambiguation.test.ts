import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'fs';
import path from 'path';

const { mockGenerateContent } = vi.hoisted(() => ({
  mockGenerateContent: vi.fn(),
}));

vi.mock('@google/genai', async (importOriginal) => {
  const actual: any = await importOriginal();
  return {
    ...actual,
    GoogleGenAI: class MockGoogleGenAI {
      models = {
        generateContent: mockGenerateContent,
      };
    },
  };
});

vi.mock('firebase-functions/v2/firestore', () => ({
  onDocumentCreated: vi.fn((_opts: any, handler: any) => handler),
}));

vi.mock('firebase-functions/v2/https', () => ({
  onCall: vi.fn((_opts: any, handler: any) => handler),
  HttpsError: class MockHttpsError extends Error {
    code: string;
    constructor(code: string, message: string) {
      super(message);
      this.code = code;
    }
  },
}));

vi.mock('firebase-admin/app', () => ({
  getApps: () => [{ name: 'mock' }],
  initializeApp: vi.fn(),
}));

vi.mock('firebase-admin/auth', () => ({
  getAuth: () => ({}),
}));

vi.mock('firebase-admin/firestore', () => ({
  getFirestore: () => ({
    settings: vi.fn(),
    collection: vi.fn(),
  }),
  FieldValue: {
    serverTimestamp: () => ({ __sentinel: 'serverTimestamp' }),
    increment: (amount: number) => ({ __sentinel: 'increment', amount }),
    delete: () => ({ __sentinel: 'delete' }),
  },
  Timestamp: {
    fromMillis: (ms: number) => ({ toMillis: () => ms }),
  },
}));

import {
  pruneUnverifiedPeerArtistsFromGraph,
  shouldSkipStep6ProactiveCacheUpdate,
  resolveLabelLeadingTheAdoptionCandidate,
} from '../src/processCurationJob';
import {
  ISO_TO_COUNTRY_NAME,
  extractCountrySlug,
  extractTrailingCountryIso,
  stripCountrySlug,
  isGrammaticalCountryNamePrefix,
  doesOriginMatchExpectedIso,
  areCountryIsosCompatible,
  canonicalizeEntitySlugWithCountry,
  canonicalizeArtistSlugWithOrigin,
  isBareDisplayNameIsoCollision,
  resolveCanonicalNodeCountryIso,
  shouldAdoptCanonicalSlugCandidate,
  inferNodeOriginsFromCountryLinks,
  inspectSlugDedupAmbiguity,
  isEntitySeedMatch,
} from '../../shared/isoCountries';
import { compactDetailsCacheToCanonical } from '../../shared/multiSceneUtils';
import {
  buildDisambiguationSnippet,
  upsertBareRouterStub,
} from '../src/services/routerStubService';
import {
  isFullyQualifiedEntityProfile,
  qualifyCacheEntry,
  isCatalogVerifiedArtist,
} from '../../services/cacheQualification';
import { translateError } from '../../services/errorTranslationLayer';
import {
  resolveArtistAudioPreview,
  clearPreviewMemoryCacheForTests,
} from '../../services/itunesPreviewService';
import {
  resolveSceneContextNodes,
  buildHydrationIdentityLockBlock,
  doesLabelProfileMatchSceneContext,
  areLabelProfilesGenreCompatible,
  normalizeGraphData,
  fetchNodeDetailsBackend,
  generateGraphDataBackend,
  scrapeImageUrlBackend,
  verifySeedInItunesCatalogBackend,
  isGenericPlaceholderRelease,
  normalizeGenreText,
  evaluateGenreMatch,
  isAppleElectronicHardcoreGenre,
  isCatalogCorroboratedNonHostileGenre,
  reconcileNarrativeEdges,
} from '../src/services/curatorService';

describe('Architecture V42: Global 249-Country ISO-3166 Registry & End-to-End Disambiguation Lock', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearPreviewMemoryCacheForTests();
  });

  describe('1. Unified 249-Country ISO-3166-1 Alpha-2 Slugging ([Rule 2] & [Rule 36])', () => {
    it('contains all 249 official ISO-3166-1 alpha-2 country entries', () => {
      const keys = Object.keys(ISO_TO_COUNTRY_NAME);
      expect(keys.length).toBe(249);
      for (const code of keys) {
        expect(code).toMatch(/^[a-z]{2}$/);
      }
    });

    it('resolves Thailand and Thai cities strictly to 2-letter "th" (never "thailand")', () => {
      expect(extractCountrySlug('Thailand')).toBe('th');
      expect(extractCountrySlug('Bangkok, Thailand')).toBe('th');
      expect(extractCountrySlug('Chiang Mai, Thailand')).toBe('th');
      expect(extractCountrySlug('Nonthaburi, Thailand')).toBe('th');
      expect(extractCountrySlug('Thai')).toBe('th');
      expect(extractCountrySlug('Thailand')).not.toBe('thailand');
    });

    it('guarantees every one of the 249 ISO countries resolves to a strict 2-letter code and NEVER a full country word', () => {
      for (const [iso, countryName] of Object.entries(ISO_TO_COUNTRY_NAME)) {
        const resolved = extractCountrySlug(countryName);
        expect(resolved).toBe(iso);
        expect(resolved.length).toBe(2);
      }

      // Unrecognized / empty strings strictly resolve to 'global', never a raw word slug
      expect(extractCountrySlug('')).toBe('global');
      expect(extractCountrySlug(undefined)).toBe('global');
      expect(extractCountrySlug('Unknown')).toBe('global');
      expect(extractCountrySlug('Atlantis, Unknown Planet')).toBe('global');
    });

    it('resolves global scenes across Southeast Asia, Europe, Latin America, Africa, and UK constituent nations', () => {
      expect(extractCountrySlug('Jakarta, Indonesia')).toBe('id');
      expect(extractCountrySlug('Manila, Philippines')).toBe('ph');
      expect(extractCountrySlug('Kuala Lumpur, Malaysia')).toBe('my');
      expect(extractCountrySlug('Singapore')).toBe('sg');
      expect(extractCountrySlug('Ho Chi Minh City, Vietnam')).toBe('vn');
      expect(extractCountrySlug('Taipei, Taiwan')).toBe('tw');
      expect(extractCountrySlug('Poreč, Croatia')).toBe('hr');
      expect(extractCountrySlug('Würzburg, Germany')).toBe('de');
      expect(extractCountrySlug('Glasgow, Scotland')).toBe('gb');
      expect(extractCountrySlug('Cardiff, Wales')).toBe('gb');
      expect(extractCountrySlug('Belfast, Northern Ireland')).toBe('gb');
      expect(extractCountrySlug('Dublin, Ireland')).toBe('ie');
      expect(extractCountrySlug('La Calamine, Belgium / Kelmis, Germany')).toBe('be');
      expect(extractCountrySlug('Albuquerque, New Mexico')).toBe('us');
      expect(extractCountrySlug('Mexico City, Mexico')).toBe('mx');
      expect(extractCountrySlug('Lagos, Nigeria')).toBe('ng');
    });

    it('extracts trailing ISO codes and recovers legacy full-country-word suffixes while preserving band names like "End It"', () => {
      expect(extractTrailingCountryIso('klear-th')).toBe('th');
      expect(extractTrailingCountryIso('klear-thailand')).toBe('th');
      expect(extractTrailingCountryIso('architects-uk')).toBe('gb');
      expect(extractTrailingCountryIso('mogwai-scotland')).toBe('gb');
      expect(extractTrailingCountryIso('End It')).toBeNull();

      expect(stripCountrySlug('End It')).toBe('End It');
      expect(stripCountrySlug('klear-th')).toBe('klear');
      expect(stripCountrySlug('klear-thailand')).toBe('klear');
      expect(stripCountrySlug('no-more-tear-thailand')).toBe('no-more-tear');

      expect(canonicalizeArtistSlugWithOrigin('end-it', 'Baltimore, MD, USA')).toBe('end-it-us');
      expect(canonicalizeArtistSlugWithOrigin('klear', 'Thailand')).toBe('klear-th');
      expect(canonicalizeArtistSlugWithOrigin('klear-thailand', 'Bangkok, Thailand')).toBe('klear-th');
      expect(canonicalizeArtistSlugWithOrigin('architects-uk', 'Brighton, UK')).toBe('architects-gb');
    });

    it('isEntitySeedMatch Base-to-Suffixed ISO Parity Inoculation protects bands ending in ISO-like tokens (Vein.fm, End It) while rejecting conflicting country homonyms', () => {
      // Base-to-Suffixed parity ([Rule 2] & [Rule 36]):
      expect(isEntitySeedMatch('vein-fm', 'vein-fm-us')).toBe(true);
      expect(isEntitySeedMatch('Vein.fm', 'vein-fm-us')).toBe(true);
      expect(isEntitySeedMatch('vein-fm-us', 'vein-fm')).toBe(true);
      expect(isEntitySeedMatch('end-it', 'end-it-us')).toBe(true);
      expect(isEntitySeedMatch('End It', 'end-it-us')).toBe(true);
      expect(isEntitySeedMatch('end-it-us', 'end-it')).toBe(true);
      expect(isEntitySeedMatch('klear', 'klear-th')).toBe(true);
      expect(isEntitySeedMatch('klear-th', 'klear')).toBe(true);

      // Conflicting country homonyms are strictly rejected:
      expect(isEntitySeedMatch('klear-th', 'klear-us')).toBe(false);
      expect(isEntitySeedMatch('drain-us', 'drain-se')).toBe(false);
      expect(isEntitySeedMatch('paradox-th', 'paradox-de')).toBe(false);
      expect(isEntitySeedMatch('kala-th', 'kala-hr')).toBe(false);
    });
  });

  describe('2. Origin-Suffix Parity Across Gates B, C & D ([Rule 8], [Rule 17], [Rule 39], [Rule 40])', () => {
    it('doesOriginMatchExpectedIso rejects Buffalo NY US homonym for klear-th and accepts Bangkok Thailand', () => {
      expect(doesOriginMatchExpectedIso('Buffalo, New York, USA', 'klear-th')).toBe(false);
      expect(doesOriginMatchExpectedIso('Buffalo, New York, USA', 'th')).toBe(false);
      expect(doesOriginMatchExpectedIso('Buffalo, New York, USA', 'klear-thailand')).toBe(false);
      expect(doesOriginMatchExpectedIso('Würzburg, Germany', 'paradox-th')).toBe(false);
      expect(doesOriginMatchExpectedIso('Poreč, Croatia', 'kala-th')).toBe(false);

      expect(doesOriginMatchExpectedIso('Bangkok, Thailand', 'klear-th')).toBe(true);
      expect(doesOriginMatchExpectedIso('Thailand', 'klear-th')).toBe(true);
      expect(doesOriginMatchExpectedIso('La Calamine, Belgium / Kelmis, Germany', 'nasty-be')).toBe(true);
      expect(doesOriginMatchExpectedIso('La Calamine, Belgium / Kelmis, Germany', 'de')).toBe(true);

      // Bare artist ID without country suffix (e.g. Scottish band "Texas") must NOT be misclassified as US state
      expect(doesOriginMatchExpectedIso('Glasgow, Scotland', 'texas')).toBe(true);
    });

    it('Gate B: isFullyQualifiedEntityProfile and qualifyCacheEntry reject foreign homonym contamination', () => {
      const contaminatedUsKlearProfile = {
        summary: 'Klear is an American post-grunge and hard rock band formed in Buffalo, New York in 1998, known for 7500 Miles.',
        recommendationReason: 'Delivers riff-driven late-90s American post-grunge energy.',
        details: {
          artist: 'Klear',
          genre: 'Hard Rock / Alternative Metal',
          style: 'Riff-Driven',
          origin: 'Buffalo, New York, USA',
          founded: '1998',
        },
        discography: [{ title: '7500 Miles', year: '2002' }],
        imageUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music126/klear-us.jpg',
        sonicDna: {
          aggression: 7,
          atmosphere: 4,
          melody: 6,
          experimentation: 3,
          electronic: 2,
          drive: 8,
        },
      };

      const authenticThaiKlearProfile = {
        summary: 'Klear is an acclaimed Thai alternative and pop-rock band signed to Genie Records in Bangkok, led by vocalist Pat Rannaphan.',
        recommendationReason: 'Defines modern Thai emotional rock with soaring vocals and stadium-scale arrangements.',
        details: {
          artist: 'Klear',
          genre: 'Alternative Rock',
          style: 'Anthemic',
          origin: 'Bangkok, Thailand',
          founded: '2005',
        },
        discography: [{ title: 'Stay Alive', year: '2008' }],
        imageUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music211/klear-th.jpg',
        memberSlugs: [],
        producers: [],
        producerSlugs: [],
        sonicDna: {
          aggression: 4,
          atmosphere: 7,
          melody: 9,
          experimentation: 4,
          electronic: 3,
          drive: 6,
        },
      };

      expect(isFullyQualifiedEntityProfile(contaminatedUsKlearProfile, false, 'klear-th')).toBe(false);
      expect(isFullyQualifiedEntityProfile(authenticThaiKlearProfile, false, 'klear-th')).toBe(true);

      const poisonedFirestoreDoc = {
        artistId: 'klear',
        cacheKey: 'klear-th',
        synthesisRationale: 'Klear anchors the Bangkok Genie Records modern Thai rock movement alongside Bodyslam and Potato.',
        graphData: JSON.stringify({
          nodes: [
            { id: 'klear-th', type: 'artist', label: 'Klear' },
            { id: 'genie', type: 'label', label: 'Genie' },
          ],
          links: [{ source: 'klear-th', target: 'genie', weight: 0.9 }],
        }),
        detailsCache: contaminatedUsKlearProfile,
      };

      const verdict = qualifyCacheEntry(poisonedFirestoreDoc, 'klear-th');
      expect(verdict.verdict).toBe('STUB');
      expect(verdict.isStructurallyUsable).toBe(false);
      expect(verdict.isFullyQualified).toBe(false);
      expect(verdict.missing).toContain('originMismatch');
    });
  });

  describe('3. Cross-Homonym Slug Deduplication Protection ([Rule 2], [Rule 9], [Rule 10])', () => {
    it('protects paradox-th from adopting German thrash metal homonym paradox-de', () => {
      const germanParadoxData = {
        artistId: 'paradox',
        cacheKey: 'paradox-de',
        detailsCache: {
          details: { artist: 'Paradox', origin: 'Würzburg, Germany', genre: 'Thrash Metal' },
        },
      };

      const thaiParadoxData = {
        artistId: 'paradox',
        cacheKey: 'paradox-th',
        detailsCache: {
          details: { artist: 'Paradox', origin: 'Bangkok, Thailand', genre: 'Alternative Rock' },
        },
      };

      expect(areCountryIsosCompatible('th', 'de')).toBe(false);
      expect(shouldAdoptCanonicalSlugCandidate('th', 'paradox-de', germanParadoxData, 'paradox')).toBe(false);
      expect(shouldAdoptCanonicalSlugCandidate('th', 'paradox-th', thaiParadoxData, 'paradox')).toBe(true);
    });

    it('rejects stubs, legacy full-word suffixes (-thailand), -uk slugs, and prefix-collision artists (kala vs kalapana-us)', () => {
      // Stub immunity (Rule 10)
      expect(
        shouldAdoptCanonicalSlugCandidate('th', 'paradox', { _isStub: true, isAmbiguous: true, redirectTo: null }, 'paradox')
      ).toBe(false);
      expect(
        shouldAdoptCanonicalSlugCandidate('th', 'bodyslam', { _isStub: true, redirectTo: 'bodyslam-th' }, 'bodyslam')
      ).toBe(false);

      // Legacy full-country-word suffix rejection
      expect(
        shouldAdoptCanonicalSlugCandidate(
          'th',
          'bodyslam-thailand',
          { artistId: 'bodyslam', detailsCache: { details: { origin: 'Bangkok, Thailand' } } },
          'bodyslam'
        )
      ).toBe(false);

      // Non-ISO -uk rejection
      expect(
        shouldAdoptCanonicalSlugCandidate(
          'gb',
          'architects-uk',
          { artistId: 'architects', detailsCache: { details: { origin: 'Brighton, UK' } } },
          'architects'
        )
      ).toBe(false);

      // Prefix collision: querying bare 'kala' in range [kala, kala\uf8ff] must NOT adopt 'kalapana-us'
      expect(
        shouldAdoptCanonicalSlugCandidate(
          null,
          'kalapana-us',
          { artistId: 'kalapana', detailsCache: { details: { origin: 'Honolulu, Hawaii, USA' } } },
          'kala'
        )
      ).toBe(false);

      // Self-contradictory doc: klear-th containing US Buffalo origin must be rejected
      expect(
        shouldAdoptCanonicalSlugCandidate(
          'th',
          'klear-th',
          { artistId: 'klear', detailsCache: { details: { origin: 'Buffalo, New York, USA' } } },
          'klear'
        )
      ).toBe(false);
    });
  });

  describe('4. Scene Context Resolution (tempNode.id) & Mandatory Identity Lock ([Rule 8] & [Rule 40])', () => {
    it('resolves connected scene peers via canonical suffixed tempNode.id while rendering clean display names', () => {
      const graphData = {
        nodes: [
          { id: 'klear-th', label: 'Klear', type: 'artist' as const, group: 1 },
          { id: 'genie', label: 'Genie', type: 'label' as const, group: 2 },
          { id: 'bodyslam-th', label: 'Bodyslam', type: 'artist' as const, group: 2 },
          { id: 'potato-th', label: 'potato-th', type: 'artist' as const, group: 2 },
        ],
        links: [
          { source: 'klear-th', target: 'genie', value: 0.9, weight: 0.9 },
          { source: 'klear-th', target: 'bodyslam-th', value: 0.8, weight: 0.8 },
          { source: 'potato-th', target: 'klear-th', value: 0.7, weight: 0.7 },
        ],
      };

      // Broken pre-V42 tempNode with bare display name as id matched ZERO links
      const legacyBrokenTempNode = { id: 'Klear', label: 'Klear', type: 'artist' as const, group: 1 };
      expect(resolveSceneContextNodes(legacyBrokenTempNode, graphData)).toBe('');

      // Fixed V42 tempNode with canonical entityObj.id matches all 3 links and strips -th from labels
      const fixedTempNode = { id: 'klear-th', label: 'Klear', type: 'artist' as const, group: 1 };
      const contextStr = resolveSceneContextNodes(fixedTempNode, graphData);
      expect(contextStr).toBe('Genie (label), Bodyslam (artist), Potato (artist)');
    });

    it('builds MANDATORY IDENTITY LOCK prompt block from locked origin, countryIso, and genreHint', () => {
      const block = buildHydrationIdentityLockBlock('Klear', 'artist', {
        originHint: 'Thailand',
        countryIso: 'th',
        genreHint: 'Alternative Rock',
      });

      expect(block).toContain('Thailand (ISO: TH)');
      expect(block).toContain('Alternative Rock');
      expect(block).toContain('MANDATORY IDENTITY LOCK (ZERO FOREIGN HOMONYMS)');
      expect(block).toContain('STRICTLY FORBIDDEN');
    });
  });

  describe('5. Regional iTunes Storefront Routing ([Rule 35] & [Rule 38])', () => {
    it('scrapeImageUrlBackend queries &country=TH first for Thai artists before falling back to US storefront', async () => {
      const fetchMock = vi.fn().mockImplementation(async (url: string) => {
        if (url.includes('entity=musicArtist') && url.includes('country=TH')) {
          return {
            ok: true,
            json: async () => ({
              results: [
                {
                  artistId: 571882910,
                  artistName: 'Klear',
                  primaryGenreName: 'Alternative',
                },
              ],
            }),
          };
        }
        if (url.includes('lookup?id=571882910') && url.includes('country=TH')) {
          return {
            ok: true,
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 571882910, artistName: 'Klear' },
                {
                  wrapperType: 'collection',
                  collectionType: 'Album',
                  artistId: 571882910,
                  collectionName: 'Stay Alive',
                  releaseDate: '2008-05-01T07:00:00Z',
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music211/klear-stay-alive/100x100bb.jpg',
                },
              ],
            }),
          };
        }
        return { ok: true, json: async () => ({ results: [] }) };
      });
      global.fetch = fetchMock as any;

      const result = await scrapeImageUrlBackend(
        'Klear',
        'artist',
        'Alternative Rock',
        'Thai alternative rock band on Genie Records.',
        'Bangkok, Thailand',
        [{ albumName: 'Stay Alive', releaseYear: '2008' }],
        'th'
      );

      expect(fetchMock).toHaveBeenCalled();
      expect(fetchMock.mock.calls[0][0]).toContain('&country=TH');
      expect(result.itunesArtistId).toBe(571882910);
      expect(result.imageUrl).toContain('600x600bb.jpg');
    });

    it('resolveArtistAudioPreview queries regional storefront first for non-US artists and falls back to US storefront on empty regional result', async () => {
      const fetchMock = vi
        .fn()
        // Regional TH storefront returns empty
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ results: [] }),
        })
        // Fallback US storefront returns preview track
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            results: [
              {
                wrapperType: 'track',
                kind: 'song',
                artistId: 301727614,
                trackName: 'Khwam Chuea',
                collectionName: 'Save My Life',
                previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/bodyslam.m4a',
              },
            ],
          }),
        });
      global.fetch = fetchMock as any;

      const preview = await resolveArtistAudioPreview(301727614, undefined, 'th');
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(fetchMock.mock.calls[0][0]).toContain('&country=TH');
      expect(fetchMock.mock.calls[1][0]).not.toContain('&country=');
      expect(preview?.previewTrackName).toBe('Khwam Chuea');
    });
  });

  describe('6. V42.1 Deep-Cut Scene Homonym Guard & Evolved Router Stub Snippets', () => {
    it('inferNodeOriginsFromCountryLinks stamps origin onto artist and label nodes linked to country nodes while ignoring band names like "Japan"', () => {
      const nodes: any[] = [
        { id: 'klear-th', label: 'Klear', type: 'artist', origin: 'Thailand', group: 1 },
        { id: 'paradox', label: 'Paradox', type: 'artist', group: 1 },
        { id: 'genie', label: 'Genie', type: 'label', group: 1 },
        { id: 'japan', label: 'Japan', type: 'artist', group: 2 },
        { id: 'david-sylvian', label: 'David Sylvian', type: 'artist', group: 2 },
        { id: 'thailand', label: 'Thailand', type: 'country', group: 1 },
      ];
      const links = [
        { source: 'paradox', target: 'thailand' },
        { source: 'thailand', target: 'genie' },
        { source: 'david-sylvian', target: 'japan' }, // artist-to-artist link, NOT country!
      ];

      const count = inferNodeOriginsFromCountryLinks(nodes, links);
      expect(count).toBe(2);
      expect(nodes.find(n => n.id === 'paradox')?.origin).toBe('Thailand');
      expect(canonicalizeArtistSlugWithOrigin('paradox', nodes.find(n => n.id === 'paradox')?.origin)).toBe('paradox-th');
      expect(nodes.find(n => n.id === 'genie')?.origin).toBe('Thailand');
      // Artist "David Sylvian" linked to band "Japan" (type: 'artist') must NOT get origin: "Japan"
      expect(nodes.find(n => n.id === 'david-sylvian')?.origin).toBeUndefined();
    });

    it('blocks un-suffixed deep cuts from adopting foreign cached homonyms (paradox-de in a Thai scene) or ambiguous multi-ISO siblings', () => {
      const germanParadoxDoc = {
        id: 'paradox-de',
        data: {
          artistId: 'paradox',
          cacheKey: 'paradox-de',
          detailsCache: { details: { origin: 'Würzburg, Germany', genre: 'Thrash Metal' } },
        },
      };
      const thaiBodyslamDoc = {
        id: 'bodyslam-th',
        data: {
          artistId: 'bodyslam',
          cacheKey: 'bodyslam-th',
          detailsCache: { details: { origin: 'Bangkok, Thailand', genre: 'Rock' } },
        },
      };

      // Deep cut with expectedIso === null inside a Thai scene (`sceneAnchorIsos: ['th']`)
      // MUST reject paradox-de while still adopting bodyslam-th!
      expect(
        shouldAdoptCanonicalSlugCandidate(null, germanParadoxDoc.id, germanParadoxDoc.data, 'paradox', {
          sceneAnchorIsos: ['th'],
          hasAmbiguousSibling: false,
          isSeed: false,
        })
      ).toBe(false);

      expect(
        shouldAdoptCanonicalSlugCandidate(null, thaiBodyslamDoc.id, thaiBodyslamDoc.data, 'bodyslam', {
          sceneAnchorIsos: ['th'],
          hasAmbiguousSibling: false,
          isSeed: false,
        })
      ).toBe(true);

      // Multi-ISO collision detection via inspectSlugDedupAmbiguity
      const thaiParadoxDoc = {
        id: 'paradox-th',
        data: {
          artistId: 'paradox',
          cacheKey: 'paradox-th',
          detailsCache: { details: { origin: 'Bangkok, Thailand', genre: 'Alternative Rock' } },
        },
      };
      expect(inspectSlugDedupAmbiguity([germanParadoxDoc, thaiParadoxDoc], 'paradox')).toBe(true);
      expect(
        shouldAdoptCanonicalSlugCandidate(null, thaiParadoxDoc.id, thaiParadoxDoc.data, 'paradox', {
          hasAmbiguousSibling: true,
          isSeed: false,
        })
      ).toBe(false);
    });

    it('upsertBareRouterStub upgrades single-pointer homonyms to isAmbiguous: true and preserves/backfills disambiguationSnippet', async () => {
      const store = new Map<string, any>();
      const fakeDb: any = {
        collection: (coll: string) => ({
          doc: (docId: string) => ({
            get: async () => ({
              exists: store.has(`${coll}/${docId}`),
              data: () => store.get(`${coll}/${docId}`),
            }),
            set: async (payload: any, opts?: { merge?: boolean }) => {
              const key = `${coll}/${docId}`;
              const prev = opts?.merge ? store.get(key) || {} : {};
              store.set(key, { ...prev, ...payload });
            },
          }),
        }),
      };

      // 1. First homonym (paradox-de) mints single-pointer stub with snippet
      await upsertBareRouterStub(fakeDb, 'paradox', 'paradox-de', {
        name: 'Paradox',
        origin: 'Germany',
        genre: 'Thrash Metal',
        summary: '**Paradox** is a veteran German thrash metal band formed in Würzburg in 1986. Known for Product of Imagination.',
      });
      const step1 = store.get('artists/paradox');
      expect(step1._isStub).toBe(true);
      expect(step1.isAmbiguous).toBe(false);
      expect(step1.redirectTo).toBe('paradox-de');
      expect(step1.candidates[0].disambiguationSnippet).toBe(
        'Paradox is a veteran German thrash metal band formed in Würzburg in 1986.'
      );

      // 2. Second homonym (paradox-th) upgrades artists/paradox to Evolved Ambiguous Stub preserving both snippets
      await upsertBareRouterStub(fakeDb, 'paradox', 'paradox-th', {
        name: 'Paradox',
        origin: 'Bangkok, Thailand',
        genre: 'Alternative Rock',
        summary: 'Paradox is an iconic Thai alternative rock band known for surreal theatrical live shows.',
      });
      const step2 = store.get('artists/paradox');
      expect(step2._isStub).toBe(true);
      expect(step2.isAmbiguous).toBe(true);
      expect(step2.redirectTo).toBeNull();
      expect(step2.candidates).toHaveLength(2);
      expect(step2.candidates[0].id).toBe('paradox-de');
      expect(step2.candidates[0].disambiguationSnippet).toContain('German thrash metal');
      expect(step2.candidates[1].id).toBe('paradox-th');
      expect(step2.candidates[1].disambiguationSnippet).toContain('iconic Thai alternative rock band');

      // 3. Backfills missing disambiguationSnippet on an existing ambiguous candidate (klear-th case)
      store.set('artists/klear', {
        _isStub: true,
        isAmbiguous: true,
        redirectTo: null,
        candidates: [
          {
            id: 'klear-us',
            name: 'Klear',
            origin: 'USA',
            genre: 'Post-Grunge',
            disambiguationSnippet: 'American post-grunge band from Buffalo, New York.',
          },
          {
            id: 'klear-th',
            name: 'Klear',
            origin: 'Thailand',
            genre: 'Pop Rock',
          },
        ],
      });

      await upsertBareRouterStub(fakeDb, 'klear', 'klear-th', {
        name: 'Klear',
        origin: 'Bangkok, Thailand',
        genre: 'Pop Rock',
        summary: '**Klear** is a prominent Thai pop-rock band signed to Genie Records in Bangkok.',
      });

      const klearStub = store.get('artists/klear');
      expect(klearStub.isAmbiguous).toBe(true);
      expect(klearStub.candidates).toHaveLength(2);
      expect(klearStub.candidates[0].disambiguationSnippet).toBe('American post-grunge band from Buffalo, New York.');
      expect(klearStub.candidates[1].disambiguationSnippet).toBe(
        'Klear is a prominent Thai pop-rock band signed to Genie Records in Bangkok.'
      );
      expect(buildDisambiguationSnippet({ genre: 'Pop Rock', origin: 'Thailand' })).toBe('Pop Rock act from Thailand.');
    });
  });

  describe('7. V47.13 Canonical Band-Name Resolution (Leading "The " Restoration), Collision Guard & Router-Stub Keying', () => {
    it('(a) enforces official leading "The " restoration, non-"The " preservation, and erroneous "The " stripping in SEED_VALIDATION_SCHEMA and validateSeedOriginBackend prompt', async () => {
      const fs = await import('fs');
      const path = await import('path');
      const curatorSrc = fs.readFileSync(path.resolve(__dirname, '../src/services/curatorService.ts'), 'utf8');

      // Schema & Prompt Rule 1 locks:
      expect(curatorSrc).toContain('CANONICAL NAME, SPELLING & OFFICIAL ARTICLE NORMALIZATION (MANDATORY)');
      expect(curatorSrc).toContain('OFFICIAL LEADING "THE " RESTORATION');
      expect(curatorSrc).toContain('"Rocking Horse Winner" -> "The Rocking Horse Winner"');
      expect(curatorSrc).toContain('"Get Up Kids" -> "The Get Up Kids"');
      expect(curatorSrc).toContain('STRICT NON-"THE" PRESERVATION');
      expect(curatorSrc).toContain('"Pixies", "Ramones", "Talking Heads", "Deftones", "Fugazi", "Quicksand", "Snapcase"');
      expect(curatorSrc).toContain('"The Pixies" -> "Pixies"');
      expect(curatorSrc).toContain('"The Deftones" -> "Deftones"');
    });

    it('(b) multi-candidate "The X" vs. "X" or cross-country homonym collisions and case-only inputs ("void" -> "Void") avoid false correctedInput: true while colliding typos ("nrvana" -> "Nirvana") preserve correctedInput: true', () => {
      const enforcePreFlightCanonicalCorrection = (
        seed: string,
        validationResult: { isValid: boolean; hasCollision?: boolean; id: string; correctedInput: boolean }
      ) => {
        const isCaseInsensitiveMatch =
          String(seed).trim().toLowerCase() === String(validationResult.id || '').trim().toLowerCase();
        if (!validationResult.isValid || isCaseInsensitiveMatch) {
          validationResult.correctedInput = false;
        } else if (!validationResult.hasCollision && Boolean(String(validationResult.id || '').trim())) {
          validationResult.correctedInput = true;
        }
        return validationResult;
      };

      // 1. Single-artist dropped leading "The " -> sets correctedInput: true
      const singleRestored = enforcePreFlightCanonicalCorrection('Rocking Horse Winner', {
        isValid: true,
        hasCollision: false,
        id: 'The Rocking Horse Winner',
        correctedInput: false,
      });
      expect(singleRestored.correctedInput).toBe(true);

      // 2. Single-artist stripped erroneous leading "The " -> sets correctedInput: true
      const singleStripped = enforcePreFlightCanonicalCorrection('The Deftones', {
        isValid: true,
        hasCollision: false,
        id: 'Deftones',
        correctedInput: false,
      });
      expect(singleStripped.correctedInput).toBe(true);

      // 3. Multi-candidate homonym collision (e.g. "Darko" -> primary "Darko US" + collision "Darko" [UK]) -> does NOT force correctedInput: true
      const multiCollision = enforcePreFlightCanonicalCorrection('Darko', {
        isValid: true,
        hasCollision: true,
        id: 'Darko US',
        correctedInput: false,
      });
      expect(multiCollision.correctedInput).toBe(false);

      // 4. Case-only match ("void" -> "Void", "The hives" -> "The Hives") -> forces correctedInput: false even if Flash returned true
      const caseOnlyVoid = enforcePreFlightCanonicalCorrection('void', {
        isValid: true,
        hasCollision: false,
        id: 'Void',
        correctedInput: true,
      });
      expect(caseOnlyVoid.correctedInput).toBe(false);

      // 5. Genuine typo on a colliding band name ("nrvana" -> "Nirvana", hasCollision: true, Flash correctedInput: true) -> preserves correctedInput: true
      const collidingTypo = enforcePreFlightCanonicalCorrection('nrvana', {
        isValid: true,
        hasCollision: true,
        id: 'Nirvana',
        correctedInput: true,
      });
      expect(collidingTypo.correctedInput).toBe(true);
    });

    it('(c) V47.19 Read-Only Pre-Flight & Post-Confirmation Router-Stub Keying: validateSeedOriginCallable writes zero speculative stubs to /artists while post-confirmation upsertBareRouterStub keys strictly by canonicalBareNormId', async () => {
      const fs = await import('fs');
      const path = await import('path');
      const pipelineSrc = fs.readFileSync(path.resolve(__dirname, '../src/executeCurationPipeline.ts'), 'utf8');
      const preFlightCallableSlice = pipelineSrc.split('export const validateSeedOriginCallable')[1] || '';

      // validateSeedOriginCallable MUST NOT write speculative stubs to /artists before user confirmation in Box 4
      expect(preFlightCallableSlice).not.toContain('upsertBareRouterStub(');
      expect(preFlightCallableSlice).not.toContain('stubDocRef.set(');
      expect(preFlightCallableSlice).toContain('V47.19 Read-Only Pre-Flight Gateway');

      const store = new Map<string, any>();
      const fakeDb: any = {
        collection: (coll: string) => ({
          doc: (docId: string) => ({
            get: async () => ({
              exists: store.has(`${coll}/${docId}`),
              data: () => store.get(`${coll}/${docId}`),
            }),
            set: async (payload: any, opts?: { merge?: boolean }) => {
              const key = `${coll}/${docId}`;
              const prev = opts?.merge ? store.get(key) || {} : {};
              store.set(key, { ...prev, ...payload });
            },
          }),
        }),
      };

      const normalizeId = (s: string) =>
        s.trim().toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

      // Simulate post-confirmation stub minting for both typo ("the rocking horse winer") and dropped article ("Rocking Horse Winner")
      for (const rawSeed of ['the rocking horse winer', 'Rocking Horse Winner']) {
        const validationResult = {
          isValid: true,
          correctedInput: true,
          hasCollision: false,
          id: 'The Rocking Horse Winner',
          origin: 'USA',
          genre: 'Indie Rock',
          candidates: [
            {
              id: 'the-rocking-horse-winner-us',
              name: 'The Rocking Horse Winner',
              origin: 'USA',
              genre: 'Indie Rock',
              disambiguationSnippet: 'South Florida indie emo band on Equal Vision Records.',
            },
          ],
        };
        const isAmbiguous = Boolean(validationResult.hasCollision && validationResult.candidates.length > 1);
        const bareNormId = normalizeId(!isAmbiguous && validationResult.id ? validationResult.id : rawSeed);

        await upsertBareRouterStub(fakeDb, bareNormId, validationResult.candidates[0].id, {
          name: validationResult.candidates[0].name,
          origin: validationResult.candidates[0].origin,
          genre: validationResult.candidates[0].genre,
          disambiguationSnippet: validationResult.candidates[0].disambiguationSnippet,
          candidates: validationResult.candidates,
        });
      }

      // Canonical bare stub exists -> points strictly to the-rocking-horse-winner-us
      expect(store.has('artists/the-rocking-horse-winner')).toBe(true);
      expect(store.get('artists/the-rocking-horse-winner').redirectTo).toBe('the-rocking-horse-winner-us');

      // Zero typo or dropped-article stub pollution in /artists
      expect(store.has('artists/the-rocking-horse-winer')).toBe(false);
      expect(store.has('artists/rocking-horse-winner')).toBe(false);
    });

    it('(d) V47.18 / V49.2 Pillars A & B: enforces verifySeedInItunesCatalogBackend across BOTH Initial Pre-Flight and Escape Hatch with rejectedItunesArtistIds while locking seed identity downstream (0 redundant Flash calls)', async () => {
      const fs = await import('fs');
      const path = await import('path');
      const pipelineSrc = fs.readFileSync(path.resolve(__dirname, '../src/executeCurationPipeline.ts'), 'utf8');
      const workerSrc = fs.readFileSync(path.resolve(__dirname, '../src/processCurationJob.ts'), 'utf8');

      // 1. Front-door unified $0 iTunes Catalog Proof across BOTH Initial Pre-Flight & Escape Hatch
      expect(pipelineSrc).toContain('const isEscapeHatchQuery = Boolean(');
      expect(pipelineSrc).toContain('(typeof originHint === "string" && originHint.trim()) ||');
      expect(pipelineSrc).toContain('(typeof genreHint === "string" && genreHint.trim()) ||');
      expect(pipelineSrc).toContain('mode === "escape_hatch"');
      expect(pipelineSrc).toContain('verifySeedInItunesCatalogBackend(');
      expect(pipelineSrc).toContain('rejectedItunesArtistIds: isEscapeHatchQuery ? normalizedRejectedIds : []');
      expect(pipelineSrc).toContain('isEscapeHatch: isEscapeHatchQuery');

      // 2. Pillar B: Both resolveSceneTopologyBackend and processCurationJob lock pre-validated seed identity and bypass redundant Flash calls
      expect(pipelineSrc).toContain('const hasLockedPreFlightIdentity = Boolean(');
      expect(pipelineSrc).toContain('Bypassing redundant Flash re-validation.');
      expect(workerSrc).toContain('const hasLockedWorkerSeedIdentity = Boolean(');
      expect(workerSrc).toContain('Bypassing redundant Phase 2 Flash call.');
    });

    it('(e) V47.18 Pillar C (Gaps 1–3 & Step 5/6 Parity): cold non-seed peer re-keying ("murder-city-devils-us" -> "the-murder-city-devils-us", iTunes #3269301) updates idRewriteMap, finalGraph.nodes/links, sceneArtistSnippetsMap (deleting superseded origNorm), activeNodes, artistIds, and enforces artistId === stripCountrySlug(cacheKey)', () => {
      const normalizeId = (s: string) =>
        s.trim().toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

      // Simulate a scene anchored by "At the Drive-In" (#41990355, at-the-drive-in-us) where Gemini 3.1 Pro
      // emitted a cold peer node { id: "murder-city-devils-us", label: "Murder City Devils" } and Step 2
      // iTunes verified "The Murder City Devils" (#3269301).
      const finalGraph: any = {
        nodes: [
          { id: 'at-the-drive-in-us', label: 'At the Drive-In', type: 'artist', group: 1, isSeed: true },
          { id: 'murder-city-devils-us', label: 'Murder City Devils', type: 'artist', group: 1 },
          { id: 'sub-pop', label: 'Sub Pop', type: 'label', group: 2 },
        ],
        links: [
          { source: 'at-the-drive-in-us', target: 'murder-city-devils-us', value: 1, forwardContext: 'shared Pacific Northwest touring circuits with' },
          { source: 'murder-city-devils-us', target: 'sub-pop', value: 1, forwardContext: 'released seminal garage punk albums on' },
        ],
      };

      const recommendedEntities: any[] = [
        {
          id: 'at-the-drive-in-us',
          originalNodeId: 'at-the-drive-in-us',
          name: 'At the Drive-In',
          type: 'artist',
          origin: 'El Paso, Texas, USA',
          genre: 'Post-Hardcore',
        },
        {
          id: 'murder-city-devils-us',
          originalNodeId: 'murder-city-devils-us',
          name: 'Murder City Devils',
          type: 'artist',
          origin: 'Seattle, Washington, USA',
          genre: 'Garage Punk',
        },
      ];

      // Step 2 Cold Peer Re-Keying (!hadExistingCachedDoc && verifiedItunesArtistName === "The Murder City Devils")
      const coldPeer = recommendedEntities[1];
      const verifiedItunesArtistName = 'The Murder City Devils';
      coldPeer.name = verifiedItunesArtistName;
      const verifiedBareSlug = normalizeId(verifiedItunesArtistName);
      const currentIso = extractTrailingCountryIso(coldPeer.id);
      const currentBareSlug = stripCountrySlug(coldPeer.id, currentIso);
      expect(verifiedBareSlug).toBe('the-murder-city-devils');
      expect(currentBareSlug).toBe('murder-city-devils');
      coldPeer.id = canonicalizeArtistSlugWithOrigin(verifiedBareSlug, 'Seattle, Washington, USA');
      expect(coldPeer.id).toBe('the-murder-city-devils-us');

      const detailsCacheEntries: [string, any][] = [
        [
          'at-the-drive-in-us',
          {
            itunesArtistId: 41990355,
            details: { artist: 'At the Drive-In', origin: 'El Paso, Texas, USA', genre: 'Post-Hardcore' },
          },
        ],
        [
          coldPeer.id,
          {
            itunesArtistId: 3269301,
            details: { artist: 'The Murder City Devils', origin: 'Seattle, Washington, USA', genre: 'Garage Punk' },
          },
        ],
      ];

      // Step 3A: Scene Zine artistSnippets returns "The Murder City Devils" while finalGraph.nodes still has "murder-city-devils-us"
      const sceneArtistSnippetsMap: Record<string, string> = {};
      const zineSnippets = [
        { id: 'At the Drive-In', snippet: 'At the Drive-In detonated post-hardcore from El Paso.' },
        { id: 'The Murder City Devils', snippet: 'The Murder City Devils fused Spencer Moody vocals with Vox organ grit.' },
      ];
      for (const s of zineSnippets) {
        sceneArtistSnippetsMap[s.id] = s.snippet;
        sceneArtistSnippetsMap[normalizeId(s.id)] = s.snippet;
      }
      for (const n of finalGraph.nodes) {
        const nodeNorm = normalizeId(n.id);
        const nodeBare = stripCountrySlug(nodeNorm);
        const nodeBareNoThe = nodeBare.replace(/^the-/, '');
        const match = zineSnippets.find((s) => {
          const sNorm = normalizeId(s.id);
          const sBare = stripCountrySlug(sNorm);
          return sNorm === nodeNorm || sBare === nodeBare || sBare.replace(/^the-/, '') === nodeBareNoThe;
        });
        if (match) {
          n.narrativeSnippet = match.snippet;
          sceneArtistSnippetsMap[n.id] = match.snippet;
          sceneArtistSnippetsMap[nodeNorm] = match.snippet;
        }
      }
      expect(finalGraph.nodes[1].narrativeSnippet).toContain('The Murder City Devils');
      expect(sceneArtistSnippetsMap['murder-city-devils-us']).toBeDefined();

      // Gap 3: Build idRewriteMap registering recNorm, entryKeyNorm, entryBareNorm, origNorm, and origBare
      const idRewriteMap = new Map<string, string>();
      for (const entityObj of recommendedEntities) {
        const recNorm = normalizeId(entityObj.name);
        const recDetailsEntry = detailsCacheEntries.find(
          (entry) => entry[0] === entityObj.id || entry[0] === entityObj.originalNodeId || isEntitySeedMatch(recNorm, entry[0])
        )!;
        const entryKeyNorm = normalizeId(recDetailsEntry[0]);
        const entryTrailingIso = extractTrailingCountryIso(entryKeyNorm);
        const entryBareNorm = (entryTrailingIso ? stripCountrySlug(entryKeyNorm, entryTrailingIso) : stripCountrySlug(entryKeyNorm)) || recNorm;
        const finalCanonicalId = canonicalizeArtistSlugWithOrigin(entryBareNorm, recDetailsEntry[1]?.details?.origin);

        idRewriteMap.set(recNorm, finalCanonicalId);
        idRewriteMap.set(entryKeyNorm, finalCanonicalId);
        idRewriteMap.set(entryBareNorm, finalCanonicalId);
        if (entityObj.originalNodeId) {
          const origNorm = normalizeId(entityObj.originalNodeId);
          idRewriteMap.set(origNorm, finalCanonicalId);
          const origIso = extractTrailingCountryIso(origNorm);
          const origBare = origIso ? stripCountrySlug(origNorm, origIso) : stripCountrySlug(origNorm);
          if (origBare) idRewriteMap.set(origBare, finalCanonicalId);
        }
        entityObj.id = finalCanonicalId;
        recDetailsEntry[0] = finalCanonicalId;
      }

      expect(idRewriteMap.get('murder-city-devils-us')).toBe('the-murder-city-devils-us');
      expect(idRewriteMap.get('murder-city-devils')).toBe('the-murder-city-devils-us');
      expect(idRewriteMap.get('the-murder-city-devils')).toBe('the-murder-city-devils-us');

      // Apply idRewriteMap to finalGraph.nodes & prune superseded origNorm from sceneArtistSnippetsMap
      for (const node of finalGraph.nodes) {
        const prevRawNodeId = node.id;
        const normId = normalizeId(node.id);
        const baseNormId = stripCountrySlug(normId);
        if (idRewriteMap.has(normId)) {
          node.id = idRewriteMap.get(normId)!;
        } else if (idRewriteMap.has(baseNormId)) {
          node.id = idRewriteMap.get(baseNormId)!;
        }
        const rewrittenNormId = normalizeId(node.id);
        if (node.narrativeSnippet) {
          sceneArtistSnippetsMap[node.id] = node.narrativeSnippet;
          sceneArtistSnippetsMap[rewrittenNormId] = node.narrativeSnippet;
        }
        if (normId !== rewrittenNormId) {
          delete sceneArtistSnippetsMap[normId];
          if (prevRawNodeId !== node.id) {
            delete sceneArtistSnippetsMap[prevRawNodeId];
          }
        }
      }

      // Apply idRewriteMap to finalGraph.links
      for (const link of finalGraph.links) {
        if (idRewriteMap.has(link.source)) link.source = idRewriteMap.get(link.source)!;
        if (idRewriteMap.has(link.target)) link.target = idRewriteMap.get(link.target)!;
      }

      // Final Node Label Lock
      for (const node of finalGraph.nodes) {
        const entry = detailsCacheEntries.find((e) => e[0] === node.id);
        if (entry?.[1]?.details?.artist) {
          node.label = entry[1].details.artist;
        }
      }

      expect(finalGraph.nodes.map((n: any) => n.id)).toEqual([
        'at-the-drive-in-us',
        'the-murder-city-devils-us',
        'sub-pop',
      ]);
      expect(finalGraph.nodes[1].label).toBe('The Murder City Devils');
      expect(finalGraph.links[0].target).toBe('the-murder-city-devils-us');
      expect(finalGraph.links[1].source).toBe('the-murder-city-devils-us');

      // Superseded pre-rewrite key "murder-city-devils-us" is deleted from sceneArtistSnippetsMap while "the-murder-city-devils-us" is present
      expect(sceneArtistSnippetsMap['the-murder-city-devils-us']).toContain('The Murder City Devils');
      expect(sceneArtistSnippetsMap['murder-city-devils-us']).toBeUndefined();

      // Step 6 mathematical parity: canonicalBareIdForWrite === stripCountrySlug(cleanCanonicalId)
      const cleanCanonicalId = 'the-murder-city-devils-us';
      const canonicalTrailingIso = extractTrailingCountryIso(cleanCanonicalId);
      const canonicalBareIdForWrite = stripCountrySlug(cleanCanonicalId, canonicalTrailingIso);
      expect(canonicalBareIdForWrite).toBe('the-murder-city-devils');

      // And for an existing legacy doc ("murder-city-devils-us") whose display name was upgraded to "The Murder City Devils",
      // canonicalBareIdForWrite stays "murder-city-devils" (never writing a mismatched artistId or dual stub!)
      const legacyCanonicalId = 'murder-city-devils-us';
      const legacyTrailingIso = extractTrailingCountryIso(legacyCanonicalId);
      const legacyBareIdForWrite = stripCountrySlug(legacyCanonicalId, legacyTrailingIso);
      expect(legacyBareIdForWrite).toBe('murder-city-devils');
    });

    it('(f) V47.19 Localized Storefront Genre Normalization & &lang=en_us: resolves Swedish "Hårdrock" in Tier 1 on SE storefront for "The Hellacopters" (#8039597) while keeping EDM "ハードコア" blocked as bare "hardcore" (ID 1050)', async () => {
      // 1. Diacritic folding & localized genre alias table
      expect(normalizeGenreText('Hårdrock')).toBe('hard rock');
      expect(normalizeGenreText('Hardrock')).toBe('hard rock');
      expect(normalizeGenreText('Punkrock')).toBe('punk rock');
      expect(normalizeGenreText('Indierock')).toBe('indie rock');
      expect(normalizeGenreText('Alternativ')).toBe('alternative');
      expect(normalizeGenreText('Alternatif')).toBe('alternative');
      expect(normalizeGenreText('Música alternativa')).toBe('alternative');
      expect(normalizeGenreText('ロック')).toBe('rock');
      expect(normalizeGenreText('オルタナティブ')).toBe('alternative');

      // 2. EDM "Hardcore" (Apple Genre ID 1050) guard strictly preserved across localized storefronts
      expect(normalizeGenreText('ハードコア')).toBe('hardcore');
      expect(normalizeGenreText('하드코어')).toBe('hardcore');
      expect(isAppleElectronicHardcoreGenre('ハードコア')).toBe(true);
      expect(evaluateGenreMatch('ハードコア', 'Hardcore Punk', 'Japanese hardcore punk band.')).toBe(false);
      expect(isCatalogCorroboratedNonHostileGenre('ハードコア', 'Hardcore Punk')).toBe(false);

      // 3. Localized hostile genres remain strictly blocked
      expect(normalizeGenreText('Klassisk')).toBe('classical');
      expect(normalizeGenreText('クラシック')).toBe('classical');
      expect(isCatalogCorroboratedNonHostileGenre('Klassisk', 'Garage Rock')).toBe(false);
      expect(isCatalogCorroboratedNonHostileGenre('Barnmusik', 'Indie Rock')).toBe(false);

      // 4. End-to-end Tier 1 Hit on SE storefront for "The Hellacopters" (primaryGenreName: "Hårdrock", 0 Tier 2/3 escalations)
      expect(evaluateGenreMatch('Hårdrock', 'Garage Rock / Hard Rock', 'Swedish garage hard rock band.')).toBe(true);

      const fetchMock = vi.fn().mockImplementation(async (url: string) => {
        if (url.includes('entity=musicArtist') && url.includes('country=SE')) {
          return {
            ok: true,
            json: async () => ({
              results: [
                {
                  artistId: 8039597,
                  artistName: 'The Hellacopters',
                  primaryGenreName: 'Hårdrock',
                },
              ],
            }),
          };
        }
        if (url.includes('lookup?id=8039597') && url.includes('country=SE')) {
          return {
            ok: true,
            json: async () => ({
              results: [
                { wrapperType: 'artist', artistId: 8039597, artistName: 'The Hellacopters' },
                {
                  wrapperType: 'collection',
                  collectionType: 'Album',
                  artistId: 8039597,
                  artistName: 'The Hellacopters',
                  collectionName: 'By the Grace of God',
                  primaryGenreName: 'Hårdrock',
                  releaseDate: '2002-09-16T07:00:00Z',
                  trackCount: 13,
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music124/hellacopters/100x100bb.jpg',
                },
              ],
            }),
          };
        }
        return { ok: true, json: async () => ({ results: [] }) };
      });
      global.fetch = fetchMock as any;

      const res = await scrapeImageUrlBackend(
        'The Hellacopters',
        'artist',
        'Garage Rock / Hard Rock',
        'The Hellacopters are a Swedish garage rock and hard rock band formed in Stockholm in 1994.',
        'Stockholm, Sweden',
        [{ albumName: 'By the Grace of God', releaseYear: '2002' }],
        'se',
        '1994'
      );

      expect(res.itunesArtistId).toBe(8039597);
      expect(res.verifiedArtistName).toBe('The Hellacopters');
      expect(res.imageUrl).toContain('600x600bb.jpg');
      // Only 2 network calls (1 artist search + 1 album lookup in Tier 1 on SE storefront, with &country=SE&lang=en_us)
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(fetchMock.mock.calls[0][0]).toContain('&country=SE&lang=en_us');
      expect(fetchMock.mock.calls[1][0]).toContain('&country=SE&lang=en_us');
    });

    it('prevents artist vs label substring collapse (evolution vs dj-force-the-evolution-gb) in isEntitySeedMatch and compactDetailsCacheToCanonical', () => {
      // 1. Substring collapse must never happen between distinct artist and label slugs
      expect(isEntitySeedMatch('evolution', 'dj-force-the-evolution')).toBe(false);
      expect(isEntitySeedMatch('evolution', 'dj-force-the-evolution-gb')).toBe(false);
      expect(isEntitySeedMatch('evolution-gb', 'dj-force-the-evolution-gb')).toBe(false);

      // Exact, country-suffix, and leading-"The" equivalence remains intact
      expect(isEntitySeedMatch('evolution', 'evolution-gb')).toBe(true);
      expect(isEntitySeedMatch('the-evolution', 'evolution-gb')).toBe(true);
      expect(isEntitySeedMatch('slipmatt', 'slipmatt-gb')).toBe(true);

      // 2. compactDetailsCacheToCanonical partitions artist and label keys cleanly
      const graphNodes = [
        { id: 'scene-1::dj-force-the-evolution-gb', type: 'artist', label: 'DJ Force & The Evolution' },
        { id: 'scene-1::evolution', type: 'label', label: 'Evolution' },
      ];
      const artistProfile = {
        summary: 'DJ Force & The Evolution was a UK hardcore duo.',
        imageUrl: 'not-found',
        discography: [{ albumName: 'Fall Down On Me', releaseYear: '1993' }],
        details: { artist: 'DJ Force & The Evolution', genre: 'Happy Hardcore', origin: 'UK', founded: '1992' },
        sonicDna: { aggression: 7, atmosphere: 6, melody: 8, experimentation: 5, electronic: 10, drive: 9 },
      };
      const labelProfile = {
        summary: 'Evolution Records was a Scottish happy hardcore imprint.',
        imageUrl: null,
        discography: [{ albumName: 'High On Life', releaseYear: '1994' }],
        details: { genre: 'Happy Hardcore', style: 'Bouncy Techno', origin: 'UK', founded: '1993' },
      };

      const compacted = compactDetailsCacheToCanonical(
        [
          ['dj-force-the-evolution-gb', artistProfile],
          ['evolution', labelProfile],
        ],
        graphNodes
      );

      const map = new Map(compacted);
      expect(map.get('dj-force-the-evolution-gb')?.details?.artist).toBe('DJ Force & The Evolution');
      expect(map.get('dj-force-the-evolution-gb')?.sonicDna).toBeDefined();
      expect(map.get('evolution')?.imageUrl).toBeNull();
      expect(map.get('evolution')?.details?.style).toBe('Bouncy Techno');
    });

    it('strips strictly temporal parenthetical modern-border glosses in resolveSingleOriginSegmentToIso with bare-city fallback and zero stateful /g leak', () => {
      // "Pressburg, Austria (now Bratislava, Slovakia)" -> strips gloss -> resolves to Austria ('at'), rejecting Slovakia ('sk')
      for (let run = 0; run < 3; run++) {
        expect(extractCountrySlug('Pressburg, Austria (now Bratislava, Slovakia)')).toBe('at');
        expect(doesOriginMatchExpectedIso('Pressburg, Austria (now Bratislava, Slovakia)', 'johann-nepomuk-hummel-at')).toBe(true);
        expect(doesOriginMatchExpectedIso('Pressburg, Austria (now Bratislava, Slovakia)', 'sk')).toBe(false);
      }

      // Bare historical city whose only recognizable country lives inside the gloss falls back safely to raw segment ('sk')
      expect(extractCountrySlug('Pressburg (now Bratislava, Slovakia)')).toBe('sk');
      expect(extractCountrySlug('Breslau, Silesia (today Wroclaw, Poland)')).toBe('pl');

      // Modern homonyms & parenthetical country origins remain 100% strict and unchanged
      expect(extractCountrySlug('London, UK')).toBe('gb');
      expect(extractCountrySlug('London, Ontario, Canada')).toBe('ca');
      expect(doesOriginMatchExpectedIso('London, Ontario, Canada', 'gb')).toBe(false);
      expect(extractCountrySlug('Bangkok (Thailand)')).toBe('th');
      expect(extractCountrySlug('Toronto, Canada (formerly London, UK)')).toBe('ca');
      expect(doesOriginMatchExpectedIso('Toronto, Canada (formerly London, UK)', 'gb')).toBe(false);
    });
  });

  describe('12. Strict Zero-Search $0 Front-Door Bouncer & Zero Tier 1 Pollution (V49.2)', () => {
    it('1. Escape Hatch Storefront Trap: rejects Afraid To Die (UK) when the only iTunes hit on country=GB is the rejected US artistId', async () => {
      const fetchMock = vi.spyOn(global, 'fetch' as any).mockImplementation(async (url: string) => {
        if (url.includes('entity=musicArtist')) {
          return {
            ok: true,
            json: async () => ({
              resultCount: 1,
              results: [
                {
                  wrapperType: 'artist',
                  artistId: 9001001,
                  artistName: 'Afraid To Die',
                  primaryGenreName: 'Punk',
                },
              ],
            }),
          } as any;
        }
        return {
          ok: true,
          json: async () => ({ resultCount: 0, results: [] }),
        } as any;
      });

      try {
        const res = await verifySeedInItunesCatalogBackend({
          artistName: 'Afraid To Die',
          genre: 'Hardcore Punk',
          origin: 'London, UK',
          foundedYear: '2025',
          knownReleases: [{ title: 'Hell Is a Place in My Mind', year: '2026' }],
          isEscapeHatch: true,
          rejectedItunesArtistIds: [9001001],
        });

        expect(res.verified).toBe(false);
        expect(res.itunesArtistId).toBeNull();
        expect(res.reason).toBe('no_catalog_match');
      } finally {
        fetchMock.mockRestore();
      }
    });

    it('2. Escape Hatch Real Homonym Rescue: Darko (UK) passes on a distinct non-rejected artistId corroborating Bonsai Mammoth', async () => {
      const fetchMock = vi.spyOn(global, 'fetch' as any).mockImplementation(async (url: string) => {
        if (url.includes('entity=musicArtist')) {
          return {
            ok: true,
            json: async () => ({
              resultCount: 2,
              results: [
                {
                  wrapperType: 'artist',
                  artistId: 1500001,
                  artistName: 'Darko',
                  primaryGenreName: 'Metal',
                },
                {
                  wrapperType: 'artist',
                  artistId: 2500002,
                  artistName: 'Darko',
                  primaryGenreName: 'Punk',
                },
              ],
            }),
          } as any;
        }
        if (url.includes('lookup?id=2500002') && url.includes('entity=album')) {
          return {
            ok: true,
            json: async () => ({
              resultCount: 1,
              results: [
                {
                  wrapperType: 'collection',
                  collectionId: 777001,
                  artistId: 2500002,
                  artistName: 'Darko',
                  collectionName: 'Bonsai Mammoth',
                  primaryGenreName: 'Punk',
                  releaseDate: '2017-02-03T08:00:00Z',
                  trackCount: 10,
                },
              ],
            }),
          } as any;
        }
        return {
          ok: true,
          json: async () => ({ resultCount: 0, results: [] }),
        } as any;
      });

      try {
        const res = await verifySeedInItunesCatalogBackend({
          artistName: 'Darko',
          genre: 'Skate Punk',
          origin: 'Guildford, UK',
          foundedYear: '2011',
          knownReleases: [{ title: 'Bonsai Mammoth', year: '2017' }],
          isEscapeHatch: true,
          rejectedItunesArtistIds: [1500001],
        });

        expect(res.verified).toBe(true);
        expect(res.itunesArtistId).toBe(2500002);
        expect(res.matchedReleases).toContain('Bonsai Mammoth');
      } finally {
        fetchMock.mockRestore();
      }
    });

    it('3. Reissue / Remaster Year Tolerance: 1980s album stamped with 2014 iTunes reissue releaseDate passes Step 2 lookup', async () => {
      const fetchMock = vi.spyOn(global, 'fetch' as any).mockImplementation(async (url: string) => {
        if (url.includes('entity=musicArtist')) {
          return {
            ok: true,
            json: async () => ({
              resultCount: 1,
              results: [
                {
                  wrapperType: 'artist',
                  artistId: 333003,
                  artistName: 'Rites of Spring',
                  primaryGenreName: 'Alternative',
                },
              ],
            }),
          } as any;
        }
        if (url.includes('lookup?id=333003') && url.includes('entity=album')) {
          return {
            ok: true,
            json: async () => ({
              resultCount: 1,
              results: [
                {
                  wrapperType: 'collection',
                  collectionId: 888001,
                  artistId: 333003,
                  artistName: 'Rites of Spring',
                  collectionName: 'End on End',
                  primaryGenreName: 'Rock',
                  releaseDate: '2014-06-01T08:00:00Z',
                  trackCount: 17,
                },
              ],
            }),
          } as any;
        }
        return { ok: true, json: async () => ({ resultCount: 0, results: [] }) } as any;
      });

      try {
        const res = await verifySeedInItunesCatalogBackend({
          artistName: 'Rites of Spring',
          genre: 'Emo / Post-Hardcore',
          origin: 'Washington, D.C., USA',
          foundedYear: '1984',
          knownReleases: [{ title: 'End on End', year: '1985' }],
          isEscapeHatch: true,
        });

        expect(res.verified).toBe(true);
        expect(res.itunesArtistId).toBe(333003);
        expect(res.matchedReleases).toContain('End on End');
      } finally {
        fetchMock.mockRestore();
      }
    });

    it('4. Self-Titled-Only Real Band vs Generic Placeholders: Embrace (1987) passes +/-1 year check while generic Demo 2015 / EP / Promo are rejected', async () => {
      expect(isGenericPlaceholderRelease('Demo 2015')).toBe(true);
      expect(isGenericPlaceholderRelease('EP')).toBe(true);
      expect(isGenericPlaceholderRelease('Promo')).toBe(true);
      expect(isGenericPlaceholderRelease('Live')).toBe(true);
      expect(isGenericPlaceholderRelease('Embrace')).toBe(false);

      const fetchMock = vi.spyOn(global, 'fetch' as any).mockImplementation(async (url: string) => {
        if (url.includes('entity=musicArtist')) {
          return {
            ok: true,
            json: async () => ({
              resultCount: 1,
              results: [
                {
                  wrapperType: 'artist',
                  artistId: 444004,
                  artistName: 'Embrace',
                  primaryGenreName: 'Alternative',
                },
              ],
            }),
          } as any;
        }
        if (url.includes('lookup?id=444004') && url.includes('entity=album')) {
          return {
            ok: true,
            json: async () => ({
              resultCount: 1,
              results: [
                {
                  wrapperType: 'collection',
                  collectionId: 999001,
                  artistId: 444004,
                  artistName: 'Embrace',
                  collectionName: 'Embrace',
                  primaryGenreName: 'Alternative',
                  releaseDate: '1987-01-01T08:00:00Z',
                  trackCount: 11,
                },
              ],
            }),
          } as any;
        }
        return { ok: true, json: async () => ({ resultCount: 0, results: [] }) } as any;
      });

      try {
        const res = await verifySeedInItunesCatalogBackend({
          artistName: 'Embrace',
          genre: 'Post-Hardcore',
          origin: 'Washington, D.C., USA',
          foundedYear: '1985',
          knownReleases: [{ title: 'Embrace', year: '1987' }],
          isEscapeHatch: true,
          rejectedItunesArtistIds: [111001],
        });

        expect(res.verified).toBe(true);
        expect(res.itunesArtistId).toBe(444004);
      } finally {
        fetchMock.mockRestore();
      }
    });

    it('5. Initial Pre-Flight 0-hit fake band (not-found) vs transient HTTP 429 outage (unavailable)', async () => {
      const fs = await import('fs');
      const path = await import('path');
      const pipelineSrc = fs.readFileSync(path.resolve(__dirname, '../src/executeCurationPipeline.ts'), 'utf8');

      // Fake band -> clean 0-hit response
      const emptyFetch = vi.spyOn(global, 'fetch' as any).mockResolvedValue({
        ok: true,
        json: async () => ({ resultCount: 0, results: [] }),
      } as any);

      try {
        const missRes = await verifySeedInItunesCatalogBackend({
          artistName: 'Xyzzyspoons Phantom Band',
          genre: 'Post-Punk',
          origin: 'UK',
          foundedYear: '2024',
          knownReleases: [],
          isEscapeHatch: false,
        });
        expect(missRes.verified).toBe(false);
        expect(missRes.itunesUnavailable).toBeUndefined();
        expect(missRes.reason).toBe('no_catalog_match');
      } finally {
        emptyFetch.mockRestore();
      }

      // HTTP 429 outage -> distinguishes itunesUnavailable: true
      const outageFetch = vi.spyOn(global, 'fetch' as any).mockResolvedValue({
        ok: false,
        status: 429,
      } as any);

      try {
        const outageRes = await verifySeedInItunesCatalogBackend({
          artistName: 'Fugazi',
          genre: 'Post-Hardcore',
          origin: 'USA',
          foundedYear: '1987',
          knownReleases: [{ title: 'Repeater', year: '1990' }],
          isEscapeHatch: false,
        });
        expect(outageRes.verified).toBe(false);
        expect(outageRes.itunesUnavailable).toBe(true);
        expect(outageRes.reason).toBe('itunes_unavailable');
      } finally {
        outageFetch.mockRestore();
      }

      // V49.12: Mid-flow lookup outage (entity=musicArtist 200 OK, lookup?entity=album 429) -> itunesUnavailable: true
      const midFlowFetch = vi.spyOn(global, 'fetch' as any).mockImplementation(async (url: string) => {
        if (String(url).includes('entity=musicArtist')) {
          return {
            ok: true,
            json: async () => ({
              resultCount: 1,
              results: [{ artistId: 12345, artistName: 'Fugazi', primaryGenreName: 'Alternative' }],
            }),
          } as any;
        }
        return { ok: false, status: 429 } as any;
      });

      try {
        const midFlowRes = await verifySeedInItunesCatalogBackend({
          artistName: 'Fugazi',
          genre: 'Post-Hardcore',
          origin: 'USA',
          foundedYear: '1987',
          knownReleases: [{ title: 'Repeater', year: '1990' }],
          isEscapeHatch: false,
        });
        expect(midFlowRes.verified).toBe(false);
        expect(midFlowRes.itunesUnavailable).toBe(true);
        expect(midFlowRes.reason).toBe('itunes_unavailable');
      } finally {
        midFlowFetch.mockRestore();
      }

      expect(pipelineSrc).toContain('if (proof.itunesUnavailable)');
      expect(pipelineSrc).toContain('throw new HttpsError("unavailable"');
      expect(pipelineSrc).toContain('throw new HttpsError("not-found", buildNotFoundMessage())');
    });

    it('6. Pre-Recording Classical Exemption (< 1920): Beethoven passes front-door proof and isCatalogVerifiedArtist without itunesArtistId', async () => {
      const fetchMock = vi.spyOn(global, 'fetch' as any).mockResolvedValue({
        ok: true,
        json: async () => ({
          resultCount: 1,
          results: [
            {
              wrapperType: 'collection',
              collectionId: 555005,
              artistName: 'Ludwig van Beethoven & Berliner Philharmoniker',
              collectionName: 'Beethoven: Symphony No. 9 in D Minor',
              primaryGenreName: 'Classical',
              artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music124/v4/beethoven/100x100bb.jpg',
              trackCount: 4,
            },
          ],
        }),
      } as any);

      try {
        const proof = await verifySeedInItunesCatalogBackend({
          artistName: 'Ludwig van Beethoven',
          genre: 'Classical',
          origin: 'Bonn, Germany',
          foundedYear: '1770',
          knownReleases: [{ title: 'Symphony No. 9', year: '1824' }],
          isEscapeHatch: true,
        });
        expect(proof.verified).toBe(true);
        expect(proof.itunesArtistId).toBeNull();
      } finally {
        fetchMock.mockRestore();
      }

      expect(
        isCatalogVerifiedArtist({
          imageUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music124/v4/beethoven/600x600bb.jpg',
          itunesArtistId: null,
          details: { genre: 'Classical', founded: '1770', style: 'Symphonic', origin: 'Germany' },
        })
      ).toBe(true);
    });

    it('7. Zero Premature Router Stubs: executeCurationPipeline.ts and processCurationJob.ts Phase 1/2 contain 0 upsertBareRouterStub calls (Step 6 only)', async () => {
      const fs = await import('fs');
      const path = await import('path');
      const pipelineSrc = fs.readFileSync(path.resolve(__dirname, '../src/executeCurationPipeline.ts'), 'utf8');
      const workerSrc = fs.readFileSync(path.resolve(__dirname, '../src/processCurationJob.ts'), 'utf8');

      expect(pipelineSrc).not.toContain('upsertBareRouterStub');

      const step6Marker = workerSrc.indexOf('for (const entityObj of recommendedEntities)');
      expect(step6Marker).toBeGreaterThan(-1);
      const beforeStep6 = workerSrc.slice(0, step6Marker);
      const fromStep6 = workerSrc.slice(step6Marker);

      expect(beforeStep6).not.toContain('upsertBareRouterStub(');
      expect(fromStep6).toContain('upsertBareRouterStub(');
    });

    it('8. UNVERIFIED_SEED_ENTITY Abort, Step 5 Post-Verification Guard & Zero-Em-Dash Error Translation', async () => {
      const fs = await import('fs');
      const path = await import('path');
      const workerSrc = fs.readFileSync(path.resolve(__dirname, '../src/processCurationJob.ts'), 'utf8');

      expect(workerSrc).toContain('UNVERIFIED_SEED_ENTITY:');
      expect(workerSrc).toContain('!isCatalogVerifiedArtist(seedDetails)');
      expect(workerSrc).toContain('let seedPassesWriteGate = Boolean(');
      const step5Start = workerSrc.indexOf('Step 5: Root Breakdown Write-Back');
      const step6Start = workerSrc.indexOf('for (const entityObj of recommendedEntities)');
      const step5Slice = workerSrc.slice(step5Start, step6Start);
      expect(step5Slice).not.toContain('transaction.set(rawSeedDocRef');

      const translated = translateError(new Error('UNVERIFIED_SEED_ENTITY: Afraid To Die could not be verified.'));
      expect(translated.userFriendlyMessage).toContain("Try another root artist and we'll map something sharp.");
      expect(translated.userFriendlyMessage).not.toContain('\u2014');
    });

    it('9. Tier 1 Write Gate vs Legacy Read Gate: requireVerifiedCatalog blocks not-found / itunesArtistId: null while legacy Read Gate stays backward-compatible and downgrades degraded docs', async () => {
      const fs = await import('fs');
      const path = await import('path');
      const workerSrc = fs.readFileSync(path.resolve(__dirname, '../src/processCurationJob.ts'), 'utf8');
      const healerSrc = fs.readFileSync(path.resolve(__dirname, '../src/healOrphanedAsset.ts'), 'utf8');

      const unverifiedNotFoundDoc = {
        summary: 'Unverified band with enough summary text to satisfy minimum length constraints cleanly.',
        recommendationReason: 'Essential underground peer from the scene archives.',
        imageUrl: 'not-found',
        itunesArtistId: null,
        itunesScrapeVersion: 4,
        discography: [],
        members: ['Alex (Vocals)'],
        memberSlugs: ['alex'],
        producers: [],
        producerSlugs: [],
        notableArtists: ['The Flex', 'Chubby and the Gang'],
        sonicDna: { aggression: 8, atmosphere: 3, melody: 4, experimentation: 2, electronic: 1, drive: 9 },
        details: { artist: 'Phantom Act', genre: 'Hardcore Punk', style: 'D-Beat', origin: 'UK', founded: '2025' },
      };

      expect(isCatalogVerifiedArtist(unverifiedNotFoundDoc)).toBe(false);
      // Default Read Gate preserves legacy compatibility
      expect(isFullyQualifiedEntityProfile(unverifiedNotFoundDoc, false, 'gb')).toBe(true);
      // Tier 1 Write Gate strictly blocks unverified entities
      expect(isFullyQualifiedEntityProfile(unverifiedNotFoundDoc, false, 'gb', { requireVerifiedCatalog: true })).toBe(false);

      // Explicit dataIntegrityStatus degraded / unverified / failed -> downgraded to STUB
      const degradedQual = qualifyCacheEntry(
        {
          ...unverifiedNotFoundDoc,
          dataIntegrityStatus: 'degraded',
          synthesisRationale: 'A detailed synthesis rationale exceeding fifty characters for testing topology qualification.',
          graphData: {
            nodes: [{ id: 'phantom-act-gb', type: 'artist', label: 'Phantom Act' }],
            links: [{ source: 'phantom-act-gb', target: 'uk' }],
          },
        },
        'phantom-act-gb'
      );
      expect(degradedQual.verdict).toBe('STUB');
      expect(degradedQual.isStructurallyUsable).toBe(false);
      expect(degradedQual.isFullyQualified).toBe(false);

      expect(workerSrc).toContain('requireVerifiedCatalog: true');
      expect(healerSrc).toContain('isCatalogVerifiedArtist(synthesizedDetails)');
      expect(healerSrc).toContain('persistedToTier1: shouldPersistToTier1');
    });

    it('10. Option P2 Pre-Step-3 Peer Pruning & Box 4 Copy: prunes unverified Tier 4 peers pre-Step-3, tracks transient failures, keeps Step 6 Tier 1 quarantine, and enforces tightened Box 4 copy', async () => {
      const fs = await import('fs');
      const path = await import('path');
      const workerSrc = fs.readFileSync(path.resolve(__dirname, '../src/processCurationJob.ts'), 'utf8');
      const pipelineSrc = fs.readFileSync(path.resolve(__dirname, '../src/executeCurationPipeline.ts'), 'utf8');
      const healerSrc = fs.readFileSync(path.resolve(__dirname, '../src/healOrphanedAsset.ts'), 'utf8');

      const { getArtistScrapeCapOptions } = await import('../src/services/curatorService');

      // Option P2 source invariants + Fail-Closed Gate
      expect(workerSrc).toContain('pruneUnverifiedPeerArtistsFromGraph(');
      expect(workerSrc).toContain('evaluatePostHydrationFailClosedGate(');
      expect(workerSrc).toContain('...getArtistScrapeCapOptions(isSeedEntity)');
      expect(workerSrc).toContain('[High Peer Prune Alert]');
      expect(getArtistScrapeCapOptions(false)).toEqual({ maxCallsPerArtist: 9, perArtistMaxElapsedMs: 90_000 });
      expect(getArtistScrapeCapOptions(true)).toEqual({ maxCallsPerArtist: 12, perArtistMaxElapsedMs: 120_000 });
      expect(workerSrc).toContain('isTransientScrapeFailure');
      expect(workerSrc).toContain('!isSeedEntity && !isJobWideTimeoutOrRateLimit');
      expect(workerSrc).toContain('const preservedDiscography = (isSeedEntity || isJobWideTimeoutOrRateLimit)');
      expect(workerSrc).toContain('details.discography = preservedDiscography;');
      expect(healerSrc).toContain('synthesizedDetails.discography = isTransientPacerAbort');
      expect(healerSrc).toContain(': [];');

      // Step 6 Tier 1 quarantine remains intact as defense-in-depth
      expect(workerSrc).toContain('if (!isLabel && !recDetails?._isReadOnly && !isCatalogVerifiedArtist(recDetails))');

      // Box 4 tightened zero-em-dash copy in validateSeedOriginCallable
      expect(pipelineSrc).toContain('Zcene only maps artists with an established catalog.');
      expect(pipelineSrc).toContain("Still couldn't verify");
    });

    it('11. Option P2 Runtime Pruner & Fail-Closed Gate: excises all unverified peers (including timed-out) + dangling links + orphaned metadata/labels, and aborts cleanly with CATALOG_VERIFICATION_TIMEOUT or INSUFFICIENT_VERIFIED_SCENE_PEERS', async () => {
      const { evaluatePostHydrationFailClosedGate } = await import('../src/processCurationJob');
      const { translateError } = await import('../../services/errorTranslationLayer');
      const appleArt = 'https://is1-ssl.mzstatic.com/image/thumb/Music124/v4/11/22/33/600x600bb.jpg';
      const makeVerifiedArtist = (name: string, origin: string, itunesId: number | null, genre = 'Post-Hardcore', founded = '1990') => ({
        summary: `${name} is an established artist documented in the scene catalog.`,
        recommendationReason: 'Key foundational artist in the local scene lineage.',
        imageUrl: appleArt,
        itunesArtistId: itunesId,
        itunesScrapeVersion: 4,
        discography: [{ albumName: 'Record One', releaseYear: founded }],
        members: ['Member One (Vocals)'],
        notableArtists: ['Peer Act A', 'Peer Act B'],
        sonicDna: { aggression: 7, atmosphere: 6, melody: 5, experimentation: 5, electronic: 2, drive: 8 },
        details: { artist: name, origin, genre, style: 'Raw', founded },
      });
      const makeUnverifiedArtist = (name: string, origin: string) => ({
        summary: `${name} could not be confirmed in the digital music catalog.`,
        recommendationReason: 'Unverified peer candidate.',
        imageUrl: 'not-found',
        itunesArtistId: null,
        itunesScrapeVersion: 4,
        discography: [],
        members: [],
        notableArtists: ['Seed Artist'],
        sonicDna: { aggression: 7, atmosphere: 5, melody: 5, experimentation: 4, electronic: 1, drive: 7 },
        details: { artist: name, origin, genre: 'Hardcore Punk', style: 'Raw', founded: '2025' },
      });

      const resolvedSeedNormMap = new Map<string, string>([['fugazi', 'fugazi-us']]);

      // Case A-E: Mixed verified, <1920 classical, transient failure, legacy _isReadOnly CDN doc, cached & cold Tier 4 misses, string + {id} links, shared vs orphaned metadata/labels
      const sharedLabelEntry: [string, any] = ['dischord', { summary: 'Washington DC independent punk imprint founded in 1980.', imageUrl: null, recommendationReason: 'Iconic regional DIY label.', details: { genre: 'Hardcore Punk', origin: 'USA', founded: '1980' }, discography: [] }];
      const orphanLabelEntry: [string, any] = ['phantom-tapes', { summary: 'Small fictional cassette label tied only to unverified band.', imageUrl: null, recommendationReason: 'Only signed the pruned peer.', details: { genre: 'Hardcore Punk', origin: 'UK', founded: '2025' }, discography: [] }];

      const transientEntry: [string, any] = ['transient-act-us', makeUnverifiedArtist('Transient Act', 'USA')];
      const hydratedPhantomEntry: [string, any] = ['phantom-peer-gb', makeUnverifiedArtist('Phantom Peer', 'UK')];
      const cachedUnverifiedEntry: [string, any] = ['cached-unverified-gb', makeUnverifiedArtist('Cached Unverified', 'UK')];
      const classicalPeerEntry: [string, any] = ['beethoven-de', makeVerifiedArtist('Ludwig van Beethoven', 'Germany', null, 'Classical', '1770')];
      const legacyVerifiedEntry: [string, any] = [
        'legacy-verified-us',
        { ...makeVerifiedArtist('Legacy Verified', 'USA', null, 'Punk', '1993'), _isReadOnly: true },
      ];

      const detailsCacheEntries: [string, any][] = [
        ['fugazi-us', makeVerifiedArtist('Fugazi', 'USA', 501)],
        classicalPeerEntry,
        transientEntry,
        legacyVerifiedEntry,
        hydratedPhantomEntry,
        cachedUnverifiedEntry,
        sharedLabelEntry,
        orphanLabelEntry,
      ];

      // Note: cached-unverified-gb & shared/classical/legacy came from Step 0 / cache and are absent from stagedEntries,
      // proving Option P2 inspects detailsCacheEntries + transientScrapeFailureIds directly for cached & cold peers alike.
      const stagedEntries: Array<{ isLabel: boolean; pair: [string, any]; isTransientScrapeFailure?: boolean }> = [
        { isLabel: false, pair: detailsCacheEntries[0] },
        { isLabel: false, pair: transientEntry, isTransientScrapeFailure: true },
        { isLabel: false, pair: hydratedPhantomEntry },
        { isLabel: true, pair: sharedLabelEntry },
        { isLabel: true, pair: orphanLabelEntry },
      ];

      const recommendedEntities = [
        { id: 'fugazi-us', originalNodeId: 'fugazi-us', name: 'Fugazi', type: 'artist' },
        { id: 'beethoven-de', originalNodeId: 'beethoven-de', name: 'Ludwig van Beethoven', type: 'artist' },
        { id: 'transient-act-us', originalNodeId: 'transient-act-us', name: 'Transient Act', type: 'artist' },
        { id: 'legacy-verified-us', originalNodeId: 'legacy-verified-us', name: 'Legacy Verified', type: 'artist' },
        { id: 'phantom-peer-gb', originalNodeId: 'phantom-peer-gb', name: 'Phantom Peer', type: 'artist' },
        { id: 'cached-unverified-gb', originalNodeId: 'cached-unverified-gb', name: 'Cached Unverified', type: 'artist' },
        { id: 'dischord', originalNodeId: 'dischord', name: 'Dischord', type: 'label' },
        { id: 'phantom-tapes', originalNodeId: 'phantom-tapes', name: 'Phantom Tapes', type: 'label' },
      ];

      const finalGraph: any = {
        nodes: [
          { id: 'fugazi-us', type: 'artist', label: 'Fugazi' },
          { id: 'beethoven-de', type: 'artist', label: 'Ludwig van Beethoven' },
          { id: 'transient-act-us', type: 'artist', label: 'Transient Act' },
          { id: 'legacy-verified-us', type: 'artist', label: 'Legacy Verified' },
          { id: 'phantom-peer-gb', type: 'artist', label: 'Phantom Peer' },
          { id: 'cached-unverified-gb', type: 'artist', label: 'Cached Unverified' },
          { id: 'dischord', type: 'label', label: 'Dischord' },
          { id: 'phantom-tapes', type: 'label', label: 'Phantom Tapes' },
          { id: 'orphan-genre', type: 'genre', label: 'Orphan Microgenre' },
          { id: 'uk', type: 'country', label: 'United Kingdom' },
          { id: '2025', type: 'founded', label: '2025' },
          { id: 'usa', type: 'country', label: 'United States' },
        ],
        links: [
          { source: 'fugazi-us', target: 'dischord' },
          { source: { id: 'fugazi-us' }, target: { id: 'usa' } },
          { source: 'fugazi-us', target: 'beethoven-de' },
          { source: 'fugazi-us', target: 'transient-act-us' },
          { source: 'fugazi-us', target: 'legacy-verified-us' },
          // Both string and object link endpoints touching pruned peers
          { source: 'fugazi-us', target: 'phantom-peer-gb' },
          { source: { id: 'phantom-peer-gb' }, target: { id: 'phantom-tapes' } },
          { source: 'phantom-peer-gb', target: 'orphan-genre' },
          { source: 'phantom-peer-gb', target: 'uk' },
          { source: 'cached-unverified-gb', target: '2025' },
          { source: 'cached-unverified-gb', target: 'dischord' },
        ],
      };

      const res = pruneUnverifiedPeerArtistsFromGraph({
        finalGraph,
        detailsCacheEntries,
        stagedEntries,
        recommendedEntities,
        seedNorms: ['fugazi'],
        resolvedSeedNormMap,
      });

      expect(res.floorCapped).toBe(false);
      expect(res.prunedPeerIds).toEqual(['transient-act-us', 'phantom-peer-gb', 'cached-unverified-gb']);
      expect(res.prunedOrphanIds).toEqual(['phantom-tapes', 'orphan-genre', 'uk', '2025']);
      expect(res.survivingVerifiedArtistCount).toBe(3);
      expect(res.unverifiedRemainingArtistIds).toEqual([]);

      const remainingNodeIds = finalGraph.nodes.map((n: any) => n.id);
      expect(remainingNodeIds).toEqual([
        'fugazi-us',
        'beethoven-de',
        'legacy-verified-us',
        'dischord',
        'usa',
      ]);
      expect(finalGraph.links).toHaveLength(4);
      expect(detailsCacheEntries.map(([k]) => k)).toEqual([
        'fugazi-us',
        'beethoven-de',
        'legacy-verified-us',
        'dischord',
      ]);
      expect(stagedEntries.map((s) => s.pair[0])).toEqual(['fugazi-us', 'dischord']);
      expect(recommendedEntities.map((e) => e.id)).toEqual([
        'fugazi-us',
        'beethoven-de',
        'legacy-verified-us',
        'dischord',
      ]);

      // Fail-closed gate aborts cleanly with CATALOG_VERIFICATION_TIMEOUT when a peer hit job-wide deadline/rate-limit
      const timeoutDecision = evaluatePostHydrationFailClosedGate({
        finalGraph,
        stagedEntries: [{ isLabel: false, pair: transientEntry, isTransientScrapeFailure: true }],
        detailsCacheEntries,
        pruneResult: res,
        minVerifiedArtists: 2,
      });
      expect(timeoutDecision.shouldAbort).toBe(true);
      expect(timeoutDecision.errorCode).toBe('CATALOG_VERIFICATION_TIMEOUT');
      expect(timeoutDecision.timedOutUnverifiedIds).toContain('transient-act-us');

      // Fail-closed gate passes when unverified peer was pruned via per-artist cap (non-transient) and verified count >= minimum
      const okDecision = evaluatePostHydrationFailClosedGate({
        finalGraph,
        stagedEntries: [{ isLabel: false, pair: hydratedPhantomEntry, isTransientScrapeFailure: false }],
        detailsCacheEntries,
        pruneResult: res,
        minVerifiedArtists: 2,
      });
      expect(okDecision.shouldAbort).toBe(false);

      // Case F: Degenerate-graph floor guard preserves >= 2 artist nodes (seed + at least 1 unverified peer) -> triggers INSUFFICIENT_VERIFIED_SCENE_PEERS
      const floorGraph: any = {
        nodes: [
          { id: 'fugazi-us', type: 'artist', label: 'Fugazi' },
          { id: 'unverified-1-gb', type: 'artist', label: 'Unverified 1' },
          { id: 'unverified-2-gb', type: 'artist', label: 'Unverified 2' },
        ],
        links: [
          { source: 'fugazi-us', target: 'unverified-1-gb' },
          { source: 'fugazi-us', target: 'unverified-2-gb' },
        ],
      };
      const floorCache: [string, any][] = [
        ['fugazi-us', makeVerifiedArtist('Fugazi', 'USA', 501)],
        ['unverified-1-gb', makeUnverifiedArtist('Unverified 1', 'UK')],
        ['unverified-2-gb', makeUnverifiedArtist('Unverified 2', 'UK')],
      ];
      const floorRes = pruneUnverifiedPeerArtistsFromGraph({
        finalGraph: floorGraph,
        detailsCacheEntries: floorCache,
        stagedEntries: [],
        recommendedEntities: [],
        seedNorms: ['fugazi'],
        resolvedSeedNormMap,
      });
      expect(floorRes.floorCapped).toBe(true);
      expect(floorRes.prunedPeerIds).toHaveLength(1);
      expect(floorRes.survivingVerifiedArtistCount).toBe(1);
      expect(floorRes.unverifiedRemainingArtistIds).toEqual(['unverified-2-gb']);
      expect(floorGraph.nodes.filter((n: any) => n.type === 'artist')).toHaveLength(2);

      const insufficientDecision = evaluatePostHydrationFailClosedGate({
        finalGraph: floorGraph,
        stagedEntries: [],
        detailsCacheEntries: floorCache,
        pruneResult: floorRes,
        minVerifiedArtists: 2,
      });
      expect(insufficientDecision.shouldAbort).toBe(true);
      expect(insufficientDecision.errorCode).toBe('INSUFFICIENT_VERIFIED_SCENE_PEERS');

      // Error translation layer renders crisp zero-em-dash user-facing messages
      const translatedTimeout = translateError(new Error('CATALOG_VERIFICATION_TIMEOUT: Job budget expired.'));
      expect(translatedTimeout.userFriendlyMessage).toContain('Our team has been alerted');
      expect(translatedTimeout.userFriendlyMessage).not.toContain('tokens have been refunded');
      expect(translatedTimeout.userFriendlyMessage).not.toContain('\u2014');

      const translatedInsufficient = translateError(new Error('INSUFFICIENT_VERIFIED_SCENE_PEERS: Only 1 verified artist.'));
      expect(translatedInsufficient.userFriendlyMessage).toContain('Try another root artist or loosen your filters.');
      expect(translatedInsufficient.userFriendlyMessage).not.toContain('tokens have been refunded');
      expect(translatedInsufficient.userFriendlyMessage).not.toContain('\u2014');
    });
  });

  describe('15. Step 4 Artist-Only Narrative Edge Reconciliation & Step 6 Complex/Bridge Root Skip', () => {
    it('excludes label nodes from reconcileNarrativeEdges prompt and strips any model-returned artist -> label edge while preserving artist <-> artist edges', async () => {
      mockGenerateContent.mockResolvedValueOnce({
        text: JSON.stringify([
          {
            source: 'madball-us',
            target: 'ludwig-van-beethoven-de',
            forwardContext: 'bridged rhythmic intensity across centuries with',
            inverseContext: 'provided dramatic structural scale echoed by',
            weight: 0.55,
          },
          {
            source: 'anthrax-us',
            target: 'revelation',
            forwardContext: 'expanded hardcore boundaries documented by',
            inverseContext: 'documented crossover urgency exemplified by',
            weight: 0.65,
          },
        ]),
        usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 45, totalTokenCount: 165 },
      });

      const usageCalls: Array<{ model: string; usage: any }> = [];
      const reconciled = await reconcileNarrativeEdges(
        'test-api-key',
        'Anthrax weaponized New York hardcore and took the urgency documented by labels like Revelation into classical scale alongside Madball and Ludwig van Beethoven.',
        [
          { id: 'madball-us', type: 'artist', label: 'Madball' },
          { id: 'ludwig-van-beethoven-de', type: 'artist', label: 'Ludwig van Beethoven' },
          { id: 'anthrax-us', type: 'artist', label: 'Anthrax' },
          { id: 'revelation', type: 'label', label: 'Revelation' },
          { id: 'megaforce', type: 'label', label: 'Megaforce' },
          { id: 'hardcore-punk', type: 'genre', label: 'Hardcore Punk' },
        ],
        [
          { source: 'madball-us', target: 'revelation' },
          { source: 'anthrax-us', target: 'megaforce' },
          { source: 'anthrax-us', target: 'madball-us' },
        ],
        {
          push: (model: string, usage: any) => usageCalls.push({ model, usage }),
        }
      );

      expect(mockGenerateContent).toHaveBeenCalledTimes(1);
      const callPrompt = String(mockGenerateContent.mock.calls[0]?.[0]?.contents || '');
      expect(callPrompt).toContain('VALID ARTIST NODE IDs (artist nodes only)');
      expect(callPrompt).toContain('"madball-us"');
      expect(callPrompt).toContain('"anthrax-us"');
      expect(callPrompt).not.toContain('"revelation"');
      expect(callPrompt).not.toContain('"megaforce"');
      expect(callPrompt).not.toContain('"hardcore-punk"');
      expect(callPrompt).toContain('anthrax-us → madball-us');
      expect(callPrompt).not.toContain('madball-us → revelation');

      // Only the artist <-> artist edge survives; the fabricated artist -> label edge is stripped
      expect(reconciled).toHaveLength(1);
      expect(reconciled[0].source).toBe('madball-us');
      expect(reconciled[0].target).toBe('ludwig-van-beethoven-de');
      expect(usageCalls).toHaveLength(1);

      // Defense-in-depth at processCurationJob Step 4 call site
      const jobSrc = fs.readFileSync(path.resolve(__dirname, '../src/processCurationJob.ts'), 'utf8');
      expect(jobSrc).toContain('const artistNodeIdSet = new Set(');
      expect(jobSrc).toContain('reconciledEdges.filter(');
      expect(jobSrc).toContain('artistNodeIdSet.has(edge.source) && artistNodeIdSet.has(edge.target)');
    });

    it('skips Step 6 Firestore updates and bare router stub upserts for verified _isReadOnly Bridge/complex roots and non-seed peers', () => {
      const healthyArtistDoc = {
        cacheKey: 'madball-us',
        artistId: 'madball',
        cacheVersion: 4,
        isDeep: true,
        isPrimarySeed: true,
        hasUniqueSpiderweb: true,
        dataIntegrityStatus: 'verified',
        detailsCache: {
          summary: 'New York hardcore institution.',
          details: { artist: 'Madball', origin: 'New York City, USA', genre: 'Hardcore Punk' },
        },
      };

      expect(
        shouldSkipStep6ProactiveCacheUpdate({
          recDetails: { _isReadOnly: true, details: { artist: 'Madball' } },
          matchingSeedNorm: 'madball',
          isComplexGeneration: true,
          recSnapExists: true,
          existingDocData: healthyArtistDoc,
          cleanCanonicalId: 'madball-us',
          canonicalBareIdForWrite: 'madball',
          idFieldKey: 'artistId',
        })
      ).toBe(true);

      expect(
        shouldSkipStep6ProactiveCacheUpdate({
          recDetails: { _isReadOnly: true, details: { artist: 'Ludwig van Beethoven' } },
          matchingSeedNorm: 'ludwig-van-beethoven',
          isComplexGeneration: true,
          recSnapExists: true,
          existingDocData: {
            ...healthyArtistDoc,
            cacheKey: 'ludwig-van-beethoven-de',
            artistId: 'ludwig-van-beethoven',
          },
          cleanCanonicalId: 'ludwig-van-beethoven-de',
          canonicalBareIdForWrite: 'ludwig-van-beethoven',
          idFieldKey: 'artistId',
        })
      ).toBe(true);

      // Non-seed peers and labels continue skipping cleanly
      expect(
        shouldSkipStep6ProactiveCacheUpdate({
          recDetails: { _isReadOnly: true },
          matchingSeedNorm: undefined,
          isComplexGeneration: true,
          recSnapExists: true,
          existingDocData: healthyArtistDoc,
          cleanCanonicalId: 'agnostic-front-us',
          canonicalBareIdForWrite: 'agnostic-front',
          idFieldKey: 'artistId',
        })
      ).toBe(true);
    });

    it('preserves Step 6 writes for single-root runs, non-read-only self-heals, and incomplete or legacy complex roots', () => {
      const healthyArtistDoc = {
        cacheKey: 'madball-us',
        artistId: 'madball',
        cacheVersion: 4,
        isDeep: true,
        dataIntegrityStatus: 'verified',
        detailsCache: { summary: 'Verified profile' },
      };

      // Single-root unfiltered run must preserve Step 6 write-back / cache_upgrade
      expect(
        shouldSkipStep6ProactiveCacheUpdate({
          recDetails: { _isReadOnly: true },
          matchingSeedNorm: 'madball',
          isComplexGeneration: false,
          recSnapExists: true,
          existingDocData: healthyArtistDoc,
          cleanCanonicalId: 'madball-us',
          canonicalBareIdForWrite: 'madball',
          idFieldKey: 'artistId',
        })
      ).toBe(false);

      // Non-read-only root (e.g. Step 2 cleared _isReadOnly for Rule 38 upgrade or missing sonicDna)
      expect(
        shouldSkipStep6ProactiveCacheUpdate({
          recDetails: { details: { artist: 'Madball' } },
          matchingSeedNorm: 'madball',
          isComplexGeneration: true,
          recSnapExists: true,
          existingDocData: healthyArtistDoc,
          cleanCanonicalId: 'madball-us',
          canonicalBareIdForWrite: 'madball',
          idFieldKey: 'artistId',
        })
      ).toBe(false);

      // Missing Tier 1 doc (e.g. hydrated only from project cross-scene cache)
      expect(
        shouldSkipStep6ProactiveCacheUpdate({
          recDetails: { _isReadOnly: true },
          matchingSeedNorm: 'madball',
          isComplexGeneration: true,
          recSnapExists: false,
          existingDocData: null,
          cleanCanonicalId: 'madball-us',
          canonicalBareIdForWrite: 'madball',
          idFieldKey: 'artistId',
        })
      ).toBe(false);

      // Legacy < v4, degraded, stub, stringified detailsCache, or cacheKey mismatch must heal
      const healCases = [
        { ...healthyArtistDoc, cacheVersion: 3 },
        { ...healthyArtistDoc, isDeep: false },
        { ...healthyArtistDoc, _isStub: true },
        { ...healthyArtistDoc, redirectTo: 'madball-other-us' },
        { ...healthyArtistDoc, isAmbiguous: true },
        { ...healthyArtistDoc, dataIntegrityStatus: 'degraded' },
        { ...healthyArtistDoc, detailsCache: JSON.stringify({ summary: 'Legacy stringified' }) },
        { ...healthyArtistDoc, artistId: 'madball-wrong' },
      ];
      for (const brokenDoc of healCases) {
        expect(
          shouldSkipStep6ProactiveCacheUpdate({
            recDetails: { _isReadOnly: true },
            matchingSeedNorm: 'madball',
            isComplexGeneration: true,
            recSnapExists: true,
            existingDocData: brokenDoc,
            cleanCanonicalId: 'madball-us',
            canonicalBareIdForWrite: 'madball',
            idFieldKey: 'artistId',
          })
        ).toBe(false);
      }
    });
  });

  describe('V49.3 Global Archive searchTokens Backend Contract & Parity', () => {
    it('1. keeps shared/artistSearchTokens.ts and functions/src/shared/artistSearchTokens.ts in 1:1 parity with punctuation, diacritic, and "th" stopword rules', async () => {
      const rootSrc = fs.readFileSync(path.resolve(__dirname, '../../shared/artistSearchTokens.ts'), 'utf8');
      const fnSrc = fs.readFileSync(path.resolve(__dirname, '../src/shared/artistSearchTokens.ts'), 'utf8');
      expect(fnSrc).toBe(rootSrc);

      const { buildArtistSearchTokens, pickPrimarySearchToken, matchesAllArtistQueryWords } = await import('../src/shared/artistSearchTokens');

      const beethoven = buildArtistSearchTokens(['Ludwig van Beethoven', 'ludwig-van-beethoven']);
      expect(beethoven).toContain('be');
      expect(beethoven).toContain('beethoven');
      const sakamoto = buildArtistSearchTokens(['Ryuichi Sakamoto', 'ryuichi-sakamoto']);
      expect(sakamoto).toContain('sa');
      expect(sakamoto).toContain('sakamoto');

      expect(buildArtistSearchTokens(['R.E.M.'])).toContain('rem');
      expect(buildArtistSearchTokens(['J. S. Bach'])).toEqual(expect.arrayContaining(['js', 'bach']));
      expect(buildArtistSearchTokens(['H2O'])).toEqual(expect.arrayContaining(['h2', 'h2o']));
      expect(buildArtistSearchTokens(['Sigur Rós'])).toEqual(expect.arrayContaining(['sigur', 'ros']));

      const theBand = buildArtistSearchTokens(['The Murder City Devils']);
      expect(theBand).toContain('the');
      expect(theBand).not.toContain('th');
      expect(buildArtistSearchTokens(['Thrice'])).toContain('th');

      expect(pickPrimarySearchToken('beethoven').primaryToken).toBe('beethoven');
      expect(matchesAllArtistQueryWords('J. S. Bach', ['js', 'bach'])).toBe(true);
    });

    it('2. stamps searchTokens on canonical non-stub /artists create/update and perfect-hit self-heal in processCurationJob.ts while excluding labels and router stubs', () => {
      const jobSrc = fs.readFileSync(path.resolve(__dirname, '../src/processCurationJob.ts'), 'utf8');
      const routerSrc = fs.readFileSync(path.resolve(__dirname, '../src/services/routerStubService.ts'), 'utf8');

      expect(jobSrc).toContain('buildArtistSearchTokens');
      expect(jobSrc).toContain('...(!isLabel ? { searchTokens: buildArtistSearchTokens([seedDisplayName, canonicalBareIdForWrite]) } : {})');
      expect(jobSrc).toContain('...(!isLabel ? { searchTokens: buildArtistSearchTokens([finalRecDetails?.details?.artist || recArtist, canonicalBareIdForWrite]) } : {})');
      expect(jobSrc).toContain('!Array.isArray(existingData.searchTokens) || existingData.searchTokens.length === 0');
      expect(routerSrc).not.toContain('searchTokens');
    });

    it('3. stamps searchTokens on verified Tier 1 artist heals in healOrphanedAsset.ts and omits it on label heals', () => {
      const healSrc = fs.readFileSync(path.resolve(__dirname, '../src/healOrphanedAsset.ts'), 'utf8');
      expect(healSrc).toContain('buildArtistSearchTokens');
      const branchSlice = healSrc.slice(
        healSrc.indexOf('if (isLabel) {'),
        healSrc.indexOf('await docRef.set(canonicalPayload, { merge: true });')
      );
      expect(branchSlice).toContain('canonicalPayload.labelId = canonicalId');
      expect(branchSlice).toContain('canonicalPayload.searchTokens = buildArtistSearchTokens([cleanTitle, bareArtistSlug])');
    });
  });

  describe('Hydration Origin Guard & Country-Only Origin Parity', () => {
    it('accepts country-only "France" across Origin-Suffix Parity, slug canonicalization, and isFullyQualifiedEntityProfile while rejecting member-name-as-city pollution', async () => {
      const isoMod = await import('../src/shared/isoCountries');
      const cqMod = await import('../src/services/cacheQualification');

      expect(isoMod.extractCountrySlug('France')).toBe('fr');
      expect(isoMod.doesOriginMatchExpectedIso('France', 'igorrr-fr')).toBe(true);
      expect(isoMod.canonicalizeArtistSlugWithOrigin('igorrr', 'France')).toBe('igorrr-fr');

      const baseIgorrrProfile = {
        summary: 'Igorrr is the experimental musical project created by French musician Gautier Serre in 2005, blending extreme metal, breakcore, and baroque.',
        recommendationReason: 'Bridges 18th-century classical instrumentation, breakcore, and extreme metal.',
        imageUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music123/v4/cf/33/d6/cf33d646-e23f-339f-09ef-1c1278e781fb/cover.jpg/600x600bb.jpg',
        itunesArtistId: 314463968,
        itunesScrapeVersion: 4,
        discography: [{ albumName: 'Savage Sinusoid', releaseYear: '2017', itunesCollectionId: 1220616082 }],
        members: ['Gautier Serre (Guitars, Programming, Instrumentation, Vocals)'],
        memberSlugs: ['gautier-serre'],
        producers: [],
        producerSlugs: [],
        sonicDna: { aggression: 9, atmosphere: 7, melody: 6, experimentation: 10, electronic: 8, drive: 9 },
        details: {
          artist: 'Igorrr',
          genre: 'Avant-Garde Metal',
          style: 'Experimental',
          origin: 'France',
          founded: '2005',
          notableArtists: ['Pryapisme', 'Whourkr'],
        },
      };

      expect(
        cqMod.isFullyQualifiedEntityProfile(baseIgorrrProfile, false, 'igorrr-fr', { requireVerifiedCatalog: true })
      ).toBe(true);

      const pollutedIgorrrProfile = {
        ...baseIgorrrProfile,
        details: {
          ...baseIgorrrProfile.details,
          origin: 'Gautier, France',
        },
      };

      expect(
        cqMod.isFullyQualifiedEntityProfile(pollutedIgorrrProfile, false, 'igorrr-fr', { requireVerifiedCatalog: false })
      ).toBe(false);
    });
  });

  describe('JIT Asset Healer Global Parity & Write-Gate Hardening (healOrphanedAsset)', () => {
    it('follows single-pointer redirects, blocks bare non-ISO Tier 1 artist writes, enforces OriginGeoVerifier + write normalizers, syncs upsertBareRouterStub post-verification, and bills Rule 34 rates', async () => {
      const healMod = await import('../src/healOrphanedAsset');
      const healSrc = fs.readFileSync(path.resolve(__dirname, '../src/healOrphanedAsset.ts'), 'utf8');

      // 1. Router-stub redirect following (up to 1 hop, never clobbering bare stubs)
      expect(healSrc).toContain('currentData.redirectTo.trim() !== canonicalId');
      expect(healSrc).toContain('Redirected target');

      // 2. OriginGeoVerifier + bare non-ISO write refusal + stale stub field cleanup
      expect(healSrc).toContain('isOriginCityVerifiedForCountry(cachedDetails?.details?.origin, resolvedCountryIso)');
      expect(healSrc).toContain('isOriginCityVerifiedForCountry(synthesizedDetails?.details?.origin, resolvedCountryIso)');
      expect(healSrc).toContain('canonicalizeArtistSlugWithOrigin(bareSlug, synthesizedDetails.details?.origin)');
      expect(healSrc).toContain('hasCanonicalArtistIso && isCatalogVerifiedArtist(synthesizedDetails)');
      expect(healSrc).toContain("if ('_isStub' in prevDocData) canonicalPayload._isStub = FieldValue.delete()");
      expect(healSrc).toContain("if ('redirectTo' in prevDocData) canonicalPayload.redirectTo = FieldValue.delete()");
      expect(healSrc).toContain('createdAt: prevDocData.createdAt ? prevDocData.createdAt : FieldValue.serverTimestamp()');

      // 3. upsertBareRouterStub called strictly inside the verified Tier 1 write branch (else of !shouldPersistToTier1)
      const tier1BranchStart = healSrc.indexOf('if (!shouldPersistToTier1)');
      const upsertIdx = healSrc.indexOf('await upsertBareRouterStub(');
      const telemetryIdx = healSrc.indexOf('// 4. Record Telemetry Receipt in Admin Ledger');
      expect(tier1BranchStart).toBeGreaterThan(-1);
      expect(upsertIdx).toBeGreaterThan(tier1BranchStart);
      expect(upsertIdx).toBeLessThan(telemetryIdx);

      // 4. Rule 34 list-price rates ($1.50 / $7.50) + thoughtsTokenCount
      expect(healSrc).toContain('thoughtsTokenCount || 0');
      expect(healSrc).toContain('const INPUT_RATE_PER_MILLION = 1.50;');
      expect(healSrc).toContain('const OUTPUT_RATE_PER_MILLION = 7.50;');
      expect(healSrc).toContain('(candidatesTokens + thoughtsTokens) * (OUTPUT_RATE_PER_MILLION / 1_000_000)');

      // 5. Write-boundary normalizers strip internal artist flags & sanitize labels cleanly
      const cleanedArtist = healMod.normalizeDetailsForWrite({
        _isReadOnly: true,
        essentialAlbums: ['From Here to Infirmary'],
        summary: 'Alkaline Trio is an American punk rock band formed in 1996.',
        imageUrl: 'https://is1-ssl.mzstatic.com/art/600x600bb.jpg',
      });
      expect('_isReadOnly' in cleanedArtist).toBe(false);
      expect('essentialAlbums' in cleanedArtist).toBe(false);
      expect(cleanedArtist.imageUrl).toBe('https://is1-ssl.mzstatic.com/art/600x600bb.jpg');

      const cleanedLabel = healMod.sanitizeLabelProfile({
        summary: 'Vagrant Records\u2014founded in 1996 in Los Angeles.',
        imageUrl: 'https://example.com/bad.jpg',
        members: ['Rich Egan'],
        youtubeVideoId: 'abc12345678',
        sonicDna: { aggression: 5, atmosphere: 5, melody: 5, experimentation: 5, electronic: 5, drive: 5 },
        details: {
          artist: 'Vagrant',
          style: 'Emo',
          genre: 'Indie Rock',
          origin: 'Los Angeles, USA',
          founded: '1996',
          notableArtists: ['Alkaline Trio', 'Rich Egan'],
        },
        discography: [{ albumName: 'LP1', releaseYear: '2001' }],
        recommendationReason: 'Seminal emo label\u2014key Catalyst.',
      });
      expect(cleanedLabel.imageUrl).toBeNull();
      expect('artist' in cleanedLabel.details).toBe(false);
      expect('style' in cleanedLabel.details).toBe(false);
      expect('members' in cleanedLabel).toBe(false);
      expect('sonicDna' in cleanedLabel).toBe(false);
      expect(cleanedLabel.summary).not.toContain('\u2014');
      expect(cleanedLabel.recommendationReason).not.toContain('\u2014');
    });
  });

  describe('3-Layer Label Homonym Defense (Other People)', () => {
    it('1. Precision + Recall: rejects Nicolas Jaar Electronic/Ambient Other People in a Soul Blind / Alt-Rock / Hardcore scene while preserving eclectic multi-genre and roster-matched labels', () => {
      const nicolasJaarOtherPeople = {
        details: {
          artist: 'Other People',
          genre: 'Electronic, Experimental, Ambient',
          origin: 'New York, USA',
          founded: '2013',
          notableArtists: ['Nicolas Jaar', 'Darkside', 'Lucretia Dalt'],
        },
        discography: [
          { albumName: 'Sirens', releaseYear: '2016' },
          { albumName: 'Cenizas', releaseYear: '2020' },
        ],
      };

      // Reject Nicolas Jaar imprint in a Soul Blind / Alternative Rock / Hardcore Punk scene
      expect(
        doesLabelProfileMatchSceneContext(
          nicolasJaarOtherPeople,
          ['Soul Blind'],
          ['Alternative Rock', 'Grunge', 'Hardcore Punk']
        )
      ).toBe(false);

      // Survive when the SAME Nicolas Jaar label is queried inside an Electronic / Ambient scene
      expect(
        doesLabelProfileMatchSceneContext(
          nicolasJaarOtherPeople,
          ['Darkside'],
          ['Electronic', 'Ambient']
        )
      ).toBe(true);

      // Survive Other People Records via genre match (comma-separated)
      expect(
        doesLabelProfileMatchSceneContext(
          {
            details: {
              artist: 'Other People Records',
              genre: 'Hardcore Punk, Alternative Rock, Shoegaze',
              notableArtists: ['Mindforce', 'Mutually Assured Destruction'],
            },
            discography: [],
          },
          ['Soul Blind'],
          ['Alternative Rock', 'Hardcore Punk']
        )
      ).toBe(true);

      // Survive Other People Records via roster overlap (notableArtists or discography attribution)
      expect(
        doesLabelProfileMatchSceneContext(
          {
            details: {
              artist: 'Other People Records',
              genre: 'Indie',
              notableArtists: ['Soul Blind', 'Restraining Order'],
            },
            discography: [],
          },
          ['Soul Blind'],
          ['Hardcore Punk']
        )
      ).toBe(true);
      expect(
        doesLabelProfileMatchSceneContext(
          {
            details: {
              artist: 'Other People Records',
              genre: 'Indie',
              notableArtists: [],
            },
            discography: [{ albumName: 'Feel It All Around (Soul Blind)', releaseYear: '2022' }],
          },
          ['Soul Blind'],
          ['Hardcore Punk']
        )
      ).toBe(true);

      // Survive eclectic / multi-genre labels with comma or slash-separated genres
      expect(
        doesLabelProfileMatchSceneContext(
          { details: { genre: 'Alternative Rock, Indie Pop, Hip-Hop, Heavy Metal', notableArtists: [] } },
          ['Ghost'],
          ['Heavy Metal']
        )
      ).toBe(true);
      expect(
        doesLabelProfileMatchSceneContext(
          { details: { genre: 'Post-Punk / Darkwave / Synth-Pop / Experimental', notableArtists: [] } },
          ['Molchat Doma'],
          ['Post-Punk']
        )
      ).toBe(true);
      expect(
        doesLabelProfileMatchSceneContext(
          { details: { genre: 'IDM, Electronic, Experimental, Post-Punk', notableArtists: [] } },
          ['Squid'],
          ['Post-Punk']
        )
      ).toBe(true);
      expect(
        doesLabelProfileMatchSceneContext(
          { details: { genre: 'Punk Rock, Hardcore Punk, Post-Hardcore, Emo', notableArtists: [] } },
          ['Drain'],
          ['Hardcore Punk']
        )
      ).toBe(true);

      // Fail open on standalone calls with empty scene context
      expect(doesLabelProfileMatchSceneContext(nicolasJaarOtherPeople, [], [])).toBe(true);

      // Genre compatibility check prevents overwriting Nicolas Jaar's doc with Hardcore/Alt-Rock homonym
      const rockOtherPeople = {
        details: { genre: 'Hardcore Punk, Alternative Rock' },
      };
      expect(areLabelProfilesGenreCompatible(nicolasJaarOtherPeople, rockOtherPeople)).toBe(false);
      expect(
        areLabelProfilesGenreCompatible(
          { details: { genre: 'Post-Hardcore, Emo' } },
          rockOtherPeople
        )
      ).toBe(true);
    });

    it('2. Preserves rawLabelName in normalizeGraphData and injects Mandatory Label Identity Lock with connectedArtists and genres', () => {
      const normalized = normalizeGraphData({
        nodes: [
          { id: 'soul-blind-us', label: 'Soul Blind', type: 'artist', group: 1, origin: 'USA' },
          { id: 'other-people-records', label: 'Other People Records', type: 'label', group: 1, origin: 'USA' },
        ],
        links: [
          { source: 'soul-blind-us', target: 'other-people-records', value: 1 },
        ],
      });
      const labelNode: any = normalized.nodes.find((n) => n.type === 'label');
      expect(labelNode?.id).toBe('other-people');
      expect(labelNode?.label).toBe('Other People');
      expect(labelNode?.rawLabelName).toBe('Other People Records');

      const lockBlock = buildHydrationIdentityLockBlock('Other People', 'label', {
        originHint: 'USA',
        genreHint: 'Alternative Rock, Hardcore Punk',
        connectedArtists: ['Soul Blind'],
        connectedGenres: ['Alternative Rock', 'Hardcore Punk'],
        rawLabelName: 'Other People Records',
      });
      expect(lockBlock).toContain('Other People Records');
      expect(lockBlock).toContain('Soul Blind');
      expect(lockBlock).toContain('Alternative Rock, Hardcore Punk');
      expect(lockBlock).toContain('MANDATORY LABEL IDENTITY LOCK');
    });

    it('3. Enforces Step 2 read-bypass, Label Gate A retry, Step 6 non-overwrite quarantine, and label-only pruning without dropping connected artists', async () => {
      const fs = await import('fs');
      const path = await import('path');
      const workerSrc = fs.readFileSync(path.resolve(__dirname, '../src/processCurationJob.ts'), 'utf8');
      const curatorSrc = fs.readFileSync(path.resolve(__dirname, '../src/services/curatorService.ts'), 'utf8');

      expect(curatorSrc).toContain('// Label Gate A: Scene-Coherence Retry Escalation');
      expect(workerSrc).toContain('[Label Homonym Read Bypass]');
      expect(workerSrc).toContain('[Label Homonym Prune]');
      expect(workerSrc).toContain('[Tier 1 Label Write Gate BLOCK]');
      expect(workerSrc).toContain('areLabelProfilesGenreCompatible(existingLabelDetails, recDetails)');

      // Verify Surgical Graph Pruning excises only an unhydrated homonym label while keeping connected Soul Blind artist intact
      const finalGraph = {
        nodes: [
          { id: 'spaced-us', label: 'Spaced', type: 'artist', group: 1 },
          { id: 'soul-blind-us', label: 'Soul Blind', type: 'artist', group: 1 },
          { id: 'other-people', label: 'Other People', type: 'label', group: 1 },
        ],
        links: [
          { source: 'spaced-us', target: 'soul-blind-us', value: 1 },
          { source: 'soul-blind-us', target: 'other-people', value: 1 },
        ],
      };
      const stagedEntries = [
        { isLabel: false, pair: ['spaced-us', { details: { artist: 'Spaced' } }] as [string, any] },
        { isLabel: false, pair: ['soul-blind-us', { details: { artist: 'Soul Blind' } }] as [string, any] },
      ];
      const hydratedArtistNorms = new Set(stagedEntries.filter((s) => !s.isLabel).map((s) => s.pair[0]));
      const hydratedLabelNorms = new Set(stagedEntries.filter((s) => s.isLabel).map((s) => s.pair[0]));
      const prunedIds = new Set<string>();
      finalGraph.nodes = finalGraph.nodes.filter((node: any) => {
        const isLabelNode = node.type === 'label';
        const isHydrated = isLabelNode
          ? hydratedLabelNorms.has(node.id)
          : hydratedArtistNorms.has(node.id);
        if (!isHydrated) {
          prunedIds.add(node.id);
          return false;
        }
        return true;
      });
      finalGraph.links = finalGraph.links.filter(
        (l: any) => !prunedIds.has(String(l.source)) && !prunedIds.has(String(l.target))
      );

      expect(Array.from(prunedIds)).toEqual(['other-people']);
      expect(finalGraph.nodes.map((n) => n.id)).toEqual(['spaced-us', 'soul-blind-us']);
      expect(finalGraph.links).toHaveLength(1);
    });
  });

  describe('Production Pipeline Fixes (Items 1, 2 & 5B)', () => {
    it('Item 1: fetchNodeDetailsBackend and generateGraphDataBackend preserve $$, $uicideboy$, A$AP Rocky, and $& verbatim', async () => {
      const capturedContents: string[] = [];
      const capturedSystems: string[] = [];
      mockGenerateContent.mockImplementation(async (req: any) => {
        capturedContents.push(String(req?.contents || ''));
        capturedSystems.push(String(req?.config?.systemInstruction || ''));
        return {
          text: JSON.stringify({
            summary: 'Brooklyn hip-hop artist whose lyrical craft revived golden-era East Coast boom bap across acclaimed studio albums.',
            members: ['Jo-Vaughn Virginie Scott (Lead Vocals)'],
            details: {
              artist: 'Joey Bada$$',
              genre: 'Hip-Hop',
              style: 'Boom Bap',
              origin: 'Brooklyn, New York, USA',
              founded: '2010',
              notableArtists: ['Flatbush Zombies', 'The Underachievers'],
            },
            discography: [{ albumName: 'B4.DA.$$', releaseYear: '2015' }],
            recommendationReason: 'Essential Brooklyn boom-bap peer alongside Flatbush Zombies.',
            sonicDna: { aggression: 5, atmosphere: 7, melody: 6, experimentation: 6, electronic: 2, drive: 7 },
            nodes: [
              { id: 'joey-badass-us', label: 'Joey Bada$$', type: 'artist', group: 1, origin: 'USA' },
              { id: 'flatbush-zombies-us', label: 'Flatbush Zombies', type: 'artist', group: 1, origin: 'USA' },
            ],
            links: [
              { source: 'joey-badass-us', target: 'flatbush-zombies-us', value: 1, forwardContext: 'shared Beast Coast tours with', inverseContext: 'collaborated in Brooklyn cyphers with' },
            ],
          }),
          usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 10, totalTokenCount: 20 },
        };
      });

      const prevKey = process.env.GEMINI_API_KEY;
      process.env.GEMINI_API_KEY = 'mock-key';
      try {
        const specialNames = ['Joey Bada$$', '$uicideboy$', 'A$AP Rocky', 'Test $& Act'];
        for (const name of specialNames) {
          capturedContents.length = 0;
          capturedSystems.length = 0;
          await fetchNodeDetailsBackend(
            { id: 'test-us', label: name, type: 'artist', group: 1 } as any,
            { nodes: [{ id: 'test-us', label: name, type: 'artist', group: 1 } as any], links: [] },
            'mock-key',
            { originHint: 'New York, USA', countryIso: 'us', genreHint: 'Hip-Hop' }
          );
          expect(capturedContents.length).toBeGreaterThanOrEqual(1);
          expect(capturedContents[0]).toContain(`"${name}"`);
          expect(capturedContents[0]).toContain(`MANDATORY IDENTITY LOCK (ZERO FOREIGN HOMONYMS):`);
          expect(capturedContents[0]).toContain(name);
          if (name === 'Joey Bada$$') {
            expect(capturedContents[0]).not.toMatch(/Joey Bada\$(?!\$)/);
          }
        }

        capturedContents.length = 0;
        capturedSystems.length = 0;
        await generateGraphDataBackend(
          'Joey Bada$$, Flatbush Zombies',
          undefined,
          'mock-key',
          undefined,
          { 'joey-badass-us': 'Joey Bada$$: USA | Hip-Hop' }
        );
        expect(capturedSystems.length).toBeGreaterThanOrEqual(1);
        expect(capturedSystems[0]).toContain('Joey Bada$$');
        expect(capturedSystems[0]).not.toMatch(/Joey Bada\$(?!\$)/);
      } finally {
        if (prevKey === undefined) {
          delete process.env.GEMINI_API_KEY;
        } else {
          process.env.GEMINI_API_KEY = prevKey;
        }
      }
    });

    it('Item 2: grammatical prefix guard & ISO compatibility preserve Boards of Canada, Presidents of the USA, Made in Japan, Trash Can, and Young Canada', () => {
      expect(isGrammaticalCountryNamePrefix('boards-of')).toBe(true);
      expect(isGrammaticalCountryNamePrefix('the-presidents-of-the')).toBe(true);
      expect(isGrammaticalCountryNamePrefix('made-in')).toBe(true);
      expect(isGrammaticalCountryNamePrefix('klear')).toBe(false);

      expect(extractTrailingCountryIso('boards-of-canada')).toBeNull();
      expect(extractTrailingCountryIso('the-presidents-of-the-united-states-of-america')).toBeNull();
      expect(extractTrailingCountryIso('made-in-japan')).toBeNull();
      expect(extractTrailingCountryIso('the-boys-of-northern-ireland')).toBeNull();
      expect(extractTrailingCountryIso('klear-thailand')).toBe('th');
      expect(extractTrailingCountryIso('mogwai-scotland')).toBe('gb');
      expect(extractTrailingCountryIso('architects-uk')).toBe('gb');

      expect(canonicalizeArtistSlugWithOrigin('boards-of-canada', 'Edinburgh, Scotland, United Kingdom')).toBe('boards-of-canada-gb');
      expect(
        canonicalizeArtistSlugWithOrigin('the-presidents-of-the-united-states-of-america', 'Seattle, WA, USA')
      ).toBe('the-presidents-of-the-united-states-of-america-us');
      expect(canonicalizeArtistSlugWithOrigin('trash-can', 'New York, USA')).toBe('trash-can-us');
      expect(canonicalizeArtistSlugWithOrigin('young-canada', 'Toronto, Canada', 'Young Canada')).toBe('young-canada-ca');
      expect(canonicalizeEntitySlugWithCountry('young-canada', 'ca', 'Young Canada')).toBe('young-canada-ca');
      expect(canonicalizeArtistSlugWithOrigin('klear-thailand', 'Bangkok, Thailand')).toBe('klear-th');
      expect(canonicalizeArtistSlugWithOrigin('dashboard-confessional-usa-us', 'us')).toBe('dashboard-confessional-us');

      expect(stripCountrySlug('boards-of-canada-gb', 'gb')).toBe('boards-of-canada');
      expect(stripCountrySlug('boards-of-canada-gb')).toBe('boards-of-canada');
      expect(stripCountrySlug('neon-canada-gb')).toBe('neon-canada');
      expect(
        stripCountrySlug('the-presidents-of-the-united-states-of-america-us', 'us')
      ).toBe('the-presidents-of-the-united-states-of-america');
      expect(stripCountrySlug('dashboard-confessional-usa-us')).toBe('dashboard-confessional');

      const bocNodes: any[] = [
        { id: 'boards-of-canada', label: 'Boards of Canada', type: 'artist', group: 1 },
        { id: 'scotland', label: 'Scotland', type: 'country', group: 1 },
      ];
      const bocLinks: any[] = [{ source: 'boards-of-canada', target: 'scotland', value: 1 }];
      expect(inferNodeOriginsFromCountryLinks(bocNodes, bocLinks)).toBe(1);
      expect(bocNodes[0].origin).toBe('United Kingdom');
    });

    it('Item 5B: resolveLabelLeadingTheAdoptionCandidate adopts genre-compatible counterparts and isolates disjoint-genre homonyms', async () => {
      const pinkProfile = {
        summary: 'Independent British label associated with 1980s indie pop, post-punk, and C86 guitar singles.',
        members: ['Label Founder (Founder)'],
        founders: [],
        founderSlugs: [],
        details: {
          artist: 'Pink',
          genre: 'Indie Pop',
          origin: 'Bristol, United Kingdom',
          founded: '1984',
          parentLabel: null,
          parentLabelSlug: null,
          notableArtists: ['The Chesterfields', 'Talulah Gosh', 'Shop Assistants'],
        },
        discography: [{ albumName: 'Pink Sampler', releaseYear: '1985' }],
        recommendationReason: 'Key UK indie-pop imprint tied to the Bristol C86 circuit.',
        imageUrl: null,
      };
      const flenserProfile = {
        summary: 'San Francisco extreme music and atmospheric metal imprint releasing blackgaze and experimental heavy LPs.',
        members: ['Jonathan Tuite (Founder)'],
        founders: ['Jonathan Tuite'],
        founderSlugs: ['jonathan-tuite'],
        details: {
          artist: 'The Flenser',
          genre: 'Blackgaze',
          origin: 'San Francisco, USA',
          founded: '2009',
          parentLabel: null,
          parentLabelSlug: null,
          notableArtists: ['Have a Nice Life', 'Deafheaven', 'Chat Pile'],
        },
        discography: [{ albumName: 'Deathconsciousness', releaseYear: '2008' }],
        recommendationReason: 'Core heavy atmospheric independent label.',
        imageUrl: null,
      };
      const endDooWopProfile = {
        summary: 'Classic 1950s New York doo-wop and rhythm-and-blues imprint founded by George Goldner.',
        members: ['George Goldner (Founder)'],
        founders: ['George Goldner'],
        founderSlugs: ['george-goldner'],
        details: {
          artist: 'End Records',
          genre: 'Doo-Wop, R&B',
          origin: 'New York, USA',
          founded: '1957',
          parentLabel: null,
          parentLabelSlug: null,
          notableArtists: ['The Chantels', 'The Flamingos', 'Little Anthony'],
        },
        discography: [{ albumName: 'Maybe', releaseYear: '1957' }],
        recommendationReason: 'Historic New York vocal-group R&B label.',
        imageUrl: null,
      };

      const docsById = new Map<string, any>([
        ['pink', { labelId: 'pink', detailsCache: pinkProfile }],
        ['the-flenser', { labelId: 'the-flenser', detailsCache: flenserProfile }],
        ['end', { labelId: 'end', detailsCache: endDooWopProfile }],
      ]);
      const mockDb = {
        collection: (name: string) => ({
          doc: (id: string) => ({
            get: async () => {
              if (name !== 'labels' || !docsById.has(id)) {
                return { exists: false, data: () => undefined };
              }
              return { exists: true, data: () => docsById.get(id) };
            },
          }),
        }),
      };

      // "The Pink Label" -> adopts existing /labels/pink
      const adoptedPink = await resolveLabelLeadingTheAdoptionCandidate({
        db: mockDb,
        primaryLabelId: 'the-pink',
        connectedArtists: ['The Chesterfields'],
        connectedGenres: ['Indie Pop'],
      });
      expect(adoptedPink?.adoptedLabelId).toBe('pink');

      // Reverse: "Flenser" -> adopts existing /labels/the-flenser
      const adoptedFlenser = await resolveLabelLeadingTheAdoptionCandidate({
        db: mockDb,
        primaryLabelId: 'flenser',
        connectedArtists: ['Chat Pile'],
        connectedGenres: ['Blackgaze'],
      });
      expect(adoptedFlenser?.adoptedLabelId).toBe('the-flenser');

      // Homonym isolation: "The End Records" (Metal) rejects Doo-Wop /labels/end
      const rejectedEnd = await resolveLabelLeadingTheAdoptionCandidate({
        db: mockDb,
        primaryLabelId: 'the-end',
        connectedArtists: ['Agalloch', 'Ulver'],
        connectedGenres: ['Black Metal'],
      });
      expect(rejectedEnd).toBeNull();
    });
  });

  describe('Display-Name Trailing ISO Collision Guard (isBareDisplayNameIsoCollision & resolveCanonicalNodeCountryIso)', () => {
    it('prevents bare names ending in 2-letter ISO codes from locking to foreign countries or staying unsuffixed', () => {
      const collidingActs = [
        { slug: 'against-me', displayName: 'Against Me!', origin: 'Gainesville, USA', expectedIso: 'us', expectedId: 'against-me-us' },
        { slug: 'end-it', displayName: 'End It', origin: 'Baltimore, MD, USA', expectedIso: 'us', expectedId: 'end-it-us' },
        { slug: 'over-it', displayName: 'Over It', origin: 'California, USA', expectedIso: 'us', expectedId: 'over-it-us' },
        { slug: 'at-the-drive-in', displayName: 'At the Drive-In', origin: 'El Paso, Texas, USA', expectedIso: 'us', expectedId: 'at-the-drive-in-us' },
        { slug: 'vein-fm', displayName: 'Vein.fm', origin: 'Boston, USA', expectedIso: 'us', expectedId: 'vein-fm-us' },
        { slug: 'as-it-is', displayName: 'As It Is', origin: 'Brighton, United Kingdom', expectedIso: 'gb', expectedId: 'as-it-is-gb' },
      ];

      for (const act of collidingActs) {
        expect(isBareDisplayNameIsoCollision(act.slug, act.displayName)).toBe(true);
        expect(isBareDisplayNameIsoCollision(act.expectedId, act.displayName)).toBe(false);
        expect(isBareDisplayNameIsoCollision(act.slug, act.slug)).toBe(false);

        expect(
          resolveCanonicalNodeCountryIso({
            entityId: act.slug,
            displayName: act.displayName,
            originHint: act.origin,
          })
        ).toBe(act.expectedIso);
        expect(
          resolveCanonicalNodeCountryIso({
            entityId: act.slug,
            displayName: act.displayName,
          })
        ).toBeNull();

        expect(canonicalizeEntitySlugWithCountry(act.slug, act.expectedIso, act.displayName)).toBe(act.expectedId);
        expect(canonicalizeEntitySlugWithCountry(act.expectedId, act.expectedIso, act.displayName)).toBe(act.expectedId);
        expect(canonicalizeEntitySlugWithCountry(act.slug, undefined, act.displayName)).toBe(act.slug);
        expect(canonicalizeArtistSlugWithOrigin(act.slug, act.origin, act.displayName)).toBe(act.expectedId);
      }

      // Same-ISO display name collision stays suffixed and idempotent
      expect(isBareDisplayNameIsoCollision('all-of-us', 'All of Us')).toBe(true);
      expect(canonicalizeEntitySlugWithCountry('all-of-us', 'us', 'All of Us')).toBe('all-of-us-us');
      expect(canonicalizeEntitySlugWithCountry('all-of-us-us', 'us', 'All of Us')).toBe('all-of-us-us');
      expect(canonicalizeEntitySlugWithCountry('end-it', 'it', 'End It')).toBe('end-it-it');
      expect(canonicalizeEntitySlugWithCountry('end-it-it', 'it', 'End It')).toBe('end-it-it');

      // Authentic suffixed homonyms retain their explicit country ISO lock
      expect(isBareDisplayNameIsoCollision('klear-th', 'Klear')).toBe(false);
      expect(resolveCanonicalNodeCountryIso({ entityId: 'klear-th', displayName: 'Klear' })).toBe('th');
      expect(resolveCanonicalNodeCountryIso({ entityId: 'against-me-us', displayName: 'Against Me!' })).toBe('us');
    });

    it('infers origin from artist<->country links for colliding bare peer nodes and preserves shared module parity', () => {
      const nodes: any[] = [
        { id: 'against-me', label: 'Against Me!', type: 'artist', group: 1 },
        { id: 'end-it', label: 'End It', type: 'artist', group: 1 },
        { id: 'over-it', label: 'Over It', type: 'artist', group: 1 },
        { id: 'at-the-drive-in', label: 'At the Drive-In', type: 'artist', group: 1 },
        { id: 'vein-fm', label: 'Vein.fm', type: 'artist', group: 1 },
        { id: 'as-it-is', label: 'As It Is', type: 'artist', group: 1 },
        { id: 'klear-th', label: 'Klear', type: 'artist', group: 1 },
        { id: 'united-states', label: 'United States', type: 'country', group: 2 },
        { id: 'united-kingdom', label: 'United Kingdom', type: 'country', group: 2 },
      ];
      const links: any[] = [
        { source: 'against-me', target: 'united-states', value: 1 },
        { source: 'united-states', target: 'end-it', value: 1 },
        { source: 'over-it', target: 'united-states', value: 1 },
        { source: 'at-the-drive-in', target: 'united-states', value: 1 },
        { source: 'vein-fm', target: 'united-states', value: 1 },
        { source: 'as-it-is', target: 'united-kingdom', value: 1 },
        // Authentic suffixed homonym klear-th must refuse conflicting US country edge
        { source: 'klear-th', target: 'united-states', value: 1 },
      ];

      const inferred = inferNodeOriginsFromCountryLinks(nodes, links);
      expect(inferred).toBe(6);
      expect(nodes.find((n) => n.id === 'against-me').origin).toBe('United States');
      expect(nodes.find((n) => n.id === 'end-it').origin).toBe('United States');
      expect(nodes.find((n) => n.id === 'over-it').origin).toBe('United States');
      expect(nodes.find((n) => n.id === 'at-the-drive-in').origin).toBe('United States');
      expect(nodes.find((n) => n.id === 'vein-fm').origin).toBe('United States');
      expect(nodes.find((n) => n.id === 'as-it-is').origin).toBe('United Kingdom');
      expect(nodes.find((n) => n.id === 'klear-th').origin).toBeUndefined();

      const sharedSrc = fs.readFileSync(path.resolve(__dirname, '../../shared/isoCountries.ts'), 'utf8');
      const fnSrc = fs.readFileSync(path.resolve(__dirname, '../src/shared/isoCountries.ts'), 'utf8');
      expect(fnSrc).toBe(sharedSrc);
    });
  });
});
