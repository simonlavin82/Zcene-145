import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import {
  evaluateOriginMarkerMatch,
  buildMarkerProseRules,
  createMarkerSectionSeenSet,
  annotateTextWithMarkers,
  computeSectionBlockMarkerBudgets,
  matchCommaSeparatedLabelTokens,
  matchCommaSeparatedGenreTokens,
  splitOriginCountrySegment,
} from '../shared/markerAnnotation';
import { NodeDetailsCard, DetailsPanel } from '../components/DetailsPanel';
import { PROFILE_COLORS, MODAL_PROFILE_COLORS } from '../components/SharedModals';
import { MARKER_INK_TOKEN_LIST } from '../shared/markerInkTokens';
import type { GraphData, Node as ZceneNode, NodeDetails, ProjectScene, UserTaste } from '../types';

const readRepoFile = (relPath: string): string =>
  fs.readFileSync(path.resolve(__dirname, '..', relPath), 'utf8');

const makeArtistNode = (id: string, label: string, sceneId = 'scene-1', isSceneSeed = false): ZceneNode => ({
  id: `${sceneId}::${id}`,
  canonicalId: id,
  sceneId,
  label,
  type: 'artist',
  isSceneSeed,
  isSeed: isSceneSeed,
  group: 1,
} as ZceneNode);

const makeLabelNode = (id: string, label: string, sceneId = 'scene-1'): ZceneNode => ({
  id: `${sceneId}::${id}`,
  canonicalId: id,
  sceneId,
  label,
  type: 'label',
  group: 3,
} as ZceneNode);

const makeArtistDetails = (overrides: Partial<NodeDetails> = {}): NodeDetails => ({
  summary: 'Formed in 1987 in Washington, D.C., Fugazi shaped Post-Hardcore through Dischord Records and angular playing. Later mentions of Post-Hardcore and Dischord Records stay plain.',
  imageUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music125/v4/test/600x600bb.jpg',
  itunesArtistId: 12345,
  itunesScrapeVersion: 4,
  details: {
    artist: 'Fugazi',
    genre: 'Post-Hardcore',
    style: 'Angular',
    origin: 'Washington, D.C., United States',
    founded: '1987',
    notableArtists: ['Rites of Spring', 'Jawbox'],
  },
  members: ['Ian MacKaye (Vocals, Guitar)'],
  memberSlugs: ['ian-mackaye'],
  producers: ['Ted Niceley'],
  producerSlugs: ['ted-niceley'],
  discography: [{ albumName: 'Repeater', releaseYear: '1990' }],
  links: [],
  recommendationReason: 'Fugazi rewired independent touring and Post-Hardcore rhythm.',
  youtubeSearchQuery: 'Fugazi',
  sonicDna: {
    aggression: 7,
    atmosphere: 4,
    melody: 6,
    experimentation: 7,
    electronic: 1,
    drive: 8,
  },
  ...overrides,
});

const SAMPLE_TASTE: UserTaste = [
  {
    id: 'm-dc',
    name: 'DC Post-Hardcore',
    color: 'teal',
    isActive: true,
    favoriteLabel: 'Dischord Records',
    favoriteGenre: 'Post-Hardcore',
    style: 'Angular',
    favoriteOrigin: 'Washington, D.C., United States',
    eraMin: 1982,
    eraMax: 1995,
  },
  {
    id: 'm-emo',
    name: 'Midwest Emo',
    color: 'purple',
    isActive: true,
    favoriteLabel: 'Dischord Records',
    favoriteGenre: 'Emo',
    style: 'Raw',
    favoriteOrigin: 'UK',
    eraMin: 1990,
    eraMax: 2002,
  },
];

describe('V50.2 Phase 2: Tactile Markers Live Wiring & Full Doc Sync', () => {
  it('enforces strict Unicode whole-word boundaries, Era year ranges, label roots, and Origin aliases', () => {
    const rules = buildMarkerProseRules([
      {
        id: 'm1',
        name: 'Short Terms',
        color: 'purple',
        favoriteLabel: 'Dischord Records',
        favoriteGenre: 'Emo, Pop',
        style: 'Raw',
        favoriteOrigin: 'UK',
        eraMin: 1985,
        eraMax: 1995,
      },
      {
        id: 'm2',
        name: 'Punctuated Terms',
        color: 'teal',
        favoriteLabel: '4AD',
        favoriteGenre: 'Post-Hardcore',
        style: 'Angular',
        favoriteOrigin: 'Washington, D.C., United States',
        eraMin: 1980,
        eraMax: 1992,
      },
    ]);

    const seenNeg = createMarkerSectionSeenSet();
    const negSegs = annotateTextWithMarkers(
      'An emotional demo from a popular drawn portrait in 1962 or 1999 has zero hits, unlike 2029.',
      rules,
      seenNeg,
      { currentYear: 2026 }
    );
    expect(negSegs.filter((s) => s.markers.length > 0)).toHaveLength(0);

    const seenPos = createMarkerSectionSeenSet();
    const posSegs = annotateTextWithMarkers(
      'In 1987, Dischord and Post-Hardcore acts from Washington, D.C. and the U.K. intersected with 4AD and Emo.',
      rules,
      seenPos,
      { currentYear: 2026 }
    );
    const hitTexts = posSegs.filter((s) => s.markers.length > 0).map((s) => s.text);
    expect(hitTexts).toContain('1987');
    expect(hitTexts).toContain('Dischord');
    expect(hitTexts).toContain('Post-Hardcore');
    expect(hitTexts).toContain('Washington, D.C.');
    expect(hitTexts).toContain('U.K.');
    expect(hitTexts).toContain('4AD');
    expect(hitTexts).toContain('Emo');

    expect(evaluateOriginMarkerMatch('UK', 'London, England')).toBe(true);
    expect(evaluateOriginMarkerMatch('USA', 'Baltimore, United States')).toBe(true);
    expect(evaluateOriginMarkerMatch('Chicago, Illinois', 'New York, United States')).toBe(false);
  });

  it('enforces deterministic reading-order first-occurrence-per-section budgets and merges 2-marker overlaps', () => {
    const rules = buildMarkerProseRules(SAMPLE_TASTE);
    const blocks = [
      'Block 1 introduces **Dischord Records** and Post-Hardcore in 1987.',
      'Block 2 repeats Dischord Records and Post-Hardcore, then adds Angular playing.',
      'Block 3 repeats Angular again with zero remaining unseen tokens.',
    ];

    const budgets = computeSectionBlockMarkerBudgets(blocks, rules, 2026);
    expect(budgets).toHaveLength(3);
    expect(budgets[0].has('m-dc::label')).toBe(true);
    expect(budgets[0].has('m-emo::label')).toBe(true);
    expect(budgets[0].has('m-dc::genre')).toBe(true);
    expect(budgets[0].has('m-dc::era')).toBe(true);
    expect(budgets[1].has('m-dc::label')).toBe(false);
    expect(budgets[1].has('m-dc::genre')).toBe(false);
    expect(budgets[1].has('m-dc::style')).toBe(true);
    expect(budgets[2].size).toBe(0);

    // Overlap merge on Dischord Records across m-dc and m-emo
    const seen = createMarkerSectionSeenSet();
    const merged = annotateTextWithMarkers('Dischord Records shaped indie.', rules, seen, {
      allowedKeys: budgets[0],
      currentYear: 2026,
    });
    const dischordSeg = merged.find((s) => s.text === 'Dischord Records');
    expect(dischordSeg).toBeDefined();
    expect(dischordSeg!.markers.map((m) => m.id)).toEqual(['m-dc', 'm-emo']);
  });

  it('aligns SharedModals PROFILE_COLORS with shared/markerInkTokens', () => {
    expect(MODAL_PROFILE_COLORS.map((c) => c.name)).toEqual(
      MARKER_INK_TOKEN_LIST.map((t) => t.key)
    );
    expect(PROFILE_COLORS.length).toBe(8);
  });

  it('wires MarkerLoop, ProfileRow hover spotlighting, and BIO MarkerUnderline + search precedence in Deep Cuts', () => {
    const artistNode = makeArtistNode('fugazi-us', 'Fugazi', 'scene-1', true);
    const labelNode = makeLabelNode('dischord-records', 'Dischord Records', 'scene-1');
    const graphData: GraphData = {
      nodes: [artistNode, labelNode],
      links: [{ source: artistNode.id, target: labelNode.id, value: 0.7, weight: 0.7 }],
    };

    const { container } = render(
      <NodeDetailsCard
        node={artistNode}
        details={makeArtistDetails()}
        isLoading={false}
        isGlobalLoading={false}
        graphData={graphData}
        libraryArtists={[]}
        seedArtists={['Fugazi']}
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
        userTaste={SAMPLE_TASTE}
        searchQuery="Post-Hardcore"
      />
    );

    // Label metadata field has 2-color overlap loop (m-dc + m-emo) while keeping text neutral
    const labelLoop = screen.getByTestId('metadata-loop-label');
    expect(labelLoop).toHaveAttribute('data-marker-annotation', 'loop');
    expect(labelLoop).toHaveAttribute('data-visible-strokes', '2');
    expect(labelLoop.closest('p')?.className).toContain('text-zinc-200');
    expect(labelLoop.closest('p')?.getAttribute('style')).toBeNull();

    // FOUNDED ('era' slot) renders <MarkerLoop /> cleanly (m-dc hits 1982..1995 for 1987)
    const foundedLoop = screen.getByTestId('metadata-loop-founded');
    expect(foundedLoop).toHaveAttribute('data-marker-annotation', 'loop');
    expect(foundedLoop).toHaveAttribute('data-visible-strokes', '1');
    expect(foundedLoop.textContent).toBe('1987');

    // Hovering a Marker row previews data-marker-spotlight and softens non-spotlighted rows
    const meterSection = screen.getByTestId('markers-meter-section');
    const surfaceEl = meterSection.closest('[data-marker-surface]') as HTMLElement;
    expect(surfaceEl).not.toBeNull();
    const dcRow = within(meterSection).getByText('DC Post-Hardcore').closest('.zcene-marker-row') as HTMLElement;
    const emoRow = within(meterSection).getByText('Midwest Emo').closest('.zcene-marker-row') as HTMLElement;
    fireEvent.mouseEnter(dcRow);
    expect(surfaceEl).toHaveAttribute('data-marker-spotlight', 'm-dc');
    expect(emoRow).toHaveAttribute('data-marker-row-dimmed', 'true');
    expect(dcRow).not.toHaveAttribute('data-marker-row-dimmed');
    fireEvent.mouseLeave(dcRow);
    expect(surfaceEl).not.toHaveAttribute('data-marker-spotlight');
    expect(emoRow).not.toHaveAttribute('data-marker-row-dimmed');

    // Clicking a Marker bar pins/locks spotlight; hovering another previews and returns on leave
    const dcHitArea = screen.getByTestId('marker-bar-hit-area-m-dc');
    fireEvent.click(dcHitArea);
    expect(dcHitArea).toHaveAttribute('aria-pressed', 'true');
    expect(surfaceEl).toHaveAttribute('data-marker-spotlight', 'm-dc');
    expect(emoRow).toHaveAttribute('data-marker-row-dimmed', 'true');

    fireEvent.mouseEnter(emoRow);
    expect(surfaceEl).toHaveAttribute('data-marker-spotlight', 'm-emo');
    fireEvent.mouseLeave(emoRow);
    expect(surfaceEl).toHaveAttribute('data-marker-spotlight', 'm-dc');

    // Immediate desktop unpin: clicking pinned bar clears transient hover too even while mouse stays over
    fireEvent.mouseEnter(dcRow);
    fireEvent.click(dcHitArea);
    expect(dcHitArea).toHaveAttribute('aria-pressed', 'false');
    expect(surfaceEl).not.toHaveAttribute('data-marker-spotlight');
    expect(emoRow).not.toHaveAttribute('data-marker-row-dimmed');

    // Pressing Escape clears pinned spotlight
    fireEvent.click(dcHitArea);
    expect(dcHitArea).toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(dcHitArea).toHaveAttribute('aria-pressed', 'false');
    expect(surfaceEl).not.toHaveAttribute('data-marker-spotlight');

    // Keyboard Enter toggles pin and pointerDown outside clears pin
    fireEvent.keyDown(dcHitArea, { key: 'Enter' });
    expect(dcHitArea).toHaveAttribute('aria-pressed', 'true');
    fireEvent.pointerDown(document.body);
    expect(dcHitArea).toHaveAttribute('aria-pressed', 'false');
    expect(surfaceEl).not.toHaveAttribute('data-marker-spotlight');

    // Synthetic touch hover is ignored after a touch pointerDown
    fireEvent.pointerDown(dcRow, { pointerType: 'touch' });
    fireEvent.mouseEnter(dcRow);
    expect(surfaceEl).not.toHaveAttribute('data-marker-spotlight');

    // BIO composes searchQuery highlight with MarkerUnderline (search match takes visual precedence)
    const bioContainer = container.querySelector('.markdown-bio') as HTMLElement;
    expect(bioContainer).not.toBeNull();
    const searchHighlight = bioContainer.querySelector('span.bg-primary');
    expect(searchHighlight?.textContent).toBe('Post-Hardcore');
    expect(bioContainer.querySelectorAll('[data-marker-annotation="underline"]').length).toBeGreaterThanOrEqual(1);
    const dischordUnderline = Array.from(
      bioContainer.querySelectorAll('[data-marker-annotation="underline"]')
    ).find((el) => el.textContent === 'Dischord Records');
    expect(dischordUnderline).toHaveAttribute('data-visible-strokes', '2');
  });

  it('annotates Label card metadata (GENRE per-token, ORIGIN, FOUNDED) and BIO while keeping title unmarked and meter omitted', () => {
    const labelNode = makeLabelNode('equal-vision', 'Equal Vision', 'scene-1');
    const labelDetails: NodeDetails = {
      summary: 'Equal Vision Records is an independent record label founded in 1990 for hardcore punk.',
      imageUrl: null,
      details: {
        artist: 'Equal Vision',
        genre: 'Hardcore Punk, Post-Hardcore, Metalcore',
        origin: 'Albany, USA',
        founded: '1990',
        notableArtists: ['Bane'],
      },
      members: [],
      discography: [],
      links: [],
      recommendationReason: 'Essential independent label.',
      youtubeSearchQuery: 'Equal Vision',
    };
    const labelTaste: UserTaste = [
      {
        id: 'm-biohazard',
        name: 'Biohazard',
        color: 'purple',
        isActive: true,
        favoriteLabel: 'Roadrunner',
        favoriteGenre: 'Crossover Thrash',
        style: 'Aggressive',
        favoriteOrigin: 'Brooklyn, USA',
        eraMin: 1982,
        eraMax: 1992,
      },
      {
        id: 'm-h2o',
        name: 'H2O',
        color: 'teal',
        isActive: true,
        favoriteLabel: 'Bridge Nine',
        favoriteGenre: 'Hardcore Punk',
        style: 'Melodic',
        favoriteOrigin: 'USA',
        eraMin: 1989,
        eraMax: 1999,
      },
    ];
    const { container } = render(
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
        userTaste={labelTaste}
      />
    );

    // No 5-bar meter on Label cards
    expect(screen.queryByTestId('markers-meter-section')).toBeNull();

    // 30px Label display title remains unmarked
    const heading = screen.getByRole('heading', { name: 'Equal Vision' });
    expect(heading.querySelector('[data-marker-annotation]')).toBeNull();

    // Per-token GENRE loops only 'Hardcore Punk'
    const genreLoop = screen.getByTestId('metadata-loop-genre');
    expect(genreLoop.textContent).toBe('Hardcore Punk');
    expect(genreLoop).toHaveAttribute('data-marker-annotation', 'loop');

    // Country-only ORIGIN targets 'USA' only
    const originLoop = screen.getByTestId('metadata-loop-origin');
    expect(originLoop.textContent).toBe('USA');

    // FOUNDED gets 2-color overlap loop (1990 matches both 1982..1992 and 1989..1999)
    const foundedLoop = screen.getByTestId('metadata-loop-founded');
    expect(foundedLoop.textContent).toBe('1990');
    expect(foundedLoop).toHaveAttribute('data-visible-strokes', '2');

    // BIO gets fineliner underlines
    const bioContainer = container.querySelector('.markdown-bio') as HTMLElement;
    expect(bioContainer.querySelectorAll('[data-marker-annotation="underline"]').length).toBeGreaterThanOrEqual(1);
  });

  it('loops only individual matched tokens for comma-separated LABEL, GENRE, and country-only ORIGIN lists', () => {
    const labelSegs = matchCommaSeparatedLabelTokens(
      'Victory, Roadrunner, Century Media',
      (tok) => (tok === 'Roadrunner' ? [{ id: 'm1', name: 'Biohazard', color: 'purple' }] : [])
    );
    expect(labelSegs.filter((s) => s.markers.length > 0).map((s) => s.text)).toEqual(['Roadrunner']);
    expect(labelSegs.map((s) => s.text).join('')).toBe('Victory, Roadrunner, Century Media');

    const genreSegs = matchCommaSeparatedGenreTokens('Hardcore Punk, Post-Hardcore, Metalcore', [
      {
        id: 'm2',
        name: 'H2O',
        color: 'teal',
        favoriteGenre: 'Hardcore Punk',
        eraMin: null,
        eraMax: null,
      },
    ]);
    expect(genreSegs.filter((s) => s.markers.length > 0).map((s) => s.text)).toEqual(['Hardcore Punk']);

    const profilesById = new Map([
      [
        'm2',
        {
          id: 'm2',
          name: 'H2O',
          color: 'teal',
          favoriteOrigin: 'USA',
          eraMin: null,
          eraMax: null,
        },
      ],
    ]);
    const originSegs = splitOriginCountrySegment(
      'Thousand Oaks, USA',
      [{ id: 'm2', name: 'H2O', color: 'teal' }],
      profilesById
    );
    expect(originSegs).toEqual([
      { text: 'Thousand Oaks, ', markers: [] },
      { text: 'USA', markers: [{ id: 'm2', name: 'H2O', color: 'teal' }] },
    ]);
  });

  it('removes top Zine Marker strip, lifts spotlighting across all cards/essays with card-local pills, and prevents nested surface shadowing', () => {
    const fugaziNode = makeArtistNode('fugazi-us', 'Fugazi', 'scene-1', true);
    const jawboxNode = makeArtistNode('jawbox-us', 'Jawbox', 'scene-1', false);
    const labelNode = makeLabelNode('dischord-records', 'Dischord Records', 'scene-1');
    const graphData: GraphData = {
      nodes: [fugaziNode, jawboxNode, labelNode],
      links: [
        { source: fugaziNode.id, target: labelNode.id, value: 0.7, weight: 0.7 },
        { source: jawboxNode.id, target: labelNode.id, value: 0.7, weight: 0.7 },
      ],
    };
    const scene: ProjectScene = {
      sceneId: 'scene-1',
      sceneIndex: 0,
      title: 'Fugazi',
      seedArtists: 'Fugazi',
      seedIds: ['fugazi-us'],
      discoveryFilters: {
        yearRange: { min: 1965, max: 2024 },
        includedCountries: [],
        excludedCountries: [],
        genres: [],
        labels: [],
      } as any,
      centerOffset: { x: 1000, y: 1000 },
      status: 'completed',
      updatedAt: 1700000000000,
      synthesisRationale: 'In 1987, Dischord Records launched a Post-Hardcore blueprint.\n\nRepeated Dischord Records and Post-Hardcore stay unannotated.',
      graphData,
    };
    const detailsCache = new Map<string, NodeDetails>([
      [fugaziNode.id, makeArtistDetails()],
      ['fugazi-us', makeArtistDetails()],
      [jawboxNode.id, makeArtistDetails({
        summary: 'Jawbox emerged in 1989 with angular Post-Hardcore songs on Dischord Records.',
        details: {
          artist: 'Jawbox',
          genre: 'Post-Hardcore',
          style: 'Angular',
          origin: 'Washington, D.C., United States',
          founded: '1989',
          notableArtists: ['Fugazi'],
        },
      })],
      ['jawbox-us', makeArtistDetails({
        summary: 'Jawbox emerged in 1989 with angular Post-Hardcore songs on Dischord Records.',
        details: {
          artist: 'Jawbox',
          genre: 'Post-Hardcore',
          style: 'Angular',
          origin: 'Washington, D.C., United States',
          founded: '1989',
          notableArtists: ['Fugazi'],
        },
      })],
      [labelNode.id, {
        summary: 'Dischord Records launched in 1980 for Post-Hardcore.',
        imageUrl: null,
        details: {
          artist: 'Dischord Records',
          genre: 'Post-Hardcore',
          origin: 'Washington, D.C., United States',
          founded: '1980',
          notableArtists: ['Fugazi'],
        },
        members: [],
        discography: [],
        links: [],
        recommendationReason: 'Essential label.',
        youtubeSearchQuery: 'Dischord',
      }],
    ]);
    const onUpdateTasteProfile = vi.fn();

    const { container } = render(
      <DetailsPanel
        selectedNode={fugaziNode}
        activeNodes={[fugaziNode, jawboxNode, labelNode]}
        detailsCache={detailsCache}
        loadingNodeIds={new Set()}
        onTogglePinNode={vi.fn()}
        pinnedNodes={new Set()}
        onRefreshNode={vi.fn()}
        error={null}
        systemError={null}
        graphData={graphData}
        libraryArtists={[]}
        seedArtists={['Fugazi']}
        onAddArtist={vi.fn()}
        isCollapsed={false}
        onToggleCollapse={vi.fn()}
        isSmallScreen={false}
        onNodeClick={vi.fn()}
        onNavigate={vi.fn()}
        isGlobalLoading={false}
        unreadCount={0}
        isActive={true}
        isMagazineViewOpen={true}
        onMagazineViewToggle={vi.fn()}
        chatHistories={new Map()}
        onUpdateChatHistories={vi.fn()}
        onAddToStack={vi.fn()}
        userTaste={SAMPLE_TASTE}
        onUpdateTasteProfile={onUpdateTasteProfile}
        scenes={[scene]}
        activeSceneId="scene-1"
      />
    );

    // Top Zine toggle strip removed; MyTasteDialog is single source of truth
    expect(screen.queryByTestId('zine-marker-layer-bar')).toBeNull();

    // Automatic hidden print:flex PDF legend remains present for active Markers
    const legend = screen.getByTestId('zine-print-marker-legend');
    expect(legend.className).toContain('hidden');
    expect(legend.className).toContain('print:flex');
    expect(legend.textContent).toContain('DC Post-Hardcore');
    expect(legend.textContent).toContain('Midwest Emo');

    // No nested [data-marker-surface] wrappers inside Zine cards (zero shadowing)
    const zineSurface = screen.getByTestId('zine-marker-surface');
    expect(zineSurface.querySelectorAll('[data-marker-surface]')).toHaveLength(0);

    // First-occurrence cap in Zine single-scene essay: Dischord Records appears twice, only first underlined
    const essaySection = container.querySelector('[data-zine-section-body="scene-1"]') as HTMLElement;
    const dischordUnderlines = Array.from(
      essaySection.querySelectorAll('[data-marker-annotation="underline"]')
    ).filter((el) => el.textContent === 'Dischord Records');
    expect(dischordUnderlines).toHaveLength(1);
    expect(dischordUnderlines[0]).toHaveAttribute('data-visible-strokes', '2');

    // Pinning m-dc on Card 1 (Fugazi) spotlights the ENTIRE Zine, dims m-emo rows on BOTH cards,
    // and anchors aria-pressed="true" strictly to Card 1 (Card 2 stays false)
    const fugaziCard = container.querySelector(`[data-node-id="${fugaziNode.id}"]`) as HTMLElement;
    const jawboxCard = container.querySelector(`[data-node-id="${jawboxNode.id}"]`) as HTMLElement;
    const fugaziDcHit = within(fugaziCard).getByTestId('marker-bar-hit-area-m-dc');
    const jawboxDcHit = within(jawboxCard).getByTestId('marker-bar-hit-area-m-dc');
    const fugaziEmoRow = within(fugaziCard).getByText('Midwest Emo').closest('.zcene-marker-row') as HTMLElement;
    const jawboxEmoRow = within(jawboxCard).getByText('Midwest Emo').closest('.zcene-marker-row') as HTMLElement;
    const fugaziDcRow = within(fugaziCard).getByText('DC Post-Hardcore').closest('.zcene-marker-row') as HTMLElement;

    fireEvent.click(fugaziDcHit);
    expect(zineSurface).toHaveAttribute('data-marker-spotlight', 'm-dc');
    expect(fugaziDcHit).toHaveAttribute('aria-pressed', 'true');
    expect(jawboxDcHit).toHaveAttribute('aria-pressed', 'false');
    expect(fugaziEmoRow).toHaveAttribute('data-marker-row-dimmed', 'true');
    expect(jawboxEmoRow).toHaveAttribute('data-marker-row-dimmed', 'true');

    // Clicking the pinned bar again immediately clears spotlight even while pointer hovers
    fireEvent.mouseEnter(fugaziDcRow);
    fireEvent.click(fugaziDcHit);
    expect(zineSurface).not.toHaveAttribute('data-marker-spotlight');
    expect(fugaziDcHit).toHaveAttribute('aria-pressed', 'false');
    expect(jawboxEmoRow).not.toHaveAttribute('data-marker-row-dimmed');

    // Re-pin then verify document-level Escape and outside pointerdown clear cleanly
    fireEvent.click(fugaziDcHit);
    expect(zineSurface).toHaveAttribute('data-marker-spotlight', 'm-dc');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(zineSurface).not.toHaveAttribute('data-marker-spotlight');

    fireEvent.click(fugaziDcHit);
    expect(zineSurface).toHaveAttribute('data-marker-spotlight', 'm-dc');
    fireEvent.pointerDown(document.body);
    expect(zineSurface).not.toHaveAttribute('data-marker-spotlight');
    expect(onUpdateTasteProfile).not.toHaveBeenCalled();
  });

  it('keeps print CSS contracts, locked V49.0 / 50 Laws headings, and zero em-dashes in Phase 2 docs', () => {
    const cssSrc = readRepoFile('index.css');
    expect(cssSrc).toContain('.zine-print-root .zine-print-marker-bar[data-matched="true"]');
    expect(cssSrc).toContain('.zine-print-root .zcene-marker-chip-dot');
    expect(cssSrc).toContain('.zine-print-root .zine-print-marker-hit-count');
    expect(cssSrc).toContain('.zcene-marker-row[data-marker-row-dimmed="true"]');
    expect(cssSrc).toContain('.zine-print-root .zcene-marker-row');

    const detailsSrc = readRepoFile('components/DetailsPanel.tsx');
    expect(detailsSrc).toContain('-mx-2.5 px-2.5 pt-6 pb-6 overflow-x-clip');

    const truthSrc = readRepoFile('architecture_truth.md');
    const engineSrc = readRepoFile('components/EnginePage.tsx');
    const helpSrc = readRepoFile('components/HelpPage.tsx');
    const dsSrc = readRepoFile('components/DesignSystem.tsx');
    const runbookSrc = readRepoFile('docs/backend-regression-runbook.ts');
    const matcherSrc = readRepoFile('shared/markerAnnotation.ts');

    expect(truthSrc).toContain('V49.0, 50 Laws');
    expect(truthSrc).toContain('v50.1');
    expect(truthSrc).toContain('v50.2');
    expect(engineSrc).toContain('Zcene V49.0 Blueprint');
    expect(engineSrc).toContain('50 Laws');
    expect(engineSrc).toContain('V50.2');
    expect(helpSrc).toContain('hand-drawn pen loops');
    expect(dsSrc).toContain('v50.2');
    expect(runbookSrc).toContain('# V49.0 Regression Suite (Full-Stack)');
    expect(matcherSrc).not.toContain('\u2014');
  });
});
