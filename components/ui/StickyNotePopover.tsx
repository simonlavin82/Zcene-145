import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { INPUT_LIMITS } from '../../shared/inputLimits';
import { normalizeEntityNoteText } from '../../shared/entityNotes';
import {
  DEFAULT_STICKY_NOTE_COLOR,
  STICKY_NOTE_COLOR_LIST,
  normalizeStickyNoteColor,
  resolveStickyNoteColor,
  type StickyNoteColorKey,
} from '../../shared/stickyNoteColors';
import { PersonalNoteComposer, type PersonalNoteComposerHandle } from './PersonalNoteComposer';
import { Button } from './Primitives';

const VIEWPORT_MARGIN = 12;
const TRIGGER_GAP = 6;
const POPOVER_Z_INDEX = 10050;
const TAP_MOVE_THRESHOLD_PX = 8;

export interface StickyNotePopoverProps {
  anchorRef?: React.RefObject<HTMLElement | null>;
  anchorAlign?: 'start' | 'end';
  isOpen: boolean;
  onClose: () => void;
  entityName: string;
  note: string;
  noteColor?: StickyNoteColorKey;
  isReadOnly: boolean;
  isSignedIn?: boolean;
  onSave?: (nextText: string | null, nextColor?: StickyNoteColorKey) => void;
  onRequestSaveClone?: () => void;
  inlinePreview?: boolean;
  popoverTestId?: string;
}

/**
 * Portaled floating popover for per-entity Deep Cut Sticky Notes on Artist and Label cards.
 * - Owner mode: renders shared PersonalNoteComposer (variant="compact", 0/280 counter,
 *   continuous voice dictation, inline clear X, Cmd/Ctrl+Enter submit, empty-save-removes UX,
 *   and dirty-draft/listening scroll resilience).
 * - Shared /z/:id read-only mode: zero-write slim note card with subtle save-to-edit nudge.
 */
export const StickyNotePopover: React.FC<StickyNotePopoverProps> = ({
  anchorRef,
  anchorAlign = 'end',
  isOpen,
  onClose,
  entityName,
  note,
  noteColor = DEFAULT_STICKY_NOTE_COLOR,
  isReadOnly,
  isSignedIn = false,
  onSave,
  onRequestSaveClone,
  inlinePreview = false,
  popoverTestId = 'sticky-note-popover',
}) => {
  const popoverRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<PersonalNoteComposerHandle | null>(null);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);
  const normalizedSaved = normalizeEntityNoteText(note) || '';
  const savedColor = normalizeStickyNoteColor(noteColor);
  const [draft, setDraft] = useState<string>(note || '');
  const [displayedDraft, setDisplayedDraft] = useState<string>(note || '');
  const [draftColor, setDraftColor] = useState<StickyNoteColorKey>(savedColor);
  const [isListening, setIsListening] = useState<boolean>(false);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      setDraft(note || '');
      setDisplayedDraft(note || '');
      setDraftColor(savedColor);
      setIsListening(false);
    } else if (!isOpen) {
      setDraft(note || '');
      setDisplayedDraft(note || '');
      setDraftColor(savedColor);
      setIsListening(false);
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, note, savedColor]);

  const normalizedDisplayed = normalizeEntityNoteText(displayedDraft) || '';
  const hasExistingNote = normalizedSaved.length > 0;
  const isColorDirty = hasExistingNote && draftColor !== savedColor;
  const isDirty = !isReadOnly && (normalizedDisplayed !== normalizedSaved || isColorDirty);
  // UX refinement 1: clearing an existing note to empty/whitespace keeps Save enabled to remove it cleanly.
  const canSave = isDirty && (hasExistingNote || normalizedDisplayed.length > 0);

  const isDirtyRef = useRef(isDirty);
  isDirtyRef.current = isDirty;

  const isListeningRef = useRef(isListening);
  isListeningRef.current = isListening;

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const closeDiscard = useCallback(() => {
    composerRef.current?.stopDiscard();
    onCloseRef.current();
  }, []);

  const computePosition = useCallback(
    (hideIfOffscreen: boolean) => {
      if (inlinePreview) return;
      const anchor = anchorRef?.current;
      if (!anchor) return;
      if (typeof anchor.isConnected === 'boolean' && !anchor.isConnected) {
        if (!isDirtyRef.current && !isListeningRef.current) {
          closeDiscard();
        }
        return;
      }
      const rect = anchor.getBoundingClientRect();
      const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1024;
      const viewportH = typeof window !== 'undefined' ? window.innerHeight : 768;

      if (
        hideIfOffscreen &&
        !isDirtyRef.current &&
        !isListeningRef.current &&
        rect.width > 0 &&
        rect.height > 0 &&
        (rect.bottom < 0 || rect.top > viewportH || rect.right < 0 || rect.left > viewportW)
      ) {
        closeDiscard();
        return;
      }

      const measured = popoverRef.current?.getBoundingClientRect();
      const estW = Math.min(320, viewportW - VIEWPORT_MARGIN * 2);
      const estH = isReadOnly ? 140 : 210;
      const popoverW = measured && measured.width > 0 ? measured.width : estW;
      const popoverH = measured && measured.height > 0 ? measured.height : estH;

      let left = anchorAlign === 'start' ? rect.left : rect.right - popoverW;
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
    [anchorRef, anchorAlign, inlinePreview, isReadOnly, closeDiscard]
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
      // Guard against internal clear/mic button swaps detaching before capture listeners finish
      if (!document.contains(target)) return true;
      if (popoverRef.current?.contains(target)) return true;
      if (anchorRef?.current?.contains(target)) return true;
      if (typeof (target as Element).closest === 'function') {
        if ((target as Element).closest('[data-sticky-note-popover="true"]')) return true;
        if ((target as Element).closest('[data-sticky-note-trigger]')) return true;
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
      closeDiscard();
    };

    const handleClick = (e: MouseEvent) => {
      if (handledPointerUp) {
        handledPointerUp = false;
        return;
      }
      if (pending) return;
      if (isInside(e.target)) return;
      closeDiscard();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeDiscard();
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
  }, [inlinePreview, isOpen, anchorRef, computePosition, closeDiscard]);

  if (!isOpen) {
    return null;
  }

  const handleSelectColor = (nextColor: StickyNoteColorKey) => {
    setDraftColor(nextColor);
    if (hasExistingNote && !isReadOnly && nextColor !== savedColor) {
      if (nextColor === DEFAULT_STICKY_NOTE_COLOR) {
        onSave?.(normalizedSaved);
      } else {
        onSave?.(normalizedSaved, nextColor);
      }
    }
  };

  const handleSubmit = () => {
    const finalText = composerRef.current?.flushAndStop() ?? displayedDraft;
    const normalizedFinal = normalizeEntityNoteText(finalText) || '';
    const finalColorDirty = hasExistingNote && draftColor !== savedColor;
    const canSubmitFinal =
      (normalizedFinal !== normalizedSaved || finalColorDirty) &&
      (hasExistingNote || normalizedFinal.length > 0);
    if (!canSubmitFinal) return;
    setDraft(normalizedFinal);
    setDisplayedDraft(normalizedFinal);
    if (normalizedFinal.length === 0) {
      onSave?.(null);
    } else if (draftColor === DEFAULT_STICKY_NOTE_COLOR) {
      onSave?.(normalizedFinal);
    } else {
      onSave?.(normalizedFinal, draftColor);
    }
    onCloseRef.current();
  };

  const handleRemove = () => {
    composerRef.current?.stopDiscard();
    onSave?.(null);
    onCloseRef.current();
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
      className="w-[300px] sm:w-[320px] max-w-[calc(100vw-24px)] rounded-2xl border border-zinc-700/80 bg-zinc-950/95 backdrop-blur-md shadow-2xl shadow-black/80 p-3 antialiased print:hidden"
    >
      {isReadOnly ? (
        <>
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-[10px] font-mono uppercase tracking-widest text-zinc-400">
              Note
            </span>
            <button
              type="button"
              data-testid="sticky-note-close-btn"
              aria-label="Close note"
              onClick={(e) => {
                e.stopPropagation();
                onCloseRef.current();
              }}
              className="w-6 h-6 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined !text-[16px] leading-none">close</span>
            </button>
          </div>
          <p
            data-testid="sticky-note-readonly-text"
            className="text-sm text-zinc-200 leading-relaxed whitespace-pre-line break-words"
          >
            {normalizedSaved}
          </p>
          {(onRequestSaveClone || inlinePreview) && (
            <div className="mt-2.5 pt-2 border-t border-zinc-800/80 flex items-center justify-end">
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
                  if (!inlinePreview) onCloseRef.current();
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
        <PersonalNoteComposer
          ref={composerRef}
          variant="compact"
          label="Note"
          headerBadge={
            <span
              data-testid="sticky-note-paper-indicator"
              aria-hidden="true"
              style={{ backgroundColor: resolveStickyNoteColor(draftColor).paperHex }}
              className="w-2 h-2 rounded-[2px] shrink-0 ring-1 ring-white/15"
            />
          }
          maxLength={INPUT_LIMITS.ENTITY_NOTE}
          placeholder="Jot a quick sleeve note or why you pinned this..."
          value={draft}
          onChange={setDraft}
          onDisplayedValueChange={setDisplayedDraft}
          onListeningChange={setIsListening}
          autoFocus={!inlinePreview}
          textareaTestId="sticky-note-textarea"
          counterTestId="sticky-note-char-count"
          clearAriaLabel="Clear note"
          onRemove={hasExistingNote ? handleRemove : undefined}
          removeAriaLabel="Remove note"
          removeTestId="sticky-note-remove-btn"
          middleSlot={
            <div
              data-testid="sticky-note-color-picker"
              role="radiogroup"
              aria-label="Note paper color"
              className="flex items-center gap-2 py-0.5"
            >
              {STICKY_NOTE_COLOR_LIST.map((swatch) => {
                const isSelected = draftColor === swatch.key;
                return (
                  <button
                    key={swatch.key}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    data-testid={`sticky-note-swatch-${swatch.key}`}
                    aria-label={`Set note color to ${swatch.label}`}
                    title={swatch.label}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSelectColor(swatch.key);
                    }}
                    style={{ backgroundColor: swatch.paperHex }}
                    className={`w-5 h-5 rounded-full shrink-0 flex items-center justify-center relative cursor-pointer transition-transform hover:scale-110 active:scale-95 before:absolute before:inset-[-4px] before:content-[''] ${
                      isSelected
                        ? 'ring-2 ring-white ring-offset-1 ring-offset-zinc-950 scale-105'
                        : 'opacity-90 hover:opacity-100'
                    }`}
                  >
                    {isSelected && (
                      <span
                        className="material-symbols-outlined !text-[12px] font-bold leading-none"
                        style={{ color: swatch.inkHex }}
                      >
                        check
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          }
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              e.preventDefault();
              handleSubmit();
            }
          }}
          footerRight={
            <>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                data-testid="sticky-note-cancel-btn"
                onClick={closeDiscard}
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
            </>
          }
        />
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
