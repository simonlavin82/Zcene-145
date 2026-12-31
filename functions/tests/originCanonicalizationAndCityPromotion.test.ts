import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  buildCityOriginNodeId,
  canonicalizeOriginString,
  formatCityCanvasLabel,
  isCityOriginNode,
  parseCanonicalOrigin,
} from '../../shared/originNormalization';
import {
  applyConditionalCityOriginPromotion,
  buildCompositeCanvasGraph,
} from '../../shared/multiSceneUtils';
import { verifyOriginCityMatchesCountry } from '../src/services/originGeoVerifier';
import type { ProjectScene } from '../../types';

const mockGenerateContent = vi.fn();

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
    serverTimestamp: () => 'SERVER_TIMESTAMP',
    increment: (n: number) => n,
    delete: () => 'DELETE',
  },
  Timestamp: {
    now: () => ({ toMillis: () => Date.now() }),
    fromMillis: (ms: number) => ({ toMillis: () => ms }),
  },
}));

import {
  generateOverarchingZineBackend,
  normalizeGraphData,
  validateSeedOriginBackend,
} from '../src/services/curatorService';
import {
  canonicalizeAndPruneSceneGraph,
  canonicalizeCachedProfileOrigin,
  computeStep6OriginSelfHealPatch,
} from '../src/processCurationJob';

function makeScene(partial: Partial<ProjectScene> & { sceneId: string; sceneIndex: number }): ProjectScene {
  return {
    id: partial.sceneId,
    title: partial.title || `Scene ${partial.sceneIndex + 1}`,
    seedArtists: partial.seedArtists || '',
    seedIds: partial.seedIds || [],
    discoveryFilters: partial.discoveryFilters || {},
    graphData: partial.graphData || { nodes: [], links: [] },
    synthesisRationale: partial.synthesisRationale || 'Scene editorial rationale.',
    centerOffset: partial.centerOffset || { x: 1000 + partial.sceneIndex * 1200, y: 1000 },
    status: partial.status || 'completed',
    updatedAt: partial.updatedAt || Date.now(),
    ...partial,
  };
}

describe('v50.12 Canonical City, Country Origin Normalization & Conditional 2+ City Promotion (Backend)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GEMINI_API_KEY = 'test-key';
  });

  describe('shared/originNormalization.ts', () => {
    it('canonicalizes country aliases, strips states/constituent nations, folds metros, and guards Washington, D.C.', () => {
      expect(canonicalizeOriginString('Brooklyn, NY, USA')).toBe('New York, United States');
      expect(canonicalizeOriginString('New York City, USA')).toBe('New York, United States');
      expect(canonicalizeOriginString('Queens, New York, United States')).toBe('New York, United States');
      expect(canonicalizeOriginString('Washington DC, USA')).toBe('Washington, D.C., United States');
      expect(canonicalizeOriginString('Washington, D.C., USA')).toBe('Washington, D.C., United States');
      expect(canonicalizeOriginString('Washington, DC')).toBe('Washington, D.C., United States');
      expect(canonicalizeOriginString('London, England')).toBe('London, United Kingdom');
      expect(canonicalizeOriginString('Camden, London, UK')).toBe('London, United Kingdom');
      expect(canonicalizeOriginString('Glasgow, Scotland')).toBe('Glasgow, United Kingdom');
      expect(canonicalizeOriginString('Baltimore, MD, USA')).toBe('Baltimore, United States');
      expect(canonicalizeOriginString('New Jersey, USA')).toBe('United States');
      expect(canonicalizeOriginString('California, USA')).toBe('United States');
      expect(canonicalizeOriginString('England')).toBe('United Kingdom');
      expect(canonicalizeOriginString('Bay Area, USA')).toBe('United States');
      expect(canonicalizeOriginString('Paris, France / New York City, USA')).toBe('Paris, France / New York, United States');
      expect(canonicalizeOriginString('Singapore, Singapore')).toBe('Singapore');
      expect(canonicalizeOriginString('USA')).toBe('United States');
      expect(canonicalizeOriginString('UK')).toBe('United Kingdom');

      const ny = parseCanonicalOrigin('Brooklyn, NY, USA');
      expect(ny).toEqual({
        formatted: 'New York, United States',
        city: 'New York',
        citySlug: 'new-york',
        cityKey: 'us:new-york',
        countryIso: 'us',
        countryName: 'United States',
        isMultiOrigin: false,
      });

      const dc = parseCanonicalOrigin('Washington DC, USA');
      expect(dc.city).toBe('Washington, D.C.');
      expect(dc.citySlug).toBe('washington-dc');
      expect(dc.cityKey).toBe('us:washington-dc');
      expect(dc.countryName).toBe('United States');

      const multi = parseCanonicalOrigin('Paris, France / New York City, USA');
      expect(multi.isMultiOrigin).toBe(true);
      expect(multi.city).toBeNull();
      expect(multi.cityKey).toBeNull();
    });

    it('formats compact City, CC canvas labels with gb mapped to UK and separates cross-country homonyms', () => {
      expect(formatCityCanvasLabel('Bristol', 'gb')).toBe('Bristol, UK');
      expect(formatCityCanvasLabel('London', 'gb')).toBe('London, UK');
      expect(formatCityCanvasLabel('New York', 'us')).toBe('New York, US');
      expect(formatCityCanvasLabel('Barcelona', 'es')).toBe('Barcelona, ES');
      expect(formatCityCanvasLabel('Athens', 'us')).toBe('Athens, US');
      expect(formatCityCanvasLabel('Athens', 'gr')).toBe('Athens, GR');
      expect(formatCityCanvasLabel('Washington, D.C.', 'us')).toBe('Washington, D.C., US');

      expect(buildCityOriginNodeId('gb', 'bristol')).toBe('origin-city-gb-bristol');
      expect(buildCityOriginNodeId('us', 'athens')).not.toBe(buildCityOriginNodeId('gr', 'athens'));
      expect(isCityOriginNode({ id: 'scene-1::origin-city-gb-bristol', type: 'country' })).toBe(true);
      expect(isCityOriginNode({ id: 'scene-1::united-kingdom', type: 'country', originGranularity: 'country' })).toBe(false);
    });

    it('originGeoVerifier strips wrong-country cities and canonicalizes verified origins', () => {
      const wrongCountry = verifyOriginCityMatchesCountry('Gauting, France', [], 'Igorrr', 'fr');
      expect(wrongCountry.wasStripped).toBe(true);
      expect(wrongCountry.sanitizedOrigin).toBe('France');

      const brooklyn = verifyOriginCityMatchesCountry('Brooklyn, New York, USA', [], 'Madball', 'us');
      expect(brooklyn.wasStripped).toBe(false);
      expect(brooklyn.sanitizedOrigin).toBe('New York, United States');

      const nj = verifyOriginCityMatchesCountry('New Jersey, USA', [], 'Misfits', 'us');
      expect(nj.wasStripped).toBe(false);
      expect(nj.sanitizedOrigin).toBe('United States');
    });
  });

  describe('applyConditionalCityOriginPromotion & buildCompositeCanvasGraph (Option 1)', () => {
    it('promotes Bristol, UK for 2+ artists in one scene, keeps unique Abingdon on United Kingdom, and prunes empty Country nodes', () => {
      const scene1 = makeScene({
        sceneId: 'scene-1',
        sceneIndex: 0,
        seedArtists: 'Portishead',
        seedIds: ['portishead-gb'],
        graphData: {
          nodes: [
            { id: 'portishead-gb', type: 'artist', group: 1, label: 'Portishead', origin: 'Bristol, United Kingdom', isSeed: true },
            { id: 'massive-attack-gb', type: 'artist', group: 1, label: 'Massive Attack', origin: 'Bristol, United Kingdom' },
            { id: 'radiohead-gb', type: 'artist', group: 1, label: 'Radiohead', origin: 'Abingdon, United Kingdom' },
            { id: 'united-kingdom', type: 'country', group: 6, label: 'United Kingdom', origin: 'United Kingdom', originGranularity: 'country' },
          ],
          links: [
            { source: 'portishead-gb', target: 'united-kingdom', value: 1, weight: 0.2 },
            { source: 'massive-attack-gb', target: 'united-kingdom', value: 1, weight: 0.2 },
            { source: 'radiohead-gb', target: 'united-kingdom', value: 1, weight: 0.2 },
            { source: 'portishead-gb', target: 'massive-attack-gb', value: 1, weight: 0.9 },
          ],
        },
      });

      const originalLinkCount = scene1.graphData.links.length;
      const composite = buildCompositeCanvasGraph([scene1]);

      // Non-destructive on input scene
      expect(scene1.graphData.links.length).toBe(originalLinkCount);
      expect(scene1.graphData.nodes.some((n) => isCityOriginNode(n))).toBe(false);

      const bristolNode = composite.nodes.find((n) => n.id === 'scene-1::origin-city-gb-bristol');
      expect(bristolNode).toBeDefined();
      expect(bristolNode?.label).toBe('Bristol, UK');
      expect(bristolNode?.origin).toBe('Bristol, United Kingdom');
      expect(bristolNode?.originGranularity).toBe('city');
      expect(bristolNode?.cityKey).toBe('gb:bristol');

      const ukNode = composite.nodes.find((n) => n.id === 'scene-1::united-kingdom');
      expect(ukNode).toBeDefined();

      // Option 1: promoted artists connect ONLY to Bristol, UK
      const portisheadOriginLinks = composite.links.filter((l) => {
        const s = typeof l.source === 'object' ? l.source.id : l.source;
        const t = typeof l.target === 'object' ? l.target.id : l.target;
        return (s === 'scene-1::portishead-gb' || t === 'scene-1::portishead-gb') &&
          (s.includes('united-kingdom') || t.includes('united-kingdom') || s.includes('origin-city-') || t.includes('origin-city-'));
      });
      expect(portisheadOriginLinks).toHaveLength(1);
      expect(portisheadOriginLinks[0].target).toBe('scene-1::origin-city-gb-bristol');

      // Non-promoted unique city artist stays on United Kingdom
      const radioheadUkLink = composite.links.find((l) => {
        const s = typeof l.source === 'object' ? l.source.id : l.source;
        const t = typeof l.target === 'object' ? l.target.id : l.target;
        return (s === 'scene-1::radiohead-gb' && t === 'scene-1::united-kingdom') ||
          (t === 'scene-1::radiohead-gb' && s === 'scene-1::united-kingdom');
      });
      expect(radioheadUkLink).toBeDefined();

      // When every UK artist promotes, United Kingdom prunes cleanly
      const allBristolScene = makeScene({
        sceneId: 'scene-1',
        sceneIndex: 0,
        seedArtists: 'Portishead',
        seedIds: ['portishead-gb'],
        graphData: {
          nodes: [
            { id: 'portishead-gb', type: 'artist', group: 1, label: 'Portishead', origin: 'Bristol, United Kingdom', isSeed: true },
            { id: 'massive-attack-gb', type: 'artist', group: 1, label: 'Massive Attack', origin: 'Bristol, United Kingdom' },
            { id: 'united-kingdom', type: 'country', group: 6, label: 'United Kingdom' },
          ],
          links: [
            { source: 'portishead-gb', target: 'united-kingdom', value: 1, weight: 0.2 },
            { source: 'massive-attack-gb', target: 'united-kingdom', value: 1, weight: 0.2 },
          ],
        },
      });
      const promotedOnly = applyConditionalCityOriginPromotion([allBristolScene]);
      expect(promotedOnly[0].graphData.nodes.some((n) => n.id === 'united-kingdom')).toBe(false);
      expect(promotedOnly[0].graphData.nodes.some((n) => n.id === 'origin-city-gb-bristol')).toBe(true);
    });

    it('promotes cross-scene shared cities (1 + 1 distinct artists) and blocks duplicate-artist inflation', () => {
      const s1 = makeScene({
        sceneId: 'scene-1',
        sceneIndex: 0,
        seedIds: ['portishead-gb'],
        graphData: {
          nodes: [
            { id: 'portishead-gb', type: 'artist', group: 1, label: 'Portishead', origin: 'Bristol, United Kingdom', isSeed: true },
            { id: 'united-kingdom', type: 'country', group: 6, label: 'United Kingdom' },
          ],
          links: [{ source: 'portishead-gb', target: 'united-kingdom', value: 1, weight: 0.2 }],
        },
      });
      const s2Distinct = makeScene({
        sceneId: 'scene-2',
        sceneIndex: 1,
        seedIds: ['idles-gb'],
        graphData: {
          nodes: [
            { id: 'idles-gb', type: 'artist', group: 1, label: 'Idles', origin: 'Bristol, United Kingdom', isSeed: true },
            { id: 'united-kingdom', type: 'country', group: 6, label: 'United Kingdom' },
          ],
          links: [{ source: 'idles-gb', target: 'united-kingdom', value: 1, weight: 0.2 }],
        },
      });

      const promotedCross = buildCompositeCanvasGraph([s1, s2Distinct]);
      expect(promotedCross.nodes.some((n) => n.id === 'scene-1::origin-city-gb-bristol')).toBe(true);
      expect(promotedCross.nodes.some((n) => n.id === 'scene-2::origin-city-gb-bristol')).toBe(true);

      // Anti-inflation: exact same artist portishead-gb in both scenes counts as 1
      const s2Duplicate = makeScene({
        sceneId: 'scene-2',
        sceneIndex: 1,
        seedIds: ['portishead-gb'],
        graphData: {
          nodes: [
            { id: 'portishead-gb', type: 'artist', group: 1, label: 'Portishead', origin: 'Bristol, United Kingdom', isSeed: true },
            { id: 'united-kingdom', type: 'country', group: 6, label: 'United Kingdom' },
          ],
          links: [{ source: 'portishead-gb', target: 'united-kingdom', value: 1, weight: 0.2 }],
        },
      });

      const notPromoted = buildCompositeCanvasGraph([s1, s2Duplicate]);
      expect(notPromoted.nodes.some((n) => isCityOriginNode(n))).toBe(false);
      expect(notPromoted.nodes.some((n) => n.id === 'scene-1::united-kingdom')).toBe(true);
      expect(notPromoted.nodes.some((n) => n.id === 'scene-2::united-kingdom')).toBe(true);
    });

    it('prevents band-name collisions (Boston) and keeps cross-country homonyms (Athens, US vs Athens, GR) separate', () => {
      const scene = makeScene({
        sceneId: 'scene-1',
        sceneIndex: 0,
        seedIds: ['boston-us'],
        graphData: {
          nodes: [
            { id: 'boston-us', type: 'artist', group: 1, label: 'Boston', origin: 'Boston, United States', isSeed: true },
            { id: 'converge-us', type: 'artist', group: 1, label: 'Converge', origin: 'Boston, United States' },
            { id: 'rem-us', type: 'artist', group: 1, label: 'R.E.M.', origin: 'Athens, United States' },
            { id: 'rotting-christ-gr', type: 'artist', group: 1, label: 'Rotting Christ', origin: 'Athens, Greece' },
            { id: 'united-states', type: 'country', group: 6, label: 'United States' },
            { id: 'greece', type: 'country', group: 6, label: 'Greece' },
          ],
          links: [
            { source: 'boston-us', target: 'united-states', value: 1, weight: 0.2 },
            { source: 'converge-us', target: 'united-states', value: 1, weight: 0.2 },
            { source: 'rem-us', target: 'united-states', value: 1, weight: 0.2 },
            { source: 'rotting-christ-gr', target: 'greece', value: 1, weight: 0.2 },
          ],
        },
      });

      const composite = buildCompositeCanvasGraph([scene]);
      expect(composite.nodes.some((n) => n.id === 'scene-1::boston-us' && n.type === 'artist')).toBe(true);
      expect(composite.nodes.some((n) => n.id === 'scene-1::origin-city-us-boston' && n.label === 'Boston, US')).toBe(true);
      // 1 Athens, US + 1 Athens, GR must NOT combine to promote Athens
      expect(composite.nodes.some((n) => n.id.includes('athens'))).toBe(false);
    });

    it('canonicalizeAndPruneSceneGraph preserves promoted city Origin nodes and normalizeGraphData preserves country labels', () => {
      const cleaned = canonicalizeAndPruneSceneGraph(
        {
          nodes: [
            { id: 'portishead-gb', type: 'artist', label: 'Portishead', origin: 'Bristol, United Kingdom' },
            { id: 'massive-attack-gb', type: 'artist', label: 'Massive Attack', origin: 'Bristol, United Kingdom' },
            {
              id: 'origin-city-gb-bristol',
              canonicalId: 'origin-city-gb-bristol',
              type: 'country',
              label: 'Bristol, UK',
              origin: 'Bristol, United Kingdom',
              originGranularity: 'city',
              cityKey: 'gb:bristol',
            },
          ],
          links: [
            { source: 'portishead-gb', target: 'origin-city-gb-bristol', value: 1, weight: 0.2 },
            { source: 'massive-attack-gb', target: 'origin-city-gb-bristol', value: 1, weight: 0.2 },
          ],
        },
        new Set(['portishead-gb'])
      );
      expect(cleaned.nodes.some((n) => n.id === 'origin-city-gb-bristol')).toBe(true);

      const normalized = normalizeGraphData({
        nodes: [
          {
            id: 'origin-city-gb-bristol',
            type: 'country',
            label: 'Bristol, UK',
            origin: 'Bristol, United Kingdom',
            group: 6,
          },
        ],
        links: [],
      });
      expect(normalized.nodes[0].label).toBe('Bristol, UK');
    });
  });

  describe('Column 3 Overarching Zine & Pre-Flight Origin Canonicalization', () => {
    it('generateOverarchingZineBackend passes canonical origin on validEntities without promoted-city flags', async () => {
      mockGenerateContent.mockResolvedValueOnce({
        text: JSON.stringify({
          overarchingRationale:
            'Bristol trip-hop and New York hardcore share late-night urban grit and DIY independence.\n\n' +
            'Across two decades, **Portishead**, **Massive Attack**, **Madball**, and **Agnostic Front** built distinct coastal ecosystems.\n\n' +
            'Each scene translated city concrete into tactile rhythmic tension, pairing **Mo Wax** and **Roadrunner** aesthetics.\n\n' +
            'Core scene pillars:\n* **Portishead** carved cinematic space out of Bristol.\n* **Madball** sharpened New York hardcore velocity.\n* Both scenes rewarded unflinching regional identity.',
          crossSceneBridges: [],
        }),
        usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 100, totalTokenCount: 200 },
      });

      const scenes: ProjectScene[] = [
        makeScene({
          sceneId: 'scene-1',
          sceneIndex: 0,
          seedArtists: 'Portishead',
          seedIds: ['portishead-gb'],
          graphData: {
            nodes: [
              { id: 'portishead-gb', type: 'artist', group: 1, label: 'Portishead', origin: 'Bristol, UK', isSeed: true },
            ],
            links: [],
          },
        }),
        makeScene({
          sceneId: 'scene-2',
          sceneIndex: 1,
          seedArtists: 'Madball',
          seedIds: ['madball-us'],
          graphData: {
            nodes: [
              { id: 'madball-us', type: 'artist', group: 1, label: 'Madball', origin: 'Brooklyn, USA', isSeed: true },
            ],
            links: [],
          },
        }),
      ];

      await generateOverarchingZineBackend(scenes, {});
      expect(mockGenerateContent).toHaveBeenCalledTimes(1);
      const sentPrompt = String(mockGenerateContent.mock.calls[0][0].contents);
      expect(sentPrompt).toContain('"origin": "Bristol, United Kingdom"');
      expect(sentPrompt).toContain('"origin": "New York, United States"');
      expect(sentPrompt).not.toContain('originGranularity');
      expect(sentPrompt).not.toContain('origin-city-');
    });

    it('validateSeedOriginBackend canonicalizes primary and collision origin strings', async () => {
      mockGenerateContent.mockResolvedValueOnce({
        text: JSON.stringify({
          isValid: true,
          correctedInput: false,
          hasCollision: true,
          primary: {
            id: 'Madball',
            origin: 'Brooklyn, NY, USA',
            genre: 'Hardcore Punk',
            disambiguationSnippet: 'New York hardcore band formed in 1988.',
            foundedYear: '1988',
            knownReleases: [{ title: 'Set It Off', year: '1994' }],
          },
          collisions: [
            {
              id: 'Madball',
              origin: 'London, England',
              genre: 'Indie Rock',
              disambiguationSnippet: 'British band.',
              foundedYear: '2001',
              knownReleases: [{ title: 'Debut', year: '2002' }],
            },
          ],
        }),
        usageMetadata: { promptTokenCount: 50, candidatesTokenCount: 50, totalTokenCount: 100 },
      });

      const res = await validateSeedOriginBackend('Madball');
      expect(res.origin).toBe('New York, United States');
      expect(res.candidates?.[0].origin).toBe('New York, United States');
      expect(res.candidates?.[1].origin).toBe('London, United Kingdom');
    });

    it('self-heals legacy cached label and artist origins on cache hit and emits minimal Step 6 Firestore patch', () => {
      const revelationProfile = {
        summary: 'Revelation Records shaped late-80s and 90s hardcore across the East Coast and beyond.',
        details: { artist: 'Revelation', origin: 'New Haven, USA', genre: 'Hardcore Punk', founded: '1987' },
        imageUrl: null,
      };
      const healedRev = canonicalizeCachedProfileOrigin(revelationProfile, null, 'Revelation');
      expect(healedRev.didChange).toBe(true);
      expect(healedRev.previousOrigin).toBe('New Haven, USA');
      expect(healedRev.canonicalOrigin).toBe('New Haven, United States');
      expect(healedRev.profile.details.origin).toBe('New Haven, United States');
      expect(revelationProfile.details.origin).toBe('New Haven, USA');

      const epitaphProfile = {
        summary: 'Epitaph Records anchored Southern California melodic punk and hardcore.',
        details: { artist: 'Epitaph', origin: 'Los Angeles, USA', genre: 'Punk Rock', founded: '1980' },
        imageUrl: null,
      };
      const healedEpi = canonicalizeCachedProfileOrigin(epitaphProfile, null, 'Epitaph');
      expect(healedEpi.didChange).toBe(true);
      expect(healedEpi.canonicalOrigin).toBe('Los Angeles, United States');

      const brooklynArtist = {
        summary: 'New York hardcore institution formed in the late 1980s.',
        details: { artist: 'Madball', origin: 'Brooklyn, NY, USA', genre: 'Hardcore Punk', founded: '1988' },
      };
      const healedArtist = canonicalizeCachedProfileOrigin(brooklynArtist, 'us', 'Madball');
      expect(healedArtist.didChange).toBe(true);
      expect(healedArtist.canonicalOrigin).toBe('New York, United States');

      // Step 6 patch for structured object doc
      const objPatch = computeStep6OriginSelfHealPatch(
        { detailsCache: revelationProfile },
        healedRev.profile,
        null
      );
      expect(objPatch).toEqual({ 'detailsCache.details.origin': 'New Haven, United States' });

      // Step 6 patch for legacy stringified detailsCache doc
      const strPatch = computeStep6OriginSelfHealPatch(
        { detailsCache: JSON.stringify(epitaphProfile) },
        healedEpi.profile,
        null
      );
      expect(typeof strPatch.detailsCache).toBe('string');
      expect(JSON.parse(strPatch.detailsCache).details.origin).toBe('Los Angeles, United States');

      // Already canonical -> empty patch
      expect(
        computeStep6OriginSelfHealPatch(
          { detailsCache: healedRev.profile },
          healedRev.profile,
          null
        )
      ).toEqual({});
    });
  });
});
