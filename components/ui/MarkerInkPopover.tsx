import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { resolveMarkerInkToken } from '../../shared/markerInkTokens';
import type { MarkerAnnotationLayer } from './MarkerAnnotation';

export const MARKER_TAP_MOVE_THRESHOLD_PX = 8;

const VIEWPORT_MARGIN = 12;
const TRIGGER_GAP = 6;
const POPOVER_Z_INDEX = 10050;

const INTERACTIVE_OR_POPOVER_SELECTOR =
  '[data-marker-interactive="true"], [data-marker-popover="true"]';

function isInsideMarkerOrPopover(target: EventTarget | null): boolean {
  if (!target || typeof (target as Element).closest !== 'function') {
    return false;
  }
  return Boolean((target as Element).closest(INTERACTIVE_OR_POPOVER_SELECTOR));
}

/**
 * Mobile-scroll-safe dismissal hook for Marker solo focus and its contextual popover.
 *
 * Never dismisses on `pointerdown` or `pointercancel` (so touch dragging/scrolling
 * never drops solo focus). Only clears when a genuine tap completes outside any
 * interactive Marker ink or popover (movement <= 8px) or when `Escape` is pressed.
 */
export function useMarkerSoloDismissal(
  isActive: boolean,
  onDismiss: () => void
): void {
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  useEffect(() => {
    if (!isActive || typeof document === 'undefined') return;

    let pending: {
      pointerId: number;
      startX: number;
      startY: number;
      startedInside: boolean;
      moved: boolean;
    } | null = null;
    let handledPointerUp = false;

    const handlePointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      handledPointerUp = false;
      pending = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startedInside: isInsideMarkerOrPopover(e.target),
        moved: false,
      };
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (!pending || pending.pointerId !== e.pointerId) return;
      if (
        Math.hypot(e.clientX - pending.startX, e.clientY - pending.startY) >
        MARKER_TAP_MOVE_THRESHOLD_PX
      ) {
        pending.moved = true;
      }
    };

    const handlePointerCancel = (e: PointerEvent) => {
      if (pending && pending.pointerId === e.pointerId) {
        pending = null;
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (!pending || pending.pointerId !== e.pointerId) return;
      const gesture = pending;
      pending = null;
      handledPointerUp = true;

      if (gesture.moved || gesture.startedInside) return;
      if (isInsideMarkerOrPopover(e.target)) return;
      onDismissRef.current();
    };

    const handleClick = (e: MouseEvent) => {
      if (handledPointerUp) {
        handledPointerUp = false;
        return;
      }
      if (pending) return;
      if (isInsideMarkerOrPopover(e.target)) return;
      onDismissRef.current();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onDismissRef.current();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('pointermove', handlePointerMove, true);
    document.addEventListener('pointercancel', handlePointerCancel, true);
    document.addEventListener('pointerup', handlePointerUp, true);
    document.addEventListener('click', handleClick, true);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('pointermove', handlePointerMove, true);
      document.removeEventListener('pointercancel', handlePointerCancel, true);
      document.removeEventListener('pointerup', handlePointerUp, true);
      document.removeEventListener('click', handleClick, true);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isActive]);
}

export interface MarkerInkPopoverProps {
  anchorEl: HTMLElement | null;
  markers: readonly MarkerAnnotationLayer[];
  spotlightMarkerId: string | null;
  onSelectMarker: (markerId: string) => void;
  onClearSolo: () => void;
  onClosePopover: () => void;
  popoverTestId?: string;
}

/**
 * Portaled contextual popover anchored directly to a tapped Marker loop or underline.
 * - Single marker: compact pill showing colored dot, profile name, and close button.
 * - Multi-marker overlap: compact list of all matching profiles (never capped at 2)
 *   so users immediately see why ink overlapped and can tap any profile to solo it.
 *
 * Repositioned on scroll via rAF; hides only the floating popover if its anchor
 * scrolls completely off-screen, never clearing solo focus.
 */
export const MarkerInkPopover: React.FC<MarkerInkPopoverProps> = ({
  anchorEl,
  markers,
  spotlightMarkerId,
  onSelectMarker,
  onClearSolo,
  onClosePopover,
  popoverTestId = 'marker-ink-popover',
}) => {
  const popoverRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);

  const isOpen = Boolean(anchorEl) && markers.length > 0;
  const isSingle = markers.length === 1;

  const computePosition = useCallback(
    (hideIfOffscreen: boolean) => {
      if (!anchorEl) return;
      if (typeof anchorEl.isConnected === 'boolean' && !anchorEl.isConnected) {
        onClosePopover();
        return;
      }
      const rect = anchorEl.getBoundingClientRect();
      const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1024;
      const viewportH = typeof window !== 'undefined' ? window.innerHeight : 768;

      if (
        hideIfOffscreen &&
        rect.width > 0 &&
        rect.height > 0 &&
        (rect.bottom < 0 || rect.top > viewportH || rect.right < 0 || rect.left > viewportW)
      ) {
        onClosePopover();
        return;
      }

      const measured = popoverRef.current?.getBoundingClientRect();
      const estW = isSingle ? 180 : 210;
      const estH = isSingle ? 36 : 30 + markers.length * 32 + 12;
      const popoverW = measured && measured.width > 0 ? measured.width : estW;
      const popoverH = measured && measured.height > 0 ? measured.height : estH;

      let left = rect.left + rect.width / 2 - popoverW / 2;
      if (left < VIEWPORT_MARGIN) left = VIEWPORT_MARGIN;
      if (left + popoverW > viewportW - VIEWPORT_MARGIN) {
        left = Math.max(VIEWPORT_MARGIN, viewportW - popoverW - VIEWPORT_MARGIN);
      }

      // Prefer directly above the tapped ink term so the text remains visible below.
      let top = rect.top - popoverH - TRIGGER_GAP;
      if (top < VIEWPORT_MARGIN) {
        top = Math.min(
          viewportH - popoverH - VIEWPORT_MARGIN,
          rect.bottom + TRIGGER_GAP
        );
      }
      if (top < VIEWPORT_MARGIN) top = VIEWPORT_MARGIN;

      setCoords((prev) => {
        if (prev && Math.abs(prev.top - top) < 0.5 && Math.abs(prev.left - left) < 0.5) {
          return prev;
        }
        return { top, left };
      });
    },
    [anchorEl, isSingle, markers.length, onClosePopover]
  );

  useLayoutEffect(() => {
    if (!isOpen) {
      setCoords(null);
      return;
    }
    computePosition(false);
  }, [isOpen, computePosition]);

  useEffect(() => {
    if (!isOpen) return;
    let rafId: number | null = null;

    const scheduleReposition = () => {
      if (rafId !== null) return;
      if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
        rafId = window.requestAnimationFrame(() => {
          rafId = null;
          computePosition(true);
        });
      } else {
        computePosition(true);
      }
    };

    window.addEventListener('scroll', scheduleReposition, true);
    window.addEventListener('resize', scheduleReposition);
    return () => {
      window.removeEventListener('scroll', scheduleReposition, true);
      window.removeEventListener('resize', scheduleReposition);
      if (rafId !== null && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [isOpen, computePosition]);

  if (!isOpen || typeof document === 'undefined') {
    return null;
  }

  const positionStyle: React.CSSProperties = coords
    ? {
        position: 'fixed',
        top: `${coords.top}px`,
        left: `${coords.left}px`,
        zIndex: POPOVER_Z_INDEX,
      }
    : {
        position: 'fixed',
        top: '-9999px',
        left: '-9999px',
        zIndex: POPOVER_Z_INDEX,
        visibility: 'hidden',
      };

  const singleMarker = isSingle ? markers[0] : null;
  const singleToken = singleMarker ? resolveMarkerInkToken(singleMarker.color) : null;

  const popoverBody = isSingle && singleMarker && singleToken ? (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label={`Marker ${singleMarker.name}`}
      data-testid={popoverTestId}
      data-marker-popover="true"
      onClick={(e) => e.stopPropagation()}
      style={positionStyle}
      className="max-w-[220px] rounded-2xl border border-zinc-700/80 bg-zinc-950/95 backdrop-blur-md shadow-2xl shadow-black/80 px-2.5 py-1.5 flex items-center gap-2 antialiased print:hidden"
    >
      <span
        className="w-2 h-2 rounded-full shrink-0"
        style={{ backgroundColor: singleToken.darkInkHex }}
      />
      <span
        className="text-xs font-medium text-white truncate min-w-0"
        title={singleMarker.name}
      >
        {singleMarker.name}
      </span>
      <button
        type="button"
        aria-label="Show all markers"
        title="Show all markers"
        onClick={(e) => {
          e.stopPropagation();
          onClearSolo();
        }}
        className="w-4 h-4 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors shrink-0 cursor-pointer"
      >
        <span className="material-symbols-outlined !text-[12px] leading-none">close</span>
      </button>
    </div>
  ) : (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label="Overlapping markers"
      data-testid={popoverTestId}
      data-marker-popover="true"
      onClick={(e) => e.stopPropagation()}
      style={positionStyle}
      className="min-w-[176px] max-w-[240px] rounded-2xl border border-zinc-700/80 bg-zinc-950/95 backdrop-blur-md shadow-2xl shadow-black/80 p-2 antialiased print:hidden"
    >
      <p className="text-[9px] font-mono uppercase tracking-widest text-zinc-500 px-1.5 pb-1 select-none">
        Overlapping Markers
      </p>
      <div className="flex flex-col gap-0.5 max-h-[200px] overflow-y-auto scrollbar-thin scrollbar-thumb-zinc-800">
        {markers.map((marker) => {
          const token = resolveMarkerInkToken(marker.color);
          const isSolo = spotlightMarkerId === marker.id;
          return (
            <button
              key={marker.id}
              type="button"
              data-testid={`marker-popover-option-${marker.id}`}
              aria-pressed={isSolo}
              onClick={(e) => {
                e.stopPropagation();
                onSelectMarker(marker.id);
              }}
              className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-left transition-colors cursor-pointer ${
                isSolo
                  ? 'bg-zinc-800/90 text-white'
                  : 'text-zinc-300 hover:bg-zinc-800/70 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: token.darkInkHex }}
                />
                <span className="text-xs font-medium truncate" title={marker.name}>
                  {marker.name}
                </span>
              </span>
              {isSolo && (
                <span className="material-symbols-outlined !text-[14px] text-primary shrink-0 leading-none">
                  check
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );

  return createPortal(popoverBody, document.body);
};

export default MarkerInkPopover;
