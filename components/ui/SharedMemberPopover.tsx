import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { BoardSharedMemberArtistPeer } from '../../shared/ontology';
import { MARKER_TAP_MOVE_THRESHOLD_PX } from './MarkerInkPopover';

const VIEWPORT_MARGIN = 12;
const TRIGGER_GAP = 6;
const POPOVER_Z_INDEX = 10050;

export interface SharedMemberPopoverProps {
  anchorEl: HTMLElement | null;
  memberName: string;
  peers: readonly BoardSharedMemberArtistPeer[];
  sceneLabelById?: ReadonlyMap<string, string>;
  onSelectPeer: (peer: BoardSharedMemberArtistPeer) => void;
  onCopyMemberName: () => void;
  onClose: () => void;
  popoverTestId?: string;
}

/**
 * Portaled popover listing on-board artists sharing a band member (2+ peer bands),
 * with click-to-jump navigation and a quiet member-name copy footer.
 * Uses tap-verified outside dismissal so mobile touch scrolling never misfires.
 */
export const SharedMemberPopover: React.FC<SharedMemberPopoverProps> = ({
  anchorEl,
  memberName,
  peers,
  sceneLabelById,
  onSelectPeer,
  onCopyMemberName,
  onClose,
  popoverTestId = 'shared-member-popover',
}) => {
  const popoverRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);

  const isOpen = Boolean(anchorEl) && peers.length > 0;

  const computePosition = useCallback(
    (closeIfOffscreen: boolean) => {
      if (!anchorEl) return;
      if (typeof anchorEl.isConnected === 'boolean' && !anchorEl.isConnected) {
        onClose();
        return;
      }
      const rect = anchorEl.getBoundingClientRect();
      const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1024;
      const viewportH = typeof window !== 'undefined' ? window.innerHeight : 768;

      if (
        closeIfOffscreen &&
        rect.width > 0 &&
        rect.height > 0 &&
        (rect.bottom < 0 || rect.top > viewportH || rect.right < 0 || rect.left > viewportW)
      ) {
        onClose();
        return;
      }

      const measured = popoverRef.current?.getBoundingClientRect();
      const popoverW = measured && measured.width > 0 ? measured.width : 228;
      const popoverH = measured && measured.height > 0 ? measured.height : 120 + peers.length * 32;

      let left = rect.left;
      if (left + popoverW > viewportW - VIEWPORT_MARGIN) {
        left = Math.max(VIEWPORT_MARGIN, viewportW - popoverW - VIEWPORT_MARGIN);
      }
      if (left < VIEWPORT_MARGIN) left = VIEWPORT_MARGIN;

      let top = rect.bottom + TRIGGER_GAP;
      if (
        top + popoverH > viewportH - VIEWPORT_MARGIN &&
        rect.top - popoverH - TRIGGER_GAP >= VIEWPORT_MARGIN
      ) {
        top = rect.top - popoverH - TRIGGER_GAP;
      }
      if (top < VIEWPORT_MARGIN) top = VIEWPORT_MARGIN;

      setCoords((prev) => {
        if (prev && Math.abs(prev.top - top) < 0.5 && Math.abs(prev.left - left) < 0.5) {
          return prev;
        }
        return { top, left };
      });
    },
    [anchorEl, onClose, peers.length]
  );

  useLayoutEffect(() => {
    if (!isOpen) {
      setCoords(null);
      return;
    }
    computePosition(false);
  }, [isOpen, computePosition]);

  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return;

    let pending: {
      pointerId: number;
      startX: number;
      startY: number;
      startedInside: boolean;
      moved: boolean;
    } | null = null;
    let handledPointerUp = false;

    const isInside = (target: EventTarget | null) =>
      Boolean(
        target instanceof globalThis.Node &&
          (popoverRef.current?.contains(target) || anchorEl?.contains(target))
      );

    const handlePointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      handledPointerUp = false;
      pending = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startedInside: isInside(e.target),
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
      if (gesture.moved || gesture.startedInside || isInside(e.target)) return;
      onClose();
    };

    const handleClick = (e: MouseEvent) => {
      if (handledPointerUp) {
        handledPointerUp = false;
        return;
      }
      if (pending || isInside(e.target)) return;
      onClose();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };

    let rafId: number | null = null;
    const handleScroll = (e: Event) => {
      if (popoverRef.current && e.target instanceof globalThis.Node && popoverRef.current.contains(e.target)) {
        return;
      }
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

    const handleResize = () => computePosition(true);

    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('pointermove', handlePointerMove, true);
    document.addEventListener('pointercancel', handlePointerCancel, true);
    document.addEventListener('pointerup', handlePointerUp, true);
    document.addEventListener('click', handleClick, true);
    document.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('pointermove', handlePointerMove, true);
      document.removeEventListener('pointercancel', handlePointerCancel, true);
      document.removeEventListener('pointerup', handlePointerUp, true);
      document.removeEventListener('click', handleClick, true);
      document.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
      if (rafId !== null && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [isOpen, anchorEl, onClose, computePosition]);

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

  const popoverBody = (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label={`${memberName} shared artists`}
      data-testid={popoverTestId}
      data-shared-member-popover="true"
      onClick={(e) => e.stopPropagation()}
      style={positionStyle}
      className="w-[228px] rounded-2xl border border-zinc-700/80 bg-zinc-950/95 backdrop-blur-md shadow-2xl shadow-black/80 p-2 antialiased print:hidden"
    >
      <p className="text-[9px] font-mono uppercase tracking-widest text-zinc-500 px-1.5 pb-1.5 select-none">
        Also On This Zcene
      </p>

      <div className="max-h-[200px] overflow-y-auto scrollbar-thin scrollbar-thumb-zinc-800 space-y-0.5">
        {peers.map((peer) => {
          const shortSceneLabel =
            sceneLabelById && peer.sceneIds.length > 0
              ? peer.sceneIds
                  .map((sId) => sceneLabelById.get(sId))
                  .filter(Boolean)
                  .join(', ')
              : '';
          return (
            <button
              key={peer.canonicalId}
              type="button"
              data-testid={`shared-member-peer-${peer.canonicalId}`}
              onClick={() => {
                onSelectPeer(peer);
                onClose();
              }}
              className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-left hover:bg-zinc-800/90 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-1.5 min-w-0">
                <span className="text-xs font-medium text-zinc-100 truncate" title={peer.displayName}>
                  {peer.displayName}
                </span>
                {shortSceneLabel && (
                  <span className="text-[9px] font-mono uppercase text-zinc-500 shrink-0">
                    {shortSceneLabel}
                  </span>
                )}
              </span>
              <span className="material-symbols-outlined !text-[13px] text-primary shrink-0 leading-none">
                arrow_forward
              </span>
            </button>
          );
        })}
      </div>

      <div className="my-1.5 border-t border-zinc-800/80" />

      <button
        type="button"
        data-testid="shared-member-copy-btn"
        onClick={() => {
          onCopyMemberName();
          onClose();
        }}
        className="w-full flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs text-zinc-400 hover:text-white hover:bg-zinc-800/80 transition-colors cursor-pointer"
      >
        <span className="material-symbols-outlined !text-[13px] shrink-0 leading-none">
          content_copy
        </span>
        <span className="truncate">Copy &ldquo;{memberName}&rdquo;</span>
      </button>
    </div>
  );

  return createPortal(popoverBody, document.body);
};

export default SharedMemberPopover;
