import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import {
  extractPersonDisplayName,
  normalizePersonSlug,
  isCrossEntityMatchablePersonSlug,
  derivePersonSlugs,
  sanitizeProducersList,
  sanitizeLabelOntology,
  computeProjectOntologyReceipts,
  filterReceiptsForEntity,
  findReceiptsBetweenEntities,
  formatOntologyReceiptsForPrompt,
  evaluateMarkerOntologyMatch,
} from '../shared/ontology';
import { buildQaEntityContext, buildDeepWebProjectBrief } from '../services/qaContextBuilder';
import { streamLocalHeuristicChat } from '../services/geminiService';
import { normalizeHealedAssetPayload } from '../App';
import { DetailsPanel, partitionBlockIndicesIntoThreeColumns, estimateEditorialBlockHeight } from '../components/DetailsPanel';
import { View, type GraphData, type Node, type NodeDetails, type TasteProfile } from '../types';

vi.mock('../services/firebase', () => ({
  auth: { currentUser: null },
  db: {},
  functions: {},
  storage: {},
}));

const BASE_SONIC_DNA = {
  aggression: 4,
  atmosphere: 7,
  melody: 8,
  experimentation: 6,
  electronic: 1,
  drive: 6,
};

function makeArtistDetails(overrides: Partial<NodeDetails> & { details?: any } = {}): NodeDetails {
  const { details: detailsOverride, ...rest } = overrides;
  return {
    summary: 'A foundational Midwest emo band formed in Urbana, Illinois known for intricate open-tuned guitar lines and melancholic vocal restraint.',
    imageUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music124/v4/00/11/22/test.jpg',
    itunesArtistId: 1001,
    details: {
      artist: 'American Football',
      genre: 'Midwest Emo',
      style: 'Melancholic',
      origin: 'Urbana, USA',
      founded: '1997',
      notableArtists: ['Braid', 'The Promise Ring'],
      ...(detailsOverride || {}),
    },
    members: ['Mike Kinsella (Vocals, Guitar)', 'Steve Holmes (Guitar)', 'Steve Lamos (Drums)'],
    memberSlugs: ['mike-kinsella', 'steve-holmes', 'steve-lamos'],
    producers: ['Brendan Gamble'],
    producerSlugs: ['brendan-gamble'],
    discography: [{ albumName: 'American Football', releaseYear: '1999' }],
    links: [],
    recommendationReason: 'Defined the quiet, intricate blueprint of late-1990s Midwest emo.',
    youtubeSearchQuery: 'American Football Midwest Emo official video',
    sonicDna: BASE_SONIC_DNA,
    ...rest,
  };
}

function makeLabelDetails(overrides: Partial<NodeDetails> & { details?: any } = {}): NodeDetails {
  const { details: detailsOverride, ...rest } = overrides;
  return {
    summary: 'Independent record label founded in Washington, D.C. documenting post-hardcore and DIY punk communities with uncompromising ethics.',
    imageUrl: null as any,
    details: {
      artist: 'Dischord Records',
      genre: 'Post-Hardcore',
      origin: 'Washington, D.C., USA',
      founded: '1980',
      parentLabel: null,
      parentLabelSlug: null,
      notableArtists: ['Fugazi', 'Minor Threat'],
      ...(detailsOverride || {}),
    },
    founders: ['Ian MacKaye', 'Jeff Nelson'],
    founderSlugs: ['ian-mackaye', 'jeff-nelson'],
    discography: [],
    links: [],
    recommendationReason: 'Cornerstone of American DIY punk infrastructure.',
    youtubeSearchQuery: 'Dischord Records documentary',
    ...rest,
  };
}

describe('v50.1 Lightweight Tier 1 Music Ontology & 3-Col Balancing', () => {
  describe('1. shared/ontology.ts normalization & anti-noise guards', () => {
    it('extracts clean person names and normalizes slugs deterministically', () => {
      expect(extractPersonDisplayName('Mike Kinsella (Vocals, Guitar, 1997-2000)')).toBe('Mike Kinsella');
      expect(extractPersonDisplayName('J. Robbins [1] - producer')).toBe('J. Robbins');
      expect(normalizePersonSlug('Mike Kinsella (Vocals, Guitar)')).toBe('mike-kinsella');
      expect(normalizePersonSlug('Björk Guðmundsdóttir')).toBe('bjork-gudmundsdottir');
      expect(normalizePersonSlug('Self-produced')).toBeNull();
      expect(normalizePersonSlug('Various Artists')).toBeNull();
      expect(normalizePersonSlug('Unknown')).toBeNull();
      expect(normalizePersonSlug('DJ')).toBeNull();
    });

    it('enforces multi-token anti-homonym guard while allowing initials', () => {
      expect(isCrossEntityMatchablePersonSlug('mike-kinsella')).toBe(true);
      expect(isCrossEntityMatchablePersonSlug('j-robbins')).toBe(true);
      expect(isCrossEntityMatchablePersonSlug('j-dilla')).toBe(true);
      expect(isCrossEntityMatchablePersonSlug('mike')).toBe(false);
      expect(isCrossEntityMatchablePersonSlug('alex')).toBe(false);
      expect(isCrossEntityMatchablePersonSlug('unknown-producer')).toBe(false);
      expect(isCrossEntityMatchablePersonSlug('self-produced')).toBe(false);
    });

    it('derives memberSlugs, caps producers at 4, and sanitizes label ontology', () => {
      expect(derivePersonSlugs(['Mike Kinsella (Vocals)', 'Mike Kinsella (Drums)', 'Steve Lamos (Drums)'], 'American Football')).toEqual([
        'mike-kinsella',
        'steve-lamos',
      ]);
      expect(
        sanitizeProducersList(['Steve Albini', 'Kurt Ballou', 'Self-produced', 'Fugazi', 'J. Robbins', 'Brendan Gamble', 'Extra Name'], 'Fugazi')
      ).toEqual({
        producers: ['Steve Albini', 'Kurt Ballou', 'J. Robbins', 'Brendan Gamble'],
        producerSlugs: ['steve-albini', 'kurt-ballou', 'j-robbins', 'brendan-gamble'],
      });
      expect(sanitizeLabelOntology('Independent', ['Ian MacKaye', 'Jeff Nelson'], 'dischord')).toEqual({
        parentLabel: null,
        parentLabelSlug: null,
        founders: ['Ian MacKaye', 'Jeff Nelson'],
        founderSlugs: ['ian-mackaye', 'jeff-nelson'],
      });
      expect(sanitizeLabelOntology('Sub Pop', ['Bruce Pavitt'], 'sub-pop')).toEqual({
        parentLabel: null,
        parentLabelSlug: null,
        founders: ['Bruce Pavitt'],
        founderSlugs: ['bruce-pavitt'],
      });
      expect(sanitizeLabelOntology('Warner Music Group', ['Founder One', 'Founder Two', 'Founder Three', 'Founder Four'], 'fueled-by-ramen')).toEqual({
        parentLabel: 'Warner Music Group',
        parentLabelSlug: 'warner-bros',
        founders: ['Founder One', 'Founder Two', 'Founder Three'],
        founderSlugs: ['founder-one', 'founder-two', 'founder-three'],
      });
    });

    it('computes all 5 receipt types with cross-scene tagging and blocks self-matches, Big-3 siblings, and >55yr homonyms', () => {
      const nodes: Node[] = [
        { id: 'scene-1::american-football-us', canonicalId: 'american-football-us', sceneId: 'scene-1', label: 'American Football', type: 'artist', group: 1 },
        { id: 'scene-2::capn-jazz-us', canonicalId: 'capn-jazz-us', sceneId: 'scene-2', label: "Cap'n Jazz", type: 'artist', group: 2 },
        { id: 'scene-1::capn-jazz-us', canonicalId: 'capn-jazz-us', sceneId: 'scene-1', label: "Cap'n Jazz", type: 'artist', group: 1 },
        { id: 'scene-1::fugazi-us', canonicalId: 'fugazi-us', sceneId: 'scene-1', label: 'Fugazi', type: 'artist', group: 1 },
        { id: 'scene-1::dischord', canonicalId: 'dischord', sceneId: 'scene-1', label: 'Dischord Records', type: 'label', group: 1 },
        { id: 'scene-1::converge-us', canonicalId: 'converge-us', sceneId: 'scene-1', label: 'Converge', type: 'artist', group: 1 },
        { id: 'scene-2::nails-us', canonicalId: 'nails-us', sceneId: 'scene-2', label: 'Nails', type: 'artist', group: 2 },
        { id: 'scene-1::pixies-us', canonicalId: 'pixies-us', sceneId: 'scene-1', label: 'Pixies', type: 'artist', group: 1 },
        { id: 'scene-2::nirvana-us', canonicalId: 'nirvana-us', sceneId: 'scene-2', label: 'Nirvana', type: 'artist', group: 2 },
        { id: 'scene-1::old-jazz-us', canonicalId: 'old-jazz-us', sceneId: 'scene-1', label: 'Old Jazz', type: 'artist', group: 1 },
        { id: 'scene-1::matador', canonicalId: 'matador', sceneId: 'scene-1', label: 'Matador Records', type: 'label', group: 1 },
        { id: 'scene-1::rough-trade', canonicalId: 'rough-trade', sceneId: 'scene-1', label: 'Rough Trade', type: 'label', group: 1 },
        { id: 'scene-1::atlantic', canonicalId: 'atlantic', sceneId: 'scene-1', label: 'Atlantic Records', type: 'label', group: 1 },
        { id: 'scene-1::interscope', canonicalId: 'interscope', sceneId: 'scene-1', label: 'Interscope Records', type: 'label', group: 1 },
        { id: 'scene-1::fueled-by-ramen', canonicalId: 'fueled-by-ramen', sceneId: 'scene-1', label: 'Fueled By Ramen', type: 'label', group: 1 },
      ];

      const detailsCache = new Map<string, NodeDetails>([
        ['american-football-us', makeArtistDetails({ members: ['Mike Kinsella (Vocals)', 'Chris (Drums)'], memberSlugs: ['mike-kinsella', 'chris'], producers: [], producerSlugs: [] })],
        ['capn-jazz-us', makeArtistDetails({ details: { artist: "Cap'n Jazz", genre: 'Midwest Emo', style: 'Raw', origin: 'Chicago, USA', founded: '1989', notableArtists: [] }, members: ['Mike Kinsella (Drums)', 'Chris (Guitar)'], memberSlugs: ['mike-kinsella', 'chris'], producers: [], producerSlugs: [] })],
        ['fugazi-us', makeArtistDetails({ details: { artist: 'Fugazi', genre: 'Post-Hardcore', style: 'Raw', origin: 'Washington, D.C., USA', founded: '1987', notableArtists: [] }, members: ['Ian MacKaye (Vocals, Guitar)'], memberSlugs: ['ian-mackaye'], producers: [], producerSlugs: [] })],
        ['dischord', makeLabelDetails()],
        ['converge-us', makeArtistDetails({ details: { artist: 'Converge', genre: 'Metalcore', style: 'Aggressive', origin: 'Salem, USA', founded: '1990', notableArtists: [] }, members: ['Kurt Ballou (Guitar)'], memberSlugs: ['kurt-ballou'], producers: [], producerSlugs: [] })],
        ['nails-us', makeArtistDetails({ details: { artist: 'Nails', genre: 'Powerviolence', style: 'Heavy', origin: 'Oxnard, USA', founded: '2009', notableArtists: [] }, members: ['Todd Jones (Vocals)'], memberSlugs: ['todd-jones'], producers: ['Kurt Ballou'], producerSlugs: ['kurt-ballou'] })],
        ['pixies-us', makeArtistDetails({ details: { artist: 'Pixies', genre: 'Alternative', style: 'Raw', origin: 'Boston, USA', founded: '1986', notableArtists: [] }, members: ['Black Francis (Vocals)'], memberSlugs: ['black-francis'], producers: ['Steve Albini'], producerSlugs: ['steve-albini'] })],
        ['nirvana-us', makeArtistDetails({ details: { artist: 'Nirvana', genre: 'Grunge', style: 'Raw', origin: 'Aberdeen, USA', founded: '1987', notableArtists: [] }, members: ['Kurt Cobain (Vocals)'], memberSlugs: ['kurt-cobain'], producers: ['Steve Albini'], producerSlugs: ['steve-albini'] })],
        ['old-jazz-us', makeArtistDetails({ details: { artist: 'Old Jazz', genre: 'Jazz', style: 'Clean', origin: 'New York, USA', founded: '1930', notableArtists: [] }, members: ['Mike Kinsella (Trumpet)'], memberSlugs: ['mike-kinsella'], producers: [], producerSlugs: [] })],
        ['matador', makeLabelDetails({ details: { artist: 'Matador', genre: 'Indie', origin: 'New York, USA', founded: '1989', parentLabel: 'Beggars Group', parentLabelSlug: 'beggars', notableArtists: [] }, founders: [], founderSlugs: [] })],
        ['rough-trade', makeLabelDetails({ details: { artist: 'Rough Trade', genre: 'Indie', origin: 'London, UK', founded: '1978', parentLabel: 'Beggars Group', parentLabelSlug: 'beggars', notableArtists: [] }, founders: [], founderSlugs: [] })],
        ['atlantic', makeLabelDetails({ details: { artist: 'Atlantic', genre: 'Rock', origin: 'New York, USA', founded: '1947', parentLabel: 'Warner Music Group', parentLabelSlug: 'warner-music-group', notableArtists: [] }, founders: [], founderSlugs: [] })],
        ['interscope', makeLabelDetails({ details: { artist: 'Interscope', genre: 'Pop', origin: 'Santa Monica, USA', founded: '1990', parentLabel: 'Warner Music Group', parentLabelSlug: 'warner-music-group', notableArtists: [] }, founders: [], founderSlugs: [] })],
        ['fueled-by-ramen', makeLabelDetails({ details: { artist: 'Fueled By Ramen', genre: 'Pop Punk', origin: 'Gainesville, USA', founded: '1996', parentLabel: 'Atlantic', parentLabelSlug: 'atlantic', notableArtists: [] }, founders: [], founderSlugs: [] })],
      ]);

      const receipts = computeProjectOntologyReceipts({ nodes, detailsCache, prioritizeCrossScene: true });

      expect(receipts.some((r) => r.type === 'shared_member' && r.viaSlug === 'mike-kinsella')).toBe(true);
      expect(receipts.some((r) => r.type === 'artist_founded_label' && r.viaSlug === 'ian-mackaye')).toBe(true);
      expect(receipts.some((r) => r.type === 'member_produced_artist' && r.viaSlug === 'kurt-ballou' && r.isCrossScene)).toBe(true);
      expect(receipts.some((r) => r.type === 'shared_producer' && r.viaSlug === 'steve-albini' && r.isCrossScene)).toBe(true);
      expect(receipts.some((r) => r.type === 'label_family' && r.entityAId === 'fueled-by-ramen' && r.entityBId === 'atlantic')).toBe(true);
      expect(receipts.some((r) => r.type === 'label_family' && r.viaSlug === 'beggars')).toBe(true);

      // Anti-noise guards: no single-word 'chris', no self-match for capn-jazz, no >55yr homonym, no Big-3 sibling
      expect(receipts.some((r) => r.viaSlug === 'chris')).toBe(false);
      expect(receipts.some((r) => r.entityAId === r.entityBId)).toBe(false);
      expect(receipts.some((r) => r.entityAId === 'old-jazz-us' || r.entityBId === 'old-jazz-us')).toBe(false);
      expect(receipts.some((r) => r.entityAId === 'atlantic' && r.entityBId === 'interscope')).toBe(false);

      expect(filterReceiptsForEntity(receipts, 'converge-us').length).toBeGreaterThanOrEqual(1);
      expect(findReceiptsBetweenEntities(receipts, 'pixies-us', 'nirvana-us')[0]?.viaSlug).toBe('steve-albini');
      expect(formatOntologyReceiptsForPrompt(receipts, 2)).toHaveLength(2);
    });
  });

  describe('2. Instant Q&A & Deep Web Q&A ontology receipt injection', () => {
    it('surfaces verified receipts in Instant Q&A and caps Deep Web brief at <= 5,400 chars', async () => {
      const nodes: Node[] = [
        { id: 'converge-us', label: 'Converge', type: 'artist', group: 1, isSeed: true },
        { id: 'nails-us', label: 'Nails', type: 'artist', group: 1 },
      ];
      const graphData: GraphData = { nodes, links: [] };
      const detailsCache = new Map<string, NodeDetails>([
        ['converge-us', makeArtistDetails({ details: { artist: 'Converge', genre: 'Metalcore', style: 'Aggressive', origin: 'Salem, USA', founded: '1990', notableArtists: [] }, members: ['Kurt Ballou (Guitar)'], memberSlugs: ['kurt-ballou'], producers: ['Kurt Ballou'], producerSlugs: ['kurt-ballou'] })],
        ['nails-us', makeArtistDetails({ details: { artist: 'Nails', genre: 'Powerviolence', style: 'Heavy', origin: 'Oxnard, USA', founded: '2009', notableArtists: [] }, members: ['Todd Jones (Vocals)'], memberSlugs: ['todd-jones'], producers: ['Kurt Ballou'], producerSlugs: ['kurt-ballou'] })],
      ]);

      const ctx = buildQaEntityContext(nodes[0], detailsCache, graphData, { projectName: 'Heavy Lineage' });
      const brief = buildDeepWebProjectBrief(ctx);
      expect(brief).toContain('Producers: Kurt Ballou');
      expect(brief).toContain('[VERIFIED ONTOLOGY RECEIPTS]');
      expect(brief).toContain('Kurt Ballou');
      expect(brief.length).toBeLessThanOrEqual(5400);

      let instantReply = '';
      await streamLocalHeuristicChat(
        nodes[0],
        'What is the connection to Nails?',
        detailsCache,
        graphData,
        (chunk) => { instantReply = chunk; }
      );
      expect(instantReply).toContain('Kurt Ballou');
      expect(instantReply).not.toContain('\u2014');
    });
  });

  describe('3. Client heal-merge parity (normalizeHealedAssetPayload)', () => {
    it('preserves ontology fields for artists and labels while keeping labels exempt from artist fields', () => {
      const artist = normalizeHealedAssetPayload(
        {
          summary: 'Artist summary long enough for qualification checks across client and server.',
          details: {
            artist: 'Nails',
            genre: 'Powerviolence',
            style: 'Heavy',
            origin: 'Oxnard, USA',
            founded: '2009',
            labels: ['Closed Casket Activities'],
            notableArtists: ['Full of Hell'],
            notableArtistNotes: { 'full-of-hell': 'Shared extreme grind and powerviolence touring circuits.' },
          },
          members: ['Todd Jones (Vocals)'],
          memberSlugs: ['todd-jones'],
          producers: ['Kurt Ballou'],
          producerSlugs: ['kurt-ballou'],
          founders: ['Should Not Persist'],
          founderSlugs: ['should-not-persist'],
          sonicDna: BASE_SONIC_DNA,
        },
        'artist',
        'nails-us'
      );
      expect(artist.memberSlugs).toEqual(['todd-jones']);
      expect(artist.producers).toEqual(['Kurt Ballou']);
      expect(artist.producerSlugs).toEqual(['kurt-ballou']);
      expect(artist.details.notableArtistNotes).toEqual({
        'full-of-hell': 'Shared extreme grind and powerviolence touring circuits.',
      });
      expect(artist.founders).toBeUndefined();
      expect(artist.details.parentLabel).toBeUndefined();

      const label = normalizeHealedAssetPayload(
        {
          summary: 'Label summary long enough for qualification checks across client and server.',
          details: {
            artist: 'Fueled By Ramen',
            genre: 'Pop Punk',
            origin: 'Gainesville, USA',
            founded: '1996',
            parentLabel: 'Atlantic',
            parentLabelSlug: 'atlantic',
            notableArtists: ['Paramore'],
            notableArtistNotes: { paramore: 'Breakout flagship signing that drove the label mainstream.' },
          },
          founders: ['John Janick'],
          founderSlugs: ['john-janick'],
          memberSlugs: ['bad-leak'],
          producers: ['Bad Producer'],
          producerSlugs: ['bad-producer'],
        },
        'label',
        'fueled-by-ramen'
      );
      expect(label.details.parentLabel).toBe('Atlantic');
      expect(label.details.parentLabelSlug).toBe('atlantic');
      expect(label.details.notableArtistNotes).toEqual({
        paramore: 'Breakout flagship signing that drove the label mainstream.',
      });
      expect(label.founders).toEqual(['John Janick']);
      expect(label.founderSlugs).toEqual(['john-janick']);
      expect(label.memberSlugs).toBeUndefined();
      expect(label.producers).toBeUndefined();
      expect(label.producerSlugs).toBeUndefined();
    });
  });

  describe('4. Lineage-Aware Markers UI & legacy backwards compatibility', () => {
    it('evaluates label-family Slot #1 match and renders governed text-[10px] lineage micro-receipt only when present', () => {
      const targetNode: Node = { id: 'paramore-us', canonicalId: 'paramore-us', label: 'Paramore', type: 'artist', group: 1 };
      const labelNode: Node = { id: 'fueled-by-ramen', canonicalId: 'fueled-by-ramen', label: 'Fueled By Ramen', type: 'label', group: 1 };
      const graphData: GraphData = {
        nodes: [targetNode, labelNode],
        links: [{ source: 'paramore-us', target: 'fueled-by-ramen', value: 1 }],
      };
      const detailsCache = new Map<string, NodeDetails>([
        ['paramore-us', makeArtistDetails({
          details: { artist: 'Paramore', genre: 'Pop Punk', style: 'Anthemic', origin: 'Franklin, USA', founded: '2004', notableArtists: [] },
          members: ['Hayley Williams (Vocals)', 'Mike Kinsella (Guest)'],
          memberSlugs: ['hayley-williams', 'mike-kinsella'],
          producers: [],
          producerSlugs: [],
        })],
        ['fueled-by-ramen', makeLabelDetails({
          details: { artist: 'Fueled By Ramen', genre: 'Pop Punk', origin: 'Gainesville, USA', founded: '1996', parentLabel: 'Atlantic', parentLabelSlug: 'atlantic', notableArtists: ['Paramore'] },
          founders: [],
          founderSlugs: [],
        })],
      ]);

      const markerWithLineage: TasteProfile = {
        id: 'm1',
        name: 'Atlantic Emo',
        color: 'purple',
        isActive: true,
        favoriteLabel: 'Atlantic',
        favoriteGenre: 'Midwest Emo',
        style: 'Melancholic',
        favoriteOrigin: 'USA',
        eraMin: 1995,
        eraMax: 2010,
        seedArtistId: 'american-football-us',
        lineageMembers: [{ slug: 'mike-kinsella', name: 'Mike Kinsella' }],
      };

      const evalMatch = evaluateMarkerOntologyMatch({
        profile: markerWithLineage,
        currentNodeId: 'paramore-us',
        currentNodeName: 'Paramore',
        currentDetails: detailsCache.get('paramore-us'),
        connectedLabelNames: ['Fueled By Ramen'],
        detailsCache,
        graphNodes: graphData.nodes,
      });
      expect(evalMatch.labelMatch.matched).toBe(true);
      expect(evalMatch.labelMatch.isFamilyMatch).toBe(true);
      expect(evalMatch.labelMatch.tooltip).toBe('Fueled By Ramen (via Atlantic)');
      expect(evalMatch.lineageHits[0]?.label).toBe('Shared member: Mike Kinsella');

      render(
        <DetailsPanel
          selectedNode={targetNode}
          activeNodes={[targetNode]}
          detailsCache={detailsCache}
          loadingNodeIds={new Set()}
          onTogglePinNode={() => {}}
          pinnedNodes={new Set()}
          onRefreshNode={() => {}}
          error={null}
          systemError={null}
          graphData={graphData}
          libraryArtists={[]}
          seedArtists={['Paramore']}
          onAddArtist={() => {}}
          isCollapsed={false}
          onToggleCollapse={() => {}}
          isSmallScreen={false}
          onNodeClick={() => {}}
          onNavigate={() => {}}
          isGlobalLoading={false}
          onCancelGlobalLoading={() => {}}
          unreadCount={0}
          isActive={true}
          isMagazineViewOpen={false}
          onMagazineViewToggle={() => {}}
          chatHistories={new Map()}
          onUpdateChatHistories={() => {}}
          onAddToStack={() => {}}
          userTaste={[markerWithLineage]}
        />
      );

      // Legacy markers-meter-section bar & marker-lineage-receipt sub-row are removed;
      // Label-family matching continues to circle Fueled By Ramen directly via MarkerLoop.
      expect(screen.queryByTestId('markers-meter-section')).toBeNull();
      expect(screen.queryByTestId('marker-lineage-receipt-m1')).toBeNull();
      const labelLoop = screen.getByTestId('metadata-loop-label');
      expect(labelLoop).toHaveAttribute('data-marker-annotation', 'loop');
      expect(labelLoop).toHaveAttribute('data-marker-names', 'Atlantic Emo');
    });

    it('keeps legacy Marker rows clean with zero micro-receipt bloat when no lineage hit exists', () => {
      const targetNode: Node = { id: 'solo-us', canonicalId: 'solo-us', label: 'Solo Act', type: 'artist', group: 1 };
      const graphData: GraphData = { nodes: [targetNode], links: [] };
      const details = makeArtistDetails({
        details: { artist: 'Solo Act', genre: 'Ambient', style: 'Atmospheric', origin: 'Seattle, USA', founded: '2018', notableArtists: [] },
        members: ['Jane Doe (Synths)'],
        memberSlugs: ['jane-doe'],
        producers: [],
        producerSlugs: [],
      });
      const legacyMarker: TasteProfile = {
        id: 'legacy-1',
        name: 'Legacy Marker',
        color: 'teal',
        isActive: true,
        favoriteLabel: '',
        favoriteGenre: 'Jazz',
        style: '',
        favoriteOrigin: '',
        eraMin: null,
        eraMax: null,
      };

      render(
        <DetailsPanel
          selectedNode={targetNode}
          activeNodes={[targetNode]}
          detailsCache={new Map([['solo-us', details]])}
          loadingNodeIds={new Set()}
          onTogglePinNode={() => {}}
          pinnedNodes={new Set()}
          onRefreshNode={() => {}}
          error={null}
          systemError={null}
          graphData={graphData}
          libraryArtists={[]}
          seedArtists={['Solo Act']}
          onAddArtist={() => {}}
          isCollapsed={false}
          onToggleCollapse={() => {}}
          isSmallScreen={false}
          onNodeClick={() => {}}
          onNavigate={() => {}}
          isGlobalLoading={false}
          onCancelGlobalLoading={() => {}}
          unreadCount={0}
          isActive={true}
          isMagazineViewOpen={false}
          onMagazineViewToggle={() => {}}
          chatHistories={new Map()}
          onUpdateChatHistories={() => {}}
          onAddToStack={() => {}}
          userTaste={[legacyMarker]}
        />
      );

      expect(screen.queryByTestId('marker-lineage-receipt-legacy-1')).toBeNull();
    });
  });

  describe('5. Stage 2 Starved-Column-3 Rescue guard (n >= 5 & h3 <= h1 * 1.40)', () => {
    it('prevents 4-block spreads from collapsing into a tall Column 3 tower while keeping AF rescued', () => {
      const emoBlocks = [
        'The story of modern alternative music is a tale of hardcore kids learning how to whisper...',
        'Meanwhile, a parallel mutation was gestating in the humid basements of South Florida...',
        'This regional incubator ultimately produced the massive commercial explosion of the early 2000s...',
        'The secret architecture of this evolution relies on a few critical crossover points:\n- The Get Up Kids\n- Rainer Maria\n- Vagrant and Drive-Thru',
      ];
      const emoImages = [
        { url: 'https://example.com/af.jpg' },
        { url: 'https://example.com/rhw.jpg' },
        { url: 'https://example.com/dc.jpg' },
        null,
      ];
      const cut = partitionBlockIndicesIntoThreeColumns(emoBlocks, emoImages);
      expect(cut).toEqual([[0, 1], [2], [3]]);
      const h = (idxs: number[]) => idxs.reduce((s, idx) => s + estimateEditorialBlockHeight(emoBlocks[idx], Boolean(emoImages[idx])), 0);
      expect(h(cut[0])).toBeGreaterThanOrEqual(h(cut[1]));
      expect(h(cut[1])).toBeGreaterThanOrEqual(h(cut[2]));
    });
  });
});
