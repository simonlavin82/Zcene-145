import React, { createContext, useContext, useLayoutEffect, useRef, useState } from 'react';
import {
  type MarkerColorKey,
  resolveMarkerInkToken,
  selectMarkerPathVariant,
} from '../../shared/markerInkTokens';

export const MAX_VISIBLE_MARKER_STROKES = 2;

/**
 * Three deterministic hand-drawn organic pen loop cubic Bezier paths (`viewBox="0 0 100 40"`).
 * Features gentle asymmetry and subtle pen-lift overshoot without uniform geometry.
 */
export const MARKER_LOOP_PATHS: readonly [string, string, string] = [
  'M 14 7.5 C 32 1.8, 72 1.2, 88 8.2 C 98.5 13.0, 99.0 28.4, 86.2 33.8 C 68.5 39.2, 26.5 38.6, 11.4 31.8 C 1.2 27.0, 1.5 12.2, 17.8 6.4 C 22.0 5.0, 26.2 4.6, 29.8 5.2',
  'M 21 5.6 C 46 1.4, 79 2.6, 91.5 10.6 C 99.2 15.8, 97.4 30.2, 82.0 35.0 C 61.5 39.4, 24.8 38.2, 10.0 30.4 C 1.0 25.4, 2.2 10.8, 15.5 6.8 C 19.6 5.5, 25.4 5.2, 31.2 6.0',
  'M 12.5 10.0 C 26.5 2.0, 66.0 1.6, 85.8 7.0 C 98.0 10.5, 99.2 25.6, 89.2 32.0 C 74.5 38.8, 30.2 39.4, 13.0 33.4 C 1.6 29.2, 0.8 14.5, 13.8 7.6 C 18.2 5.4, 24.0 4.4, 28.5 4.8',
] as const;

/**
 * Three deterministic organic fineliner underline paths (`viewBox="0 0 100 10"`).
 * Subtle human arc and end-lift, never a jagged spellcheck zigzag.
 */
export const MARKER_UNDERLINE_PATHS: readonly [string, string, string] = [
  'M 1.2 4.6 C 19.0 3.0, 44.5 6.0, 70.2 4.2 C 83.8 3.2, 92.6 3.5, 98.8 4.4',
  'M 1.0 3.8 C 22.4 5.6, 51.0 2.8, 76.4 4.8 C 86.2 5.6, 93.4 4.6, 99.0 3.4',
  'M 1.4 5.0 C 17.5 3.4, 38.0 3.2, 62.6 4.8 C 78.4 5.8, 90.0 4.0, 98.6 3.0',
] as const;

export interface MarkerAnnotationLayer {
  id: string;
  name: string;
  color: MarkerColorKey | string;
}

export interface MarkerInkActivatePayload {
  anchorEl: HTMLElement;
  markers: MarkerAnnotationLayer[];
  seedText: string;
}

interface MarkerSpotlightContextValue {
  spotlightMarkerId: string | null;
  onMarkerInkActivate?: (payload: MarkerInkActivatePayload) => void;
}

const MarkerSpotlightContext = createContext<MarkerSpotlightContextValue>({
  spotlightMarkerId: null,
  onMarkerInkActivate: undefined,
});

function deduplicateMarkers(
  markers: readonly MarkerAnnotationLayer[]
): MarkerAnnotationLayer[] {
  const seen = new Set<string>();
  const unique: MarkerAnnotationLayer[] = [];
  for (const marker of markers) {
    if (!marker || !marker.id || seen.has(marker.id)) continue;
    seen.add(marker.id);
    unique.push(marker);
  }
  return unique;
}

/**
 * Caps visible strokes at MAX_VISIBLE_MARKER_STROKES (2), while promoting the
 * currently soloed marker into slot 0 so a 3rd+ overlapping marker is always
 * visible when soloed.
 */
export function selectVisibleMarkers(
  uniqueMarkers: readonly MarkerAnnotationLayer[],
  spotlightMarkerId: string | null
): MarkerAnnotationLayer[] {
  if (!spotlightMarkerId || uniqueMarkers.length <= MAX_VISIBLE_MARKER_STROKES) {
    return uniqueMarkers.slice(0, MAX_VISIBLE_MARKER_STROKES);
  }
  const soloIdx = uniqueMarkers.findIndex((m) => m.id === spotlightMarkerId);
  if (soloIdx < MAX_VISIBLE_MARKER_STROKES) {
    return uniqueMarkers.slice(0, MAX_VISIBLE_MARKER_STROKES);
  }
  const promoted = [
    uniqueMarkers[soloIdx],
    ...uniqueMarkers.filter((_, idx) => idx !== soloIdx),
  ];
  return promoted.slice(0, MAX_VISIBLE_MARKER_STROKES);
}

function buildMarkerTitle(markers: readonly MarkerAnnotationLayer[]): string {
  return `Marked by: ${markers.map((m) => m.name).join(', ')}`;
}

export interface MarkerAnnotationSurfaceProps {
  surface?: 'dark' | 'paper';
  spotlightMarkerId?: string | null;
  onMarkerInkActivate?: (payload: MarkerInkActivatePayload) => void;
  className?: string;
  testId?: string;
  children: React.ReactNode;
}

/**
 * Scope wrapper that switches Marker ink between dark-mode and white-paper PDF tokens
 * and propagates solo-focus + on-ink activation handlers to nested MarkerLoop and
 * MarkerUnderline primitives.
 */
export const MarkerAnnotationSurface: React.FC<MarkerAnnotationSurfaceProps> = ({
  surface = 'dark',
  spotlightMarkerId = null,
  onMarkerInkActivate,
  className = '',
  testId,
  children,
}) => {
  const paperClass = surface === 'paper' ? 'marker-surface-paper' : '';
  const combinedClass = [paperClass, className].filter(Boolean).join(' ');

  return (
    <MarkerSpotlightContext.Provider
      value={{
        spotlightMarkerId: spotlightMarkerId ?? null,
        onMarkerInkActivate,
      }}
    >
      <div
        data-testid={testId}
        data-marker-surface={surface}
        data-marker-spotlight={spotlightMarkerId || undefined}
        className={combinedClass || undefined}
      >
        {children}
      </div>
    </MarkerSpotlightContext.Provider>
  );
};

export interface MarkerLoopProps {
  children: React.ReactNode;
  seedText: string;
  markers: readonly MarkerAnnotationLayer[];
  className?: string;
  testId?: string;
}

function countDistinctTextLines(el: HTMLElement): number {
  if (typeof el.getClientRects !== 'function') return 1;
  const rects = Array.from(el.getClientRects()).filter(
    (r) => r && r.width > 0 && r.height > 0
  );
  if (rects.length <= 1) return rects.length;
  const lineTops: number[] = [];
  for (const rect of rects) {
    if (!lineTops.some((top) => Math.abs(top - rect.top) <= 4)) {
      lineTops.push(rect.top);
    }
  }
  return lineTops.length;
}

/**
 * Hand-drawn organic pen loop for short isolated metadata values
 * (`Label`, `Genre`, `Style`, `Origin`, `Founded`).
 * Adds zero layout shift and leaves underlying text color strictly neutral.
 * Automatically degrades to per-word `<MarkerUnderline />` if the text wraps onto 2+ lines.
 */
export const MarkerLoop: React.FC<MarkerLoopProps> = ({
  children,
  seedText,
  markers,
  className = '',
  testId,
}) => {
  const { spotlightMarkerId, onMarkerInkActivate } = useContext(MarkerSpotlightContext);
  const textRef = useRef<HTMLSpanElement | null>(null);
  const [isMultiLine, setIsMultiLine] = useState(false);

  const uniqueMarkers = deduplicateMarkers(markers);
  const hasMarkers = uniqueMarkers.length > 0;

  useLayoutEffect(() => {
    if (!hasMarkers) {
      setIsMultiLine(false);
      return;
    }
    const el = textRef.current;
    if (!el) return;

    const measure = () => {
      const lines = countDistinctTextLines(el);
      setIsMultiLine((prev) => {
        const next = lines > 1;
        return prev === next ? prev : next;
      });
    };

    measure();

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMarkers, children, seedText]);

  if (!hasMarkers) {
    return <>{children}</>;
  }

  if (isMultiLine) {
    return (
      <MarkerUnderline
        testId={testId}
        seedText={seedText}
        markers={uniqueMarkers}
        className={className}
      >
        {children}
      </MarkerUnderline>
    );
  }

  const visibleMarkers = selectVisibleMarkers(uniqueMarkers, spotlightMarkerId);
  const isHiddenBySpotlight = Boolean(
    spotlightMarkerId && !uniqueMarkers.some((m) => m.id === spotlightMarkerId)
  );
  const isInteractive = Boolean(onMarkerInkActivate) && !isHiddenBySpotlight;
  const primaryVariant = selectMarkerPathVariant(seedText, MARKER_LOOP_PATHS.length, 0);
  const secondaryVariant = selectMarkerPathVariant(seedText, MARKER_LOOP_PATHS.length, 1);

  const interactiveProps = isInteractive
    ? {
        'data-marker-interactive': 'true' as const,
        role: 'button' as const,
        tabIndex: 0,
        'aria-label': buildMarkerTitle(uniqueMarkers),
        onClick: (e: React.MouseEvent<HTMLSpanElement>) => {
          e.stopPropagation();
          onMarkerInkActivate?.({
            anchorEl: e.currentTarget,
            markers: uniqueMarkers,
            seedText,
          });
        },
        onKeyDown: (e: React.KeyboardEvent<HTMLSpanElement>) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            onMarkerInkActivate?.({
              anchorEl: e.currentTarget,
              markers: uniqueMarkers,
              seedText,
            });
          }
        },
      }
    : {};

  return (
    <span
      data-testid={testId}
      data-marker-annotation="loop"
      data-marker-count={uniqueMarkers.length}
      data-visible-strokes={visibleMarkers.length}
      data-marker-names={uniqueMarkers.map((m) => m.name).join(', ')}
      title={isHiddenBySpotlight ? undefined : buildMarkerTitle(uniqueMarkers)}
      className={`relative inline-block max-w-full align-baseline${
        isInteractive
          ? ' cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary/60 rounded-sm'
          : ''
      }${className ? ` ${className}` : ''}`}
      {...interactiveProps}
    >
      <span ref={textRef} className="relative z-[1]">{children}</span>
      <svg
        aria-hidden="true"
        focusable="false"
        viewBox="0 0 100 40"
        preserveAspectRatio="none"
        className="zcene-marker-svg pointer-events-none select-none absolute -top-[4px] -bottom-[4px] -left-[8px] -right-[8px] w-[calc(100%+16px)] h-[calc(100%+8px)] overflow-visible z-0"
      >
        {visibleMarkers.map((marker, idx) => {
          const token = resolveMarkerInkToken(marker.color);
          const variant = idx === 0 ? primaryVariant : secondaryVariant;
          const isDimmed = Boolean(spotlightMarkerId && spotlightMarkerId !== marker.id);
          const isHighlighted = Boolean(spotlightMarkerId && spotlightMarkerId === marker.id);
          return (
            <path
              key={marker.id}
              d={MARKER_LOOP_PATHS[variant]}
              fill="none"
              strokeWidth={idx === 0 ? 1.55 : 1.35}
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
              opacity={idx === 0 ? 0.92 : 0.85}
              transform={idx === 1 ? 'translate(1.1, 1.1) rotate(-0.7 50 20)' : undefined}
              data-marker-id={marker.id}
              data-marker-color={token.key}
              data-path-variant={variant}
              data-marker-dimmed={isDimmed ? 'true' : undefined}
              data-marker-highlighted={isHighlighted ? 'true' : undefined}
              className="zcene-marker-stroke"
              style={
                {
                  '--marker-ink-dark': token.darkInkHex,
                  '--marker-ink-print': token.printInkHex,
                } as React.CSSProperties
              }
            />
          );
        })}
      </svg>
    </span>
  );
};

export interface MarkerUnderlineProps {
  children: React.ReactNode;
  seedText: string;
  markers: readonly MarkerAnnotationLayer[];
  className?: string;
  testId?: string;
}

const LONG_UNDERLINE_WRAP_THRESHOLD = 18;

const UnderlineSegment: React.FC<{
  seedText: string;
  visibleMarkers: readonly MarkerAnnotationLayer[];
  spotlightMarkerId: string | null;
  children: React.ReactNode;
  isWordSegment?: boolean;
}> = ({ seedText, visibleMarkers, spotlightMarkerId, children, isWordSegment = false }) => {
  const isDual = visibleMarkers.length >= 2;
  const primaryVariant = selectMarkerPathVariant(seedText, MARKER_UNDERLINE_PATHS.length, 0);
  const secondaryVariant = (primaryVariant + 1) % MARKER_UNDERLINE_PATHS.length;

  return (
    <span
      data-marker-word-segment={isWordSegment ? 'true' : undefined}
      className="relative inline-block align-baseline"
    >
      <span className="relative z-[1]">{children}</span>
      <svg
        aria-hidden="true"
        focusable="false"
        viewBox={isDual ? '0 0 100 13' : '0 0 100 10'}
        preserveAspectRatio="none"
        className={`zcene-marker-svg pointer-events-none select-none absolute -left-[1px] -right-[1px] w-[calc(100%+2px)] overflow-visible z-0 ${
          isDual ? '-bottom-[5px] h-[8px]' : '-bottom-[3px] h-[6px]'
        }`}
      >
        {visibleMarkers.map((marker, idx) => {
          const token = resolveMarkerInkToken(marker.color);
          const variant = idx === 0 ? primaryVariant : secondaryVariant;
          const isDimmed = Boolean(spotlightMarkerId && spotlightMarkerId !== marker.id);
          const isHighlighted = Boolean(spotlightMarkerId && spotlightMarkerId === marker.id);
          return (
            <path
              key={marker.id}
              d={MARKER_UNDERLINE_PATHS[variant]}
              fill="none"
              strokeWidth={idx === 0 ? 1.5 : 1.3}
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
              opacity={idx === 0 ? 0.92 : 0.84}
              transform={idx === 1 ? 'translate(0, 3.8)' : undefined}
              data-marker-id={marker.id}
              data-marker-color={token.key}
              data-path-variant={variant}
              data-marker-dimmed={isDimmed ? 'true' : undefined}
              data-marker-highlighted={isHighlighted ? 'true' : undefined}
              className="zcene-marker-stroke"
              style={
                {
                  '--marker-ink-dark': token.darkInkHex,
                  '--marker-ink-print': token.printInkHex,
                } as React.CSSProperties
              }
            />
          );
        })}
      </svg>
    </span>
  );
};

/**
 * Hand-drawn organic fineliner underline for running Zine essays and artist bios.
 * Long multi-word phrases wrap per word so strokes never stretch awkwardly across line breaks.
 * Sits cleanly below glyph descenders with zero layout shift and neutral text color.
 */
export const MarkerUnderline: React.FC<MarkerUnderlineProps> = ({
  children,
  seedText,
  markers,
  className = '',
  testId,
}) => {
  const { spotlightMarkerId, onMarkerInkActivate } = useContext(MarkerSpotlightContext);
  const uniqueMarkers = deduplicateMarkers(markers);
  if (uniqueMarkers.length === 0) {
    return <>{children}</>;
  }

  const visibleMarkers = selectVisibleMarkers(uniqueMarkers, spotlightMarkerId);
  const isHiddenBySpotlight = Boolean(
    spotlightMarkerId && !uniqueMarkers.some((m) => m.id === spotlightMarkerId)
  );
  const isInteractive = Boolean(onMarkerInkActivate) && !isHiddenBySpotlight;
  const shouldWrapPerWord =
    typeof children === 'string' &&
    children.trim().length > LONG_UNDERLINE_WRAP_THRESHOLD &&
    /\s+/.test(children.trim());

  const interactiveProps = isInteractive
    ? {
        'data-marker-interactive': 'true' as const,
        role: 'button' as const,
        tabIndex: 0,
        'aria-label': buildMarkerTitle(uniqueMarkers),
        onClick: (e: React.MouseEvent<HTMLSpanElement>) => {
          e.stopPropagation();
          onMarkerInkActivate?.({
            anchorEl: e.currentTarget,
            markers: uniqueMarkers,
            seedText,
          });
        },
        onKeyDown: (e: React.KeyboardEvent<HTMLSpanElement>) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            onMarkerInkActivate?.({
              anchorEl: e.currentTarget,
              markers: uniqueMarkers,
              seedText,
            });
          }
        },
      }
    : {};

  const combinedClass = [
    isInteractive
      ? 'cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary/60 rounded-sm'
      : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  if (shouldWrapPerWord) {
    const parts = (children as string).split(/(\s+)/);
    return (
      <span
        data-testid={testId}
        data-marker-annotation="underline"
        data-marker-count={uniqueMarkers.length}
        data-visible-strokes={visibleMarkers.length}
        data-marker-names={uniqueMarkers.map((m) => m.name).join(', ')}
        data-marker-wrapped="per-word"
        title={isHiddenBySpotlight ? undefined : buildMarkerTitle(uniqueMarkers)}
        className={combinedClass || undefined}
        {...interactiveProps}
      >
        {parts.map((part, idx) => {
          if (!part) return null;
          if (/^\s+$/.test(part)) {
            return <React.Fragment key={`ws-${idx}`}>{part}</React.Fragment>;
          }
          return (
            <UnderlineSegment
              key={`word-${idx}`}
              seedText={`${seedText}::${idx}`}
              visibleMarkers={visibleMarkers}
              spotlightMarkerId={spotlightMarkerId}
              isWordSegment
            >
              {part}
            </UnderlineSegment>
          );
        })}
      </span>
    );
  }

  return (
    <span
      data-testid={testId}
      data-marker-annotation="underline"
      data-marker-count={uniqueMarkers.length}
      data-visible-strokes={visibleMarkers.length}
      data-marker-names={uniqueMarkers.map((m) => m.name).join(', ')}
      title={isHiddenBySpotlight ? undefined : buildMarkerTitle(uniqueMarkers)}
      className={combinedClass || undefined}
      {...interactiveProps}
    >
      <UnderlineSegment
        seedText={seedText}
        visibleMarkers={visibleMarkers}
        spotlightMarkerId={spotlightMarkerId}
      >
        {children}
      </UnderlineSegment>
    </span>
  );
};
