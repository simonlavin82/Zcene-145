import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { INPUT_LIMITS } from '../../shared/inputLimits';
import { normalizeEntityNoteText } from '../../shared/entityNotes';
import { Button } from './Primitives';

const VIEWPORT_MARGIN = 12;
const TRIGGER_GAP = 6;
const POPOVER_Z_INDEX = 10050;
const TAP_MOVE_THRESHOLD_PX = 8;

export interface StickyNotePopoverProps {
  anchorRef?: React.RefObject<HTMLElement | null>;
  isOpen: boolean;
  onClose: () => void;
  entityName: string;
  note: string;
  isReadOnly: boolean;
  isSignedIn?: boolean;
  onSave?: (nextText: string | null) => void;
  onRequestSaveClone?: () => void;
  inlinePreview?: boolean;
  popoverTestId?: string;
}

/**
 * Portaled floating popover for per-entity Deep Cut Sticky Notes on Artist and Label cards.
 * - Owner mode: plain-text editor (0/280 counter, Cmd/Ctrl+Enter submits, empty save removes
 *   existing notes cleanly, dirty drafts stay open across minor scroll jitter).
 * - Shared /z/:id read-only mode: zero-write note card with subtle save-to-edit nudge.
 */
export const StickyNotePopover: React.FC<StickyNotePopoverProps> = ({
  anchorRef,
  isOpen,
  onClose,
  entityName,
  note,
  isReadOnly,
  isSignedIn = false,
  onSave,
  onRequestSaveClone,
  inlinePreview = false,
  popoverTestId = 'sticky-note-popover',
}) => {
  const popoverRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);
  const normalizedSaved = normalizeEntityNoteText(note) || '';
  const [draft, setDraft] = useState<string>(note || '');
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      setDraft(note || '');
    } else if (!isOpen) {
      setDraft(note || '');
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, note]);

  const normalizedDraft = normalizeEntityNoteText(draft) || '';
  const hasExistingNote = normalizedSaved.length > 0;
  const isDirty = !isReadOnly && normalizedDraft !== normalizedSaved;
  // UX refinement 1: clearing an existing note to empty/whitespace keeps Save enabled to remove it cleanly.
  const canSave = isDirty && (hasExistingNote || normalizedDraft.length > 0);

  const isDirtyRef = useRef(isDirty);
  isDirtyRef.current = isDirty;

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const computePosition = useCallback(
    (hideIfOffscreen: boolean) => {
      if (inlinePreview) return;
      const anchor = anchorRef?.current;
      if (!anchor) return;
      if (typeof anchor.isConnected === 'boolean' && !anchor.isConnected) {
        if (!isDirtyRef.current) {
          onCloseRef.current();
        }
        return;
      }
      const rect = anchor.getBoundingClientRect();
      const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1024;
      const viewportH = typeof window !== 'undefined' ? window.innerHeight : 768;

      if (
        hideIfOffscreen &&
        !isDirtyRef.current &&
        rect.width > 0 &&
        rect.height > 0 &&
        (rect.bottom < 0 || rect.top > viewportH || rect.right < 0 || rect.left > viewportW)
      ) {
        onCloseRef.current();
        return;
      }

      const measured = popoverRef.current?.getBoundingClientRect();
      const estW = Math.min(300, viewportW - VIEWPORT_MARGIN * 2);
      const estH = isReadOnly ? 160 : 220;
      const popoverW = measured && measured.width > 0 ? measured.width : estW;
      const popoverH = measured && measured.height > 0 ? measured.height : estH;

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
      if (top + popoverH > viewportH - VIEWPORT_MARGIN) {
        top = Math.max(VIEWPORT_MARGIN, viewportH - popoverH - VIEWPORT_MARGIN);
      }
      if (top < VIEWPORT_MARGIN) {
        top = VIEWPORT_MARGIN;
      }

      setCoords((prev) => {
        if (prev && Math.abs(prev.top - top) < 0.5 && Math.abs(prev.left - left) < 0.5) {
          return prev;
        }
        return { top, left };
      });
    },
    [anchorRef, inlinePreview, isReadOnly]
  );

  useLayoutEffect(() => {
    if (inlinePreview) return;
    if (!isOpen) {
      setCoords(null);
      return;
    }
    computePosition(false);
  }, [inlinePreview, isOpen, computePosition]);

  useEffect(() => {
    if (inlinePreview || !isOpen || typeof document === 'undefined') return;
    let rafId: number | null = null;
    let pending: {
      pointerId: number;
      startX: number;
      startY: number;
      startedInside: boolean;
      moved: boolean;
    } | null = null;
    let handledPointerUp = false;

    const isInside = (target: EventTarget | null): boolean => {
      if (!target || !(target instanceof globalThis.Node)) return false;
      if (popoverRef.current?.contains(target)) return true;
      if (anchorRef?.current?.contains(target)) return true;
      if (typeof (target as Element).closest === 'function') {
        if ((target as Element).closest('[data-sticky-note-popover="true"]')) return true;
      }
      return false;
    };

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
        TAP_MOVE_THRESHOLD_PX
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
      if (isInside(e.target)) return;
      onCloseRef.current();
    };

    const handleClick = (e: MouseEvent) => {
      if (handledPointerUp) {
        handledPointerUp = false;
        return;
      }
      if (pending) return;
      if (isInside(e.target)) return;
      onCloseRef.current();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
      }
    };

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

    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('pointermove', handlePointerMove, true);
    document.addEventListener('pointercancel', handlePointerCancel, true);
    document.addEventListener('pointerup', handlePointerUp, true);
    document.addEventListener('click', handleClick, true);
    document.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('scroll', scheduleReposition, true);
    window.addEventListener('resize', scheduleReposition);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('pointermove', handlePointerMove, true);
      document.removeEventListener('pointercancel', handlePointerCancel, true);
      document.removeEventListener('pointerup', handlePointerUp, true);
      document.removeEventListener('click', handleClick, true);
      document.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('scroll', scheduleReposition, true);
      window.removeEventListener('resize', scheduleReposition);
      if (rafId !== null && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [inlinePreview, isOpen, anchorRef, computePosition]);

  if (!isOpen) {
    return null;
  }

  const handleSubmit = () => {
    if (!canSave) return;
    onSave?.(normalizedDraft.length > 0 ? normalizedDraft : null);
    onClose();
  };

  const handleRemove = () => {
    onSave?.(null);
    onClose();
  };

  const popoverBody = (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label={isReadOnly ? `Note for ${entityName}` : `Edit note for ${entityName}`}
      data-testid={popoverTestId}
      data-sticky-note-popover="true"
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
      className="w-[280px] sm:w-[300px] max-w-[calc(100vw-24px)] rounded-2xl border border-zinc-700/80 bg-zinc-950/95 backdrop-blur-md shadow-2xl shadow-black/80 p-3 antialiased print:hidden"
    >
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="material-symbols-outlined text-primary !text-[16px] leading-none shrink-0">
            sticky_note_2
          </span>
          <span className="text-[10px] font-mono uppercase tracking-widest text-zinc-400 truncate">
            Note
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {!isReadOnly && (
            <span
              data-testid="sticky-note-char-count"
              className="text-[10px] font-mono text-zinc-500 tabular-nums"
            >
              {draft.length}/{INPUT_LIMITS.ENTITY_NOTE}
            </span>
          )}
          <button
            type="button"
            data-testid="sticky-note-close-btn"
            aria-label="Close note"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            className="w-6 h-6 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined !text-[16px] leading-none">close</span>
          </button>
        </div>
      </div>

      {isReadOnly ? (
        <>
          <p
            data-testid="sticky-note-readonly-text"
            className="text-sm text-zinc-200 leading-relaxed whitespace-pre-line break-words"
          >
            {normalizedSaved}
          </p>
          {(onRequestSaveClone || inlinePreview) && (
            <div className="mt-3 pt-2.5 border-t border-zinc-800/80 flex items-center justify-end">
              <button
                type="button"
                data-testid="sticky-note-guest-nudge-btn"
                title={
                  isSignedIn
                    ? 'Save a copy to your Zcenes to add or edit notes'
                    : 'Sign in to save a copy and add notes'
                }
                onClick={(e) => {
                  e.stopPropagation();
                  onRequestSaveClone?.();
                  if (!inlinePreview) onClose();
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-primary transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined !text-[14px] leading-none">
                  edit_square
                </span>
                <span>{isSignedIn ? 'Save to edit' : 'Sign in to save & add notes'}</span>
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="space-y-2.5">
          <textarea
            ref={textareaRef}
            autoFocus={!inlinePreview}
            rows={4}
            maxLength={INPUT_LIMITS.ENTITY_NOTE}
            data-testid="sticky-note-textarea"
            value={draft}
            placeholder="Jot a quick sleeve note or why you pinned this..."
            onChange={(e) => setDraft(e.target.value.slice(0, INPUT_LIMITS.ENTITY_NOTE))}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                handleSubmit();
              }
            }}
            className="w-full min-h-[88px] max-h-[200px] rounded-xl border border-zinc-700 bg-zinc-900 text-white text-sm leading-relaxed px-3 py-2 placeholder:text-zinc-500 focus:ring-1 focus:ring-primary focus:outline-none resize-none transition-colors"
          />
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              {hasExistingNote && (
                <button
                  type="button"
                  data-testid="sticky-note-remove-btn"
                  onClick={handleRemove}
                  className="text-xs font-medium text-zinc-400 hover:text-[#ef4444] hover:bg-[#ef4444]/10 px-2 py-1 rounded-lg transition-colors cursor-pointer"
                >
                  Remove
                </button>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                data-testid="sticky-note-cancel-btn"
                onClick={onClose}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                data-testid="sticky-note-save-btn"
                disabled={!canSave}
                onClick={handleSubmit}
              >
                Save
              </Button>
            </div>
          </div>
        </div>
      )}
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

export default StickyNotePopover;
