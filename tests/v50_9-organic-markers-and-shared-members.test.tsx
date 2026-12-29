import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NodeDetailsCard } from '../components/DetailsPanel';
import { MyTasteDialog } from '../components/SharedModals';
import {
  buildMarkerKeywordOnlyRules,
  buildMarkerProseRules,
  parseMarkerKeywords,
  annotateTextWithMarkers,
} from '../shared/markerAnnotation';
import { computeBoardSharedMembersIndex } from '../shared/ontology';
import { selectVisibleMarkers } from '../components/ui/MarkerAnnotation';
import type { GraphData, Node, NodeDetails, ProjectScene, UserTaste } from '../types';

function makeArtistNode(id: string, label: string, sceneId = 'scene-1'): Node {
  return {
    id: `${sceneId}::${id}`,
    canonicalId: id,
    sceneId,
    label,
    type: 'artist',
    group: 1,
  };
}

function makeArtistDetails(overrides: Partial<NodeDetails> = {}): NodeDetails {
  return {
    summary: 'An experimental band working with producer Nigel Godrich and songwriter Thom Yorke.',
    imageUrl: 'https://example.com/art.jpg',
    details: {
      artist: 'The Smile',
      genre: 'Experimental Rock',
      style: 'Experimental',
      origin: 'Abingdon, United Kingdom',
      founded: '2020',
      notableArtists: ['Radiohead'],
    },
    members: [
      'Thom Yorke (Vocals, Guitar, Bass, Keyboards)',
      'Jonny Greenwood (Guitar, Bass, Keyboards)',
      'Tom Skinner (Drums, Percussion)',
    ],
    memberSlugs: ['thom-yorke', 'jonny-greenwood', 'tom-skinner'],
    discography: [],
    links: [],
    recommendationReason: 'Thom Yorke and Nigel Godrich shape intricate rhythmic layers.',
    youtubeSearchQuery: 'The Smile',
    ...overrides,
  };
}

describe('V50.9 Organic On-Ink Markers, KEYWORDS Field & Native Shared Members', () => {
  it('parses comma-separated keywords independently with unique per-term budgets and standalone keyword-only support', () => {
    const keywords = parseMarkerKeywords('Thom Yorke, Nigel Godrich, thom yorke, x,  Shoegaze ');
    expect(keywords).toEqual(['Nigel Godrich', 'Thom Yorke', 'Shoegaze']);

    const keywordOnlyProfile = {
      id: 'kw-only',
      name: 'Yorke & Godrich',
      color: 'teal',
      isActive: true,
      favoriteLabel: '',
      favoriteGenre: '',
      style: '',
      favoriteOrigin: '',
      eraMin: null,
      eraMax: null,
      keywords: 'Thom Yorke, Nigel Godrich',
    };

    const rules = buildMarkerProseRules([keywordOnlyProfile]);
    expect(rules).toHaveLength(2);
    expect(rules[0].ruleKey).toBe('kw-only::keyword::nigel godrich');
    expect(rules[1].ruleKey).toBe('kw-only::keyword::thom yorke');

    // Both keywords underline independently in the same section budget
    const seen = new Set<string>();
    const segs = annotateTextWithMarkers(
      'Thom Yorke recorded with Nigel Godrich and again Thom Yorke.',
      rules,
      seen
    );
    const markedTerms = segs.filter((s) => s.markers.length > 0).map((s) => s.text);
    expect(markedTerms).toEqual(['Thom Yorke', 'Nigel Godrich']);

    // buildMarkerKeywordOnlyRules excludes genre/style/origin rules so MEMBERS never over-highlights
    const mixedRules = buildMarkerKeywordOnlyRules([
      { ...keywordOnlyProfile, favoriteGenre: 'Experimental', style: 'Guitar' },
    ]);
    expect(mixedRules.every((r) => r.slot === 'keyword')).toBe(true);
  });

  it('promotes the 3rd+ overlapping marker into visible strokes when soloed', () => {
    const three = [
      { id: 'm1', name: 'One', color: 'purple' },
      { id: 'm2', name: 'Two', color: 'teal' },
      { id: 'm3', name: 'Three', color: 'orange' },
    ];
    expect(selectVisibleMarkers(three, null).map((m) => m.id)).toEqual(['m1', 'm2']);
    expect(selectVisibleMarkers(three, 'm3').map((m) => m.id)).toEqual(['m3', 'm1']);
  });

  it('handles 3-marker overlap popover, solo focus (hiding non-soloed ink), mobile scroll safety, and standalone KEYWORDS across quote/BIO/MEMBERS', () => {
    const smileNode = makeArtistNode('the-smile-gb', 'The Smile', 'scene-1');
    const smileDetails = makeArtistDetails();
    const graphData: GraphData = { nodes: [smileNode], links: [] };

    const threeMarkers: UserTaste = [
      {
        id: 'm1',
        name: 'UK Experimental',
        color: 'purple',
        isActive: true,
        favoriteLabel: '',
        favoriteGenre: 'Experimental Rock',
        style: '',
        favoriteOrigin: 'United Kingdom',
        eraMin: null,
        eraMax: null,
      },
      {
        id: 'm2',
        name: 'Oxford Scene',
        color: 'teal',
        isActive: true,
        favoriteLabel: '',
        favoriteGenre: '',
        style: '',
        favoriteOrigin: 'United Kingdom',
        eraMin: null,
        eraMax: null,
      },
      {
        id: 'm3',
        name: 'British 2020s',
        color: 'orange',
        isActive: true,
        favoriteLabel: '',
        favoriteGenre: '',
        style: '',
        favoriteOrigin: 'United Kingdom',
        eraMin: 2018,
        eraMax: 2025,
      },
      {
        id: 'm-kw',
        name: 'Yorke Watch',
        color: 'sky',
        isActive: true,
        favoriteLabel: '',
        favoriteGenre: '',
        style: '',
        favoriteOrigin: '',
        eraMin: null,
        eraMax: null,
        keywords: 'Thom Yorke, Nigel Godrich',
      },
    ];

    render(
      <NodeDetailsCard
        node={smileNode}
        details={smileDetails}
        isLoading={false}
        isGlobalLoading={false}
        graphData={graphData}
        libraryArtists={[]}
        seedArtists={['The Smile']}
        onAddArtist={vi.fn()}
        isSmallScreen={true}
        isPinned={false}
        onNodeClick={vi.fn()}
        onNavigate={vi.fn()}
        chatHistory={[]}
        isChatLoading={false}
        chatMode="instant"
        liveMessageCount={0}
        onAddToStack={vi.fn()}
        userTaste={threeMarkers}
      />
    );

    // No MARKERS bar block rendered
    expect(screen.queryByTestId('markers-meter-section')).toBeNull();

    // Pull-quote & MEMBERS underline standalone keywords
    const quoteEl = screen.getByTestId('curator-summary-quote');
    const quoteUnderlines = Array.from(quoteEl.querySelectorAll('[data-marker-annotation="underline"]')).map(
      (el) => el.textContent
    );
    expect(quoteUnderlines).toContain('Thom Yorke');
    expect(quoteUnderlines).toContain('Nigel Godrich');

    const membersSection = screen.getByTestId('members-section');
    const memberUnderlines = Array.from(membersSection.querySelectorAll('[data-marker-annotation="underline"]')).map(
      (el) => el.textContent
    );
    expect(memberUnderlines).toContain('Thom Yorke');

    // Origin matches ALL 3 markers (m1, m2, m3): capped at 2 strokes initially, all 3 listed in popover
    const originLoop = screen.getByTestId('metadata-loop-origin');
    expect(originLoop).toHaveAttribute('data-marker-count', '3');
    expect(originLoop).toHaveAttribute('data-visible-strokes', '2');

    fireEvent.click(originLoop);
    const popover = screen.getByTestId('marker-ink-popover');
    expect(within(popover).getByText('UK Experimental')).toBeInTheDocument();
    expect(within(popover).getByText('Oxford Scene')).toBeInTheDocument();
    expect(within(popover).getByText('British 2020s')).toBeInTheDocument();

    // Selecting the 3rd marker promotes it into slot 0 and hides other markers
    fireEvent.click(screen.getByTestId('marker-popover-option-m3'));
    const surface = originLoop.closest('[data-marker-surface]') as HTMLElement;
    expect(surface).toHaveAttribute('data-marker-spotlight', 'm3');
    const promotedStroke = originLoop.querySelector('path[data-marker-id="m3"]');
    expect(promotedStroke).not.toBeNull();
    expect(promotedStroke).toHaveAttribute('data-marker-highlighted', 'true');
    const hiddenStroke = originLoop.querySelector('path[data-marker-id="m1"]');
    expect(hiddenStroke).toHaveAttribute('data-marker-dimmed', 'true');

    // Mobile scroll (pointermove > 8px) and pointercancel preserve solo focus
    fireEvent.pointerDown(document.body, { pointerId: 1, clientX: 50, clientY: 100 });
    fireEvent.pointerMove(document.body, { pointerId: 1, clientX: 50, clientY: 145 });
    fireEvent.pointerUp(document.body, { pointerId: 1, clientX: 50, clientY: 145 });
    expect(surface).toHaveAttribute('data-marker-spotlight', 'm3');

    fireEvent.pointerDown(document.body, { pointerId: 2, clientX: 50, clientY: 100 });
    fireEvent.pointerCancel(document.body, { pointerId: 2 });
    expect(surface).toHaveAttribute('data-marker-spotlight', 'm3');

    // Genuine outside tap (<= 8px) clears solo focus
    fireEvent.pointerDown(document.body, { pointerId: 3, clientX: 50, clientY: 100 });
    fireEvent.pointerUp(document.body, { pointerId: 3, clientX: 52, clientY: 103 });
    expect(surface).not.toHaveAttribute('data-marker-spotlight');
  });

  it('adds a blank Keywords input (0/200) to MyTasteDialog and saves standalone keyword-only Markers', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<MyTasteDialog isOpen={true} onClose={vi.fn()} taste={[]} onSave={onSave} />);

    fireEvent.click(screen.getByTitle('Add Marker'));
    const kwInput = screen.getByTestId('marker-keywords-input') as HTMLInputElement;
    expect(kwInput.value).toBe('');
    expect(screen.getByText('0/200')).toBeInTheDocument();

    fireEvent.change(kwInput, { target: { value: 'Thom Yorke, Nigel Godrich' } });
    expect(screen.getByText('25/200')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith([
        expect.objectContaining({
          name: 'Marker 1',
          keywords: 'Thom Yorke, Nigel Godrich',
          favoriteLabel: '',
          favoriteGenre: '',
          style: '',
          favoriteOrigin: '',
          eraMin: null,
          eraMax: null,
        }),
      ]);
    });
  });

  it('discovers shared members automatically with ZERO Markers active, guards mononyms/era/self-twins, and wires 1-band direct jump vs 2+ band popover', () => {
    const smile = makeArtistNode('the-smile-gb', 'The Smile', 'scene-1');
    const radioheadS1 = makeArtistNode('radiohead-gb', 'Radiohead', 'scene-1');
    const radioheadS2 = makeArtistNode('radiohead-gb', 'Radiohead', 'scene-2'); // multi-scene self-twin
    const atoms = makeArtistNode('atoms-for-peace-us', 'Atoms for Peace', 'scene-2');
    const oldJazz = makeArtistNode('old-jazz-us', 'Old Jazz', 'scene-1');

    const detailsCache = new Map<string, NodeDetails>([
      [
        'the-smile-gb',
        makeArtistDetails({
          members: [
            'Thom Yorke (Vocals, Guitar, Bass, Keyboards)',
            'Jonny Greenwood (Guitar, Keys)',
            'Chris (Percussion)',
            'Tom Skinner (Drums)',
          ],
          memberSlugs: ['thom-yorke', 'jonny-greenwood', 'chris', 'tom-skinner'],
        }),
      ],
      [
        'radiohead-gb',
        makeArtistDetails({
          details: { artist: 'Radiohead', genre: 'Alternative Rock', origin: 'Abingdon, UK', founded: '1985' },
          members: ['Thom Yorke (Lead Vocals)', 'Jonny Greenwood (Lead Guitar)', 'Chris (Guest)'],
          memberSlugs: ['thom-yorke', 'jonny-greenwood', 'chris'],
        }),
      ],
      [
        'atoms-for-peace-us',
        makeArtistDetails({
          details: { artist: 'Atoms for Peace', genre: 'Electronic Rock', origin: 'Los Angeles, USA', founded: '2009' },
          members: ['Thom Yorke (Vocals)', 'Flea (Bass)'],
          memberSlugs: ['thom-yorke', 'flea'],
        }),
      ],
      [
        'old-jazz-us',
        makeArtistDetails({
          details: { artist: 'Old Jazz', genre: 'Jazz', origin: 'Chicago, USA', founded: '1925' },
          members: ['Thom Yorke (Trumpet)'],
          memberSlugs: ['thom-yorke'],
        }),
      ],
    ]);

    const scenes: ProjectScene[] = [
      { sceneId: 'scene-1', sceneIndex: 0, title: 'S1', seedArtists: 'Radiohead', seedIds: ['radiohead-gb'], discoveryFilters: {}, graphData: { nodes: [smile, radioheadS1, oldJazz], links: [] }, synthesisRationale: '', centerOffset: { x: 1000, y: 1000 }, status: 'ready', updatedAt: 1 },
      { sceneId: 'scene-2', sceneIndex: 1, title: 'S2', seedArtists: 'Atoms for Peace', seedIds: ['atoms-for-peace-us'], discoveryFilters: {}, graphData: { nodes: [radioheadS2, atoms], links: [] }, synthesisRationale: '', centerOffset: { x: 2050, y: 1000 }, status: 'ready', updatedAt: 1 },
    ];

    const index = computeBoardSharedMembersIndex({
      nodes: [smile, radioheadS1, radioheadS2, atoms, oldJazz],
      detailsCache,
      scenes,
      activeSceneId: 'scene-1',
    });

    // Multi-scene twin collapsed to activeSceneId node, >55yr era gap rejected
    const yorkePeers = index.getSharedPeersForMember('the-smile-gb', 'Thom Yorke (Vocals, Guitar)');
    expect(yorkePeers.map((p) => p.displayName)).toEqual(['Radiohead', 'Atoms for Peace']);
    expect(yorkePeers[0].node.id).toBe('scene-1::radiohead-gb');

    // Mononym rejected
    expect(index.getSharedPeersForMember('the-smile-gb', 'Chris (Percussion)')).toEqual([]);

    // Multi-scene self-twin excluded
    const selfPeers = index.getSharedPeersForMember('scene-2::radiohead-gb', 'Thom Yorke (Lead Vocals)');
    expect(selfPeers.map((p) => p.displayName)).toEqual(['The Smile', 'Atoms for Peace']);

    const onNodeClick = vi.fn();
    render(
      <NodeDetailsCard
        node={smile}
        details={detailsCache.get('the-smile-gb')!}
        isLoading={false}
        isGlobalLoading={false}
        graphData={{ nodes: [smile, radioheadS1, radioheadS2, atoms, oldJazz], links: [] }}
        libraryArtists={[]}
        seedArtists={['Radiohead']}
        onAddArtist={vi.fn()}
        isSmallScreen={false}
        isPinned={false}
        onNodeClick={onNodeClick}
        onNavigate={vi.fn()}
        chatHistory={[]}
        isChatLoading={false}
        chatMode="instant"
        liveMessageCount={0}
        onAddToStack={vi.fn()}
        userTaste={[]}
        scenes={scenes}
        detailsCache={detailsCache}
        activeSceneId="scene-1"
      />
    );

    // Works with ZERO Markers active as a vertical liner-notes roster in natural curated order
    expect(screen.queryByTestId('shared-member-chip-0')).toBeNull();
    expect(screen.queryByTestId('shared-member-popover')).toBeNull();

    const row0 = screen.getByTestId('member-row-0');
    const row1 = screen.getByTestId('member-row-1');
    const row2 = screen.getByTestId('member-row-2');
    const row3 = screen.getByTestId('member-row-3');

    // Uniform typography across shared and non-shared musicians (name text-zinc-200, credits text-zinc-500)
    expect(within(row0).getByText('Thom Yorke').className).toContain('text-zinc-200');
    expect(within(row0).getByText('(Vocals, Guitar, Bass, Keyboards)').className).toContain('text-zinc-500');
    expect(within(row3).getByText('Tom Skinner').className).toContain('text-zinc-200');
    expect(within(row3).getByText('(Drums)').className).toContain('text-zinc-500');

    // Quiet "Also in" gold links sub-line on shared musicians only
    const yorkeLinks = screen.getByTestId('shared-member-links-0');
    expect(yorkeLinks.textContent).toBe('Also in Radiohead, Atoms for Peace');
    fireEvent.click(screen.getByTestId('shared-member-link-0-atoms-for-peace-us'));
    expect(onNodeClick).toHaveBeenCalledWith(atoms, true);

    const jonnyLinks = screen.getByTestId('shared-member-links-1');
    expect(jonnyLinks.textContent).toBe('Also in Radiohead');
    fireEvent.click(screen.getByTestId('shared-member-link-1-radiohead-gb'));
    expect(onNodeClick).toHaveBeenCalledWith(radioheadS1, true);

    // Mononym Chris & non-shared Tom Skinner have no "Also in" sub-line
    expect(within(row2).queryByTestId('shared-member-links-2')).toBeNull();
    expect(within(row3).queryByTestId('shared-member-links-3')).toBeNull();
  });

  it('collapses large MEMBERS lineups (> 6) via Show N more / Show less with print auto-expand and natural order', () => {
    const ensembleNode = makeArtistNode('ensemble-us', 'Large Ensemble', 'scene-1');
    const members = [
      'Alice One (Vocals)',
      'Bob Two (Guitar)',
      'Carol Three (Bass)',
      'Dave Four (Drums)',
      'Eve Five (Keys)',
      'Frank Six (Horns)',
      'Grace Seven (Strings)',
      'Hank Eight (Percussion)',
    ];
    const details = makeArtistDetails({
      details: { artist: 'Large Ensemble', genre: 'Post-Rock', origin: 'Chicago, USA', founded: '2000' },
      members,
      memberSlugs: ['alice-one', 'bob-two', 'carol-three', 'dave-four', 'eve-five', 'frank-six', 'grace-seven', 'hank-eight'],
    });

    render(
      <NodeDetailsCard
        node={ensembleNode}
        details={details}
        isLoading={false}
        isGlobalLoading={false}
        graphData={{ nodes: [ensembleNode], links: [] }}
        libraryArtists={[]}
        seedArtists={['Large Ensemble']}
        onAddArtist={vi.fn()}
        isSmallScreen={false}
        isPinned={false}
        onNodeClick={vi.fn()}
        onNavigate={vi.fn()}
        chatHistory={[]}
        isChatLoading={false}
        chatMode="instant"
        liveMessageCount={0}
        onAddToStack={vi.fn()}
        userTaste={[]}
      />
    );

    const toggleBtn = screen.getByTestId('members-expand-toggle');
    expect(toggleBtn.textContent).toBe('Show 2 more');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByTestId('member-row-5').className).toBe('block');
    expect(screen.getByTestId('member-row-6').className).toBe('hidden print:block');
    expect(screen.getByTestId('member-row-7').className).toBe('hidden print:block');

    fireEvent.click(toggleBtn);
    expect(toggleBtn.textContent).toBe('Show less');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId('member-row-6').className).toBe('block');
    expect(screen.getByTestId('member-row-7').className).toBe('block');

    fireEvent.click(toggleBtn);
    expect(toggleBtn.textContent).toBe('Show 2 more');
    expect(screen.getByTestId('member-row-6').className).toBe('hidden print:block');
  });

  it('orders Artist cards Bio -> Selected Works -> Members -> Scene Circle (with MEMBERS inside Marker surface) and preserves Label order', () => {
    const artistNode = makeArtistNode('the-smile-gb', 'The Smile', 'scene-1');
    const artistDetails = makeArtistDetails({
      discography: [{ albumName: 'Wall of Eyes', releaseYear: '2024', itunesCollectionId: 123 }],
    });
    const kwMarker: UserTaste = [
      {
        id: 'm-kw',
        name: 'Yorke Watch',
        color: 'sky',
        isActive: true,
        favoriteLabel: '',
        favoriteGenre: '',
        style: '',
        favoriteOrigin: '',
        eraMin: null,
        eraMax: null,
        keywords: 'Thom Yorke',
      },
    ];

    const { unmount } = render(
      <NodeDetailsCard
        node={artistNode}
        details={artistDetails}
        isLoading={false}
        isGlobalLoading={false}
        graphData={{ nodes: [artistNode], links: [] }}
        libraryArtists={[]}
        seedArtists={['The Smile']}
        onAddArtist={vi.fn()}
        isSmallScreen={false}
        isPinned={false}
        onNodeClick={vi.fn()}
        onNavigate={vi.fn()}
        chatHistory={[]}
        isChatLoading={false}
        chatMode="instant"
        liveMessageCount={0}
        onAddToStack={vi.fn()}
        userTaste={kwMarker}
      />
    );

    const bioHeading = screen.getByRole('heading', { name: 'Bio' });
    const selectedWorksSection = screen.getByTestId('selected-works-section');
    const membersSection = screen.getByTestId('members-section');
    const sceneCircleHeading = screen.getByRole('heading', { name: 'Scene Circle' });

    // Exact Artist order: Bio < Selected Works < Members < Scene Circle
    expect(bioHeading.compareDocumentPosition(selectedWorksSection) & globalThis.Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(selectedWorksSection.compareDocumentPosition(membersSection) & globalThis.Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(membersSection.compareDocumentPosition(sceneCircleHeading) & globalThis.Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // BIO and MEMBERS remain on the exact same single MarkerAnnotationSurface; zero marker annotations in Selected Works
    const bioSurface = bioHeading.closest('[data-marker-surface]');
    const membersSurface = membersSection.closest('[data-marker-surface]');
    expect(bioSurface).not.toBeNull();
    expect(membersSurface).toBe(bioSurface);
    expect(selectedWorksSection.querySelector('[data-marker-annotation]')).toBeNull();

    // Canonical MEMBERS spacing: mb-2 heading and space-y-2 list
    expect(within(membersSection).getByRole('heading', { name: 'Members' }).className).toContain('mb-2');
    expect(within(membersSection).getByRole('heading', { name: 'Members' }).className).not.toContain('mb-2.5');
    expect(membersSection.querySelector('ul')?.className).toBe('space-y-2');
    unmount();

    // Label cards keep Bio < Released Artists < Key Catalog Releases
    const labelNode: Node = {
      id: 'scene-1::xl-recordings',
      canonicalId: 'xl-recordings',
      sceneId: 'scene-1',
      label: 'XL Recordings',
      type: 'label',
      group: 2,
    };
    const labelDetails: NodeDetails = {
      summary: 'Independent British record label founded in London.',
      details: {
        artist: 'XL Recordings',
        genre: 'Electronic, Alternative',
        origin: 'London, United Kingdom',
        founded: '1989',
        notableArtists: ['Radiohead'],
      },
      discography: [{ albumName: 'In Rainbows', releaseYear: '2007' }],
      links: [],
    };

    render(
      <NodeDetailsCard
        node={labelNode}
        details={labelDetails}
        isLoading={false}
        isGlobalLoading={false}
        graphData={{ nodes: [labelNode], links: [] }}
        libraryArtists={[]}
        seedArtists={[]}
        onAddArtist={vi.fn()}
        isSmallScreen={false}
        isPinned={false}
        onNodeClick={vi.fn()}
        onNavigate={vi.fn()}
        chatHistory={[]}
        isChatLoading={false}
        chatMode="instant"
        liveMessageCount={0}
        onAddToStack={vi.fn()}
        userTaste={[]}
      />
    );

    const lblBioHeading = screen.getByRole('heading', { name: 'Bio' });
    const releasedArtistsHeading = screen.getByRole('heading', { name: 'Released Artists' });
    const keyCatalogSection = screen.getByTestId('selected-works-section');
    expect(lblBioHeading.compareDocumentPosition(releasedArtistsHeading) & globalThis.Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(releasedArtistsHeading.compareDocumentPosition(keyCatalogSection) & globalThis.Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
