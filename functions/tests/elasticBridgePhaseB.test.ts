import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'fs';
import path from 'path';

const mockGenerateContent = vi.hoisted(() => vi.fn());

vi.mock('@google/genai', () => ({
  GoogleGenAI: class MockGoogleGenAI {
    models = { generateContent: mockGenerateContent };
  },
  Type: {
    OBJECT: 'OBJECT',
    ARRAY: 'ARRAY',
    STRING: 'STRING',
    NUMBER: 'NUMBER',
    BOOLEAN: 'BOOLEAN',
  },
  ThinkingLevel: {
    LOW: 'LOW',
    MINIMAL: 'MINIMAL',
    MEDIUM: 'MEDIUM',
    HIGH: 'HIGH',
  },
}));

import {
  buildFlankingBridgeRosterContext,
  remapAndPruneBridgeAfterStep2,
  stripHeavyScenePayloadsForChainedJob,
} from '../src/processCurationJob';
import {
  ELASTIC_BRIDGE_RESPONSE_SCHEMA,
  GENERATE_ELASTIC_BRIDGE_PROMPT_TEMPLATE,
  GENERATE_MULTI_SEED_GRAPH_PROMPT_TEMPLATE,
  generateElasticBridgeGraphBackend,
  generateOverarchingZineBackend,
  generateRootsBreakdownBackend,
  sanitizeElasticBridgeTopology,
} from '../src/services/curatorService';
import {
  createEmptyProjectScene,
  mergeCrossSceneLinks,
  normalizeProjectScene,
} from '../src/shared/multiSceneUtils';
import {
  extractAllowedZineNarrationTextsFromDoc,
  prepareZineNarrationText,
  sanitizeZineEditorialMarkdown,
} from '../src/shared/zineAudioText';
import { computeUncompletedScenesRefundCost } from '../src/tokenWallet';
import type { CrossSceneLink, ProjectScene } from '../src/types';

const makeScene = (
  index: number,
  seedName: string,
  artists: Array<{ id: string; label: string; origin?: string }>,
  labels: Array<{ id: string; label: string }> = [],
  overrides: Partial<ProjectScene> = {}
): ProjectScene =>
  normalizeProjectScene(
    {
      ...createEmptyProjectScene(index, seedName),
      seedIds: [artists[0].id],
      seedArtistIds: [artists[0].id],
      curatedSeedArtists: seedName,
      status: 'completed',
      graphData: {
        nodes: [
          ...artists.map((a, i) => ({
            id: `scene-${index + 1}::${a.id}`,
            canonicalId: a.id,
            label: a.label,
            type: 'artist' as const,
            origin: a.origin || 'USA',
            group: i === 0 ? 0 : 1,
            isSeed: i === 0,
          })),
          ...labels.map((l) => ({
            id: `scene-${index + 1}::${l.id}`,
            canonicalId: l.id,
            label: l.label,
            type: 'label' as const,
            origin: 'USA',
            group: 2,
          })),
          {
            id: `scene-${index + 1}::1994`,
            canonicalId: '1994',
            label: '1994',
            type: 'founded' as const,
            group: 3,
          },
          {
            id: `scene-${index + 1}::post-hardcore`,
            canonicalId: 'post-hardcore',
            label: 'Post-Hardcore',
            type: 'genre' as const,
            group: 4,
          },
        ],
        links: [],
      },
      ...overrides,
    },
    index
  );

describe('Phase B: Context-Aware Elastic (0..8) Bridge Curation, Remapping & Lean Handoff', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GEMINI_API_KEY = 'test-key';
  });

  describe('Flanking roster context & 5-scene board cross-bridge exclusion', () => {
    it('loads S3 + S5 for B2 and excludes B1 net-new canonical IDs on a 5-scene board', () => {
      const s1 = makeScene(
        0,
        'Radiohead',
        [
          { id: 'radiohead-gb', label: 'Radiohead', origin: 'UK' },
          { id: 'portishead-gb', label: 'Portishead', origin: 'UK' },
        ],
        [{ id: 'parlophone', label: 'Parlophone' }]
      );
      const b1 = makeScene(
        1,
        'Radiohead::Madball',
        [{ id: 'quicksand-us', label: 'Quicksand', origin: 'USA' }],
        [{ id: 'revelation-records', label: 'Revelation Records' }],
        {
          isAutoBridge: true,
          bridgeSourceSceneIds: ['scene-1', 'scene-3'],
          bridgeOutcome: 'populated',
          customName: 'Bridge Scene 1',
        }
      );
      const s3 = makeScene(
        2,
        'Madball',
        [
          { id: 'madball-us', label: 'Madball', origin: 'USA' },
          { id: 'agnostic-front-us', label: 'Agnostic Front', origin: 'USA' },
        ],
        [{ id: 'roadrunner-records', label: 'Roadrunner Records' }]
      );
      const b2 = normalizeProjectScene(
        {
          ...createEmptyProjectScene(3, 'Madball::Mogwai'),
          seedIds: ['madball-us', 'mogwai-gb'],
          isAutoBridge: true,
          bridgeSourceSceneIds: ['scene-3', 'scene-5'],
          customName: 'Bridge Scene 2',
          status: 'idle',
        },
        3
      );
      const s5 = makeScene(
        4,
        'Mogwai',
        [
          { id: 'mogwai-gb', label: 'Mogwai', origin: 'UK' },
          { id: 'slime-gb', label: 'Slint', origin: 'USA' },
        ],
        [{ id: 'chemikal-underground', label: 'Chemikal Underground' }]
      );

      const ctxB2 = buildFlankingBridgeRosterContext('scene-4', [s1, b1, s3, b2, s5]);
      expect(ctxB2).toBeDefined();
      expect(ctxB2?.leftScene.sceneId).toBe('scene-3');
      expect(ctxB2?.rightScene.sceneId).toBe('scene-5');
      expect(ctxB2?.excludedCanonicalIds).toContain('madball-us');
      expect(ctxB2?.excludedCanonicalIds).toContain('mogwai-gb');
      expect(ctxB2?.excludedCanonicalIds).toContain('roadrunner');
      // 5-scene safeguard: B1 net-new artist & label are excluded from B2
      expect(ctxB2?.excludedCanonicalIds).toContain('quicksand-us');
      expect(ctxB2?.excludedCanonicalIds).toContain('revelation');
    });
  });

  describe('Elastic sanitizer, anti-hallucination gates, and <= 8 cap', () => {
    it('strips excluded duplicates, caps artists at 8, removes orphan metadata, and drops fabricated anchors', () => {
      const s1 = makeScene(0, 'Radiohead', [{ id: 'radiohead-gb', label: 'Radiohead', origin: 'UK' }]);
      const b1 = normalizeProjectScene(
        {
          ...createEmptyProjectScene(1, 'Radiohead::Madball'),
          isAutoBridge: true,
          bridgeSourceSceneIds: ['scene-1', 'scene-3'],
          status: 'idle',
        },
        1
      );
      const s3 = makeScene(2, 'Madball', [{ id: 'madball-us', label: 'Madball', origin: 'USA' }]);
      const ctx = buildFlankingBridgeRosterContext('scene-2', [s1, b1, s3])!;

      const extraArtists = Array.from({ length: 10 }, (_, idx) => ({
        id: `bridge-band-${idx + 1}-us`,
        type: 'artist',
        group: 1,
        label: `Bridge Band ${idx + 1}`,
        origin: 'USA',
      }));

      const result = sanitizeElasticBridgeTopology({
        targetSceneId: 'scene-2',
        bridgeContext: ctx,
        directConnection: false,
        rawGraph: {
          nodes: [
            { id: 'radiohead-gb', type: 'artist', group: 1, label: 'Radiohead', origin: 'UK' }, // excluded duplicate!
            ...extraArtists,
            { id: 'orphan-genre', type: 'genre', group: 2, label: 'Orphan Genre' },
            { id: 'kept-genre', type: 'genre', group: 2, label: 'Post-Hardcore' },
          ],
          links: [
            { source: 'radiohead-gb', target: 'orphan-genre', value: 1, forwardContext: 'shaped sound of', inverseContext: 'was shaped by' },
            { source: 'bridge-band-1-us', target: 'kept-genre', value: 1, forwardContext: 'defined late-90s wave of', inverseContext: 'included landmark work by' },
          ],
        },
        rawCrossSceneAnchors: [
          {
            bridgeEntityId: 'bridge-band-1-us',
            targetSceneId: 'scene-1',
            targetCanonicalId: 'radiohead-gb',
            forwardContext: 'opened UK arena dates for',
            inverseContext: 'invited on European tour',
            weight: 0.82,
          },
          {
            bridgeEntityId: 'bridge-band-1-us',
            targetSceneId: 'scene-3',
            targetCanonicalId: 'fabricated-nonexistent-us', // MUST BE REJECTED
            forwardContext: 'shared studio sessions with',
            inverseContext: 'recorded split seven-inch with',
            weight: 0.75,
          },
          {
            bridgeEntityId: 'bridge-band-2-us',
            targetSceneId: 'scene-99', // OUT OF RANGE, MUST BE REJECTED
            targetCanonicalId: 'madball-us',
            forwardContext: 'shared underground bills with',
            inverseContext: 'toured regional clubs with',
            weight: 0.7,
          },
        ],
      });

      expect(result.strippedDuplicateIds).toContain('radiohead-gb');
      const artistNodes = result.graphData.nodes.filter((n) => n.type === 'artist');
      expect(artistNodes).toHaveLength(8);
      expect(result.graphData.nodes.some((n) => n.id === 'radiohead-gb')).toBe(false);
      expect(result.graphData.nodes.some((n) => n.id === 'orphan-genre')).toBe(false);
      expect(result.graphData.nodes.some((n) => n.id === 'kept-genre')).toBe(true);
      expect(result.rejectedAnchorCount).toBe(2);
      expect(result.bridgeCrossSceneLinks).toHaveLength(1);
      expect(result.bridgeCrossSceneLinks[0].sourceNodeId).toBe('scene-2::bridge-band-1-us');
      expect(result.bridgeCrossSceneLinks[0].targetNodeId).toBe('scene-1::radiohead-gb');
      expect(result.bridgeCrossSceneLinks[0].bridgeType).toBe('sonic_lineage');
    });
  });

  describe('Safeguard #2: Post-Step-2 canonical ID remapping & alias re-check', () => {
    it('remaps pre-ISO bridgeEntityId anchors to post-Step-2 canonical IDs and strips resolved flanking aliases', () => {
      const remapped = remapAndPruneBridgeAfterStep2({
        targetSceneId: 'scene-2',
        excludedCanonicalIds: ['radiohead-gb', 'radiohead', 'madball-us', 'madball'],
        artistIdRewriteMap: new Map([
          ['quicksand', 'quicksand-us'],
          ['the-radioheads', 'radiohead-gb'],
        ]),
        labelIdRewriteMap: new Map(),
        finalGraph: {
          nodes: [
            { id: 'quicksand-us', type: 'artist', label: 'Quicksand', group: 1 },
            { id: 'radiohead-gb', type: 'artist', label: 'Radiohead', group: 1 }, // alias resolved to flanking entity!
            { id: 'alias-genre', type: 'genre', label: 'Alt Rock', group: 2 },
          ],
          links: [
            { source: 'radiohead-gb', target: 'alias-genre', value: 1 },
          ],
        },
        bridgeCrossSceneLinks: [
          {
            id: 'scene-2::quicksand--scene-3::madball-us',
            sourceSceneId: 'scene-2',
            targetSceneId: 'scene-3',
            sourceNodeId: 'scene-2::quicksand',
            targetNodeId: 'scene-3::madball-us',
            sourceCanonicalId: 'quicksand', // pre-ISO ID!
            targetCanonicalId: 'madball-us',
            bridgeType: 'sonic_lineage',
            forwardContext: 'shared hardcore touring circuits with',
            inverseContext: 'influenced heavy riffing of',
            weight: 0.85,
          },
          {
            id: 'scene-2::the-radioheads--scene-1::radiohead-gb',
            sourceSceneId: 'scene-2',
            targetSceneId: 'scene-1',
            sourceNodeId: 'scene-2::the-radioheads',
            targetNodeId: 'scene-1::radiohead-gb',
            sourceCanonicalId: 'the-radioheads', // resolved to excluded radiohead-gb -> MUST BE PRUNED!
            targetCanonicalId: 'radiohead-gb',
            bridgeType: 'sonic_lineage',
            forwardContext: 'echoed vocal phrasing of',
            inverseContext: 'inspired early demos by',
            weight: 0.72,
          },
        ],
      });

      expect(remapped.strippedPostStep2Ids).toContain('radiohead-gb');
      expect(remapped.remainingArtistCount).toBe(1);
      expect(remapped.finalGraph.nodes.map((n) => n.id)).toEqual(['quicksand-us']);
      expect(remapped.bridgeCrossSceneLinks).toHaveLength(1);
      expect(remapped.bridgeCrossSceneLinks[0].sourceCanonicalId).toBe('quicksand-us');
      expect(remapped.bridgeCrossSceneLinks[0].sourceNodeId).toBe('scene-2::quicksand-us');
      expect(remapped.bridgeCrossSceneLinks[0].targetNodeId).toBe('scene-3::madball-us');
    });
  });

  describe('Dedicated elastic Bridge prompt, Direct Connection TTS parity & 5-link cap exemption', () => {
    it('routes generateElasticBridgeGraphBackend through ELASTIC_BRIDGE_RESPONSE_SCHEMA without em-dashes', async () => {
      const s1 = makeScene(0, 'Miles Davis', [{ id: 'miles-davis-us', label: 'Miles Davis', origin: 'USA' }]);
      const b1 = normalizeProjectScene(
        { ...createEmptyProjectScene(1, 'Miles Davis::Willie Nelson'), isAutoBridge: true, bridgeSourceSceneIds: ['scene-1', 'scene-3'], status: 'idle' },
        1
      );
      const s3 = makeScene(2, 'Willie Nelson', [{ id: 'willie-nelson-us', label: 'Willie Nelson', origin: 'USA' }]);
      const ctx = buildFlankingBridgeRosterContext('scene-2', [s1, b1, s3])!;

      mockGenerateContent.mockResolvedValueOnce({
        text: JSON.stringify({
          directConnection: true,
          directConnectionReason: 'Both catalogs already connect directly through late-60s studio circles.',
          nodes: [],
          links: [],
          crossSceneAnchors: [],
        }),
        usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 50, totalTokenCount: 150 },
      });

      const out = await generateElasticBridgeGraphBackend(ctx);
      const callArgs = mockGenerateContent.mock.calls[0][0];
      expect(callArgs.config.systemInstruction).toBe(GENERATE_ELASTIC_BRIDGE_PROMPT_TEMPLATE);
      expect(callArgs.config.systemInstruction).not.toBe(GENERATE_MULTI_SEED_GRAPH_PROMPT_TEMPLATE);
      expect(callArgs.config.responseSchema).toBe(ELASTIC_BRIDGE_RESPONSE_SCHEMA);
      expect(callArgs.config.systemInstruction).not.toContain('\u2014');
      expect(out.directConnection).toBe(true);
      expect(out.graphData.nodes).toEqual([]);
    });

    it('passes TTS narration parity for a 0-node Direct Connection Step 3A editorial', async () => {
      const editorial =
        '**Miles Davis** and **Willie Nelson** share direct late-60s studio lineage across Columbia crossover sessions, leaving zero gap that needs filler bridge bands.';
      mockGenerateContent.mockResolvedValueOnce({
        text: JSON.stringify({
          sceneName: 'Direct Link',
          editorialMarkdown: editorial,
          artistSnippets: [],
        }),
      });

      const breakdown = await generateRootsBreakdownBackend(
        'Miles Davis::Willie Nelson',
        [],
        undefined,
        {},
        [],
        [],
        {
          siblingSceneDescriptions: ['Modal Jazz (Miles Davis)', 'Outlaw Country (Willie Nelson)'],
          crossoverArtists: [],
          crossoverLabels: [],
          duplicatedArtists: [],
          isDirectConnection: true,
          directConnectionReason: 'Direct studio crossover lineage.',
          sharedFlankingEntities: ['Columbia Records'],
          isZeroDuplicateBridge: true,
        }
      );

      expect(breakdown?.editorialMarkdown).toBe(editorial);
      const directScene = normalizeProjectScene(
        {
          ...createEmptyProjectScene(1, 'Miles Davis::Willie Nelson'),
          isAutoBridge: true,
          bridgeSourceSceneIds: ['scene-1', 'scene-3'],
          bridgeOutcome: 'direct_connection',
          status: 'completed',
          synthesisRationale: breakdown!.editorialMarkdown,
          graphData: { nodes: [], links: [] },
        },
        1
      );
      const allowed = extractAllowedZineNarrationTextsFromDoc({ scenes: JSON.stringify([directScene]) });
      const clientExpected = prepareZineNarrationText(sanitizeZineEditorialMarkdown(editorial, 0));
      expect(allowed.has(clientExpected)).toBe(true);
    });

    it('merges B1 (4) + B2 (4) bridgeCrossSceneLinks exempt from Step 3B 5-link AI cap (13 total)', async () => {
      const makeAnchor = (bId: string, tScene: string, tCanon: string, idx: number): CrossSceneLink => ({
        id: `${bId}::a${idx}--${tScene}::${tCanon}`,
        sourceSceneId: bId,
        targetSceneId: tScene,
        sourceNodeId: `${bId}::a${idx}`,
        targetNodeId: `${tScene}::${tCanon}`,
        sourceCanonicalId: `a${idx}`,
        targetCanonicalId: tCanon,
        bridgeType: 'sonic_lineage',
        forwardContext: 'shared studio touring circuit with',
        inverseContext: 'influenced rhythm section of',
        weight: 0.8,
      });

      const s1 = makeScene(0, 'A', [{ id: 'a-root', label: 'A Root' }, { id: 'a-peer', label: 'A Peer' }]);
      const b1Links = [1, 2, 3, 4].map((i) => makeAnchor('scene-2', i <= 2 ? 'scene-1' : 'scene-3', i <= 2 ? 'a-root' : 'c-root', i));
      const b1 = makeScene(1, 'A::C', [1, 2, 3, 4].map((i) => ({ id: `a${i}`, label: `B1 Act ${i}` })), [], {
        isAutoBridge: true,
        bridgeSourceSceneIds: ['scene-1', 'scene-3'],
        bridgeCrossSceneLinks: b1Links,
      });
      const s3 = makeScene(2, 'C', [{ id: 'c-root', label: 'C Root' }, { id: 'c-peer', label: 'C Peer' }]);
      const b2Links = [5, 6, 7, 8].map((i) => makeAnchor('scene-4', i <= 6 ? 'scene-3' : 'scene-5', i <= 6 ? 'c-root' : 'e-root', i));
      const b2 = makeScene(3, 'C::E', [5, 6, 7, 8].map((i) => ({ id: `a${i}`, label: `B2 Act ${i}` })), [], {
        isAutoBridge: true,
        bridgeSourceSceneIds: ['scene-3', 'scene-5'],
        bridgeCrossSceneLinks: b2Links,
      });
      const s5 = makeScene(4, 'E', [{ id: 'e-root', label: 'E Root' }, { id: 'e-peer', label: 'E Peer' }]);

      const aiLinks = [
        { sourceSceneId: 'scene-1', targetSceneId: 'scene-3', sourceCanonicalId: 'a-root', targetCanonicalId: 'c-root', forwardContext: 'shaped heavy cadence of', inverseContext: 'absorbed guitar tones from', weight: 0.7 },
        { sourceSceneId: 'scene-1', targetSceneId: 'scene-3', sourceCanonicalId: 'a-peer', targetCanonicalId: 'c-peer', forwardContext: 'toured regional clubs with', inverseContext: 'opened club bills for', weight: 0.65 },
        { sourceSceneId: 'scene-3', targetSceneId: 'scene-5', sourceCanonicalId: 'c-root', targetCanonicalId: 'e-root', forwardContext: 'paved festival path for', inverseContext: 'drew loud dynamics from', weight: 0.72 },
        { sourceSceneId: 'scene-3', targetSceneId: 'scene-5', sourceCanonicalId: 'c-peer', targetCanonicalId: 'e-peer', forwardContext: 'recorded raw demos alongside', inverseContext: 'shared studio space with', weight: 0.68 },
        { sourceSceneId: 'scene-1', targetSceneId: 'scene-5', sourceCanonicalId: 'a-root', targetCanonicalId: 'e-root', forwardContext: 'inspired atmospheric scale of', inverseContext: 'reworked tonal palette from', weight: 0.6 },
      ];

      mockGenerateContent.mockResolvedValueOnce({
        text: JSON.stringify({
          overarchingRationale: 'Paragraph one.\n\nParagraph two.\n\nParagraph three.\n\nSynthesis:\n* **A Root** and **A Peer** led the first wing.\n* **C Root** and **C Peer** anchored the middle.\n* **E Root**, **E Peer**, **B1 Act 1**, and **B2 Act 5** completed the arc.',
          crossSceneBridges: aiLinks,
        }),
      });

      const oz = await generateOverarchingZineBackend([s1, b1, s3, b2, s5], {});
      expect(oz.crossSceneLinks.filter((l) => l.bridgeType === 'sonic_lineage')).toHaveLength(13);
      expect(mergeCrossSceneLinks(b1Links, b2Links)).toHaveLength(8);
    });
  });

  describe('Safeguard #3: Lean Baton Handoff payload & authoritative refund safety', () => {
    it('strips heavy graphData on chained job payloads while tokenWallet reads authoritative project doc scenes', () => {
      const s1 = makeScene(0, 'Radiohead', [{ id: 'radiohead-gb', label: 'Radiohead' }]);
      const b1 = normalizeProjectScene(
        {
          ...createEmptyProjectScene(1, 'Radiohead::Madball'),
          isAutoBridge: true,
          bridgeSourceSceneIds: ['scene-1', 'scene-3'],
          status: 'idle',
        },
        1
      );
      const s3 = makeScene(2, 'Madball', [{ id: 'madball-us', label: 'Madball' }]);

      const stripped = stripHeavyScenePayloadsForChainedJob([s1, b1, s3]);
      expect(stripped[0].graphData.nodes).toEqual([]);
      expect(stripped[2].graphData.nodes).toEqual([]);
      expect(stripped[1].isAutoBridge).toBe(true);
      expect(stripped[1].bridgeSourceSceneIds).toEqual(['scene-1', 'scene-3']);

      // Refund evaluated against authoritative project doc scenes preserves completed S1/S3 -> 0T refund for bundled bridge!
      const refundAuthoritative = computeUncompletedScenesRefundCost({
        scenes: [s1, b1, s3],
        targetSceneId: 'scene-2',
        batchHasPaidNonBridgeScene: true,
      });
      expect(refundAuthoritative).toBe(0);

      // Verify tokenWallet.ts recoverStaleCurationLock reads authoritative users/{uid}/projects/{projectId}.scenes
      const walletSrc = fs.readFileSync(path.resolve(__dirname, '../src/tokenWallet.ts'), 'utf8');
      expect(walletSrc).toContain('const scenes = parseProjectScenes(pData.scenes);');
      expect(walletSrc).toContain('hasCompletedScenes = scenes.some((s: any) => isSceneCuratedOrCompleted(s));');
    });
  });
});
