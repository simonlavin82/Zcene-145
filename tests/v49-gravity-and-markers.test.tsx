import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, within, waitFor, act } from '@testing-library/react';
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
  normalizeGravityEntityId,
  normalizeGravityRootOverrides,
  areGravityRootOverridesEqual,
  pruneGravityRootOverrides,
  GravityGraphNode,
  GravityGraphLink,
  GravityCrossSceneLink,
  GravitySceneInput,
} from '../shared/gravity';
import { computeAutosaveDocSnapshot } from '../utils/projectHydrationFingerprint';
import { isFullyQualifiedEntityProfile, qualifyCacheEntry } from '../services/cacheQualification';
import { enforceArtistCacheSchema } from '../services/artistCacheService';
import {
  ARTIST_NODE_DETAILS_SCHEMA,
  LABEL_NODE_DETAILS_SCHEMA,
  FETCH_NODE_DETAILS_PROMPT_TEMPLATE,
} from '../functions/src/services/curatorService';
import { normalizeDetailsForWrite } from '../functions/src/processCurationJob';
import { normalizeHealedAssetPayload } from '../App';
import { NodeDetailsCard, DetailsPanel, evaluateOriginMarkerMatch } from '../components/DetailsPanel';
import { MyTasteDialog, STYLE_ERA_MAX, computeDefaultMarkerEraWindow } from '../components/SharedModals';
import Header from '../components/Header';
import * as d3 from 'd3';
import GraphPage from '../components/GraphPage';
import MusicGraph, {
  splitSnippetSubjectHighlight,
  computeCameraFraming,
  computeDesktopSafeCameraBand,
  computeNodesVisualBounds,
  computeScenePhysicsProfile,
  computeArtistLinkDistance,
  computeArtistLinkStrength,
  computeNodeCollisionRadius,
  shouldReframeOnInitialResize,
  INITIAL_RESIZE_REFRAME_WINDOW_MS,
  isSameCanonicalEntityNode,
  isSelfBridgeSnippetLink,
  resolveNavigableSnippetTarget,
  ZOOM_IN_STEP_MULTIPLIER,
  ZOOM_OUT_STEP_MULTIPLIER,
  SCENE_FOCUS_ZOOM_MULTIPLIER_DESKTOP,
  SCENE_FOCUS_ZOOM_MULTIPLIER_MOBILE,
  SCENE_FOCUS_MOBILE_VERTICAL_CAP,
  SCENE_FOCUS_MAX_SCALE_DESKTOP,
  SCENE_FOCUS_MAX_SCALE_MOBILE,
  ATLAS_LABEL_WORLD_CLEARANCE,
  ATLAS_LABEL_SCREEN_LIFT,
  ATLAS_LABEL_FIT_TOP_PADDING,
  resolveAtlasSceneLabel,
  computeAtlasLabelOpacity,
  computeAtlasLabelLayout,
  shouldSuppressAtlasLabels,
  computeAtlasSceneAnchors,
} from '../components/MusicGraph';
import {
  areDuplicateArtistNodes,
  resolveSceneNodeOverlaps,
  SCENE_HORIZONTAL_STRIDE,
  SCENE_TERRITORY_MAX_DX,
  SCENE_TERRITORY_MAX_DY,
} from '../shared/multiSceneUtils';
import { GravityReadout, SnippetGravityStrip, computeSnippetGravityRows } from '../components/GravityReadout';
import HelpPage from '../components/HelpPage';
import { GraphData, Node as ZceneNode, NodeDetails, ProjectScene, CrossSceneLink } from '../types';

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

    it('buckets 5 dots (Sonic Twin) for identical and tight-RMS pairs (<= 1.10)', () => {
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
      expect(twin!.rmsDiff).toBeLessThanOrEqual(1.1);
    });

    it('buckets 4 dots (Close DNA) for RMS between 1.10 and 2.25 (including ~1.15 Bjork vs Radiohead)', () => {
      const close = computeSoundSimilarity(turnstile, fugazi);
      expect(close).not.toBeNull();
      expect(close!.dots).toBe(4);
      expect(close!.label).toBe('Close DNA');
      expect(close!.rmsDiff).toBeGreaterThan(1.1);
      expect(close!.rmsDiff).toBeLessThanOrEqual(2.25);

      // Regression: live Radiohead {4,8,8,9,7,6} vs representative Bjork {3,9,8,10,9,5} (rmsDiff = 1.1547)
      // must bucket into 4 dots (Close DNA), keeping 5/5 (Sonic Twin) genuinely earned.
      const radioheadLive: SonicDna = {
        aggression: 4,
        atmosphere: 8,
        melody: 8,
        experimentation: 9,
        electronic: 7,
        drive: 6,
      };
      const bjorkRepresentative: SonicDna = {
        aggression: 3,
        atmosphere: 9,
        melody: 8,
        experimentation: 10,
        electronic: 9,
        drive: 5,
      };
      const radioheadVsBjork = computeSoundSimilarity(radioheadLive, bjorkRepresentative);
      expect(radioheadVsBjork).not.toBeNull();
      expect(radioheadVsBjork!.rmsDiff).toBeCloseTo(Math.sqrt(8 / 6), 4);
      expect(radioheadVsBjork!.dots).toBe(4);
      expect(radioheadVsBjork!.label).toBe('Close DNA');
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

      // Co-resident same-scene priority: Scene 1 Suede vs Scene 1 Radiohead MUST stay strictly
      // intra-scene (`viaCrossover: false`) even when a stronger cross-scene detour via Scene 2 exists
      const coResNodes: GravityGraphNode[] = [
        { id: 'scene-1::radiohead-gb', canonicalId: 'radiohead-gb', sceneId: 'scene-1', label: 'Radiohead', type: 'artist', isSceneSeed: true },
        { id: 'scene-1::blur-gb', canonicalId: 'blur-gb', sceneId: 'scene-1', label: 'Blur', type: 'artist' },
        { id: 'scene-1::pulp-gb', canonicalId: 'pulp-gb', sceneId: 'scene-1', label: 'Pulp', type: 'artist' },
        { id: 'scene-1::suede-gb', canonicalId: 'suede-gb', sceneId: 'scene-1', label: 'Suede', type: 'artist' },
        { id: 'scene-2::radiohead-gb', canonicalId: 'radiohead-gb', sceneId: 'scene-2', label: 'Radiohead', type: 'artist', isSceneSeed: true },
        { id: 'scene-2::pulp-gb', canonicalId: 'pulp-gb', sceneId: 'scene-2', label: 'Pulp', type: 'artist' },
        { id: 'scene-2::madball-us', canonicalId: 'madball-us', sceneId: 'scene-2', label: 'Madball', type: 'artist', isSceneSeed: true },
      ];
      const coResLinks: GravityGraphLink[] = [
        // Weak 3-hop intra-scene path in Scene 1: 0.50 * 0.50 * 0.78 * 0.50 * 0.78 = 0.0761
        { source: 'scene-1::radiohead-gb', target: 'scene-1::blur-gb', weight: 0.5 },
        { source: 'scene-1::blur-gb', target: 'scene-1::pulp-gb', weight: 0.5 },
        { source: 'scene-1::pulp-gb', target: 'scene-1::suede-gb', weight: 0.5 },
        // Stronger detour in Scene 2 that would beat 0.0761 if cross-scene bridges were allowed
        { source: 'scene-2::radiohead-gb', target: 'scene-2::pulp-gb', weight: 0.95 },
        { source: 'scene-2::pulp-gb', target: 'scene-2::madball-us', weight: 0.7 },
      ];
      const coResCrossLinks: GravityCrossSceneLink[] = [
        {
          sourceSceneId: 'scene-1',
          targetSceneId: 'scene-2',
          sourceNodeId: 'scene-1::radiohead-gb',
          targetNodeId: 'scene-2::radiohead-gb',
          sourceCanonicalId: 'radiohead-gb',
          targetCanonicalId: 'radiohead-gb',
          bridgeType: 'identity',
        },
        {
          sourceSceneId: 'scene-1',
          targetSceneId: 'scene-2',
          sourceNodeId: 'scene-1::pulp-gb',
          targetNodeId: 'scene-2::pulp-gb',
          sourceCanonicalId: 'pulp-gb',
          targetCanonicalId: 'pulp-gb',
          bridgeType: 'identity',
        },
      ];
      const suedeVsRadiohead = computeLineageProximity({
        artistId: 'suede-gb',
        targetRootId: 'radiohead-gb',
        nodes: coResNodes,
        links: coResLinks,
        crossSceneLinks: coResCrossLinks,
      });
      expect(suedeVsRadiohead.viaCrossover).toBe(false);
      expect(suedeVsRadiohead.hops).toBe(3);
      expect(suedeVsRadiohead.dots).toBe(1);
      expect(suedeVsRadiohead.label).toBe('Far Edge');

      // Non-co-resident comparison (Scene 1 Suede vs Scene 2 Madball) still traverses cross-scene bridges
      const suedeVsMadball = computeLineageProximity({
        artistId: 'suede-gb',
        targetRootId: 'madball-us',
        nodes: coResNodes,
        links: coResLinks,
        crossSceneLinks: coResCrossLinks,
      });
      expect(suedeVsMadball.viaCrossover).toBe(true);
      expect(suedeVsMadball.dots).toBeGreaterThan(0);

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

    it('enforces hard 6-axis sonicDna on artists (labels exempt) and terminal imageUrl null guard when itunesScrapeVersion >= 4', () => {
      const validSonicDna: SonicDna = {
        aggression: 8,
        atmosphere: 3,
        melody: 6,
        experimentation: 4,
        electronic: 1,
        drive: 9,
      };
      const baseArtistWithoutSonicDna = {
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
        memberSlugs: ['brendan-yates', 'franz-lyons'],
        producers: ['Mike Elizondo'],
        producerSlugs: ['mike-elizondo'],
        discography: [{ albumName: 'Glow On', releaseYear: '2021' }],
        links: [{ site: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/Turnstile_(band)' }],
        recommendationReason:
          'Turnstile expanded modern hardcore into crossover spaces while retaining raw live intensity.',
        youtubeSearchQuery: 'Turnstile hardcore punk official music video',
      };

      const validGraph = JSON.stringify({
        nodes: [
          { id: 'turnstile-us', type: 'artist', label: 'Turnstile' },
          { id: 'united-states', type: 'country', label: 'United States' },
        ],
        links: [{ source: 'turnstile-us', target: 'united-states', weight: 0.2 }],
      });
      const validRationale =
        'Turnstile bridges classic Baltimore hardcore intensity with infectious crossover melody and expansive modern punk sensibility.';

      // 1. Artist missing sonicDna -> rejected by isFullyQualifiedEntityProfile AND STUB in qualifyCacheEntry
      expect(
        isFullyQualifiedEntityProfile(baseArtistWithoutSonicDna, false, 'us', {
          requireMembersAndPeers: true,
        })
      ).toBe(false);
      expect(isFullyQualifiedEntityProfile(baseArtistWithoutSonicDna, false, 'us')).toBe(false);

      const missingDnaDoc = {
        artistId: 'turnstile-us',
        cacheKey: 'turnstile-us',
        graphData: validGraph,
        synthesisRationale: validRationale,
        detailsCache: baseArtistWithoutSonicDna,
      };
      const missingDnaVerdict = qualifyCacheEntry(missingDnaDoc, 'turnstile-us');
      expect(missingDnaVerdict.verdict).toBe('STUB');
      expect(missingDnaVerdict.isFullyQualified).toBe(false);
      expect(missingDnaVerdict.isStructurallyUsable).toBe(false);
      expect(missingDnaVerdict.missing).toContain('sonicDna');

      // 2. Artist with incomplete or malformed sonicDna -> rejected
      const partialDnaArtist = {
        ...baseArtistWithoutSonicDna,
        sonicDna: { aggression: 8, atmosphere: 3, melody: 6 },
      };
      expect(isFullyQualifiedEntityProfile(partialDnaArtist, false, 'us')).toBe(false);
      const invalidAxisArtist = {
        ...baseArtistWithoutSonicDna,
        sonicDna: { ...validSonicDna, drive: 'loud' },
      };
      expect(isFullyQualifiedEntityProfile(invalidAxisArtist, false, 'us')).toBe(false);

      // 3. Artist with valid 6-axis sonicDna -> passes both isFullyQualifiedEntityProfile and qualifyCacheEntry
      const artistWithSonicDna = {
        ...baseArtistWithoutSonicDna,
        sonicDna: validSonicDna,
      };
      expect(
        isFullyQualifiedEntityProfile(artistWithSonicDna, false, 'us', {
          requireMembersAndPeers: true,
        })
      ).toBe(true);
      const healthyVerdict = qualifyCacheEntry(
        { ...missingDnaDoc, detailsCache: artistWithSonicDna },
        'turnstile-us'
      );
      expect(healthyVerdict.verdict).toBe('TOPOLOGY_HIT');
      expect(healthyVerdict.isFullyQualified).toBe(true);

      // 4. Record Labels remain 100% exempt from sonicDna
      const validLabel = {
        summary:
          'Roadrunner Records is a prominent rock and metal label whose roster shaped generations of heavy crossover music.',
        imageUrl: null,
        details: {
          genre: 'Hardcore / Metal',
          origin: 'New York, United States',
          founded: '1980',
          parentLabel: null,
          parentLabelSlug: null,
          notableArtists: ['Turnstile', 'Slipknot', 'Type O Negative'],
        },
        founders: [],
        founderSlugs: [],
        discography: [],
        recommendationReason: 'Key crossover label that bridged underground heavy scenes with global reach.',
      };
      expect(isFullyQualifiedEntityProfile(validLabel, true)).toBe(true);

      // 5. Terminal imageUrl: null or "" with itunesScrapeVersion >= 4 passes; < 4 or missing fails
      const terminalNullArtist = {
        ...artistWithSonicDna,
        imageUrl: null,
        itunesScrapeVersion: 4,
      };
      const terminalEmptyArtist = {
        ...artistWithSonicDna,
        imageUrl: '',
        itunesScrapeVersion: 4,
      };
      expect(
        isFullyQualifiedEntityProfile(terminalNullArtist, false, 'us', {
          requireMembersAndPeers: true,
        })
      ).toBe(true);
      expect(isFullyQualifiedEntityProfile(terminalEmptyArtist, false, 'us')).toBe(true);
      expect(
        qualifyCacheEntry({ ...missingDnaDoc, detailsCache: terminalNullArtist }, 'turnstile-us').verdict
      ).toBe('TOPOLOGY_HIT');
      expect(
        qualifyCacheEntry({ ...missingDnaDoc, detailsCache: terminalEmptyArtist }, 'turnstile-us').verdict
      ).toBe('TOPOLOGY_HIT');

      const unscrapedNullV3 = { ...artistWithSonicDna, imageUrl: null, itunesScrapeVersion: 3 };
      const unscrapedEmptyMissingVer = { ...artistWithSonicDna, imageUrl: '' };
      expect(isFullyQualifiedEntityProfile(unscrapedNullV3, false, 'us')).toBe(false);
      expect(isFullyQualifiedEntityProfile(unscrapedEmptyMissingVer, false, 'us')).toBe(false);
      expect(
        qualifyCacheEntry({ ...missingDnaDoc, detailsCache: unscrapedNullV3 }, 'turnstile-us').isFullyQualified
      ).toBe(false);

      // 6. enforceArtistCacheSchema enforces sonicDna on artists and defensively strips it on labels
      expect(() =>
        enforceArtistCacheSchema({
          artistId: 'turnstile-us',
          detailsCache: baseArtistWithoutSonicDna,
        })
      ).toThrow(/sonicDna/i);
      expect(() =>
        enforceArtistCacheSchema({
          artistId: 'turnstile-us',
          detailsCache: artistWithSonicDna,
        })
      ).not.toThrow();

      const labelWritePayload: any = {
        type: 'label',
        labelId: 'roadrunner',
        sonicDna: validSonicDna,
        detailsCache: { ...validLabel, sonicDna: validSonicDna },
      };
      expect(() => enforceArtistCacheSchema(labelWritePayload)).not.toThrow();
      expect('sonicDna' in labelWritePayload).toBe(false);
      expect('sonicDna' in labelWritePayload.detailsCache).toBe(false);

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
      expect(healerSrc).toContain('CURRENT_ITUNES_SCRAPE_VERSION');
      expect(healerSrc).toContain('synthesizedDetails.itunesScrapeVersion = CURRENT_ITUNES_SCRAPE_VERSION');
      expect(healerSrc).toContain('synthesizedDetails.details?.founded');

      const jobSrc = readRepoFile('functions/src/processCurationJob.ts');
      expect(jobSrc).toContain('sanitizeSonicDna(aData.sonicDna)');
      expect(jobSrc).toContain('sanitizeSonicDna(details.sonicDna)');
      expect(jobSrc).toContain('hasTerminalNullScrape');

      const curatorSrc = readRepoFile('functions/src/services/curatorService.ts');
      expect(curatorSrc).toContain('delete hydratedDetails.sonicDna');
      expect(curatorSrc).toContain('sanitizeSonicDna(details.sonicDna)');
    });

    it('preserves sonicDna, itunesArtistId, heroItunesCollectionId, itunesScrapeVersion, and preview audio in handleAssetHealed for artists while locking labels to null artwork without sonicDna/style', () => {
      const appSrc = readRepoFile('App.tsx');
      expect(appSrc).toContain('normalizeHealedAssetPayload(payload, entityType, entityId)');

      const artistNormalized = normalizeHealedAssetPayload(
        {
          summary: 'Alkaline Trio is an American punk rock band formed in McHenry, Illinois in 1996.',
          imageUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music124/v4/11/22/33/600x600bb.jpg',
          itunesArtistId: 282647,
          heroItunesCollectionId: 1485062101,
          itunesScrapeVersion: 4,
          previewUrl: 'https://audio-ssl.itunes.apple.com/preview.m4a',
          previewTrackName: 'Private Eye',
          sonicDna: { aggression: 7, atmosphere: 4, melody: 8, experimentation: 4, electronic: 1, drive: 8 },
          details: {
            artist: 'Alkaline Trio',
            genre: 'Punk Rock',
            style: 'Melodic',
            origin: 'Chicago, USA',
            founded: '1996',
            notableArtists: ['Bayside', 'Hot Water Music'],
          },
          members: ['Matt Skiba (Vocals, Guitar)'],
          discography: [{ albumName: 'From Here to Infirmary', releaseYear: '2001' }],
        },
        'artist',
        'alkaline-trio-us'
      );

      expect(artistNormalized.sonicDna).toEqual({
        aggression: 7,
        atmosphere: 4,
        melody: 8,
        experimentation: 4,
        electronic: 1,
        drive: 8,
      });
      expect(artistNormalized.itunesArtistId).toBe(282647);
      expect(artistNormalized.heroItunesCollectionId).toBe(1485062101);
      expect((artistNormalized as any).itunesScrapeVersion).toBe(4);
      expect(artistNormalized.previewUrl).toBe('https://audio-ssl.itunes.apple.com/preview.m4a');
      expect(artistNormalized.previewTrackName).toBe('Private Eye');
      expect(artistNormalized.details.style).toBe('Melodic');

      const labelNormalized = normalizeHealedAssetPayload(
        {
          summary: 'Vagrant Records is an independent American record label founded in 1996.',
          imageUrl: 'https://example.com/should-be-nulled.jpg',
          itunesArtistId: 999,
          sonicDna: { aggression: 7, atmosphere: 4, melody: 8, experimentation: 4, electronic: 1, drive: 8 },
          details: {
            artist: 'Vagrant',
            genre: 'Emo',
            style: 'Midwest',
            origin: 'Los Angeles, USA',
            founded: '1996',
            notableArtists: ['Alkaline Trio', 'The Get Up Kids'],
          },
        },
        'label',
        'vagrant'
      );

      expect(labelNormalized.imageUrl).toBeNull();
      expect(labelNormalized.sonicDna).toBeUndefined();
      expect('style' in labelNormalized.details).toBe(false);
      expect(labelNormalized.itunesArtistId).toBeUndefined();
    });
  });
});

describe('V49.0 Phase 2: Markers Rename, Iconography, Relocation & Country-Only Origin Alias Polish', () => {
  // ── Part 5: Markers Copy, Iconography & Backwards Compatibility ──────────────
  describe('Part 5: Markers rename, stylus_highlighter & Zine edit_square iconography', () => {
    it('replaces Flame with stylus_highlighter across Header, SharedModals, and DetailsPanel and upgrades Zine Edit to edit_square', () => {
      const headerSrc = readRepoFile('components/Header.tsx');
      const modalsSrc = readRepoFile('components/SharedModals.tsx');
      const detailsSrc = readRepoFile('components/DetailsPanel.tsx');

      // Zero Flame imports or usage in all 3 files
      expect(headerSrc).not.toContain('Flame');
      expect(modalsSrc).not.toContain('Flame');
      expect(detailsSrc).not.toContain('Flame');

      // stylus_highlighter present across all 3 files
      expect(headerSrc).toContain('stylus_highlighter');
      expect(modalsSrc).toContain('stylus_highlighter');
      expect(detailsSrc).toContain('stylus_highlighter');

      // Backwards-compatible storage/event keys untouched
      expect(headerSrc).toContain('zcene_user_taste');
      expect(headerSrc).toContain('open-taste-modal');

      // User-facing Markers copy (zero em-dashes in updated strings)
      expect(detailsSrc).toContain('title="Add to Markers"');
      expect(detailsSrc).not.toContain('title="Remove Marker"');
      expect(detailsSrc).toContain('<MarkerInkPopover');
      expect(detailsSrc).toContain('Maximum 5 markers reached');
      expect(detailsSrc).not.toContain('Add to Style');
      expect(detailsSrc).not.toContain('Remove Profile');
      expect(detailsSrc).not.toContain('Maximum 5 taste profiles reached');

      // Zine sticky-header [ Edit ] toggles use edit_square (mobile + desktop)
      const editSquareMatches = detailsSrc.match(/isEditingZine \? 'check' : 'edit_square'/g) || [];
      expect(editSquareMatches).toHaveLength(2);
    });

    it('renders Markers button with stylus_highlighter in Header (desktop + mobile overflow)', () => {
      render(
        <Header
          user={{ uid: 'u-1', email: 'fan@zcene.online' } as any}
          view="graph"
          projectName="Test Board"
          isSmallScreen={false}
          isMagazineViewOpen={false}
          stackCount={0}
          isStackNew={false}
          onOpenStack={vi.fn()}
          onNavigate={vi.fn()}
          onLogin={vi.fn()}
          onLogout={vi.fn()}
          onDeleteAccount={vi.fn()}
          isAdmin={false}
          isProfileOpen={false}
          setIsProfileOpen={vi.fn()}
          isDeleteAccountModalOpen={false}
          setIsDeleteAccountModalOpen={vi.fn()}
          isMenuOpen={false}
          setIsMenuOpen={vi.fn()}
        />
      );

      const markersBtn = screen.getByTitle('Markers');
      expect(markersBtn).toBeInTheDocument();
      expect(markersBtn.textContent).toContain('stylus_highlighter');
      expect(markersBtn.textContent).toContain('Markers');
    });

    it('renders MyTasteDialog with Markers copy, empty state, Marker Name, Marker 1 default, and keeps slot #3 labeled Style', () => {
      render(
        <MyTasteDialog
          isOpen={true}
          onClose={vi.fn()}
          taste={[]}
          onSave={vi.fn().mockResolvedValue(undefined)}
        />
      );

      expect(screen.getByRole('heading', { name: 'Markers' })).toBeInTheDocument();
      expect(screen.getByText('stylus_highlighter')).toBeInTheDocument();
      expect(screen.getByText('No markers yet. Click + to create one.')).toBeInTheDocument();

      // Click + to create a new marker
      const addBtn = screen.getByTitle('Add Marker');
      fireEvent.click(addBtn);

      expect(screen.getByText('Marker Name')).toBeInTheDocument();
      expect(screen.getByDisplayValue('Marker 1')).toBeInTheDocument();
      // Slot #3 remains labeled "Style"
      expect(screen.getByText('Style')).toBeInTheDocument();
    });
  });

  // ── Part 6: Relocation Below Metadata Grid, Zero Tinting & Print CSS ─────────
  describe('Part 6: Markers relocation below metadata grid & above Bio with zero metadata tinting', () => {
    const sampleNode = {
      id: 'scene-1::title-fight-us',
      canonicalId: 'title-fight-us',
      type: 'artist' as const,
      label: 'Title Fight',
      group: 1,
    };

    const sampleDetails = {
      summary: 'Title Fight was an American rock band formed in Kingston, Pennsylvania in 2003.',
      imageUrl: 'https://example.com/title-fight.jpg',
      recommendationReason: 'A cornerstone bridge between melodic hardcore and shoegaze.',
      details: {
        artist: 'Title Fight',
        genre: 'Post-Hardcore',
        style: 'Melodic',
        origin: 'Syracuse, USA',
        founded: '2003',
        notableArtists: ['Turnstile', 'Fiddlehead'],
      },
      links: [],
      discography: [],
    };

    const sampleTaste = [
      {
        id: 'm-1',
        name: 'US Melodic',
        color: 'purple',
        isActive: true,
        favoriteLabel: '',
        favoriteGenre: 'Post-Hardcore',
        style: 'Melodic',
        favoriteOrigin: 'United States',
        eraMin: 2000,
        eraMax: 2010,
      },
    ];

    it('renders Artwork -> Metadata Grid (Label/Genre/Style/Origin/Founded) -> Bio with organic MarkerLoop ink, zero bar meter, zero metadata tinting, and decoupled quick-add', async () => {
      const onUpdateTasteProfile = vi.fn().mockResolvedValue(undefined);
      const onShowToast = vi.fn();
      render(
        <NodeDetailsCard
          node={sampleNode as any}
          details={sampleDetails as any}
          isLoading={false}
          isGlobalLoading={false}
          graphData={{ nodes: [sampleNode], links: [] } as any}
          libraryArtists={[]}
          seedArtists={[]}
          onAddArtist={vi.fn()}
          isSmallScreen={false}
          onNodeClick={vi.fn()}
          onNavigate={vi.fn()}
          chatHistory={[]}
          onSendMessage={vi.fn()}
          isChatLoading={false}
          chatMode="instant"
          onChatModeChange={vi.fn()}
          liveMessageCount={0}
          user={{ uid: 'u-1' } as any}
          userTaste={sampleTaste as any}
          onUpdateTasteProfile={onUpdateTasteProfile}
          onShowToast={onShowToast}
          isStaticMockup={true}
        />
      );

      const artworkImg = screen.getByAltText('Title Fight');
      const metadataLabelHeading = screen.getByText('Label');
      const metadataGrid = metadataLabelHeading.closest('.grid') as HTMLElement;
      expect(metadataGrid).not.toBeNull();
      const metadataGridQueries = within(metadataGrid);
      const metadataOriginValue = metadataGridQueries.getByText('USA');
      const metadataStyleValue = metadataGridQueries.getByText('Melodic');
      const bioHeading = screen.getByText('Bio');

      // Exact vertical DOM order: Artwork < Metadata Grid < Bio (no Markers bar block)
      expect(artworkImg.compareDocumentPosition(metadataGrid) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(metadataGrid.compareDocumentPosition(bioHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(screen.queryByTestId('markers-meter-section')).toBeNull();

      // Zero text tinting on metadata values (pure text-zinc-200 on enclosing <p>, zero inline color style)
      // Matched metadata fields render tactile <MarkerLoop /> SVG overlays around neutral text
      for (const valueEl of [
        metadataGridQueries.getByText('Post-Hardcore'),
        metadataStyleValue,
        metadataOriginValue,
        metadataGridQueries.getByText('2003'),
      ]) {
        const pEl = valueEl.closest('p') as HTMLElement;
        expect(pEl).not.toBeNull();
        expect(pEl.className).toContain('text-zinc-200');
        expect(pEl.getAttribute('style')).toBeNull();
        expect(valueEl.getAttribute('style')).toBeNull();
      }
      expect(metadataGridQueries.getByTestId('metadata-loop-style')).toHaveAttribute('data-marker-annotation', 'loop');
      expect(metadataGridQueries.getByTestId('metadata-loop-origin')).toHaveAttribute('data-marker-annotation', 'loop');
      expect(metadataGridQueries.getByTestId('metadata-loop-origin').textContent).toBe('USA');
      expect(metadataGridQueries.getByTestId('metadata-loop-founded')).toHaveAttribute('data-marker-annotation', 'loop');
      expect(metadataGridQueries.getByText('Founded')).toBeInTheDocument();

      // Option A: Stateless Add to Markers fires toast with blank keywords and zero implicit lineage stamping
      const addMarkerBtn = screen.getByTitle('Add to Markers');
      expect(addMarkerBtn.className).not.toContain('text-primary');
      fireEvent.click(addMarkerBtn);
      await waitFor(() => {
        expect(onUpdateTasteProfile).toHaveBeenCalledTimes(1);
        expect(onShowToast).toHaveBeenCalledWith('Marker added for Title Fight');
      });
      // Title Fight founded 2003 -> centered ±5 year Era window [1998, 2008], keywords empty, no lineageMembers/Producers
      const updatedProfiles = onUpdateTasteProfile.mock.calls[0][0];
      const addedProfile = updatedProfiles[updatedProfiles.length - 1];
      expect(addedProfile.eraMin).toBe(1998);
      expect(addedProfile.eraMax).toBe(2008);
      expect(addedProfile.keywords).toBe('');
      expect(addedProfile.lineageMembers).toBeUndefined();
      expect(addedProfile.lineageProducers).toBeUndefined();
      expect(addedProfile.seedArtistId).toBeUndefined();
      expect(screen.getByTitle('Add to Markers').className).not.toContain('text-primary');

      // index.css enforces exact print color adjust for .zcene-marker-stroke
      const cssSrc = readRepoFile('index.css');
      expect(cssSrc).toContain('.zcene-marker-stroke');
      expect(cssSrc).toContain('print-color-adjust: exact');
    });

    it('emits "Maximum 5 markers reached" toast when user already has 5 markers', () => {
      const onShowToast = vi.fn();
      const onOpenTasteModal = vi.fn();
      const fiveMarkers = Array.from({ length: 5 }, (_, i) => ({
        id: `m-${i + 1}`,
        name: `Marker ${i + 1}`,
        color: 'purple',
        isActive: true,
        favoriteLabel: '',
        favoriteGenre: 'Rock',
        style: '',
        favoriteOrigin: '',
        eraMin: null,
        eraMax: null,
      }));

      render(
        <NodeDetailsCard
          node={sampleNode as any}
          details={sampleDetails as any}
          isLoading={false}
          isGlobalLoading={false}
          graphData={{ nodes: [sampleNode], links: [] } as any}
          libraryArtists={[]}
          seedArtists={[]}
          onAddArtist={vi.fn()}
          isSmallScreen={false}
          onNodeClick={vi.fn()}
          onNavigate={vi.fn()}
          chatHistory={[]}
          onSendMessage={vi.fn()}
          isChatLoading={false}
          chatMode="instant"
          onChatModeChange={vi.fn()}
          liveMessageCount={0}
          user={{ uid: 'u-1' } as any}
          userTaste={fiveMarkers as any}
          onUpdateTasteProfile={vi.fn()}
          onShowToast={onShowToast}
          onOpenTasteModal={onOpenTasteModal}
          isStaticMockup={true}
        />
      );

      fireEvent.click(screen.getByTitle('Add to Markers'));
      expect(onShowToast).toHaveBeenCalledWith('Maximum 5 markers reached');
      expect(onOpenTasteModal).toHaveBeenCalledTimes(1);
    });
  });

  // ── Part 7: Country-Only Origin Alias Matching & City/Nation Isolation ───────
  describe('Part 7: evaluateOriginMarkerMatch() country-only alias matching & strict specificity', () => {
    it('matches country-only Markers across official names and USA/UK aliases', () => {
      expect(evaluateOriginMarkerMatch('United States', 'Syracuse, USA')).toBe(true);
      expect(evaluateOriginMarkerMatch('United States', 'Baltimore, US')).toBe(true);
      expect(evaluateOriginMarkerMatch('USA', 'Los Angeles, United States')).toBe(true);
      expect(evaluateOriginMarkerMatch('US', 'Chicago, United States')).toBe(true);
      expect(evaluateOriginMarkerMatch('U.S.', 'Portland, United States')).toBe(true);
      expect(evaluateOriginMarkerMatch('U.S.A.', 'Seattle, United States')).toBe(true);
      expect(evaluateOriginMarkerMatch('United States of America', 'Austin, USA')).toBe(true);

      expect(evaluateOriginMarkerMatch('United Kingdom', 'Bristol, England')).toBe(true);
      expect(evaluateOriginMarkerMatch('United Kingdom', 'Glasgow, Scotland')).toBe(true);
      expect(evaluateOriginMarkerMatch('UK', 'London, England')).toBe(true);
      expect(evaluateOriginMarkerMatch('U.K.', 'Manchester, England')).toBe(true);
      expect(evaluateOriginMarkerMatch('Great Britain', 'Cardiff, Wales')).toBe(true);
      expect(evaluateOriginMarkerMatch('Britain', 'Bristol, England')).toBe(true);

      // Direct substring countries continue to match cleanly
      expect(evaluateOriginMarkerMatch('Iceland', 'Reykjavik, Iceland')).toBe(true);
      expect(evaluateOriginMarkerMatch('Sweden', 'Gothenburg, Sweden')).toBe(true);
    });

    it('strictly preserves city specificity and constituent-nation specificity', () => {
      // City Markers must NEVER broaden to country level
      expect(evaluateOriginMarkerMatch('New York City, New York', 'Westlake Village, USA')).toBe(false);
      expect(evaluateOriginMarkerMatch('Abingdon, United Kingdom', 'London, England')).toBe(false);
      expect(evaluateOriginMarkerMatch('Baltimore', 'Syracuse, USA')).toBe(false);
      expect(evaluateOriginMarkerMatch('New York City, New York', 'New York City, New York')).toBe(true);

      // Constituent nations must NEVER cross-match each other
      expect(evaluateOriginMarkerMatch('Scotland', 'London, England')).toBe(false);
      expect(evaluateOriginMarkerMatch('England', 'Glasgow, Scotland')).toBe(false);
      expect(evaluateOriginMarkerMatch('Scotland', 'Glasgow, Scotland')).toBe(true);
      expect(evaluateOriginMarkerMatch('England', 'Bristol, England')).toBe(true);

      // Different countries remain false
      expect(evaluateOriginMarkerMatch('United States', 'Bristol, England')).toBe(false);
      expect(evaluateOriginMarkerMatch('United Kingdom', 'Syracuse, USA')).toBe(false);
      expect(evaluateOriginMarkerMatch('', 'Syracuse, USA')).toBe(false);
      expect(evaluateOriginMarkerMatch('United States', '')).toBe(false);
    });
  });
});

describe('V49.0 Phase 3: Gravity UI (Deep Cuts, Zine, Desktop 320px & Mobile Map Snippets)', () => {
  const dnaHardcore: SonicDna = {
    aggression: 8,
    atmosphere: 3,
    melody: 6,
    experimentation: 4,
    electronic: 1,
    drive: 9,
  };
  const dnaHardcoreTwin: SonicDna = {
    aggression: 9,
    atmosphere: 2,
    melody: 5,
    experimentation: 4,
    electronic: 1,
    drive: 9,
  };
  const dnaArtRock: SonicDna = {
    aggression: 3,
    atmosphere: 9,
    melody: 8,
    experimentation: 9,
    electronic: 6,
    drive: 5,
  };
  const dnaPostPunk: SonicDna = {
    aggression: 6,
    atmosphere: 6,
    melody: 6,
    experimentation: 6,
    electronic: 2,
    drive: 8,
  };

  const makeArtistDetails = (name: string, sonicDna?: SonicDna, recommendationReason?: string): NodeDetails => ({
    summary: `${name} is an influential band from the scene with a distinctive sound.`,
    imageUrl: `https://example.com/${name.toLowerCase().replace(/\s+/g, '-')}.jpg`,
    recommendationReason: recommendationReason ?? `${name} bridges key eras of the scene.`,
    details: {
      artist: name,
      genre: 'Post-Hardcore',
      style: 'Melodic',
      origin: 'Baltimore, USA',
      founded: '2010',
      notableArtists: ['Title Fight', 'Fiddlehead'],
    },
    links: [],
    discography: [],
    ...(sonicDna ? { sonicDna } : {}),
  });

  // ── Part 8: Deep Cuts & Zine Single-Root, Sole-Root & Label Suppression ──────
  describe('Part 8: Deep Cuts & Zine single-root quiet line, sole-root hiding & label hiding', () => {
    const singleRootNodes: ZceneNode[] = [
      { id: 'scene-1::title-fight-us', canonicalId: 'title-fight-us', sceneId: 'scene-1', label: 'Title Fight', type: 'artist', group: 1, isSceneSeed: true },
      { id: 'scene-1::fiddlehead-us', canonicalId: 'fiddlehead-us', sceneId: 'scene-1', label: 'Fiddlehead', type: 'artist', group: 2 },
      { id: 'scene-1::run-for-cover', canonicalId: 'run-for-cover', sceneId: 'scene-1', label: 'Run For Cover', type: 'label', group: 3 },
    ];
    const singleRootGraph: GraphData = {
      nodes: singleRootNodes,
      links: [
        { source: 'scene-1::title-fight-us', target: 'scene-1::fiddlehead-us', value: 1, weight: 0.9 },
        { source: 'scene-1::fiddlehead-us', target: 'scene-1::run-for-cover', value: 1, weight: 0.6 },
      ],
    };
    const singleScene: ProjectScene[] = [
      {
        sceneId: 'scene-1',
        sceneIndex: 0,
        title: 'Title Fight',
        seedArtists: 'Title Fight',
        seedIds: ['title-fight-us'],
        discoveryFilters: {},
        graphData: singleRootGraph,
        synthesisRationale: 'Scene 1 rationale.',
        centerOffset: { x: 1000, y: 1000 },
        status: 'ready',
        updatedAt: Date.now(),
      },
    ];

    it('renders quiet single-root Gravity above album art (no chips, no %, 5-dot Lineage & Sound) and suppresses on sole root and labels', async () => {
      const detailsCache = new Map<string, NodeDetails>();
      detailsCache.set('title-fight-us', makeArtistDetails('Title Fight', dnaHardcore));
      detailsCache.set('fiddlehead-us', makeArtistDetails('Fiddlehead', dnaHardcoreTwin));
      detailsCache.set('run-for-cover', makeArtistDetails('Run For Cover'));

      // 1. Non-root artist card: Gravity renders above album artwork with zero switcher chips
      const { rerender } = render(
        <NodeDetailsCard
          node={singleRootNodes[1]}
          details={detailsCache.get('fiddlehead-us')!}
          isLoading={false}
          isGlobalLoading={false}
          graphData={singleRootGraph}
          detailsCache={detailsCache}
          scenes={singleScene}
          activeSceneId="scene-1"
          libraryArtists={[]}
          seedArtists={['Title Fight']}
          onAddArtist={vi.fn()}
          isSmallScreen={false}
          onTogglePin={vi.fn()}
          isPinned={false}
          onNodeClick={vi.fn()}
          onNavigate={vi.fn()}
          chatHistory={[]}
          onSendMessage={vi.fn()}
          isChatLoading={false}
          chatMode="instant"
          onChatModeChange={vi.fn()}
          liveMessageCount={0}
          onAddToStack={vi.fn()}
          isStaticMockup={true}
        />
      );

      const gravityBlock = screen.getByTestId('gravity-readout');
      const artworkImg = screen.getByAltText('Fiddlehead');
      expect(gravityBlock.compareDocumentPosition(artworkImg) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(gravityBlock.className).toContain('@container');
      expect(gravityBlock.className).not.toContain('border-b');
      expect(gravityBlock.className).not.toContain('pb-3');
      const singleRootLabel = screen.getByTestId('gravity-single-root-label');
      expect(singleRootLabel).toHaveTextContent('Title Fight');
      expect(singleRootLabel.textContent).not.toMatch(/\bvs\.?/i);
      expect(singleRootLabel.className).toContain('text-[10px]');
      expect(singleRootLabel.className).toContain('text-white');
      expect(singleRootLabel.className).toContain('font-medium');
      expect(singleRootLabel.parentElement?.className).toContain('justify-between');
      expect(screen.queryByTestId('gravity-root-chips')).toBeNull();
      const metersRow = screen.getByTestId('gravity-meters-grid');
      expect(metersRow.className).toContain('grid');
      expect(metersRow.className).toContain('grid-cols-1');
      expect(metersRow.className).toContain('@[350px]:grid-cols-2');
      const lineageMeter = screen.getByTestId('gravity-lineage-meter');
      const soundMeter = screen.getByTestId('gravity-sound-meter');
      expect(lineageMeter).toHaveTextContent('Inner Circle');
      expect(soundMeter).toHaveTextContent('Sonic Twin');
      const lineageLabel = within(lineageMeter).getByText('Lineage');
      expect(lineageLabel.className).toContain('text-[8px]');
      expect(lineageLabel.className).toContain('font-mono');
      expect(lineageLabel.className).toContain('tracking-widest');
      expect(lineageLabel.className).toContain('select-none');
      expect(lineageLabel.className).toContain('leading-none');
      expect(lineageLabel.className).toContain('w-[46px]');
      expect(lineageLabel.className).toContain('@[350px]:w-auto');
      expect(within(lineageMeter).getByText('Inner Circle').className).toContain('text-[10px]');
      expect(within(lineageMeter).getByText('Inner Circle').className).toContain('leading-snug');
      const soundLabel = within(soundMeter).getByText('Sound');
      expect(soundLabel.className).toContain('text-[8px]');
      expect(soundLabel.className).toContain('font-mono');
      expect(soundLabel.className).toContain('tracking-widest');
      expect(soundLabel.className).toContain('select-none');
      expect(soundLabel.className).toContain('leading-none');
      expect(soundLabel.className).toContain('w-[46px]');
      expect(soundLabel.className).toContain('@[350px]:w-auto');
      expect(within(soundMeter).getByText('Sonic Twin').className).toContain('text-[10px]');
      expect(within(soundMeter).getByText('Sonic Twin').className).toContain('leading-snug');
      expect(gravityBlock.textContent).not.toContain('%');
      expect(gravityBlock.querySelectorAll('svg').length).toBe(0);

      // All filled dots on both Lineage and Sound use neutral white (zero yellow dots)
      const lineageDots = Array.from(lineageMeter.querySelectorAll('.zine-print-gravity-dot-lineage'));
      const soundDots = Array.from(soundMeter.querySelectorAll('.zine-print-gravity-dot-sound'));
      expect(lineageDots.length).toBe(5);
      expect(soundDots.length).toBe(5);
      for (const dotEl of [...lineageDots, ...soundDots]) {
        expect(dotEl.className).toContain('bg-white');
        expect(dotEl.className).toContain('border-white');
        expect(dotEl.className).not.toContain('#F6E468');
      }

      // Live Deep Cuts Slimline Sticky Header: docked icons + truncated long title + single semantic H3 + unwrapped pills
      const longTitleNode: ZceneNode = {
        id: 'scene-1::the-smashing-pumpkins-us',
        canonicalId: 'the-smashing-pumpkins-us',
        sceneId: 'scene-1',
        label: 'The Smashing Pumpkins',
        type: 'artist',
        group: 2,
      };
      rerender(
        <NodeDetailsCard
          node={longTitleNode}
          details={makeArtistDetails('The Smashing Pumpkins', dnaHardcoreTwin)}
          isLoading={false}
          isGlobalLoading={false}
          graphData={singleRootGraph}
          detailsCache={detailsCache}
          scenes={singleScene}
          activeSceneId="scene-1"
          libraryArtists={[]}
          seedArtists={['Title Fight']}
          onAddArtist={vi.fn()}
          isSmallScreen={false}
          onTogglePin={vi.fn()}
          isPinned={true}
          pinSequence={1}
          onNodeClick={vi.fn()}
          onNavigate={vi.fn()}
          chatHistory={[]}
          onSendMessage={vi.fn()}
          isChatLoading={false}
          chatMode="instant"
          onChatModeChange={vi.fn()}
          liveMessageCount={0}
          onAddToStack={vi.fn()}
          isStaticMockup={false}
          isFullScreenMode={false}
        />
      );
      const stickyBar = screen.getByTestId('deep-cuts-sticky-header');
      expect(stickyBar.className).toContain('sticky');
      expect(stickyBar.className).toContain('top-0');
      expect(stickyBar.className).not.toContain('overflow-hidden');
      expect(stickyBar.getAttribute('data-scrolled')).toBe('false');
      const stickyActions = screen.getByTestId('deep-cuts-sticky-actions');
      expect(within(stickyActions).getByTitle('Save to My Stack')).toBeInTheDocument();
      expect(within(stickyActions).getByTitle('Add to Markers')).toBeInTheDocument();
      expect(within(stickyActions).getByTitle('Unpin Card')).toBeInTheDocument();
      expect(within(stickyActions).getByText('1')).toBeInTheDocument();
      const stickyTitleWrap = screen.getByTestId('deep-cuts-sticky-title');
      expect(stickyTitleWrap.className).toContain('group/title');
      const headings = screen.getAllByRole('heading', { level: 3 });
      expect(headings).toHaveLength(1);
      expect(stickyTitleWrap.contains(headings[0])).toBe(true);
      expect(headings[0]).toHaveTextContent('The Smashing Pumpkins');
      // Unwrapped at rest (scrollTop = 0)
      expect(headings[0].className).toContain('break-words');
      expect(headings[0].className).not.toContain('truncate');
      const stickyCopyIconWrap = screen.getByTestId('deep-cuts-sticky-copy-icon');
      expect(stickyCopyIconWrap.className).toContain('hidden');
      expect(stickyCopyIconWrap.className).toContain('group-hover/title:inline-flex');
      expect(stickyCopyIconWrap.querySelector('.material-symbols-outlined')).toBeInTheDocument();

      // Scroll hysteresis: > 12 collapses to single-line truncate; <= 2 restores unwrapped title
      const sidePanelScrollEl = stickyBar.closest('.overflow-y-auto') as HTMLElement;
      Object.defineProperty(sidePanelScrollEl, 'scrollTop', { writable: true, configurable: true, value: 20 });
      fireEvent.scroll(sidePanelScrollEl);
      expect(stickyBar.getAttribute('data-scrolled')).toBe('true');
      expect(headings[0].className).toContain('truncate');
      Object.defineProperty(sidePanelScrollEl, 'scrollTop', { writable: true, configurable: true, value: 1 });
      fireEvent.scroll(sidePanelScrollEl);
      expect(stickyBar.getAttribute('data-scrolled')).toBe('false');
      expect(headings[0].className).toContain('break-words');

      // Live Label card omits Markers icon from sticky bar while keeping Save to My Stack & Pin
      rerender(
        <NodeDetailsCard
          node={singleRootNodes[2]}
          details={detailsCache.get('run-for-cover')!}
          isLoading={false}
          isGlobalLoading={false}
          graphData={singleRootGraph}
          detailsCache={detailsCache}
          scenes={singleScene}
          activeSceneId="scene-1"
          libraryArtists={[]}
          seedArtists={['Title Fight']}
          onAddArtist={vi.fn()}
          isSmallScreen={false}
          onTogglePin={vi.fn()}
          isPinned={false}
          onNodeClick={vi.fn()}
          onNavigate={vi.fn()}
          chatHistory={[]}
          onSendMessage={vi.fn()}
          isChatLoading={false}
          chatMode="instant"
          onChatModeChange={vi.fn()}
          liveMessageCount={0}
          onAddToStack={vi.fn()}
          isStaticMockup={false}
          isFullScreenMode={false}
        />
      );
      expect(within(screen.getByTestId('deep-cuts-sticky-actions')).queryByTitle('Add to Markers')).toBeNull();
      expect(within(screen.getByTestId('deep-cuts-sticky-actions')).getByTitle('Save to My Stack')).toBeInTheDocument();

      // Zine / Magazine isolation: isFullScreenMode={true} never renders Deep Cuts sticky action bar,
      // hides title copy icon at rest, and collapses expanded pills horizontally when stuck (`hidden print:flex`)
      rerender(
        <div data-testid="zine-scroll-host" className="overflow-y-auto">
          <NodeDetailsCard
            node={singleRootNodes[1]}
            details={detailsCache.get('fiddlehead-us')!}
            isLoading={false}
            isGlobalLoading={false}
            graphData={singleRootGraph}
            detailsCache={detailsCache}
            scenes={singleScene}
            activeSceneId="scene-1"
            libraryArtists={[]}
            seedArtists={['Title Fight']}
            onAddArtist={vi.fn()}
            isSmallScreen={false}
            onTogglePin={vi.fn()}
            isPinned={false}
            onNodeClick={vi.fn()}
            onNavigate={vi.fn()}
            chatHistory={[]}
            onSendMessage={vi.fn()}
            isChatLoading={false}
            chatMode="instant"
            onChatModeChange={vi.fn()}
            liveMessageCount={0}
            onAddToStack={vi.fn()}
            isStaticMockup={false}
            isFullScreenMode={true}
          />
        </div>
      );
      expect(screen.queryByTestId('deep-cuts-sticky-header')).toBeNull();
      expect(screen.queryByTestId('deep-cuts-sticky-title')).toBeNull();
      const zineCopyIconWrap = screen.getByTestId('zine-title-copy-icon');
      expect(zineCopyIconWrap.className).toContain('hidden');
      expect(zineCopyIconWrap.className).toContain('group-hover/title:inline-flex');
      expect(zineCopyIconWrap.querySelector('.material-symbols-outlined')).toBeInTheDocument();
      const zineExpandedHeader = screen.getByTestId('zine-expanded-header');
      expect(zineExpandedHeader.className.split(/\s+/)).not.toContain('hidden');
      const zineStickyAnchor = screen.getByTestId('zine-sticky-pill-anchor');
      expect(zineStickyAnchor.className).toContain('h-9');
      expect(zineStickyAnchor.className).toContain('-mb-9');
      expect(zineStickyAnchor.className).toContain('print:hidden');
      const initialPill = screen.getByTestId('zine-sticky-pill');
      expect(initialPill.className.split(/\s+/)).toContain('opacity-0');
      expect(initialPill.className.split(/\s+/)).toContain('pointer-events-none');

      const zineScrollHost = screen.getByTestId('zine-scroll-host');
      const sentinelEl = screen.getByTestId('zine-header-sentinel');
      const hostRectSpy = vi.spyOn(zineScrollHost, 'getBoundingClientRect').mockReturnValue({
        top: 0, bottom: 800, left: 0, right: 400, width: 400, height: 800, x: 0, y: 0, toJSON: () => ({}),
      });
      let sentinelTop = 2;
      const sentinelRectSpy = vi.spyOn(sentinelEl, 'getBoundingClientRect').mockImplementation(() => ({
        top: sentinelTop, bottom: sentinelTop + 1, left: 0, right: 400, width: 400, height: 1, x: 0, y: sentinelTop, toJSON: () => ({}),
      }));
      fireEvent.scroll(zineScrollHost);
      await waitFor(() => {
        const stuckPill = screen.getByTestId('zine-sticky-pill');
        expect(stuckPill.className.split(/\s+/)).toContain('opacity-100');
        expect(stuckPill.className.split(/\s+/)).toContain('pointer-events-auto');
      });
      expect(screen.getByTestId('zine-expanded-header').className.split(/\s+/)).not.toContain('hidden');
      const zineFloatingPill = screen.getByTestId('zine-sticky-pill');
      expect(zineFloatingPill.className).toContain('w-fit');
      expect(zineFloatingPill.className).toContain('max-w-full');

      // Hysteresis deadband (between +4 and +24): stays stuck while scrolling slightly back up
      sentinelTop = 16;
      fireEvent.scroll(zineScrollHost);
      await waitFor(() => {
        expect(screen.getByTestId('zine-sticky-pill').className.split(/\s+/)).toContain('opacity-100');
      });

      // Exit threshold (>= +24): un-sticks cleanly
      sentinelTop = 28;
      fireEvent.scroll(zineScrollHost);
      await waitFor(() => {
        expect(screen.getByTestId('zine-sticky-pill').className.split(/\s+/)).toContain('opacity-0');
      });
      hostRectSpy.mockRestore();
      sentinelRectSpy.mockRestore();

      // 2. Sole root's own card: Gravity completely hidden
      rerender(
        <NodeDetailsCard
          node={singleRootNodes[0]}
          details={detailsCache.get('title-fight-us')!}
          isLoading={false}
          isGlobalLoading={false}
          graphData={singleRootGraph}
          detailsCache={detailsCache}
          scenes={singleScene}
          activeSceneId="scene-1"
          libraryArtists={[]}
          seedArtists={['Title Fight']}
          onAddArtist={vi.fn()}
          isSmallScreen={false}
          onTogglePin={vi.fn()}
          isPinned={false}
          onNodeClick={vi.fn()}
          onNavigate={vi.fn()}
          chatHistory={[]}
          onSendMessage={vi.fn()}
          isChatLoading={false}
          chatMode="instant"
          onChatModeChange={vi.fn()}
          liveMessageCount={0}
          onAddToStack={vi.fn()}
          isStaticMockup={true}
        />
      );
      expect(screen.queryByTestId('gravity-readout')).toBeNull();

      // 3. Label card: Gravity completely hidden
      rerender(
        <NodeDetailsCard
          node={singleRootNodes[2]}
          details={detailsCache.get('run-for-cover')!}
          isLoading={false}
          isGlobalLoading={false}
          graphData={singleRootGraph}
          detailsCache={detailsCache}
          scenes={singleScene}
          activeSceneId="scene-1"
          libraryArtists={[]}
          seedArtists={['Title Fight']}
          onAddArtist={vi.fn()}
          isSmallScreen={false}
          onTogglePin={vi.fn()}
          isPinned={false}
          onNodeClick={vi.fn()}
          onNavigate={vi.fn()}
          chatHistory={[]}
          onSendMessage={vi.fn()}
          isChatLoading={false}
          chatMode="instant"
          onChatModeChange={vi.fn()}
          liveMessageCount={0}
          onAddToStack={vi.fn()}
          isStaticMockup={true}
        />
      );
      expect(screen.queryByTestId('gravity-readout')).toBeNull();
    });
  });

  // ── Part 9: Multi-Root Chip Flipping, Portaled +N Popover, Fallbacks & Print ──
  describe('Part 9: Multi-root chip flipping, portaled +N popover (6 roots), fallbacks & Zine print CSS', () => {
    const sixRootNodes: ZceneNode[] = [
      { id: 'scene-1::title-fight-us', canonicalId: 'title-fight-us', sceneId: 'scene-1', label: 'Title Fight', type: 'artist', group: 1, isSceneSeed: true },
      { id: 'scene-1::fiddlehead-us', canonicalId: 'fiddlehead-us', sceneId: 'scene-1', label: 'Fiddlehead', type: 'artist', group: 2 },
      { id: 'scene-2::turnstile-us', canonicalId: 'turnstile-us', sceneId: 'scene-2', label: 'Turnstile', type: 'artist', group: 1, isSceneSeed: true },
      { id: 'scene-3::radiohead-gb', canonicalId: 'radiohead-gb', sceneId: 'scene-3', label: 'Radiohead', type: 'artist', group: 1, isSceneSeed: true },
      { id: 'scene-4::fugazi-us', canonicalId: 'fugazi-us', sceneId: 'scene-4', label: 'Fugazi', type: 'artist', group: 1, isSceneSeed: true },
      { id: 'scene-5::deftones-us', canonicalId: 'deftones-us', sceneId: 'scene-5', label: 'Deftones', type: 'artist', group: 1, isSceneSeed: true },
      { id: 'scene-6::kraftwerk-de', canonicalId: 'kraftwerk-de', sceneId: 'scene-6', label: 'Kraftwerk', type: 'artist', group: 1, isSceneSeed: true },
    ];
    const sixRootLinks = [
      { source: 'scene-1::title-fight-us', target: 'scene-1::fiddlehead-us', value: 1, weight: 0.9 },
    ];
    const crossLinks: CrossSceneLink[] = [
      {
        id: 'b1',
        sourceSceneId: 'scene-1',
        targetSceneId: 'scene-2',
        sourceNodeId: 'scene-1::fiddlehead-us',
        targetNodeId: 'scene-2::turnstile-us',
        sourceCanonicalId: 'fiddlehead-us',
        targetCanonicalId: 'turnstile-us',
        bridgeType: 'sonic_lineage',
        forwardContext: 'shares melodic hardcore roots with',
        inverseContext: 'shares melodic hardcore roots with',
        weight: 0.85,
      },
      {
        id: 'b2',
        sourceSceneId: 'scene-1',
        targetSceneId: 'scene-3',
        sourceNodeId: 'scene-1::title-fight-us',
        targetNodeId: 'scene-3::radiohead-gb',
        sourceCanonicalId: 'title-fight-us',
        targetCanonicalId: 'radiohead-gb',
        bridgeType: 'sonic_lineage',
        forwardContext: 'echoes atmospheric guitars of',
        inverseContext: 'echoes atmospheric guitars of',
        weight: 0.85,
      },
    ];
    const sixRootGraph: GraphData = { nodes: sixRootNodes, links: sixRootLinks };
    const sixScenes: ProjectScene[] = [
      { sceneId: 'scene-1', sceneIndex: 0, title: 'Title Fight', seedArtists: 'Title Fight', seedIds: ['title-fight-us'], discoveryFilters: {}, graphData: { nodes: sixRootNodes.slice(0, 2), links: sixRootLinks }, synthesisRationale: 'S1', centerOffset: { x: 1000, y: 1000 }, status: 'ready', updatedAt: 1 },
      { sceneId: 'scene-2', sceneIndex: 1, title: 'Turnstile', seedArtists: 'Turnstile', seedIds: ['turnstile-us'], discoveryFilters: {}, graphData: { nodes: [sixRootNodes[2]], links: [] }, synthesisRationale: 'S2', centerOffset: { x: 2050, y: 1000 }, status: 'ready', updatedAt: 1 },
      { sceneId: 'scene-3', sceneIndex: 2, title: 'Radiohead', seedArtists: 'Radiohead', seedIds: ['radiohead-gb'], discoveryFilters: {}, graphData: { nodes: [sixRootNodes[3]], links: [] }, synthesisRationale: 'S3', centerOffset: { x: 3100, y: 1000 }, status: 'ready', updatedAt: 1 },
      { sceneId: 'scene-4', sceneIndex: 3, title: 'Fugazi', seedArtists: 'Fugazi', seedIds: ['fugazi-us'], discoveryFilters: {}, graphData: { nodes: [sixRootNodes[4]], links: [] }, synthesisRationale: 'S4', centerOffset: { x: 4150, y: 1000 }, status: 'ready', updatedAt: 1 },
      { sceneId: 'scene-5', sceneIndex: 4, title: 'Deftones', seedArtists: 'Deftones', seedIds: ['deftones-us'], discoveryFilters: {}, graphData: { nodes: [sixRootNodes[5]], links: [] }, synthesisRationale: 'S5', centerOffset: { x: 5200, y: 1000 }, status: 'ready', updatedAt: 1 },
      { sceneId: 'scene-6', sceneIndex: 5, title: 'Kraftwerk', seedArtists: 'Kraftwerk', seedIds: ['kraftwerk-de'], discoveryFilters: {}, graphData: { nodes: [sixRootNodes[6]], links: [] }, synthesisRationale: 'S6', centerOffset: { x: 6250, y: 1000 }, status: 'ready', updatedAt: 1 },
    ];

    it('caps inline chips at 2 with a document.body-portaled +4 popover, updates Lineage/Sound on flip, handles unbridged Sound + missing sonicDna, and exposes Zine print classes', () => {
      const detailsCache = new Map<string, NodeDetails>();
      detailsCache.set('title-fight-us', makeArtistDetails('Title Fight', dnaHardcore));
      detailsCache.set('fiddlehead-us', makeArtistDetails('Fiddlehead', dnaHardcoreTwin));
      detailsCache.set('turnstile-us', makeArtistDetails('Turnstile', dnaHardcore));
      detailsCache.set('radiohead-gb', makeArtistDetails('Radiohead', dnaArtRock));
      detailsCache.set('fugazi-us', makeArtistDetails('Fugazi')); // Legacy: NO sonicDna
      detailsCache.set('deftones-us', makeArtistDetails('Deftones', dnaPostPunk));
      detailsCache.set('kraftwerk-de', makeArtistDetails('Kraftwerk', dnaArtRock));

      const { container, rerender } = render(
        <GravityReadout
          artistNode={sixRootNodes[1]}
          artistDetails={detailsCache.get('fiddlehead-us')}
          graphData={sixRootGraph}
          detailsCache={detailsCache}
          scenes={sixScenes}
          crossSceneLinks={crossLinks}
          activeSceneId="scene-1"
        />
      );

      // Default active root is Title Fight (Scene 1): @container 1-to-2 column grid with aligned 8px mono labels
      const gravityCard = screen.getByTestId('gravity-readout');
      expect(gravityCard.className).toContain('@container');
      expect(gravityCard.className).not.toContain('border-b');
      expect(gravityCard).toHaveTextContent(/^Gravity/);
      expect(gravityCard.textContent).not.toContain('Root Gravity');
      expect(screen.getByTestId('gravity-meters-grid').className).toContain('grid-cols-1');
      expect(screen.getByTestId('gravity-meters-grid').className).toContain('@[350px]:grid-cols-2');
      expect(screen.getByTestId('gravity-lineage-meter')).toHaveTextContent('Inner Circle');
      expect(screen.getByTestId('gravity-sound-meter')).toHaveTextContent('Sonic Twin');

      // Inline buttons capped at 2 + "+4" overflow button using rounded-md Design System button tokens
      const chipsWrap = screen.getByTestId('gravity-root-chips');
      expect(chipsWrap.className).toContain('print:hidden');
      const activeRootBtn = screen.getByTestId('gravity-root-chip-title-fight-us');
      const inactiveRootBtn = screen.getByTestId('gravity-root-chip-turnstile-us');
      const overflowBtn = screen.getByTestId('gravity-root-overflow-btn');
      expect(activeRootBtn.className).toContain('rounded-md');
      expect(activeRootBtn.className).toContain('bg-zinc-800');
      expect(activeRootBtn.className).toContain('border-zinc-500');
      expect(activeRootBtn.className).toContain('text-white');
      expect(activeRootBtn.className).not.toContain('text-primary');
      expect(activeRootBtn.className).not.toContain('bg-primary/10');
      expect(activeRootBtn.className).toContain('max-w-[100px]');
      expect(activeRootBtn.className).not.toContain('rounded-full');
      expect(inactiveRootBtn.className).toContain('rounded-md');
      expect(inactiveRootBtn.className).toContain('bg-zinc-900');
      expect(inactiveRootBtn.className).not.toContain('rounded-full');
      expect(overflowBtn.className).toContain('rounded-md');
      expect(overflowBtn.className).not.toContain('rounded-full');
      expect(overflowBtn.textContent).toContain('+4');

      // Static print label present for @media print
      const printLabel = screen.getByTestId('gravity-print-root-label');
      expect(printLabel.className).toContain('hidden');
      expect(printLabel.className).toContain('print:inline');
      expect(printLabel).toHaveTextContent('Title Fight');

      // All dots carry .zine-print-gravity-dot + neutral white fills and container carries zine-print-keep
      expect(gravityCard.className).toContain('zine-print-keep');
      expect(container.querySelectorAll('.zine-print-gravity-dot').length).toBe(10);
      const filledDots = container.querySelectorAll('.zine-print-gravity-dot-lineage, .zine-print-gravity-dot-sound');
      expect(filledDots.length).toBe(10);
      filledDots.forEach((dot) => {
        expect(dot.className).toContain('bg-white');
        expect(dot.className).not.toContain('bg-[#F6E468]');
      });

      // Flip to second inline button (Turnstile via sonic_lineage bridge) with no "via Crossover" suffix
      fireEvent.click(screen.getByTestId('gravity-root-chip-turnstile-us'));
      expect(screen.getByTestId('gravity-lineage-meter')).toHaveTextContent('Close Peer');
      expect(screen.getByTestId('gravity-lineage-meter')).not.toHaveTextContent('via Crossover');
      expect(screen.getByTestId('gravity-print-root-label')).toHaveTextContent('Turnstile');

      // Open portaled +4 popover -> must mount directly under document.body with position: fixed & z-index: 70
      // and list ONLY the 4 hidden overflow roots (omitting Title Fight & Turnstile already visible inline)
      fireEvent.click(overflowBtn);
      const popover = screen.getByTestId('gravity-root-overflow-popover');
      expect(popover.parentElement).toBe(document.body);
      expect(popover).toHaveStyle({ position: 'fixed', zIndex: '70' });
      expect(within(popover).getAllByRole('option')).toHaveLength(4);
      expect(within(popover).queryAllByRole('img')).toHaveLength(0);
      expect(within(popover).queryByTestId('gravity-overflow-option-title-fight-us')).toBeNull();
      expect(within(popover).queryByTestId('gravity-overflow-option-turnstile-us')).toBeNull();

      // Select unbridged Kraftwerk (has sonicDna, zero lineage path) -> promotes Kraftwerk to slot 1, shifts Title Fight to slot 2, moves Turnstile into overflow
      fireEvent.click(screen.getByTestId('gravity-overflow-option-kraftwerk-de'));
      expect(screen.queryByTestId('gravity-root-overflow-popover')).toBeNull();
      const promotedChipButtons = within(screen.getByTestId('gravity-root-chips')).getAllByRole('button').filter(b => b.getAttribute('data-testid')?.startsWith('gravity-root-chip-'));
      expect(promotedChipButtons.map(b => b.getAttribute('data-testid'))).toEqual([
        'gravity-root-chip-kraftwerk-de',
        'gravity-root-chip-title-fight-us',
      ]);
      expect(promotedChipButtons[0]).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByTestId('gravity-meters-grid').className).toContain('@[350px]:grid-cols-2');
      expect(screen.getByTestId('gravity-lineage-meter')).toHaveTextContent('Unlinked');
      expect(within(screen.getByTestId('gravity-lineage-meter')).getByRole('img')).toHaveAttribute('data-dots', '0');
      expect(screen.getByTestId('gravity-sound-meter')).toHaveTextContent('Sonic Contrast');

      // Select legacy Fugazi (missing sonicDna) -> Turnstile is now inside overflow, Fugazi promotes to slot 1, Kraftwerk shifts to slot 2
      fireEvent.click(screen.getByTestId('gravity-root-overflow-btn'));
      expect(within(screen.getByTestId('gravity-root-overflow-popover')).getByTestId('gravity-overflow-option-turnstile-us')).toBeInTheDocument();
      fireEvent.click(screen.getByTestId('gravity-overflow-option-fugazi-us'));
      const fugaziPromotedChips = within(screen.getByTestId('gravity-root-chips')).getAllByRole('button').filter(b => b.getAttribute('data-testid')?.startsWith('gravity-root-chip-'));
      expect(fugaziPromotedChips.map(b => b.getAttribute('data-testid'))).toEqual([
        'gravity-root-chip-fugazi-us',
        'gravity-root-chip-kraftwerk-de',
      ]);
      expect(screen.getByTestId('gravity-meters-grid').className).toContain('grid-cols-1');
      expect(screen.getByTestId('gravity-meters-grid').className).not.toContain('@[350px]:grid-cols-2');
      expect(screen.getByTestId('gravity-lineage-meter')).toHaveTextContent('Unlinked');
      expect(screen.queryByTestId('gravity-sound-meter')).toBeNull();

      // Re-open popover and press Escape -> closes cleanly
      fireEvent.click(screen.getByTestId('gravity-root-overflow-btn'));
      expect(screen.getByTestId('gravity-root-overflow-popover')).toBeInTheDocument();
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(screen.queryByTestId('gravity-root-overflow-popover')).toBeNull();

      // Root-to-Sibling-Root comparison: viewing Title Fight excludes Title Fight and defaults to Radiohead (strongest bridge)
      rerender(
        <GravityReadout
          artistNode={sixRootNodes[0]}
          artistDetails={detailsCache.get('title-fight-us')}
          graphData={sixRootGraph}
          detailsCache={detailsCache}
          scenes={sixScenes}
          crossSceneLinks={crossLinks}
          activeSceneId="scene-1"
        />
      );
      expect(screen.queryByTestId('gravity-root-chip-title-fight-us')).toBeNull();
      expect(screen.getByTestId('gravity-print-root-label')).toHaveTextContent('Radiohead');
      expect(screen.getByTestId('gravity-lineage-meter')).toHaveTextContent('Close Peer');

      // 25-root overflow scale (5 scenes x 5 roots = 25 max): 2 inline buttons + +23 portaled dropdown
      const twentyFiveNodes: ZceneNode[] = [];
      const twentyFiveScenes: ProjectScene[] = [];
      const twentyFiveCache = new Map<string, NodeDetails>();
      const peerViewer: ZceneNode = {
        id: 'scene-1::peer-viewer-us',
        canonicalId: 'peer-viewer-us',
        sceneId: 'scene-1',
        label: 'Peer Viewer',
        type: 'artist',
        group: 2,
      };
      twentyFiveNodes.push(peerViewer);
      twentyFiveCache.set('peer-viewer-us', makeArtistDetails('Peer Viewer', dnaHardcoreTwin));
      for (let s = 0; s < 5; s++) {
        const sId = `scene-${s + 1}`;
        const sceneNodes: ZceneNode[] = s === 0 ? [peerViewer] : [];
        const seedIds: string[] = [];
        const seedNames: string[] = [];
        for (let r = 0; r < 5; r++) {
          const idx = s * 5 + r + 1;
          const canon = `root-${String(idx).padStart(2, '0')}-us`;
          const name = `Root ${String(idx).padStart(2, '0')}`;
          const rNode: ZceneNode = {
            id: `${sId}::${canon}`,
            canonicalId: canon,
            sceneId: sId,
            label: name,
            type: 'artist',
            group: 1,
            isSceneSeed: true,
          };
          twentyFiveNodes.push(rNode);
          sceneNodes.push(rNode);
          seedIds.push(canon);
          seedNames.push(name);
          twentyFiveCache.set(canon, makeArtistDetails(name, dnaHardcore));
        }
        twentyFiveScenes.push({
          sceneId: sId,
          sceneIndex: s,
          title: `Scene ${s + 1}`,
          seedArtists: seedNames.join('::'),
          seedIds,
          discoveryFilters: {},
          graphData: { nodes: sceneNodes, links: [] },
          synthesisRationale: `S${s + 1}`,
          centerOffset: { x: 1000 + s * 1050, y: 1000 },
          status: 'ready',
          updatedAt: 1,
        });
      }
      rerender(
        <GravityReadout
          artistNode={peerViewer}
          artistDetails={twentyFiveCache.get('peer-viewer-us')}
          graphData={{ nodes: twentyFiveNodes, links: [] }}
          detailsCache={twentyFiveCache}
          scenes={twentyFiveScenes}
          activeSceneId="scene-1"
        />
      );
      const overflow25Btn = screen.getByTestId('gravity-root-overflow-btn');
      expect(overflow25Btn).toHaveTextContent('+23');
      fireEvent.click(overflow25Btn);
      const popover25 = screen.getByTestId('gravity-root-overflow-popover');
      expect(within(popover25).getAllByRole('option')).toHaveLength(23);
      fireEvent.click(within(popover25).getByTestId('gravity-overflow-option-root-25-us'));
      const chip25Buttons = within(screen.getByTestId('gravity-root-chips')).getAllByRole('button').filter(b => b.getAttribute('data-testid')?.startsWith('gravity-root-chip-'));
      expect(chip25Buttons[0]).toHaveAttribute('data-testid', 'gravity-root-chip-root-25-us');
      expect(chip25Buttons[0]).toHaveAttribute('aria-pressed', 'true');

      // Sticky cross-scene root selection across Deep Cuts flips (DetailsPanel) + Zine independence
      const scene2Peer: ZceneNode = {
        id: 'scene-2::scene2-peer-us',
        canonicalId: 'scene2-peer-us',
        sceneId: 'scene-2',
        label: 'Scene 2 Peer',
        type: 'artist',
        group: 2,
      };
      const stickyGraph: GraphData = {
        nodes: [...sixRootNodes, scene2Peer],
        links: [
          ...sixRootLinks,
          { source: 'scene-2::turnstile-us', target: 'scene-2::scene2-peer-us', value: 1, weight: 0.9 },
        ],
      };
      const stickyScenes: ProjectScene[] = [
        sixScenes[0],
        { ...sixScenes[1], graphData: { nodes: [sixRootNodes[2], scene2Peer], links: [] } },
        ...sixScenes.slice(2),
      ];
      const stickyCache = new Map(detailsCache);
      stickyCache.set('scene2-peer-us', makeArtistDetails('Scene 2 Peer', dnaHardcoreTwin));
      const stickyActiveNodes = [sixRootNodes[1], scene2Peer, sixRootNodes[6]];

      const { rerender: rerenderPanel } = render(
        <DetailsPanel
          projectId="proj-sticky-1"
          selectedNode={sixRootNodes[1]}
          activeNodes={stickyActiveNodes}
          detailsCache={stickyCache}
          loadingNodeIds={new Set<string>()}
          onTogglePinNode={vi.fn()}
          pinnedNodes={new Set<string>()}
          onRefreshNode={vi.fn()}
          error={null}
          systemError={null}
          graphData={stickyGraph}
          libraryArtists={[]}
          seedArtists={['Title Fight']}
          onAddArtist={vi.fn()}
          isCollapsed={false}
          onToggleCollapse={vi.fn()}
          isSmallScreen={false}
          onNodeClick={vi.fn()}
          onNavigate={vi.fn()}
          isGlobalLoading={false}
          onCancelGlobalLoading={vi.fn()}
          unreadCount={0}
          isActive={true}
          isMagazineViewOpen={false}
          onMagazineViewToggle={vi.fn()}
          chatHistories={new Map()}
          onUpdateChatHistories={vi.fn()}
          onAddToStack={vi.fn()}
          scenes={stickyScenes}
          activeSceneId="scene-1"
          crossSceneLinks={crossLinks}
        />
      );

      // Select overflow root Kraftwerk on card 0 (Fiddlehead)
      const card0 = document.getElementById('magazine-card-scene-1::fiddlehead-us')!;
      fireEvent.click(within(card0).getByTestId('gravity-root-overflow-btn'));
      fireEvent.click(screen.getByTestId('gravity-overflow-option-kraftwerk-de'));
      expect(within(card0).getByTestId('gravity-root-chip-kraftwerk-de')).toHaveAttribute('aria-pressed', 'true');

      // Flip right to Scene 2 Peer -> per-artist overrides stay scoped per artist (Scene 2 Peer keeps its own default root Turnstile)
      rerenderPanel(
        <DetailsPanel
          projectId="proj-sticky-1"
          selectedNode={scene2Peer}
          activeNodes={stickyActiveNodes}
          detailsCache={stickyCache}
          loadingNodeIds={new Set<string>()}
          onTogglePinNode={vi.fn()}
          pinnedNodes={new Set<string>()}
          onRefreshNode={vi.fn()}
          error={null}
          systemError={null}
          graphData={stickyGraph}
          libraryArtists={[]}
          seedArtists={['Title Fight']}
          onAddArtist={vi.fn()}
          isCollapsed={false}
          onToggleCollapse={vi.fn()}
          isSmallScreen={false}
          onNodeClick={vi.fn()}
          onNavigate={vi.fn()}
          isGlobalLoading={false}
          onCancelGlobalLoading={vi.fn()}
          unreadCount={0}
          isActive={true}
          isMagazineViewOpen={false}
          onMagazineViewToggle={vi.fn()}
          chatHistories={new Map()}
          onUpdateChatHistories={vi.fn()}
          onAddToStack={vi.fn()}
          scenes={stickyScenes}
          activeSceneId="scene-2"
          crossSceneLinks={crossLinks}
        />
      );
      const card1 = document.getElementById('magazine-card-scene-2::scene2-peer-us')!;
      expect(within(card1).getByTestId('gravity-root-chip-turnstile-us')).toHaveAttribute('aria-pressed', 'true');

      // Flip onto Kraftwerk's own root card -> auto-falls back to targetRoots[0] without self-comparison
      rerenderPanel(
        <DetailsPanel
          projectId="proj-sticky-1"
          selectedNode={sixRootNodes[6]}
          activeNodes={stickyActiveNodes}
          detailsCache={stickyCache}
          loadingNodeIds={new Set<string>()}
          onTogglePinNode={vi.fn()}
          pinnedNodes={new Set<string>()}
          onRefreshNode={vi.fn()}
          error={null}
          systemError={null}
          graphData={stickyGraph}
          libraryArtists={[]}
          seedArtists={['Title Fight']}
          onAddArtist={vi.fn()}
          isCollapsed={false}
          onToggleCollapse={vi.fn()}
          isSmallScreen={false}
          onNodeClick={vi.fn()}
          onNavigate={vi.fn()}
          isGlobalLoading={false}
          onCancelGlobalLoading={vi.fn()}
          unreadCount={0}
          isActive={true}
          isMagazineViewOpen={false}
          onMagazineViewToggle={vi.fn()}
          chatHistories={new Map()}
          onUpdateChatHistories={vi.fn()}
          onAddToStack={vi.fn()}
          scenes={stickyScenes}
          activeSceneId="scene-6"
          crossSceneLinks={crossLinks}
        />
      );
      const card2 = document.getElementById('magazine-card-scene-6::kraftwerk-de')!;
      expect(within(card2).queryByTestId('gravity-root-chip-kraftwerk-de')).toBeNull();
      expect(within(card2).getByTestId('gravity-root-chip-title-fight-us')).toHaveAttribute('aria-pressed', 'true');

      // Zine View stays live-synced with Deep Cuts per artist (Fiddlehead shows Kraftwerk selected)
      rerenderPanel(
        <DetailsPanel
          projectId="proj-sticky-1"
          selectedNode={sixRootNodes[1]}
          activeNodes={stickyActiveNodes}
          detailsCache={stickyCache}
          loadingNodeIds={new Set<string>()}
          onTogglePinNode={vi.fn()}
          pinnedNodes={new Set<string>()}
          onRefreshNode={vi.fn()}
          error={null}
          systemError={null}
          graphData={stickyGraph}
          libraryArtists={[]}
          seedArtists={['Title Fight']}
          onAddArtist={vi.fn()}
          isCollapsed={false}
          onToggleCollapse={vi.fn()}
          isSmallScreen={false}
          onNodeClick={vi.fn()}
          onNavigate={vi.fn()}
          isGlobalLoading={false}
          onCancelGlobalLoading={vi.fn()}
          unreadCount={0}
          isActive={true}
          isMagazineViewOpen={true}
          onMagazineViewToggle={vi.fn()}
          chatHistories={new Map()}
          onUpdateChatHistories={vi.fn()}
          onAddToStack={vi.fn()}
          scenes={stickyScenes}
          activeSceneId="scene-1"
          crossSceneLinks={crossLinks}
        />
      );
      const zineCard0 = document.getElementById('magazine-card-scene-1::fiddlehead-us')!;
      expect(within(zineCard0).getByTestId('gravity-root-chip-kraftwerk-de')).toHaveAttribute('aria-pressed', 'true');

      // Project switch resets uncontrolled local overrides back to own scene root
      rerenderPanel(
        <DetailsPanel
          projectId="proj-sticky-2"
          selectedNode={sixRootNodes[1]}
          activeNodes={stickyActiveNodes}
          detailsCache={stickyCache}
          loadingNodeIds={new Set<string>()}
          onTogglePinNode={vi.fn()}
          pinnedNodes={new Set<string>()}
          onRefreshNode={vi.fn()}
          error={null}
          systemError={null}
          graphData={stickyGraph}
          libraryArtists={[]}
          seedArtists={['Title Fight']}
          onAddArtist={vi.fn()}
          isCollapsed={false}
          onToggleCollapse={vi.fn()}
          isSmallScreen={false}
          onNodeClick={vi.fn()}
          onNavigate={vi.fn()}
          isGlobalLoading={false}
          onCancelGlobalLoading={vi.fn()}
          unreadCount={0}
          isActive={true}
          isMagazineViewOpen={false}
          onMagazineViewToggle={vi.fn()}
          chatHistories={new Map()}
          onUpdateChatHistories={vi.fn()}
          onAddToStack={vi.fn()}
          scenes={stickyScenes}
          activeSceneId="scene-1"
          crossSceneLinks={crossLinks}
        />
      );
      const resetCard0 = document.getElementById('magazine-card-scene-1::fiddlehead-us')!;
      expect(within(resetCard0).getByTestId('gravity-root-chip-title-fight-us')).toHaveAttribute('aria-pressed', 'true');

      // index.css enforces exact print color adjust with uniform charcoal #27272a on both Lineage and Sound
      const cssSrc = readRepoFile('index.css');
      expect(cssSrc).toContain('.zine-print-gravity-dot');
      expect(cssSrc).toContain('.zine-print-gravity-dot-lineage');
      expect(cssSrc).toContain('.zine-print-gravity-dot-sound');
      const lineagePrintSlice = cssSrc.slice(
        cssSrc.indexOf('.zine-print-gravity-dot-lineage'),
        cssSrc.indexOf('.zine-print-gravity-dot-sound')
      );
      expect(lineagePrintSlice).toContain('#27272a');
      expect(lineagePrintSlice).not.toContain('#a16207');
    });

    it('normalizes, prunes, snapshots, and bidirectionally syncs persistent gravityRootOverrides while deleting keys on default root selection', () => {
      expect(normalizeGravityEntityId('scene-1::Fiddlehead (US)')).toBe('fiddlehead-us');
      expect(
        normalizeGravityRootOverrides({
          'scene-2::Fiddlehead': 'Kraftwerk (DE)',
          'title-fight-us': 'title-fight-us',
          invalid: 123 as any,
        })
      ).toEqual({
        fiddlehead: 'kraftwerk-de',
      });

      expect(
        areGravityRootOverridesEqual(
          { 'b-us': 'root-2', 'a-us': 'root-1' },
          { 'a-us': 'root-1', 'b-us': 'root-2' }
        )
      ).toBe(true);

      // Pruning removes overrides pointing to deleted roots or removed artists, and empties single-root boards
      const pruned = pruneGravityRootOverrides(
        {
          'fiddlehead-us': 'kraftwerk-de',
          'deleted-band-us': 'title-fight-us',
          'scene2-peer-us': 'deleted-root-gb',
        },
        {
          nodes: [
            { id: 'scene-1::title-fight-us', canonicalId: 'title-fight-us', sceneId: 'scene-1', isSceneSeed: true, label: 'Title Fight', type: 'artist' },
            { id: 'scene-1::fiddlehead-us', canonicalId: 'fiddlehead-us', sceneId: 'scene-1', label: 'Fiddlehead', type: 'artist' },
            { id: 'scene-2::kraftwerk-de', canonicalId: 'kraftwerk-de', sceneId: 'scene-2', isSceneSeed: true, label: 'Kraftwerk', type: 'artist' },
          ],
          scenes: [
            { sceneId: 'scene-1', sceneIndex: 0, seedArtists: 'Title Fight', seedIds: ['title-fight-us'] },
            { sceneId: 'scene-2', sceneIndex: 1, seedArtists: 'Kraftwerk', seedIds: ['kraftwerk-de'] },
          ],
        }
      );
      expect(pruned).toEqual({ 'fiddlehead-us': 'kraftwerk-de' });

      expect(
        pruneGravityRootOverrides(
          { 'fiddlehead-us': 'kraftwerk-de' },
          {
            nodes: [
              { id: 'scene-1::title-fight-us', canonicalId: 'title-fight-us', sceneId: 'scene-1', isSceneSeed: true, label: 'Title Fight', type: 'artist' },
              { id: 'scene-1::fiddlehead-us', canonicalId: 'fiddlehead-us', sceneId: 'scene-1', label: 'Fiddlehead', type: 'artist' },
            ],
            scenes: [{ sceneId: 'scene-1', sceneIndex: 0, seedArtists: 'Title Fight', seedIds: ['title-fight-us'] }],
          }
        )
      ).toEqual({});

      // Autosave snapshot treats missing vs {} identically and detects override changes
      const baseSnap = { name: 'Test', seedArtists: 'Title Fight::Kraftwerk', activeNodes: ['fiddlehead-us'], pinnedNodes: [] };
      expect(computeAutosaveDocSnapshot(baseSnap)).toBe(
        computeAutosaveDocSnapshot({ ...baseSnap, gravityRootOverrides: {} })
      );
      expect(computeAutosaveDocSnapshot({ ...baseSnap, gravityRootOverrides: { 'fiddlehead-us': 'kraftwerk-de' } })).not.toBe(
        computeAutosaveDocSnapshot(baseSnap)
      );

      // Controlled bidirectional sync + key deletion when clicking default root
      const syncNodes: ZceneNode[] = [
        { id: 'scene-1::title-fight-us', canonicalId: 'title-fight-us', sceneId: 'scene-1', isSceneSeed: true, label: 'Title Fight', type: 'artist', group: 1 },
        { id: 'scene-1::fiddlehead-us', canonicalId: 'fiddlehead-us', sceneId: 'scene-1', label: 'Fiddlehead', type: 'artist', group: 1 },
        { id: 'scene-2::kraftwerk-de', canonicalId: 'kraftwerk-de', sceneId: 'scene-2', isSceneSeed: true, label: 'Kraftwerk', type: 'artist', group: 2 },
      ];
      const syncGraph: GraphData = {
        nodes: syncNodes,
        links: [{ source: 'scene-1::title-fight-us', target: 'scene-1::fiddlehead-us', value: 1, weight: 0.9 }],
      };
      const syncScenes: ProjectScene[] = [
        { sceneId: 'scene-1', sceneIndex: 0, title: 'Title Fight', seedArtists: 'Title Fight', seedIds: ['title-fight-us'], discoveryFilters: {}, graphData: { nodes: syncNodes.slice(0, 2), links: syncGraph.links }, synthesisRationale: 'S1', centerOffset: { x: 1000, y: 1000 }, status: 'ready', updatedAt: 1 },
        { sceneId: 'scene-2', sceneIndex: 1, title: 'Kraftwerk', seedArtists: 'Kraftwerk', seedIds: ['kraftwerk-de'], discoveryFilters: {}, graphData: { nodes: [syncNodes[2]], links: [] }, synthesisRationale: 'S2', centerOffset: { x: 2050, y: 1000 }, status: 'ready', updatedAt: 1 },
      ];
      const syncCache = new Map<string, NodeDetails>([
        ['title-fight-us', { summary: 'Title Fight bio', details: { artist: 'Title Fight' }, links: [] }],
        ['fiddlehead-us', { summary: 'Fiddlehead bio', details: { artist: 'Fiddlehead' }, links: [] }],
        ['kraftwerk-de', { summary: 'Kraftwerk bio', details: { artist: 'Kraftwerk' }, links: [] }],
      ]);

      const onOverrideSpy = vi.fn();
      const { rerender } = render(
        <DetailsPanel
          projectId="proj-sync-1"
          selectedNode={syncNodes[1]}
          activeNodes={[syncNodes[1]]}
          detailsCache={syncCache}
          loadingNodeIds={new Set<string>()}
          onTogglePinNode={vi.fn()}
          pinnedNodes={new Set<string>()}
          onRefreshNode={vi.fn()}
          error={null}
          systemError={null}
          graphData={syncGraph}
          libraryArtists={[]}
          seedArtists={['Title Fight', 'Kraftwerk']}
          onAddArtist={vi.fn()}
          isCollapsed={false}
          onToggleCollapse={vi.fn()}
          isSmallScreen={false}
          onNodeClick={vi.fn()}
          onNavigate={vi.fn()}
          isGlobalLoading={false}
          onCancelGlobalLoading={vi.fn()}
          unreadCount={0}
          isActive={true}
          isMagazineViewOpen={true}
          onMagazineViewToggle={vi.fn()}
          chatHistories={new Map()}
          onUpdateChatHistories={vi.fn()}
          onAddToStack={vi.fn()}
          scenes={syncScenes}
          activeSceneId="scene-1"
          gravityRootOverrides={{}}
          onSelectGravityRootOverride={onOverrideSpy}
        />
      );

      // Click Kraftwerk in Zine View -> records override 'fiddlehead-us' -> 'kraftwerk-de'
      const zineEl = document.getElementById('magazine-card-scene-1::fiddlehead-us')!;
      fireEvent.click(within(zineEl).getByTestId('gravity-root-chip-kraftwerk-de'));
      expect(onOverrideSpy).toHaveBeenLastCalledWith('fiddlehead-us', 'kraftwerk-de');

      // Re-render in Deep Cuts with persisted override -> Kraftwerk is selected in Deep Cuts; clicking default Title Fight sends null to delete key
      rerender(
        <DetailsPanel
          projectId="proj-sync-1"
          selectedNode={syncNodes[1]}
          activeNodes={[syncNodes[1]]}
          detailsCache={syncCache}
          loadingNodeIds={new Set<string>()}
          onTogglePinNode={vi.fn()}
          pinnedNodes={new Set<string>()}
          onRefreshNode={vi.fn()}
          error={null}
          systemError={null}
          graphData={syncGraph}
          libraryArtists={[]}
          seedArtists={['Title Fight', 'Kraftwerk']}
          onAddArtist={vi.fn()}
          isCollapsed={false}
          onToggleCollapse={vi.fn()}
          isSmallScreen={false}
          onNodeClick={vi.fn()}
          onNavigate={vi.fn()}
          isGlobalLoading={false}
          onCancelGlobalLoading={vi.fn()}
          unreadCount={0}
          isActive={true}
          isMagazineViewOpen={false}
          onMagazineViewToggle={vi.fn()}
          chatHistories={new Map()}
          onUpdateChatHistories={vi.fn()}
          onAddToStack={vi.fn()}
          scenes={syncScenes}
          activeSceneId="scene-1"
          gravityRootOverrides={{ 'fiddlehead-us': 'kraftwerk-de' }}
          onSelectGravityRootOverride={onOverrideSpy}
        />
      );
      const panelEl = document.getElementById('magazine-card-scene-1::fiddlehead-us')!;
      expect(within(panelEl).getByTestId('gravity-root-chip-kraftwerk-de')).toHaveAttribute('aria-pressed', 'true');
      fireEvent.click(within(panelEl).getByTestId('gravity-root-chip-title-fight-us'));
      expect(onOverrideSpy).toHaveBeenLastCalledWith('fiddlehead-us', null);
    });
  });

  // ── Part 10: Desktop 320px & Mobile Top-Drop Map Snippets (MusicGraph) ───────
  describe('Part 10: MusicGraph Map Snippets (Zone 1.5, <=2-row Crossover cap, zero-reflow × & View X more)', () => {
    beforeEach(() => {
      global.ResizeObserver = class {
        cb: any;
        constructor(cb: any) {
          this.cb = cb;
        }
        observe(target: any) {
          if (this.cb) {
            setTimeout(() => {
              this.cb([{ contentRect: { width: 1200, height: 800 }, target }]);
            }, 0);
          }
        }
        unobserve() {}
        disconnect() {}
      } as any;

      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
        x: 0,
        y: 0,
        width: 1200,
        height: 800,
        top: 0,
        left: 0,
        right: 1200,
        bottom: 800,
        toJSON: () => {},
      } as DOMRect);
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    const allFilters = {
      genre: true,
      label: true,
      country: true,
      founded: true,
      seed: true,
      recommended: true,
    };
    const legendOrder = ['seed', 'recommended', 'label', 'genre', 'country', 'founded'] as const;
    const baseLegend: Record<string, { label: string; shape: React.ReactNode }> = {
      seed: { label: 'Roots', shape: <span /> },
      recommended: { label: 'Artists', shape: <span /> },
      label: { label: 'Labels', shape: <span /> },
      genre: { label: 'Genres', shape: <span /> },
      country: { label: 'Origins', shape: <span /> },
      founded: { label: 'Founded', shape: <span /> },
    };

    const buildSnippetFixture = () => {
      // Multi-root Crossover Scene 1 with 3 co-roots (Title Fight, Turnstile, Fugazi) + 2 peers + 1 label + 1 genre
      const nodes: ZceneNode[] = [
        { id: 'scene-1::title-fight-us', canonicalId: 'title-fight-us', sceneId: 'scene-1', label: 'Title Fight', type: 'artist', group: 1, isSceneSeed: true, x: 1000, y: 1000, fx: 1000, fy: 1000 },
        { id: 'scene-1::turnstile-us', canonicalId: 'turnstile-us', sceneId: 'scene-1', label: 'Turnstile', type: 'artist', group: 1, isSceneSeed: true, x: 1120, y: 1000, fx: 1120, fy: 1000 },
        { id: 'scene-1::fugazi-us', canonicalId: 'fugazi-us', sceneId: 'scene-1', label: 'Fugazi', type: 'artist', group: 1, isSceneSeed: true, x: 900, y: 1000, fx: 900, fy: 1000 },
        { id: 'scene-1::fiddlehead-us', canonicalId: 'fiddlehead-us', sceneId: 'scene-1', label: 'Fiddlehead', type: 'artist', group: 2, narrativeSnippet: 'Fiddlehead channels urgent melodic post-hardcore energy.', x: 1050, y: 1100, fx: 1050, fy: 1100 },
        { id: 'scene-1::no-dna-band-us', canonicalId: 'no-dna-band-us', sceneId: 'scene-1', label: 'NoDnaBand', type: 'artist', group: 2, x: 1080, y: 1150, fx: 1080, fy: 1150 },
        { id: 'scene-1::peer-a-us', canonicalId: 'peer-a-us', sceneId: 'scene-1', label: 'PeerA', type: 'artist', group: 2, x: 1150, y: 1150, fx: 1150, fy: 1150 },
        { id: 'scene-1::peer-b-us', canonicalId: 'peer-b-us', sceneId: 'scene-1', label: 'PeerB', type: 'artist', group: 2, x: 1200, y: 1150, fx: 1200, fy: 1150 },
        { id: 'scene-1::run-for-cover', canonicalId: 'run-for-cover', sceneId: 'scene-1', label: 'Run For Cover', type: 'label', group: 3, narrativeSnippet: 'Boston indie label anchoring melodic hardcore.', x: 950, y: 1120, fx: 950, fy: 1120 },
        { id: 'scene-1::post-hardcore', canonicalId: 'post-hardcore', sceneId: 'scene-1', label: 'Post-Hardcore', type: 'genre', group: 4, narrativeSnippet: 'Expressive loud-quiet hardcore offshoot.', x: 920, y: 1150, fx: 920, fy: 1150 },
      ];
      const links = [
        // Fiddlehead connects to all 3 roots + 2 peers (= 5 direct artist connections for mobile View X more)
        { source: 'scene-1::fiddlehead-us', target: 'scene-1::title-fight-us', value: 1, weight: 0.9, forwardContext: 'shared northeastern bills with', inverseContext: 'shared northeastern bills with' },
        { source: 'scene-1::fiddlehead-us', target: 'scene-1::turnstile-us', value: 1, weight: 0.7, forwardContext: 'toured modern hardcore circuits with', inverseContext: 'toured modern hardcore circuits with' },
        { source: 'scene-1::fiddlehead-us', target: 'scene-1::fugazi-us', value: 1, weight: 0.7, forwardContext: 'drew ethical DIY lineage from', inverseContext: 'inspired later DIY peers like' },
        { source: 'scene-1::fiddlehead-us', target: 'scene-1::peer-a-us', value: 1, weight: 0.6, forwardContext: 'split bills with', inverseContext: 'split bills with' },
        { source: 'scene-1::fiddlehead-us', target: 'scene-1::peer-b-us', value: 1, weight: 0.5, forwardContext: 'shared producers with', inverseContext: 'shared producers with' },
        // NoDnaBand connects to Title Fight (and has NO narrativeSnippet & NO recommendationReason)
        { source: 'scene-1::no-dna-band-us', target: 'scene-1::title-fight-us', value: 1, weight: 0.88, forwardContext: 'opened basement gigs for', inverseContext: 'championed basement sets by' },
        // Label & Genre ties
        { source: 'scene-1::fiddlehead-us', target: 'scene-1::run-for-cover', value: 1, weight: 0.6, forwardContext: 'released key LPs on', inverseContext: 'issued seminal records by' },
        { source: 'scene-1::fiddlehead-us', target: 'scene-1::post-hardcore', value: 1, weight: 0.8 },
      ];
      const data: GraphData = { nodes, links };
      const scenes: ProjectScene[] = [
        {
          sceneId: 'scene-1',
          sceneIndex: 0,
          title: 'Title Fight + Turnstile + Fugazi',
          seedArtists: 'Title Fight::Turnstile::Fugazi',
          seedIds: ['title-fight-us', 'turnstile-us', 'fugazi-us'],
          discoveryFilters: {},
          graphData: data,
          synthesisRationale: 'Multi-root crossover hardcore scene.',
          centerOffset: { x: 1000, y: 1000 },
          status: 'ready',
          updatedAt: 1,
        },
      ];
      const detailsCache = new Map<string, NodeDetails>();
      detailsCache.set('title-fight-us', makeArtistDetails('Title Fight', dnaHardcore));
      detailsCache.set('turnstile-us', makeArtistDetails('Turnstile', dnaHardcoreTwin));
      detailsCache.set('fugazi-us', makeArtistDetails('Fugazi', dnaArtRock));
      detailsCache.set('fiddlehead-us', makeArtistDetails('Fiddlehead', dnaHardcoreTwin));
      // NoDnaBand intentionally lacks recommendationReason & sonicDna so !dna and missing Sound are both verified
      detailsCache.set('no-dna-band-us', {
        summary: 'NoDnaBand is an underground group.',
        details: { artist: 'NoDnaBand', genre: 'Hardcore', origin: 'Boston, USA', founded: '2018' },
        links: [],
        discography: [],
      });

      return { data, scenes, detailsCache };
    };

    it('enforces <=2-row Crossover cap ranked by Lineage then Sound tie-break, and suppresses Roots/Labels/Metadata', () => {
      const { data, scenes, detailsCache } = buildSnippetFixture();
      const fiddlehead = data.nodes.find((n) => n.id === 'scene-1::fiddlehead-us')!;
      const titleFight = data.nodes.find((n) => n.id === 'scene-1::title-fight-us')!;
      const labelNode = data.nodes.find((n) => n.id === 'scene-1::run-for-cover')!;

      // Fiddlehead connects to Title Fight (0.90), Turnstile (0.70, Sound Twin), Fugazi (0.70, Sound Contrast)
      // Must return strictly 2 rows: Title Fight (#1 by Lineage), Turnstile (#2 beating Fugazi via Sound tie-break!)
      const rows = computeSnippetGravityRows({
        node: fiddlehead,
        isSeedInOwnScene: false,
        graphData: data,
        detailsCache,
        scenes,
        seedArtists: ['Title Fight', 'Turnstile', 'Fugazi'],
        activeSceneId: 'scene-1',
      });
      expect(rows).toHaveLength(2);
      expect(rows.map((r) => r.rootCanonicalId)).toEqual(['title-fight-us', 'turnstile-us']);
      expect(rows[0].lineageDots).toBe(5);
      expect(rows[0].soundDots).toBe(5);

      // Multi-root boards surface cross-scene comparison rows for Root Artists (never self); single-root self-hover and Labels return []
      const rootMultiRows = computeSnippetGravityRows({
        node: titleFight,
        isSeedInOwnScene: true,
        graphData: data,
        detailsCache,
        scenes,
      });
      expect(rootMultiRows.length).toBeGreaterThan(0);
      expect(rootMultiRows.length).toBeLessThanOrEqual(2);
      expect(rootMultiRows.some((r) => r.rootName === 'Title Fight')).toBe(false);
      const singleRootData: GraphData = {
        nodes: data.nodes.map((n) => (n.id === titleFight.id ? n : { ...n, isSceneSeed: false, isSeed: false })),
        links: data.links,
      };
      expect(
        computeSnippetGravityRows({
          node: titleFight,
          isSeedInOwnScene: true,
          graphData: singleRootData,
          detailsCache,
          scenes: [{ ...scenes[0], seedArtists: 'Title Fight', seedIds: ['title-fight-us'] }],
          seedArtists: ['Title Fight'],
        })
      ).toEqual([]);
      expect(
        computeSnippetGravityRows({
          node: labelNode,
          isSeedInOwnScene: false,
          graphData: data,
          detailsCache,
          scenes,
        })
      ).toEqual([]);
    });

    it('renders Desktop 320px tooltip Zone 1.5 between hook and bullets, suppresses on Roots/Labels/Genres, and preserves zero-reflow × gutter when !dna', async () => {
      const { data, scenes, detailsCache } = buildSnippetFixture();
      const { container } = render(
        <MusicGraph
          data={data}
          libraryArtists={[]}
          seedArtists={['Title Fight', 'Turnstile', 'Fugazi']}
          onNodeClick={vi.fn()}
          selectedNode={null}
          isSmallScreen={false}
          activeFilters={allFilters}
          searchQuery=""
          setSearchQuery={vi.fn()}
          toggleFilter={vi.fn()}
          legendConfig={baseLegend}
          legendOrder={[...legendOrder]}
          scenes={scenes}
          activeSceneId="scene-1"
          detailsCache={detailsCache}
        />
      );

      let fiddleheadEl: Element | undefined;
      let noDnaEl: Element | undefined;
      let rootEl: Element | undefined;
      let labelEl: Element | undefined;
      let genreEl: Element | undefined;

      await waitFor(() => {
        const els = Array.from(container.querySelectorAll('g.node-element'));
        fiddleheadEl = els.find((el) => el.textContent?.includes('Fiddlehead'));
        noDnaEl = els.find((el) => el.textContent?.includes('NoDnaBand'));
        rootEl = els.find((el) => el.textContent?.includes('Title Fight'));
        labelEl = els.find((el) => el.textContent?.includes('Run For Cover'));
        genreEl = els.find((el) => el.textContent?.includes('Post-Hardcore'));
        expect(fiddleheadEl).toBeTruthy();
        expect(noDnaEl).toBeTruthy();
        expect(rootEl).toBeTruthy();
        expect(labelEl).toBeTruthy();
        expect(genreEl).toBeTruthy();
      });

      // 1. Hover non-seed artist with DNA: Zone 1 < Zone 1.5 (<=2 rows, read-only) < Zone 2
      fireEvent.mouseEnter(fiddleheadEl!);
      const tooltip = await screen.findByTestId('musicgraph-desktop-hover-tooltip');
      expect(tooltip).toHaveStyle({ pointerEvents: 'none' });
      const zone1 = within(tooltip).getByTestId('snippet-zone-1-dna');
      const zone15 = within(tooltip).getByTestId('snippet-zone-1-5-gravity');
      const zone2 = within(tooltip).getByTestId('snippet-zone-2-connections');

      expect(zone1.compareDocumentPosition(zone15) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(zone15.compareDocumentPosition(zone2) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(within(zone15).getAllByTestId('snippet-gravity-row')).toHaveLength(2);
      expect(within(zone15).getAllByTestId('snippet-gravity-row')[0].className).toContain('text-[10px]');
      expect(within(zone15).getAllByTestId('snippet-gravity-row')[0].className).toContain('leading-snug');
      expect(within(zone15).getAllByTestId('snippet-gravity-row')[0].className).toContain('flex-nowrap');
      expect(within(zone15).queryByText('vs.')).toBeNull();
      for (const lbl of within(zone15).getAllByText(/^(Lineage|Sound)$/)) {
        expect(lbl.className).toContain('text-[8px]');
        expect(lbl.className).toContain('font-mono');
        expect(lbl.className).toContain('tracking-widest');
        expect(lbl.className).toContain('select-none');
        expect(lbl.className).toContain('leading-none');
      }
      expect(within(zone15).queryAllByRole('button')).toHaveLength(0);

      // 2. Hover non-seed artist WITHOUT DNA: Zone 1.5 renders flush full-width (no pr-8 / × gutter), Sound omitted cleanly
      fireEvent.mouseEnter(noDnaEl!);
      await waitFor(() => {
        const tip = screen.getByTestId('musicgraph-desktop-hover-tooltip');
        expect(within(tip).queryByTestId('snippet-zone-1-dna')).toBeNull();
        const z15 = within(tip).getByTestId('snippet-zone-1-5-gravity');
        expect(z15.className).not.toContain('pr-8');
        expect(within(z15).queryByTestId('snippet-gravity-sound')).toBeNull();
        expect(within(z15).getAllByTestId('snippet-gravity-lineage').length).toBeGreaterThan(0);
      });

      // Pin NoDnaBand on click -> zero × button, flush alignment, Escape dismisses pinned tooltip cleanly
      fireEvent.click(noDnaEl!);
      await waitFor(() => {
        const tip = screen.getByTestId('musicgraph-desktop-hover-tooltip');
        expect(within(tip).getByTestId('snippet-zone-1-5-gravity')).toBeInTheDocument();
        expect(within(tip).queryByRole('button', { name: 'Close snippet' })).toBeNull();
      });

      // Dismiss pinned tooltip via Escape before testing transient hovers on Root/Label/Genre
      fireEvent.keyDown(window, { key: 'Escape' });
      await waitFor(() => {
        expect(screen.queryByTestId('musicgraph-desktop-hover-tooltip')).toBeNull();
      });

      // 3. Hover Root Artist on multi-root board -> cross-scene Gravity shown (excluding self); Label & Genre strictly suppressed
      fireEvent.mouseEnter(rootEl!);
      await waitFor(() => {
        const tip = screen.getByTestId('musicgraph-desktop-hover-tooltip');
        const zone = within(tip).getByTestId('snippet-zone-1-5-gravity');
        expect(zone).toBeInTheDocument();
        expect(within(zone).queryByText('Title Fight')).toBeNull();
      });

      fireEvent.mouseEnter(labelEl!);
      await waitFor(() => {
        const tip = screen.getByTestId('musicgraph-desktop-hover-tooltip');
        expect(within(tip).queryByTestId('snippet-zone-1-5-gravity')).toBeNull();
      });

      fireEvent.mouseEnter(genreEl!);
      await waitFor(() => {
        const tip = screen.getByTestId('musicgraph-desktop-hover-tooltip');
        expect(within(tip).queryByTestId('snippet-zone-1-5-gravity')).toBeNull();
      });
    });

    it('renders Mobile Top-Drop Banner Zone 1.5 above bullets with all connections in-scroll and overflow-only drag handle (zero View X more button)', async () => {
      const origScrollHeightDesc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight');
      Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
        configurable: true,
        get() {
          return this.getAttribute?.('data-testid') === 'musicgraph-mobile-banner-body' ? 420 : 120;
        },
      });
      try {
        const { data, scenes, detailsCache } = buildSnippetFixture();
        const { container } = render(
          <MusicGraph
            data={data}
            libraryArtists={[]}
            seedArtists={['Title Fight', 'Turnstile', 'Fugazi']}
            onNodeClick={vi.fn()}
            selectedNode={null}
            isSmallScreen={true}
            activeFilters={allFilters}
            searchQuery=""
            setSearchQuery={vi.fn()}
            toggleFilter={vi.fn()}
            legendConfig={baseLegend}
            legendOrder={[...legendOrder]}
            scenes={scenes}
            activeSceneId="scene-1"
            detailsCache={detailsCache}
          />
        );

        let fiddleheadEl: Element | undefined;
        await waitFor(() => {
          const els = Array.from(container.querySelectorAll('g.node-element'));
          fiddleheadEl = els.find((el) => el.textContent?.includes('Fiddlehead'));
          expect(fiddleheadEl).toBeTruthy();
        });

        fireEvent.click(fiddleheadEl!);
        const mobileBanner = await screen.findByTestId('musicgraph-mobile-banner');
        const zone1 = within(mobileBanner).getByTestId('snippet-zone-1-dna');
        const zone15 = within(mobileBanner).getByTestId('snippet-zone-1-5-gravity');
        const zone2 = within(mobileBanner).getByTestId('snippet-zone-2-connections');

        expect(zone1.compareDocumentPosition(zone15) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(zone15.compareDocumentPosition(zone2) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

        // All 5 connections render directly inside the scrollable container without "View X more" / "Show less" buttons
        expect(within(zone2).getAllByTestId(/^snippet-connection-link-/).length).toBe(5);
        expect(within(mobileBanner).queryByRole('button', { name: /View \d+ more/i })).toBeNull();
        expect(within(mobileBanner).queryByRole('button', { name: /Show less/i })).toBeNull();

        const handle = within(mobileBanner).getByTestId('mobile-snippet-dismiss-handle');
        expect(mobileBanner).toHaveAttribute('data-sheet-snap', 'short');
        fireEvent.click(handle);
        expect(mobileBanner).toHaveAttribute('data-sheet-snap', 'tall');
      } finally {
        if (origScrollHeightDesc) {
          Object.defineProperty(HTMLElement.prototype, 'scrollHeight', origScrollHeightDesc);
        } else {
          delete (HTMLElement.prototype as any).scrollHeight;
        }
      }
    });

    it('navigates cleanly when clicking yellow connected entity links in mobile banners and pinned desktop tooltips without mutating canvasLayout', async () => {
      const { data, scenes, detailsCache } = buildSnippetFixture();
      const onNodeClickMobile = vi.fn();
      const onCoordinatesSettledMobile = vi.fn();

      const { container: mobileContainer, unmount: unmountMobile } = render(
        <MusicGraph
          data={data}
          libraryArtists={[]}
          seedArtists={['Title Fight', 'Turnstile', 'Fugazi']}
          onNodeClick={onNodeClickMobile}
          selectedNode={null}
          isSmallScreen={true}
          activeFilters={allFilters}
          searchQuery=""
          setSearchQuery={vi.fn()}
          toggleFilter={vi.fn()}
          legendConfig={baseLegend}
          legendOrder={[...legendOrder]}
          scenes={scenes}
          activeSceneId="scene-1"
          detailsCache={detailsCache}
          onCoordinatesSettled={onCoordinatesSettledMobile}
        />
      );

      let fiddleheadMobileEl: Element | undefined;
      await waitFor(() => {
        const els = Array.from(mobileContainer.querySelectorAll('g.node-element'));
        fiddleheadMobileEl = els.find((el) => el.textContent?.includes('Fiddlehead'));
        expect(fiddleheadMobileEl).toBeTruthy();
      });

      // 1. Mobile: tap Fiddlehead -> banner opens with clickable yellow link to Title Fight -> tapping it switches banner to Title Fight WITHOUT opening Deep Cuts (onNodeClick not called) or mutating layout
      fireEvent.click(fiddleheadMobileEl!);
      const mobileBanner = await screen.findByTestId('musicgraph-mobile-banner');
      const mobileLink = within(mobileBanner).getByTestId('snippet-connection-link-scene-1::title-fight-us');
      expect(mobileLink.className).toContain('pointer-events-auto');
      expect(mobileLink.className).toContain('text-primary');

      fireEvent.click(mobileLink);
      await waitFor(() => {
        const updatedBanner = screen.getByTestId('musicgraph-mobile-banner');
        expect(updatedBanner.textContent).toContain('Title Fight');
        expect(within(updatedBanner).queryByTestId('snippet-connection-link-scene-1::title-fight-us')).toBeNull();
      });
      expect(onNodeClickMobile).not.toHaveBeenCalled();
      expect(onCoordinatesSettledMobile).not.toHaveBeenCalled();
      unmountMobile();

      // 2. Desktop: pinned tooltip renders connected entity as clickable link; clicking it calls onNodeClick, re-pins tooltip, and does not mutate layout; unpinned hover stays static
      const onNodeClickDesktop = vi.fn();
      const onCoordinatesSettledDesktop = vi.fn();
      const { container: desktopContainer, rerender: rerenderDesktop, unmount: unmountDesktop } = render(
        <MusicGraph
          data={data}
          libraryArtists={[]}
          seedArtists={['Title Fight', 'Turnstile', 'Fugazi']}
          onNodeClick={onNodeClickDesktop}
          selectedNode={null}
          isSmallScreen={false}
          activeFilters={allFilters}
          searchQuery=""
          setSearchQuery={vi.fn()}
          toggleFilter={vi.fn()}
          legendConfig={baseLegend}
          legendOrder={[...legendOrder]}
          scenes={scenes}
          activeSceneId="scene-1"
          detailsCache={detailsCache}
          onCoordinatesSettled={onCoordinatesSettledDesktop}
        />
      );

      let fiddleheadDesktopEl: Element | undefined;
      await waitFor(() => {
        const els = Array.from(desktopContainer.querySelectorAll('g.node-element'));
        fiddleheadDesktopEl = els.find((el) => el.textContent?.includes('Fiddlehead'));
        expect(fiddleheadDesktopEl).toBeTruthy();
      });

      // Hover (unpinned): static span only
      fireEvent.mouseEnter(fiddleheadDesktopEl!);
      const hoverTip = await screen.findByTestId('musicgraph-desktop-hover-tooltip');
      expect(within(hoverTip).queryByTestId('snippet-connection-link-scene-1::title-fight-us')).toBeNull();

      // Click to pin: clickable button appears; click Title Fight link -> syncs Deep Cuts & re-pins tooltip
      fireEvent.click(fiddleheadDesktopEl!);
      const pinnedTip = await screen.findByTestId('musicgraph-desktop-hover-tooltip');
      const desktopLink = await within(pinnedTip).findByTestId('snippet-connection-link-scene-1::title-fight-us');
      fireEvent.click(desktopLink);

      expect(onNodeClickDesktop).toHaveBeenCalledWith(expect.objectContaining({ id: 'scene-1::title-fight-us' }));
      expect(onCoordinatesSettledDesktop).not.toHaveBeenCalled();
      await waitFor(() => {
        const nextTip = screen.getByTestId('musicgraph-desktop-hover-tooltip');
        expect(nextTip.textContent).toContain('Title Fight');
      });

      // 3. Filtered-out target guard: turning off 'recommended' hides Fiddlehead link on Title Fight's tooltip
      rerenderDesktop(
        <MusicGraph
          data={data}
          libraryArtists={[]}
          seedArtists={['Title Fight', 'Turnstile', 'Fugazi']}
          onNodeClick={onNodeClickDesktop}
          selectedNode={null}
          isSmallScreen={false}
          activeFilters={{ ...allFilters, recommended: false }}
          searchQuery=""
          setSearchQuery={vi.fn()}
          toggleFilter={vi.fn()}
          legendConfig={baseLegend}
          legendOrder={[...legendOrder]}
          scenes={scenes}
          activeSceneId="scene-1"
          detailsCache={detailsCache}
        />
      );
      await waitFor(() => {
        const tip = screen.queryByTestId('musicgraph-desktop-hover-tooltip');
        if (tip) {
          expect(within(tip).queryByTestId('snippet-connection-link-scene-1::fiddlehead-us')).toBeNull();
        }
      });
      unmountDesktop();
    });

    it('filters same-entity cross-scene self-bridges from Zone 2 bullets while keeping distinct sonic_lineage peers, accurate View X more counts, and canvas bridge arcs', async () => {
      // 1. Pure predicate checks: identity bridges, untyped self-links, label twin aliases, and homonym country slugs
      const mcrS1: ZceneNode = { id: 'scene-1::my-chemical-romance-us', canonicalId: 'my-chemical-romance-us', sceneId: 'scene-1', label: 'My Chemical Romance', type: 'artist', group: 1 };
      const mcrS2: ZceneNode = { id: 'scene-2::my-chemical-romance-us', canonicalId: 'my-chemical-romance-us', sceneId: 'scene-2', label: 'My Chemical Romance', type: 'artist', group: 2 };
      const pumpkinsS2: ZceneNode = { id: 'scene-2::the-smashing-pumpkins-us', canonicalId: 'the-smashing-pumpkins-us', sceneId: 'scene-2', label: 'The Smashing Pumpkins', type: 'artist', group: 2 };
      const nirvanaGb: ZceneNode = { id: 'scene-1::nirvana-gb', canonicalId: 'nirvana-gb', sceneId: 'scene-1', label: 'Nirvana', type: 'artist', group: 2 };
      const nirvanaUs: ZceneNode = { id: 'scene-2::nirvana-us', canonicalId: 'nirvana-us', sceneId: 'scene-2', label: 'Nirvana', type: 'artist', group: 2 };
      const roadrunnerS1: ZceneNode = { id: 'scene-1::roadrunner', canonicalId: 'roadrunner', sceneId: 'scene-1', label: 'Roadrunner', type: 'label', group: 3 };
      const roadrunnerS2: ZceneNode = { id: 'scene-2::roadrunner-records', canonicalId: 'roadrunner-records', sceneId: 'scene-2', label: 'Roadrunner Records', type: 'label', group: 3 };
      const warnerS1: ZceneNode = { id: 'scene-1::warner-bros', canonicalId: 'warner-bros', sceneId: 'scene-1', label: 'Warner Bros.', type: 'label', group: 3 };
      const warnerS2: ZceneNode = { id: 'scene-2::warner', canonicalId: 'warner', sceneId: 'scene-2', label: 'Warner', type: 'label', group: 3 };

      expect(isSameCanonicalEntityNode(mcrS1, mcrS2)).toBe(true);
      expect(isSelfBridgeSnippetLink({ bridgeType: 'identity' }, mcrS1, mcrS2)).toBe(true);
      // Untyped legacy self-bridge (no bridgeType property)
      expect(isSelfBridgeSnippetLink({}, mcrS1, mcrS2)).toBe(true);
      // Label twin aliases caught cleanly
      expect(isSameCanonicalEntityNode(roadrunnerS1, roadrunnerS2)).toBe(true);
      expect(isSameCanonicalEntityNode(warnerS1, warnerS2)).toBe(true);
      expect(isSelfBridgeSnippetLink({ bridgeType: 'identity' }, roadrunnerS1, roadrunnerS2)).toBe(true);
      // Distinct cross-scene sonic_lineage peer preserved
      expect(isSameCanonicalEntityNode(mcrS1, pumpkinsS2)).toBe(false);
      expect(isSelfBridgeSnippetLink({ bridgeType: 'sonic_lineage' }, mcrS1, pumpkinsS2)).toBe(false);
      // Country-disambiguated homonyms are NOT falsely treated as self-bridges
      expect(isSameCanonicalEntityNode(nirvanaGb, nirvanaUs)).toBe(false);
      expect(isSelfBridgeSnippetLink({ bridgeType: 'sonic_lineage' }, nirvanaGb, nirvanaUs)).toBe(false);

      // 2. Rendered multi-scene MusicGraph test
      const multiNodes: ZceneNode[] = [
        { ...mcrS1, isSceneSeed: true, narrativeSnippet: 'My Chemical Romance fused raw post-hardcore intensity with glam rock grandiosity.', x: 1000, y: 1000, fx: 1000, fy: 1000 },
        { id: 'scene-1::thursday-us', canonicalId: 'thursday-us', sceneId: 'scene-1', label: 'Thursday', type: 'artist', group: 2, narrativeSnippet: 'Thursday bridged NJ post-hardcore and emo.', x: 960, y: 1080, fx: 960, fy: 1080 },
        { id: 'scene-1::the-used-us', canonicalId: 'the-used-us', sceneId: 'scene-1', label: 'The Used', type: 'artist', group: 2, narrativeSnippet: 'The Used married screamo intensity with pop hooks.', x: 1040, y: 1080, fx: 1040, fy: 1080 },
        { id: 'scene-1::isolated-twin-us', canonicalId: 'isolated-twin-us', sceneId: 'scene-1', label: 'Isolated Twin', type: 'artist', group: 2, narrativeSnippet: 'Isolated Twin anchors only across scenes.', x: 1090, y: 1040, fx: 1090, fy: 1040 },
        { ...roadrunnerS1, narrativeSnippet: 'Label known for heavy guitar rosters.', x: 940, y: 1020, fx: 940, fy: 1020 },
        { ...mcrS2, narrativeSnippet: 'Appears in Bridge Scene 1.', x: 1400, y: 1000, fx: 1400, fy: 1000 },
        { ...pumpkinsS2, narrativeSnippet: 'The Smashing Pumpkins built towering alt-rock dynamics.', x: 1440, y: 1080, fx: 1440, fy: 1080 },
        { id: 'scene-2::isolated-twin-us', canonicalId: 'isolated-twin-us', sceneId: 'scene-2', label: 'Isolated Twin', type: 'artist', group: 2, narrativeSnippet: 'Isolated Twin twin instance.', x: 1480, y: 1040, fx: 1480, fy: 1040 },
        { ...roadrunnerS2, narrativeSnippet: 'Roadrunner Records twin.', x: 1380, y: 1020, fx: 1380, fy: 1020 },
      ];
      const multiLinks: GraphData['links'] = [
        // MCR Scene 1 has 2 intra-scene artists + 1 distinct sonic_lineage bridge (= 3 non-self) + 1 same-artist identity self-bridge
        { source: 'scene-1::my-chemical-romance-us', target: 'scene-1::thursday-us', value: 1, weight: 0.85, forwardContext: 'received vital early mentorship from', inverseContext: 'mentored' },
        { source: 'scene-1::my-chemical-romance-us', target: 'scene-1::the-used-us', value: 1, weight: 0.8, forwardContext: 'shared massive headlining arena tours with', inverseContext: 'shared massive headlining arena tours with' },
        {
          source: 'scene-1::my-chemical-romance-us',
          target: 'scene-2::the-smashing-pumpkins-us',
          value: 2,
          weight: 0.75,
          isCrossSceneBridge: true,
          bridgeType: 'sonic_lineage',
          forwardContext: 'inherited grand gothic alternative ambitions from',
          inverseContext: 'passed theatrical guitar ambition to',
        },
        {
          source: 'scene-1::my-chemical-romance-us',
          target: 'scene-2::my-chemical-romance-us',
          value: 2,
          weight: 1,
          isCrossSceneBridge: true,
          bridgeType: 'identity',
          forwardContext: 'bridges both constellations as a shared anchor with',
          inverseContext: 'bridges both constellations as a shared anchor with',
        },
        // Isolated Twin: only link is an untyped cross-scene self-bridge
        {
          source: 'scene-1::isolated-twin-us',
          target: 'scene-2::isolated-twin-us',
          value: 2,
          weight: 1,
          isCrossSceneBridge: true,
          forwardContext: 'appears as a foundational Root Artist in',
          inverseContext: 'emerged as a recommended peer within',
        },
        // Label Roadrunner connects to Thursday and has a twin Label bridge to Roadrunner Records
        { source: 'scene-1::thursday-us', target: 'scene-1::roadrunner', value: 1, weight: 0.6, forwardContext: 'released early records via', inverseContext: 'championed early screamo via' },
        {
          source: 'scene-1::roadrunner',
          target: 'scene-2::roadrunner-records',
          value: 2,
          weight: 1,
          isCrossSceneBridge: true,
          bridgeType: 'identity',
          forwardContext: 'anchors both scenes through shared label roster with',
          inverseContext: 'anchors both scenes through shared label roster with',
        },
      ];
      const multiScenes: ProjectScene[] = [
        {
          sceneId: 'scene-1',
          sceneIndex: 0,
          title: 'My Chemical Romance',
          seedArtists: 'My Chemical Romance',
          seedIds: ['my-chemical-romance-us'],
          discoveryFilters: {},
          graphData: { nodes: multiNodes.slice(0, 5), links: multiLinks.slice(0, 2) },
          synthesisRationale: 'Scene 1 rationale.',
          centerOffset: { x: 1000, y: 1000 },
          status: 'ready',
          updatedAt: 1,
        },
        {
          sceneId: 'scene-2',
          sceneIndex: 1,
          title: 'Bridge Scene',
          customName: 'Bridge Scene 1',
          generationType: 'bridge',
          seedArtists: 'My Chemical Romance',
          seedIds: ['my-chemical-romance-us'],
          discoveryFilters: {},
          graphData: { nodes: multiNodes.slice(5), links: [] },
          synthesisRationale: 'Bridge scene rationale.',
          centerOffset: { x: 1400, y: 1000 },
          status: 'ready',
          updatedAt: 1,
        },
      ];
      const multiGraph: GraphData = { nodes: multiNodes, links: multiLinks };

      // A. Desktop check
      const onNodeClick = vi.fn();
      const { container: desktopEl, unmount: unmountDesktop } = render(
        <MusicGraph
          data={multiGraph}
          libraryArtists={[]}
          seedArtists={['My Chemical Romance']}
          onNodeClick={onNodeClick}
          selectedNode={null}
          isSmallScreen={false}
          activeFilters={allFilters}
          searchQuery=""
          setSearchQuery={vi.fn()}
          toggleFilter={vi.fn()}
          legendConfig={baseLegend}
          legendOrder={[...legendOrder]}
          scenes={multiScenes}
          activeSceneId="scene-1"
        />
      );

      let mcrNodeEl: Element | undefined;
      let isolatedNodeEl: Element | undefined;
      let roadrunnerNodeEl: Element | undefined;
      await waitFor(() => {
        const els = Array.from(desktopEl.querySelectorAll('g.node-element'));
        mcrNodeEl = els.find((el) => el.textContent?.includes('My Chemical Romance'));
        isolatedNodeEl = els.find((el) => el.textContent?.includes('Isolated Twin'));
        roadrunnerNodeEl = els.find((el) => el.textContent?.includes('Roadrunner'));
        expect(mcrNodeEl).toBeTruthy();
        expect(isolatedNodeEl).toBeTruthy();
        expect(roadrunnerNodeEl).toBeTruthy();
      });

      // Underlying structural bridge arc stays rendered on canvas
      expect(desktopEl.querySelectorAll('path.bridge-visual-line').length).toBeGreaterThan(0);

      // Click/pin MCR -> self-bridge omitted, distinct sonic_lineage peer shown FIRST and clickable
      fireEvent.click(mcrNodeEl!);
      const mcrTip = await screen.findByTestId('musicgraph-desktop-hover-tooltip');
      expect(mcrTip.textContent).not.toContain('Bridges both constellations');
      expect(mcrTip.textContent).not.toContain('My Chemical Romance (Bridge Scene 1)');
      const zone2 = within(mcrTip).getByTestId('snippet-zone-2-connections');
      expect(zone2.textContent).toContain('The Smashing Pumpkins (Bridge Scene 1)');
      expect(zone2.textContent).toContain('Thursday');
      expect(zone2.textContent).toContain('The Used');
      const linkButtons = within(zone2).getAllByRole('button');
      expect(linkButtons[0]).toHaveAttribute('data-testid', 'snippet-connection-link-scene-2::the-smashing-pumpkins-us');
      fireEvent.click(linkButtons[0]);
      expect(onNodeClick).toHaveBeenCalledWith(expect.objectContaining({ id: 'scene-2::the-smashing-pumpkins-us' }));

      // Hover Label Roadrunner -> twin Roadrunner Records excluded, connected artist Thursday preserved
      fireEvent.keyDown(window, { key: 'Escape' });
      fireEvent.mouseEnter(roadrunnerNodeEl!);
      const labelTip = await screen.findByTestId('musicgraph-desktop-hover-tooltip');
      expect(labelTip.textContent).toContain('Label known for heavy guitar rosters.');
      expect(labelTip.textContent).not.toContain('shared label roster');
      expect(labelTip.textContent).not.toContain('Roadrunner Records');
      expect(within(labelTip).getByTestId('snippet-zone-2-connections').textContent).toContain('Thursday');

      // Hover Isolated Twin (only link is self-bridge) -> Zone 2 omitted cleanly with NO bogus "[Indirect recommendation]"
      fireEvent.mouseEnter(isolatedNodeEl!);
      const isolatedTip = await screen.findByTestId('musicgraph-desktop-hover-tooltip');
      expect(within(isolatedTip).getByTestId('snippet-zone-1-dna')).toHaveTextContent('Isolated Twin anchors only across scenes.');
      expect(within(isolatedTip).queryByTestId('snippet-zone-2-connections')).toBeNull();
      expect(isolatedTip.textContent).not.toContain('[Indirect recommendation]');
      unmountDesktop();

      // B. Mobile check: 3 non-self + 1 self-bridge = 3 total rendered bullets (zero View X more button, zero self-bridge prose); adding a 4th yields 4 rendered links
      const { container: mobileEl, rerender: rerenderMobile, unmount: unmountMobile } = render(
        <MusicGraph
          data={multiGraph}
          libraryArtists={[]}
          seedArtists={['My Chemical Romance']}
          onNodeClick={vi.fn()}
          selectedNode={null}
          isSmallScreen={true}
          activeFilters={allFilters}
          searchQuery=""
          setSearchQuery={vi.fn()}
          toggleFilter={vi.fn()}
          legendConfig={baseLegend}
          legendOrder={[...legendOrder]}
          scenes={multiScenes}
          activeSceneId="scene-1"
        />
      );

      let mcrMobileEl: Element | undefined;
      await waitFor(() => {
        mcrMobileEl = Array.from(mobileEl.querySelectorAll('g.node-element')).find((el) =>
          el.textContent?.includes('My Chemical Romance')
        );
        expect(mcrMobileEl).toBeTruthy();
      });

      fireEvent.click(mcrMobileEl!);
      const mobileBanner3 = await screen.findByTestId('musicgraph-mobile-banner');
      expect(mobileBanner3.textContent).not.toContain('Bridges both constellations');
      expect(within(mobileBanner3).queryByRole('button', { name: /View \d+ more/i })).toBeNull();
      expect(within(mobileBanner3).getAllByTestId(/^snippet-connection-link-/).length).toBe(3);
      expect(within(mobileBanner3).getByTestId('snippet-connection-link-scene-2::the-smashing-pumpkins-us')).toBeInTheDocument();

      // Add 4th non-self artist link -> 4 rendered non-self links (self-bridge remains excluded)
      const fourNonSelfGraph: GraphData = {
        nodes: [
          ...multiNodes,
          { id: 'scene-1::senses-fail-us', canonicalId: 'senses-fail-us', sceneId: 'scene-1', label: 'Senses Fail', type: 'artist', group: 2, x: 930, y: 1120, fx: 930, fy: 1120 },
        ],
        links: [
          ...multiLinks,
          { source: 'scene-1::my-chemical-romance-us', target: 'scene-1::senses-fail-us', value: 1, weight: 0.7, forwardContext: 'ran in parallel regional circuits alongside', inverseContext: 'ran alongside' },
        ],
      };
      rerenderMobile(
        <MusicGraph
          data={fourNonSelfGraph}
          libraryArtists={[]}
          seedArtists={['My Chemical Romance']}
          onNodeClick={vi.fn()}
          selectedNode={null}
          isSmallScreen={true}
          activeFilters={allFilters}
          searchQuery=""
          setSearchQuery={vi.fn()}
          toggleFilter={vi.fn()}
          legendConfig={baseLegend}
          legendOrder={[...legendOrder]}
          scenes={multiScenes}
          activeSceneId="scene-1"
        />
      );
      await waitFor(() => {
        const els = Array.from(mobileEl.querySelectorAll('g.node-element'));
        const target = els.find((el) => el.textContent?.includes('My Chemical Romance'));
        expect(target).toBeTruthy();
        fireEvent.click(target!);
      });
      const mobileBanner4 = await screen.findByTestId('musicgraph-mobile-banner');
      expect(within(mobileBanner4).getAllByTestId(/^snippet-connection-link-/).length).toBe(4);
      expect(within(mobileBanner4).queryByRole('button', { name: /View \d+ more/i })).toBeNull();
      unmountMobile();
    });

    it('resolves dimmed duplicate & dimmed-scene snippet targets to canonical primary nodes while preserving Legend & homonym guards', () => {
      const radioheadS1: ZceneNode = { id: 'scene-1::radiohead-gb', canonicalId: 'radiohead-gb', sceneId: 'scene-1', sceneIndex: 0, label: 'Radiohead', type: 'artist', group: 1, isSceneSeed: true };
      const radioheadS2Dup: ZceneNode = { id: 'scene-2::radiohead-gb', canonicalId: 'radiohead-gb', sceneId: 'scene-2', sceneIndex: 1, label: 'Radiohead', type: 'artist', group: 1, isSceneSeed: true };
      const radioheadS2NoIso: ZceneNode = { id: 'scene-2::radiohead', canonicalId: 'radiohead', sceneId: 'scene-2', sceneIndex: 1, label: 'Radiohead', type: 'artist', group: 1, isSceneSeed: true };
      const madballS3: ZceneNode = { id: 'scene-3::madball-us', canonicalId: 'madball-us', sceneId: 'scene-3', sceneIndex: 2, label: 'Madball', type: 'artist', group: 1, isSceneSeed: true };
      const madballS2Dup: ZceneNode = { id: 'scene-2::madball-us', canonicalId: 'madball-us', sceneId: 'scene-2', sceneIndex: 1, label: 'Madball', type: 'artist', group: 1, isSceneSeed: true };
      const caveInS2: ZceneNode = { id: 'scene-2::cave-in-us', canonicalId: 'cave-in-us', sceneId: 'scene-2', sceneIndex: 1, label: 'Cave In', type: 'artist', group: 2, isSceneSeed: false };
      const earthCrisisS3: ZceneNode = { id: 'scene-3::earth-crisis-us', canonicalId: 'earth-crisis-us', sceneId: 'scene-3', sceneIndex: 2, label: 'Earth Crisis', type: 'artist', group: 2, isSceneSeed: false };

      // Leading "The" & trailing country-slug parity vs homonym rejection
      const pumpkinsS1: ZceneNode = { id: 'scene-1::the-smashing-pumpkins-us', canonicalId: 'the-smashing-pumpkins-us', sceneId: 'scene-1', sceneIndex: 0, label: 'The Smashing Pumpkins', type: 'artist', group: 2, isSceneSeed: false };
      const pumpkinsS2: ZceneNode = { id: 'scene-2::smashing-pumpkins-us', canonicalId: 'smashing-pumpkins-us', sceneId: 'scene-2', sceneIndex: 1, label: 'Smashing Pumpkins', type: 'artist', group: 2, isSceneSeed: false };
      const nirvanaGb: ZceneNode = { id: 'scene-1::nirvana-gb', canonicalId: 'nirvana-gb', sceneId: 'scene-1', sceneIndex: 0, label: 'Nirvana', type: 'artist', group: 2, isSceneSeed: false };
      const nirvanaUs: ZceneNode = { id: 'scene-2::nirvana-us', canonicalId: 'nirvana-us', sceneId: 'scene-2', sceneIndex: 1, label: 'Nirvana', type: 'artist', group: 2, isSceneSeed: false };

      // Label twin parity
      const roadrunnerS1: ZceneNode = { id: 'scene-1::roadrunner-records', canonicalId: 'roadrunner-records', sceneId: 'scene-1', sceneIndex: 0, label: 'Roadrunner Records', type: 'label', group: 3 };
      const roadrunnerS2: ZceneNode = { id: 'scene-2::roadrunner', canonicalId: 'roadrunner', sceneId: 'scene-2', sceneIndex: 1, label: 'Roadrunner', type: 'label', group: 3 };

      // Secondary non-seed appearance vs primary Root Artist tie-break
      const radioheadS4Rec: ZceneNode = { id: 'scene-4::radiohead-gb', canonicalId: 'radiohead-gb', sceneId: 'scene-4', sceneIndex: 0, label: 'Radiohead', type: 'artist', group: 2, isSceneSeed: false };

      expect(areDuplicateArtistNodes(radioheadS1, radioheadS2NoIso)).toBe(true);
      expect(areDuplicateArtistNodes(pumpkinsS1, pumpkinsS2)).toBe(true);
      expect(areDuplicateArtistNodes(nirvanaGb, nirvanaUs)).toBe(false);

      const baseNodes = [
        radioheadS4Rec,
        radioheadS1,
        radioheadS2Dup,
        radioheadS2NoIso,
        madballS3,
        madballS2Dup,
        caveInS2,
        earthCrisisS3,
        pumpkinsS1,
        pumpkinsS2,
        nirvanaGb,
        nirvanaUs,
        roadrunnerS1,
        roadrunnerS2,
      ];
      const dimmedDupSet = new Set([
        'scene-2::radiohead-gb',
        'scene-2::radiohead',
        'scene-2::madball-us',
        'scene-2::smashing-pumpkins-us',
        'scene-2::nirvana-us',
        'scene-2::roadrunner',
      ]);

      // 1. Dimmed duplicate Root Artists resolve to primary Root Artist copy (even if a non-seed copy has lower sceneIndex)
      const resolvedRadiohead = resolveNavigableSnippetTarget({
        targetNodeId: 'scene-2::radiohead-gb',
        visibleNodes: baseNodes,
        activeFilters: allFilters,
        seedArtists: ['Radiohead', 'Madball'],
        dimmedSceneIdsSet: new Set(),
        dimmedDuplicateNodeIdsSet: dimmedDupSet,
        activeSceneId: 'scene-2',
        excludeNodeId: 'scene-2::cave-in-us',
      });
      expect(resolvedRadiohead?.id).toBe('scene-1::radiohead-gb');

      const resolvedMadball = resolveNavigableSnippetTarget({
        targetNodeId: 'scene-2::madball-us',
        visibleNodes: baseNodes,
        activeFilters: allFilters,
        seedArtists: ['Radiohead', 'Madball'],
        dimmedSceneIdsSet: new Set(),
        dimmedDuplicateNodeIdsSet: dimmedDupSet,
        activeSceneId: 'scene-2',
        excludeNodeId: 'scene-2::cave-in-us',
      });
      expect(resolvedMadball?.id).toBe('scene-3::madball-us');

      // 2. Trailing country-slug & leading "The" variants resolve to canonical primary node; homonyms NEVER cross-resolve
      expect(
        resolveNavigableSnippetTarget({
          targetNodeId: 'scene-2::radiohead',
          visibleNodes: baseNodes,
          activeFilters: allFilters,
          seedArtists: ['Radiohead', 'Madball'],
          dimmedSceneIdsSet: new Set(),
          dimmedDuplicateNodeIdsSet: dimmedDupSet,
        })?.id
      ).toBe('scene-1::radiohead-gb');

      expect(
        resolveNavigableSnippetTarget({
          targetNodeId: 'scene-2::smashing-pumpkins-us',
          visibleNodes: baseNodes,
          activeFilters: allFilters,
          seedArtists: ['Radiohead', 'Madball'],
          dimmedSceneIdsSet: new Set(),
          dimmedDuplicateNodeIdsSet: dimmedDupSet,
        })?.id
      ).toBe('scene-1::the-smashing-pumpkins-us');

      expect(
        resolveNavigableSnippetTarget({
          targetNodeId: 'scene-2::nirvana-us',
          visibleNodes: baseNodes,
          activeFilters: allFilters,
          seedArtists: ['Radiohead', 'Madball'],
          dimmedSceneIdsSet: new Set(),
          dimmedDuplicateNodeIdsSet: dimmedDupSet,
        })
      ).toBeNull();

      // 3. Label twin parity & Label filter guard
      expect(
        resolveNavigableSnippetTarget({
          targetNodeId: 'scene-2::roadrunner',
          visibleNodes: baseNodes,
          activeFilters: allFilters,
          seedArtists: ['Radiohead', 'Madball'],
          dimmedSceneIdsSet: new Set(),
          dimmedDuplicateNodeIdsSet: dimmedDupSet,
        })?.id
      ).toBe('scene-1::roadrunner-records');

      expect(
        resolveNavigableSnippetTarget({
          targetNodeId: 'scene-2::roadrunner',
          visibleNodes: baseNodes,
          activeFilters: { ...allFilters, label: false },
          seedArtists: ['Radiohead', 'Madball'],
          dimmedSceneIdsSet: new Set(),
          dimmedDuplicateNodeIdsSet: dimmedDupSet,
        })
      ).toBeNull();

      // 4. Legend filter guards for Root Artist & Artist
      expect(
        resolveNavigableSnippetTarget({
          targetNodeId: 'scene-2::madball-us',
          visibleNodes: baseNodes,
          activeFilters: { ...allFilters, seed: false },
          seedArtists: ['Radiohead', 'Madball'],
          dimmedSceneIdsSet: new Set(),
          dimmedDuplicateNodeIdsSet: dimmedDupSet,
        })
      ).toBeNull();

      expect(
        resolveNavigableSnippetTarget({
          targetNodeId: 'scene-2::smashing-pumpkins-us',
          visibleNodes: baseNodes,
          activeFilters: { ...allFilters, recommended: false },
          seedArtists: ['Radiohead', 'Madball'],
          dimmedSceneIdsSet: new Set(),
          dimmedDuplicateNodeIdsSet: dimmedDupSet,
        })
      ).toBeNull();

      // Non-dimmed filtered-out target never jumps to another scene
      expect(
        resolveNavigableSnippetTarget({
          targetNodeId: 'scene-1::the-smashing-pumpkins-us',
          visibleNodes: baseNodes,
          activeFilters: { ...allFilters, recommended: false },
          seedArtists: ['Radiohead', 'Madball'],
          dimmedSceneIdsSet: new Set(),
          dimmedDuplicateNodeIdsSet: dimmedDupSet,
        })
      ).toBeNull();

      // 5. Scene-dimming guards:
      // 5a. Single-copy target in dimmed scene -> null
      expect(
        resolveNavigableSnippetTarget({
          targetNodeId: 'scene-3::earth-crisis-us',
          visibleNodes: baseNodes,
          activeFilters: allFilters,
          seedArtists: ['Radiohead', 'Madball'],
          dimmedSceneIdsSet: new Set(['scene-3']),
          dimmedDuplicateNodeIdsSet: dimmedDupSet,
        })
      ).toBeNull();

      // 5b. Anchor scene dimmed AND Bridge duplicate dimmed -> null
      expect(
        resolveNavigableSnippetTarget({
          targetNodeId: 'scene-2::madball-us',
          visibleNodes: baseNodes,
          activeFilters: allFilters,
          seedArtists: ['Radiohead', 'Madball'],
          dimmedSceneIdsSet: new Set(['scene-3']),
          dimmedDuplicateNodeIdsSet: dimmedDupSet,
        })
      ).toBeNull();

      // 5c. Direct scene dimmed, un-dimmed bright twin exists in active scene -> resolves to bright twin
      expect(
        resolveNavigableSnippetTarget({
          targetNodeId: 'scene-3::madball-us',
          visibleNodes: baseNodes,
          activeFilters: allFilters,
          seedArtists: ['Radiohead', 'Madball'],
          dimmedSceneIdsSet: new Set(['scene-3']),
          dimmedDuplicateNodeIdsSet: new Set(),
          activeSceneId: 'scene-2',
        })?.id
      ).toBe('scene-2::madball-us');
    });

    it('renders clickable yellow Radiohead & Madball links on Bridge Scene Cave In / Deftones tooltips and navigates to canonical primary nodes without layout churn', async () => {
      const bridgeNodes: ZceneNode[] = [
        { id: 'scene-1::radiohead-gb', canonicalId: 'radiohead-gb', sceneId: 'scene-1', sceneIndex: 0, label: 'Radiohead', type: 'artist', group: 1, isSceneSeed: true, narrativeSnippet: 'Radiohead reshaped modern art rock.', x: 1000, y: 1000, fx: 1000, fy: 1000 },
        { id: 'scene-2::radiohead-gb', canonicalId: 'radiohead-gb', sceneId: 'scene-2', sceneIndex: 1, label: 'Radiohead', type: 'artist', group: 1, isSceneSeed: true, narrativeSnippet: 'Bridge copy of Radiohead.', x: 2050, y: 950, fx: 2050, fy: 950 },
        { id: 'scene-2::madball-us', canonicalId: 'madball-us', sceneId: 'scene-2', sceneIndex: 1, label: 'Madball', type: 'artist', group: 1, isSceneSeed: true, narrativeSnippet: 'Bridge copy of Madball.', x: 2050, y: 1080, fx: 2050, fy: 1080 },
        { id: 'scene-2::cave-in-us', canonicalId: 'cave-in-us', sceneId: 'scene-2', sceneIndex: 1, label: 'Cave In', type: 'artist', group: 2, isSceneSeed: false, narrativeSnippet: 'Cave In mutated metallic hardcore into space rock.', x: 2120, y: 1010, fx: 2120, fy: 1010 },
        { id: 'scene-2::deftones-us', canonicalId: 'deftones-us', sceneId: 'scene-2', sceneIndex: 1, label: 'Deftones', type: 'artist', group: 2, isSceneSeed: false, narrativeSnippet: 'Deftones fused alt-metal with shoegaze.', x: 1980, y: 1010, fx: 1980, fy: 1010 },
        { id: 'scene-2::quicksand-us', canonicalId: 'quicksand-us', sceneId: 'scene-2', sceneIndex: 1, label: 'Quicksand', type: 'artist', group: 2, isSceneSeed: false, narrativeSnippet: 'Quicksand bridged post-hardcore grooves.', x: 1950, y: 1090, fx: 1950, fy: 1090 },
        { id: 'scene-3::madball-us', canonicalId: 'madball-us', sceneId: 'scene-3', sceneIndex: 2, label: 'Madball', type: 'artist', group: 1, isSceneSeed: true, narrativeSnippet: 'Madball anchored NYHC.', x: 3100, y: 1000, fx: 3100, fy: 1000 },
        { id: 'scene-3::earth-crisis-us', canonicalId: 'earth-crisis-us', sceneId: 'scene-3', sceneIndex: 2, label: 'Earth Crisis', type: 'artist', group: 2, isSceneSeed: false, narrativeSnippet: 'Earth Crisis pioneered metallic vegan hardcore.', x: 3180, y: 1080, fx: 3180, fy: 1080 },
      ];
      const bridgeLinks: GraphData['links'] = [
        { source: 'scene-2::cave-in-us', target: 'scene-2::radiohead-gb', value: 1, weight: 0.8, forwardContext: 'drew heavy progressive inspiration from', inverseContext: 'inspired progressive space-rock shifts in' },
        { source: 'scene-2::cave-in-us', target: 'scene-2::madball-us', value: 1, weight: 0.85, forwardContext: 'emerged from the aggressive heavy hardcore underground alongside', inverseContext: 'shared heavy underground roots with' },
        { source: 'scene-2::cave-in-us', target: 'scene-3::earth-crisis-us', value: 2, weight: 0.75, isCrossSceneBridge: true, bridgeType: 'sonic_lineage', forwardContext: 'drew formative underground metallic hardcore influence from', inverseContext: 'shaped metallic hardcore pioneers including' },
        { source: 'scene-2::deftones-us', target: 'scene-2::radiohead-gb', value: 1, weight: 0.8, forwardContext: 'constantly cited the sonic experimentation and moody textures of', inverseContext: 'influenced experimental textures in' },
        { source: 'scene-2::deftones-us', target: 'scene-2::quicksand-us', value: 1, weight: 0.82, forwardContext: 'toured extensively with the influential post-hardcore pioneers', inverseContext: 'toured extensively with' },
      ];
      const bridgeScenes: ProjectScene[] = [
        { sceneId: 'scene-1', sceneIndex: 0, title: 'Radiohead', customName: 'Alternative Rock', seedArtists: 'Radiohead', seedIds: ['radiohead-gb'], discoveryFilters: {}, graphData: { nodes: [bridgeNodes[0]], links: [] }, synthesisRationale: 'Alt rock.', centerOffset: { x: 1000, y: 1000 }, status: 'ready', updatedAt: 1 },
        { sceneId: 'scene-2', sceneIndex: 1, title: 'Radiohead + Madball', customName: 'Bridge Scene', generationType: 'bridge', seedArtists: 'Radiohead::Madball', seedIds: ['radiohead-gb', 'madball-us'], discoveryFilters: {}, graphData: { nodes: bridgeNodes.slice(1, 6), links: bridgeLinks.slice(0, 2) }, synthesisRationale: 'Bridge.', centerOffset: { x: 2050, y: 1000 }, status: 'ready', updatedAt: 1 },
        { sceneId: 'scene-3', sceneIndex: 2, title: 'Madball', customName: 'Hardcore Punk', seedArtists: 'Madball', seedIds: ['madball-us'], discoveryFilters: {}, graphData: { nodes: bridgeNodes.slice(6), links: [] }, synthesisRationale: 'NYHC.', centerOffset: { x: 3100, y: 1000 }, status: 'ready', updatedAt: 1 },
      ];
      const bridgeGraph: GraphData = { nodes: bridgeNodes, links: bridgeLinks };

      // A. Desktop verification
      const onNodeClickDesktop = vi.fn();
      const onCoordinatesSettledDesktop = vi.fn();
      const { container: desktopContainer, rerender: rerenderDesktop, unmount: unmountDesktop } = render(
        <MusicGraph
          data={bridgeGraph}
          libraryArtists={[]}
          seedArtists={['Radiohead', 'Madball']}
          onNodeClick={onNodeClickDesktop}
          selectedNode={null}
          isSmallScreen={false}
          activeFilters={allFilters}
          searchQuery=""
          setSearchQuery={vi.fn()}
          toggleFilter={vi.fn()}
          legendConfig={baseLegend}
          legendOrder={[...legendOrder]}
          scenes={bridgeScenes}
          activeSceneId="scene-2"
          dimmedDuplicateSceneIds={['scene-2']}
          onCoordinatesSettled={onCoordinatesSettledDesktop}
        />
      );

      let caveInEl: Element | undefined;
      await waitFor(() => {
        caveInEl = Array.from(desktopContainer.querySelectorAll('g.node-element')).find((el) =>
          el.textContent?.includes('Cave In')
        );
        expect(caveInEl).toBeTruthy();
      });

      // Pin Cave In -> Radiohead, Madball, and Earth Crisis are all clickable; dimmed duplicates resolve to canonical primaries
      fireEvent.click(caveInEl!);
      const caveInTip = await screen.findByTestId('musicgraph-desktop-hover-tooltip');
      const radioheadLink = within(caveInTip).getByTestId('snippet-connection-link-scene-2::radiohead-gb');
      const madballLink = within(caveInTip).getByTestId('snippet-connection-link-scene-2::madball-us');
      expect(radioheadLink).toHaveAttribute('data-resolved-target-id', 'scene-1::radiohead-gb');
      expect(madballLink).toHaveAttribute('data-resolved-target-id', 'scene-3::madball-us');
      expect(within(caveInTip).getByTestId('snippet-connection-link-scene-3::earth-crisis-us')).toBeInTheDocument();

      // Click Radiohead -> navigates to Scene 1 primary Radiohead node without mutating layout
      fireEvent.click(radioheadLink);
      expect(onNodeClickDesktop).toHaveBeenCalledWith(expect.objectContaining({ id: 'scene-1::radiohead-gb' }));
      expect(onCoordinatesSettledDesktop).not.toHaveBeenCalled();
      await waitFor(() => {
        expect(screen.getByTestId('musicgraph-desktop-hover-tooltip').textContent).toContain('Radiohead reshaped modern art rock.');
      });

      // Re-pin Cave In and click Madball -> navigates to Scene 3 primary Madball node
      fireEvent.click(caveInEl!);
      const caveInTip2 = await screen.findByTestId('musicgraph-desktop-hover-tooltip');
      const madballLink2 = within(caveInTip2).getByTestId('snippet-connection-link-scene-2::madball-us');
      fireEvent.click(madballLink2);
      expect(onNodeClickDesktop).toHaveBeenCalledWith(expect.objectContaining({ id: 'scene-3::madball-us' }));
      await waitFor(() => {
        expect(screen.getByTestId('musicgraph-desktop-hover-tooltip').textContent).toContain('Madball anchored NYHC.');
      });

      // Re-pin Cave In, then test dimmedSceneIds=['scene-1'] -> sole-bright-copy guard keeps Radiohead bright in Bridge Scene (resolves to scene-2::radiohead-gb),
      // while dimmedSceneIds=['scene-3'] suppresses single-copy Earth Crisis (static) and keeps Madball bright in Bridge Scene (resolves to scene-2::madball-us)
      fireEvent.click(caveInEl!);
      await screen.findByTestId('musicgraph-desktop-hover-tooltip');
      rerenderDesktop(
        <MusicGraph
          data={bridgeGraph}
          libraryArtists={[]}
          seedArtists={['Radiohead', 'Madball']}
          onNodeClick={onNodeClickDesktop}
          selectedNode={null}
          isSmallScreen={false}
          activeFilters={allFilters}
          searchQuery=""
          setSearchQuery={vi.fn()}
          toggleFilter={vi.fn()}
          legendConfig={baseLegend}
          legendOrder={[...legendOrder]}
          scenes={bridgeScenes}
          activeSceneId="scene-2"
          dimmedSceneIds={['scene-1']}
          dimmedDuplicateSceneIds={['scene-2']}
          onCoordinatesSettled={onCoordinatesSettledDesktop}
        />
      );
      await waitFor(() => {
        const tip = screen.getByTestId('musicgraph-desktop-hover-tooltip');
        expect(within(tip).getByTestId('snippet-connection-link-scene-2::radiohead-gb')).toHaveAttribute(
          'data-resolved-target-id',
          'scene-2::radiohead-gb'
        );
        expect(within(tip).getByTestId('snippet-connection-link-scene-2::madball-us')).toHaveAttribute(
          'data-resolved-target-id',
          'scene-3::madball-us'
        );
      });

      rerenderDesktop(
        <MusicGraph
          data={bridgeGraph}
          libraryArtists={[]}
          seedArtists={['Radiohead', 'Madball']}
          onNodeClick={onNodeClickDesktop}
          selectedNode={null}
          isSmallScreen={false}
          activeFilters={allFilters}
          searchQuery=""
          setSearchQuery={vi.fn()}
          toggleFilter={vi.fn()}
          legendConfig={baseLegend}
          legendOrder={[...legendOrder]}
          scenes={bridgeScenes}
          activeSceneId="scene-2"
          dimmedSceneIds={['scene-3']}
          dimmedDuplicateSceneIds={['scene-2']}
          onCoordinatesSettled={onCoordinatesSettledDesktop}
        />
      );
      await waitFor(() => {
        const tip = screen.getByTestId('musicgraph-desktop-hover-tooltip');
        expect(within(tip).queryByTestId('snippet-connection-link-scene-3::earth-crisis-us')).toBeNull();
        expect(within(tip).getByTestId('snippet-connection-link-scene-2::madball-us')).toHaveAttribute(
          'data-resolved-target-id',
          'scene-2::madball-us'
        );
      });

      // Legend filter guard: seed: false -> both Radiohead & Madball become static, non-seed Earth Crisis stays clickable
      rerenderDesktop(
        <MusicGraph
          data={bridgeGraph}
          libraryArtists={[]}
          seedArtists={['Radiohead', 'Madball']}
          onNodeClick={onNodeClickDesktop}
          selectedNode={null}
          isSmallScreen={false}
          activeFilters={{ ...allFilters, seed: false }}
          searchQuery=""
          setSearchQuery={vi.fn()}
          toggleFilter={vi.fn()}
          legendConfig={baseLegend}
          legendOrder={[...legendOrder]}
          scenes={bridgeScenes}
          activeSceneId="scene-2"
          dimmedDuplicateSceneIds={['scene-2']}
          onCoordinatesSettled={onCoordinatesSettledDesktop}
        />
      );
      await waitFor(() => {
        const tip = screen.getByTestId('musicgraph-desktop-hover-tooltip');
        expect(within(tip).queryByTestId('snippet-connection-link-scene-2::radiohead-gb')).toBeNull();
        expect(within(tip).queryByTestId('snippet-connection-link-scene-2::madball-us')).toBeNull();
        expect(within(tip).getByTestId('snippet-connection-link-scene-3::earth-crisis-us')).toBeInTheDocument();
      });
      unmountDesktop();

      // B. Mobile verification
      const onNodeClickMobile = vi.fn();
      const onCoordinatesSettledMobile = vi.fn();
      const { container: mobileContainer, unmount: unmountMobile } = render(
        <MusicGraph
          data={bridgeGraph}
          libraryArtists={[]}
          seedArtists={['Radiohead', 'Madball']}
          onNodeClick={onNodeClickMobile}
          selectedNode={null}
          isSmallScreen={true}
          activeFilters={allFilters}
          searchQuery=""
          setSearchQuery={vi.fn()}
          toggleFilter={vi.fn()}
          legendConfig={baseLegend}
          legendOrder={[...legendOrder]}
          scenes={bridgeScenes}
          activeSceneId="scene-2"
          dimmedDuplicateSceneIds={['scene-2']}
          onCoordinatesSettled={onCoordinatesSettledMobile}
        />
      );

      let caveInMobileEl: Element | undefined;
      await waitFor(() => {
        caveInMobileEl = Array.from(mobileContainer.querySelectorAll('g.node-element')).find((el) =>
          el.textContent?.includes('Cave In')
        );
        expect(caveInMobileEl).toBeTruthy();
      });

      fireEvent.click(caveInMobileEl!);
      const mobileBanner = await screen.findByTestId('musicgraph-mobile-banner');
      const mobileRadioheadLink = within(mobileBanner).getByTestId('snippet-connection-link-scene-2::radiohead-gb');
      expect(mobileRadioheadLink).toHaveAttribute('data-resolved-target-id', 'scene-1::radiohead-gb');
      expect(within(mobileBanner).getByTestId('snippet-connection-link-scene-2::madball-us')).toHaveAttribute('data-resolved-target-id', 'scene-3::madball-us');

      fireEvent.click(mobileRadioheadLink);
      await waitFor(() => {
        const updatedBanner = screen.getByTestId('musicgraph-mobile-banner');
        expect(updatedBanner.textContent).toContain('Radiohead reshaped modern art rock.');
      });
      expect(onNodeClickMobile).not.toHaveBeenCalled();
      expect(onCoordinatesSettledMobile).not.toHaveBeenCalled();
      unmountMobile();
    });
  });

  // ── Part 11: Polish Audit (Snippet Highlighting, Gravity Explainer, Help #gravity & Slimline Mobile Markers) ──
  describe('Part 11: Snippet Subject Highlighting, Deep Cuts Gravity Explainer, Help #gravity & Mobile Markers Hit Ergonomics', () => {
    it('highlights only the first valid case-aware boundary-safe occurrence of the subject name', () => {
      // Common English word band ("Breakdown"): highlights capitalized subject, skips lowercase descriptive word
      const breakdownSegments = splitSnippetSubjectHighlight(
        'Breakdown forged the heavy chugging that later became the standard metalcore breakdown.',
        'Breakdown'
      );
      expect(breakdownSegments.filter((s) => s.isMatch).map((s) => s.text)).toEqual(['Breakdown']);
      expect(breakdownSegments.map((s) => s.text).join('')).toBe(
        'Breakdown forged the heavy chugging that later became the standard metalcore breakdown.'
      );

      // Lowercase-only usage with no proper-noun mention highlights nothing
      const lowercaseOnly = splitSnippetSubjectHighlight(
        'Forged the heavy chugging that later became the standard metalcore breakdown.',
        'Breakdown'
      );
      expect(lowercaseOnly.filter((s) => s.isMatch)).toHaveLength(0);

      // Stylized all-caps, mixed-case, and punctuation-ending names highlight reliably
      for (const [sentence, target, expected] of [
        ['KETTAMA channels raw Belfast club energy alongside Kettama edits.', 'KETTAMA', 'KETTAMA'],
        ['Kettama channels raw Belfast club energy.', 'KETTAMA', 'Kettama'],
        ['BICEP forged euphoric breakbeats.', 'BICEP', 'BICEP'],
        ['R.E.M. defined American college rock.', 'R.E.M.', 'R.E.M.'],
        ["X CLUB.'s warehouse techno rattles rooms.", 'X CLUB.', 'X CLUB.'],
        ['Skin on Skin pairs gritty drums with warehouse bass.', 'Skin On Skin', 'Skin on Skin'],
        ['deadmau5 pioneered progressive electro house.', 'deadmau5', 'deadmau5'],
      ] as const) {
        const segs = splitSnippetSubjectHighlight(sentence, target);
        expect(segs.filter((s) => s.isMatch).map((s) => s.text)).toEqual([expected]);
      }

      // Short word band ("Low") never matches inside unrelated words ("following", "slows")
      const shortWord = splitSnippetSubjectHighlight(
        'The following track slows down the tempo.',
        'Low'
      );
      expect(shortWord.filter((s) => s.isMatch)).toHaveLength(0);
    });

    it('renders portaled Deep Cuts Gravity InfoTooltip with exact 43-word zero-em-dash copy and omits it in Zine View', () => {
      const rootNode: ZceneNode = {
        id: 'scene-1::radiohead-gb',
        canonicalId: 'radiohead-gb',
        label: 'Radiohead',
        type: 'artist',
        group: 1,
        sceneId: 'scene-1',
        sceneIndex: 0,
        isSeed: true,
        isSceneSeed: true,
      };
      const peerNode: ZceneNode = {
        id: 'scene-1::modeselektor-de',
        canonicalId: 'modeselektor-de',
        label: 'Modeselektor',
        type: 'artist',
        group: 2,
        sceneId: 'scene-1',
        sceneIndex: 0,
      };
      const graphData: GraphData = {
        nodes: [rootNode, peerNode],
        links: [{ source: rootNode.id, target: peerNode.id, value: 1, weight: 0.72, sceneId: 'scene-1' }],
      };
      const detailsCache = new Map<string, NodeDetails>([
        [
          'radiohead-gb',
          {
            summary: 'Oxford art rock.',
            links: [],
            sonicDna: { aggression: 4, atmosphere: 9, melody: 8, experimentation: 9, electronic: 7, drive: 6 },
            details: { artist: 'Radiohead', genre: 'Alternative Rock', origin: 'Oxford, UK', founded: '1985' },
          },
        ],
        [
          'modeselektor-de',
          {
            summary: 'Berlin electronic duo.',
            links: [],
            sonicDna: { aggression: 6, atmosphere: 8, melody: 6, experimentation: 8, electronic: 10, drive: 8 },
            details: { artist: 'Modeselektor', genre: 'Electronic', origin: 'Berlin, Germany', founded: '1996' },
          },
        ],
      ]);

      // 1. Deep Cuts mode (showInfoTooltip=true): renders 14px trigger, opens portaled tooltip on hover/click, closes on Escape
      const { unmount } = render(
        <GravityReadout
          artistNode={peerNode}
          artistDetails={detailsCache.get('modeselektor-de')!}
          graphData={graphData}
          detailsCache={detailsCache}
          seedArtists={['Radiohead']}
          activeSceneId="scene-1"
          showInfoTooltip={true}
        />
      );

      const trigger = screen.getByTestId('gravity-info-tooltip-trigger');
      expect(trigger).toBeInTheDocument();
      expect(trigger.innerHTML).toContain('!text-[14px]');

      fireEvent.click(trigger);
      const panel = screen.getByTestId('gravity-info-tooltip-panel');
      expect(panel.parentElement).toBe(document.body);
      expect(panel).toHaveTextContent(
        'Lineage: How closely their histories connect on the map (e.g. shared members, tours, or direct influence).'
      );
      expect(panel).toHaveTextContent(
        'Sound: How alike their music actually feels across energy, mood, melody, and instrumentation, even across different genres.'
      );
      expect(panel.textContent).not.toContain('Gravity:');
      expect(panel.textContent).not.toContain('\u2014');
      expect(panel.textContent).not.toContain('shared labels');

      fireEvent.keyDown(document, { key: 'Escape' });
      expect(screen.queryByTestId('gravity-info-tooltip-panel')).toBeNull();
      unmount();

      // 2. Zine View mode (showInfoTooltip omitted/false): strictly omitted so it never repeats across Zine cards
      render(
        <GravityReadout
          artistNode={peerNode}
          artistDetails={detailsCache.get('modeselektor-de')!}
          graphData={graphData}
          detailsCache={detailsCache}
          seedArtists={['Radiohead']}
          activeSceneId="scene-1"
          showInfoTooltip={false}
        />
      );
      expect(screen.queryByTestId('gravity-info-tooltip-trigger')).toBeNull();
    });

    it('renders HelpPage #gravity section with all Lineage & Sound tiers and Bridge Scene copy', () => {
      const { container } = render(
        <HelpPage
          onNavigate={vi.fn()}
          isActive={true}
          user={null}
          onLogoClick={vi.fn()}
          isSmallScreen={false}
          stackCount={0}
          isStackNew={false}
          onOpenStack={vi.fn()}
          onLogout={vi.fn()}
          onDeleteAccount={vi.fn()}
          isProfileOpen={false}
          setIsProfileOpen={vi.fn()}
          isDeleteAccountModalOpen={false}
          setIsDeleteAccountModalOpen={vi.fn()}
          isMenuOpen={false}
          setIsMenuOpen={vi.fn()}
        />
      );

      const gravitySection = container.querySelector('#gravity') as HTMLElement;
      expect(gravitySection).not.toBeNull();
      for (const tier of [
        'Inner Circle',
        'Close Peer',
        'Scene Peer',
        'Outer Orbit',
        'Far Edge',
        'Unlinked',
        'Sonic Twin',
        'Close DNA',
        'Shared Pulse',
        'Distant Echo',
        'Sonic Contrast',
      ]) {
        expect(gravitySection).toHaveTextContent(tier);
      }
      expect(gravitySection).toHaveTextContent('When Lineage and Sound Contrast');
      expect(gravitySection).toHaveTextContent('Bridge Scene');
      expect(gravitySection.textContent).not.toContain('\u2014');
      expect(container.textContent).toContain('Add Bridge Scene');
      expect(container.textContent).not.toContain('Add Crossover');
    });

    it('keeps mobile Markers tap-to-expand ergonomic with slimline h-1.5 bars and py-1.5 -my-1.5 hit padding', () => {
      const artistNode: ZceneNode = {
        id: 'title-fight-us',
        canonicalId: 'title-fight-us',
        label: 'Title Fight',
        type: 'artist',
        group: 1,
      };
      const details: NodeDetails = {
        summary: 'Kingston post-hardcore band.',
        links: [],
        details: {
          artist: 'Title Fight',
          genre: 'Post-Hardcore',
          style: 'Melodic',
          origin: 'Kingston, USA',
          founded: '2003',
        },
        sonicDna: { aggression: 7, atmosphere: 7, melody: 8, experimentation: 5, electronic: 1, drive: 8 },
      };

      const { container } = render(
        <NodeDetailsCard
          node={artistNode}
          details={details}
          isLoading={false}
          isGlobalLoading={false}
          graphData={{ nodes: [artistNode], links: [] }}
          libraryArtists={[]}
          seedArtists={[]}
          onAddArtist={vi.fn()}
          isSmallScreen={true}
          onTogglePin={vi.fn()}
          isPinned={false}
          onNodeClick={vi.fn()}
          onNavigate={vi.fn()}
          chatHistory={[]}
          onSendMessage={vi.fn()}
          isChatLoading={false}
          chatMode="instant"
          onChatModeChange={vi.fn()}
          liveMessageCount={0}
          onAddToStack={vi.fn()}
          userTaste={[
            {
              id: 'm-mobile',
              name: 'US Melodic',
              color: 'purple',
              isActive: true,
              favoriteLabel: '',
              favoriteGenre: 'Post-Hardcore',
              favoriteStyle: 'Melodic',
              favoriteOrigin: 'United States',
              eraMin: 2000,
              eraMax: 2010,
            },
          ]}
        />
      );

      expect(screen.queryByTestId('markers-meter-section')).toBeNull();
      const genreLoop = screen.getByTestId('metadata-loop-genre');
      expect(genreLoop).toHaveAttribute('data-marker-interactive', 'true');
      fireEvent.click(genreLoop);
      const popover = screen.getByTestId('marker-ink-popover');
      expect(popover).toBeInTheDocument();
      expect(within(popover).getByText('US Melodic')).toBeInTheDocument();
    });
  });

  // ── Part 11: Connections Camera Framing (+1 Notch Initial/Focus vs 1.0x Fit to View) ──
  describe('Part 11: Connections Camera Framing (+1 Notch Initial/Focus vs 1.0x Fit to View)', () => {
    it('locks zoom step, focus multiplier, vertical cap, and maxScale constants', () => {
      expect(ZOOM_IN_STEP_MULTIPLIER).toBe(1.5);
      expect(ZOOM_OUT_STEP_MULTIPLIER).toBe(0.75);
      expect(SCENE_FOCUS_ZOOM_MULTIPLIER_DESKTOP).toBe(1.25);
      expect(SCENE_FOCUS_ZOOM_MULTIPLIER_MOBILE).toBe(2.25);
      expect(SCENE_FOCUS_MOBILE_VERTICAL_CAP).toBe(1.25);
      expect(SCENE_FOCUS_MAX_SCALE_DESKTOP).toBe(1.05);
      expect(SCENE_FOCUS_MAX_SCALE_MOBILE).toBe(0.82);
    });

    it('frames Desktop Wide (-12px X / +30px Y offset clearing 74px legend bar and 60px right rail) at 1.25x (max 1.05) in focus mode and 1.0x in fit mode', () => {
      const sceneBox = { minX: 590, maxX: 1410, minY: 610, maxY: 1390 }; // 820 x 780 scene centered at (1000, 1000)
      const cx = (sceneBox.minX + sceneBox.maxX) / 2;
      const cy = (sceneBox.minY + sceneBox.maxY) / 2;

      for (const viewport of [
        { viewportWidth: 744, viewportHeight: 760 },
        { viewportWidth: 750, viewportHeight: 600 },
        { viewportWidth: 920, viewportHeight: 760 },
      ]) {
        const fit = computeCameraFraming({
          ...viewport,
          ...sceneBox,
          isSmallScreen: false,
          isCompactMode: false,
          mode: 'fit',
        });
        const focus = computeCameraFraming({
          ...viewport,
          ...sceneBox,
          isSmallScreen: false,
          isCompactMode: false,
          mode: 'focus',
        });

        expect(focus.k).toBeGreaterThan(fit.k);
        expect(focus.k).toBeCloseTo(
          Math.min(fit.k * SCENE_FOCUS_ZOOM_MULTIPLIER_DESKTOP, SCENE_FOCUS_MAX_SCALE_DESKTOP),
          5
        );
        expect(fit.tx + cx * fit.k).toBeCloseTo(viewport.viewportWidth / 2 - 12, 5);
        expect(fit.ty + cy * fit.k).toBeCloseTo(viewport.viewportHeight / 2 + 30, 5);
        expect(focus.tx + cx * focus.k).toBeCloseTo(viewport.viewportWidth / 2 - 12, 5);
        expect(focus.ty + cy * focus.k).toBeCloseTo(viewport.viewportHeight / 2 + 30, 5);
      }
    });

    it('centers Desktop Compact with -12px X clearance for right rail and symmetric Y when top legend bar is collapsed', () => {
      const sceneBox = { minX: 590, maxX: 1410, minY: 610, maxY: 1390 };
      const cx = (sceneBox.minX + sceneBox.maxX) / 2;
      const cy = (sceneBox.minY + sceneBox.maxY) / 2;

      const focus = computeCameraFraming({
        viewportWidth: 560,
        viewportHeight: 600,
        ...sceneBox,
        isSmallScreen: false,
        isCompactMode: true,
        mode: 'focus',
      });
      const fit = computeCameraFraming({
        viewportWidth: 560,
        viewportHeight: 600,
        ...sceneBox,
        isSmallScreen: false,
        isCompactMode: true,
        mode: 'fit',
      });

      expect(focus.k).toBeGreaterThan(fit.k);
      expect(focus.tx + cx * focus.k).toBeCloseTo(560 / 2 - 12, 5);
      expect(fit.tx + cx * fit.k).toBeCloseTo(560 / 2 - 12, 5);
      expect(focus.ty + cy * focus.k).toBeCloseTo(600 / 2, 5);
      expect(fit.ty + cy * fit.k).toBeCloseTo(600 / 2, 5);
    });

    it('frames Mobile portrait (375x603 and 390x788) at 2.25x (max 0.82) with -16px X / -28px Y offset, root-artist centering, and scaleY * 1.25 vertical safety cap', () => {
      const sceneBox = { minX: 590, maxX: 1410, minY: 610, maxY: 1390 }; // 820 x 780
      const cx = (sceneBox.minX + sceneBox.maxX) / 2;
      const cy = (sceneBox.minY + sceneBox.maxY) / 2;

      const seFocus = computeCameraFraming({
        viewportWidth: 375,
        viewportHeight: 603,
        ...sceneBox,
        isSmallScreen: true,
        isCompactMode: true,
        mode: 'focus',
      });
      // availableWidth = 375 - 28 - 60 = 287 -> scaleX * 2.25 = 0.7875; scaleY * 1.25 = (491 / 780) * 1.25 = 0.78686 caps k
      const expectedSeK = Math.min(
        (287 / 820) * SCENE_FOCUS_ZOOM_MULTIPLIER_MOBILE,
        (491 / 780) * SCENE_FOCUS_MOBILE_VERTICAL_CAP
      );
      expect(seFocus.k).toBeCloseTo(expectedSeK, 4);
      expect(seFocus.tx + cx * seFocus.k).toBeCloseTo(375 / 2 - 16, 5);
      expect(seFocus.ty + cy * seFocus.k).toBeCloseTo(603 / 2 - 28, 5);

      const modernFocus = computeCameraFraming({
        viewportWidth: 390,
        viewportHeight: 788,
        ...sceneBox,
        isSmallScreen: true,
        isCompactMode: true,
        mode: 'focus',
      });
      // availableWidth = 390 - 88 = 302 -> (302 / 820) * 2.25 = 0.8286 -> clamped to 0.82
      expect(modernFocus.k).toBe(SCENE_FOCUS_MAX_SCALE_MOBILE);
      expect(modernFocus.tx + cx * modernFocus.k).toBeCloseTo(390 / 2 - 16, 5);
      expect(modernFocus.ty + cy * modernFocus.k).toBeCloseTo(788 / 2 - 28, 5);

      // Root-artist focusCenterX/focusCenterY centers mobile focus directly in safe HUD band around the active root
      const rootFocused = computeCameraFraming({
        viewportWidth: 375,
        viewportHeight: 603,
        ...sceneBox,
        isSmallScreen: true,
        isCompactMode: true,
        mode: 'focus',
        focusCenterX: 920,
        focusCenterY: 1080,
      });
      expect(rootFocused.tx + 920 * rootFocused.k).toBeCloseTo(375 / 2 - 16, 5);
      expect(rootFocused.ty + 1080 * rootFocused.k).toBeCloseTo(603 / 2 - 28, 5);

      // Fit mode ignores focusCenterX/focusCenterY and stays centered on full bounding box
      const fitIgnoredFocusCenter = computeCameraFraming({
        viewportWidth: 375,
        viewportHeight: 603,
        ...sceneBox,
        isSmallScreen: true,
        isCompactMode: true,
        mode: 'fit',
        focusCenterX: 920,
        focusCenterY: 1080,
      });
      expect(fitIgnoredFocusCenter.tx + 1000 * fitIgnoredFocusCenter.k).toBeCloseTo(375 / 2 - 16, 5);
      expect(fitIgnoredFocusCenter.ty + 1000 * fitIgnoredFocusCenter.k).toBeCloseTo(603 / 2 - 28, 5);

      // Tall/narrow scene: scaleX * 2.25 would clip vertically, so scaleY * 1.25 caps k
      const tallBox = { minX: 850, maxX: 1150, minY: 500, maxY: 1500 }; // 300 x 1000
      const tallFocus = computeCameraFraming({
        viewportWidth: 375,
        viewportHeight: 603,
        ...tallBox,
        isSmallScreen: true,
        isCompactMode: true,
        mode: 'focus',
      });
      const availableHeight = 603 - 28 - 84; // 491
      const expectedScaleYCap = (availableHeight / 1000) * SCENE_FOCUS_MOBILE_VERTICAL_CAP;
      expect(tallFocus.k).toBeCloseTo(expectedScaleYCap, 5);
    });

    it('keeps Mobile Fit to View as true 1.0x overview clearing HUD rails on single-scene and 3-scene boards', () => {
      const singleBox = { minX: 590, maxX: 1410, minY: 610, maxY: 1390 }; // 820 x 780
      const singleFit = computeCameraFraming({
        viewportWidth: 375,
        viewportHeight: 603,
        ...singleBox,
        isSmallScreen: true,
        isCompactMode: true,
        mode: 'fit',
      });
      expect(singleFit.k).toBeCloseTo(287 / 820, 5);
      expect(singleFit.tx + singleBox.minX * singleFit.k).toBeGreaterThanOrEqual(27.9);
      expect(singleFit.tx + singleBox.maxX * singleFit.k).toBeLessThanOrEqual(375 - 59.9);
      expect(singleFit.ty + singleBox.minY * singleFit.k).toBeGreaterThanOrEqual(27.9);
      expect(singleFit.ty + singleBox.maxY * singleFit.k).toBeLessThanOrEqual(603 - 83.9);

      const threeSceneBox = { minX: 590, maxX: 3510, minY: 610, maxY: 1390 }; // 2920 x 780
      const threeFit = computeCameraFraming({
        viewportWidth: 375,
        viewportHeight: 603,
        ...threeSceneBox,
        isSmallScreen: true,
        isCompactMode: true,
        mode: 'fit',
      });
      expect(threeFit.k).toBeCloseTo(287 / 2920, 5);
      expect(threeFit.tx + threeSceneBox.minX * threeFit.k).toBeGreaterThanOrEqual(27.9);
      expect(threeFit.tx + threeSceneBox.maxX * threeFit.k).toBeLessThanOrEqual(375 - 59.9);
    });

    it('clamps sparse small clusters to focus (1.05 desktop / 0.82 mobile) and fit maxScale bounds', () => {
      const tinyBox = { minX: 980, maxX: 1020, minY: 980, maxY: 1020 };

      expect(
        computeCameraFraming({
          viewportWidth: 920,
          viewportHeight: 760,
          ...tinyBox,
          isSmallScreen: false,
          isCompactMode: false,
          mode: 'focus',
        }).k
      ).toBe(1.05);

      expect(
        computeCameraFraming({
          viewportWidth: 375,
          viewportHeight: 603,
          ...tinyBox,
          isSmallScreen: true,
          isCompactMode: true,
          mode: 'focus',
        }).k
      ).toBe(0.82);

      expect(
        computeCameraFraming({
          viewportWidth: 920,
          viewportHeight: 760,
          ...tinyBox,
          isSmallScreen: false,
          isCompactMode: false,
          mode: 'fit',
        }).k
      ).toBe(1);

      expect(
        computeCameraFraming({
          viewportWidth: 375,
          viewportHeight: 603,
          ...tinyBox,
          isSmallScreen: true,
          isCompactMode: true,
          mode: 'fit',
        }).k
      ).toBe(0.75);
    });

    it('keeps tight (400x400 / 442x440) and wide (820x780) visual-extent clusters legible and HUD-safe across Desktop (744x760) and iPhone SE (375x603)', () => {
      const buildBoxNodes = (width: number, height: number): ZceneNode[] => {
        const hw = width / 2;
        const hh = height / 2;
        return [
          { id: 'scene-1::spaced-gb', type: 'artist', label: 'Spaced', group: 1, isSeed: true, isSceneSeed: true, x: 1000, y: 1000 },
          { id: 'scene-1::left', type: 'artist', label: 'Global Communication', group: 2, x: 1000 - hw, y: 1000 },
          { id: 'scene-1::right', type: 'artist', label: 'Future Sound', group: 2, x: 1000 + hw, y: 1000 },
          { id: 'scene-1::top', type: 'genre', label: 'Ambient House', group: 3, x: 1000, y: 1000 - hh },
          { id: 'scene-1::bottom', type: 'label', label: 'Higher Intelligence', group: 4, x: 1000, y: 1000 + hh },
        ];
      };

      const tight400Bounds = computeNodesVisualBounds(buildBoxNodes(400, 400));
      const tight442Bounds = computeNodesVisualBounds(buildBoxNodes(442, 440));
      const wide820Bounds = computeNodesVisualBounds(buildBoxNodes(820, 780));
      expect(tight400Bounds.validCount).toBe(5);

      // Desktop 744x760: tight clusters cap at 1.05x and wide 820x780 lands in balanced reading zone
      const d400 = computeCameraFraming({ viewportWidth: 744, viewportHeight: 760, ...tight400Bounds, isSmallScreen: false, isCompactMode: false, mode: 'focus' });
      const d442 = computeCameraFraming({ viewportWidth: 744, viewportHeight: 760, ...tight442Bounds, isSmallScreen: false, isCompactMode: false, mode: 'focus' });
      const d820 = computeCameraFraming({ viewportWidth: 744, viewportHeight: 760, ...wide820Bounds, isSmallScreen: false, isCompactMode: false, mode: 'focus' });

      expect(d400.k).toBe(1.05);
      expect(d442.k).toBe(1.05);
      expect(d820.k).toBeGreaterThanOrEqual(0.82);
      expect(d820.k).toBeLessThanOrEqual(1.05);

      // Tight 400x400 / 442x440 visual bounds remain completely clear of Desktop top legend (<74px) and right rail (>684px)
      for (const [cam, b] of [[d400, tight400Bounds], [d442, tight442Bounds]] as const) {
        expect(cam.ty + b.minY * cam.k).toBeGreaterThanOrEqual(74);
        expect(cam.tx + b.maxX * cam.k).toBeLessThanOrEqual(744 - 60);
      }

      // iPhone SE 375x603: tight clusters cap at 0.82x (down from 1.15x) with vertical visual bounds clear of bottom nav bar (<= 543px)
      const m400 = computeCameraFraming({ viewportWidth: 375, viewportHeight: 603, ...tight400Bounds, isSmallScreen: true, isCompactMode: true, mode: 'focus' });
      const m442 = computeCameraFraming({ viewportWidth: 375, viewportHeight: 603, ...tight442Bounds, isSmallScreen: true, isCompactMode: true, mode: 'focus' });
      const m820 = computeCameraFraming({ viewportWidth: 375, viewportHeight: 603, ...wide820Bounds, isSmallScreen: true, isCompactMode: true, mode: 'focus' });

      expect(m400.k).toBe(0.82);
      expect(m442.k).toBe(0.82);
      expect(m820.k).toBeGreaterThanOrEqual(0.68);
      expect(m820.k).toBeLessThanOrEqual(0.82);

      for (const [cam, b] of [[m400, tight400Bounds], [m442, tight442Bounds]] as const) {
        expect(cam.ty + b.minY * cam.k).toBeGreaterThanOrEqual(28);
        expect(cam.ty + b.maxY * cam.k).toBeLessThanOrEqual(603 - 60);
      }

      // Fit mode puts 100% of visual bounds inside HUD safe box on both Desktop and Mobile across tight and wide scenes
      for (const b of [tight400Bounds, tight442Bounds, wide820Bounds]) {
        const fitD = computeCameraFraming({ viewportWidth: 744, viewportHeight: 760, ...b, isSmallScreen: false, isCompactMode: false, mode: 'fit' });
        expect(fitD.tx + b.minX * fitD.k).toBeGreaterThanOrEqual(51.9);
        expect(fitD.tx + b.maxX * fitD.k).toBeLessThanOrEqual(744 - 75.9);
        expect(fitD.ty + b.minY * fitD.k).toBeGreaterThanOrEqual(91.9);
        expect(fitD.ty + b.maxY * fitD.k).toBeLessThanOrEqual(760 - 31.9);

        const fitM = computeCameraFraming({ viewportWidth: 375, viewportHeight: 603, ...b, isSmallScreen: true, isCompactMode: true, mode: 'fit' });
        expect(fitM.tx + b.minX * fitM.k).toBeGreaterThanOrEqual(27.9);
        expect(fitM.tx + b.maxX * fitM.k).toBeLessThanOrEqual(375 - 59.9);
        expect(fitM.ty + b.minY * fitM.k).toBeGreaterThanOrEqual(27.9);
        expect(fitM.ty + b.maxY * fitM.k).toBeLessThanOrEqual(603 - 83.9);
      }
    });

    it('seeds Markers Era window to centered ±5 years with pre-1965 safety and renders Era label + Reset in MyTasteDialog', () => {
      expect(computeDefaultMarkerEraWindow(1988, 1965, 2026)).toEqual({ eraMin: 1983, eraMax: 1993 });
      expect(computeDefaultMarkerEraWindow(2001, 1965, 2026)).toEqual({ eraMin: 1996, eraMax: 2006 });
      expect(computeDefaultMarkerEraWindow(1967, 1965, 2026)).toEqual({ eraMin: 1965, eraMax: 1972 });
      expect(computeDefaultMarkerEraWindow(2024, 1965, 2026)).toEqual({ eraMin: 2019, eraMax: 2026 });
      expect(computeDefaultMarkerEraWindow(1960, 1965, 2026)).toEqual({ eraMin: null, eraMax: null });
      expect(computeDefaultMarkerEraWindow(1944, 1965, 2026)).toEqual({ eraMin: null, eraMax: null });
      expect(computeDefaultMarkerEraWindow(null, 1965, 2026)).toEqual({ eraMin: null, eraMax: null });

      render(
        <MyTasteDialog
          isOpen={true}
          onClose={vi.fn()}
          taste={[
            {
              id: 'mb-1',
              name: 'Madball',
              color: 'purple',
              isActive: true,
              favoriteLabel: 'Roadrunner',
              favoriteGenre: 'Hardcore',
              style: 'Aggressive',
              favoriteOrigin: 'New York',
              eraMin: 1983,
              eraMax: 1993,
            },
          ]}
          onSave={vi.fn().mockResolvedValue(undefined)}
        />
      );
      expect(screen.getByText('Era')).toBeInTheDocument();
      expect(screen.queryByText('Founded Range')).not.toBeInTheDocument();
      expect(screen.getByLabelText('Minimum Era Year')).toHaveAttribute('min', '1965');
      expect(screen.getByLabelText('Maximum Era Year')).toHaveAttribute('max', String(STYLE_ERA_MAX));
      expect(screen.getByTitle(`Reset Era range to 1965 – ${STYLE_ERA_MAX}`)).toBeInTheDocument();
    });

    it('computes Legend-aware desktop safe camera band and keeps top cluster satellites clear below collapsed and expanded Legend bars', () => {
      // Mobile and compact modes stay raw geometric center (zero interference)
      const mobileBand = computeDesktopSafeCameraBand({
        viewportWidth: 390,
        viewportHeight: 800,
        isSmallScreen: true,
        isCompactMode: true,
        liveLegendBottomInCanvas: 150,
      });
      expect(mobileBand.isLegendActive).toBe(false);
      expect(mobileBand.centerX).toBe(195);
      expect(mobileBand.centerY).toBe(400);

      // Collapsed desktop Legend (~74px) vs expanded multi-scene Legend (~160px)
      const collapsedBand = computeDesktopSafeCameraBand({
        viewportWidth: 920,
        viewportHeight: 760,
        isSmallScreen: false,
        isCompactMode: false,
        liveLegendBottomInCanvas: 74,
      });
      const expandedBand = computeDesktopSafeCameraBand({
        viewportWidth: 920,
        viewportHeight: 760,
        isSmallScreen: false,
        isCompactMode: false,
        liveLegendBottomInCanvas: 160,
      });
      expect(collapsedBand.isLegendActive).toBe(true);
      expect(collapsedBand.safeTop).toBe(94);
      expect(expandedBand.safeTop).toBe(180);
      expect(expandedBand.centerY).toBeGreaterThan(collapsedBand.centerY);
      expect(expandedBand.topPanThreshold).toBeGreaterThan(collapsedBand.topPanThreshold);

      // Option A: tall cluster with expanded Legend caps k vertically so top satellite clears paddingTop
      const tallBox = { minX: 650, maxX: 1350, minY: 500, maxY: 1500 }; // 700 x 1000
      const expandedFocus = computeCameraFraming({
        viewportWidth: 920,
        viewportHeight: 760,
        ...tallBox,
        isSmallScreen: false,
        isCompactMode: false,
        mode: 'focus',
        topObstructionHeight: 160,
      });
      expect(expandedFocus.ty + tallBox.minY * expandedFocus.k).toBeGreaterThanOrEqual(expandedBand.safeTop - 0.1);

      // Option A: tight cluster preserves full maxScale (1.05) and clears expanded Legend
      const tightBox = { minX: 800, maxX: 1200, minY: 800, maxY: 1200 }; // 400 x 400
      const tightFocus = computeCameraFraming({
        viewportWidth: 920,
        viewportHeight: 760,
        ...tightBox,
        isSmallScreen: false,
        isCompactMode: false,
        mode: 'focus',
        topObstructionHeight: 160,
      });
      expect(tightFocus.k).toBe(SCENE_FOCUS_MAX_SCALE_DESKTOP);
      expect(tightFocus.ty + tightBox.minY * tightFocus.k).toBeGreaterThanOrEqual(expandedBand.safeTop - 0.1);
    });

    it('unifies single-scene and multi-scene initial centering on focusSceneCluster, re-frames unpinned scenes post-settle, and keeps fitGraphToScreen unboosted', () => {
      const mgSrc = readRepoFile('components/MusicGraph.tsx');

      // Initial mount centering calls focusSceneCluster directly for all scene counts
      expect(mgSrc).toContain("const centered = focusSceneCluster(activeSceneId || 'scene-1', 0);");
      expect(mgSrc).toContain('if (centered && areArtistLabelNodesPinned(visibleNodes))');
      expect(mgSrc).toContain('userHasManuallyZoomedRef.current = true');

      // simulation.on('end') uses focusSceneClusterRef with activeSceneIdRef and zero delayed scaleBy(1.5) jump
      expect(mgSrc).toContain("return focusSceneClusterRef.current(activeSceneIdRef.current || 'scene-1', 0);");
      const simEndIdx = mgSrc.indexOf('const attemptInitialCentering = () => {');
      const simEndBlock = mgSrc.slice(simEndIdx, simEndIdx + 600);
      expect(simEndBlock).not.toContain('scaleBy, 1.5');
      expect(simEndBlock).not.toContain('detectedSceneCount');

      // Legacy 1.5x mobile distortion removed from fitGraphToScreen
      expect(mgSrc).not.toContain('window.innerWidth < 768');

      // focusSceneCluster includes legacy un-namespaced single-scene nodes
      expect(mgSrc).toContain(
        "if (targetIndex === 0 && !n.sceneId && n.sceneIndex === undefined && !String(n.id || '').includes('::')) return true;"
      );
    });

    it('smooths D3 density ramp, raises Tier-1 floor, damps high-degree springs, and keeps 21-link single-root scenes spacious yet inside +-480px stride territory', () => {
      // 1. Smooth single-root physics ramp across 24..40 nodes vs multi-root lock
      const makeDummyNodes = (count: number, seeds = 1): ZceneNode[] =>
        Array.from({ length: count }, (_, i) => ({
          id: `scene-1::n-${i}`,
          type: i < 14 ? 'artist' : 'genre',
          label: `Node ${i}`,
          group: i < 14 ? (i < seeds ? 1 : 2) : 3,
          isSeed: i < seeds,
          isSceneSeed: i < seeds,
        }));

      const p20 = computeScenePhysicsProfile(makeDummyNodes(20), ['n-0']);
      const p24 = computeScenePhysicsProfile(makeDummyNodes(24), ['n-0']);
      const p32 = computeScenePhysicsProfile(makeDummyNodes(32), ['n-0']);
      const p40 = computeScenePhysicsProfile(makeDummyNodes(40), ['n-0']);
      const pMulti = computeScenePhysicsProfile(makeDummyNodes(28, 2), ['n-0', 'n-1']);

      expect(p20.spacingMultiplier).toBeCloseTo(1.18, 5);
      expect(p20.globalGravityStrength).toBeCloseTo(0.03, 5);
      expect(p24.spacingMultiplier).toBeCloseTo(1.18, 5);
      expect(p32.spacingMultiplier).toBeCloseTo(1.28, 5);
      expect(p32.globalGravityStrength).toBeCloseTo(0.027, 5);
      expect(p40.spacingMultiplier).toBeCloseTo(1.38, 5);
      expect(p40.globalGravityStrength).toBeCloseTo(0.024, 5);
      expect(pMulti.spacingMultiplier).toBe(1.38);
      expect(pMulti.globalGravityStrength).toBe(0.024);
      expect(pMulti.seedStrength).toBe(0.12);
      expect(p20.seedStrength).toBe(0.4);

      // 2. Link distance, degree damping, and collision radius calibration
      expect(computeArtistLinkDistance(1.0, 1.0)).toBeCloseTo(136, 5);
      expect(computeArtistLinkDistance(0.92, 1.0)).toBeCloseTo(150.72, 5);
      expect(computeArtistLinkDistance(0.6, 1.0)).toBeCloseTo(209.6, 5);

      const sDeg1 = computeArtistLinkStrength(0.8, 1, 4);
      const sDeg4 = computeArtistLinkStrength(0.8, 4, 4);
      expect(sDeg1).toBeCloseTo(0.58, 5);
      expect(sDeg4).toBeLessThan(sDeg1);
      expect(sDeg4).toBeCloseTo(0.58 / Math.SQRT2, 5);

      expect(computeNodeCollisionRadius({ id: 'a', type: 'artist', label: 'A', group: 2 }, 'A', 0)).toBe(50);
      expect(computeNodeCollisionRadius({ id: 'g', type: 'genre', label: 'Ambient', group: 3 }, 'Ambient', 0)).toBeCloseTo(41, 5);

      // 3. Synthetic 21-link (0.60-0.92 weights) single-root D3 simulation around (1000, 1000)
      const artists: ZceneNode[] = Array.from({ length: 15 }, (_, i) => ({
        id: `scene-1::artist-${i}`,
        canonicalId: `artist-${i}`,
        sceneId: 'scene-1',
        sceneIndex: 0,
        type: 'artist',
        label: i === 0 ? 'Spaced' : `Ambient Peer ${i}`,
        group: i === 0 ? 1 : 2,
        isSeed: i === 0,
        isSceneSeed: i === 0,
        x: 1000 + (i === 0 ? 0 : Math.cos((i * 2 * Math.PI) / 14) * 140),
        y: 1000 + (i === 0 ? 0 : Math.sin((i * 2 * Math.PI) / 14) * 140),
      }));
      const petals: ZceneNode[] = Array.from({ length: 12 }, (_, i) => ({
        id: `scene-1::meta-${i}`,
        canonicalId: `meta-${i}`,
        sceneId: 'scene-1',
        sceneIndex: 0,
        type: i % 3 === 0 ? 'label' : i % 3 === 1 ? 'genre' : 'country',
        label: i % 3 === 0 ? `Warp Records ${i}` : i % 3 === 1 ? 'Ambient Techno' : 'United Kingdom',
        group: i % 3 === 0 ? 4 : i % 3 === 1 ? 3 : 6,
        x: 1000 + Math.cos((i * 2 * Math.PI) / 12) * 210,
        y: 1000 + Math.sin((i * 2 * Math.PI) / 12) * 210,
      }));
      const simNodes: ZceneNode[] = [...artists, ...petals];

      // 21 high-weight (0.60-0.92) artist-to-artist links forming triangulated chords + 12 metadata tethers
      const simLinks: Array<{ source: string; target: string; weight: number }> = [];
      for (let i = 1; i <= 14; i++) {
        simLinks.push({
          source: 'scene-1::artist-0',
          target: `scene-1::artist-${i}`,
          weight: Number((0.6 + ((i % 5) * 0.08)).toFixed(2)),
        });
      }
      for (let i = 1; i <= 7; i++) {
        const next = (i % 14) + 1;
        simLinks.push({
          source: `scene-1::artist-${i}`,
          target: `scene-1::artist-${next}`,
          weight: Number((0.65 + ((i % 4) * 0.07)).toFixed(2)),
        });
      }
      for (let i = 0; i < 12; i++) {
        simLinks.push({
          source: `scene-1::artist-${(i % 14) + 1}`,
          target: `scene-1::meta-${i}`,
          weight: 0.7,
        });
      }

      const aaDeg = new Map<string, number>();
      const artistWeights = new Map<string, number>();
      const allDeg = new Map<string, number>();
      for (const l of simLinks) {
        allDeg.set(l.source, (allDeg.get(l.source) || 0) + 1);
        allDeg.set(l.target, (allDeg.get(l.target) || 0) + 1);
        if (l.source.includes('artist-') && l.target.includes('artist-')) {
          aaDeg.set(l.source, (aaDeg.get(l.source) || 0) + 1);
          aaDeg.set(l.target, (aaDeg.get(l.target) || 0) + 1);
          artistWeights.set(l.source, (artistWeights.get(l.source) || 0) + l.weight);
          artistWeights.set(l.target, (artistWeights.get(l.target) || 0) + l.weight);
        }
      }

      const profile = computeScenePhysicsProfile(simNodes, ['artist-0']);
      const sim = d3
        .forceSimulation<ZceneNode>(simNodes)
        .force(
          'link',
          d3
            .forceLink<ZceneNode, any>(simLinks)
            .id((d) => String(d.id))
            .distance((d) => {
              const s = d.source as ZceneNode;
              const t = d.target as ZceneNode;
              if (s.type !== 'artist' || t.type !== 'artist') return 78;
              return computeArtistLinkDistance(d.weight ?? 0.5, profile.spacingMultiplier);
            })
            .strength((d) => {
              const s = d.source as ZceneNode;
              const t = d.target as ZceneNode;
              if (s.type !== 'artist' || t.type !== 'artist') return 0.35;
              return computeArtistLinkStrength(d.weight ?? 0.5, aaDeg.get(s.id) ?? 1, aaDeg.get(t.id) ?? 1);
            })
        )
        .force(
          'charge',
          d3.forceManyBody<ZceneNode>().strength((d) => {
            if (d.type === 'artist') return d.isSeed ? -960 : -620;
            return -140;
          })
        )
        .force(
          'collide',
          d3.forceCollide<ZceneNode>().radius((d) =>
            computeNodeCollisionRadius(d, d.label || d.id, artistWeights.get(d.id) || 0)
          )
        )
        .force(
          'x',
          d3
            .forceX<ZceneNode>(1000)
            .strength((d) => (d.isSeed ? profile.seedStrength : profile.globalGravityStrength))
        )
        .force(
          'y',
          d3
            .forceY<ZceneNode>(1000)
            .strength((d) => (d.isSeed ? profile.seedStrength : profile.globalGravityStrength))
        )
        .force('center', d3.forceCenter(1000, 1000).strength(0.005))
        .stop();

      for (let tick = 0; tick < 300; tick++) sim.tick();
      resolveSceneNodeOverlaps(simNodes, simLinks as any);

      const xs = simNodes.map((n) => n.x as number);
      const ys = simNodes.map((n) => n.y as number);
      const settledWidth = Math.max(...xs) - Math.min(...xs);
      expect(settledWidth).toBeGreaterThanOrEqual(480);

      for (const n of simNodes) {
        expect(Math.abs((n.x as number) - 1000)).toBeLessThanOrEqual(SCENE_TERRITORY_MAX_DX);
        expect(Math.abs((n.y as number) - 1000)).toBeLessThanOrEqual(SCENE_TERRITORY_MAX_DY);
      }
      expect(ys.length).toBe(simNodes.length);
    });

    it('enforces 1200px stride, +-520px territory, 160px inter-scene gutter, dense single/dual-root equilibrium, spacious 0px no-op, and shared mirror parity', () => {
      // 1. Stride & guaranteed 160px gutter invariant (> 2 * 64px max visual label half-width)
      expect(SCENE_HORIZONTAL_STRIDE).toBe(1200);
      expect(SCENE_TERRITORY_MAX_DX).toBe(520);
      expect(SCENE_TERRITORY_MAX_DY).toBe(750);
      const gutter = SCENE_HORIZONTAL_STRIDE - 2 * SCENE_TERRITORY_MAX_DX;
      expect(gutter).toBe(160);
      expect(gutter).toBeGreaterThan(2 * 64);

      const getSafetyBox = (n: ZceneNode) => {
        const lbl = n.label || n.id;
        const textWidth = Math.max(30, lbl.length * 7.5);
        const isSeed = Boolean(n.isSeed || n.isSceneSeed);
        const r = isSeed ? 18 : (n.type === 'artist' ? 16 : 14);
        return {
          hx: Math.max(r, textWidth / 2) + 16 + (isSeed ? 8 : 0),
          hy: 22 + 14 + (isSeed ? 12 : 0),
        };
      };

      // 2. Dense single-root core equilibrium (25-node, 21-link high-weight proxy)
      const singleArtists: ZceneNode[] = Array.from({ length: 15 }, (_, i) => ({
        id: `scene-1::s-artist-${i}`,
        canonicalId: `s-artist-${i}`,
        sceneId: 'scene-1',
        sceneIndex: 0,
        type: 'artist',
        label: i === 0 ? 'Madball' : `NYHC Peer ${i}`,
        group: i === 0 ? 1 : 2,
        isSeed: i === 0,
        isSceneSeed: i === 0,
        x: 1000 + (i === 0 ? 0 : Math.cos((i * 2 * Math.PI) / 14) * 145),
        y: 1000 + (i === 0 ? 0 : Math.sin((i * 2 * Math.PI) / 14) * 145),
      }));
      const singlePetals: ZceneNode[] = Array.from({ length: 10 }, (_, i) => ({
        id: `scene-1::s-meta-${i}`,
        canonicalId: `s-meta-${i}`,
        sceneId: 'scene-1',
        sceneIndex: 0,
        type: i % 3 === 0 ? 'label' : i % 3 === 1 ? 'genre' : 'founded',
        label: i % 3 === 0 ? `Label ${i}` : i % 3 === 1 ? 'Hardcore Punk' : `${1986 + i}`,
        group: i % 3 === 0 ? 4 : i % 3 === 1 ? 3 : 6,
        x: 1000 + Math.cos((i * 2 * Math.PI) / 10) * 215,
        y: 1000 + Math.sin((i * 2 * Math.PI) / 10) * 215,
      }));
      const singleNodes: ZceneNode[] = [...singleArtists, ...singlePetals];
      const singleLinks: Array<{ source: string; target: string; weight: number }> = [];
      for (let i = 1; i <= 14; i++) {
        singleLinks.push({
          source: 'scene-1::s-artist-0',
          target: `scene-1::s-artist-${i}`,
          weight: Number((0.6 + ((i % 5) * 0.08)).toFixed(2)),
        });
      }
      for (let i = 1; i <= 7; i++) {
        singleLinks.push({
          source: `scene-1::s-artist-${i}`,
          target: `scene-1::s-artist-${(i % 14) + 1}`,
          weight: Number((0.68 + ((i % 4) * 0.06)).toFixed(2)),
        });
      }
      for (let i = 0; i < 10; i++) {
        singleLinks.push({
          source: `scene-1::s-artist-${(i % 14) + 1}`,
          target: `scene-1::s-meta-${i}`,
          weight: 0.7,
        });
      }
      const runCoreSim = (nodes: ZceneNode[], links: Array<{ source: string; target: string; weight: number }>, seeds: string[]) => {
        const aaDeg = new Map<string, number>();
        const artistWeights = new Map<string, number>();
        const artistIdSet = new Set(nodes.filter(n => n.type === 'artist').map(n => n.id));
        for (const l of links) {
          if (artistIdSet.has(l.source) && artistIdSet.has(l.target)) {
            aaDeg.set(l.source, (aaDeg.get(l.source) || 0) + 1);
            aaDeg.set(l.target, (aaDeg.get(l.target) || 0) + 1);
            artistWeights.set(l.source, (artistWeights.get(l.source) || 0) + l.weight);
            artistWeights.set(l.target, (artistWeights.get(l.target) || 0) + l.weight);
          }
        }
        const profile = computeScenePhysicsProfile(nodes, seeds);
        const sim = d3
          .forceSimulation<ZceneNode>(nodes)
          .force(
            'link',
            d3
              .forceLink<ZceneNode, any>(links)
              .id((d) => String(d.id))
              .distance((d) => {
                const s = d.source as ZceneNode;
                const t = d.target as ZceneNode;
                if (s.type !== 'artist' || t.type !== 'artist') {
                  const meta = s.type !== 'artist' ? s : t;
                  return meta.type === 'founded' ? 72 : (meta.type === 'label' ? 78 : 82);
                }
                return computeArtistLinkDistance(d.weight ?? 0.5, profile.spacingMultiplier);
              })
              .strength((d) => {
                const s = d.source as ZceneNode;
                const t = d.target as ZceneNode;
                if (s.type !== 'artist' || t.type !== 'artist') return 0.35;
                return computeArtistLinkStrength(d.weight ?? 0.5, aaDeg.get(s.id) ?? 1, aaDeg.get(t.id) ?? 1);
              })
          )
          .force(
            'charge',
            d3.forceManyBody<ZceneNode>().strength((d) => {
              if (d.type === 'artist') return d.isSeed ? -960 : -620;
              return d.type === 'founded' || d.type === 'country' ? -130 : (d.type === 'label' ? -140 : -150);
            })
          )
          .force(
            'collide',
            d3.forceCollide<ZceneNode>().radius((d) =>
              computeNodeCollisionRadius(d, d.label || d.id, artistWeights.get(d.id) || 0)
            )
          )
          .force('x', d3.forceX<ZceneNode>(1000).strength((d) => (d.isSeed ? profile.seedStrength : profile.globalGravityStrength)))
          .force('y', d3.forceY<ZceneNode>(1000).strength((d) => (d.isSeed ? profile.seedStrength : profile.globalGravityStrength)))
          .force('center', d3.forceCenter(1000, 1000).strength(0.005))
          .stop();
        for (let tick = 0; tick < 300; tick++) sim.tick();
        resolveSceneNodeOverlaps(nodes, links as any);
        return profile;
      };

      runCoreSim(singleNodes, singleLinks, ['s-artist-0']);
      for (let i = 0; i < singleNodes.length; i++) {
        const a = singleNodes[i];
        expect(Math.abs((a.x as number) - 1000)).toBeLessThanOrEqual(SCENE_TERRITORY_MAX_DX);
        expect(Math.abs((a.y as number) - 1000)).toBeLessThanOrEqual(SCENE_TERRITORY_MAX_DY);
        const boxA = getSafetyBox(a);
        for (let j = i + 1; j < singleNodes.length; j++) {
          const b = singleNodes[j];
          const boxB = getSafetyBox(b);
          const ox = boxA.hx + boxB.hx - Math.abs((b.x as number) - (a.x as number));
          const oy = boxA.hy + boxB.hy - Math.abs((b.y as number) - (a.y as number));
          expect(ox > 0.05 && oy > 0.05).toBe(false);
        }
      }
      const singleRoot = singleNodes[0];
      const srBox = getSafetyBox(singleRoot);
      for (const peer of singleNodes.slice(1)) {
        const pBox = getSafetyBox(peer);
        if (Math.abs((peer.x as number) - (singleRoot.x as number)) < srBox.hx + pBox.hx - 0.5) {
          expect(Math.abs((peer.y as number) - (singleRoot.y as number))).toBeGreaterThanOrEqual(83.5);
        }
      }

      // 3. Dense dual-root core equilibrium (Limp Bizkit + Korn proxy)
      const dualNodes: ZceneNode[] = [
        { id: 'scene-1::limp-bizkit-us', canonicalId: 'limp-bizkit-us', sceneId: 'scene-1', sceneIndex: 0, type: 'artist', label: 'Limp Bizkit', group: 1, isSeed: true, isSceneSeed: true, x: 870, y: 1000 },
        { id: 'scene-1::korn-us', canonicalId: 'korn-us', sceneId: 'scene-1', sceneIndex: 0, type: 'artist', label: 'Korn', group: 2, isSeed: true, isSceneSeed: true, x: 1130, y: 1000 },
        { id: 'scene-1::deftones-us', canonicalId: 'deftones-us', sceneId: 'scene-1', sceneIndex: 0, type: 'artist', label: 'Deftones', group: 3, x: 1000, y: 880 },
        { id: 'scene-1::slipknot-us', canonicalId: 'slipknot-us', sceneId: 'scene-1', sceneIndex: 0, type: 'artist', label: 'Slipknot', group: 3, x: 1000, y: 1120 },
        { id: 'scene-1::staind-us', canonicalId: 'staind-us', sceneId: 'scene-1', sceneIndex: 0, type: 'artist', label: 'Staind', group: 1, x: 760, y: 920 },
        { id: 'scene-1::orgy-us', canonicalId: 'orgy-us', sceneId: 'scene-1', sceneIndex: 0, type: 'artist', label: 'Orgy', group: 2, x: 1240, y: 1080 },
        { id: 'scene-1::nu-metal', canonicalId: 'nu-metal', sceneId: 'scene-1', sceneIndex: 0, type: 'genre', label: 'Nu-Metal', group: 4, x: 1000, y: 780 },
        { id: 'scene-1::flip', canonicalId: 'flip', sceneId: 'scene-1', sceneIndex: 0, type: 'label', label: 'Flip', group: 5, x: 820, y: 1130 },
        { id: 'scene-1::immortal', canonicalId: 'immortal', sceneId: 'scene-1', sceneIndex: 0, type: 'label', label: 'Immortal', group: 5, x: 1180, y: 870 },
      ];
      const dualLinks = [
        { source: 'scene-1::limp-bizkit-us', target: 'scene-1::korn-us', weight: 0.92 },
        { source: 'scene-1::limp-bizkit-us', target: 'scene-1::deftones-us', weight: 0.78 },
        { source: 'scene-1::korn-us', target: 'scene-1::deftones-us', weight: 0.85 },
        { source: 'scene-1::limp-bizkit-us', target: 'scene-1::slipknot-us', weight: 0.72 },
        { source: 'scene-1::korn-us', target: 'scene-1::slipknot-us', weight: 0.78 },
        { source: 'scene-1::limp-bizkit-us', target: 'scene-1::staind-us', weight: 0.75 },
        { source: 'scene-1::korn-us', target: 'scene-1::orgy-us', weight: 0.8 },
        { source: 'scene-1::deftones-us', target: 'scene-1::nu-metal', weight: 0.7 },
        { source: 'scene-1::limp-bizkit-us', target: 'scene-1::flip', weight: 0.7 },
        { source: 'scene-1::korn-us', target: 'scene-1::immortal', weight: 0.7 },
      ];
      const dualProfile = runCoreSim(dualNodes, dualLinks, ['limp-bizkit-us', 'korn-us']);
      expect(dualProfile.seedStrength).toBe(0.12);
      const lb = dualNodes[0];
      const korn = dualNodes[1];
      // Post-D3 equilibrium under w=0.92 spring (target 188.4px) stays well beyond combined AABB width (~106px) with zero overlap
      expect(Math.hypot((korn.x as number) - (lb.x as number), (korn.y as number) - (lb.y as number))).toBeGreaterThanOrEqual(160);
      for (let i = 0; i < dualNodes.length; i++) {
        expect(Math.abs((dualNodes[i].x as number) - 1000)).toBeLessThanOrEqual(SCENE_TERRITORY_MAX_DX);
        expect(Math.abs((dualNodes[i].y as number) - 1000)).toBeLessThanOrEqual(SCENE_TERRITORY_MAX_DY);
        const boxA = getSafetyBox(dualNodes[i]);
        for (let j = i + 1; j < dualNodes.length; j++) {
          const boxB = getSafetyBox(dualNodes[j]);
          const ox = boxA.hx + boxB.hx - Math.abs((dualNodes[j].x as number) - (dualNodes[i].x as number));
          const oy = boxA.hy + boxB.hy - Math.abs((dualNodes[j].y as number) - (dualNodes[i].y as number));
          expect(ox > 0.05 && oy > 0.05).toBe(false);
        }
      }

      // 4. Spacious scene 0px no-op guard (Bridge Scene proxy spaced > 120px apart)
      const bridgeNodes: ZceneNode[] = [
        { id: 'scene-2::nine-inch-nails-us', canonicalId: 'nine-inch-nails-us', sceneId: 'scene-2', sceneIndex: 1, type: 'artist', label: 'Nine Inch Nails', group: 1, x: 2040, y: 1000, fx: 2040, fy: 1000 },
        { id: 'scene-2::the-prodigy-gb', canonicalId: 'the-prodigy-gb', sceneId: 'scene-2', sceneIndex: 1, type: 'artist', label: 'The Prodigy', group: 2, x: 2360, y: 1000, fx: 2360, fy: 1000 },
      ];
      const bridgeBefore = bridgeNodes.map((n) => ({ x: n.x, y: n.y }));
      resolveSceneNodeOverlaps(bridgeNodes, [
        { source: 'scene-2::nine-inch-nails-us', target: 'scene-2::the-prodigy-gb', weight: 0.72 } as any,
      ]);
      expect(bridgeNodes[0].x).toBe(bridgeBefore[0].x);
      expect(bridgeNodes[0].y).toBe(bridgeBefore[0].y);
      expect(bridgeNodes[1].x).toBe(bridgeBefore[1].x);
      expect(bridgeNodes[1].y).toBe(bridgeBefore[1].y);

      // 5. Byte-for-byte mirror parity between shared/multiSceneUtils.ts and functions/src/shared/multiSceneUtils.ts
      const clientShared = readRepoFile('shared/multiSceneUtils.ts');
      const backendMirror = readRepoFile('functions/src/shared/multiSceneUtils.ts');
      expect(backendMirror).toBe(clientShared);
    });

    it('renders Desktop Roots panel at 64px on Frame 0 for completed saved projects (vs 320px on blank projects) and restores 320px on manual expand', () => {
      const prevMatchMedia = window.matchMedia;
      Object.defineProperty(window, 'matchMedia', {
        writable: true,
        value: vi.fn().mockImplementation((q: string) => ({
          matches: q.includes('min-width: 768px'),
          media: q,
          onchange: null,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn(),
        })),
      });

      try {
        const seedNode: ZceneNode = {
          id: 'scene-1::spaced-us',
          canonicalId: 'spaced-us',
          sceneId: 'scene-1',
          sceneIndex: 0,
          type: 'artist',
          label: 'SPACED',
          group: 1,
          isSeed: true,
          isSceneSeed: true,
          x: 1000,
          y: 1000,
          fx: 1000,
          fy: 1000,
        };
        const peerNode: ZceneNode = {
          id: 'scene-1::gel-us',
          canonicalId: 'gel-us',
          sceneId: 'scene-1',
          sceneIndex: 0,
          type: 'artist',
          label: 'GEL',
          group: 2,
          x: 1120,
          y: 1040,
          fx: 1120,
          fy: 1040,
        };

        const baseGraphProps: any = {
          data: { nodes: [seedNode, peerNode], links: [] },
          baseGraph: null,
          libraryArtists: [],
          seedArtists: 'SPACED',
          onRegenerate: vi.fn(),
          isLoading: false,
          onCancelGeneration: vi.fn(),
          onFileUpload: vi.fn(),
          onNodeClick: vi.fn(),
          selectedNode: seedNode,
          peekedNode: null,
          activeNodes: [seedNode, peerNode],
          detailsCache: new Map(),
          onUpdateDetailsCache: vi.fn(),
          loadingNodeIds: new Set(),
          onTogglePinNode: vi.fn(),
          pinnedNodes: new Set(),
          onRefreshNode: vi.fn(),
          detailsError: null,
          systemError: null,
          onLogoClick: vi.fn(),
          onNavigate: vi.fn(),
          onClearLibrary: vi.fn(),
          onClearZcene: vi.fn(),
          isActive: true,
          chatHistories: new Map(),
          onUpdateChatHistories: vi.fn(),
          onShowToast: vi.fn(),
          onRefreshUI: vi.fn(),
          onAddToStack: vi.fn(),
          stackCount: 0,
          lastViewedStackCount: 0,
          onUpdateLastViewedStackCount: vi.fn(),
          discoveryFilters: {
            minYear: 1965,
            maxYear: 2026,
            originCountries: [],
            originMode: 'include',
            genres: [],
            labels: [],
          },
          onUpdateDiscoveryFilters: vi.fn(),
          isMagazineViewOpen: false,
          onUpdateIsMagazineViewOpen: vi.fn(),
          user: null,
          profile: null,
          onUpdateProfile: vi.fn(),
          isAuthInitialized: true,
          onLogin: vi.fn(),
          onLogout: vi.fn(),
          isProfileOpen: false,
          setIsProfileOpen: vi.fn(),
          isDeleteAccountModalOpen: false,
          setIsDeleteAccountModalOpen: vi.fn(),
          isStackDialogOpen: false,
          setIsStackDialogOpen: vi.fn(),
          isMenuOpen: false,
          setIsMenuOpen: vi.fn(),
          scenes: [
            {
              sceneId: 'scene-1',
              title: 'SPACED',
              seedArtists: ['SPACED'],
              graphData: { nodes: [seedNode, peerNode], links: [] },
            },
          ],
          activeSceneId: 'scene-1',
          projectStatus: 'completed',
          onSelectScene: vi.fn(),
          onAddScene: vi.fn(),
        };

        const { unmount } = render(<GraphPage {...baseGraphProps} />);
        const rootsPanel = screen.getByTestId('desktop-roots-panel');
        expect(rootsPanel.style.width).toBe('64px');

        const expandBtn = within(rootsPanel).getByLabelText('Expand Roots');
        fireEvent.click(expandBtn);
        expect(rootsPanel.style.width).toBe('320px');
        unmount();

        render(
          <GraphPage
            {...baseGraphProps}
            data={{ nodes: [], links: [] }}
            selectedNode={null}
            activeNodes={[]}
            seedArtists=""
            projectStatus={undefined}
            scenes={[
              {
                sceneId: 'scene-1',
                title: 'Scene 1',
                seedArtists: [],
                graphData: { nodes: [], links: [] },
              },
            ]}
          />
        );
        expect(screen.getByTestId('desktop-roots-panel').style.width).toBe('320px');
      } finally {
        Object.defineProperty(window, 'matchMedia', {
          writable: true,
          value: prevMatchMedia,
        });
      }
    });

    it('gates shouldReframeOnInitialResize strictly to desktop un-interacted initial 600ms settle window', () => {
      expect(INITIAL_RESIZE_REFRAME_WINDOW_MS).toBe(600);
      const centeredAt = 1000;
      const prevViewport = { width: 584, height: 760, isCompactMode: true };

      // Fires when desktop widens 584 -> 840 (compact true -> false) inside 600ms
      expect(
        shouldReframeOnInitialResize({
          isSmallScreen: false,
          hasInitialCentered: true,
          userHasManuallyZoomed: false,
          initialCenteredAt: centeredAt,
          now: centeredAt + 200,
          nextWidth: 840,
          nextIsCompactMode: false,
          lastCenteredViewport: prevViewport,
        })
      ).toBe(true);

      // Silent after 600ms (manual panel toggles later in session)
      expect(
        shouldReframeOnInitialResize({
          isSmallScreen: false,
          hasInitialCentered: true,
          userHasManuallyZoomed: false,
          initialCenteredAt: centeredAt,
          now: centeredAt + 600,
          nextWidth: 840,
          nextIsCompactMode: false,
          lastCenteredViewport: prevViewport,
        })
      ).toBe(false);

      // Silent after manual pan/zoom
      expect(
        shouldReframeOnInitialResize({
          isSmallScreen: false,
          hasInitialCentered: true,
          userHasManuallyZoomed: true,
          initialCenteredAt: centeredAt,
          now: centeredAt + 200,
          nextWidth: 840,
          nextIsCompactMode: false,
          lastCenteredViewport: prevViewport,
        })
      ).toBe(false);

      // Silent on mobile
      expect(
        shouldReframeOnInitialResize({
          isSmallScreen: true,
          hasInitialCentered: true,
          userHasManuallyZoomed: false,
          initialCenteredAt: centeredAt,
          now: centeredAt + 200,
          nextWidth: 840,
          nextIsCompactMode: false,
          lastCenteredViewport: prevViewport,
        })
      ).toBe(false);

      // Silent before initial center
      expect(
        shouldReframeOnInitialResize({
          isSmallScreen: false,
          hasInitialCentered: false,
          userHasManuallyZoomed: false,
          initialCenteredAt: centeredAt,
          now: centeredAt + 200,
          nextWidth: 840,
          nextIsCompactMode: false,
          lastCenteredViewport: prevViewport,
        })
      ).toBe(false);

      // Silent once lastCenteredViewport matches (zero loop)
      expect(
        shouldReframeOnInitialResize({
          isSmallScreen: false,
          hasInitialCentered: true,
          userHasManuallyZoomed: false,
          initialCenteredAt: centeredAt,
          now: centeredAt + 200,
          nextWidth: 840,
          nextIsCompactMode: false,
          lastCenteredViewport: { width: 840, height: 760, isCompactMode: false },
        })
      ).toBe(false);
    });
  });

  describe('Marker Name & Overflow Hardening (P0/P1 Guardrails)', () => {
    it('truncates long Marker names cleanly in Deep Cuts ProfileRow beside Hits/Remove and in MyTasteDialog tabs with 32-char cap + blank fallback', async () => {
      const longMarkerName = 'SuperUnbrokenLongMarkerProfileNameTest40Ch';
      const mockNode: ZceneNode = { id: 'fiddlehead-us', type: 'artist', label: 'Fiddlehead', group: 1 };
      const mockDetails: NodeDetails = {
        summary: 'Boston post-hardcore group.',
        details: {
          artist: 'Fiddlehead',
          genre: 'Post-Hardcore',
          style: 'Melodic',
          origin: 'Boston, USA',
          founded: '2014',
        },
        links: [],
        discography: [],
      };
      const taste = [
        {
          id: 'm-long',
          name: longMarkerName,
          color: 'purple',
          isActive: true,
          favoriteLabel: '',
          favoriteGenre: 'Post-Hardcore',
          style: 'Melodic',
          favoriteOrigin: 'United States',
          eraMin: null,
          eraMax: null,
        },
      ];

      const { unmount } = render(
        <NodeDetailsCard
          node={mockNode}
          details={mockDetails}
          isLoading={false}
          isGlobalLoading={false}
          graphData={{ nodes: [mockNode], links: [] }}
          libraryArtists={[]}
          seedArtists={[]}
          onAddArtist={vi.fn()}
          isSmallScreen={false}
          onTogglePin={vi.fn()}
          isPinned={false}
          onNodeClick={vi.fn()}
          onNavigate={vi.fn()}
          chatHistory={[]}
          onSendMessage={vi.fn()}
          isChatLoading={false}
          chatMode="instant"
          onChatModeChange={vi.fn()}
          userTaste={taste as any}
        />
      );

      const genreLoop = screen.getByTestId('metadata-loop-genre');
      fireEvent.click(genreLoop);
      const popover = screen.getByTestId('marker-ink-popover');
      const nameEl = within(popover).getByText(longMarkerName);
      expect(nameEl.className).toContain('truncate');
      expect(nameEl.className).toContain('min-w-0');
      expect(nameEl).toHaveAttribute('title', longMarkerName);
      unmount();

      const onSave = vi.fn().mockResolvedValue(undefined);
      render(
        <MyTasteDialog
          isOpen={true}
          onClose={vi.fn()}
          taste={taste as any}
          onSave={onSave}
        />
      );

      const tabBtn = screen.getByRole('button', { name: new RegExp(longMarkerName) });
      expect(tabBtn.className).toContain('max-w-[160px]');
      expect(tabBtn.className).toContain('min-w-0');
      expect(tabBtn).toHaveAttribute('title', longMarkerName);

      const markerNameInput = document.querySelector('input[maxlength="32"]') as HTMLInputElement;
      expect(markerNameInput).not.toBeNull();
      expect(screen.getByText(`${longMarkerName.length}/32`)).toBeInTheDocument();

      // Blank Marker Name falls back to Marker 1 on Done
      fireEvent.change(markerNameInput, { target: { value: '   ' } });
      fireEvent.click(screen.getByRole('button', { name: 'Done' }));
      await waitFor(() => {
        expect(onSave).toHaveBeenCalledWith([
          expect.objectContaining({
            id: 'm-long',
            name: 'Marker 1',
          }),
        ]);
      });
    });

    it('guards multi-root GravityReadout print root label and MusicGraph tooltip cross-scene text with break-words', () => {
      const longRootName = 'KingGizzardAndTheLizardWizardUnbrokenString';
      const nodes: ZceneNode[] = [
        { id: 'scene-1::root-a', canonicalId: 'root-a', sceneId: 'scene-1', label: longRootName, type: 'artist', group: 1, isSceneSeed: true },
        { id: 'scene-1::root-b', canonicalId: 'root-b', sceneId: 'scene-1', label: 'Turnstile', type: 'artist', group: 1, isSceneSeed: true },
        { id: 'scene-1::peer-a', canonicalId: 'peer-a', sceneId: 'scene-1', label: 'Fiddlehead', type: 'artist', group: 2 },
      ];
      const links = [
        { source: 'scene-1::peer-a', target: 'scene-1::root-a', value: 1, weight: 0.9 },
        { source: 'scene-1::peer-a', target: 'scene-1::root-b', value: 1, weight: 0.6 },
      ];

      render(
        <GravityReadout
          artistNode={nodes[2]}
          graphData={{ nodes, links }}
          seedArtists={[longRootName, 'Turnstile']}
          activeSceneId="scene-1"
        />
      );

      const printRootLabel = screen.getByTestId('gravity-print-root-label');
      expect(printRootLabel.className).toContain('min-w-0');
      expect(printRootLabel.className).toContain('max-w-full');
      expect(printRootLabel.className).toContain('print:whitespace-normal');
      expect(printRootLabel.className).toContain('print:break-words');

      const mgSrc = readRepoFile('components/MusicGraph.tsx');
      expect(mgSrc).toContain('className="text-xs leading-snug min-w-0 break-words"');
      expect(mgSrc).toContain('className="text-xs leading-normal font-normal text-zinc-400 m-0 min-w-0 flex-1 break-words"');
      expect(mgSrc).toContain('<span className="min-w-0 break-words">');
    });

    it('sizes the Gravity +N overflow popover dynamically to its longest artist name with 120px-240px bounds and 375px mobile clamping', () => {
      const origInnerWidth = window.innerWidth;
      const origInnerHeight = window.innerHeight;
      const origGetBoundingClientRect = HTMLElement.prototype.getBoundingClientRect;

      try {
        Object.defineProperty(window, 'innerWidth', { configurable: true, value: 375 });
        Object.defineProperty(window, 'innerHeight', { configurable: true, value: 667 });

        HTMLElement.prototype.getBoundingClientRect = function () {
          const testId = this.getAttribute('data-testid');
          if (testId === 'gravity-root-overflow-btn') {
            return { top: 120, bottom: 142, left: 315, right: 355, width: 40, height: 22, x: 315, y: 120, toJSON: () => ({}) } as DOMRect;
          }
          if (testId === 'gravity-root-overflow-popover') {
            // Simulate short name measurement (140px wide) vs ultra-long clamped at 240px
            const hasUltraLong = (this.textContent || '').includes('The World Is a Beautiful Place');
            const w = hasUltraLong ? 240 : 148;
            return { top: 148, bottom: 200, left: 0, right: w, width: w, height: 52, x: 0, y: 148, toJSON: () => ({}) } as DOMRect;
          }
          return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
        };

        const shortNodes: ZceneNode[] = [
          { id: 'scene-1::mcr-us', canonicalId: 'mcr-us', sceneId: 'scene-1', label: 'My Chemical Romance', type: 'artist', group: 1, isSceneSeed: true },
          { id: 'scene-2::kettama-ie', canonicalId: 'kettama-ie', sceneId: 'scene-2', label: 'KETTAMA', type: 'artist', group: 1, isSceneSeed: true },
          { id: 'scene-3::jmj-fr', canonicalId: 'jmj-fr', sceneId: 'scene-3', label: 'Jean-Michel Jarre', type: 'artist', group: 1, isSceneSeed: true },
          { id: 'scene-1::the-used-us', canonicalId: 'the-used-us', sceneId: 'scene-1', label: 'The Used', type: 'artist', group: 2 },
        ];
        const shortLinks = [
          { source: 'scene-1::the-used-us', target: 'scene-1::mcr-us', value: 1, weight: 0.9 },
        ];

        const { rerender, unmount } = render(
          <GravityReadout
            artistNode={shortNodes[3]}
            graphData={{ nodes: shortNodes, links: shortLinks }}
            seedArtists={['My Chemical Romance', 'KETTAMA', 'Jean-Michel Jarre']}
            activeSceneId="scene-1"
          />
        );

        fireEvent.click(screen.getByTestId('gravity-root-overflow-btn'));
        const shortPopover = screen.getByTestId('gravity-root-overflow-popover');
        expect(shortPopover.className).toContain('w-max');
        expect(shortPopover.className).toContain('min-w-[120px]');
        expect(shortPopover.className).toContain('max-w-[min(240px,calc(100vw-24px))]');
        expect(shortPopover.className).not.toContain('w-56');

        // Right-aligned to trigger right edge (355 - 148 = 207), safely within [12, 363 - 148]
        const shortLeft = parseFloat(shortPopover.style.left);
        expect(shortLeft).toBeGreaterThanOrEqual(12);
        expect(shortLeft + 148).toBeLessThanOrEqual(375 - 12);
        expect(shortLeft).toBeCloseTo(355 - 148, 0);

        unmount();

        // Ultra-long band name in overflow -> clamps to max 240px and stays within 375px viewport
        const longBand = 'The World Is a Beautiful Place & I Am No Longer Afraid to Die';
        const longNodes: ZceneNode[] = [
          { id: 'scene-1::mcr-us', canonicalId: 'mcr-us', sceneId: 'scene-1', label: 'My Chemical Romance', type: 'artist', group: 1, isSceneSeed: true },
          { id: 'scene-2::kettama-ie', canonicalId: 'kettama-ie', sceneId: 'scene-2', label: 'KETTAMA', type: 'artist', group: 1, isSceneSeed: true },
          { id: 'scene-3::twiabp-us', canonicalId: 'twiabp-us', sceneId: 'scene-3', label: longBand, type: 'artist', group: 1, isSceneSeed: true },
          { id: 'scene-1::the-used-us', canonicalId: 'the-used-us', sceneId: 'scene-1', label: 'The Used', type: 'artist', group: 2 },
        ];

        render(
          <GravityReadout
            artistNode={longNodes[3]}
            graphData={{ nodes: longNodes, links: shortLinks }}
            seedArtists={['My Chemical Romance', 'KETTAMA', longBand]}
            activeSceneId="scene-1"
          />
        );

        fireEvent.click(screen.getByTestId('gravity-root-overflow-btn'));
        const longPopover = screen.getByTestId('gravity-root-overflow-popover');
        const longLeft = parseFloat(longPopover.style.left);
        expect(longLeft).toBeGreaterThanOrEqual(12);
        expect(longLeft + 240).toBeLessThanOrEqual(375 - 12);
        const longOptionSpan = within(longPopover).getByText(longBand);
        expect(longOptionSpan.className).toContain('truncate');
        expect(longOptionSpan).toHaveAttribute('title', longBand);
      } finally {
        Object.defineProperty(window, 'innerWidth', { configurable: true, value: origInnerWidth });
        Object.defineProperty(window, 'innerHeight', { configurable: true, value: origInnerHeight });
        HTMLElement.prototype.getBoundingClientRect = origGetBoundingClientRect;
      }
    });

    it('renders SnippetGravityStrip strictly single-line without vs., truncating long root names and aligning two-column meters in sync with DesignSystem', () => {
      const { unmount } = render(
        <div className="w-[320px]">
          <SnippetGravityStrip
            rows={[
              {
                rootCanonicalId: 'ludwig-van-beethoven-de',
                rootName: 'Ludwig van Beethoven',
                lineageDots: 1,
                lineageLabel: 'Far Edge',
                lineageStrength: 0.25,
                soundDots: 2,
                soundLabel: 'Distant Echo',
                soundSimilarity: 0.35,
              },
              {
                rootCanonicalId: 'madball-us',
                rootName: 'Madball',
                lineageDots: 1,
                lineageLabel: 'Far Edge',
                lineageStrength: 0.25,
                soundDots: null,
                soundLabel: null,
                soundSimilarity: null,
              },
            ]}
          />
        </div>
      );

      const strip = screen.getByTestId('snippet-gravity-strip');
      const rows = within(strip).getAllByTestId('snippet-gravity-row');
      expect(rows).toHaveLength(2);
      expect(within(strip).queryByText(/^vs\.?$/i)).toBeNull();

      for (const row of rows) {
        expect(row.className).toContain('flex-nowrap');
        expect(row.className).not.toContain('flex-wrap');
      }

      const beethovenSpan = within(rows[0]).getByText('Ludwig van Beethoven');
      expect(beethovenSpan.className).toContain('min-w-0');
      expect(beethovenSpan.className).toContain('flex-1');
      expect(beethovenSpan.className).toContain('truncate');
      expect(beethovenSpan).toHaveAttribute('title', 'Ludwig van Beethoven');

      const lineageCol0 = within(rows[0]).getByTestId('snippet-gravity-lineage');
      const lineageCol1 = within(rows[1]).getByTestId('snippet-gravity-lineage');
      const soundCol0 = within(rows[0]).getByTestId('snippet-gravity-sound');
      expect(lineageCol0.className).toContain('w-[90px]');
      expect(lineageCol1.className).toContain('w-[90px]');
      expect(soundCol0.className).toContain('w-[78px]');

      // Row 1 omits soundDots -> zero snippet-gravity-sound node, but reserves w-[78px] spacer for column alignment
      expect(within(rows[1]).queryByTestId('snippet-gravity-sound')).toBeNull();
      const spacer = rows[1].querySelector('.w-\\[78px\\]');
      expect(spacer).toHaveAttribute('aria-hidden', 'true');
      unmount();

      // DesignSystem.tsx renders live <SnippetGravityStrip> specimen without stale vs. / L / S drift
      const dsSrc = fs.readFileSync(path.resolve(__dirname, '../components/DesignSystem.tsx'), 'utf-8');
      const zone15SpecimenStart = dsSrc.indexOf('data-testid="design-system-snippet-gravity-specimen"');
      expect(zone15SpecimenStart).toBeGreaterThan(-1);
      const zone15SpecimenSlice = dsSrc.slice(zone15SpecimenStart, zone15SpecimenStart + 1200);
      expect(zone15SpecimenSlice).toContain('<SnippetGravityStrip');
      expect(zone15SpecimenSlice).not.toContain('>vs.<');
      expect(zone15SpecimenSlice).not.toContain('>L<');
      expect(zone15SpecimenSlice).not.toContain('>S<');
    });

    it('fills up to 2 rows across scenes (active scene root first, then strongest cross-scene root) and returns [] for single-root self-hover or non-artists', () => {
      const multiScenes: any[] = [
        { id: 'scene-1', seedArtists: 'Madball', data: { nodes: [] }, createdAt: 1 },
        { id: 'scene-2', seedArtists: 'Bayside', data: { nodes: [] }, createdAt: 2 },
        { id: 'scene-3', seedArtists: 'Ryuichi Sakamoto', data: { nodes: [] }, createdAt: 3 },
      ];
      const baseDna = {
        energy: 7,
        tempo: 6,
        brightness: 4,
        density: 7,
        complexity: 5,
        acousticness: 2,
      };
      const detailsCache = new Map<string, any>([
        ['Madball', { sonicDna: baseDna, details: { artist: 'Madball', genre: 'Hardcore', origin: 'New York, United States', founded: '1988' } }],
        ['Bayside', { sonicDna: { ...baseDna, energy: 6, brightness: 5 }, details: { artist: 'Bayside', genre: 'Emo', origin: 'Queens, United States', founded: '2000' } }],
        ['Ryuichi Sakamoto', { sonicDna: { energy: 3, tempo: 3, brightness: 6, density: 4, complexity: 9, acousticness: 9 }, details: { artist: 'Ryuichi Sakamoto', genre: 'Electronic', origin: 'Tokyo, Japan', founded: '1978' } }],
        ['Alkaline Trio', { sonicDna: { ...baseDna, energy: 6, brightness: 5 }, details: { artist: 'Alkaline Trio', genre: 'Punk Rock', origin: 'Chicago, United States', founded: '1996' } }],
      ]);
      const graphData: any = {
        nodes: [
          { id: 'madball', name: 'Madball', type: 'artist', isSeed: true, sceneIds: ['scene-1'], primarySceneId: 'scene-1', category: 'artist' },
          { id: 'bayside', name: 'Bayside', type: 'artist', isSeed: true, sceneIds: ['scene-2'], primarySceneId: 'scene-2', category: 'artist' },
          { id: 'ryuichi', name: 'Ryuichi Sakamoto', type: 'artist', isSeed: true, sceneIds: ['scene-3'], primarySceneId: 'scene-3', category: 'artist' },
          { id: 'alk3', name: 'Alkaline Trio', type: 'artist', sceneIds: ['scene-2'], primarySceneId: 'scene-2', category: 'artist' },
          { id: 'vagrant', name: 'Vagrant', type: 'label', sceneIds: ['scene-2'], primarySceneId: 'scene-2', category: 'label' },
        ],
        links: [
          { source: 'bayside', target: 'alk3', sceneId: 'scene-2' },
          { source: 'madball', target: 'alk3', sceneId: 'scene-1' },
        ],
      };

      // Non-seed artist in Bayside scene: active scene root (Bayside) first, remaining slot filled by strongest cross-scene root (Madball over Ryuichi Sakamoto)
      const alkRows = computeSnippetGravityRows({
        node: graphData.nodes[3],
        isSeedInOwnScene: false,
        graphData,
        detailsCache,
        scenes: multiScenes,
        activeSceneId: 'scene-2',
      });
      expect(alkRows).toHaveLength(2);
      expect(alkRows.map((r) => r.rootName)).toEqual(['Bayside', 'Madball']);

      // Root Artist (Madball) on multi-root board excludes self and shows up to 2 cross-scene roots
      const madballMultiRows = computeSnippetGravityRows({
        node: graphData.nodes[0],
        isSeedInOwnScene: true,
        graphData,
        detailsCache,
        scenes: multiScenes,
        activeSceneId: 'scene-1',
      });
      expect(madballMultiRows).toHaveLength(2);
      expect(madballMultiRows.some((r) => r.rootName === 'Madball')).toBe(false);

      // Single-root self-hover and non-artist nodes return []
      expect(
        computeSnippetGravityRows({
          node: graphData.nodes[0],
          isSeedInOwnScene: true,
          graphData,
          detailsCache,
          scenes: [multiScenes[0]],
          activeSceneId: 'scene-1',
        })
      ).toEqual([]);
      expect(
        computeSnippetGravityRows({
          node: graphData.nodes[4],
          isSeedInOwnScene: false,
          graphData,
          detailsCache,
          scenes: multiScenes,
          activeSceneId: 'scene-2',
        })
      ).toEqual([]);
    });
  });

  describe('Zoom-Adaptive Atlas Scene Labels (Multi-Scene Overview)', () => {
    const baseGraphFilters = {
      genre: true,
      label: true,
      country: true,
      founded: true,
      seed: true,
      recommended: true,
    };
    const baseLegendConfig: any = {
      seed: { label: 'Root Artist', shape: null },
      recommended: { label: 'Artist', shape: null },
      label: { label: 'Label', shape: null },
      genre: { label: 'Genre', shape: null },
      country: { label: 'Origin', shape: null },
      founded: { label: 'Founded', shape: null },
    };

    const makeAtlasScenes = (): ProjectScene[] => [
      {
        sceneId: 'scene-1',
        sceneIndex: 0,
        title: 'Radiohead',
        curatedSceneName: 'Modern Art Rock',
        seedArtists: 'Radiohead',
        seedIds: ['radiohead-gb'],
        discoveryFilters: {},
        graphData: {
          nodes: [
            { id: 'scene-1::radiohead-gb', canonicalId: 'radiohead-gb', sceneId: 'scene-1', sceneIndex: 0, type: 'artist', label: 'Radiohead', group: 1, isSeed: true, isSceneSeed: true, x: 1000, y: 1000, fx: 1000, fy: 1000 },
          ],
          links: [],
        },
        synthesisRationale: '',
        centerOffset: { x: 1000, y: 1000 },
        status: 'ready',
        updatedAt: 1,
      },
      {
        sceneId: 'scene-2',
        sceneIndex: 1,
        title: 'Radiohead + Korn',
        curatedSceneName: 'Bridge Scene',
        isAutoBridge: true,
        seedArtists: 'Radiohead::Korn',
        seedIds: ['radiohead-gb', 'korn-us'],
        discoveryFilters: {},
        graphData: { nodes: [], links: [] },
        synthesisRationale: '',
        centerOffset: { x: 2200, y: 1000 },
        status: 'completed',
        updatedAt: 1,
      },
      {
        sceneId: 'scene-3',
        sceneIndex: 2,
        title: 'Korn',
        curatedSceneName: 'Y2K Nu Metal',
        customName: 'Heavy 90s Groove',
        seedArtists: 'Korn',
        seedIds: ['korn-us'],
        discoveryFilters: {},
        graphData: {
          nodes: [
            { id: 'scene-3::korn-us', canonicalId: 'korn-us', sceneId: 'scene-3', sceneIndex: 2, type: 'artist', label: 'Korn', group: 1, isSeed: true, isSceneSeed: true, x: 2200, y: 1000, fx: 2200, fy: 1000 },
          ],
          links: [],
        },
        synthesisRationale: '',
        centerOffset: { x: 2200, y: 1000 },
        status: 'ready',
        updatedAt: 1,
      },
    ];

    it('1. gates Atlas overlay to >= 1 mapped scene (keeping empty drafts clean), skips 0-node editorial bridges, and sets pointer-events-none + print:hidden', () => {
      const scenes = makeAtlasScenes();
      const emptyDraftScene: ProjectScene = {
        ...scenes[0],
        graphData: { nodes: [], links: [] },
        status: 'idle',
      };
      const singleSceneNodes = scenes[0].graphData.nodes;
      const { rerender } = render(
        <MusicGraph
          data={{ nodes: singleSceneNodes, links: [] }}
          libraryArtists={[]}
          seedArtists={['Radiohead']}
          onNodeClick={vi.fn()}
          selectedNode={null}
          isSmallScreen={false}
          activeFilters={baseGraphFilters}
          searchQuery=""
          setSearchQuery={vi.fn()}
          toggleFilter={vi.fn()}
          legendConfig={baseLegendConfig}
          legendOrder={['seed', 'recommended', 'label', 'genre', 'country', 'founded']}
          scenes={[emptyDraftScene]}
          activeSceneId="scene-1"
        />
      );
      expect(screen.queryByTestId('atlas-scene-labels-overlay')).not.toBeInTheDocument();

      // Re-render with single curated scene: floating atlas header renders with neutral badge 1 and Title Case label
      rerender(
        <MusicGraph
          data={{ nodes: singleSceneNodes, links: [] }}
          libraryArtists={[]}
          seedArtists={['Radiohead']}
          onNodeClick={vi.fn()}
          selectedNode={null}
          isSmallScreen={false}
          activeFilters={baseGraphFilters}
          searchQuery=""
          setSearchQuery={vi.fn()}
          toggleFilter={vi.fn()}
          legendConfig={baseLegendConfig}
          legendOrder={['seed', 'recommended', 'label', 'genre', 'country', 'founded']}
          scenes={[scenes[0]]}
          activeSceneId="scene-1"
          sceneStopNumbers={{ 'scene-1': 1 }}
        />
      );
      const singleOverlay = screen.getByTestId('atlas-scene-labels-overlay');
      expect(singleOverlay.className).toContain('pointer-events-none');
      expect(singleOverlay.className).toContain('print:hidden');
      expect(singleOverlay.getAttribute('data-suppressed')).toBe('false');
      expect(screen.getByTestId('atlas-scene-label-scene-1')).toBeInTheDocument();
      const singleBadge = screen.getByTestId('atlas-scene-badge-scene-1');
      expect(singleBadge.textContent).toBe('1');
      expect(singleBadge.className).toContain('bg-zinc-900/90');
      expect(singleBadge.className).toContain('border-zinc-700/80');
      expect(singleBadge.className).toContain('text-zinc-400');
      expect(singleBadge.className).not.toContain('primary');
      expect(singleBadge.className).not.toContain('#F6E468');
      expect(screen.getByTestId('atlas-scene-title-scene-1').textContent).toBe('Modern Art Rock');
      expect(screen.getByTestId('atlas-scene-title-scene-1').className).not.toContain('uppercase');

      // Re-render with 2 mapped scenes + 1 zero-node completed editorial Bridge Scene
      rerender(
        <MusicGraph
          data={{ nodes: [...scenes[0].graphData.nodes, ...scenes[2].graphData.nodes], links: [] }}
          libraryArtists={[]}
          seedArtists={['Radiohead', 'Korn']}
          onNodeClick={vi.fn()}
          selectedNode={scenes[0].graphData.nodes[0]}
          isPassiveSelection={false}
          isSmallScreen={false}
          activeFilters={baseGraphFilters}
          searchQuery=""
          setSearchQuery={vi.fn()}
          toggleFilter={vi.fn()}
          legendConfig={baseLegendConfig}
          legendOrder={['seed', 'recommended', 'label', 'genre', 'country', 'founded']}
          scenes={scenes}
          activeSceneId="scene-1"
          cameraFocusedSceneId="scene-1"
          sceneStopNumbers={{ 'scene-1': 1, 'scene-3': 2 }}
        />
      );
      const overlay = screen.getByTestId('atlas-scene-labels-overlay');
      expect(overlay.className).toContain('pointer-events-none');
      expect(overlay.className).toContain('print:hidden');
      // Desktop non-passive selectedNode does NOT suppress Atlas labels
      expect(overlay.getAttribute('data-suppressed')).toBe('false');
      expect(screen.getByTestId('atlas-scene-label-scene-1')).toBeInTheDocument();
      expect(screen.queryByTestId('atlas-scene-label-scene-2')).not.toBeInTheDocument();
      expect(screen.getByTestId('atlas-scene-label-scene-3')).toBeInTheDocument();
    });

    it('2. resolves Title Case labels (customName > curatedSceneName > title > Scene N) with always-neutral zinc badges and dashed isAutoBridge cue', () => {
      expect(resolveAtlasSceneLabel({ customName: 'My Alt Rock', curatedSceneName: 'Modern Art Rock', title: 'Radiohead' }, 1)).toBe('My Alt Rock');
      expect(resolveAtlasSceneLabel({ curatedSceneName: 'Y2K Nu Metal', title: 'Korn' }, 2)).toBe('Y2K Nu Metal');
      expect(resolveAtlasSceneLabel({ title: 'Radiohead + Korn' }, 2)).toBe('Radiohead + Korn');
      expect(resolveAtlasSceneLabel({}, 3)).toBe('Scene 3');

      const bridgeScene: ProjectScene = {
        sceneId: 'scene-2',
        sceneIndex: 1,
        title: 'Radiohead + Korn',
        curatedSceneName: 'Bridge Scene',
        isAutoBridge: true,
        seedArtists: 'Radiohead::Korn',
        seedIds: ['radiohead-gb', 'korn-us'],
        discoveryFilters: {},
        graphData: {
          nodes: [
            { id: 'scene-2::deftones-us', canonicalId: 'deftones-us', sceneId: 'scene-2', sceneIndex: 1, type: 'artist', label: 'Deftones', group: 1, x: 2200, y: 1000, fx: 2200, fy: 1000 },
          ],
          links: [],
        },
        synthesisRationale: '',
        centerOffset: { x: 2200, y: 1000 },
        status: 'ready',
        updatedAt: 1,
      };
      const baseScenes = makeAtlasScenes();
      const s3 = {
        ...baseScenes[2],
        graphData: {
          nodes: [{ ...baseScenes[2].graphData.nodes[0], x: 3400, fx: 3400 }],
          links: [],
        },
      };
      render(
        <MusicGraph
          data={{ nodes: [...baseScenes[0].graphData.nodes, ...bridgeScene.graphData.nodes, ...s3.graphData.nodes], links: [] }}
          libraryArtists={[]}
          seedArtists={['Radiohead', 'Korn']}
          onNodeClick={vi.fn()}
          selectedNode={null}
          isSmallScreen={false}
          activeFilters={baseGraphFilters}
          searchQuery=""
          setSearchQuery={vi.fn()}
          toggleFilter={vi.fn()}
          legendConfig={baseLegendConfig}
          legendOrder={['seed', 'recommended', 'label', 'genre', 'country', 'founded']}
          scenes={[baseScenes[0], bridgeScene, s3]}
          activeSceneId="scene-1"
          cameraFocusedSceneId="scene-1"
          sceneStopNumbers={{ 'scene-1': 1, 'scene-2': 2, 'scene-3': 3 }}
        />
      );
      expect(screen.getByTestId('atlas-scene-title-scene-1').textContent).toBe('Modern Art Rock');
      expect(screen.getByTestId('atlas-scene-title-scene-1').className).not.toContain('uppercase');
      expect(screen.getByTestId('atlas-scene-title-scene-1').className).toContain('text-zinc-300/90');
      expect(screen.getByTestId('atlas-scene-title-scene-2').textContent).toBe('Bridge Scene');
      expect(screen.getByTestId('atlas-scene-title-scene-3').textContent).toBe('Heavy 90s Groove');
      expect(screen.getByTestId('atlas-scene-badge-scene-1').className).toContain('bg-zinc-900/90');
      expect(screen.getByTestId('atlas-scene-badge-scene-1').className).toContain('border-zinc-700/80');
      expect(screen.getByTestId('atlas-scene-badge-scene-1').className).toContain('text-zinc-400');
      expect(screen.getByTestId('atlas-scene-badge-scene-1').className).not.toContain('primary');
      expect(screen.getByTestId('atlas-scene-badge-scene-1').className).not.toContain('#F6E468');
      expect(screen.getByTestId('atlas-scene-badge-scene-1').textContent).toBe('1');
      expect(screen.getByTestId('atlas-scene-badge-scene-2').className).toContain('border-dashed');
      expect(screen.getByTestId('atlas-scene-badge-scene-2').className).toContain('border-zinc-600/80');
      expect(screen.getByTestId('atlas-scene-badge-scene-2').className).toContain('text-zinc-300');
      expect(screen.getByTestId('atlas-scene-badge-scene-2').className).not.toContain('primary');
      expect(screen.getByTestId('atlas-scene-badge-scene-2').textContent).toBe('2');
    });

    it('3. computes viewport-relative smoothstep zoom fade across Desktop (920x760) and Mobile (440x780)', () => {
      const desktopFocusK = computeCameraFraming({
        viewportWidth: 920,
        viewportHeight: 760,
        minX: 550,
        maxX: 1450,
        minY: 600,
        maxY: 1400,
        isSmallScreen: false,
        isCompactMode: false,
        mode: 'focus',
      }).k;
      const mobileFocusK = computeCameraFraming({
        viewportWidth: 440,
        viewportHeight: 780,
        minX: 550,
        maxX: 1450,
        minY: 600,
        maxY: 1400,
        isSmallScreen: true,
        isCompactMode: true,
        hasLeftMobileRail: true,
        mode: 'focus',
      }).k;

      for (const refK of [desktopFocusK, mobileFocusK]) {
        expect(computeAtlasLabelOpacity(refK * 0.35, refK)).toBe(1);
        expect(computeAtlasLabelOpacity(refK * 0.56, refK)).toBe(1);
        const mid = computeAtlasLabelOpacity(refK * 0.67, refK);
        expect(mid).toBeGreaterThan(0.2);
        expect(mid).toBeLessThan(0.8);
        expect(computeAtlasLabelOpacity(refK * 0.78, refK)).toBe(0);
        expect(computeAtlasLabelOpacity(refK, refK)).toBe(0);
      }
      expect(computeAtlasLabelOpacity(0, desktopFocusK)).toBe(0);
      expect(computeAtlasLabelOpacity(0.5, 0)).toBe(0);
    });

    it('4. suppresses Atlas labels on hover/snippet/lens/search/Zine and mobile top card while keeping desktop selectedNode visible', () => {
      // Zoomed-out neutral or desktop with Deep Cuts artist open (selectedNode is intentionally not a suppressor)
      expect(shouldSuppressAtlasLabels({ curatedScenesCount: 3, isSmallScreen: false, searchQuery: '' })).toBe(false);
      // Uncurated empty draft board (0 mapped scenes)
      expect(shouldSuppressAtlasLabels({ curatedScenesCount: 0 })).toBe(true);
      // Single curated scene renders the floating atlas header
      expect(shouldSuppressAtlasLabels({ curatedScenesCount: 1 })).toBe(false);
      // Zine open
      expect(shouldSuppressAtlasLabels({ curatedScenesCount: 3, isMagazineViewOpen: true })).toBe(true);
      // Hover or pinned snippet
      expect(shouldSuppressAtlasLabels({ curatedScenesCount: 3, hoveredNodeId: 'scene-1::radiohead-gb' })).toBe(true);
      expect(shouldSuppressAtlasLabels({ curatedScenesCount: 3, hasHoveredLink: true })).toBe(true);
      // Pinned lens
      expect(shouldSuppressAtlasLabels({ curatedScenesCount: 3, hasPinnedLens: true })).toBe(true);
      // Active search
      expect(shouldSuppressAtlasLabels({ curatedScenesCount: 3, searchQuery: 'korn' })).toBe(true);
      // Mobile top snippet card open
      expect(shouldSuppressAtlasLabels({ curatedScenesCount: 3, isSmallScreen: true, hasMobileBannerOpen: true })).toBe(true);
    });

    it('5. anchors labels above live cluster visual bounds and switches to badge-only below 64px slot width', () => {
      const s1Nodes: ZceneNode[] = [
        { id: 'scene-1::a', sceneId: 'scene-1', sceneIndex: 0, type: 'artist', label: 'A', group: 1, x: 800, y: 740 },
        { id: 'scene-1::b', sceneId: 'scene-1', sceneIndex: 0, type: 'artist', label: 'B', group: 1, x: 1200, y: 1200 },
      ];
      const s2Nodes: ZceneNode[] = [
        { id: 'scene-2::c', sceneId: 'scene-2', sceneIndex: 1, type: 'artist', label: 'C', group: 1, x: 2000, y: 800 },
        { id: 'scene-2::d', sceneId: 'scene-2', sceneIndex: 1, type: 'artist', label: 'D', group: 1, x: 2400, y: 1180 },
      ];
      const anchors = computeAtlasSceneAnchors(
        [
          { scene: { sceneIndex: 0 }, sceneKey: 'scene-1' },
          { scene: { sceneIndex: 1 }, sceneKey: 'scene-2' },
        ],
        [...s1Nodes, ...s2Nodes]
      );
      const a1 = anchors.get('scene-1')!;
      const a2 = anchors.get('scene-2')!;
      expect(a1.anchorWorldX).toBe(1000);
      expect(a1.anchorWorldY).toBe(740 - 20 - ATLAS_LABEL_WORLD_CLEARANCE);
      expect(a1.neighborWorldGap).toBe(1200);
      expect(a2.anchorWorldX).toBe(2200);

      // 5-scene mobile panorama (k ~ 0.064): 1200 * 0.064 - 14 = 62px < 64px -> badgeOnly
      expect(computeAtlasLabelLayout(1200, 0.064)).toEqual({ maxWidth: 28, compact: true, badgeOnly: true });
      // Compact 3-scene mobile panorama (k ~ 0.08): 1200 * 0.08 - 14 = 82px -> compact with title
      expect(computeAtlasLabelLayout(1200, 0.08)).toEqual({ maxWidth: 82, compact: true, badgeOnly: false });
      // Desktop 2-scene panorama (k ~ 0.36): capped cleanly at 210px
      expect(computeAtlasLabelLayout(1200, 0.36)).toEqual({ maxWidth: 210, compact: false, badgeOnly: false });

      // Legacy un-namespaced single-scene nodes (no sceneId/sceneIndex/::) still anchor cleanly above visual bounds
      const legacyNodes: ZceneNode[] = [
        { id: 'massive-attack-gb', type: 'artist', label: 'Massive Attack', group: 1, isSeed: true, x: 1000, y: 1000 },
        { id: 'portishead-gb', type: 'artist', label: 'Portishead', group: 2, x: 1000, y: 760 },
        { id: 'tricky-gb', type: 'artist', label: 'Tricky', group: 2, x: 1000, y: 1240 },
      ];
      const legacyBounds = computeNodesVisualBounds(legacyNodes);
      const legacyAnchors = computeAtlasSceneAnchors(
        [{ scene: { sceneIndex: 0 }, sceneKey: 'scene-1' }],
        legacyNodes
      );
      const legacyAnchor = legacyAnchors.get('scene-1')!;
      expect(legacyAnchor.anchorWorldX).toBe((legacyBounds.minX + legacyBounds.maxX) / 2);
      expect(legacyAnchor.anchorWorldY).toBe(legacyBounds.minY - ATLAS_LABEL_WORLD_CLEARANCE);

      // Auto-fit framing with atlas headroom keeps the single-scene header clear of desktop Legend bar and mobile top edge
      const desktopBand = computeDesktopSafeCameraBand({
        viewportWidth: 920,
        viewportHeight: 760,
        isSmallScreen: false,
        isCompactMode: false,
        liveLegendBottomInCanvas: 74,
      });
      const desktopFit = computeCameraFraming({
        viewportWidth: 920,
        viewportHeight: 760,
        minX: legacyBounds.minX,
        maxX: legacyBounds.maxX,
        minY: legacyBounds.minY - ATLAS_LABEL_WORLD_CLEARANCE,
        maxY: legacyBounds.maxY,
        isSmallScreen: false,
        isCompactMode: false,
        mode: 'fit',
        topObstructionHeight: 74,
        extraTopScreenPadding: ATLAS_LABEL_FIT_TOP_PADDING,
      });
      const desktopLabelBottomY = desktopFit.ty + legacyAnchor.anchorWorldY * desktopFit.k - ATLAS_LABEL_SCREEN_LIFT;
      const desktopTopNodeY = desktopFit.ty + legacyBounds.minY * desktopFit.k;
      expect(desktopLabelBottomY - 22).toBeGreaterThanOrEqual(90);
      expect(desktopLabelBottomY).toBeGreaterThanOrEqual(desktopBand.safeTop);
      expect(desktopLabelBottomY).toBeLessThan(desktopTopNodeY);

      const mobileFit = computeCameraFraming({
        viewportWidth: 390,
        viewportHeight: 780,
        minX: legacyBounds.minX,
        maxX: legacyBounds.maxX,
        minY: legacyBounds.minY - ATLAS_LABEL_WORLD_CLEARANCE,
        maxY: legacyBounds.maxY,
        isSmallScreen: true,
        isCompactMode: true,
        mode: 'fit',
        extraTopScreenPadding: ATLAS_LABEL_FIT_TOP_PADDING,
      });
      const mobileLabelBottomY = mobileFit.ty + legacyAnchor.anchorWorldY * mobileFit.k - ATLAS_LABEL_SCREEN_LIFT;
      const mobileTopNodeY = mobileFit.ty + legacyBounds.minY * mobileFit.k;
      expect(mobileLabelBottomY - 22).toBeGreaterThanOrEqual(20);
      expect(mobileLabelBottomY).toBeLessThan(mobileTopNodeY);
    });
  });
});
