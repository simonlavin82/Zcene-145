import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  SONIC_DNA_AXES,
  SonicDna,
  LINEAGE_HOP_DECAY,
  LINEAGE_SONIC_BRIDGE_MULTIPLIER,
  sanitizeSonicDna,
  computeSoundSimilarity,
  computeLineageProximity,
  collectProjectGravityRoots,
  resolveGravityTargetRoots,
  isArtistProjectRoot,
  GravityGraphNode,
  GravityGraphLink,
  GravityCrossSceneLink,
  GravitySceneInput,
} from '../shared/gravity';
import { isFullyQualifiedEntityProfile } from '../services/cacheQualification';
import {
  ARTIST_NODE_DETAILS_SCHEMA,
  LABEL_NODE_DETAILS_SCHEMA,
  FETCH_NODE_DETAILS_PROMPT_TEMPLATE,
} from '../functions/src/services/curatorService';
import { normalizeDetailsForWrite } from '../functions/src/processCurationJob';

const readRepoFile = (relPath: string): string =>
  fs.readFileSync(path.resolve(__dirname, '..', relPath), 'utf8');

describe('V49.0 Phase 1: Gravity Data Layer (sonicDna + Shared Gravity Math)', () => {
  // ── Part 1: sanitizeSonicDna ─────────────────────────────────────────────────
  describe('Part 1: sanitizeSonicDna() validation, clamping & malformed rejection', () => {
    it('exports the exact 6 locked Sonic DNA axes in canonical order', () => {
      expect(SONIC_DNA_AXES).toEqual([
        'aggression',
        'atmosphere',
        'melody',
        'experimentation',
        'electronic',
        'drive',
      ]);
    });

    it('accepts a valid 6-axis integer vector and strips unknown keys', () => {
      const cleaned = sanitizeSonicDna({
        aggression: 8,
        atmosphere: 3,
        melody: 6,
        experimentation: 4,
        electronic: 1,
        drive: 9,
        extraHallucinatedAxis: 10,
      });

      expect(cleaned).toEqual({
        aggression: 8,
        atmosphere: 3,
        melody: 6,
        experimentation: 4,
        electronic: 1,
        drive: 9,
      });
      expect(Object.keys(cleaned || {})).toHaveLength(6);
    });

    it('rounds floats and clamps out-of-range finite values to integer 1..10', () => {
      const cleaned = sanitizeSonicDna({
        aggression: 14.2,
        atmosphere: -3,
        melody: 0,
        experimentation: 5.6,
        electronic: 2.4,
        drive: 9.8,
      });

      expect(cleaned).toEqual({
        aggression: 10,
        atmosphere: 1,
        melody: 1,
        experimentation: 6,
        electronic: 2,
        drive: 10,
      });
    });

    it('returns undefined for partial, null, primitive, array, or non-finite inputs', () => {
      expect(sanitizeSonicDna(undefined)).toBeUndefined();
      expect(sanitizeSonicDna(null)).toBeUndefined();
      expect(sanitizeSonicDna('8,3,6,4,1,9')).toBeUndefined();
      expect(sanitizeSonicDna([8, 3, 6, 4, 1, 9])).toBeUndefined();
      expect(
        sanitizeSonicDna({
          aggression: 8,
          atmosphere: 3,
          melody: 6,
          experimentation: 4,
          electronic: 1,
          // drive missing
        })
      ).toBeUndefined();
      expect(
        sanitizeSonicDna({
          aggression: NaN,
          atmosphere: 3,
          melody: 6,
          experimentation: 4,
          electronic: 1,
          drive: 9,
        })
      ).toBeUndefined();
      expect(
        sanitizeSonicDna({
          aggression: Infinity,
          atmosphere: 3,
          melody: 6,
          experimentation: 4,
          electronic: 1,
          drive: 9,
        })
      ).toBeUndefined();
      expect(
        sanitizeSonicDna({
          aggression: '8',
          atmosphere: 3,
          melody: 6,
          experimentation: 4,
          electronic: 1,
          drive: 9,
        })
      ).toBeUndefined();
    });
  });

  // ── Part 2: computeSoundSimilarity ───────────────────────────────────────────
  describe('Part 2: computeSoundSimilarity() normalized RMS bucketing (1-5 dots)', () => {
    const turnstile: SonicDna = {
      aggression: 8,
      atmosphere: 3,
      melody: 6,
      experimentation: 4,
      electronic: 1,
      drive: 9,
    };
    const trappedUnderIce: SonicDna = {
      aggression: 9,
      atmosphere: 2,
      melody: 4,
      experimentation: 3,
      electronic: 1,
      drive: 9,
    };
    const fugazi: SonicDna = {
      aggression: 7,
      atmosphere: 4,
      melody: 6,
      experimentation: 7,
      electronic: 1,
      drive: 8,
    };
    const deftones: SonicDna = {
      aggression: 8,
      atmosphere: 8,
      melody: 7,
      experimentation: 6,
      electronic: 3,
      drive: 7,
    };
    const radiohead: SonicDna = {
      aggression: 3,
      atmosphere: 9,
      melody: 8,
      experimentation: 9,
      electronic: 6,
      drive: 5,
    };
    const postPunkMid: SonicDna = {
      aggression: 6,
      atmosphere: 5,
      melody: 6,
      experimentation: 5,
      electronic: 2,
      drive: 8,
    };

    it('buckets 5 dots (Sonic Twin) for identical and tight-RMS pairs (<= 1.35)', () => {
      const identical = computeSoundSimilarity(turnstile, turnstile);
      expect(identical).toEqual({
        dots: 5,
        rmsDiff: 0,
        similarity: 1,
        label: 'Sonic Twin',
      });

      const twin = computeSoundSimilarity(turnstile, trappedUnderIce);
      expect(twin).not.toBeNull();
      expect(twin!.dots).toBe(5);
      expect(twin!.label).toBe('Sonic Twin');
      expect(twin!.rmsDiff).toBeLessThanOrEqual(1.35);
    });

    it('buckets 4 dots (Close DNA) for RMS between 1.35 and 2.25', () => {
      const close = computeSoundSimilarity(turnstile, fugazi);
      expect(close).not.toBeNull();
      expect(close!.dots).toBe(4);
      expect(close!.label).toBe('Close DNA');
      expect(close!.rmsDiff).toBeGreaterThan(1.35);
      expect(close!.rmsDiff).toBeLessThanOrEqual(2.25);
    });

    it('buckets 3 dots (Shared Pulse) for RMS between 2.25 and 3.30', () => {
      const shared = computeSoundSimilarity(radiohead, deftones);
      expect(shared).not.toBeNull();
      expect(shared!.dots).toBe(3);
      expect(shared!.label).toBe('Shared Pulse');
      expect(shared!.rmsDiff).toBeGreaterThan(2.25);
      expect(shared!.rmsDiff).toBeLessThanOrEqual(3.3);
    });

    it('buckets 2 dots (Distant Echo) for RMS between 3.30 and 4.50', () => {
      const distant = computeSoundSimilarity(radiohead, postPunkMid);
      expect(distant).not.toBeNull();
      expect(distant!.dots).toBe(2);
      expect(distant!.label).toBe('Distant Echo');
      expect(distant!.rmsDiff).toBeGreaterThan(3.3);
      expect(distant!.rmsDiff).toBeLessThanOrEqual(4.5);
    });

    it('buckets 1 dot (Sonic Contrast) for RMS > 4.50', () => {
      const contrast = computeSoundSimilarity(turnstile, radiohead);
      expect(contrast).not.toBeNull();
      expect(contrast!.dots).toBe(1);
      expect(contrast!.label).toBe('Sonic Contrast');
      expect(contrast!.rmsDiff).toBeGreaterThan(4.5);
    });

    it('is symmetric and returns null when either vector is missing or invalid', () => {
      expect(computeSoundSimilarity(turnstile, radiohead)).toEqual(
        computeSoundSimilarity(radiohead, turnstile)
      );
      expect(computeSoundSimilarity(turnstile, undefined)).toBeNull();
      expect(computeSoundSimilarity(undefined, radiohead)).toBeNull();
      expect(computeSoundSimilarity(turnstile, { aggression: 8 })).toBeNull();
    });
  });

  // ── Part 3: computeLineageProximity ──────────────────────────────────────────
  describe('Part 3: computeLineageProximity() Dijkstra, decay, petal exclusion & Crossovers', () => {
    it('evaluates direct Tier 1-3 edges into exact 1-5 dot buckets', () => {
      const nodes: GravityGraphNode[] = [
        { id: 'scene-1::root-us', canonicalId: 'root-us', sceneId: 'scene-1', type: 'artist', isSceneSeed: true },
        { id: 'scene-1::tier1-us', canonicalId: 'tier1-us', sceneId: 'scene-1', type: 'artist' },
        { id: 'scene-1::tier2a-us', canonicalId: 'tier2a-us', sceneId: 'scene-1', type: 'artist' },
        { id: 'scene-1::tier2b-us', canonicalId: 'tier2b-us', sceneId: 'scene-1', type: 'artist' },
        { id: 'scene-1::tier3a-us', canonicalId: 'tier3a-us', sceneId: 'scene-1', type: 'artist' },
        { id: 'scene-1::tier3b-us', canonicalId: 'tier3b-us', sceneId: 'scene-1', type: 'artist' },
      ];
      const links: GravityGraphLink[] = [
        { source: 'scene-1::root-us', target: 'scene-1::tier1-us', weight: 0.9 },
        { source: 'scene-1::root-us', target: 'scene-1::tier2a-us', weight: 0.7 },
        { source: 'scene-1::root-us', target: 'scene-1::tier2b-us', weight: 0.55 },
        { source: 'scene-1::root-us', target: 'scene-1::tier3a-us', weight: 0.3 },
        { source: 'scene-1::root-us', target: 'scene-1::tier3b-us', weight: 0.18 },
      ];

      expect(computeLineageProximity({ artistId: 'tier1-us', targetRootId: 'root-us', nodes, links })).toEqual({
        dots: 5,
        strength: 0.9,
        hops: 1,
        viaCrossover: false,
        label: 'Inner Circle',
      });
      expect(computeLineageProximity({ artistId: 'tier2a-us', targetRootId: 'root-us', nodes, links })).toEqual({
        dots: 4,
        strength: 0.7,
        hops: 1,
        viaCrossover: false,
        label: 'Close Peer',
      });
      expect(computeLineageProximity({ artistId: 'tier2b-us', targetRootId: 'root-us', nodes, links })).toEqual({
        dots: 3,
        strength: 0.55,
        hops: 1,
        viaCrossover: false,
        label: 'Scene Peer',
      });
      expect(computeLineageProximity({ artistId: 'tier3a-us', targetRootId: 'root-us', nodes, links })).toEqual({
        dots: 2,
        strength: 0.3,
        hops: 1,
        viaCrossover: false,
        label: 'Outer Orbit',
      });
      expect(computeLineageProximity({ artistId: 'tier3b-us', targetRootId: 'root-us', nodes, links })).toEqual({
        dots: 1,
        strength: 0.18,
        hops: 1,
        viaCrossover: false,
        label: 'Far Edge',
      });
    });

    it('applies exact 0.78 per-hop decay across 2-hop and 3-hop paths and selects max-product path', () => {
      const nodes: GravityGraphNode[] = [
        { id: 'root-us', type: 'artist', isSeed: true },
        { id: 'hop1-us', type: 'artist' },
        { id: 'hop2-us', type: 'artist' },
        { id: 'hop3-us', type: 'artist' },
        { id: 'maxhop1-us', type: 'artist' },
        { id: 'maxhop2-us', type: 'artist' },
      ];
      const links: GravityGraphLink[] = [
        // Standard 0.9 chain
        { source: 'root-us', target: 'hop1-us', weight: 0.9 },
        { source: 'hop1-us', target: 'hop2-us', weight: 0.9 },
        { source: 'hop2-us', target: 'hop3-us', weight: 0.9 },
        // Weak direct edge beaten by stronger 2-hop path (0.9 * 0.9 * 0.78 = 0.6318 > 0.30)
        { source: 'root-us', target: 'hop2-us', weight: 0.3 },
        // Theoretical max 2-hop chain (1.0 * 1.0 * 0.78 = 0.78 -> capped at 4 dots, never 5)
        { source: 'root-us', target: 'maxhop1-us', weight: 1.0 },
        { source: 'maxhop1-us', target: 'maxhop2-us', weight: 1.0 },
      ];

      const hop2 = computeLineageProximity({ artistId: 'hop2-us', targetRootId: 'root-us', nodes, links });
      expect(hop2.hops).toBe(2);
      expect(hop2.strength).toBeCloseTo(0.9 * 0.9 * LINEAGE_HOP_DECAY, 4);
      expect(hop2.dots).toBe(3);
      expect(hop2.label).toBe('Scene Peer');

      const hop3 = computeLineageProximity({ artistId: 'hop3-us', targetRootId: 'root-us', nodes, links });
      expect(hop3.hops).toBe(3);
      expect(hop3.strength).toBeCloseTo(0.9 * 0.9 * LINEAGE_HOP_DECAY * 0.9 * LINEAGE_HOP_DECAY, 4);
      expect(hop3.dots).toBe(2);
      expect(hop3.label).toBe('Outer Orbit');

      const max2Hop = computeLineageProximity({ artistId: 'maxhop2-us', targetRootId: 'root-us', nodes, links });
      expect(max2Hop.hops).toBe(2);
      expect(max2Hop.strength).toBe(0.78);
      expect(max2Hop.dots).toBe(4);
      expect(max2Hop.label).toBe('Close Peer');
    });

    it('strictly ignores non-artist petals (genre, label, country, founded)', () => {
      const nodes: GravityGraphNode[] = [
        { id: 'scene-1::root-us', canonicalId: 'root-us', type: 'artist', isSceneSeed: true },
        { id: 'scene-1::peer-us', canonicalId: 'peer-us', type: 'artist' },
        { id: 'scene-1::hardcore-punk', canonicalId: 'hardcore-punk', type: 'genre' },
        { id: 'scene-1::flatspot-records', canonicalId: 'flatspot-records', type: 'label' },
        { id: 'scene-1::united-states', canonicalId: 'united-states', type: 'country' },
        { id: 'scene-1::2010', canonicalId: '2010', type: 'founded' },
      ];
      // Artists share ALL four metadata petals, with ZERO artist <-> artist links
      const links: GravityGraphLink[] = [
        { source: 'scene-1::root-us', target: 'scene-1::hardcore-punk', weight: 0.8 },
        { source: 'scene-1::peer-us', target: 'scene-1::hardcore-punk', weight: 0.8 },
        { source: 'scene-1::root-us', target: 'scene-1::flatspot-records', weight: 0.6 },
        { source: 'scene-1::peer-us', target: 'scene-1::flatspot-records', weight: 0.6 },
        { source: 'scene-1::root-us', target: 'scene-1::united-states', weight: 0.2 },
        { source: 'scene-1::peer-us', target: 'scene-1::united-states', weight: 0.2 },
        { source: 'scene-1::root-us', target: 'scene-1::2010', weight: 0.1 },
        { source: 'scene-1::peer-us', target: 'scene-1::2010', weight: 0.1 },
      ];

      const result = computeLineageProximity({ artistId: 'peer-us', targetRootId: 'root-us', nodes, links });
      expect(result).toEqual({
        dots: 0,
        strength: 0,
        hops: null,
        viaCrossover: false,
        label: 'Unlinked',
      });
    });

    it('traverses multi-scene identity (0-hop 1.0) and sonic_lineage (* 0.80) bridges and flags viaCrossover', () => {
      const nodes: GravityGraphNode[] = [
        // Scene 1
        { id: 'scene-1::title-fight-us', canonicalId: 'title-fight-us', sceneId: 'scene-1', type: 'artist', isSceneSeed: true },
        { id: 'scene-1::fiddlehead-us', canonicalId: 'fiddlehead-us', sceneId: 'scene-1', type: 'artist' },
        // Scene 2
        { id: 'scene-2::turnstile-us', canonicalId: 'turnstile-us', sceneId: 'scene-2', type: 'artist', isSceneSeed: true },
        { id: 'scene-2::fiddlehead-us', canonicalId: 'fiddlehead-us', sceneId: 'scene-2', type: 'artist' },
        { id: 'scene-2::angel-dust-us', canonicalId: 'angel-dust-us', sceneId: 'scene-2', type: 'artist' },
        // Scene 3 (sonic_lineage bridged)
        { id: 'scene-3::radiohead-gb', canonicalId: 'radiohead-gb', sceneId: 'scene-3', type: 'artist', isSceneSeed: true },
        // Scene 4 (unbridged island)
        { id: 'scene-4::kraftwerk-de', canonicalId: 'kraftwerk-de', sceneId: 'scene-4', type: 'artist', isSceneSeed: true },
        { id: 'scene-4::neu-de', canonicalId: 'neu-de', sceneId: 'scene-4', type: 'artist' },
      ];

      const links: GravityGraphLink[] = [
        // Intra-scene 1
        { source: { id: 'scene-1::title-fight-us' }, target: { id: 'scene-1::fiddlehead-us' }, weight: 0.9 },
        // Intra-scene 2
        { source: 'scene-2::fiddlehead-us', target: 'scene-2::turnstile-us', weight: 0.85 },
        { source: 'scene-2::turnstile-us', target: 'scene-2::angel-dust-us', weight: 0.9 },
        // Intra-scene 4
        { source: 'scene-4::kraftwerk-de', target: 'scene-4::neu-de', weight: 0.9 },
      ];

      const crossSceneLinks: GravityCrossSceneLink[] = [
        // Identity bridge: Fiddlehead appears in both Scene 1 & Scene 2
        {
          sourceSceneId: 'scene-1',
          targetSceneId: 'scene-2',
          sourceNodeId: 'scene-1::fiddlehead-us',
          targetNodeId: 'scene-2::fiddlehead-us',
          sourceCanonicalId: 'fiddlehead-us',
          targetCanonicalId: 'fiddlehead-us',
          bridgeType: 'identity',
          weight: 1.0,
        },
        // Sonic lineage bridge: Title Fight (Scene 1) <-> Radiohead (Scene 3)
        {
          sourceSceneId: 'scene-1',
          targetSceneId: 'scene-3',
          sourceNodeId: 'scene-1::title-fight-us',
          targetNodeId: 'scene-3::radiohead-gb',
          sourceCanonicalId: 'title-fight-us',
          targetCanonicalId: 'radiohead-gb',
          bridgeType: 'sonic_lineage',
          weight: 0.85,
        },
      ];

      // Identity bridge: Title Fight -> Fiddlehead (0.90) -> identity (1.0, 0-hop) -> Turnstile (0.85 * 0.78)
      const turnstileVsTitleFight = computeLineageProximity({
        artistId: 'turnstile-us',
        targetRootId: 'title-fight-us',
        nodes,
        links,
        crossSceneLinks,
      });
      expect(turnstileVsTitleFight.viaCrossover).toBe(true);
      expect(turnstileVsTitleFight.hops).toBe(2);
      expect(turnstileVsTitleFight.strength).toBeCloseTo(0.9 * 1.0 * 0.85 * LINEAGE_HOP_DECAY, 4);
      expect(turnstileVsTitleFight.dots).toBe(3);
      expect(turnstileVsTitleFight.label).toBe('Scene Peer');

      // Sonic lineage bridge: Title Fight -> Radiohead (0.85 * 0.80 = 0.68)
      const radioheadVsTitleFight = computeLineageProximity({
        artistId: 'radiohead-gb',
        targetRootId: 'title-fight-us',
        nodes,
        links,
        crossSceneLinks,
      });
      expect(radioheadVsTitleFight.viaCrossover).toBe(true);
      expect(radioheadVsTitleFight.hops).toBe(1);
      expect(radioheadVsTitleFight.strength).toBeCloseTo(0.85 * LINEAGE_SONIC_BRIDGE_MULTIPLIER, 4);
      expect(radioheadVsTitleFight.dots).toBe(4);
      expect(radioheadVsTitleFight.label).toBe('Close Peer');

      // Crossover artist appearing directly in Scene 1 prefers non-crossover same-scene path
      const fiddleheadVsTitleFight = computeLineageProximity({
        artistId: 'fiddlehead-us',
        targetRootId: 'title-fight-us',
        nodes,
        links,
        crossSceneLinks,
      });
      expect(fiddleheadVsTitleFight.viaCrossover).toBe(false);
      expect(fiddleheadVsTitleFight.hops).toBe(1);
      expect(fiddleheadVsTitleFight.strength).toBe(0.9);
      expect(fiddleheadVsTitleFight.dots).toBe(5);

      // Unbridged Scene 4 returns 0 dots Unlinked
      const neuVsTitleFight = computeLineageProximity({
        artistId: 'neu-de',
        targetRootId: 'title-fight-us',
        nodes,
        links,
        crossSceneLinks,
      });
      expect(neuVsTitleFight).toEqual({
        dots: 0,
        strength: 0,
        hops: null,
        viaCrossover: false,
        label: 'Unlinked',
      });
    });

    it('matches bare-vs-ISO slugs like end-it <-> end-it-us while isolating homonyms like oasis-gb vs oasis-us', () => {
      const nodes: GravityGraphNode[] = [
        { id: 'scene-1::end-it-us', canonicalId: 'end-it-us', label: 'End It', type: 'artist', isSceneSeed: true },
        { id: 'scene-1::buggin-us', canonicalId: 'buggin-us', label: 'Buggin', type: 'artist' },
        { id: 'scene-2::oasis-gb', canonicalId: 'oasis-gb', label: 'Oasis', type: 'artist', isSceneSeed: true },
        { id: 'scene-2::oasis-us', canonicalId: 'oasis-us', label: 'Oasis', type: 'artist' },
      ];
      const links: GravityGraphLink[] = [
        { source: 'scene-1::end-it-us', target: 'scene-1::buggin-us', weight: 0.9 },
      ];

      const endItMatch = computeLineageProximity({
        artistId: 'buggin',
        targetRootId: 'end-it',
        nodes,
        links,
      });
      expect(endItMatch.dots).toBe(5);
      expect(endItMatch.strength).toBe(0.9);

      // Distinct country-suffixed homonyms must NOT match each other
      const homonymCheck = computeLineageProximity({
        artistId: 'oasis-us',
        targetRootId: 'oasis-gb',
        nodes,
        links,
      });
      expect(homonymCheck.dots).toBe(0);
      expect(homonymCheck.label).toBe('Unlinked');
    });

    it('ranks target roots cleanly and enforces Root-to-Sibling-Root exclusion', () => {
      const nodes: GravityGraphNode[] = [
        { id: 'scene-1::title-fight-us', canonicalId: 'title-fight-us', sceneId: 'scene-1', label: 'Title Fight', type: 'artist', isSceneSeed: true },
        { id: 'scene-1::fiddlehead-us', canonicalId: 'fiddlehead-us', sceneId: 'scene-1', label: 'Fiddlehead', type: 'artist' },
        { id: 'scene-2::turnstile-us', canonicalId: 'turnstile-us', sceneId: 'scene-2', label: 'Turnstile', type: 'artist', isSceneSeed: true },
        { id: 'scene-2::fiddlehead-us', canonicalId: 'fiddlehead-us', sceneId: 'scene-2', label: 'Fiddlehead', type: 'artist' },
        { id: 'scene-3::radiohead-gb', canonicalId: 'radiohead-gb', sceneId: 'scene-3', label: 'Radiohead', type: 'artist', isSceneSeed: true },
      ];
      const links: GravityGraphLink[] = [
        { source: 'scene-1::title-fight-us', target: 'scene-1::fiddlehead-us', weight: 0.9 },
        { source: 'scene-2::turnstile-us', target: 'scene-2::fiddlehead-us', weight: 0.85 },
      ];
      const crossSceneLinks: GravityCrossSceneLink[] = [
        {
          sourceNodeId: 'scene-1::fiddlehead-us',
          targetNodeId: 'scene-2::fiddlehead-us',
          bridgeType: 'identity',
          weight: 1.0,
        },
        {
          sourceNodeId: 'scene-1::title-fight-us',
          targetNodeId: 'scene-3::radiohead-gb',
          bridgeType: 'sonic_lineage',
          weight: 0.85,
        },
      ];
      const scenes: GravitySceneInput[] = [
        { sceneId: 'scene-1', sceneIndex: 0, seedArtists: 'Title Fight', seedIds: ['title-fight-us'] },
        { sceneId: 'scene-2', sceneIndex: 1, seedArtists: 'Turnstile', seedIds: ['turnstile-us'] },
        { sceneId: 'scene-3', sceneIndex: 2, seedArtists: 'Radiohead', seedIds: ['radiohead-gb'] },
      ];

      // 1. Single-root scene: sole root returns empty array (Gravity hidden on sole root)
      const singleSceneRoots = resolveGravityTargetRoots({
        artistId: 'title-fight-us',
        activeSceneId: 'scene-1',
        nodes: nodes.slice(0, 2),
        links: links.slice(0, 1),
        scenes: [scenes[0]],
      });
      expect(singleSceneRoots).toEqual([]);

      // 2. Multi-root Zcene: Root artist excludes itself and compares against sibling roots ranked by strength
      // Radiohead (0.68 via sonic_lineage) ranks ahead of Turnstile (0.5967 via identity + 2-hop)
      const titleFightSiblingRoots = resolveGravityTargetRoots({
        artistId: 'title-fight-us',
        activeSceneId: 'scene-1',
        nodes,
        links,
        crossSceneLinks,
        scenes,
      });
      expect(titleFightSiblingRoots.map((r) => r.canonicalId)).toEqual([
        'radiohead-gb',
        'turnstile-us',
      ]);
      expect(titleFightSiblingRoots[0].lineage.dots).toBe(4);
      expect(titleFightSiblingRoots[1].lineage.dots).toBe(3);

      // 3. Non-root artist defaults to active scene's root first
      const fiddleheadInScene2 = resolveGravityTargetRoots({
        artistId: 'fiddlehead-us',
        activeSceneId: 'scene-2',
        nodes,
        links,
        crossSceneLinks,
        scenes,
      });
      expect(fiddleheadInScene2[0].canonicalId).toBe('turnstile-us');
      expect(fiddleheadInScene2[0].isActiveSceneRoot).toBe(true);
      expect(fiddleheadInScene2).toHaveLength(3);

      // 4. Scene-scoped snippet helper restricts strictly to requested scene(s)
      const snippetScoped = resolveGravityTargetRoots({
        artistId: 'fiddlehead-us',
        activeSceneId: 'scene-2',
        nodes,
        links,
        crossSceneLinks,
        scenes,
        restrictToSceneIds: ['scene-2'],
      });
      expect(snippetScoped.map((r) => r.canonicalId)).toEqual(['turnstile-us']);

      // 5. Project root identification helper
      const allRoots = collectProjectGravityRoots({ nodes, scenes });
      expect(isArtistProjectRoot('title-fight-us', allRoots)).toBe(true);
      expect(isArtistProjectRoot('fiddlehead-us', allRoots)).toBe(false);
    });
  });

  // ── Part 4: Backend Schema, Write Preservation & Cache Agnosticism ───────────
  describe('Part 4: Backend sonicDna schema, label omission & legacy cache qualification', () => {
    it('requires 6-axis integer sonicDna in ARTIST_NODE_DETAILS_SCHEMA and omits it in LABEL_NODE_DETAILS_SCHEMA', () => {
      const artistProps = ARTIST_NODE_DETAILS_SCHEMA.properties as Record<string, any>;
      expect(artistProps.sonicDna).toBeDefined();
      expect(ARTIST_NODE_DETAILS_SCHEMA.required).toContain('sonicDna');

      for (const axis of SONIC_DNA_AXES) {
        expect(artistProps.sonicDna.properties[axis]).toBeDefined();
        expect(artistProps.sonicDna.required).toContain(axis);
      }

      const labelProps = LABEL_NODE_DETAILS_SCHEMA.properties as Record<string, any>;
      expect(labelProps.sonicDna).toBeUndefined();
      expect(LABEL_NODE_DETAILS_SCHEMA.required).not.toContain('sonicDna');
    });

    it('includes the calibrated SONIC DNA SPECIFICATION in FETCH_NODE_DETAILS_PROMPT_TEMPLATE without em-dashes', () => {
      const startIdx = FETCH_NODE_DETAILS_PROMPT_TEMPLATE.indexOf('SONIC DNA SPECIFICATION');
      const endIdx = FETCH_NODE_DETAILS_PROMPT_TEMPLATE.indexOf('Your task is to generate a JSON object');
      expect(startIdx).toBeGreaterThan(-1);
      expect(endIdx).toBeGreaterThan(startIdx);
      const rubricSlice = FETCH_NODE_DETAILS_PROMPT_TEMPLATE.slice(startIdx, endIdx);
      for (const axis of SONIC_DNA_AXES) {
        expect(rubricSlice).toContain(`"${axis}"`);
      }
      expect(rubricSlice).not.toContain('—');
    });

    it('keeps isFullyQualifiedEntityProfile 100% sonicDna-agnostic for legacy cached artists', () => {
      const legacyArtistWithoutSonicDna = {
        summary:
          'Turnstile is an American hardcore punk band formed in Baltimore in 2010, celebrated for fusing classic punk urgency with melodic hooks and infectious groove.',
        imageUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music125/v4/test/600x600bb.jpg',
        details: {
          artist: 'Turnstile',
          genre: 'Hardcore Punk',
          style: 'Melodic',
          origin: 'Baltimore, United States',
          founded: '2010',
          notableArtists: ['Trapped Under Ice', 'Angel Du$t', 'Fiddlehead'],
        },
        members: ['Brendan Yates (Vocals)', 'Franz Lyons (Bass)'],
        discography: [{ albumName: 'Glow On', releaseYear: '2021' }],
        links: [{ site: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/Turnstile_(band)' }],
        recommendationReason:
          'Turnstile expanded modern hardcore into crossover spaces while retaining raw live intensity.',
        youtubeSearchQuery: 'Turnstile hardcore punk official music video',
      };

      expect(
        isFullyQualifiedEntityProfile(legacyArtistWithoutSonicDna, false, 'us', {
          requireMembersAndPeers: true,
        })
      ).toBe(true);

      const artistWithSonicDna = {
        ...legacyArtistWithoutSonicDna,
        sonicDna: {
          aggression: 8,
          atmosphere: 3,
          melody: 6,
          experimentation: 4,
          electronic: 1,
          drive: 9,
        },
      };

      expect(
        isFullyQualifiedEntityProfile(artistWithSonicDna, false, 'us', {
          requireMembersAndPeers: true,
        })
      ).toBe(true);

      // Confirm normalizeDetailsForWrite preserves sonicDna intact
      const normalized = normalizeDetailsForWrite(artistWithSonicDna);
      expect(normalized.sonicDna).toEqual(artistWithSonicDna.sonicDna);
    });

    it('wires sanitizeSonicDna through all 4 manual App.tsx hydration sites and backend guards', () => {
      const appSrc = readRepoFile('App.tsx');
      const sanitizeCalls = appSrc.match(/sanitizeSonicDna\(/g) || [];
      expect(sanitizeCalls.length).toBeGreaterThanOrEqual(4);
      expect(appSrc).toContain('gainsSonicDna');
      expect(appSrc).toContain('sonicDna: v.sonicDna || existing.sonicDna');

      const healerSrc = readRepoFile('functions/src/healOrphanedAsset.ts');
      expect(healerSrc).toContain('delete synthesizedDetails.sonicDna');

      const jobSrc = readRepoFile('functions/src/processCurationJob.ts');
      expect(jobSrc).toContain('sanitizeSonicDna(aData.sonicDna)');

      const curatorSrc = readRepoFile('functions/src/services/curatorService.ts');
      expect(curatorSrc).toContain('delete hydratedDetails.sonicDna');
      expect(curatorSrc).toContain('sanitizeSonicDna(details.sonicDna)');
    });
  });
});
