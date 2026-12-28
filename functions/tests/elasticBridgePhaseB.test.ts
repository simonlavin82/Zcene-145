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
  detectSeveredBridgeFlanks,
  remapAndPruneBridgeAfterStep2,
  resolveStep4BGenreTarget,
  selectWinningBridgeDraft,
  stripHeavyScenePayloadsForChainedJob,
} from '../src/processCurationJob';
import {
  ELASTIC_BRIDGE_RESPONSE_SCHEMA,
  GENERATE_ELASTIC_BRIDGE_PROMPT_TEMPLATE,
  GENERATE_MULTI_SEED_GRAPH_PROMPT_TEMPLATE,
  assessOverarchingZineQuality,
  detectEditorialEchoOverlap,
  evaluateGenreMatch,
  filterConflatedArtistCollections,
  findCorroboratedSoundtrackCollections,
  findUnanchoredPopulatedBridgeFlanks,
  generateElasticBridgeGraphBackend,
  generateOverarchingZineBackend,
  generateRootsBreakdownBackend,
  isCatalogCorroboratedNonHostileGenre,
  reconcileDiscographyWithITunes,
  sanitizeElasticBridgeTopology,
  selectBestArtistArtworkWithCollection,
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
    it('allows direct_connection on Attempt 1 ONLY when flanking scenes share an artist', async () => {
      const s1 = makeScene(0, 'Miles Davis', [
        { id: 'miles-davis-us', label: 'Miles Davis', origin: 'USA' },
        { id: 'shared-act-us', label: 'Shared Act', origin: 'USA' },
      ]);
      const b1 = normalizeProjectScene(
        { ...createEmptyProjectScene(1, 'Miles Davis::Willie Nelson'), isAutoBridge: true, bridgeSourceSceneIds: ['scene-1', 'scene-3'], status: 'idle' },
        1
      );
      const s3 = makeScene(2, 'Willie Nelson', [
        { id: 'willie-nelson-us', label: 'Willie Nelson', origin: 'USA' },
        { id: 'shared-act-us', label: 'Shared Act', origin: 'USA' },
      ]);
      const ctx = buildFlankingBridgeRosterContext('scene-2', [s1, b1, s3])!;
      expect(ctx.existingSharedArtists).toContain('Shared Act');

      mockGenerateContent.mockResolvedValueOnce({
        text: JSON.stringify({
          corridorRationale: 'Shared roster entities already connect both flanking scenes directly.',
          bridgeMode: 'direct_connection',
          directConnectionReason: 'Both catalogs already connect directly through Shared Act.',
          nodes: [],
          links: [],
          crossSceneAnchors: [],
        }),
        usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 50, totalTokenCount: 150 },
      });

      const out = await generateElasticBridgeGraphBackend(ctx);
      expect(mockGenerateContent).toHaveBeenCalledTimes(1);
      const callArgs = mockGenerateContent.mock.calls[0][0];
      expect(callArgs.config.systemInstruction).toBe(GENERATE_ELASTIC_BRIDGE_PROMPT_TEMPLATE);
      expect(callArgs.config.systemInstruction).not.toBe(GENERATE_MULTI_SEED_GRAPH_PROMPT_TEMPLATE);
      expect(callArgs.config.responseSchema).toBe(ELASTIC_BRIDGE_RESPONSE_SCHEMA);
      expect(callArgs.config.thinkingConfig.thinkingLevel).toBe('MEDIUM');
      expect(callArgs.config.maxOutputTokens).toBe(24576);
      expect(out.canUseDirectConnection).toBe(true);
      expect(out.didRetryLazyPunt).toBe(false);
      expect(out.bridgeMode).toBe('direct_connection');
      expect(out.directConnection).toBe(true);
      expect(out.graphData.nodes).toEqual([]);
    });

    it('rejects lazy direct_connection on non-overlapping scenes (even with shared label/producer receipt) and triggers corrective retry', async () => {
      const s1 = makeScene(
        0,
        'Artist Alpha',
        [{ id: 'artist-alpha-gb', label: 'Artist Alpha', origin: 'UK' }],
        [{ id: 'shared-label', label: 'Shared Label' }]
      );
      const b1 = normalizeProjectScene(
        { ...createEmptyProjectScene(1, 'Artist Alpha::Artist Omega'), isAutoBridge: true, bridgeSourceSceneIds: ['scene-1', 'scene-3'], status: 'idle' },
        1
      );
      const s3 = makeScene(
        2,
        'Artist Omega',
        [{ id: 'artist-omega-us', label: 'Artist Omega', origin: 'USA' }],
        [{ id: 'shared-label', label: 'Shared Label' }]
      );
      const detailsMap = new Map<string, any>([
        ['artist-alpha-gb', { producers: ['Rich Vance'], details: { origin: 'UK', genre: 'Art Rock' } }],
        ['artist-omega-us', { producers: ['Rich Vance'], details: { origin: 'USA', genre: 'Hardcore' } }],
      ]);
      const ctx = buildFlankingBridgeRosterContext('scene-2', [s1, b1, s3], detailsMap)!;
      expect(ctx.existingSharedArtists).toEqual([]);
      expect(ctx.existingSharedLabels).toContain('Shared Label');
      expect(ctx.leftScene.artists[0].producers).toEqual(['Rich Vance']);
      expect(ctx.flankingOntologyReceipts?.some((r) => r.includes('Rich Vance'))).toBe(true);

      // Attempt 1 lazily punts with direct_connection
      mockGenerateContent.mockResolvedValueOnce({
        text: JSON.stringify({
          corridorRationale: 'Too far apart.',
          bridgeMode: 'direct_connection',
          directConnectionReason: 'Unrelated styles.',
          nodes: [],
          links: [],
          crossSceneAnchors: [],
        }),
        usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 30, totalTokenCount: 130 },
      });
      // Attempt 2 recovers stepping stones
      mockGenerateContent.mockResolvedValueOnce({
        text: JSON.stringify({
          corridorRationale: 'Connected via Studio Engineer X production pivot and two intermediary acts.',
          bridgeMode: 'stepping_stones',
          nodes: [
            { id: 'bridge-one-us', type: 'artist', group: 1, label: 'Bridge One', origin: 'USA' },
            { id: 'bridge-two-us', type: 'artist', group: 1, label: 'Bridge Two', origin: 'USA' },
          ],
          links: [
            { source: 'bridge-one-us', target: 'bridge-two-us', value: 1, forwardContext: 'shaped rhythmic direction of', inverseContext: 'absorbed textures from' },
          ],
          crossSceneAnchors: [
            { bridgeEntityId: 'bridge-one-us', targetSceneId: 'scene-1', targetCanonicalId: 'artist-alpha-gb', forwardContext: 'worked with same engineer as', inverseContext: 'shared studio sessions with', weight: 0.78 },
            { bridgeEntityId: 'bridge-two-us', targetSceneId: 'scene-3', targetCanonicalId: 'artist-omega-us', forwardContext: 'shared regional bills with', inverseContext: 'toured regional clubs with', weight: 0.8 },
          ],
        }),
        usageMetadata: { promptTokenCount: 150, candidatesTokenCount: 120, totalTokenCount: 270 },
      });

      const out = await generateElasticBridgeGraphBackend(ctx);
      expect(mockGenerateContent).toHaveBeenCalledTimes(2);
      expect(out.canUseDirectConnection).toBe(false);
      expect(out.didRetryLazyPunt).toBe(true);
      expect(out.bridgeMode).toBe('stepping_stones');
      expect(out.directConnection).toBe(false);
      expect(out.graphData.nodes.filter((n) => n.type === 'artist')).toHaveLength(2);
      const retryUserPrompt = mockGenerateContent.mock.calls[1][0].contents as string;
      expect(retryUserPrompt).toContain('CORRECTION REQUIRED (Attempt 2)');
      expect(retryUserPrompt).not.toContain('\u2014');
    });

    it('triggers Attempt 2 with stripped duplicate list when Attempt 1 returns only excluded duplicate artists', async () => {
      const s1 = makeScene(0, 'Left Root', [{ id: 'left-root-gb', label: 'Left Root', origin: 'UK' }]);
      const b1 = normalizeProjectScene(
        { ...createEmptyProjectScene(1, 'Left Root::Right Root'), isAutoBridge: true, bridgeSourceSceneIds: ['scene-1', 'scene-3'], status: 'idle' },
        1
      );
      const s3 = makeScene(2, 'Right Root', [{ id: 'right-root-us', label: 'Right Root', origin: 'USA' }]);
      const ctx = buildFlankingBridgeRosterContext('scene-2', [s1, b1, s3])!;

      // Attempt 1 claims stepping_stones, but emits ONLY excluded duplicates -> 0 surviving post-dedup
      mockGenerateContent.mockResolvedValueOnce({
        text: JSON.stringify({
          corridorRationale: 'Tries excluded acts.',
          bridgeMode: 'stepping_stones',
          nodes: [
            { id: 'left-root-gb', type: 'artist', group: 1, label: 'Left Root', origin: 'UK' },
            { id: 'right-root-us', type: 'artist', group: 1, label: 'Right Root', origin: 'USA' },
          ],
          links: [],
          crossSceneAnchors: [],
        }),
        usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 40, totalTokenCount: 140 },
      });
      // Attempt 2 emits net-new artist
      mockGenerateContent.mockResolvedValueOnce({
        text: JSON.stringify({
          corridorRationale: 'True net-new stepping-stone relay.',
          bridgeMode: 'stepping_stones',
          nodes: [
            { id: 'net-new-act-us', type: 'artist', group: 1, label: 'Net New Act', origin: 'USA' },
          ],
          links: [],
          crossSceneAnchors: [
            { bridgeEntityId: 'net-new-act-us', targetSceneId: 'scene-1', targetCanonicalId: 'left-root-gb', forwardContext: 'shared studio lineage with', inverseContext: 'influenced arrangements of', weight: 0.76 },
          ],
        }),
        usageMetadata: { promptTokenCount: 140, candidatesTokenCount: 70, totalTokenCount: 210 },
      });

      const out = await generateElasticBridgeGraphBackend(ctx);
      expect(mockGenerateContent).toHaveBeenCalledTimes(2);
      expect(out.didRetryLazyPunt).toBe(true);
      const retryPrompt = mockGenerateContent.mock.calls[1][0].contents as string;
      expect(retryPrompt).toContain('already exist in EXCLUDED ROSTERS');
      expect(retryPrompt).toContain('left-root-gb');
      expect(retryPrompt).toContain('right-root-us');
      expect(out.graphData.nodes.map((n) => n.id)).toEqual(['net-new-act-us']);
    });

    it('preserves multi-hop internal relay artists that lack direct crossSceneAnchors (S1 <-> A <-> B <-> C <-> S3)', () => {
      const s1 = makeScene(0, 'Left Root', [{ id: 'left-root-gb', label: 'Left Root', origin: 'UK' }]);
      const b1 = normalizeProjectScene(
        { ...createEmptyProjectScene(1, 'Left Root::Right Root'), isAutoBridge: true, bridgeSourceSceneIds: ['scene-1', 'scene-3'], status: 'idle' },
        1
      );
      const s3 = makeScene(2, 'Right Root', [{ id: 'right-root-us', label: 'Right Root', origin: 'USA' }]);
      const ctx = buildFlankingBridgeRosterContext('scene-2', [s1, b1, s3])!;

      const sanitized = sanitizeElasticBridgeTopology({
        targetSceneId: 'scene-2',
        bridgeContext: ctx,
        bridgeMode: 'stepping_stones',
        rawGraph: {
          nodes: [
            { id: 'relay-a-gb', type: 'artist', group: 1, label: 'Relay A', origin: 'UK' },
            { id: 'relay-b-us', type: 'artist', group: 1, label: 'Relay B', origin: 'USA' },
            { id: 'relay-c-us', type: 'artist', group: 1, label: 'Relay C', origin: 'USA' },
          ],
          links: [
            { source: 'relay-a-gb', target: 'relay-b-us', value: 1, forwardContext: 'shared studio rhythm with', inverseContext: 'borrowed production techniques from' },
            { source: 'relay-b-us', target: 'relay-c-us', value: 1, forwardContext: 'toured regional clubs with', inverseContext: 'opened club shows for' },
          ],
        },
        rawCrossSceneAnchors: [
          { bridgeEntityId: 'relay-a-gb', targetSceneId: 'scene-1', targetCanonicalId: 'left-root-gb', forwardContext: 'shared festival circuit with', inverseContext: 'appeared on bills with', weight: 0.8 },
          { bridgeEntityId: 'relay-c-us', targetSceneId: 'scene-3', targetCanonicalId: 'right-root-us', forwardContext: 'shared underground scene with', inverseContext: 'recorded split releases with', weight: 0.82 },
        ],
      });

      expect(sanitized.survivingArtistCount).toBe(3);
      expect(sanitized.rawNodeCount).toBe(3);
      expect(sanitized.rawLabelCount).toBe(0);
      expect(sanitized.rawLinkCount).toBe(2);
      expect(sanitized.survivingLinkCount).toBe(2);
      expect(sanitized.survivingArtistLinkCount).toBe(2);
      expect(sanitized.anchoredFlankSceneIds.sort()).toEqual(['scene-1', 'scene-3']);
      expect(sanitized.graphData.nodes.map((n) => n.id).sort()).toEqual(['relay-a-gb', 'relay-b-us', 'relay-c-us']);
      expect(sanitized.graphData.links).toHaveLength(2);
      expect(sanitized.bridgeCrossSceneLinks).toHaveLength(2);
      expect(sanitized.isDirectConnection).toBe(false);
    });

    it('rejects MAX_TOKENS / repairJson truncated Phase 1 JSON (4 artists, 0 labels/links/anchors) and recovers on Attempt 2', async () => {
      const s1 = makeScene(0, 'Left Root', [{ id: 'left-root-gb', label: 'Left Root', origin: 'UK' }]);
      const b1 = normalizeProjectScene(
        { ...createEmptyProjectScene(1, 'Left Root::Right Root'), isAutoBridge: true, bridgeSourceSceneIds: ['scene-1', 'scene-3'], status: 'idle' },
        1
      );
      const s3 = makeScene(2, 'Right Root', [{ id: 'right-root-us', label: 'Right Root', origin: 'USA' }]);
      const ctx = buildFlankingBridgeRosterContext('scene-2', [s1, b1, s3])!;

      // Attempt 1: truncated mid-JSON after 4 artists (mirrors live 1ejYk6tUmwYoiy6lPjA1 failure)
      const truncatedJson =
        '{"corridorRationale":"Rhythmic bridge across eras.","bridgeMode":"stepping_stones","nodes":[' +
        '{"id":"act-one-us","type":"artist","group":1,"label":"Act One","origin":"USA"},' +
        '{"id":"act-two-us","type":"artist","group":1,"label":"Act Two","origin":"USA"},' +
        '{"id":"act-three-us","type":"artist","group":1,"label":"Act Three","origin":"USA"},' +
        '{"id":"act-four-us","type":"artist","group":1,"label":"Act Four","origin":"USA"}';
      mockGenerateContent.mockResolvedValueOnce({
        text: truncatedJson,
        candidates: [{ finishReason: 'MAX_TOKENS' }],
        usageMetadata: { promptTokenCount: 1500, candidatesTokenCount: 400, thoughtsTokenCount: 7792, totalTokenCount: 9692 },
      });

      // Attempt 2: complete, valid graph with label + intra-bridge links + dual-flank anchors
      mockGenerateContent.mockResolvedValueOnce({
        text: JSON.stringify({
          corridorRationale: 'Rhythmic bridge across eras via studio relay.',
          bridgeMode: 'stepping_stones',
          nodes: [
            { id: 'act-one-us', type: 'artist', group: 1, label: 'Act One', origin: 'USA' },
            { id: 'act-two-us', type: 'artist', group: 1, label: 'Act Two', origin: 'USA' },
            { id: 'act-three-us', type: 'artist', group: 1, label: 'Act Three', origin: 'USA' },
            { id: 'bridge-imprint', type: 'label', group: 1, label: 'Bridge Imprint', origin: 'USA' },
          ],
          links: [
            { source: 'act-one-us', target: 'act-two-us', value: 1, forwardContext: 'shared studio rhythm with', inverseContext: 'borrowed groove patterns from' },
            { source: 'act-two-us', target: 'act-three-us', value: 1, forwardContext: 'passed underground torch to', inverseContext: 'absorbed rhythmic tension from' },
            { source: 'act-two-us', target: 'bridge-imprint', value: 1, forwardContext: 'issued pivotal early LP on', inverseContext: 'championed debut pressing by' },
          ],
          crossSceneAnchors: [
            { bridgeEntityId: 'act-one-us', targetSceneId: 'scene-1', targetCanonicalId: 'left-root-gb', forwardContext: 'shared studio aesthetics with', inverseContext: 'echoed atmospheric weight of', weight: 0.78 },
            { bridgeEntityId: 'act-three-us', targetSceneId: 'scene-3', targetCanonicalId: 'right-root-us', forwardContext: 'shared regional club bills with', inverseContext: 'helped launch early shows for', weight: 0.82 },
          ],
        }),
        candidates: [{ finishReason: 'STOP' }],
        usageMetadata: { promptTokenCount: 1800, candidatesTokenCount: 650, thoughtsTokenCount: 2100, totalTokenCount: 4550 },
      });

      const out = await generateElasticBridgeGraphBackend(ctx);
      expect(mockGenerateContent).toHaveBeenCalledTimes(2);
      expect(out.didRetryLazyPunt).toBe(true);
      expect(out.retryReason).toContain('max_tokens_truncation');
      expect(out.retryReason).toContain('repaired_truncated_json');
      expect(out.retryReason).toContain('zero_intra_bridge_links');
      expect(out.retryReason).toContain('zero_valid_cross_scene_anchors');
      expect(out.finishReason).toBe('STOP');
      expect(out.usedRepairJson).toBe(false);
      expect(out.phase1Usage?.thoughts).toBe(9892);
      expect(out.graphData.nodes.filter((n) => n.type === 'label')).toHaveLength(1);
      expect(out.graphData.links).toHaveLength(3);
      expect(out.crossSceneAnchors).toHaveLength(2);

      const retryPrompt = mockGenerateContent.mock.calls[1][0].contents as string;
      expect(retryPrompt).toContain('truncated before finishing');
      expect(retryPrompt).not.toContain('\u2014');
      for (const banned of ['Deftones', 'Quicksand', 'Cave In', 'Refused', 'Glassjaw', 'Radiohead', 'Madball', 'Fela Kuti']) {
        expect(retryPrompt).not.toContain(banned);
      }
    });

    it('rejects skeletal STOP response missing intra-bridge links or one flanking anchor and recovers on Attempt 2', async () => {
      const s1 = makeScene(0, 'Left Root', [{ id: 'left-root-gb', label: 'Left Root', origin: 'UK' }]);
      const b1 = normalizeProjectScene(
        { ...createEmptyProjectScene(1, 'Left Root::Right Root'), isAutoBridge: true, bridgeSourceSceneIds: ['scene-1', 'scene-3'], status: 'idle' },
        1
      );
      const s3 = makeScene(2, 'Right Root', [{ id: 'right-root-us', label: 'Right Root', origin: 'USA' }]);
      const ctx = buildFlankingBridgeRosterContext('scene-2', [s1, b1, s3])!;

      // Attempt 1: STOP, valid JSON, 2 artists, 1 link, ONLY scene-3 anchored (missing scene-1!)
      mockGenerateContent.mockResolvedValueOnce({
        text: JSON.stringify({
          corridorRationale: 'Connects across scenes.',
          bridgeMode: 'stepping_stones',
          nodes: [
            { id: 'act-a-us', type: 'artist', group: 1, label: 'Act A', origin: 'USA' },
            { id: 'act-b-us', type: 'artist', group: 1, label: 'Act B', origin: 'USA' },
          ],
          links: [
            { source: 'act-a-us', target: 'act-b-us', value: 1, forwardContext: 'shared studio sessions with', inverseContext: 'recorded early demos with' },
          ],
          crossSceneAnchors: [
            { bridgeEntityId: 'act-b-us', targetSceneId: 'scene-3', targetCanonicalId: 'right-root-us', forwardContext: 'shared touring circuit with', inverseContext: 'opened regional shows for', weight: 0.8 },
          ],
        }),
        candidates: [{ finishReason: 'STOP' }],
        usageMetadata: { promptTokenCount: 500, candidatesTokenCount: 200, totalTokenCount: 700 },
      });

      // Attempt 2: anchors BOTH scene-1 and scene-3
      mockGenerateContent.mockResolvedValueOnce({
        text: JSON.stringify({
          corridorRationale: 'Connects both flanking scenes cleanly.',
          bridgeMode: 'stepping_stones',
          nodes: [
            { id: 'act-a-us', type: 'artist', group: 1, label: 'Act A', origin: 'USA' },
            { id: 'act-b-us', type: 'artist', group: 1, label: 'Act B', origin: 'USA' },
          ],
          links: [
            { source: 'act-a-us', target: 'act-b-us', value: 1, forwardContext: 'shared studio sessions with', inverseContext: 'recorded early demos with' },
          ],
          crossSceneAnchors: [
            { bridgeEntityId: 'act-a-us', targetSceneId: 'scene-1', targetCanonicalId: 'left-root-gb', forwardContext: 'shared sonic sensibilities with', inverseContext: 'shaped atmospheric approach of', weight: 0.77 },
            { bridgeEntityId: 'act-b-us', targetSceneId: 'scene-3', targetCanonicalId: 'right-root-us', forwardContext: 'shared touring circuit with', inverseContext: 'opened regional shows for', weight: 0.8 },
          ],
        }),
        candidates: [{ finishReason: 'STOP' }],
        usageMetadata: { promptTokenCount: 600, candidatesTokenCount: 260, totalTokenCount: 860 },
      });

      const out = await generateElasticBridgeGraphBackend(ctx);
      expect(mockGenerateContent).toHaveBeenCalledTimes(2);
      expect(out.retryReason).toBe('single_flank_anchor_only');
      expect(mockGenerateContent.mock.calls[1][0].contents as string).toContain('scene-1');
      expect(mockGenerateContent.mock.calls[1][0].contents as string).not.toContain('\u2014');
      expect(out.crossSceneAnchors).toHaveLength(2);
    });

    it('preserves distinct hydrated atomic genres in Step 4B for multi-genre Bridge Scenes while keeping fuzzy pod affinity for standard scenes', () => {
      const podGenreNodes = [{ id: 'post-hardcore', label: 'Post-Hardcore' }];

      // Bridge Scene: Hardcore Punk MUST NOT snap onto Post-Hardcore
      const bridgeResult = resolveStep4BGenreTarget({
        rawGenreStr: 'Hardcore Punk',
        podGenreNodes,
        isContextAwareBridge: true,
      });
      expect(bridgeResult.matchedExistingNode).toBeNull();
      expect(bridgeResult.canonicalGenreId).toBe('hardcore-punk');
      expect(bridgeResult.formattedGenreLabel).toBe('Hardcore Punk');

      // Bridge Scene exact match: Post-Hardcore reuses existing node cleanly
      const bridgeExact = resolveStep4BGenreTarget({
        rawGenreStr: 'Post-Hardcore',
        podGenreNodes,
        isContextAwareBridge: true,
      });
      expect(bridgeExact.matchedExistingNode?.id).toBe('post-hardcore');

      // Standard single-movement scene: preserves fuzzy pod affinity snapping
      const standardResult = resolveStep4BGenreTarget({
        rawGenreStr: 'Hardcore Punk',
        podGenreNodes,
        isContextAwareBridge: false,
      });
      expect(standardResult.matchedExistingNode?.id).toBe('post-hardcore');
    });

    it('keeps Elastic Bridge prompt & schema strictly free of em-dashes and hardcoded benchmark bands', () => {
      const schemaStr = JSON.stringify(ELASTIC_BRIDGE_RESPONSE_SCHEMA);
      const bannedTokens = [
        '\u2014',
        'Deftones',
        'Quicksand',
        'Cave In',
        'Refused',
        'Glassjaw',
        'Radiohead',
        'Madball',
        'Fela Kuti',
        'Bad Brains',
        'Beethoven',
        'Prodigy',
        'Antibalas',
        'Talking Heads',
        'Fishbone',
        'Living Colour',
      ];
      for (const token of bannedTokens) {
        expect(GENERATE_ELASTIC_BRIDGE_PROMPT_TEMPLATE).not.toContain(token);
        expect(schemaStr).not.toContain(token);
      }
    });

    it('injects NO DIRECT BRIDGE editorial focus forbidding pipeline jargon and zero em-dashes', async () => {
      mockGenerateContent.mockResolvedValueOnce({
        text: JSON.stringify({
          sceneName: 'Wide Contrast',
          editorialMarkdown: 'Two wildly distant crates sit side by side across decades and hemispheres, trading shared bills for pure sonic contrast.',
          artistSnippets: [],
        }),
      });

      await generateRootsBreakdownBackend('Alpha::Omega', [], undefined, {}, [], [], {
        siblingSceneDescriptions: ['Crate A (Alpha)', 'Crate B (Omega)'],
        crossoverArtists: [],
        crossoverLabels: [],
        duplicatedArtists: [],
        bridgeOutcome: 'no_bridge',
        isZeroDuplicateBridge: true,
      });

      const promptSent = mockGenerateContent.mock.calls[0][0].contents as string;
      expect(promptSent).toContain('NO DIRECT BRIDGE EDITORIAL FOCUS');
      expect(promptSent).toContain('NEVER mention technical or pipeline terms');
      expect(promptSent).not.toContain('DIRECT CONNECTION EDITORIAL FOCUS');
      expect(promptSent).not.toContain('\u2014');
    });

    it('enforces dual-threshold Step 3B anti-echo (strict 7-gram on opener/corridor, 10-gram on body) without false positives', () => {
      const s1 = makeScene(0, 'Alpha', [{ id: 'alpha-us', label: 'Alpha' }], [], {
        synthesisRationale:
          'Sometimes the strangest records in a late night crate refuse to sit politely beside each other. Every shelf tells its own story through dust and vinyl weight. Meanwhile deep inside the catalog history there was a classic late nineties independent studio sound that shaped many subsequent regional underground bands.',
      });
      const b1 = makeScene(1, 'Alpha::Omega', [{ id: 'mid-us', label: 'Mid' }], [], {
        isAutoBridge: true,
        bridgeSourceSceneIds: ['scene-1', 'scene-3'],
        bridgeCorridorRationale: 'Connects acoustic minimalism through modular tape loops into aggressive percussion.',
        synthesisRationale: 'Short bridge chapter body without repeating anything else.',
      });

      // 1. 7-gram overlap with opener MUST be flagged
      const openerEcho = detectEditorialEchoOverlap(
        'Sometimes the strangest records in a late night crate spark fresh discovery across eras.',
        [s1, b1]
      );
      expect(openerEcho.length).toBeGreaterThan(0);

      // 2. 7-gram overlap with bridgeCorridorRationale MUST be flagged
      const corridorEcho = detectEditorialEchoOverlap(
        'This arc connects acoustic minimalism through modular tape loops into something louder.',
        [s1, b1]
      );
      expect(corridorEcho.length).toBeGreaterThan(0);

      // 3. Benign 7-gram phrase appearing ONLY deep in the chapter body must NOT false-positive
      const benignBodyOverlap = detectEditorialEchoOverlap(
        'Critics later heard a classic late nineties independent studio sound echoing across continents.',
        [s1, b1]
      );
      expect(benignBodyOverlap).toEqual([]);

      // 4. Verbatim 10-gram phrase from chapter body MUST be flagged
      const body10GramEcho = detectEditorialEchoOverlap(
        'Listeners discovered a classic late nineties independent studio sound that shaped many different albums.',
        [s1, b1]
      );
      expect(body10GramEcho.length).toBeGreaterThan(0);

      // 5. assessOverarchingZineQuality integrates echoOverlapCount into reasons
      const richEnough = Array(300).fill('word').join(' ') + '\n* **Alpha** and **Omega**.\n* **Mid** bridged it.\n* **Label** pressed it.';
      const failingAssessment = assessOverarchingZineQuality(
        'Sometimes the strangest records in a late night crate ' + richEnough,
        [],
        0,
        2,
        [s1, b1]
      );
      expect(failingAssessment.passed).toBe(false);
      expect(failingAssessment.echoOverlapCount).toBeGreaterThan(0);
      expect(failingAssessment.reasons.some((r) => r.startsWith('editorialEchoOverlap='))).toBe(true);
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

  describe('Clean Bridge Re-Roll, flank integrity & Rule-38 multi-album Soundtrack corroboration', () => {
    it('detectSeveredBridgeFlanks detects intact flanks, severed flanks, and preserves re-keyed anchors', () => {
      const links: CrossSceneLink[] = [
        {
          id: 'scene-2::anchor-left-us--scene-1::root-left-us',
          sourceSceneId: 'scene-2',
          targetSceneId: 'scene-1',
          sourceNodeId: 'scene-2::anchor-left-us',
          targetNodeId: 'scene-1::root-left-us',
          sourceCanonicalId: 'anchor-left-us',
          targetCanonicalId: 'root-left-us',
          bridgeType: 'sonic_lineage',
          forwardContext: 'adapted structural motifs from',
          inverseContext: 'inspired later arrangements by',
          weight: 0.85,
        },
        {
          id: 'scene-2::group-right-gb--scene-3::root-right-gb',
          sourceSceneId: 'scene-2',
          targetSceneId: 'scene-3',
          sourceNodeId: 'scene-2::group-right-gb',
          targetNodeId: 'scene-3::root-right-gb',
          sourceCanonicalId: 'group-right-gb',
          targetCanonicalId: 'root-right-gb',
          bridgeType: 'sonic_lineage',
          forwardContext: 'shared studio techniques with',
          inverseContext: 'built later sessions upon',
          weight: 0.82,
        },
      ];

      // Both intact
      const intact = detectSeveredBridgeFlanks({
        survivingNodes: [
          { id: 'anchor-left-us', type: 'artist' },
          { id: 'group-right-gb', type: 'artist' },
        ],
        pendingBridgeCrossSceneLinks: links,
        leftSceneId: 'scene-1',
        rightSceneId: 'scene-3',
        targetSceneId: 'scene-2',
      });
      expect(intact.severedFlankSceneIds).toEqual([]);
      expect(intact.anchoredFlankSceneIds).toEqual(['scene-1', 'scene-3']);
      expect(intact.prunedAnchorBridgeIds).toEqual([]);

      // Left anchor pruned -> scene-1 severed
      const leftSevered = detectSeveredBridgeFlanks({
        survivingNodes: [{ id: 'the-group-right-gb', type: 'artist' }],
        pendingBridgeCrossSceneLinks: links,
        leftSceneId: 'scene-1',
        rightSceneId: 'scene-3',
        targetSceneId: 'scene-2',
        artistIdRewriteMap: new Map([['group-right-gb', 'the-group-right-gb']]),
      });
      expect(leftSevered.severedFlankSceneIds).toEqual(['scene-1']);
      expect(leftSevered.anchoredFlankSceneIds).toEqual(['scene-3']);
      expect(leftSevered.prunedAnchorBridgeIds).toEqual(['anchor-left-us']);

      // Re-keyed leading-"The" anchor MUST remain intact (never misclassified as severed)
      const rekeyedIntact = detectSeveredBridgeFlanks({
        survivingNodes: [
          { id: 'anchor-left-us', type: 'artist' },
          { id: 'the-group-right-gb', type: 'artist' },
        ],
        pendingBridgeCrossSceneLinks: links,
        leftSceneId: 'scene-1',
        rightSceneId: 'scene-3',
        targetSceneId: 'scene-2',
        artistIdRewriteMap: new Map([['group-right-gb', 'the-group-right-gb']]),
      });
      expect(rekeyedIntact.severedFlankSceneIds).toEqual([]);
      expect(rekeyedIntact.anchoredFlankSceneIds).toEqual(['scene-1', 'scene-3']);
    });

    it('selectWinningBridgeDraft is strictly non-regressive', () => {
      const a1 = { id: 'draft1', anchoredFlankCount: 1, survivingArtistCount: 3 };
      const a2BetterFlanks = { id: 'draft2', anchoredFlankCount: 2, survivingArtistCount: 2 };
      const a2WorseFlanks = { id: 'draft2', anchoredFlankCount: 0, survivingArtistCount: 4 };
      const a2Empty = { id: 'draft2', anchoredFlankCount: 0, survivingArtistCount: 0 };
      const a2TieMoreArtists = { id: 'draft2', anchoredFlankCount: 1, survivingArtistCount: 4 };

      expect(selectWinningBridgeDraft(a1, a2BetterFlanks)).toEqual({ winner: a2BetterFlanks, selectedAttempt: 2 });
      expect(selectWinningBridgeDraft(a1, a2WorseFlanks)).toEqual({ winner: a1, selectedAttempt: 1 });
      expect(selectWinningBridgeDraft(a1, a2Empty)).toEqual({ winner: a1, selectedAttempt: 1 });
      expect(selectWinningBridgeDraft(a1, a2TieMoreArtists)).toEqual({ winner: a2TieMoreArtists, selectedAttempt: 2 });
    });

    it('Clean Bridge Re-Roll injects pruned artists, severed flanks, and verified prior artists with zero em-dashes', async () => {
      const s1 = makeScene(0, 'Origin Act', [{ id: 'origin-act-de', label: 'Origin Act', origin: 'Germany' }]);
      const b1 = normalizeProjectScene(
        { ...createEmptyProjectScene(1, 'Origin Act::Modern Act'), isAutoBridge: true, bridgeSourceSceneIds: ['scene-1', 'scene-3'], status: 'idle' },
        1
      );
      const s3 = makeScene(2, 'Modern Act', [{ id: 'modern-act-gb', label: 'Modern Act', origin: 'UK' }]);
      const baseCtx = buildFlankingBridgeRosterContext('scene-2', [s1, b1, s3])!;
      const rerollCtx = {
        ...baseCtx,
        excludedCanonicalIds: [...baseCtx.excludedCanonicalIds, 'archival-holdout-us'],
        excludedDisplayNames: [...baseCtx.excludedDisplayNames, 'Archival Holdout'],
        priorFailedDraftContext: {
          prunedArtistNames: ['Archival Holdout'],
          severedFlankSceneIds: ['scene-1'],
          survivingPreviousArtistNames: ['Relay One', 'Relay Two'],
        },
      };

      mockGenerateContent.mockResolvedValueOnce({
        text: JSON.stringify({
          corridorRationale: 'Fresh stepping-stone corridor connecting both outer scenes cleanly.',
          bridgeMode: 'stepping_stones',
          nodes: [
            { id: 'fresh-anchor-us', type: 'artist', group: 1, label: 'Fresh Anchor', origin: 'USA' },
            { id: 'relay-one-gb', type: 'artist', group: 1, label: 'Relay One', origin: 'UK' },
          ],
          links: [
            { source: 'fresh-anchor-us', target: 'relay-one-gb', value: 1, forwardContext: 'influenced studio methods of', inverseContext: 'adapted arrangements from' },
          ],
          crossSceneAnchors: [
            { bridgeEntityId: 'fresh-anchor-us', targetSceneId: 'scene-1', targetCanonicalId: 'origin-act-de', forwardContext: 'transposed foundational structures from', inverseContext: 'shaped later instrumentation of', weight: 0.85 },
            { bridgeEntityId: 'relay-one-gb', targetSceneId: 'scene-3', targetCanonicalId: 'modern-act-gb', forwardContext: 'seeded rhythmic templates for', inverseContext: 'built later tracks upon', weight: 0.82 },
          ],
        }),
        usageMetadata: { promptTokenCount: 150, candidatesTokenCount: 90, totalTokenCount: 240 },
      });

      const out = await generateElasticBridgeGraphBackend(rerollCtx);
      const sentPrompt = String(mockGenerateContent.mock.calls[0][0].contents || '');
      expect(sentPrompt).toContain('CLEAN BRIDGE RE-ROLL DIRECTIVE');
      expect(sentPrompt).toContain('Archival Holdout');
      expect(sentPrompt).toContain('scene-1');
      expect(sentPrompt).toContain('VERIFIED ARTISTS FROM PREVIOUS DRAFT (optional to reuse if they fit cleanly): ["Relay One","Relay Two"]');
      expect(sentPrompt).not.toContain('—');
      expect(GENERATE_ELASTIC_BRIDGE_PROMPT_TEMPLATE).not.toContain('—');
      expect(GENERATE_ELASTIC_BRIDGE_PROMPT_TEMPLATE).not.toMatch(/\b(Radiohead|Madball|Beethoven|Prodigy|Wendy Carlos|Kraftwerk|Deftones|Quicksand|Antibalas|Bad Brains|Columbia|ZTT|Afrobeat|NYHC|Classical|Breakbeat)\b/i);
      expect(out.bridgeMode).toBe('stepping_stones');
    });

    it('processCurationJob isolates Attempt 1 cache entries when Attempt 2 wins and never seeds pruned artists', () => {
      const procSrc = fs.readFileSync(path.resolve(__dirname, '../src/processCurationJob.ts'), 'utf8');
      expect(procSrc).toContain('attempt1VerifiedReuseMap.clear();');
      expect(procSrc).toContain('if (survives && isCatalogVerifiedArtist(entryDetails))');
      expect(procSrc).toContain('if (selectedAttempt === 1)');
      expect(procSrc).toContain('[Elastic Bridge Flank Integrity]');
      expect(procSrc).toContain('detailsCacheEntries = [];');
      expect(procSrc).toContain('stagedEntries = [];');
    });

    it('keeps Tier 1 and non-Soundtrack hostile tokens strict while rescuing >= 2 exact title+year Soundtrack releases end-to-end', () => {
      // Tier 1 remains 100% strict
      expect(evaluateGenreMatch('Soundtrack', 'Electronic', '')).toBe(false);
      expect(isCatalogCorroboratedNonHostileGenre('Soundtrack', 'Electronic')).toBe(false);

      const context = { genre: 'Electronic', summary: 'Pioneering synthesizer composer', foundedYear: '1970' };
      const llmDiscography = [
        { albumName: 'Neon Horizon', releaseYear: '1978' },
        { albumName: 'Clockwork Study', releaseYear: '1981' },
      ];

      // 0 or 1 Soundtrack match -> REJECTED
      const singleSoundtrackAlbums = [
        {
          wrapperType: 'collection',
          collectionId: 101,
          collectionName: 'Neon Horizon',
          primaryGenreName: 'Soundtrack',
          releaseDate: '1978-05-01T00:00:00Z',
          artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music111/v4/aa/bb/cc/100x100bb.jpg',
          trackCount: 10,
        },
      ];
      expect(findCorroboratedSoundtrackCollections(singleSoundtrackAlbums, llmDiscography, 'Composer X').distinctLlmMatchCount).toBe(1);
      expect(filterConflatedArtistCollections(singleSoundtrackAlbums, context, llmDiscography, 'Composer X')).toEqual([]);

      // >= 2 other hostile tokens (Karaoke, Tribute, Fitness, Spoken Word) -> STILL REJECTED
      const hostileAlbums = [
        {
          wrapperType: 'collection',
          collectionId: 201,
          collectionName: 'Neon Horizon',
          primaryGenreName: 'Karaoke',
          releaseDate: '1978-05-01T00:00:00Z',
          artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music111/v4/aa/bb/cc/100x100bb.jpg',
          trackCount: 10,
        },
        {
          wrapperType: 'collection',
          collectionId: 202,
          collectionName: 'Clockwork Study',
          primaryGenreName: 'Tribute',
          releaseDate: '1981-03-01T00:00:00Z',
          artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music111/v4/dd/ee/ff/100x100bb.jpg',
          trackCount: 9,
        },
      ];
      expect(filterConflatedArtistCollections(hostileAlbums, context, llmDiscography, 'Composer X')).toEqual([]);

      // >= 2 exact title+year corroborated Soundtrack releases -> RESCUED end-to-end with verified artwork & discography
      const twoSoundtrackAlbums = [
        {
          wrapperType: 'collection',
          collectionId: 301,
          collectionName: 'Neon Horizon (Original Score)',
          primaryGenreName: 'Soundtrack',
          releaseDate: '1978-05-01T00:00:00Z',
          artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music111/v4/11/22/33/100x100bb.jpg',
          trackCount: 10,
        },
        {
          wrapperType: 'collection',
          collectionId: 302,
          collectionName: 'Clockwork Study',
          primaryGenreName: 'Soundtrack',
          releaseDate: '1981-03-01T00:00:00Z',
          artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music111/v4/44/55/66/100x100bb.jpg',
          trackCount: 12,
        },
      ];
      const filtered = filterConflatedArtistCollections(twoSoundtrackAlbums, context, llmDiscography, 'Composer X');
      expect(filtered).toHaveLength(2);
      const reconciled = reconcileDiscographyWithITunes(llmDiscography, twoSoundtrackAlbums, 'Composer X', context);
      expect(reconciled).toHaveLength(2);
      const hero = selectBestArtistArtworkWithCollection(twoSoundtrackAlbums, reconciled, context);
      expect(hero.imageUrl).toContain('mzstatic.com');
      expect(hero.imageUrl).toContain('600x600bb');
      expect(hero.collectionId).toBeGreaterThan(0);
    });

    it('detects unanchored populated Bridge flanks in Step 3B and enforces repair via assessOverarchingZineQuality', () => {
      const s1 = makeScene(0, 'Early Act', [{ id: 'early-act-de', label: 'Early Act', origin: 'Germany' }]);
      const b1 = makeScene(
        1,
        'Early Act::Late Act',
        [
          { id: 'mid-one-gb', label: 'Mid One', origin: 'UK' },
          { id: 'mid-two-de', label: 'Mid Two', origin: 'Germany' },
        ],
        [],
        { isAutoBridge: true, bridgeSourceSceneIds: ['scene-1', 'scene-3'], bridgeOutcome: 'populated' }
      );
      const s3 = makeScene(2, 'Late Act', [{ id: 'late-act-gb', label: 'Late Act', origin: 'UK' }]);

      const onlyRightLink: CrossSceneLink[] = [
        {
          id: 'scene-2::mid-one-gb--scene-3::late-act-gb',
          sourceSceneId: 'scene-2',
          targetSceneId: 'scene-3',
          sourceNodeId: 'scene-2::mid-one-gb',
          targetNodeId: 'scene-3::late-act-gb',
          sourceCanonicalId: 'mid-one-gb',
          targetCanonicalId: 'late-act-gb',
          bridgeType: 'sonic_lineage',
          forwardContext: 'influenced arrangements of',
          inverseContext: 'drew rhythm ideas from',
          weight: 0.85,
        },
      ];

      const missing = findUnanchoredPopulatedBridgeFlanks([s1, b1, s3], onlyRightLink);
      expect(missing).toHaveLength(1);
      expect(missing[0].bridgeSceneId).toBe('scene-2');
      expect(missing[0].flankSceneId).toBe('scene-1');
      expect(missing[0].direction).toBe('left');

      const longBody = Array.from({ length: 60 }, (_, i) => `word${i}`).join(' ') +
        ' **Early Act** **Mid One** **Mid Two** **Late Act** **Tone** **Pulse**:\n* **Early Act** set the frame.\n* **Mid One** refined the pulse.\n* **Late Act** closed the loop.';
      const paddedBody = `${longBody} ${Array.from({ length: 240 }, () => 'music').join(' ')}`;

      const failAssessment = assessOverarchingZineQuality(paddedBody, onlyRightLink, 0, 4, [s1, b1, s3], missing);
      expect(failAssessment.passed).toBe(false);
      expect(failAssessment.reasons).toContain('missingBridgeFlankAnchor=scene-2<->scene-1');

      const repairedLinks: CrossSceneLink[] = [
        ...onlyRightLink,
        {
          id: 'scene-2::mid-two-de--scene-1::early-act-de',
          sourceSceneId: 'scene-2',
          targetSceneId: 'scene-1',
          sourceNodeId: 'scene-2::mid-two-de',
          targetNodeId: 'scene-1::early-act-de',
          sourceCanonicalId: 'mid-two-de',
          targetCanonicalId: 'early-act-de',
          bridgeType: 'sonic_lineage',
          forwardContext: 'reinterpreted formal structures of',
          inverseContext: 'shaped later instrumentation of',
          weight: 0.8,
        },
      ];
      const passAssessment = assessOverarchingZineQuality(paddedBody, repairedLinks, 0, 4, [s1, b1, s3], missing);
      expect(passAssessment.passed).toBe(true);
    });

    it('processCurationJob passes full scenes array to buildCompositeCanvasGraph for immediate 0-node Bridge compaction', () => {
      const procSrc = fs.readFileSync(path.resolve(__dirname, '../src/processCurationJob.ts'), 'utf8');
      expect(procSrc).toContain('buildCompositeCanvasGraph(existingProjectScenes, overarchingResult.crossSceneLinks, existingProjectCanvasLayout)');
      expect(procSrc).toContain('buildCompositeCanvasGraph(updatedScenes, crossSceneLinks, existingProjectCanvasLayout)');
      expect(procSrc).toContain('buildCompositeCanvasGraph(degradedScenes, overarchingCrossLinks, existingProjectCanvasLayout)');
    });
  });
});
