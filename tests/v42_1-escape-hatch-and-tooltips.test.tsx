import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('firebase/functions', () => ({
  getFunctions: vi.fn(),
  httpsCallable: vi.fn(),
}));

vi.mock('../services/firebaseConfig', () => ({
  functions: {},
  db: {},
  auth: {},
}));

import { httpsCallable } from 'firebase/functions';
import { ConsolidatedValidationModal, filterOriginCountriesWithAliases } from '../components/SharedModals';
import { MODAL_RECEIPT_CARD_CLASS } from '../components/ui/Dialog';
import MusicGraph, {
  computeDesktopTooltipPosition,
  resolveDesktopTooltipBounds,
  DESKTOP_TOOLTIP_NODE_GAP,
} from '../components/MusicGraph';
import fs from 'fs';
import path from 'path';
import {
  sanitizeDirectionalLinkContext,
  extractNarrativeCoMentionContext,
  resolveFallbackRelationContext,
} from '../shared/linkContext';

describe('Architecture V42.1: Blank-Input Escape Hatch UX, Warm Ambiguous 3rd-Homonym Trigger & Zero "Is connected to" Tooltips', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('1. Escape Hatch Blank Initialization & Zero Rejected-Genre Bleed (<ConsolidatedValidationModal>)', () => {
    it('initializes both Country/Origin and Genre inputs as "" when rejecting Klear (USA • Post-Grunge) and never falls back to rejected genre', async () => {
      const onConfirm = vi.fn();
      const mockSeed = [
        {
          id: 'klear',
          query: 'Klear',
          predictedOrigin: 'USA',
          genre: 'Post-Grunge',
          isKnownCacheHit: false,
        },
      ];

      // Simulate Flash returning Thailand with empty/omitted genre when user leaves Genre blank
      const mockCallable = vi.fn().mockResolvedValue({
        data: {
          isValid: true,
          id: 'Klear',
          origin: 'Thailand',
          genre: '',
          hasCollision: false,
          candidates: [
            {
              id: 'klear-th',
              name: 'Klear',
              origin: 'Thailand',
              genre: '',
              disambiguationSnippet: 'Thai pop-rock band formed in Bangkok.',
            },
          ],
        },
      });
      (httpsCallable as any).mockReturnValue(mockCallable);

      render(
        <ConsolidatedValidationModal
          isOpen={true}
          seeds={mockSeed}
          onConfirm={onConfirm}
          onCancel={vi.fn()}
        />
      );

      expect(screen.getByTestId('validation-origin-text')).toHaveTextContent('USA • Post-Grunge');

      fireEvent.click(screen.getByText('Not this artist?'));

      const originInput = screen.getByPlaceholderText('e.g. United Kingdom');
      const genreInput = screen.getByPlaceholderText('e.g. Post-Punk');
      expect(screen.getByLabelText('Origin / Country (required)')).toBe(originInput);
      expect(screen.getByLabelText('Genre (optional)')).toBe(genreInput);

      // Both inputs MUST initialize blank ("") — never pre-populated with USA or Post-Grunge
      expect(originInput).toHaveValue('');
      expect(genreInput).toHaveValue('');
      expect(originInput.className).toContain('h-10');
      expect(originInput.className).toContain('rounded-xl');
      expect(originInput.className).toContain('focus:border-primary');
      expect(originInput.className).not.toContain('focus:border-amber-500');
      expect(genreInput.className).toContain('h-10');
      expect(genreInput.className).toContain('rounded-xl');
      expect(genreInput.className).toContain('focus:border-primary');
      expect(genreInput.className).not.toContain('focus:border-amber-500');

      // User types ONLY "Thailand" and clicks Apply
      fireEvent.change(originInput, { target: { value: 'Thailand' } });
      fireEvent.click(screen.getByText('Apply'));

      expect(mockCallable).toHaveBeenCalledWith({
        seed: 'Klear',
        originHint: 'Thailand',
        genreHint: undefined,
      });

      await waitFor(() => {
        expect(screen.getByTestId('validation-origin-text')).toHaveTextContent('Thailand');
      });

      // Rejected homonym's "Post-Grunge" MUST NOT bleed into the confirmed Thai artist
      expect(screen.getByTestId('validation-origin-text')).not.toHaveTextContent('Post-Grunge');

      fireEvent.click(screen.getByTestId('validation-confirm-button'));
      await waitFor(() => {
        expect(onConfirm).toHaveBeenCalledTimes(1);
      });
      expect(onConfirm.mock.calls[0][0][0].predictedOrigin).toBe('Thailand');
      expect(onConfirm.mock.calls[0][0][0].genre).toBe('');
      expect(onConfirm.mock.calls[0][0][0].candidateId).toBe('klear-th');
    });

    it('renders "Not listed? Specify another origin" on warm isAmbiguous radio cards so a 3rd homonym can always be specified', async () => {
      const onConfirm = vi.fn();
      const ambiguousSeed = [
        {
          id: 'klear',
          query: 'Klear',
          predictedOrigin: 'USA',
          genre: 'Post-Grunge',
          isKnownCacheHit: true,
          isAmbiguous: true,
          selectedCandidateId: 'klear-us',
          candidates: [
            {
              id: 'klear-us',
              name: 'Klear',
              origin: 'USA',
              genre: 'Post-Grunge',
              disambiguationSnippet: 'American post-grunge band from Buffalo, New York.',
            },
            {
              id: 'klear-th',
              name: 'Klear',
              origin: 'Thailand',
              genre: 'Pop Rock',
              disambiguationSnippet: 'Prominent Thai pop rock band signed to Genie Records.',
            },
          ],
        },
      ];

      const mockCallable = vi.fn().mockResolvedValue({
        data: {
          isValid: true,
          id: 'Klear',
          origin: 'Sweden',
          genre: 'Synthpop',
          hasCollision: false,
          candidates: [
            {
              id: 'klear-se',
              name: 'Klear',
              origin: 'Sweden',
              genre: 'Synthpop',
              disambiguationSnippet: 'Swedish synthpop project from Stockholm.',
            },
          ],
        },
      });
      (httpsCallable as any).mockReturnValue(mockCallable);

      render(
        <ConsolidatedValidationModal
          isOpen={true}
          seeds={ambiguousSeed}
          onConfirm={onConfirm}
          onCancel={vi.fn()}
        />
      );

      const thirdHomonymBtn = screen.getByText('Not listed? Specify another origin');
      expect(thirdHomonymBtn).toBeInTheDocument();

      fireEvent.click(thirdHomonymBtn);

      const confirmBtn = screen.getByTestId('validation-confirm-button');
      expect(confirmBtn).toBeDisabled();

      const originInput = screen.getByPlaceholderText('e.g. United Kingdom');
      const genreInput = screen.getByPlaceholderText('e.g. Post-Punk');
      expect(screen.getByLabelText('Origin / Country (required)')).toBe(originInput);
      expect(screen.getByLabelText('Genre (optional)')).toBe(genreInput);
      expect(originInput).toHaveValue('');
      expect(genreInput).toHaveValue('');

      fireEvent.change(originInput, { target: { value: 'Sweden' } });
      fireEvent.click(screen.getByText('Apply'));

      await waitFor(() => {
        expect(screen.getByTestId('validation-origin-text')).toHaveTextContent('Sweden • Synthpop');
      });

      expect(confirmBtn).not.toBeDisabled();
      fireEvent.click(confirmBtn);
      await waitFor(() => {
        expect(onConfirm).toHaveBeenCalledTimes(1);
      });
      expect(onConfirm.mock.calls[0][0][0].isAmbiguous).toBe(false);
      expect(onConfirm.mock.calls[0][0][0].candidateId).toBe('klear-se');
    });
  });

  describe('2. Directional Link Context Sanitization & Deterministic Tooltip Fallback ([Rule 23] & [Rule 26])', () => {
    it('strips duplicate leading/trailing artist names and rejects generic "is connected to" strings', () => {
      expect(sanitizeDirectionalLinkContext('is connected to', 'Lomosonic', 'Labanoon')).toBe('');
      expect(sanitizeDirectionalLinkContext('Is connected to Labanoon', 'Lomosonic', 'Labanoon')).toBe('');
      expect(
        sanitizeDirectionalLinkContext(
          '**Lomosonic** and **Labanoon** kept the explosive live energy alive, merging alternative soundscapes',
          'Lomosonic',
          'Labanoon'
        )
      ).toBe('kept the explosive live energy alive alongside');
      expect(
        sanitizeDirectionalLinkContext(
          'traded stadium rock hooks with Labanoon',
          'Lomosonic',
          'Labanoon'
        )
      ).toBe('traded stadium rock hooks with');
    });

    it('resolves missing edge context via exact priority order: legacy context -> shared label -> narrative co-mention -> shared genre/country -> lineage', () => {
      const rationale = `In the heat of early 2000s Bangkok, rock music underwent a massive chemical shift.\n\n• **Lomosonic** and **Labanoon** kept the explosive live energy alive, merging alternative soundscapes with undeniable hookcraft.`;

      expect(extractNarrativeCoMentionContext(rationale, 'Lomosonic', 'Labanoon')).toBe(
        'kept the explosive live energy alive alongside'
      );

      // 1. Legacy non-generic context wins first
      expect(
        resolveFallbackRelationContext({
          sourceNode: { id: 'lomosonic-th', type: 'artist', label: 'Lomosonic' },
          targetNode: { id: 'labanoon-th', type: 'artist', label: 'Labanoon' },
          legacyLinkContext: 'co-headlined Bangkok festival bills with',
          synthesisRationale: rationale,
        })
      ).toBe('co-headlined Bangkok festival bills with');

      // 2. Shared label beats narrative co-mention and shared country
      expect(
        resolveFallbackRelationContext({
          sourceNode: { id: 'lomosonic-th', type: 'artist', label: 'Lomosonic' },
          targetNode: { id: 'labanoon-th', type: 'artist', label: 'Labanoon' },
          allNodes: [
            { id: 'lomosonic-th', type: 'artist', label: 'Lomosonic' },
            { id: 'labanoon-th', type: 'artist', label: 'Labanoon' },
            { id: 'genie', type: 'label', label: 'Genie' },
            { id: 'thailand', type: 'country', label: 'Thailand' },
          ],
          allLinks: [
            { source: 'lomosonic-th', target: 'genie' },
            { source: 'labanoon-th', target: 'genie' },
            { source: 'lomosonic-th', target: 'thailand' },
            { source: 'labanoon-th', target: 'thailand' },
          ],
          synthesisRationale: rationale,
        })
      ).toBe('shares the Genie roster with');

      // 3. Narrative co-mention (exact jU000m7fGZP3WHahvwzc Lomosonic <-> Labanoon case where labels differ!)
      expect(
        resolveFallbackRelationContext({
          sourceNode: { id: 'lomosonic-th', type: 'artist', label: 'Lomosonic' },
          targetNode: { id: 'labanoon-th', type: 'artist', label: 'Labanoon' },
          allNodes: [
            { id: 'lomosonic-th', type: 'artist', label: 'Lomosonic' },
            { id: 'labanoon-th', type: 'artist', label: 'Labanoon' },
            { id: 'sanamluang', type: 'label', label: 'Sanamluang Music' },
            { id: 'genie', type: 'label', label: 'Genie' },
            { id: 'thailand', type: 'country', label: 'Thailand' },
          ],
          allLinks: [
            { source: 'lomosonic-th', target: 'sanamluang' },
            { source: 'labanoon-th', target: 'genie' },
            { source: 'lomosonic-th', target: 'thailand' },
            { source: 'labanoon-th', target: 'thailand' },
          ],
          synthesisRationale: rationale,
        })
      ).toBe('kept the explosive live energy alive alongside');

      // 4. Shared Genre + Country scene when not co-mentioned in same sentence
      expect(
        resolveFallbackRelationContext({
          sourceNode: { id: 'bodyslam-th', type: 'artist', label: 'Bodyslam' },
          targetNode: { id: 'potato-th', type: 'artist', label: 'Potato' },
          allNodes: [
            { id: 'bodyslam-th', type: 'artist', label: 'Bodyslam' },
            { id: 'potato-th', type: 'artist', label: 'Potato' },
            { id: 'pop-rock', type: 'genre', label: 'Pop Rock' },
            { id: 'thailand', type: 'country', label: 'Thailand' },
          ],
          allLinks: [
            { source: 'bodyslam-th', target: 'pop-rock' },
            { source: 'potato-th', target: 'pop-rock' },
            { source: 'bodyslam-th', target: 'thailand' },
            { source: 'potato-th', target: 'thailand' },
          ],
        })
      ).toBe('shares the Thailand Pop Rock scene with');

      // 5. Ultimate fallback is never "is connected to"
      const ultimate = resolveFallbackRelationContext({
        sourceNode: { id: 'a', type: 'artist', label: 'Artist A' },
        targetNode: { id: 'b', type: 'artist', label: 'Artist B' },
      });
      expect(ultimate).toBe('shares scene lineage with');
      expect(ultimate.toLowerCase()).not.toContain('connected to');
    });
  });

  describe('3. Desktop Hover Tooltip Viewport Portal & Strict pointer-events: none ([Option A])', () => {
    it('always applies pointer-events: none to desktop hover tooltips even when connections.length > 3', async () => {
      global.ResizeObserver = class {
        cb: any;
        observed = new Set<any>();
        constructor(cb: any) {
          this.cb = cb;
        }
        observe(target: any) {
          if (this.cb && !this.observed.has(target)) {
            this.observed.add(target);
            this.cb([{ contentRect: { width: 800, height: 600 }, target }]);
          }
        }
        unobserve(target: any) {
          this.observed.delete(target);
        }
        disconnect() {
          this.observed.clear();
        }
      } as any;

      const mockNode = {
        id: 'rocking-horse-winner',
        type: 'artist',
        label: 'Rocking Horse Winner',
        x: 235,
        y: 300,
      };
      const mockConnectedArtists = Array.from({ length: 10 }, (_, i) => ({
        id: `connected-artist-${i}`,
        type: 'artist',
        label: `Peer Artist ${i + 1}`,
        x: 100 + i * 20,
        y: 100 + i * 20,
      }));
      const mockLinks = mockConnectedArtists.map(target => ({
        source: 'rocking-horse-winner',
        target: target.id,
        context: 'shared scene lineage with',
      }));

      const mockData = {
        nodes: [mockNode, ...mockConnectedArtists],
        links: mockLinks,
      };

      const defaultFilters = {
        seed: true,
        recommended: true,
        artist: true,
        label: true,
        genre: true,
        country: true,
        founded: true,
      };

      const { container, unmount } = render(
        <MusicGraph
          data={mockData as any}
          libraryArtists={[]}
          seedArtists={['Rocking Horse Winner']}
          onNodeClick={vi.fn()}
          selectedNode={null}
          isSmallScreen={false}
          activeFilters={defaultFilters as any}
          searchQuery=""
          setSearchQuery={vi.fn()}
          toggleFilter={vi.fn()}
          legendConfig={{}}
          legendOrder={[]}
          detailsCache={new Map()}
        />
      );

      await waitFor(() => {
        const nodeElements = container.querySelectorAll('g.node-element');
        expect(nodeElements.length).toBeGreaterThan(0);
      });

      const graphContainer = container.firstElementChild as HTMLElement;
      const svg = container.querySelector('svg') as SVGSVGElement;
      const rectSpy = vi.spyOn(graphContainer, 'getBoundingClientRect').mockReturnValue({
        left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600, x: 0, y: 0, toJSON: () => ({}),
      } as DOMRect);

      const nodeElements = container.querySelectorAll('g.node-element');
      const targetG = Array.from(nodeElements).find(el => el.textContent?.includes('Rocking Horse Winner')) || nodeElements[0];

      fireEvent.mouseEnter(targetG);

      let tooltipEl: HTMLElement | null = null;
      await waitFor(() => {
        const tooltip = document.querySelector('[data-testid="musicgraph-desktop-hover-tooltip"]') as HTMLElement | null;
        expect(tooltip).toBeInTheDocument();
        // Assert unconditional pointer-events: none and zIndex: 60 on desktop
        expect(tooltip).toHaveStyle({ pointerEvents: 'none', zIndex: '60', position: 'fixed' });
        tooltipEl = tooltip;
      });

      // Desktop zoom updates tooltip style via ref directly and caches container viewport rect per gesture
      const initialLeft = tooltipEl!.style.left;
      rectSpy.mockClear();
      fireEvent.wheel(svg, { deltaY: -120, clientX: 400, clientY: 300 });
      fireEvent.wheel(svg, { deltaY: -120, clientX: 400, clientY: 300 });
      expect(tooltipEl!.style.left).not.toBe(initialLeft);
      expect(rectSpy.mock.calls.length).toBeLessThanOrEqual(2);
      unmount();

      // Mobile pan/zoom: banner opens on tap and zoom triggers zero container layout reflows
      const mobileRender = render(
        <MusicGraph
          data={mockData as any}
          libraryArtists={[]}
          seedArtists={['Rocking Horse Winner']}
          onNodeClick={vi.fn()}
          selectedNode={null}
          isSmallScreen={true}
          activeFilters={defaultFilters as any}
          searchQuery=""
          setSearchQuery={vi.fn()}
          toggleFilter={vi.fn()}
          legendConfig={{}}
          legendOrder={[]}
          detailsCache={new Map()}
        />
      );

      await waitFor(() => {
        expect(mobileRender.container.querySelectorAll('g.node-element').length).toBeGreaterThan(0);
      });

      const mobileContainer = mobileRender.container.firstElementChild as HTMLElement;
      const mobileSvg = mobileRender.container.querySelector('svg') as SVGSVGElement;
      const mobileRectSpy = vi.spyOn(mobileContainer, 'getBoundingClientRect').mockReturnValue({
        left: 0, top: 0, width: 390, height: 700, right: 390, bottom: 700, x: 0, y: 0, toJSON: () => ({}),
      } as DOMRect);

      const mobileTargetG = Array.from(mobileRender.container.querySelectorAll('g.node-element'))
        .find(el => el.textContent?.includes('Rocking Horse Winner')) || mobileRender.container.querySelectorAll('g.node-element')[0];
      fireEvent.click(mobileTargetG);

      await waitFor(() => {
        expect(mobileRender.getByTestId('musicgraph-mobile-banner')).toBeInTheDocument();
      });

      mobileRectSpy.mockClear();
      fireEvent.wheel(mobileSvg, { deltaY: -120, clientX: 195, clientY: 350 });
      fireEvent.wheel(mobileSvg, { deltaY: -120, clientX: 195, clientY: 350 });
      expect(mobileRectSpy).not.toHaveBeenCalled();
    });

    it('anchors desktop tooltip outside the node radius without overlapping nodeScreenX in narrow 3-column mode', () => {
      // In narrow 3-column mode, center CONNECTIONS canvas is ~470px wide (e.g. left: 400, right: 870 in a 1440px viewport)
      // Centered node at nodeScreenX = 635, nodeScreenY = 400. Hit-box radius = 35px. Tooltip width = 320px.
      const pos = computeDesktopTooltipPosition({
        nodeScreenX: 635,
        nodeScreenY: 400,
        tooltipHeight: 440,
        tooltipWidth: 320,
        nodeRadius: 35,
        margin: 16,
        viewportWidth: 1440,
        viewportHeight: 900,
        minTop: 72,
      });

      expect(pos.isFlipped).toBe(false);
      // Default anchors to the right: nodeScreenX (635) + 35 + 16 = 686
      expect(pos.left).toBe(686);
      // Crucial: left edge must be strictly greater than nodeScreenX + nodeRadius (670) to prevent any node overlap
      expect(pos.left).toBeGreaterThan(635 + 35);
      // Vertically centered at 400 - 440/2 = 180, within [72, 900 - 440 - 16 = 444]
      expect(pos.top).toBe(180);
    });

    it('flips desktop tooltip cleanly to the left of the node when near the right viewport edge', () => {
      // Node positioned near the right edge (nodeScreenX = 1300 in a 1400px viewport)
      const pos = computeDesktopTooltipPosition({
        nodeScreenX: 1300,
        nodeScreenY: 350,
        tooltipHeight: 400,
        tooltipWidth: 320,
        nodeRadius: 35,
        margin: 16,
        viewportWidth: 1400,
        viewportHeight: 900,
        minTop: 72,
      });

      expect(pos.isFlipped).toBe(true);
      // Flipped to left: nodeScreenX (1300) - 35 - 16 - 320 = 929
      expect(pos.left).toBe(929);
      // Crucial: right edge of tooltip (929 + 320 = 1249) must be strictly less than nodeScreenX - nodeRadius (1265)
      expect(pos.left + 320).toBeLessThan(1300 - 35);
    });

    it('accurately clamps vertical positioning between 72px and viewport bottom for tall tooltips', () => {
      // 1. Tooltip near top header (nodeScreenY = 100, targetTop = 100 - 220 = -120)
      const topClamped = computeDesktopTooltipPosition({
        nodeScreenX: 500,
        nodeScreenY: 100,
        tooltipHeight: 440,
        tooltipWidth: 320,
        viewportWidth: 1400,
        viewportHeight: 900,
        minTop: 72,
      });
      expect(topClamped.top).toBe(72);

      // 2. Tooltip near viewport bottom (nodeScreenY = 850, targetTop = 850 - 220 = 630)
      const bottomClamped = computeDesktopTooltipPosition({
        nodeScreenX: 500,
        nodeScreenY: 850,
        tooltipHeight: 440,
        tooltipWidth: 320,
        viewportWidth: 1400,
        viewportHeight: 900,
        minTop: 72,
      });
      // maxTop = 900 - 440 - 16 = 444
      expect(bottomClamped.top).toBe(444);
    });

    it('keeps right-side Connections nodes right-anchored past the panel divider when viewport room exists', () => {
      // Node near right edge of Connections (nodeScreenX = 820) inside a 1440px browser viewport:
      // 820 + 35 + 16 + 320 = 1191 <= 1440 - 16, so tooltip opens right cleanly without crowding canvas center.
      const pos = computeDesktopTooltipPosition({
        nodeScreenX: 820,
        nodeScreenY: 360,
        tooltipHeight: 320,
        tooltipWidth: 320,
        nodeRadius: 35,
        margin: 16,
        viewportWidth: 1440,
        viewportHeight: 900,
        minTop: 72,
      });

      expect(pos.isFlipped).toBe(false);
      expect(pos.left).toBe(871);
      expect(pos.top).toBe(200);
    });

    it('Pass 6: enforces wider DESKTOP_TOOLTIP_NODE_GAP (36px -> 71px from node center) past the node ring', () => {
      expect(DESKTOP_TOOLTIP_NODE_GAP).toBe(36);
      const pos = computeDesktopTooltipPosition({
        nodeScreenX: 300,
        nodeScreenY: 400,
        tooltipHeight: 320,
        tooltipWidth: 320,
        nodeRadius: 35,
        nodeGap: DESKTOP_TOOLTIP_NODE_GAP,
        margin: 16,
        viewportWidth: 1440,
        viewportHeight: 900,
      });

      expect(pos.isFlipped).toBe(false);
      // 300 + 35 + 36 = 371
      expect(pos.left).toBe(371);
    });

    it('Pass 6: clamps desktop snippet inside canvas bounds (CONNECTIONS header, wide Legend bar, bottom edge, and left-flip before DEEP CUTS with narrow 3-col fallback)', () => {
      const wideBounds = resolveDesktopTooltipBounds(
        { left: 160, right: 940, top: 112, bottom: 860, width: 780, height: 748 },
        false,
        1440,
        900
      );
      expect(wideBounds.minTop).toBe(180); // 112 + 68 clears CONNECTIONS header + wide Legend bar
      expect(wideBounds.minLeft).toBe(176);
      expect(wideBounds.maxRight).toBe(924);
      expect(wideBounds.maxBottom).toBe(844);

      const compactBounds = resolveDesktopTooltipBounds(
        { left: 160, right: 940, top: 112, bottom: 860, width: 780, height: 748 },
        true,
        1440,
        900
      );
      expect(compactBounds.minTop).toBe(128); // 112 + 16 when top Legend bar is collapsed

      // Node near top-right of CONNECTIONS: clears Legend bar (>= 180) and flips left before crossing DEEP CUTS (maxRight 924)
      const flippedInsideCanvas = computeDesktopTooltipPosition({
        nodeScreenX: 700,
        nodeScreenY: 140,
        tooltipHeight: 380,
        tooltipWidth: 320,
        nodeRadius: 35,
        nodeGap: DESKTOP_TOOLTIP_NODE_GAP,
        margin: 16,
        viewportWidth: 1440,
        viewportHeight: 900,
        ...wideBounds,
      });
      expect(flippedInsideCanvas.isFlipped).toBe(true);
      expect(flippedInsideCanvas.left).toBe(700 - 35 - 36 - 320); // 309 >= minLeft 176
      expect(flippedInsideCanvas.top).toBe(180);

      // Node near bottom edge of CONNECTIONS: clamps cleanly above maxBottom (844 - 380 = 464)
      const bottomClamped = computeDesktopTooltipPosition({
        nodeScreenX: 300,
        nodeScreenY: 820,
        tooltipHeight: 380,
        tooltipWidth: 320,
        nodeRadius: 35,
        nodeGap: DESKTOP_TOOLTIP_NODE_GAP,
        margin: 16,
        viewportWidth: 1440,
        viewportHeight: 900,
        ...wideBounds,
      });
      expect(bottomClamped.top).toBe(464);

      // Narrow 3-column canvas where neither left nor right fits inside CONNECTIONS: falls back to right viewport without overlapping node
      const narrowBounds = resolveDesktopTooltipBounds(
        { left: 400, right: 870, top: 112, bottom: 860, width: 470, height: 748 },
        true,
        1440,
        900
      );
      const narrowFallback = computeDesktopTooltipPosition({
        nodeScreenX: 635,
        nodeScreenY: 400,
        tooltipHeight: 320,
        tooltipWidth: 320,
        nodeRadius: 35,
        nodeGap: DESKTOP_TOOLTIP_NODE_GAP,
        margin: 16,
        viewportWidth: 1440,
        viewportHeight: 900,
        ...narrowBounds,
      });
      expect(narrowFallback.isFlipped).toBe(false);
      expect(narrowFallback.left).toBe(635 + 35 + 36);
    });

    it('Pass 6: freezes pinned desktop snippet position during pan/zoom/ticks while leaving mobile banner untouched', () => {
      const mgSrc = fs.readFileSync(path.resolve(__dirname, '../components/MusicGraph.tsx'), 'utf-8');
      expect(mgSrc).toContain('frozenPinnedTooltipPosRef');
      expect(mgSrc).toContain('if (isSmallScreenRef.current || !desktopTooltipRef.current || hoveredLinkRef.current?.isPinned) return;');
      expect(mgSrc).toContain('if (isSmallScreenRef.current || hoveredLinkRef.current?.isPinned) return;');
      expect(mgSrc).toContain('if (!isSmallScreenRef.current && !hoveredLinkRef.current?.isPinned && liveTooltipNode && svgRef.current)');
    });
  });

  describe('7. Unified ConsolidatedValidationModal & Searchable Escape Hatch Comboboxes', () => {
    it('hoists origin aliases (UK -> United Kingdom, US/USA -> United States), portals menu at z-[1300] outside overflow-hidden, supports ArrowDown/Enter, and uses Back without duplicate Cancel', () => {
      expect(filterOriginCountriesWithAliases('UK')[0]).toEqual({ value: 'United Kingdom', aliasHint: 'UK' });
      expect(filterOriginCountriesWithAliases('USA')[0]).toEqual({ value: 'United States', aliasHint: 'USA' });
      expect(filterOriginCountriesWithAliases('US')[0]).toEqual({ value: 'United States', aliasHint: 'US' });

      const mockCallable = vi.fn();
      (httpsCallable as any).mockReturnValue(mockCallable);

      render(
        <ConsolidatedValidationModal
          isOpen={true}
          seeds={[
            {
              id: 'afraid-to-die',
              query: 'Afraid To Die',
              predictedOrigin: 'United Kingdom',
              genre: 'Hardcore Punk',
              isKnownCacheHit: false,
            },
          ]}
          onConfirm={vi.fn()}
          onCancel={vi.fn()}
        />
      );

      fireEvent.click(screen.getByText('Not this artist?'));

      // Single modal Cancel in footer + Back in inline Escape Hatch (zero duplicate Cancel buttons)
      expect(screen.getAllByRole('button', { name: 'Cancel' })).toHaveLength(1);
      expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument();
      expect(screen.getByText('Editing')).toBeInTheDocument();

      const originInput = screen.getByLabelText('Origin / Country (required)');
      fireEvent.focus(originInput);
      fireEvent.change(originInput, { target: { value: 'UK' } });

      const originMenu = screen.getByTestId('escape-hatch-origin-combobox-menu');
      expect(originMenu.className).toContain('z-[1300]');
      expect(screen.getByTestId('validation-modal').contains(originMenu)).toBe(false);
      expect(within(originMenu).getAllByRole('option')[0]).toHaveTextContent('United Kingdom');

      // ArrowDown moves to index 1 (or stays bounded) and Enter selects without submitting validateSeedOriginCallable
      fireEvent.keyDown(originInput, { key: 'Enter' });
      expect(originInput).toHaveValue('United Kingdom');
      expect(mockCallable).not.toHaveBeenCalled();

      // Re-open with USA and test ArrowDown + Enter
      fireEvent.change(originInput, { target: { value: 'USA' } });
      const usaMenu = screen.getByTestId('escape-hatch-origin-combobox-menu');
      expect(within(usaMenu).getAllByRole('option')[0]).toHaveTextContent('United States');
      fireEvent.keyDown(originInput, { key: 'ArrowDown' });
      fireEvent.keyDown(originInput, { key: 'ArrowUp' });
      fireEvent.keyDown(originInput, { key: 'Enter' });
      expect(originInput).toHaveValue('United States');
      expect(mockCallable).not.toHaveBeenCalled();

      // Clicking Back returns card to verified view without closing modal
      fireEvent.click(screen.getByRole('button', { name: 'Back' }));
      expect(screen.getByTestId('validation-origin-text')).toHaveTextContent('United Kingdom • Hardcore Punk');
    });

    it('supports grouped Genre taxonomy selection and free-text fallback (London, UK / UKHC) submitted to validateSeedOriginCallable', async () => {
      const mockCallable = vi.fn().mockResolvedValue({
        data: {
          isValid: true,
          id: 'Afraid To Die',
          origin: 'London, United Kingdom',
          genre: 'UKHC',
          hasCollision: false,
          candidates: [
            {
              id: 'afraid-to-die-gb',
              name: 'Afraid To Die',
              origin: 'London, United Kingdom',
              genre: 'UKHC',
            },
          ],
        },
      });
      (httpsCallable as any).mockReturnValue(mockCallable);

      render(
        <ConsolidatedValidationModal
          isOpen={true}
          seeds={[
            {
              id: 'afraid-to-die',
              query: 'Afraid To Die',
              predictedOrigin: 'USA',
              genre: 'Metal',
              isKnownCacheHit: false,
            },
          ]}
          onConfirm={vi.fn()}
          onCancel={vi.fn()}
        />
      );

      fireEvent.click(screen.getByText('Not this artist?'));

      const genreInput = screen.getByLabelText('Genre (optional)');
      fireEvent.focus(genreInput);
      fireEvent.change(genreInput, { target: { value: 'Post' } });

      const genreMenu = screen.getByTestId('escape-hatch-genre-combobox-menu');
      expect(within(genreMenu).getByText('Punk')).toBeInTheDocument();
      fireEvent.click(within(genreMenu).getByRole('option', { name: 'Post-Punk' }));
      expect(genreInput).toHaveValue('Post-Punk');

      // Free-text fallback for city + micro-genre
      const originInput = screen.getByLabelText('Origin / Country (required)');
      fireEvent.focus(originInput);
      fireEvent.change(originInput, { target: { value: 'London, UK' } });
      const freeOriginMenu = screen.getByTestId('escape-hatch-origin-combobox-menu');
      expect(within(freeOriginMenu).getByRole('option', { name: /Use .*London, UK/ })).toBeInTheDocument();

      fireEvent.focus(genreInput);
      fireEvent.change(genreInput, { target: { value: 'UKHC' } });
      const freeGenreMenu = screen.getByTestId('escape-hatch-genre-combobox-menu');
      expect(within(freeGenreMenu).getByRole('option', { name: /Use .*UKHC/ })).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Apply' }));

      await waitFor(() => {
        expect(mockCallable).toHaveBeenCalledWith({
          seed: 'Afraid To Die',
          originHint: 'London, UK',
          genreHint: 'UKHC',
        });
      });
    });

    it('unifies ArtistVerificationCard surface, flattens Escape Hatch & time strip, uses red-400 bouncer errors, and syncs DesignSystem.tsx', async () => {
      const mockCallable = vi.fn().mockRejectedValue(new Error('Not found'));
      (httpsCallable as any).mockReturnValue(mockCallable);

      render(
        <ConsolidatedValidationModal
          isOpen={true}
          seeds={[
            {
              id: 'afraid-to-die',
              query: 'Afraid To Die',
              predictedOrigin: 'United Kingdom',
              genre: 'Hardcore Punk',
              isKnownCacheHit: false,
            },
          ]}
          onConfirm={vi.fn()}
          onCancel={vi.fn()}
        />
      );

      const card = screen.getByTestId('artist-verification-card');
      expect(card.className).toContain(MODAL_RECEIPT_CARD_CLASS);

      const estimateStrip = screen.getByTestId('curation-time-estimate');
      expect(estimateStrip.className).toContain('bg-zinc-950/60');
      expect(estimateStrip.className).toContain('border-t');
      expect(estimateStrip.className).not.toContain('rounded-xl');

      fireEvent.click(screen.getByText('Not this artist?'));
      const editor = screen.getByTestId('escape-hatch-editor');
      expect(editor.className).toContain('border-t');
      expect(editor.className).not.toContain('rounded-lg');

      fireEvent.change(screen.getByLabelText('Origin / Country (required)'), { target: { value: 'Nowhere' } });
      fireEvent.click(screen.getByRole('button', { name: 'Apply' }));

      const bouncerError = await screen.findByTestId('bouncer-error');
      expect(bouncerError.className).toContain('text-amber-200/90');
      expect(bouncerError.className).toContain('bg-amber-950/30');
      expect(bouncerError.className).toContain('border-amber-900/50');
      expect(bouncerError.className).not.toContain('text-red-400');
      expect(bouncerError.className).not.toContain('text-rose-400');

      const dsSrc = fs.readFileSync(path.resolve(__dirname, '../components/DesignSystem.tsx'), 'utf-8');
      const dialogsStart = dsSrc.indexOf('<section id="dialogs">');
      const dialogsEnd = dsSrc.indexOf('<section id="docs-navigation"');
      const dialogsSection = dsSrc.slice(dialogsStart, dialogsEnd);
      expect(dialogsSection).toContain('design-system-validation-modal-preview');
      expect(dialogsSection).toContain('<EscapeHatchCombobox');
      expect(dialogsSection).not.toContain('\u2014');
    });

    it('11. accumulates rejectedItunesArtistIds across multi-retry Escape Hatch, renders unified amber Box 4 tightened copy with 0 em-dashes, and keeps Confirm & Generate locked', async () => {
      // (a) Multi-retry Escape Hatch accumulates rejectedItunesArtistIds [111] -> [111, 222]
      const escapeNotFoundMsg =
        'Still couldn\'t verify "Darko" (Japan, Hardcore). Check the spelling or try another artist.';
      const mockCallable = vi
        .fn()
        .mockResolvedValueOnce({
          data: {
            isValid: true,
            id: 'Darko',
            origin: 'United Kingdom',
            genre: 'Skate Punk',
            itunesArtistId: 222,
            hasCollision: false,
            candidates: [
              { id: 'darko-gb', name: 'Darko', origin: 'United Kingdom', genre: 'Skate Punk', itunesArtistId: 222 },
            ],
          },
        })
        .mockResolvedValueOnce({
          data: {
            isValid: true,
            id: 'Darko',
            origin: 'Japan',
            genre: 'Hardcore',
            itunesArtistId: 333,
            hasCollision: false,
            candidates: [
              { id: 'darko-jp', name: 'Darko', origin: 'Japan', genre: 'Hardcore', itunesArtistId: 333 },
            ],
          },
        })
        .mockRejectedValueOnce(new Error(escapeNotFoundMsg));
      (httpsCallable as any).mockReturnValue(mockCallable);

      const { unmount } = render(
        <ConsolidatedValidationModal
          isOpen={true}
          seeds={[
            {
              id: 'darko',
              query: 'Darko',
              predictedOrigin: 'USA',
              genre: 'Metal',
              itunesArtistId: 111,
              isKnownCacheHit: false,
            },
          ]}
          onConfirm={vi.fn()}
          onCancel={vi.fn()}
        />
      );

      // Retry 1: rejects 111 -> gets back 222
      fireEvent.click(screen.getByText('Not this artist?'));
      fireEvent.change(screen.getByLabelText('Origin / Country (required)'), { target: { value: 'UK' } });
      fireEvent.click(screen.getByRole('button', { name: 'Apply' }));

      await waitFor(() => {
        expect(mockCallable).toHaveBeenNthCalledWith(1, expect.objectContaining({
          seed: 'Darko',
          originHint: 'UK',
          rejectedItunesArtistIds: [111],
          rejectedOrigin: 'USA',
        }));
      });

      // Retry 2: rejects both 111 and 222
      await screen.findByText('Not this artist?');
      fireEvent.click(screen.getByText('Not this artist?'));
      fireEvent.change(screen.getByLabelText('Origin / Country (required)'), { target: { value: 'Japan' } });
      fireEvent.click(screen.getByRole('button', { name: 'Apply' }));

      await waitFor(() => {
        expect(mockCallable).toHaveBeenNthCalledWith(2, expect.objectContaining({
          seed: 'Darko',
          originHint: 'Japan',
          rejectedItunesArtistIds: [111, 222],
          rejectedOrigin: 'United Kingdom',
        }));
      });

      // Retry 3: Escape Hatch rejection renders tightened verbatim copy inside unified amber banner (0 em-dashes)
      await screen.findByText('Not this artist?');
      fireEvent.click(screen.getByText('Not this artist?'));
      fireEvent.change(screen.getByLabelText('Origin / Country (required)'), { target: { value: 'Japan' } });
      fireEvent.click(screen.getByRole('button', { name: 'Apply' }));

      const escapeBanner = await screen.findByTestId('bouncer-error');
      expect(escapeBanner.textContent).toContain(escapeNotFoundMsg);
      expect(escapeBanner.textContent).not.toContain('\u2014');
      expect(escapeBanner.className).toContain('text-amber-200/90');
      expect(escapeBanner.className).toContain('bg-amber-950/30');
      expect(escapeBanner.className).toContain('border-amber-900/50');
      expect(escapeBanner.className).not.toContain('text-red-400');
      expect(screen.getByRole('button', { name: 'Confirm & Generate' })).toBeDisabled();

      unmount();

      // (b) Initial Pre-Flight tightened copy renders verbatim in amber validation-card-error & keeps Confirm & Generate disabled
      const initialErrMsg =
        'Couldn\'t verify "Afraid To Die". Zcene only maps artists with an established catalog. Check the spelling or try another act.';
      render(
        <ConsolidatedValidationModal
          isOpen={true}
          seeds={[
            {
              id: 'afraid-to-die',
              query: 'Afraid To Die',
              predictedOrigin: '',
              genre: '',
              verificationError: initialErrMsg,
              isKnownCacheHit: false,
            },
          ]}
          onConfirm={vi.fn()}
          onCancel={vi.fn()}
        />
      );

      const errBanner = screen.getByTestId('validation-card-error');
      expect(errBanner.textContent).toBe(initialErrMsg);
      expect(errBanner.textContent).not.toContain('\u2014');
      expect(screen.getByRole('button', { name: 'Confirm & Generate' })).toBeDisabled();
    });
  });
});
