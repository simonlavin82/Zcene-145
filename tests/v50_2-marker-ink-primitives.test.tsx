import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import {
  MARKER_COLOR_KEYS,
  MARKER_INK_TOKENS,
  MARKER_INK_TOKEN_LIST,
  resolveMarkerInkToken,
  hashMarkerSeed,
  selectMarkerPathVariant,
  computeHexContrastRatio,
} from '../shared/markerInkTokens';
import {
  MarkerAnnotationSurface,
  MarkerLoop,
  MarkerUnderline,
  MARKER_LOOP_PATHS,
  MARKER_UNDERLINE_PATHS,
  MAX_VISIBLE_MARKER_STROKES,
} from '../components/ui/Primitives';
import { MarkerInkLabDemo } from '../components/DesignSystem';
import { MODAL_PROFILE_COLORS } from '../components/SharedModals';

const readRepoFile = (relPath: string): string =>
  fs.readFileSync(path.resolve(__dirname, '..', relPath), 'utf8');

describe('V50.2 Phase 1: Governed Marker Ink Tokens & Annotation Primitives', () => {
  it('defines all 6 paired ink tokens matching MODAL_PROFILE_COLORS with WCAG AA contrast on dark and white paper', () => {
    const modalKeys = MODAL_PROFILE_COLORS.map((c) => c.name);
    expect([...MARKER_COLOR_KEYS]).toEqual(modalKeys);
    expect(MARKER_INK_TOKEN_LIST).toHaveLength(6);

    for (const token of MARKER_INK_TOKEN_LIST) {
      expect(MARKER_INK_TOKENS[token.key]).toEqual(token);
      expect(resolveMarkerInkToken(token.key)).toEqual(token);
      expect(resolveMarkerInkToken(token.key.toUpperCase())).toEqual(token);

      const darkRatio = computeHexContrastRatio(token.darkInkHex, '#111113');
      const paperRatio = computeHexContrastRatio(token.printInkHex, '#ffffff');
      expect(darkRatio).toBeGreaterThanOrEqual(4.5);
      expect(paperRatio).toBeGreaterThanOrEqual(4.5);
    }

    expect(resolveMarkerInkToken('unknown-color')).toEqual(MARKER_INK_TOKENS.purple);
    expect(resolveMarkerInkToken(null)).toEqual(MARKER_INK_TOKENS.purple);
  });

  it('produces deterministic FNV-1a seeds and 3-variant path selections', () => {
    const seedA = hashMarkerSeed('Dischord Records');
    const seedB = hashMarkerSeed('  dischord records ');
    expect(seedA).toBe(seedB);
    expect(seedA).toBeGreaterThanOrEqual(0);

    const v0 = selectMarkerPathVariant('Dischord Records', 3, 0);
    const v1 = selectMarkerPathVariant('Dischord Records', 3, 1);
    const v2 = selectMarkerPathVariant('Dischord Records', 3, 2);
    expect([v0, v1, v2].every((v) => v >= 0 && v < 3)).toBe(true);
    expect(new Set([v0, v1, v2]).size).toBe(3);

    expect(MARKER_LOOP_PATHS).toHaveLength(3);
    expect(MARKER_UNDERLINE_PATHS).toHaveLength(3);
  });

  it('renders MarkerLoop with zero wrapper when empty, single non-scaling stroke, and strict 2-stroke overlap cap', () => {
    const { container: emptyContainer } = render(
      <MarkerLoop seedText="1987" markers={[]}>1987</MarkerLoop>
    );
    expect(emptyContainer.querySelector('[data-marker-annotation]')).toBeNull();
    expect(emptyContainer.textContent).toBe('1987');

    const { rerender } = render(
      <MarkerLoop
        testId="loop-single"
        seedText="Post-Hardcore"
        markers={[{ id: 'm1', name: 'DC Post-Hardcore', color: 'teal' }]}
      >
        Post-Hardcore
      </MarkerLoop>
    );
    const single = screen.getByTestId('loop-single');
    expect(single).toHaveAttribute('data-marker-annotation', 'loop');
    expect(single).toHaveAttribute('data-marker-count', '1');
    expect(single).toHaveAttribute('data-visible-strokes', '1');
    const singlePaths = single.querySelectorAll('path.zcene-marker-stroke');
    expect(singlePaths).toHaveLength(1);
    expect(singlePaths[0]).toHaveAttribute('vector-effect', 'non-scaling-stroke');
    expect(singlePaths[0]).toHaveAttribute('data-marker-color', 'teal');

    rerender(
      <MarkerLoop
        testId="loop-single"
        seedText="Post-Hardcore"
        markers={[
          { id: 'm1', name: 'DC Post-Hardcore', color: 'teal' },
          { id: 'm2', name: 'Midwest Emo', color: 'purple' },
          { id: 'm3', name: '90s Dischord', color: 'orange' },
        ]}
      >
        Post-Hardcore
      </MarkerLoop>
    );
    const capped = screen.getByTestId('loop-single');
    expect(capped).toHaveAttribute('data-marker-count', '3');
    expect(capped).toHaveAttribute('data-visible-strokes', String(MAX_VISIBLE_MARKER_STROKES));
    expect(capped).toHaveAttribute('title', 'Marked by: DC Post-Hardcore, Midwest Emo, 90s Dischord');
    const overlapPaths = capped.querySelectorAll('path.zcene-marker-stroke');
    expect(overlapPaths).toHaveLength(2);
    expect(overlapPaths[0].getAttribute('data-path-variant')).not.toBe(
      overlapPaths[1].getAttribute('data-path-variant')
    );
  });

  it('renders MarkerUnderline with per-word wrapping on long phrases and stacked 2-stroke overlap cap', () => {
    const { container: emptyContainer } = render(
      <MarkerUnderline seedText="angular" markers={[]}>angular</MarkerUnderline>
    );
    expect(emptyContainer.querySelector('[data-marker-annotation]')).toBeNull();
    expect(emptyContainer.textContent).toBe('angular');

    render(
      <>
        <MarkerUnderline
          testId="ul-short"
          seedText="angular"
          markers={[
            { id: 'm1', name: 'Midwest Emo', color: 'purple' },
            { id: 'm2', name: 'DC Post-Hardcore', color: 'sky' },
            { id: 'm3', name: '90s Dischord', color: 'orange' },
          ]}
        >
          angular
        </MarkerUnderline>
        <MarkerUnderline
          testId="ul-long"
          seedText="Washington, D.C. underground"
          markers={[{ id: 'm1', name: 'DC Post-Hardcore', color: 'teal' }]}
        >
          Washington, D.C. underground
        </MarkerUnderline>
      </>
    );

    const shortEl = screen.getByTestId('ul-short');
    expect(shortEl).toHaveAttribute('data-marker-annotation', 'underline');
    expect(shortEl).toHaveAttribute('data-marker-count', '3');
    expect(shortEl).toHaveAttribute('data-visible-strokes', '2');
    expect(shortEl.querySelectorAll('[data-marker-word-segment="true"]')).toHaveLength(0);
    expect(shortEl.querySelectorAll('path.zcene-marker-stroke')).toHaveLength(2);

    const longEl = screen.getByTestId('ul-long');
    expect(longEl).toHaveAttribute('data-marker-wrapped', 'per-word');
    expect(longEl.querySelectorAll('[data-marker-word-segment="true"]')).toHaveLength(3);
    expect(longEl.querySelectorAll('svg.zcene-marker-svg')).toHaveLength(3);
  });

  it('propagates spotlight dimming and paper surface class through MarkerAnnotationSurface', () => {
    render(
      <MarkerAnnotationSurface
        testId="marker-surface"
        surface="paper"
        spotlightMarkerId="m1"
      >
        <MarkerLoop
          testId="surface-loop"
          seedText="Dischord Records"
          markers={[
            { id: 'm1', name: 'DC Post-Hardcore', color: 'teal' },
            { id: 'm2', name: '90s Dischord', color: 'orange' },
          ]}
        >
          Dischord Records
        </MarkerLoop>
      </MarkerAnnotationSurface>
    );

    const surface = screen.getByTestId('marker-surface');
    expect(surface).toHaveClass('marker-surface-paper');
    expect(surface).toHaveAttribute('data-marker-spotlight', 'm1');

    const paths = screen.getByTestId('surface-loop').querySelectorAll('path.zcene-marker-stroke');
    expect(paths[0]).toHaveAttribute('data-marker-highlighted', 'true');
    expect(paths[0]).not.toHaveAttribute('data-marker-dimmed');
    expect(paths[1]).toHaveAttribute('data-marker-dimmed', 'true');
  });

  it('supports interactive layer toggles, hover spotlighting, color switching, and Dark vs White-Paper preview in MarkerInkLabDemo', () => {
    render(<MarkerInkLabDemo />);

    expect(screen.getByTestId('marker-ink-matrix').children).toHaveLength(6);
    const surface = screen.getByTestId('marker-ink-lab-surface');
    expect(surface).toHaveAttribute('data-marker-surface', 'dark');
    expect(surface).not.toHaveClass('marker-surface-paper');

    // Metadata grid keeps overflow-visible so left-edge -8px loops are never clipped
    expect(screen.getByTestId('marker-ink-lab-metadata')).toHaveClass('overflow-visible');

    // Initially Label has 2-color overlap (dc-post-hardcore + dischord-90s)
    expect(screen.getByTestId('ink-lab-loop-label')).toHaveAttribute('data-visible-strokes', '2');

    // Toggle off 90s Dischord & Touch & Go layer -> Label drops to 1 stroke
    fireEvent.click(screen.getByTestId('marker-ink-lab-toggle-dischord-90s'));
    expect(screen.getByTestId('ink-lab-loop-label')).toHaveAttribute('data-visible-strokes', '1');

    // Toggle back on -> returns to 2 strokes
    fireEvent.click(screen.getByTestId('marker-ink-lab-toggle-dischord-90s'));
    expect(screen.getByTestId('ink-lab-loop-label')).toHaveAttribute('data-visible-strokes', '2');

    // Hover spotlighting sets and clears data-marker-spotlight
    const midwestToggle = screen.getByTestId('marker-ink-lab-toggle-midwest-emo');
    fireEvent.mouseEnter(midwestToggle);
    expect(surface).toHaveAttribute('data-marker-spotlight', 'midwest-emo');
    fireEvent.mouseLeave(midwestToggle);
    expect(surface).not.toHaveAttribute('data-marker-spotlight');

    // Switching DC layer color updates specimen stroke data-marker-color
    fireEvent.click(screen.getByTestId('marker-ink-lab-color-pink'));
    expect(
      screen.getByTestId('ink-lab-loop-genre').querySelector('path.zcene-marker-stroke')
    ).toHaveAttribute('data-marker-color', 'pink');

    // Switching to White-Paper PDF Preview toggles .marker-surface-paper
    fireEvent.click(screen.getByTestId('marker-ink-lab-surface-paper'));
    expect(surface).toHaveClass('marker-surface-paper');
    expect(surface).toHaveAttribute('data-marker-surface', 'paper');
  });

  it('wires index.css print/paper/spotlight rules, DesignSystem Part C mount, and keeps zero em-dashes in Phase 1 files', () => {
    const cssSrc = readRepoFile('index.css');
    expect(cssSrc).toContain('.marker-surface-paper .zcene-marker-stroke');
    expect(cssSrc).toContain('[data-marker-spotlight] .zcene-marker-stroke[data-marker-dimmed="true"]');
    expect(cssSrc).toContain('opacity: 0 !important;');
    expect(cssSrc).toContain('pointer-events: none !important;');
    expect(cssSrc).toContain('@media (prefers-reduced-motion: reduce)');
    expect(cssSrc).toContain('.zine-print-root .zcene-marker-stroke');
    expect(cssSrc).toContain('.zcene-print-root .zcene-marker-stroke:not(.print-preserve-surface, .print-preserve-surface *)');

    const dsSrc = readRepoFile('components/DesignSystem.tsx');
    expect(dsSrc).toContain('<MarkerInkLabDemo />');
    expect(dsSrc).toContain('MarkerAnnotationSurface');
    expect(dsSrc).toContain('MarkerLoop');
    expect(dsSrc).toContain('MarkerUnderline');

    const tokenSrc = readRepoFile('shared/markerInkTokens.ts');
    const primitiveSrc = readRepoFile('components/ui/MarkerAnnotation.tsx');
    const popoverSrc = readRepoFile('components/ui/MarkerInkPopover.tsx');
    const sharedMemberPopoverSrc = readRepoFile('components/ui/SharedMemberPopover.tsx');
    const labStart = dsSrc.indexOf('const INK_LAB_BASE_LAYERS');
    const labEnd = dsSrc.indexOf('const InteractiveFilterableSelectDemo');
    expect(labStart).toBeGreaterThan(-1);
    expect(labEnd).toBeGreaterThan(labStart);
    const labSrc = dsSrc.slice(labStart, labEnd);

    expect(tokenSrc).not.toContain('\u2014');
    expect(primitiveSrc).not.toContain('\u2014');
    expect(popoverSrc).not.toContain('\u2014');
    expect(sharedMemberPopoverSrc).not.toContain('\u2014');
    expect(labSrc).not.toContain('\u2014');
  });

  it('degrades MarkerLoop to MarkerUnderline when text wraps across multiple lines and keeps Victory plain in Ink Lab', () => {
    const originalGetClientRects = HTMLElement.prototype.getClientRects;
    HTMLElement.prototype.getClientRects = function () {
      if (this.textContent === 'Bridge Nine Records') {
        return [
          { top: 10, left: 0, width: 80, height: 18, bottom: 28, right: 80, x: 0, y: 10, toJSON: () => ({}) },
          { top: 34, left: 0, width: 60, height: 18, bottom: 52, right: 60, x: 0, y: 34, toJSON: () => ({}) },
        ] as unknown as DOMRectList;
      }
      return originalGetClientRects.call(this);
    };

    try {
      render(
        <MarkerLoop
          testId="wrapped-loop"
          seedText="Bridge Nine Records"
          markers={[{ id: 'm1', name: 'H2O', color: 'teal' }]}
        >
          Bridge Nine Records
        </MarkerLoop>
      );
      const degraded = screen.getByTestId('wrapped-loop');
      expect(degraded).toHaveAttribute('data-marker-annotation', 'underline');
      expect(degraded).toHaveAttribute('data-marker-wrapped', 'per-word');
    } finally {
      HTMLElement.prototype.getClientRects = originalGetClientRects;
    }

    render(<MarkerInkLabDemo />);
    const labelCell = screen.getByTestId('ink-lab-loop-label').closest('p') as HTMLElement;
    expect(labelCell.textContent).toBe('Victory, Dischord Records');
    expect(screen.getByTestId('ink-lab-loop-label').textContent).toBe('Dischord Records');
  });
});
