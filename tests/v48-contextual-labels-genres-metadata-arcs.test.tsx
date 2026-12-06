import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, fireEvent, screen, waitFor } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import {
  normalizeGenreId,
  formatGenreDisplayLabel,
  sanitizeGenreDescription,
  stripEmDashes,
  isGenreDocSoftExpired,
  GENRE_SOFT_TTL_MS,
} from '../shared/genreNormalization';
import {
  sanitizeDirectionalLinkContext,
  resolveFallbackRelationContext,
} from '../shared/linkContext';
import {
  createEmptyScene,
  normalizeCanonicalLabelId,
  buildCompositeCanvasGraph,
  computeDeterministicIdentityBridges,
  sanitizeGraphDataForTransport,
} from '../shared/multiSceneUtils';
import { isFullyQualifiedEntityProfile } from '../services/cacheQualification';
import { normalizeGraphData as normalizeClientGraphData, normalizeLabelId as normalizeClientLabelId } from '../services/artistCacheService';
import { normalizeGraphData as normalizeBackendGraphData, normalizeLabelId as normalizeBackendLabelId } from '../functions/src/services/curatorService';
import MusicGraph, {
  isMetadataLensNodeType,
  getMetadataMatchKey,
  computeMetadataCrossSceneSpotlight,
  isNodeFilteredOut,
  isLinkFilteredOut,
} from '../components/MusicGraph';
import {
  splitSentencesSafely,
  chunkOversizedProseParagraph,
  sanitizeZineEditorialMarkdown,
} from '../components/DetailsPanel';
import { ModalBackdrop } from '../components/ui/Dialog';
import { GraphData, Node, Link, ProjectScene } from '../types';

const readRepoFile = (relPath: string): string =>
  fs.readFileSync(path.resolve(__dirname, '..', relPath), 'utf8');

const makeScene = (index: number, overrides: Partial<ProjectScene>): ProjectScene => ({
  ...createEmptyScene(index),
  ...overrides,
});

describe('V48.0: Contextual Label Snippets, Tier 1 /genres/{genreId} & On-Demand Metadata Cross-Scene Lenses ([Law 49])', () => {
  // ── Part 1: Original Zero-Dependency Genre Normalization ──────────────────────
  describe('Part 1: Zero-Dependency normalizeGenreId() & formatGenreDisplayLabel()', () => {
    it('collapses spacing, hyphens, case, and scene prefixes into one canonical slug', () => {
      expect(normalizeGenreId('Hardcore Punk')).toBe('hardcore-punk');
      expect(normalizeGenreId('hardcore-punk')).toBe('hardcore-punk');
      expect(normalizeGenreId('  Hardcore   Punk  ')).toBe('hardcore-punk');
      expect(normalizeGenreId('scene-1::Hardcore Punk')).toBe('hardcore-punk');
      expect(normalizeGenreId('scene-2::crossover-thrash')).toBe('crossover-thrash');
    });

    it('folds diacritics and normalizes ampersand/connector forms cleanly', () => {
      expect(normalizeGenreId('Música Popular')).toBe('musica-popular');
      expect(normalizeGenreId('Yé-Yé')).toBe('ye-ye');
      expect(normalizeGenreId('R&B')).toBe('rnb');
      expect(normalizeGenreId('R & B')).toBe('rnb');
      expect(normalizeGenreId('Rhythm & Blues')).toBe('rnb');
      expect(normalizeGenreId('Rhythm and Blues')).toBe('rnb');
      expect(normalizeGenreId('Alternative R&B')).toBe('alternative-rnb');
      expect(normalizeGenreId('Contemporary R&B')).toBe('contemporary-rnb');
      expect(normalizeGenreId('Drum & Bass')).toBe('drum-and-bass');
      expect(normalizeGenreId('DnB')).toBe('drum-and-bass');
      expect(normalizeGenreId('Drum n Bass')).toBe('drum-and-bass');
      expect(normalizeGenreId('Rock & Roll')).toBe('rock-and-roll');
      expect(normalizeGenreId('Soul & Funk')).toBe('soul-and-funk');
    });

    it('extracts primary atomic segment from legacy slash-compound genre strings', () => {
      expect(normalizeGenreId('Emo / Post-Hardcore')).toBe('emo');
      expect(normalizeGenreId('Hardcore Punk / Metalcore')).toBe('hardcore-punk');
      expect(formatGenreDisplayLabel('Hardcore Punk / Metalcore')).toBe('Hardcore Punk');
    });

    it('maps safe orthographic and shorthand aliases without collapsing distinct subgenres', () => {
      expect(normalizeGenreId('NYHC')).toBe('new-york-hardcore');
      expect(normalizeGenreId('Alt-Rock')).toBe('alternative-rock');
      expect(normalizeGenreId('Posthardcore')).toBe('post-hardcore');
      expect(normalizeGenreId('Hiphop')).toBe('hip-hop');
      expect(normalizeGenreId('Lo-Fi')).toBe('lo-fi');
      expect(normalizeGenreId('Lofi')).toBe('lo-fi');
      expect(normalizeGenreId('Kpop')).toBe('k-pop');
      expect(normalizeGenreId('2step')).toBe('2-step');
      expect(normalizeGenreId('Punk')).toBe('punk-rock');
      expect(normalizeGenreId('Prog Rock')).toBe('progressive-rock');
      expect(normalizeGenreId('Psych Rock')).toBe('psychedelic-rock');

      // Strictly drops bare ambiguous 'prog' and 'psych' so distinct subgenres never mis-map
      expect(normalizeGenreId('prog')).toBe('prog');
      expect(normalizeGenreId('psych')).toBe('psych');

      // Distinct subgenres MUST remain distinct
      const hardcoreFamily = new Set([
        normalizeGenreId('Hardcore Punk'),
        normalizeGenreId('Post-Hardcore'),
        normalizeGenreId('Melodic Hardcore'),
        normalizeGenreId('Beatdown Hardcore'),
        normalizeGenreId('Metallic Hardcore'),
        normalizeGenreId('Crossover Thrash'),
        normalizeGenreId('New York Hardcore'),
        normalizeGenreId('Powerviolence'),
        normalizeGenreId('Hardcore'),
      ]);
      expect(hardcoreFamily.size).toBe(9);

      const emoFamily = new Set([
        normalizeGenreId('Emo'),
        normalizeGenreId('Midwest Emo'),
        normalizeGenreId('Screamo'),
      ]);
      expect(emoFamily.size).toBe(3);
    });

    it('passes unrecognized and emerging genres through cleanly for self-growing /genres/{genreId}', () => {
      expect(normalizeGenreId('Egg Punk')).toBe('egg-punk');
      expect(formatGenreDisplayLabel('Egg Punk')).toBe('Egg Punk');
      expect(normalizeGenreId('Sasscore')).toBe('sasscore');
      expect(formatGenreDisplayLabel('sasscore')).toBe('Sasscore');
      expect(normalizeGenreId('Post-Brexit Post-Punk')).toBe('post-brexit-post-punk');
      expect(formatGenreDisplayLabel('rnb')).toBe('R&B');
      expect(formatGenreDisplayLabel('drum-and-bass')).toBe('Drum & Bass');
      expect(formatGenreDisplayLabel('idm')).toBe('IDM');
      expect(formatGenreDisplayLabel('uk-garage')).toBe('UK Garage');
    });

    it('sanitizes genre descriptions removing em-dashes, citations, and enforcing length bounds', () => {
      expect(stripEmDashes('Fast riffs — urgent vocals – basement energy.')).toBe(
        'Fast riffs, urgent vocals, basement energy.'
      );
      // Strictly preserves Markdown single (\n) and double (\n\n) line breaks while stripping em-dashes & inline double spaces
      const multiParaMd =
        'Opening paragraph — with sharp rhythm.   Extra spaces.\r\n\r\n' +
        '* **The Smashing Pumpkins** built walls of fuzz.\n' +
        '* **Nine Inch Nails** fused industrial angst.\n' +
        '* **Sparklehorse** explored surreal chamber pop.\n\n\n' +
        'Closing paragraph — completely preserved.';
      expect(stripEmDashes(multiParaMd)).toBe(
        'Opening paragraph, with sharp rhythm. Extra spaces.\n\n' +
        '* **The Smashing Pumpkins** built walls of fuzz.\n' +
        '* **Nine Inch Nails** fused industrial angst.\n' +
        '* **Sparklehorse** explored surreal chamber pop.\n\n' +
        'Closing paragraph, completely preserved.'
      );
      const cleaned = sanitizeGenreDescription(
        '**Hardcore Punk** — stripped punk rock down to blistering tempos and barked vocals [1, 2].'
      );
      expect(cleaned).not.toContain('—');
      expect(cleaned).not.toContain('[1');
      expect(cleaned).not.toContain('**');
      expect(cleaned).toContain('Hardcore Punk');
      expect(sanitizeGenreDescription('Too short.')).toBe('');

      // Inline Markdown span protection in splitSentencesSafely & chunkOversizedProseParagraph:
      // 1) A 4-sentence (~515-char) paragraph with **Go! Beat** must count 4 sentences (NOT 5) and never split mid-bold (**Go! / Beat**.)
      const goBeatParagraph =
        'But the British ecosystem demanded something colder and more textured. ' +
        'While **Blur** anchored suburban **Britpop** satire on **Food**, the real innovation came from **Portishead** who were actively reinventing the Bristol underground, pulling **Trip Hop** into cinematic spaces through imprints like **Virgin** and **Go! Beat**. ' +
        'Radiohead absorbed that vinyl crackle, looking toward the abrasive modular synthesizer experiments of **Aphex Twin** on **Warp** to completely rewire their rhythm section. ' +
        'That studio alchemy turned guitar melancholy into stark nocturnal cinema.';
      expect(goBeatParagraph.length).toBeGreaterThan(480);
      expect(splitSentencesSafely(goBeatParagraph)).toHaveLength(4);
      const chunkedGoBeat = chunkOversizedProseParagraph(goBeatParagraph);
      expect(chunkedGoBeat).toBe(goBeatParagraph);
      expect(chunkedGoBeat).not.toContain('**Go!\n');

      // 2) Even in an oversized 5-sentence wall of text, paired **...** / *...* spans (**Go! Beat**, **Panic! at the Disco**, **Godspeed You! Black Emperor**, *What's the Story? Morning Glory*) never split mid-span
      const multiSpanWall =
        'Bristol imprints like **Go! Beat** forged nocturnal trip hop textures out of dusty vinyl loops. ' +
        'Across the Atlantic, **Panic! at the Disco** and **Godspeed You! Black Emperor** pushed theatrical pop and post rock to opposite extremes. ' +
        'Meanwhile *What\'s the Story? Morning Glory* dominated British charts while **R.E.M.** and **Warner Bros.** anchored stadium alternative rock. ' +
        'Experimental producers tore apart traditional verse chorus structures in favor of glacial ambient swells. ' +
        'By the end of the decade, underground scenes had rewritten mainstream rock vocabulary completely.';
      expect(multiSpanWall.length).toBeGreaterThan(480);
      expect(splitSentencesSafely(multiSpanWall)).toHaveLength(5);
      const chunkedMultiSpan = chunkOversizedProseParagraph(multiSpanWall);
      expect(chunkedMultiSpan).toContain('**Go! Beat**');
      expect(chunkedMultiSpan).toContain('**Panic! at the Disco**');
      expect(chunkedMultiSpan).toContain('**Godspeed You! Black Emperor**');
      expect(chunkedMultiSpan).toContain("*What's the Story? Morning Glory*");
      expect(chunkedMultiSpan).toContain('\n\n');

      // 3) Double-period cleanup in sanitizeZineEditorialMarkdown collapses **Warner Bros.**. -> **Warner Bros.** and **R.E.M.**. -> **R.E.M.** while preserving intentional ellipses (...)
      const abbrevDoubleDotZine =
        'They filtered dynamics through the cinematic stadium scale that **R.E.M.** perfected over at **Warner Bros.**.\n\n' +
        'That studio lineage echoed across **R.E.M.**. Later bands waited on **Warner Bros.**... and **forever...**.';
      const sanitizedDoubleDot = sanitizeZineEditorialMarkdown(abbrevDoubleDotZine);
      expect(sanitizedDoubleDot).toContain('over at **Warner Bros.**\n\n');
      expect(sanitizedDoubleDot).not.toMatch(/\*\*Warner Bros\.\*\*\.(?!\.)/);
      expect(sanitizedDoubleDot).toContain('across **R.E.M.** Later bands');
      expect(sanitizedDoubleDot).not.toContain('**R.E.M.**.');
      expect(sanitizedDoubleDot).toContain('**Warner Bros.**...');
      expect(sanitizedDoubleDot).toContain('**forever...**.');
    });

    it('evaluates Tier 1 /genres 365-day soft-expiry strictly from immutable createdAt', () => {
      const now = Date.now();
      expect(
        isGenreDocSoftExpired({ createdAt: now - 10 * 24 * 60 * 60 * 1000, updatedAt: now }, now)
      ).toBe(false);
      expect(
        isGenreDocSoftExpired({ createdAt: now - GENRE_SOFT_TTL_MS - 1000, updatedAt: now }, now)
      ).toBe(true);
      expect(
        isGenreDocSoftExpired({
          createdAt: { toMillis: () => now - GENRE_SOFT_TTL_MS - 5000 },
          updatedAt: { toMillis: () => now },
        }, now)
      ).toBe(true);
      expect(isGenreDocSoftExpired({}, now)).toBe(true);
    });
  });

  // ── Part 2: Infinite Genre Queue Loop Fix & Metadata Click Isolation ──────────
  describe('Part 2: Infinite Genre Queue Loop Fix & Client/Backend Genre Deduplication', () => {
    it('eliminates the infinite Firestore read loop on cache miss and excludes genre from App.tsx queue', () => {
      const appSrc = readRepoFile('App.tsx');

      // Queue candidate filter strictly excludes genre nodes
      expect(appSrc).toContain("(n.type === 'artist' || n.type === 'label') && (");
      expect(appSrc).not.toContain("(n.type === 'artist' || n.type === 'label' || n.type === 'genre')");

      // Cache miss inside while (retries < max && !success) exits via break; (never continue;)
      const missLogIdx = appSrc.indexOf('The background queue does not perform automated live synthesis. Skipping API fetch.');
      expect(missLogIdx).toBeGreaterThan(-1);
      const missSlice = appSrc.slice(missLogIdx, missLogIdx + 850);
      expect(missSlice).toContain('break;');
      expect(missSlice).not.toMatch(/setLoadingNodeIds\([^)]*\);\s*continue;/);

      // handleNodeClick strictly returns for non-entity metadata clicks without mutating selectedNode / activeNodeIds
      const handleClickIdx = appSrc.indexOf("const isEntityNode = node.type === 'artist' || node.type === 'label';");
      expect(handleClickIdx).toBeGreaterThan(-1);
      const nonEntityGuardSlice = appSrc.slice(handleClickIdx, handleClickIdx + 420);
      expect(nonEntityGuardSlice).toContain('if (!isEntityNode)');
      expect(nonEntityGuardSlice).not.toContain('setSelectedNode(node)');
      expect(nonEntityGuardSlice).not.toContain('setActiveNodeIds');
    });

    it('guards GraphPage.tsx so non-entity clicks never auto-expand DetailsPanel or pollute readNodeIds', () => {
      const graphPageSrc = readRepoFile('components/GraphPage.tsx');
      expect(graphPageSrc).toContain("if (node && node.type !== 'artist' && node.type !== 'label')");
      expect(graphPageSrc).toContain(
        "if (selectedNode && (selectedNode.type === 'artist' || selectedNode.type === 'label') && isDetailsPanelCollapsed)"
      );
    });

    it('deduplicates variant genre nodes across both client and backend normalizeGraphData while preserving narrativeSnippet', () => {
      const rawGraph: GraphData = {
        nodes: [
          { id: 'madball-us', type: 'artist', label: 'Madball', group: 1 },
          { id: 'sick-of-it-all-us', type: 'artist', label: 'Sick of It All', group: 1 },
          { id: 'Hardcore Punk', type: 'genre', label: 'Hardcore  Punk', group: 1, narrativeSnippet: 'Blistering speed and raw street conviction.' },
          { id: 'hardcore-punk', type: 'genre', label: 'hardcore-punk', group: 1 },
        ],
        links: [
          { source: 'madball-us', target: 'Hardcore Punk', value: 1 },
          { source: 'sick-of-it-all-us', target: 'hardcore-punk', value: 1 },
        ],
      };

      const clientNorm = normalizeClientGraphData(rawGraph);
      const clientGenres = clientNorm.nodes.filter(n => n.type === 'genre');
      expect(clientGenres).toHaveLength(1);
      expect(clientGenres[0].id).toBe('hardcore-punk');
      expect(clientGenres[0].label).toBe('Hardcore Punk');
      expect(clientGenres[0].narrativeSnippet).toBe('Blistering speed and raw street conviction.');
      expect(clientNorm.links).toHaveLength(2);
      expect(clientNorm.links.every(l => l.target === 'hardcore-punk')).toBe(true);

      const backendNorm = normalizeBackendGraphData(rawGraph);
      const backendGenres = backendNorm.nodes.filter(n => n.type === 'genre');
      expect(backendGenres).toHaveLength(1);
      expect(backendGenres[0].id).toBe('hardcore-punk');
      expect(backendGenres[0].label).toBe('Hardcore Punk');
      expect(backendGenres[0].narrativeSnippet).toBe('Blistering speed and raw street conviction.');
    });
  });

  // ── Part 3: Contextual Label Snippets, Edge Specificity & Step 4D Contracts ───
  describe('Part 3: Contextual Label Snippets, Qualification Gate & Step 4D /genres Pipeline', () => {
    it('enforces recommendationReason (>= 10 chars) for both Artists and Labels in isFullyQualifiedEntityProfile', () => {
      const baseLabel = {
        summary: 'Roadrunner Records launched metallic hardcore and heavy groove metal from underground clubs to global stages.',
        details: {
          genre: 'Hardcore Punk / Metal',
          origin: 'New York City, United States',
          founded: '1980',
          notableArtists: ['Madball', 'Biohazard', 'Type O Negative'],
        },
        discography: [],
        imageUrl: null,
        recommendationReason: 'Scaled raw New York hardcore and heavy metal rosters onto international stages.',
      };
      expect(isFullyQualifiedEntityProfile(baseLabel, true)).toBe(true);
      expect(isFullyQualifiedEntityProfile({ ...baseLabel, recommendationReason: '' }, true)).toBe(false);
      expect(isFullyQualifiedEntityProfile({ ...baseLabel, recommendationReason: 'Too short' }, true)).toBe(false);
    });

    it('provides Label-aware directional fallbacks and strips em-dashes in shared/linkContext.ts', () => {
      expect(
        sanitizeDirectionalLinkContext('issued seminal 90s LPs — defining the roster of', 'Roadrunner', 'Madball')
      ).toBe('issued seminal 90s LPs, defining the roster of');

      expect(
        resolveFallbackRelationContext({
          sourceNode: { id: 'roadrunner', type: 'label', label: 'Roadrunner' },
          targetNode: { id: 'madball-us', type: 'artist', label: 'Madball' },
        })
      ).toBe('issued key releases for');

      expect(
        resolveFallbackRelationContext({
          sourceNode: { id: 'madball-us', type: 'artist', label: 'Madball' },
          targetNode: { id: 'roadrunner', type: 'label', label: 'Roadrunner' },
        })
      ).toBe('released catalog recordings via');
    });

    it('matches Label snippets via normalizeCanonicalLabelId and preserves Label & Genre narrativeSnippet across Direct Hit & /z/:id transport', () => {
      expect(normalizeCanonicalLabelId('Roadrunner Records')).toBe('roadrunner');
      expect(normalizeCanonicalLabelId('Century Media Records')).toBe('century-media');

      // Single-source canonical label alias lockstep across shared, client cache, and backend curator
      for (const variant of ['Warner', 'Warner Records', 'Warner Bros.', 'Warner Bros. Records', 'Warner Brothers', 'Warner Music Group']) {
        expect(normalizeCanonicalLabelId(variant)).toBe('warner-bros');
        expect(normalizeClientLabelId(variant)).toBe('warner-bros');
        expect(normalizeBackendLabelId(variant)).toBe('warner-bros');
      }
      expect(normalizeCanonicalLabelId('Century Records')).toBe('century-media');
      // RCA / RCA Victor unambiguous alias collapse while preserving distinct imprints & labels
      for (const rcaVariant of ['RCA', 'RCA Records', 'RCA Victor', 'RCA Victor Records', 'RCA Victor Music']) {
        expect(normalizeCanonicalLabelId(rcaVariant)).toBe('rca');
        expect(normalizeClientLabelId(rcaVariant)).toBe('rca');
        expect(normalizeBackendLabelId(rcaVariant)).toBe('rca');
      }
      expect(normalizeCanonicalLabelId('RCA Red Seal')).toBe('rca-red-seal');
      expect(normalizeCanonicalLabelId('RCA Camden')).toBe('rca-camden');
      expect(normalizeCanonicalLabelId('RCA Nashville')).toBe('rca-nashville');
      expect(normalizeCanonicalLabelId('Victor')).toBe('victor');
      expect(normalizeCanonicalLabelId('Island')).not.toBe(normalizeCanonicalLabelId('Def Jam'));
      expect(normalizeCanonicalLabelId('Columbia')).not.toBe(normalizeCanonicalLabelId('Epic'));
      // Distinct Warner imprints MUST NEVER over-merge
      expect(normalizeCanonicalLabelId('Warner Classics')).toBe('warner-classics');
      expect(normalizeCanonicalLabelId('Warner Chappell')).toBe('warner-chappell');
      expect(normalizeClientLabelId('Warner Classics')).toBe('warner-classics');
      expect(normalizeBackendLabelId('Warner Chappell')).toBe('warner-chappell');

      const scene1: ProjectScene = makeScene(0, {
        id: 'scene-1',
        sceneId: 'scene-1',
        title: 'Madball',
        seedArtists: 'Madball',
        seedIds: ['madball-us'],
        artistSnippets: {
          roadrunner: 'Roadrunner scaled metallic New York hardcore out of clubs into global heavy music distribution.',
        },
        graphData: {
          nodes: [
            { id: 'madball-us', type: 'artist', label: 'Madball', group: 1 },
            { id: 'roadrunner', type: 'label', label: 'Roadrunner Records', group: 1 },
            {
              id: 'hardcore-punk',
              type: 'genre',
              label: 'Hardcore Punk',
              group: 1,
              narrativeSnippet: 'Blistering tempos, shouted conviction, and tight DIY club energy born out of late 70s punk.',
            },
          ],
          links: [
            { source: 'madball-us', target: 'roadrunner', value: 1, forwardContext: 'issued seminal 90s LPs on', inverseContext: 'championed the raw debut records of' },
            { source: 'madball-us', target: 'hardcore-punk', value: 1 },
          ],
        },
      });

      const composite = buildCompositeCanvasGraph([scene1], [], []);
      const labelNode = composite.nodes.find(n => n.type === 'label');
      const genreNode = composite.nodes.find(n => n.type === 'genre');
      expect(labelNode?.narrativeSnippet).toContain('Roadrunner scaled metallic New York hardcore');
      expect(genreNode?.narrativeSnippet).toContain('Blistering tempos');

      // Direct Hit / /z/:id serializer preserves narrativeSnippet and directional edge contexts 1:1
      const transported = sanitizeGraphDataForTransport(composite);
      expect(transported.nodes.find(n => n.type === 'label')?.narrativeSnippet).toBe(labelNode?.narrativeSnippet);
      expect(transported.nodes.find(n => n.type === 'genre')?.narrativeSnippet).toBe(genreNode?.narrativeSnippet);
      expect(transported.links[0].forwardContext).toBe('issued seminal 90s LPs on');
    });

    it('keeps resting cross-scene bridges strictly limited to Artists & Labels while matching Label suffixes', () => {
      const scene1: ProjectScene = makeScene(0, {
        id: 'scene-1',
        sceneId: 'scene-1',
        title: 'Madball',
        seedArtists: 'Madball',
        graphData: {
          nodes: [
            { id: 'madball-us', type: 'artist', label: 'Madball', group: 1 },
            { id: 'roadrunner', type: 'label', label: 'Roadrunner', group: 1 },
            { id: 'hardcore-punk', type: 'genre', label: 'Hardcore Punk', group: 1 },
            { id: '1988', type: 'founded', label: '1988', group: 1 },
            { id: 'united-states', type: 'country', label: 'United States', group: 1 },
          ],
          links: [],
        },
      });
      const scene2: ProjectScene = makeScene(1, {
        id: 'scene-2',
        sceneId: 'scene-2',
        title: 'Biohazard',
        seedArtists: 'Biohazard',
        graphData: {
          nodes: [
            { id: 'biohazard-us', type: 'artist', label: 'Biohazard', group: 1 },
            { id: 'roadrunner-records', type: 'label', label: 'Roadrunner Records', group: 1 },
            { id: 'hardcore-punk', type: 'genre', label: 'Hardcore Punk', group: 1 },
            { id: '1988', type: 'founded', label: '1988', group: 1 },
            { id: 'usa', type: 'country', label: 'USA', group: 1 },
          ],
          links: [],
        },
      });

      const restingBridges = computeDeterministicIdentityBridges([scene1, scene2]);
      expect(restingBridges).toHaveLength(1);
      expect(restingBridges[0].sourceNodeId).toBe('scene-1::roadrunner');
      expect(restingBridges[0].targetNodeId).toBe('scene-2::roadrunner-records');
      expect(restingBridges[0].forwardContext).toContain('shared label roster');

      // Warner Bros. (Scene 1) <-> Warner (Scene 2) resolves to one deterministic identity bridge
      const warnerS1 = makeScene(0, {
        id: 'scene-1',
        sceneId: 'scene-1',
        title: 'Radiohead',
        seedArtists: 'Radiohead',
        graphData: {
          nodes: [{ id: 'warner-bros', type: 'label', label: 'Warner Bros.', group: 1 }],
          links: [],
        },
      });
      const warnerS2 = makeScene(1, {
        id: 'scene-2',
        sceneId: 'scene-2',
        title: 'Muse',
        seedArtists: 'Muse',
        graphData: {
          nodes: [{ id: 'warner', type: 'label', label: 'Warner', group: 1 }],
          links: [],
        },
      });
      const warnerBridges = computeDeterministicIdentityBridges([warnerS1, warnerS2]);
      expect(warnerBridges).toHaveLength(1);
      expect(warnerBridges[0].sourceNodeId).toBe('scene-1::warner-bros');
      expect(warnerBridges[0].targetNodeId).toBe('scene-2::warner');
    });

    it('wires Column 2 atomic genre rules, Step 3 labelRosterLines + normalizeLabelId, and non-fatal Step 4D /genres hydration', () => {
      const curatorSrc = readRepoFile('functions/src/services/curatorService.ts');
      const workerSrc = readRepoFile('functions/src/processCurationJob.ts');
      const fastTrackSrc = readRepoFile('functions/src/executeCurationPipeline.ts');

      // Column 2 atomic genre & specific label edge prompt directives
      expect(curatorSrc).toContain('ATOMIC GENRE RULE: Emit strictly ONE atomic genre per');
      expect(curatorSrc).toContain("NEVER use generic filler like 'releases music on', 'released albums by', or 'signed to'");

      // Step 3 labelRosterLines, Tone of Voice, and explicit paragraph/list-termination rules
      expect(curatorSrc).toContain('labelRosterLines?: string[]');
      expect(curatorSrc).toContain('MANDATORY LABEL COVERAGE');
      expect(curatorSrc).toContain('2–4 sentences per paragraph separated by a blank line');
      expect(curatorSrc).toContain('always follow the final bullet item with a blank line before resuming prose');
      expect(curatorSrc).toContain('export const hydrateGenresBatchBackend');
      expect(curatorSrc).toContain('ThinkingLevel.LOW');

      // Worker Step 3 & Step 4D wiring + immutable createdAt + graceful degradation
      expect(workerSrc).toContain('labelRosterLines');
      expect(workerSrc).toContain('normalizeLabelId(n.label || n.id)');
      expect(workerSrc).toContain('Step 4D: Tier 1 /genres/{genreId} Batched Hydration');
      expect(workerSrc).toContain('db.getAll(...genreRefs)');
      expect(workerSrc).toContain('isGenreDocSoftExpired(docData)');
      expect(workerSrc).toContain('Step 4D (/genres) non-fatal degradation');
      expect(fastTrackSrc).toContain('normalizeGenreId(n.label || n.id)');
    });
  });

  // ── Part 4: Security Rules & Zero-Em-Dash Governance ──────────────────────────
  describe('Part 4: Server-Write-Only /genres/{genreId} Rules & Zero-Em-Dash Governance', () => {
    it('enforces server-write-only Tier 1 /genres/{genreId} rules in firestore.rules', () => {
      const rulesSrc = readRepoFile('firestore.rules');
      const genresSlice = rulesSrc.slice(
        rulesSrc.indexOf('match /genres/{genreId}'),
        rulesSrc.indexOf('match /curationJobs/{jobId}')
      );
      expect(genresSlice).toContain('allow read: if true;');
      expect(genresSlice).toContain('allow create, update: if false;');
      expect(genresSlice).toContain('allow delete: if isAdmin();');
    });

    it('enforces zero em-dashes in Law 49 and V48 HelpPage user copy', () => {
      const truthSrc = readRepoFile('architecture_truth.md');
      const law49Slice = truthSrc.slice(truthSrc.indexOf('### 49.'));
      expect(law49Slice).toContain('Contextual Label Snippets');
      expect(law49Slice).not.toContain('—');

      const helpSrc = readRepoFile('components/HelpPage.tsx');
      expect(helpSrc).toContain('pin its snippet on the map');
      expect(helpSrc).toContain('locking cross-scene highlights for Genre, Origin, and Founded');
      expect(helpSrc).not.toContain('—');
    });
  });

  // ── Part 5: On-Demand Metadata Cross-Scene Spotlight, Arcs & Live Tooltips ────
  describe('Part 5: On-Demand Metadata Yellow Cross-Scene Arcs, Pin Lifecycle & Label Tooltips', () => {
    const buildMultiSceneFixtures = (): { data: GraphData; scenes: ProjectScene[] } => {
      const nodes: Node[] = [
        { id: 'scene-1::madball-us', canonicalId: 'madball-us', sceneId: 'scene-1', sceneIndex: 0, type: 'artist', label: 'Madball', isSeed: true, isSceneSeed: true, group: 1, x: 1000, y: 1000, fx: 1000, fy: 1000 },
        { id: 'scene-1::sick-of-it-all-us', canonicalId: 'sick-of-it-all-us', sceneId: 'scene-1', sceneIndex: 0, type: 'artist', label: 'Sick of It All', group: 1, x: 1120, y: 1000, fx: 1120, fy: 1000 },
        { id: 'scene-1::roadrunner', canonicalId: 'roadrunner', sceneId: 'scene-1', sceneIndex: 0, type: 'label', label: 'Roadrunner', group: 1, x: 1050, y: 1120, fx: 1050, fy: 1120, narrativeSnippet: 'Roadrunner brought raw New York metallic hardcore into global heavy distribution.' },
        { id: 'scene-1::hardcore-punk', canonicalId: 'hardcore-punk', sceneId: 'scene-1', sceneIndex: 0, type: 'genre', label: 'Hardcore Punk', group: 1, x: 960, y: 1120, fx: 960, fy: 1120, narrativeSnippet: 'Blistering tempos, stripped-down riffs, and urgent DIY club energy forged out of late 70s punk.' },
        { id: 'scene-1::1980', canonicalId: '1980', sceneId: 'scene-1', sceneIndex: 0, type: 'founded', label: '1980', group: 1, x: 940, y: 920, fx: 940, fy: 920 },
        { id: 'scene-1::usa', canonicalId: 'usa', sceneId: 'scene-1', sceneIndex: 0, type: 'country', label: 'USA', group: 1, x: 1080, y: 900, fx: 1080, fy: 900 },

        { id: 'scene-2::bad-religion-us', canonicalId: 'bad-religion-us', sceneId: 'scene-2', sceneIndex: 1, type: 'artist', label: 'Bad Religion', isSeed: true, isSceneSeed: true, group: 1, x: 2050, y: 1000, fx: 2050, fy: 1000 },
        { id: 'scene-2::biohazard-us', canonicalId: 'biohazard-us', sceneId: 'scene-2', sceneIndex: 1, type: 'artist', label: 'Biohazard', group: 1, x: 2170, y: 1000, fx: 2170, fy: 1000 },
        { id: 'scene-2::roadrunner', canonicalId: 'roadrunner', sceneId: 'scene-2', sceneIndex: 1, type: 'label', label: 'Roadrunner', group: 1, x: 2100, y: 1120, fx: 2100, fy: 1120 },
        { id: 'scene-2::hardcore-punk', canonicalId: 'hardcore-punk', sceneId: 'scene-2', sceneIndex: 1, type: 'genre', label: 'hardcore-punk', group: 1, x: 2010, y: 1120, fx: 2010, fy: 1120 },
        { id: 'scene-2::1980', canonicalId: '1980', sceneId: 'scene-2', sceneIndex: 1, type: 'founded', label: '1980', group: 1, x: 1990, y: 920, fx: 1990, fy: 920 },
        { id: 'scene-2::united-states', canonicalId: 'united-states', sceneId: 'scene-2', sceneIndex: 1, type: 'country', label: 'United States', group: 1, x: 2130, y: 900, fx: 2130, fy: 900 },
      ];

      const links: Link[] = [
        { source: 'scene-1::madball-us', target: 'scene-1::roadrunner', value: 1, forwardContext: 'issued seminal 90s LPs on', inverseContext: 'championed the raw debut records of' },
        { source: 'scene-1::madball-us', target: 'scene-1::hardcore-punk', value: 1 },
        { source: 'scene-1::sick-of-it-all-us', target: 'scene-1::hardcore-punk', value: 1 },
        { source: 'scene-1::madball-us', target: 'scene-1::1980', value: 1 },
        { source: 'scene-1::madball-us', target: 'scene-1::usa', value: 1 },

        { source: 'scene-2::bad-religion-us', target: 'scene-2::hardcore-punk', value: 1 },
        { source: 'scene-2::bad-religion-us', target: 'scene-2::1980', value: 1 },
        { source: 'scene-2::biohazard-us', target: 'scene-2::1980', value: 1 },
        { source: 'scene-2::bad-religion-us', target: 'scene-2::united-states', value: 1 },
        // Scene 2 Label link with intentionally missing forward/inverseContext to verify own-scene rationale fallback
        { source: 'scene-2::roadrunner', target: 'scene-2::biohazard-us', value: 1 },
        // Cross-scene resting identity bridge for Roadrunner
        {
          source: 'scene-1::roadrunner',
          target: 'scene-2::roadrunner',
          value: 1,
          isCrossSceneBridge: true,
          bridgeType: 'identity',
          sourceSceneId: 'scene-1',
          targetSceneId: 'scene-2',
          forwardContext: 'anchors both scenes through shared label roster with',
          inverseContext: 'anchors both scenes through shared label roster with',
        },
      ];

      const scenes: ProjectScene[] = [
        makeScene(0, {
          id: 'scene-1',
          sceneId: 'scene-1',
          title: 'NYHC',
          seedArtists: 'Madball',
          synthesisRationale: 'Scene 1 essay: **Roadrunner** and **Madball** ruled Manhattan basements.',
          graphData: { nodes: nodes.slice(0, 6), links: links.slice(0, 5) },
        }),
        makeScene(1, {
          id: 'scene-2',
          sceneId: 'scene-2',
          title: 'Crossover',
          seedArtists: 'Bad Religion',
          synthesisRationale: 'Scene 2 essay: **Roadrunner** propelled **Biohazard** across European metal festivals.',
          graphData: { nodes: nodes.slice(6), links: links.slice(5, 10) },
        }),
      ];

      return {
        data: { nodes, links, synthesisRationale: scenes[0].synthesisRationale },
        scenes,
      };
    };

    it('classifies metadata lens node types and canonical match keys across aliases', () => {
      expect(isMetadataLensNodeType('genre')).toBe(true);
      expect(isMetadataLensNodeType('founded')).toBe(true);
      expect(isMetadataLensNodeType('country')).toBe(true);
      expect(isMetadataLensNodeType('artist')).toBe(false);
      expect(isMetadataLensNodeType('label')).toBe(false);

      expect(getMetadataMatchKey({ id: 'scene-1::usa', type: 'country', label: 'USA' })).toBe('us');
      expect(getMetadataMatchKey({ id: 'scene-2::united-states', type: 'country', label: 'United States' })).toBe('us');
      expect(getMetadataMatchKey({ id: 'scene-1::uk', type: 'country', label: 'UK' })).toBe('gb');
      expect(getMetadataMatchKey({ id: 'scene-2::united-kingdom', type: 'country', label: 'United Kingdom' })).toBe('gb');
      expect(getMetadataMatchKey({ id: 'scene-1::1980', type: 'founded', label: '1980' })).toBe('1980');
      expect(getMetadataMatchKey({ id: 'scene-1::nyhc', type: 'genre', label: 'NYHC' })).toBe('new-york-hardcore');
      expect(getMetadataMatchKey({ id: 'scene-2::new-york-hardcore', type: 'genre', label: 'New York Hardcore' })).toBe('new-york-hardcore');
    });

    it('computes accurate cross-scene spotlights, star-topology arc targets, count cues, and dimmed-scene exclusions', () => {
      const { data } = buildMultiSceneFixtures();

      // Founded 1980: 3 artists (Madball, Bad Religion, Biohazard) across 2 scenes
      const founded1980 = data.nodes.find(n => n.id === 'scene-1::1980')!;
      const foundedSpot = computeMetadataCrossSceneSpotlight(founded1980, data.nodes, data.links, new Set());
      expect(foundedSpot.crossSceneTargets.map(n => n.id)).toEqual(['scene-2::1980']);
      expect(foundedSpot.uniqueArtistCount).toBe(3);
      expect(foundedSpot.sceneCount).toBe(2);
      expect(foundedSpot.countCue).toBe('3 artists across 2 scenes');

      // Origin USA <-> United States across 2 scenes
      const originUsa = data.nodes.find(n => n.id === 'scene-1::usa')!;
      const originSpot = computeMetadataCrossSceneSpotlight(originUsa, data.nodes, data.links, new Set());
      expect(originSpot.crossSceneTargets.map(n => n.id)).toEqual(['scene-2::united-states']);
      expect(originSpot.uniqueArtistCount).toBe(2);
      expect(originSpot.countCue).toBe('2 artists across 2 scenes');

      // Genre Hardcore Punk <-> hardcore-punk across 2 scenes
      const genreHc = data.nodes.find(n => n.id === 'scene-1::hardcore-punk')!;
      const genreSpot = computeMetadataCrossSceneSpotlight(genreHc, data.nodes, data.links, new Set());
      expect(genreSpot.crossSceneTargets.map(n => n.id)).toEqual(['scene-2::hardcore-punk']);
      expect(genreSpot.uniqueArtistCount).toBe(3);
      expect(genreSpot.countCue).toBe('3 artists across 2 scenes');

      // Dimming scene-2 excludes scene-2 sibling, drops cross-scene arc, and switches cue to "in this scene"
      const dimmedSpot = computeMetadataCrossSceneSpotlight(founded1980, data.nodes, data.links, new Set(['scene-2']));
      expect(dimmedSpot.crossSceneTargets).toHaveLength(0);
      expect(dimmedSpot.uniqueArtistCount).toBe(1);
      expect(dimmedSpot.sceneCount).toBe(1);
      expect(dimmedSpot.countCue).toBe('1 artist in this scene');

      // Duplicate dimming of scene-2::1980 likewise excludes scene-2 sibling and drops transient cross-scene arc
      const dupDimmedSpot = computeMetadataCrossSceneSpotlight(
        founded1980,
        data.nodes,
        data.links,
        new Set(),
        new Set(['scene-2::1980'])
      );
      expect(dupDimmedSpot.crossSceneTargets).toHaveLength(0);
      expect(dupDimmedSpot.uniqueArtistCount).toBe(1);
      expect(dupDimmedSpot.sceneCount).toBe(1);
      expect(dupDimmedSpot.countCue).toBe('1 artist in this scene');
    });

    describe('Live <MusicGraph> DOM Interactions (Desktop & Mobile)', () => {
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

      const baseLegend = {
        seed: { label: 'Root Artist', shape: <span /> },
        recommended: { label: 'Artist', shape: <span /> },
        label: { label: 'Label', shape: <span /> },
        genre: { label: 'Genre', shape: <span /> },
        country: { label: 'Origin', shape: <span /> },
        founded: { label: 'Founded', shape: <span /> },
      };
      const allFilters = { seed: true, recommended: true, label: true, genre: true, country: true, founded: true };
      const legendOrder: Array<'seed' | 'recommended' | 'label' | 'genre' | 'country' | 'founded'> = [
        'seed', 'recommended', 'label', 'genre', 'country', 'founded',
      ];

      it('pins Genre on click with yellow transient arc + description + count cue, never calls onNodeClick, and unpins on Escape', async () => {
        const { data, scenes } = buildMultiSceneFixtures();
        const onNodeClick = vi.fn();

        const { container } = render(
          <MusicGraph
            data={data}
            libraryArtists={[]}
            seedArtists={['Madball', 'Bad Religion']}
            onNodeClick={onNodeClick}
            selectedNode={null}
            isSmallScreen={false}
            activeFilters={allFilters}
            searchQuery=""
            setSearchQuery={vi.fn()}
            toggleFilter={vi.fn()}
            legendConfig={baseLegend}
            legendOrder={legendOrder}
            scenes={scenes}
            activeSceneId="scene-1"
          />
        );

        let genreEl: Element | undefined;
        await waitFor(() => {
          const nodeEls = Array.from(container.querySelectorAll('g.node-element'));
          genreEl = nodeEls.find(el => el.textContent?.includes('Hardcore Punk'));
          expect(genreEl).toBeTruthy();
        });

        fireEvent.click(genreEl!);
        expect(onNodeClick).not.toHaveBeenCalled();

        // Tooltip displays Genre name, count cue, and /genres/{id} description without instructional clutter or em-dashes
        const tooltip = await screen.findByTestId('musicgraph-desktop-hover-tooltip');
        expect(tooltip.textContent).toContain('Hardcore Punk');
        expect(tooltip.textContent).toContain('3 artists across 2 scenes');
        expect(tooltip.textContent).toContain('Blistering tempos, stripped-down riffs');
        expect(tooltip.textContent).not.toContain('Pinned · Esc');
        expect(tooltip.textContent).not.toContain('—');
        // Pinned desktop metadata tooltip is interactive (pointer-events: auto) with a permanent pr-8 gutter,
        // inner-scroll px-3.5 py-2.5 (unclipped × hover corners), and absolute × button
        expect(tooltip).toHaveStyle({ pointerEvents: 'auto' });
        expect(tooltip.className).not.toContain('px-3.5');
        expect(tooltip.className).not.toContain('py-2.5');
        const metaScrollWrapper = tooltip.firstElementChild as HTMLElement;
        expect(metaScrollWrapper.className).toContain('overflow-y-auto');
        expect(metaScrollWrapper.className).toContain('px-3.5');
        expect(metaScrollWrapper.className).toContain('py-2.5');
        const pinCloseBtn = screen.getByRole('button', { name: 'Close snippet' });
        expect(pinCloseBtn).toBeInTheDocument();
        expect(pinCloseBtn.className).toContain('absolute');
        expect(pinCloseBtn.parentElement?.className).toContain('relative');
        expect(pinCloseBtn.parentElement?.className).toContain('pr-8');

        // Transient yellow cross-scene arc rendered inside .link-group
        const metadataArcs = container.querySelectorAll('path.metadata-bridge-line');
        expect(metadataArcs.length).toBe(1);
        expect(metadataArcs[0].getAttribute('stroke')).toBe('#F6E468');

        // Pinned Metadata node renders #F6E468 halo ring matching selected Entities
        await waitFor(() => {
          const halo = genreEl!.querySelector('circle.node-halo');
          expect(halo?.getAttribute('stroke')).toBe('rgba(246, 228, 104, 0.85)');
          expect(halo?.getAttribute('stroke-width')).toBe('2');
        });

        // Locked-pin hover isolation: brushing neighboring nodes while pinned must NOT hijack tooltip or arcs
        const nodeElsNow = Array.from(container.querySelectorAll('g.node-element'));
        const roadrunnerNeighbor = nodeElsNow.find(el => el.textContent?.includes('Roadrunner'))!;
        const foundedNeighbor = nodeElsNow.find(el => el.textContent?.includes('1980'))!;
        fireEvent.mouseEnter(roadrunnerNeighbor);
        fireEvent.mouseLeave(roadrunnerNeighbor);
        fireEvent.mouseEnter(foundedNeighbor);
        fireEvent.mouseLeave(foundedNeighbor);
        const lockedMetaTooltip = screen.getByTestId('musicgraph-desktop-hover-tooltip');
        expect(lockedMetaTooltip.textContent).toContain('Hardcore Punk');
        expect(lockedMetaTooltip.textContent).not.toContain('Roadrunner');
        expect(screen.getByRole('button', { name: 'Close snippet' })).toBeInTheDocument();
        expect(container.querySelectorAll('path.metadata-bridge-line').length).toBe(1);

        // Clicking a different Metadata node while pinned transfers the pin cleanly without calling onNodeClick
        fireEvent.click(foundedNeighbor);
        expect(onNodeClick).not.toHaveBeenCalled();
        await waitFor(() => {
          const transferredTooltip = screen.getByTestId('musicgraph-desktop-hover-tooltip');
          expect(transferredTooltip.textContent).toContain('1980');
          expect(transferredTooltip.textContent).not.toContain('Hardcore Punk');
          expect(screen.getByRole('button', { name: 'Close snippet' })).toBeInTheDocument();
        });
        // Transfer pin back to Hardcore Punk before testing × and Escape dismissal
        fireEvent.click(genreEl!);
        await waitFor(() => {
          expect(screen.getByTestId('musicgraph-desktop-hover-tooltip').textContent).toContain('Hardcore Punk');
        });

        // Clicking × on pinned metadata tooltip unpins cleanly; re-pin then Escape also unpins cleanly
        fireEvent.click(screen.getByRole('button', { name: 'Close snippet' }));
        await waitFor(() => {
          expect(screen.queryByTestId('musicgraph-desktop-hover-tooltip')).toBeNull();
          expect(container.querySelectorAll('path.metadata-bridge-line').length).toBe(0);
        });
        fireEvent.click(genreEl!);
        await screen.findByTestId('musicgraph-desktop-hover-tooltip');

        // ModalBackdrop portals to document.body (escaping local z-10 wrappers), suppresses default z-[100] when custom z-* is passed, and blocks background Escape dismissal
        const stackedModal = render(
          <div className="absolute inset-0 z-10" data-testid="local-z10-trap">
            <ModalBackdrop className="z-[2000]">
              <span>Style Profiles</span>
            </ModalBackdrop>
          </div>
        );
        const modalBackdrop = document.querySelector('[data-modal-backdrop="true"]') as HTMLElement | null;
        expect(modalBackdrop).not.toBeNull();
        expect(modalBackdrop?.parentElement).toBe(document.body);
        expect(stackedModal.getByTestId('local-z10-trap').contains(modalBackdrop)).toBe(false);
        expect(modalBackdrop?.className).toContain('z-[2000]');
        expect(modalBackdrop?.className).toContain('print:hidden');
        expect(modalBackdrop?.className).not.toContain('z-[100]');

        // Escape must NOT dismiss the pinned tooltip while a modal backdrop is mounted
        fireEvent.keyDown(window, { key: 'Escape' });
        expect(screen.getByTestId('musicgraph-desktop-hover-tooltip')).toBeInTheDocument();
        stackedModal.unmount();

        // Custom z-[1000] (e.g. Delete Account) suppresses default z-[100] to avoid Tailwind v4 cascade collision; omitted z-* keeps default z-[100]
        const z1000Modal = render(
          <ModalBackdrop className="z-[1000]">
            <span>Delete Account</span>
          </ModalBackdrop>
        );
        const z1000Backdrop = document.querySelector('[data-modal-backdrop="true"]') as HTMLElement | null;
        expect(z1000Backdrop?.className).toContain('z-[1000]');
        expect(z1000Backdrop?.className).not.toContain('z-[100]');
        z1000Modal.unmount();

        const defaultModal = render(
          <ModalBackdrop>
            <span>Default Modal</span>
          </ModalBackdrop>
        );
        const defaultBackdrop = document.querySelector('[data-modal-backdrop="true"]') as HTMLElement | null;
        expect(defaultBackdrop?.className).toContain('z-[100]');
        defaultModal.unmount();

        // Escape must NOT dismiss the pinned tooltip while a Zine overlay is mounted
        const zineOverlay = document.createElement('div');
        zineOverlay.setAttribute('data-zine-overlay', 'true');
        document.body.appendChild(zineOverlay);
        fireEvent.keyDown(window, { key: 'Escape' });
        expect(screen.getByTestId('musicgraph-desktop-hover-tooltip')).toBeInTheDocument();
        document.body.removeChild(zineOverlay);

        // Escape unpins lens cleanly, removes transient yellow arcs, and clears halo ring
        fireEvent.keyDown(window, { key: 'Escape' });
        await waitFor(() => {
          expect(screen.queryByTestId('musicgraph-desktop-hover-tooltip')).toBeNull();
          expect(container.querySelectorAll('path.metadata-bridge-line').length).toBe(0);
          const halo = genreEl!.querySelector('circle.node-halo');
          expect(halo?.getAttribute('stroke')).toBe('transparent');
          expect(halo?.getAttribute('stroke-width')).toBe('0');
        });
      });

      it('renders cue-only Founded tooltip (zero filler prose), toggles off on re-click, and canvas click unpins without disturbing active Deep Cut', async () => {
        const { data, scenes } = buildMultiSceneFixtures();
        const onNodeClick = vi.fn();

        const { container } = render(
          <MusicGraph
            data={data}
            libraryArtists={[]}
            seedArtists={['Madball', 'Bad Religion']}
            onNodeClick={onNodeClick}
            selectedNode={data.nodes[0]}
            isSmallScreen={false}
            activeFilters={allFilters}
            searchQuery=""
            setSearchQuery={vi.fn()}
            toggleFilter={vi.fn()}
            legendConfig={baseLegend}
            legendOrder={legendOrder}
            scenes={scenes}
            activeSceneId="scene-1"
          />
        );

        let foundedEl: Element | undefined;
        let originEl: Element | undefined;
        await waitFor(() => {
          const els = Array.from(container.querySelectorAll('g.node-element'));
          foundedEl = els.find(el => el.textContent?.includes('1980'));
          originEl = els.find(el => el.textContent?.includes('USA'));
          expect(foundedEl).toBeTruthy();
          expect(originEl).toBeTruthy();
        });

        fireEvent.click(foundedEl!);
        expect(onNodeClick).not.toHaveBeenCalled();

        const tooltip = await screen.findByTestId('musicgraph-desktop-hover-tooltip');
        expect(tooltip.textContent).toContain('1980');
        expect(tooltip.textContent).toContain('3 artists across 2 scenes');
        expect(tooltip.querySelectorAll('p').length).toBe(0); // Zero filler prose paragraph

        // Re-click toggles pin off cleanly
        fireEvent.click(foundedEl!);
        await waitFor(() => {
          expect(screen.queryByTestId('musicgraph-desktop-hover-tooltip')).toBeNull();
        });

        // Pin Origin ("USA" matching "United States" across Scene 2), then click canvas background:
        // must unpin metadata WITHOUT calling onNodeClick(null)
        fireEvent.click(originEl!);
        const originTooltip = await screen.findByTestId('musicgraph-desktop-hover-tooltip');
        expect(originTooltip.textContent).toContain('USA');
        expect(originTooltip.textContent).toContain('2 artists across 2 scenes');
        expect(container.querySelectorAll('path.metadata-bridge-line').length).toBe(1);

        const svgEl = container.querySelector('svg')!;
        fireEvent.click(svgEl);
        await waitFor(() => {
          expect(screen.queryByTestId('musicgraph-desktop-hover-tooltip')).toBeNull();
          expect(container.querySelectorAll('path.metadata-bridge-line').length).toBe(0);
        });
        expect(onNodeClick).not.toHaveBeenCalled();
      });

      it('renders 2-zone contextual Label tooltip with cross-scene bridge prioritized first and Scene 2 own-scene fallback rationale', async () => {
        const { data, scenes } = buildMultiSceneFixtures();
        const detailsCache = new Map();
        detailsCache.set('roadrunner', {
          summary: 'Roadrunner global summary.',
          recommendationReason: 'Global fallback reason for Roadrunner.',
        });

        const { container, rerender } = render(
          <MusicGraph
            data={data}
            libraryArtists={[]}
            seedArtists={['Madball', 'Bad Religion']}
            onNodeClick={vi.fn()}
            selectedNode={null}
            isSmallScreen={false}
            activeFilters={allFilters}
            searchQuery=""
            setSearchQuery={vi.fn()}
            toggleFilter={vi.fn()}
            legendConfig={baseLegend}
            legendOrder={legendOrder}
            scenes={scenes}
            activeSceneId="scene-1"
            detailsCache={detailsCache}
          />
        );

        let labelEls: Element[] = [];
        await waitFor(() => {
          labelEls = Array.from(container.querySelectorAll('g.node-element')).filter(
            el => el.textContent?.includes('Roadrunner')
          );
          expect(labelEls.length).toBe(2);
        });

        // Hover Scene 1 Roadrunner: scene narrativeSnippet + bridge bullet first + specific artist context
        fireEvent.mouseEnter(labelEls[0]);
        const tooltip1 = await screen.findByTestId('musicgraph-desktop-hover-tooltip');
        // Hover-only desktop preview stays transient: pointer-events: none, NO × button, AND permanent pr-8 zero-reflow gutter
        expect(tooltip1).toHaveStyle({ pointerEvents: 'none' });
        expect(screen.queryByRole('button', { name: 'Close snippet' })).toBeNull();
        expect(tooltip1.querySelector('.pr-8')).toBeTruthy();
        expect(tooltip1.textContent).toContain('Roadrunner brought raw New York metallic hardcore');
        expect(tooltip1.textContent).toContain('Anchors both scenes through shared label roster with');
        expect(tooltip1.textContent).toContain('Championed the raw debut records of');
        expect(tooltip1.textContent).toContain('Madball');
        // Bridge bullet appears BEFORE intra-scene artist bullet
        const bridgePos = tooltip1.textContent!.indexOf('Anchors both scenes');
        const artistPos = tooltip1.textContent!.indexOf('Championed the raw debut');
        expect(bridgePos).toBeLessThan(artistPos);

        // Hover Scene 2 Roadrunner (missing scene snippet -> global recommendationReason fallback; missing edge context -> Scene 2 essay fallback)
        fireEvent.mouseEnter(labelEls[1]);
        await waitFor(() => {
          const tooltip2 = screen.getByTestId('musicgraph-desktop-hover-tooltip');
          expect(tooltip2.textContent).toContain('Global fallback reason for Roadrunner.');
          expect(tooltip2.textContent).toContain('Biohazard');
          expect(tooltip2.textContent).not.toContain('Manhattan basements');
        });

        // Desktop Click-to-Pin Parity + Dismiss × + Deep Cuts < > isolation:
        const roadrunnerNode = data.nodes.find(n => n.id === 'scene-1::roadrunner')!;
        const madballNode = data.nodes.find(n => n.id === 'scene-1::madball-us')!;
        const biohazardNode = data.nodes.find(n => n.id === 'scene-2::biohazard-us')!;
        const initialTotalNodeCount = container.querySelectorAll('g.node-element').length;

        // Click Scene 1 Roadrunner on canvas -> pins tooltip (with × and pointer-events: auto), even after selectedNode syncs and mouse leaves
        fireEvent.click(labelEls[0]);
        rerender(
          <MusicGraph
            data={data}
            libraryArtists={[]}
            seedArtists={['Madball', 'Bad Religion']}
            onNodeClick={vi.fn()}
            selectedNode={roadrunnerNode}
            isPassiveSelection={false}
            isSmallScreen={false}
            activeFilters={allFilters}
            searchQuery=""
            setSearchQuery={vi.fn()}
            toggleFilter={vi.fn()}
            legendConfig={baseLegend}
            legendOrder={legendOrder}
            scenes={scenes}
            activeSceneId="scene-1"
            detailsCache={detailsCache}
          />
        );
        const pinnedEntityTooltip = await screen.findByTestId('musicgraph-desktop-hover-tooltip');
        expect(pinnedEntityTooltip).toHaveStyle({ pointerEvents: 'auto' });
        expect(pinnedEntityTooltip.className).not.toContain('px-3.5');
        expect(pinnedEntityTooltip.className).not.toContain('py-2.5');
        const entityScrollWrapper = pinnedEntityTooltip.firstElementChild as HTMLElement;
        expect(entityScrollWrapper.className).toContain('overflow-y-auto');
        expect(entityScrollWrapper.className).toContain('px-3.5');
        expect(entityScrollWrapper.className).toContain('py-2.5');
        const entityCloseBtn = screen.getByRole('button', { name: 'Close snippet' });
        expect(entityCloseBtn.className).toContain('absolute');
        expect(entityCloseBtn.parentElement?.className).toContain('pr-8');

        // Moving mouse off node / canvas or brushing other nodes while pinned keeps pinned tooltip locked (zero hover-hijacking)
        fireEvent.mouseLeave(labelEls[0]);
        fireEvent.mouseLeave(container.firstElementChild!);
        fireEvent.mouseEnter(labelEls[1]);
        fireEvent.mouseLeave(labelEls[1]);
        const stillPinnedEntity = screen.getByTestId('musicgraph-desktop-hover-tooltip');
        expect(stillPinnedEntity.textContent).toContain('Roadrunner brought raw New York metallic hardcore');
        expect(stillPinnedEntity.textContent).not.toContain('Global fallback reason for Roadrunner.');
        expect(screen.getByRole('button', { name: 'Close snippet' })).toBeInTheDocument();

        // Clicking a different Entity node while pinned transfers the pin cleanly
        fireEvent.click(labelEls[1]);
        await waitFor(() => {
          const transferredEntity = screen.getByTestId('musicgraph-desktop-hover-tooltip');
          expect(transferredEntity.textContent).toContain('Global fallback reason for Roadrunner.');
          expect(screen.getByRole('button', { name: 'Close snippet' })).toBeInTheDocument();
        });
        // Transfer back to Scene 1 Roadrunner, then re-click the SAME pinned Entity to toggle tooltip off while keeping #F6E468 bridge active
        fireEvent.click(labelEls[0]);
        await waitFor(() => {
          expect(screen.getByTestId('musicgraph-desktop-hover-tooltip').textContent).toContain('Roadrunner brought raw New York metallic hardcore');
        });
        fireEvent.click(labelEls[0]);
        await waitFor(() => {
          expect(screen.queryByTestId('musicgraph-desktop-hover-tooltip')).toBeNull();
          const lockedBridgeAfterReclick = container.querySelector('path.bridge-visual-line');
          expect(lockedBridgeAfterReclick?.getAttribute('stroke')).toMatch(/#F6E468|rgb\(246,\s*228,\s*104\)/i);
        });
        // Re-click same Entity a 3rd time to re-pin cleanly before testing × dismissal
        fireEvent.click(labelEls[0]);
        await screen.findByTestId('musicgraph-desktop-hover-tooltip');

        // Clicking × dismisses ONLY the floating tooltip while keeping #F6E468 arcs locked
        fireEvent.click(screen.getByRole('button', { name: 'Close snippet' }));
        await waitFor(() => {
          expect(screen.queryByTestId('musicgraph-desktop-hover-tooltip')).toBeNull();
        });
        // Subsequent hover -> mouseleave on another node must NOT re-open the dismissed Entity tooltip
        fireEvent.mouseEnter(labelEls[1]);
        const transientHoverTooltip = await screen.findByTestId('musicgraph-desktop-hover-tooltip');
        expect(transientHoverTooltip).toHaveStyle({ pointerEvents: 'none' });
        expect(screen.queryByRole('button', { name: 'Close snippet' })).toBeNull();
        fireEvent.mouseLeave(labelEls[1]);
        await waitFor(() => {
          expect(screen.queryByTestId('musicgraph-desktop-hover-tooltip')).toBeNull();
          const lockedRoadrunnerBridge = container.querySelector('path.bridge-visual-line');
          expect(lockedRoadrunnerBridge?.getAttribute('stroke')).toMatch(/#F6E468|rgb\(246,\s*228,\s*104\)/i);
        });

        // Legend filter unification: all 6 pills (including Root Artist & Artist) use 0.05 knockback with ZERO structural DOM removal
        const seedOffFilters = { ...allFilters, seed: false };
        const recOffFilters = { ...allFilters, recommended: false };
        expect(isNodeFilteredOut(madballNode, seedOffFilters, ['Madball', 'Bad Religion'])).toBe(true);
        expect(isNodeFilteredOut(biohazardNode, recOffFilters, ['Madball', 'Bad Religion'])).toBe(true);
        expect(isNodeFilteredOut(madballNode, recOffFilters, ['Madball', 'Bad Religion'])).toBe(false);

        rerender(
          <MusicGraph
            data={data}
            libraryArtists={[]}
            seedArtists={['Madball', 'Bad Religion']}
            onNodeClick={vi.fn()}
            selectedNode={roadrunnerNode}
            isPassiveSelection={false}
            isSmallScreen={false}
            activeFilters={recOffFilters}
            searchQuery=""
            setSearchQuery={vi.fn()}
            toggleFilter={vi.fn()}
            legendConfig={baseLegend}
            legendOrder={legendOrder}
            scenes={scenes}
            activeSceneId="scene-1"
            detailsCache={detailsCache}
          />
        );
        await waitFor(() => {
          // Exact same DOM node count (zero pruning of artists or cascading petal removal)
          expect(container.querySelectorAll('g.node-element').length).toBe(initialTotalNodeCount);
          const bioEl = Array.from(container.querySelectorAll('g.node-element')).find(el => el.textContent?.includes('Biohazard'))!;
          expect(bioEl.getAttribute('cursor')).toBe('default');
          expect((bioEl.querySelector('circle.hit-box') as HTMLElement | null)?.style.pointerEvents).toBe('none');
        });

        // Legend filter helper & cross-scene bridge dimming (Issue 1):
        // Toggling Label off disables hit-box pointer-events, suppresses selected Label canvas spotlight, and dims cross-scene label bridges to 0.05
        const labelOffFilters = { ...allFilters, label: false };
        const roadrunnerBridge = data.links.find(l => l.isCrossSceneBridge)!;
        const nodeMap = new Map(data.nodes.map(n => [n.id, n]));
        expect(isNodeFilteredOut(roadrunnerNode, labelOffFilters, ['Madball', 'Bad Religion'])).toBe(true);
        expect(isLinkFilteredOut(roadrunnerBridge, undefined, undefined, labelOffFilters, nodeMap, ['Madball', 'Bad Religion'])).toBe(true);
        expect(isLinkFilteredOut(roadrunnerBridge, undefined, undefined, allFilters, nodeMap, ['Madball', 'Bad Religion'])).toBe(false);

        rerender(
          <MusicGraph
            data={data}
            libraryArtists={[]}
            seedArtists={['Madball', 'Bad Religion']}
            onNodeClick={vi.fn()}
            selectedNode={roadrunnerNode}
            isPassiveSelection={false}
            isSmallScreen={false}
            activeFilters={labelOffFilters}
            searchQuery=""
            setSearchQuery={vi.fn()}
            toggleFilter={vi.fn()}
            legendConfig={baseLegend}
            legendOrder={legendOrder}
            scenes={scenes}
            activeSceneId="scene-1"
            detailsCache={detailsCache}
          />
        );

        await waitFor(() => {
          const updatedLabels = Array.from(container.querySelectorAll('g.node-element')).filter(
            el => el.textContent?.includes('Roadrunner')
          );
          expect(updatedLabels[0].getAttribute('cursor')).toBe('default');
          expect((updatedLabels[0].querySelector('circle.hit-box') as HTMLElement | null)?.style.pointerEvents).toBe('none');
          const bridgePath = container.querySelector('path.bridge-visual-line');
          expect(bridgePath).toBeTruthy();
          expect(bridgePath?.getAttribute('stroke')).toBe('#e4e4e7');
          expect(Number(bridgePath?.getAttribute('stroke-opacity'))).toBeCloseTo(0.05, 2);
        });

        // External Deep Cuts < > navigation (changing selectedNode without canvas click) locks 1st-degree spotlight WITHOUT spawning a pinned tooltip
        rerender(
          <MusicGraph
            data={data}
            libraryArtists={[]}
            seedArtists={['Madball', 'Bad Religion']}
            onNodeClick={vi.fn()}
            selectedNode={madballNode}
            isPassiveSelection={false}
            isSmallScreen={false}
            activeFilters={allFilters}
            searchQuery=""
            setSearchQuery={vi.fn()}
            toggleFilter={vi.fn()}
            legendConfig={baseLegend}
            legendOrder={legendOrder}
            scenes={scenes}
            activeSceneId="scene-1"
            detailsCache={detailsCache}
          />
        );

        await waitFor(() => {
          expect(screen.queryByTestId('musicgraph-desktop-hover-tooltip')).toBeNull();
          const litSpokes = Array.from(container.querySelectorAll('line.visual-line')).filter(
            l => l.getAttribute('stroke') === '#F6E468'
          );
          expect(litSpokes.length).toBeGreaterThan(0);
          const unlitSpokes = Array.from(container.querySelectorAll('line.visual-line')).filter(
            l => l.getAttribute('stroke') !== '#F6E468'
          );
          expect(unlitSpokes.every(l => Number(l.getAttribute('stroke-opacity')) <= 0.06)).toBe(true);
        });

        const svgEl = container.querySelector('svg')!;
        fireEvent.mouseLeave(svgEl);
        await waitFor(() => {
          const litSpokesAfterLeave = Array.from(container.querySelectorAll('line.visual-line')).filter(
            l => l.getAttribute('stroke') === '#F6E468'
          );
          expect(litSpokesAfterLeave.length).toBeGreaterThan(0);
          expect(litSpokesAfterLeave.every(l => Number(l.getAttribute('stroke-opacity')) >= 0.89)).toBe(true);
        });

        // Artist-only Dim Duplicates + Orphan Metadata Cascade on scene-2:
        // Overlapping artist Sick of It All (scene-2::sick-of-it-all-us) AND its exclusively attached orphan label
        // (scene-2::orphan-imprint + orphan cross-scene bridge) drop to 0.05 & pointer-events: none,
        // while shared Roadrunner / Hardcore Punk / 1980 / United States attached to surviving Biohazard/Bad Religion STAY BRIGHT,
        // and Deep Cuts stepping onto suppressed scene-2::sick-of-it-all-us prefers bright twin scene-1::sick-of-it-all-us!
        const scene1OrphanLabel: Node = {
          id: 'scene-1::orphan-imprint',
          canonicalId: 'orphan-imprint',
          sceneId: 'scene-1',
          sceneIndex: 0,
          type: 'label',
          label: 'Orphan Imprint',
          group: 1,
          x: 1180,
          y: 1120,
          fx: 1180,
          fy: 1120,
        };
        const scene2DupArtist: Node = {
          id: 'scene-2::sick-of-it-all-us',
          canonicalId: 'sick-of-it-all-us',
          sceneId: 'scene-2',
          sceneIndex: 1,
          type: 'artist',
          label: 'Sick of It All',
          group: 1,
          x: 2220,
          y: 1000,
          fx: 2220,
          fy: 1000,
        };
        const scene2OrphanLabel: Node = {
          id: 'scene-2::orphan-imprint',
          canonicalId: 'orphan-imprint',
          sceneId: 'scene-2',
          sceneIndex: 1,
          type: 'label',
          label: 'Orphan Imprint',
          group: 1,
          x: 2220,
          y: 1120,
          fx: 2220,
          fy: 1120,
        };
        const dupData: GraphData = {
          ...data,
          nodes: [...data.nodes, scene1OrphanLabel, scene2DupArtist, scene2OrphanLabel],
          links: [
            ...data.links,
            { source: 'scene-1::sick-of-it-all-us', target: 'scene-1::orphan-imprint', value: 1 },
            { source: 'scene-2::sick-of-it-all-us', target: 'scene-2::orphan-imprint', value: 1 },
            { source: 'scene-2::sick-of-it-all-us', target: 'scene-2::hardcore-punk', value: 1 },
            {
              source: 'scene-1::orphan-imprint',
              target: 'scene-2::orphan-imprint',
              value: 1,
              isCrossSceneBridge: true,
              bridgeType: 'identity',
              sourceSceneId: 'scene-1',
              targetSceneId: 'scene-2',
            },
          ],
        };
        rerender(
          <MusicGraph
            data={dupData}
            libraryArtists={[]}
            seedArtists={['Madball', 'Bad Religion']}
            onNodeClick={vi.fn()}
            selectedNode={scene2DupArtist}
            isPassiveSelection={false}
            isSmallScreen={false}
            activeFilters={allFilters}
            searchQuery=""
            setSearchQuery={vi.fn()}
            toggleFilter={vi.fn()}
            legendConfig={baseLegend}
            legendOrder={legendOrder}
            scenes={scenes}
            activeSceneId="scene-2"
            dimmedDuplicateSceneIds={['scene-2']}
            detailsCache={detailsCache}
          />
        );

        await waitFor(() => {
          const allNodeEls = Array.from(container.querySelectorAll('g.node-element'));
          const soiaEls = allNodeEls.filter(el => el.textContent?.includes('Sick of It All'));
          expect(soiaEls.length).toBe(2);
          // Twin preference illuminates Scene 1 Sick of It All while Scene 2 duplicate stays dimmed & unclickable
          expect(soiaEls[0].getAttribute('cursor')).toBe('pointer');
          expect((soiaEls[0].querySelector('circle.hit-box') as HTMLElement | null)?.style.pointerEvents).toBe('all');
          expect(soiaEls[1].getAttribute('cursor')).toBe('default');
          expect((soiaEls[1].querySelector('circle.hit-box') as HTMLElement | null)?.style.pointerEvents).toBe('none');

          // Orphaned Scene 2 label (attached only to dimmed Sick of It All) cascades to default / pointer-events: none
          const orphanEls = allNodeEls.filter(el => el.textContent?.includes('Orphan Imprint'));
          expect(orphanEls.length).toBe(2);
          expect(orphanEls[1].getAttribute('cursor')).toBe('default');
          expect((orphanEls[1].querySelector('circle.hit-box') as HTMLElement | null)?.style.pointerEvents).toBe('none');

          // Shared Scene 2 metadata (Roadrunner, Hardcore Punk) on surviving Bad Religion / Biohazard stays bright & interactive
          const roadrunnerEls = allNodeEls.filter(el => el.textContent?.includes('Roadrunner'));
          expect(roadrunnerEls.length).toBe(2);
          expect(roadrunnerEls[1].getAttribute('cursor')).toBe('pointer');
          expect((roadrunnerEls[1].querySelector('circle.hit-box') as HTMLElement | null)?.style.pointerEvents).toBe('all');

          // Unique Scene 2 artists remain bright & interactive
          const badReligionEl = allNodeEls.find(el => el.textContent?.includes('Bad Religion'))!;
          expect(badReligionEl.getAttribute('cursor')).toBe('pointer');
          expect((badReligionEl.querySelector('circle.hit-box') as HTMLElement | null)?.style.pointerEvents).toBe('all');

          // Bridge touching orphaned Scene 2 label drops to 0.05 neutral grey, while surviving Roadrunner bridge stays 0.35+
          const bridgePaths = Array.from(container.querySelectorAll('path.bridge-visual-line'));
          expect(bridgePaths.length).toBe(2);
          expect(Number(bridgePaths[0].getAttribute('stroke-opacity'))).toBeGreaterThanOrEqual(0.3);
          expect(bridgePaths[1].getAttribute('stroke')).toBe('#e4e4e7');
          expect(Number(bridgePaths[1].getAttribute('stroke-opacity'))).toBeCloseTo(0.05, 2);

          // Lit Scene 1 spokes confirm Deep Cuts twin resolution illuminated Scene 1 Sick of It All
          const litSpokes = Array.from(container.querySelectorAll('line.visual-line')).filter(
            l => l.getAttribute('stroke') === '#F6E468'
          );
          expect(litSpokes.length).toBeGreaterThan(0);
        });

        // Clicking Scene 1 Hardcore Punk STILL lights its transient yellow metadata arc to surviving Scene 2 Hardcore Punk!
        const hcNodes = Array.from(container.querySelectorAll('g.node-element')).filter(
          el => el.textContent?.includes('Hardcore Punk')
        );
        fireEvent.click(hcNodes[0]);
        await waitFor(() => {
          expect(container.querySelectorAll('path.metadata-bridge-line').length).toBe(1);
        });
      });

      it('renders mobile top-pinned banner with × close button on Genre tap and never triggers Deep Cut navigation', async () => {
        const { data, scenes } = buildMultiSceneFixtures();
        const onNodeClick = vi.fn();

        const { container } = render(
          <MusicGraph
            data={data}
            libraryArtists={[]}
            seedArtists={['Madball', 'Bad Religion']}
            onNodeClick={onNodeClick}
            selectedNode={null}
            isSmallScreen={true}
            activeFilters={allFilters}
            searchQuery=""
            setSearchQuery={vi.fn()}
            toggleFilter={vi.fn()}
            legendConfig={baseLegend}
            legendOrder={legendOrder}
            scenes={scenes}
            activeSceneId="scene-1"
          />
        );

        let genreEl: Element | undefined;
        await waitFor(() => {
          genreEl = Array.from(container.querySelectorAll('g.node-element')).find(
            el => el.textContent?.includes('Hardcore Punk')
          );
          expect(genreEl).toBeTruthy();
        });

        fireEvent.click(genreEl!);
        expect(onNodeClick).not.toHaveBeenCalled();

        const mobileBanner = await screen.findByTestId('musicgraph-mobile-banner');
        expect(mobileBanner.textContent).toContain('Hardcore Punk');
        expect(mobileBanner.textContent).toContain('3 artists across 2 scenes');
        expect(mobileBanner.textContent).toContain('Blistering tempos, stripped-down riffs');

        const closeBtn = screen.getByRole('button', { name: 'Close snippet' });
        fireEvent.click(closeBtn);
        await waitFor(() => {
          expect(screen.queryByTestId('musicgraph-mobile-banner')).toBeNull();
          expect(container.querySelectorAll('path.metadata-bridge-line').length).toBe(0);
        });

        // Unified mobile banner close control: Entity tap also renders top-right × (no bottom Close pill)
        const roadrunnerEl = Array.from(container.querySelectorAll('g.node-element')).find(
          el => el.textContent?.includes('Roadrunner')
        )!;
        fireEvent.click(roadrunnerEl);
        expect(onNodeClick).not.toHaveBeenCalled(); // First mobile tap opens snippet banner only

        const entityBanner = await screen.findByTestId('musicgraph-mobile-banner');
        expect(entityBanner.textContent).toContain('Roadrunner brought raw New York metallic hardcore');
        expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
        const entityCloseBtn = screen.getByRole('button', { name: 'Close snippet' });
        fireEvent.click(entityCloseBtn);
        await waitFor(() => {
          expect(screen.queryByTestId('musicgraph-mobile-banner')).toBeNull();
        });
      });
    });
  });
});
