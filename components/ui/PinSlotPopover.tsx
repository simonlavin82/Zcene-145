import React, { useState, useLayoutEffect, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { PinOff } from 'lucide-react';

export interface PinSlotPopoverProps {
  anchorRef?: React.RefObject<HTMLElement | null>;
  isOpen: boolean;
  onClose: () => void;
  currentSlot: number; // 1-based
  totalSlots: number;
  onSelectSlot: (targetIndex: number) => void; // 0-based
  onUnpin: () => void;
  inlinePreview?: boolean;
  popoverTestId?: string;
}

const VIEWPORT_MARGIN = 12;
const TRIGGER_GAP = 6;
const POPOVER_Z_INDEX = 10050;

export const PinSlotPopover: React.FC<PinSlotPopoverProps> = ({
  anchorRef,
  isOpen,
  onClose,
  currentSlot,
  totalSlots,
  onSelectSlot,
  onUnpin,
  inlinePreview = false,
  popoverTestId = 'pin-slot-popover',
}) => {
  const popoverRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);

  const safeTotal = Math.max(0, Math.floor(totalSlots));
  const useFiveCols = safeTotal >= 9;
  const cols = useFiveCols ? 5 : 4;
  const widthClass = useFiveCols ? 'w-[192px]' : 'w-[156px]';
  const estimatedWidth = useFiveCols ? 192 : 156;
  const estimatedRows = Math.max(1, Math.ceil(safeTotal / cols));
  const estimatedGridHeight = Math.min(200, estimatedRows * 32 + Math.max(0, estimatedRows - 1) * 4);
  const estimatedHeight = 20 + estimatedGridHeight + 13 + 30 + 16;

  const computePosition = useCallback(() => {
    if (inlinePreview) return;
    const anchor = anchorRef?.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const viewportH = typeof window !== 'undefined' ? window.innerHeight : 768;

    const measuredRect = popoverRef.current?.getBoundingClientRect();
    const popoverW = measuredRect && measuredRect.width > 0 ? measuredRect.width : estimatedWidth;
    const popoverH = measuredRect && measuredRect.height > 0 ? measuredRect.height : estimatedHeight;

    let left = rect.right - popoverW;
    if (left < VIEWPORT_MARGIN) {
      left = Math.max(VIEWPORT_MARGIN, rect.left);
    }
    if (left + popoverW > viewportW - VIEWPORT_MARGIN) {
      left = Math.max(VIEWPORT_MARGIN, viewportW - popoverW - VIEWPORT_MARGIN);
    }

    let top = rect.bottom + TRIGGER_GAP;
    if (
      top + popoverH > viewportH - VIEWPORT_MARGIN &&
      rect.top - popoverH - TRIGGER_GAP >= VIEWPORT_MARGIN
    ) {
      top = rect.top - popoverH - TRIGGER_GAP;
    }

    setCoords((prev) => {
      if (prev && Math.abs(prev.top - top) < 0.5 && Math.abs(prev.left - left) < 0.5) {
        return prev;
      }
      return { top, left };
    });
  }, [anchorRef, estimatedHeight, estimatedWidth, inlinePreview]);

  const hasCoords = Boolean(coords);
  useLayoutEffect(() => {
    if (inlinePreview) return;
    if (!isOpen) {
      if (hasCoords) setCoords(null);
      return;
    }
    computePosition();
  }, [inlinePreview, isOpen, hasCoords, computePosition]);

  useEffect(() => {
    if (inlinePreview || !isOpen) return;
    computePosition();

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target;
      if (
        target instanceof globalThis.Node &&
        (popoverRef.current?.contains(target) || anchorRef?.current?.contains(target))
      ) {
        return;
      }
      onClose();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };

    const handleScroll = (e: Event) => {
      const target = e.target;
      if (
        popoverRef.current &&
        target instanceof globalThis.Node &&
        popoverRef.current.contains(target)
      ) {
        return;
      }
      onClose();
    };

    const handleResize = () => onClose();

    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
    };
  }, [inlinePreview, isOpen, anchorRef, onClose, computePosition]);

  if (!isOpen || safeTotal <= 0) {
    return null;
  }

  const slotNumbers = Array.from({ length: safeTotal }, (_, i) => i + 1);

  const popoverBody = (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label="Pin position"
      data-testid={popoverTestId}
      onClick={(e) => e.stopPropagation()}
      style={
        inlinePreview
          ? undefined
          : coords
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
              }
      }
      className={`${widthClass} rounded-2xl border border-zinc-700/80 bg-zinc-950/95 backdrop-blur-md shadow-2xl shadow-black/80 p-2 antialiased print:hidden`}
    >
      <p className="text-[9px] font-mono uppercase tracking-widest text-zinc-500 px-1 pb-1.5 select-none">
        Pin Position
      </p>

      <div
        data-testid="pin-slot-grid"
        className={`grid ${useFiveCols ? 'grid-cols-5' : 'grid-cols-4'} gap-1 max-h-[200px] overflow-y-auto scrollbar-thin scrollbar-thumb-zinc-800`}
      >
        {slotNumbers.map((slot) => {
          const isCurrent = slot === currentSlot;
          return (
            <button
              key={slot}
              type="button"
              data-testid={`pin-slot-option-${slot}`}
              aria-current={isCurrent ? 'true' : undefined}
              onClick={() => {
                if (!isCurrent) {
                  onSelectSlot(slot - 1);
                }
                onClose();
              }}
              className={`w-8 h-8 rounded-lg border text-xs font-mono tabular-nums flex items-center justify-center transition-colors cursor-pointer ${
                isCurrent
                  ? 'bg-primary/15 border-primary/50 text-primary font-semibold'
                  : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:bg-zinc-800 hover:border-zinc-600 hover:text-white'
              }`}
            >
              {slot}
            </button>
          );
        })}
      </div>

      <div className="my-1.5 border-t border-zinc-800/80" />

      <button
        type="button"
        data-testid="pin-slot-unpin-btn"
        onClick={() => {
          onUnpin();
          onClose();
        }}
        className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-400 hover:text-[#ef4444] hover:bg-[#ef4444]/10 transition-colors cursor-pointer"
      >
        <PinOff className="w-3.5 h-3.5 shrink-0" />
        <span>Unpin</span>
      </button>
    </div>
  );

  if (inlinePreview) {
    return popoverBody;
  }

  if (typeof document === 'undefined') {
    return null;
  }

  return createPortal(popoverBody, document.body);
};

export default PinSlotPopover;
