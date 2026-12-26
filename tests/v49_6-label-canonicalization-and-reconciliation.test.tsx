import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  CANONICAL_LABEL_SLUG_ALIASES,
  normalizeCanonicalLabelId,
  cleanCanonicalLabelDisplayName,
  resolveLeadingTheLabelCounterpart,
  extractSiblingSceneLabelEdges,
  reconcileSceneLabelLinks,
  reconcileMultiSceneLabelLinks,
} from '../shared/labelNormalization';
import {
  normalizeCanonicalLabelId as multiSceneNormalizeCanonicalLabelId,
  CANONICAL_LABEL_SLUG_ALIASES as multiSceneAliases,
} from '../shared/multiSceneUtils';
import {
  normalizeLabelId as clientNormalizeLabelId,
  cleanLabelDisplayName as clientCleanLabelDisplayName,
} from '../services/artistCacheService';
import {
  normalizeLabelId as backendNormalizeLabelId,
  cleanLabelDisplayName as backendCleanLabelDisplayName,
  ARTIST_NODE_DETAILS_SCHEMA,
} from '../functions/src/services/curatorService';
import { isFullyQualifiedEntityProfile } from '../services/cacheQualification';
import { computeLineageProximity } from '../shared/gravity';

const readRepoFile = (relPath: string): string =>
  fs.readFileSync(path.resolve(__dirname, '..', relPath), 'utf8');

/** Mirrors server.js's JSON-driven label normalizer for strict parity testing. */
function buildServerLabelNormalizerFromRules() {
  const rules = JSON.parse(readRepoFile('shared/labelRules.json'));
  const minRootLength = Number(rules.minRootLength) || 2;
  const stopwordRoots = new Set((rules.stopwordRoots || []).map((s: string) => String(s).toLowerCase()));
  const slugSuffixes = [...(rules.slugSuffixes || [])]
    .map((s: string) => String(s).toLowerCase())
    .filter(Boolean)
    .sort((a: string, b: string) => b.length - a.length);
  const slugSuffixSet = new Set(slugSuffixes);
  const aliases = rules.aliases || {};

  const isValid = (candidate: string) =>
    Boolean(candidate) &&
    candidate.length >= minRootLength &&
    !stopwordRoots.has(candidate) &&
    !slugSuffixSet.has(candidate);

  return (name: string): string => {
    if (!name || typeof name !== 'string') return '';
    let id = name
      .replace(/^scene-\d+::/i, '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/['’]/g, '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .substring(0, 256);
    if (!id) return '';

    let strippedAny = true;
    while (strippedAny) {
      strippedAny = false;
      for (const suffix of slugSuffixes) {
        const token = `-${suffix}`;
        if (id.endsWith(token)) {
          const next = id.slice(0, -token.length);
          if (isValid(next)) {
            id = next;
            strippedAny = true;
            break;
          }
          return Object.prototype.hasOwnProperty.call(aliases, id) ? aliases[id] : id;
        }
      }
    }
    return Object.prototype.hasOwnProperty.call(aliases, id) ? aliases[id] : id;
  };
}

describe('V49.6 Label Canonicalization & Multi-Label Edge Reconciliation', () => {
  describe('Canonical label slug & display name matrix', () => {
    const serverNormalizeLabelId = buildServerLabelNormalizerFromRules();

    const slugCases: Array<[string, string]> = [
      ['Domino', 'domino'],
      ['Domino Recording Company', 'domino'],
      ['Domino Recording Co.', 'domino'],
      ['Domino Record Co.', 'domino'],
      ['Domino Records Ltd.', 'domino'],
      ['Domino Recording Company Ltd', 'domino'],
      ['Creation Records', 'creation'],
      ['Creation', 'creation'],
      ['XL Recordings', 'xl'],
      ['K Records', 'k-records'],
      ['The Records', 'the-records'],
      ['Recording Company', 'recording-company'],
      ['Record Label', 'record-label'],
      ['Sub Pop', 'sub-pop'],
      ['Sub Pop Records', 'sub-pop'],
      ['Rough Trade', 'rough-trade'],
      ['Third Man', 'third-man'],
      ['4AD', '4ad'],
      ['Century Media', 'century-media'],
      ['Century Media Records', 'century-media'],
      ['century', 'century-media'],
      ['Warner', 'warner-bros'],
      ['Warner Records', 'warner-bros'],
      ['Warner Bros.', 'warner-bros'],
      ['Warner Bros. Records', 'warner-bros'],
      ['Warner Brothers', 'warner-bros'],
      ['Warner Music Group', 'warner-bros'],
      ['Warner Classics', 'warner-classics'],
      ['Warner Chappell', 'warner-chappell'],
      ['RCA', 'rca'],
      ['RCA Victor', 'rca'],
      ['RCA Red Seal', 'rca-red-seal'],
      ['RCA Camden', 'rca-camden'],
      ['RCA Nashville', 'rca-nashville'],
      ['Deathwish Inc.', 'deathwish'],
      ['Mute Records Ltd.', 'mute'],
      ['Sony Music Entertainment', 'sony'],
      ['Universal Music Group', 'universal'],
      ['scene-2::Domino Recording Company', 'domino'],
    ];

    it('keeps shared, multiSceneUtils, client, backend curator, and server.js rules in 100% lockstep', () => {
      expect(multiSceneAliases).toEqual(CANONICAL_LABEL_SLUG_ALIASES);
      for (const [input, expected] of slugCases) {
        expect(normalizeCanonicalLabelId(input), `shared: ${input}`).toBe(expected);
        expect(multiSceneNormalizeCanonicalLabelId(input), `multiSceneUtils: ${input}`).toBe(expected);
        expect(clientNormalizeLabelId(input), `client: ${input}`).toBe(expected);
        expect(backendNormalizeLabelId(input), `backend: ${input}`).toBe(expected);
        expect(serverNormalizeLabelId(input), `server.js rules: ${input}`).toBe(expected);
      }
    });

    it('cleans display names consistently across shared, client, and backend curator with root guardrails', () => {
      const displayCases: Array<[string, string]> = [
        ['Domino Recording Company', 'Domino'],
        ['Domino Recording Co.', 'Domino'],
        ['Domino Record Co.', 'Domino'],
        ['Domino Record Company', 'Domino'],
        ['Domino Records Ltd.', 'Domino'],
        ['Domino', 'Domino'],
        ['Creation Records', 'Creation'],
        ['Creation', 'Creation'],
        ['Deathwish Inc.', 'Deathwish'],
        ['Mute Records Ltd.', 'Mute'],
        ['XL Recordings', 'XL'],
        ['K Records', 'K Records'],
        ['The Records', 'The Records'],
        ['Recording Company', 'Recording Company'],
        ['Sub Pop Records', 'Sub Pop'],
        ['Rough Trade', 'Rough Trade'],
        ['Third Man', 'Third Man'],
        ['4AD', '4AD'],
        ['Century Media', 'Century Media'],
        ['Century Media Records', 'Century Media'],
        ['century-media-records', 'Century Media'],
        ['Warner Bros. Records', 'Warner Bros.'],
        ['Warner Classics', 'Warner Classics'],
        ['Warner Chappell', 'Warner Chappell'],
        ['atlantic', 'Atlantic'],
        ['sparrow-records', 'Sparrow'],
      ];

      for (const [input, expected] of displayCases) {
        expect(cleanCanonicalLabelDisplayName(input), `shared display: ${input}`).toBe(expected);
        expect(clientCleanLabelDisplayName(input), `client display: ${input}`).toBe(expected);
        expect(backendCleanLabelDisplayName(input), `backend display: ${input}`).toBe(expected);
      }
    });

    it('wires canonical-only label lookups in artistCacheService, server.js, processCurationJob, and leaves MusicGraph untouched', () => {
      const cacheSrc = readRepoFile('services/artistCacheService.ts');
      const serverSrc = readRepoFile('server.js');
      const workerSrc = readRepoFile('functions/src/processCurationJob.ts');
      const healerSrc = readRepoFile('functions/src/healOrphanedAsset.ts');
      const fnPkg = readRepoFile('functions/package.json');

      // readLabelCacheMany fixed from normalizeArtistId -> normalizeLabelId
      expect(cacheSrc).toContain('const labelId = normalizeLabelId(name);');
      expect(cacheSrc).not.toContain('labelNames.map(async name => {\n      const labelId = normalizeArtistId(name);');

      // server.js loads shared/labelRules.json and queries labelId (not artistId) for labels
      expect(serverSrc).toContain("./shared/labelRules.json");
      expect(serverSrc).toContain('normalizeCanonicalLabelId(rawEntityId)');
      expect(serverSrc).toContain(".where('labelId', '==', entityId)");

      // Functions build script copies both shared/labelRules.json and shared/labelNormalization.ts
      expect(fnPkg).toContain('cp ../shared/labelRules.json src/shared/labelRules.json');
      expect(fnPkg).toContain('cp ../shared/labelNormalization.ts src/shared/labelNormalization.ts');

      // processCurationJob wires Step 4B + both Step 3B Final Hop branches + final label display lock
      expect(workerSrc).toContain('reconcileSceneLabelLinks(');
      expect(workerSrc).toContain('reconcileMultiSceneLabelLinks(\n          existingProjectScenes,');
      expect(workerSrc).toContain('reconcileMultiSceneLabelLinks(\n            updatedScenes,');
      expect(workerSrc).toContain("} else if (node.type === 'label') {");

      // healOrphanedAsset redundant century check removed
      expect(healerSrc).not.toContain("if (canonicalId === 'century') {");
    });

    it('keeps scripts/auditDuplicateLabels.cjs strictly read-only with zero write/delete paths', () => {
      const auditSrc = readRepoFile('scripts/auditDuplicateLabels.cjs');
      expect(auditSrc).toContain("db.collection('labels').get()");
      expect(auditSrc).toContain("EXPECTED_PROJECT_ID = 'zcene-production'");
      expect(auditSrc).not.toMatch(/(?:docRef|batch|ref|transaction|\.doc\([^)]*\))\s*\.\s*(set|update|delete)\s*\(/);
      expect(auditSrc).not.toMatch(/\.(update|delete)\s*\(/);
      expect(auditSrc).not.toContain('batch()');
      expect(auditSrc).not.toContain('--execute');
      expect(auditSrc).not.toContain("collectionGroup('projects')");
    });
  });

  describe('Zero-New-Nodes Multi-Label Edge Reconciliation (Step 4B & Final Hop Step 3B)', () => {
    it('reconciles Scene 3 The Times & Felt <-> Creation from Bridge Scene 2 while preserving copy, zero new nodes, and frozen coordinates', () => {
      const scene1 = {
        sceneId: 'scene-1',
        sceneIndex: 0,
        graphData: {
          nodes: [
            { id: 'kings-of-leon-us', type: 'artist', label: 'Kings of Leon', group: 1, x: 1000, y: 1000, fx: 1000, fy: 1000 },
            { id: 'domino', type: 'label', label: 'Domino', group: 1, x: 1120, y: 1050, fx: 1120, fy: 1050 },
          ],
          links: [
            {
              source: 'kings-of-leon-us',
              target: 'domino',
              value: 1,
              weight: 0.7,
              forwardContext: 'issued UK indie breakthroughs via',
              inverseContext: 'launched the early European run of',
            },
          ],
        },
      };

      const scene2 = {
        sceneId: 'scene-2',
        sceneIndex: 1,
        graphData: {
          nodes: [
            { id: 'the-times-gb', type: 'artist', label: 'The Times', group: 1, x: 2050, y: 1000, fx: 2050, fy: 1000 },
            { id: 'felt-gb', type: 'artist', label: 'Felt', group: 1, x: 2150, y: 1060, fx: 2150, fy: 1060 },
            { id: 'creation', type: 'label', label: 'Creation Records', group: 1, x: 2090, y: 1120, fx: 2090, fy: 1120 },
          ],
          links: [
            {
              source: 'creation',
              target: 'the-times-gb',
              value: 1,
              weight: 0.7,
              forwardContext: 'guided the experimental pop phases of',
              inverseContext: 'issued mid-80s psych-pop albums on',
            },
            {
              source: 'felt-gb',
              target: 'creation',
              value: 1,
              weight: 0.7,
              forwardContext: 'recorded late-period jangle LPs for',
              inverseContext: 'supported the eccentric late career phases of',
            },
          ],
        },
      };

      const scene3 = {
        sceneId: 'scene-3',
        sceneIndex: 2,
        graphData: {
          nodes: [
            { id: 'the-times-gb', type: 'artist', label: 'The Times', group: 1, x: 3100, y: 1000, fx: 3100, fy: 1000 },
            { id: 'felt-gb', type: 'artist', label: 'Felt', group: 1, x: 3200, y: 1040, fx: 3200, fy: 1040 },
            { id: 'primal-scream-gb', type: 'artist', label: 'Primal Scream', group: 1, x: 3020, y: 1090, fx: 3020, fy: 1090 },
            { id: 'whaam', type: 'label', label: 'Whaam!', group: 1, x: 3140, y: 1150, fx: 3140, fy: 1150 },
            { id: 'cherry-red', type: 'label', label: 'Cherry Red', group: 1, x: 3260, y: 1130, fx: 3260, fy: 1130 },
            { id: 'creation', type: 'label', label: 'Creation', group: 1, x: 3080, y: 1180, fx: 3080, fy: 1180 },
          ],
          links: [
            { source: 'the-times-gb', target: 'primal-scream-gb', value: 1, weight: 0.65 },
            { source: 'the-times-gb', target: 'felt-gb', value: 1, weight: 0.8 },
            { source: 'the-times-gb', target: 'whaam', value: 1, weight: 0.7 },
            { source: 'felt-gb', target: 'cherry-red', value: 1, weight: 0.7 },
            { source: 'primal-scream-gb', target: 'creation', value: 1, weight: 0.7 },
          ] as Array<Record<string, any>>,
        },
      };

      const scene3CoordsBefore = scene3.graphData.nodes.map((n) => ({ id: n.id, x: n.x, y: n.y, fx: n.fx, fy: n.fy }));
      const scene3NodeCountBefore = scene3.graphData.nodes.length;

      // Gravity Lineage before reconciliation
      const lineageBefore = computeLineageProximity({
        artistId: 'the-times-gb',
        targetRootId: 'felt-gb',
        nodes: scene3.graphData.nodes,
        links: scene3.graphData.links as any,
      });

      const added = reconcileMultiSceneLabelLinks([scene1, scene2, scene3], {});
      expect(added).toBe(2);

      // Zero new nodes spawned
      expect(scene3.graphData.nodes).toHaveLength(scene3NodeCountBefore);
      // Zero coordinate mutations
      expect(
        scene3.graphData.nodes.map((n) => ({ id: n.id, x: n.x, y: n.y, fx: n.fx, fy: n.fy }))
      ).toEqual(scene3CoordsBefore);

      // Check both injected edges with properly oriented inherited Column 2 copy
      const timesCreationLink = scene3.graphData.links.find(
        (l) => l.source === 'the-times-gb' && l.target === 'creation'
      );
      expect(timesCreationLink).toBeDefined();
      expect(timesCreationLink?.weight).toBe(0.7);
      expect(timesCreationLink?.forwardContext).toBe('issued mid-80s psych-pop albums on');
      expect(timesCreationLink?.inverseContext).toBe('guided the experimental pop phases of');

      const feltCreationLink = scene3.graphData.links.find(
        (l) => l.source === 'felt-gb' && l.target === 'creation'
      );
      expect(feltCreationLink).toBeDefined();
      expect(feltCreationLink?.weight).toBe(0.7);
      expect(feltCreationLink?.forwardContext).toBe('recorded late-period jangle LPs for');
      expect(feltCreationLink?.inverseContext).toBe('supported the eccentric late career phases of');

      // Idempotent on second call
      expect(reconcileMultiSceneLabelLinks([scene1, scene2, scene3], {})).toBe(0);

      // Gravity Lineage math is 100% unaffected by additional artist-to-label edges
      const lineageAfter = computeLineageProximity({
        artistId: 'the-times-gb',
        targetRootId: 'felt-gb',
        nodes: scene3.graphData.nodes,
        links: scene3.graphData.links as any,
      });
      expect(lineageAfter).toEqual(lineageBefore);
    });

    it('matches exact label notableArtists and structured discography without substring bleed or spawning new nodes', () => {
      const nodes = [
        { id: 'end-us', type: 'artist', label: 'END', group: 1 },
        { id: 'end-it-us', type: 'artist', label: 'End It', group: 1 },
        { id: 'murder-city-devils-us', type: 'artist', label: 'Murder City Devils', group: 1 },
        { id: 'sub-pop', type: 'label', label: 'Sub Pop', group: 1 },
        { id: 'closed-casket', type: 'label', label: 'Closed Casket', group: 1 },
      ];
      const links: any[] = [];
      const detailsMap = new Map<string, any>([
        [
          'sub-pop',
          {
            summary: 'Seattle indie label famous for grunge and post-hardcore releases.',
            details: {
              artist: 'Sub Pop',
              genre: 'Indie Rock',
              notableArtists: ['The Murder City Devils'],
            },
            discography: [
              { albumName: 'In Name and Blood (The Murder City Devils)', releaseYear: '2000' },
            ],
          },
        ],
        [
          'closed-casket',
          {
            summary: 'Hardcore and metallic hardcore label.',
            details: {
              artist: 'Closed Casket',
              genre: 'Hardcore',
              notableArtists: ['END'],
            },
            discography: [
              { albumName: 'Splinters from an Ever-Changing Face (END)', releaseYear: '2020' },
            ],
          },
        ],
        [
          'end-it-us',
          {
            summary: 'Signed to Flatspot Records and influenced by Sub Pop bands.',
            details: {
              artist: 'End It',
              genre: 'Hardcore',
              label: 'Flatspot Records, Closed Casket', // Flatspot is NOT in scene -> must NOT spawn node!
            },
          },
        ],
      ]);

      const res = reconcileSceneLabelLinks({
        nodes,
        links,
        detailsLookup: (id) => detailsMap.get(id),
      });

      // Expected:
      // 1. murder-city-devils-us -> sub-pop (via notableArtists with optional leading "The ")
      // 2. end-us -> closed-casket (via exact match "END")
      // 3. end-it-us -> closed-casket (via explicit details.label "Closed Casket")
      // NOT expected:
      // - end-it-us -> sub-pop (summary prose mention MUST be ignored!)
      // - Any new "flatspot" node (strict zero-new-nodes contract!)
      expect(nodes).toHaveLength(5);
      expect(res.addedCount).toBe(3);
      expect(links.some((l) => l.source === 'murder-city-devils-us' && l.target === 'sub-pop')).toBe(true);
      expect(links.some((l) => l.source === 'end-us' && l.target === 'closed-casket')).toBe(true);
      expect(links.some((l) => l.source === 'end-it-us' && l.target === 'closed-casket')).toBe(true);
      expect(links.some((l) => l.source === 'end-it-us' && l.target === 'sub-pop')).toBe(false);

      // Verify "END" alone does NOT falsely match "End It" via label roster when explicit label is absent
      const rosterOnlyLinks: any[] = [];
      const rosterOnlyRes = reconcileSceneLabelLinks({
        nodes: [
          { id: 'end-us', type: 'artist', label: 'END', group: 1 },
          { id: 'end-it-us', type: 'artist', label: 'End It', group: 1 },
          { id: 'closed-casket', type: 'label', label: 'Closed Casket', group: 1 },
        ],
        links: rosterOnlyLinks,
        detailsLookup: (id) => (id === 'closed-casket' ? detailsMap.get('closed-casket') : undefined),
      });
      expect(rosterOnlyRes.addedCount).toBe(1);
      expect(rosterOnlyLinks[0].source).toBe('end-us');
    });

    it('guards cross-scene sibling propagation against disjoint-country homonym artists', () => {
      const siblingEdges = extractSiblingSceneLabelEdges([
        {
          sceneId: 'scene-1',
          graphData: {
            nodes: [
              { id: 'paradox-th', type: 'artist', label: 'Paradox', group: 1 },
              { id: 'genie', type: 'label', label: 'Genie Records', group: 1 },
            ],
            links: [
              {
                source: 'paradox-th',
                target: 'genie',
                value: 1,
                forwardContext: 'anchored Thai alt-rock releases on',
                inverseContext: 'championed the eccentric catalog of',
              },
            ],
          },
        },
      ]);

      const targetNodes = [
        { id: 'paradox-de', type: 'artist', label: 'Paradox', group: 1 },
        { id: 'genie', type: 'label', label: 'Genie', group: 1 },
      ];
      const targetLinks: any[] = [];

      const res = reconcileSceneLabelLinks({
        nodes: targetNodes,
        links: targetLinks,
        siblingSceneLabelEdges: siblingEdges,
      });

      expect(res.addedCount).toBe(0);
      expect(targetLinks).toHaveLength(0);
    });

    it('reconciles solo 1-scene secondary labels from details.labels without spawning unmapped nodes (zero-new-nodes contract)', () => {
      const soloNodes = [
        { id: 'the-times-gb', type: 'artist', label: 'The Times', group: 1 },
        { id: 'whaam', type: 'label', label: 'Whaam!', group: 1 },
        { id: 'creation', type: 'label', label: 'Creation', group: 1 },
      ];
      const soloLinks: any[] = [
        { source: 'the-times-gb', target: 'whaam', value: 1, weight: 0.7 },
      ];
      const detailsMap = new Map<string, any>([
        [
          'the-times-gb',
          {
            summary: 'British neo-psychedelic pop band led by Edward Ball.',
            details: {
              artist: 'The Times',
              genre: 'Indie Pop',
              style: 'Melodic',
              origin: 'London, United Kingdom',
              founded: '1980',
              labels: ['Whaam!', 'Creation Records', 'Artpop'],
            },
          },
        ],
      ]);

      const res = reconcileSceneLabelLinks({
        nodes: soloNodes,
        links: soloLinks,
        detailsLookup: (id, isLabel) => (isLabel ? undefined : detailsMap.get(id)),
      });

      expect(res.addedCount).toBe(1);
      expect(soloNodes).toHaveLength(3);
      expect(soloNodes.some((n) => n.id.includes('artpop'))).toBe(false);
      expect(soloLinks.some((l) => l.source === 'the-times-gb' && l.target === 'creation' && l.weight === 0.7)).toBe(true);
    });

    it('keeps details.labels optional in ARTIST_NODE_DETAILS_SCHEMA and backward-compatible with legacy cached /artists docs', () => {
      const detailsSchema = (ARTIST_NODE_DETAILS_SCHEMA as any).properties.details;
      expect(detailsSchema.properties.labels).toBeDefined();
      expect(detailsSchema.required).not.toContain('labels');

      const legacyProfileWithoutLabels = {
        summary: 'Legendary Manchester post-punk band whose atmospheric sound shaped alternative rock across decades.',
        members: ['Ian Curtis (Vocals)', 'Bernard Sumner (Guitar)', 'Peter Hook (Bass)', 'Stephen Morris (Drums)'],
        memberSlugs: ['ian-curtis', 'bernard-sumner', 'peter-hook', 'stephen-morris'],
        producers: ['Martin Hannett'],
        producerSlugs: ['martin-hannett'],
        details: {
          artist: 'Joy Division',
          genre: 'Post-Punk',
          style: 'Atmospheric',
          origin: 'Manchester, United Kingdom',
          founded: '1976',
          notableArtists: ['Bauhaus', 'The Cure', 'Wire'],
        },
        discography: [{ albumName: 'Unknown Pleasures', releaseYear: '1979' }],
        recommendationReason: 'Defined post-punk stark atmosphere and bass-driven tension.',
        imageUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music/test.jpg',
        sonicDna: { aggression: 5, atmosphere: 9, melody: 6, experimentation: 7, electronic: 3, drive: 7 },
      };

      expect(isFullyQualifiedEntityProfile(legacyProfileWithoutLabels, false, 'gb')).toBe(true);
    });

    it('Option B: resolves leading-"The " label counterparts losslessly and reconciles "The Pink Label" <-> "Pink" edges across scenes', () => {
      // Lossless canonicalization preserved
      expect(normalizeCanonicalLabelId('The Pink Label')).toBe('the-pink');
      expect(normalizeCanonicalLabelId('Pink Label')).toBe('pink');
      expect(normalizeCanonicalLabelId('The End Records')).toBe('the-end');
      expect(normalizeCanonicalLabelId('End Records')).toBe('end');

      // Counterpart helper matrix
      expect(resolveLeadingTheLabelCounterpart('the-pink')).toBe('pink');
      expect(resolveLeadingTheLabelCounterpart('pink')).toBe('the-pink');
      expect(resolveLeadingTheLabelCounterpart('the-flenser')).toBe('flenser');
      expect(resolveLeadingTheLabelCounterpart('flenser')).toBe('the-flenser');
      expect(resolveLeadingTheLabelCounterpart('the-records')).toBeNull();
      expect(resolveLeadingTheLabelCounterpart('the-label')).toBeNull();
      expect(resolveLeadingTheLabelCounterpart('the-x')).toBeNull();
      expect(resolveLeadingTheLabelCounterpart('the-the')).toBeNull();
      expect(resolveLeadingTheLabelCounterpart('xl')).toBeNull();

      // Cross-scene reconciliation bridges "The Pink Label" <-> "Pink"
      const scene1 = {
        sceneId: 'scene-1',
        sceneIndex: 0,
        graphData: {
          nodes: [
            { id: 'the-chesterfields-gb', type: 'artist', label: 'The Chesterfields', group: 1 },
            { id: 'pink', type: 'label', label: 'Pink', group: 1 },
          ],
          links: [
            {
              source: 'the-chesterfields-gb',
              target: 'pink',
              value: 1,
              weight: 0.7,
              forwardContext: 'issued formative C86 singles on',
              inverseContext: 'championed early jangle-pop by',
            },
          ],
        },
      };
      const scene2 = {
        sceneId: 'scene-2',
        sceneIndex: 1,
        graphData: {
          nodes: [
            { id: 'the-chesterfields-gb', type: 'artist', label: 'The Chesterfields', group: 1 },
            { id: 'the-pink', type: 'label', label: 'The Pink Label', group: 1 },
          ],
          links: [],
        },
      };

      const added = reconcileMultiSceneLabelLinks([scene1, scene2]);
      expect(added).toBe(1);
      expect(scene2.graphData.links).toHaveLength(1);
      expect(scene2.graphData.links[0].source).toBe('the-chesterfields-gb');
      expect(scene2.graphData.links[0].target).toBe('the-pink');
      expect(scene2.graphData.links[0].forwardContext).toBe('issued formative C86 singles on');
    });
  });
});
