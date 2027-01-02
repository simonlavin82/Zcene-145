import React, { useCallback, useEffect, useImperativeHandle, useRef } from 'react';
import { Trash2 } from 'lucide-react';
import { useContinuousDictation, combineDictationText } from '../../hooks/useContinuousDictation';
import { INPUT_LIMITS } from '../../shared/inputLimits';
import { SurfaceBorderTokens } from './surfaceTokens';

export interface PersonalNoteComposerHandle {
  /** Stops active dictation, combines any pending interim transcript, and returns the final text. */
  flushAndStop: () => string;
  /** Stops active dictation and discards any pending interim transcript. */
  stopDiscard: () => void;
  /** Focuses the underlying textarea. */
  focus: () => void;
}

export interface PersonalNoteComposerProps {
  value: string;
  onChange: (nextValue: string) => void;
  onDisplayedValueChange?: (displayedValue: string) => void;
  onListeningChange?: (isListening: boolean) => void;
  maxLength?: number;
  label?: string;
  headerBadge?: React.ReactNode;
  showHeader?: boolean;
  placeholder?: string;
  autoFocus?: boolean;
  disabled?: boolean;
  variant?: 'default' | 'compact' | 'editorial';
  textareaSizeClass?: string;
  middleSlot?: React.ReactNode;
  onKeyDown?: React.KeyboardEventHandler<HTMLTextAreaElement>;
  textareaTestId?: string;
  counterTestId?: string;
  clearAriaLabel?: string;
  onRemove?: () => void;
  removeAriaLabel?: string;
  removeTestId?: string;
  footerRight?: React.ReactNode;
  className?: string;
}

/**
 * Governed Personal Note composer shared by Zine Edit (inline) and
 * CurationPersonalNoteModal (post-Confirm & Generate).
 * Encapsulates the auto-growing 4-row textarea, character counter,
 * inline clear button, and continuous voice dictation controls.
 */
export const PersonalNoteComposer = React.forwardRef<
  PersonalNoteComposerHandle,
  PersonalNoteComposerProps
>(
  (
    {
      value,
      onChange,
      onDisplayedValueChange,
      onListeningChange,
      maxLength = INPUT_LIMITS.ZINE_INTRO,
      label = 'Personal Note',
      headerBadge,
      showHeader = true,
      placeholder = 'A memory, a gig, or a quick intro for your Zine...',
      autoFocus = false,
      disabled = false,
      variant = 'default',
      textareaSizeClass = 'text-base sm:text-sm',
      middleSlot,
      onKeyDown,
      textareaTestId,
      counterTestId,
      clearAriaLabel = 'Clear note',
      onRemove,
      removeAriaLabel = 'Remove note',
      removeTestId,
      footerRight,
      className = '',
    },
    ref
  ) => {
    const isCompact = variant === 'compact';
    const isEditorial = variant === 'editorial';
    const textareaRef = useRef<HTMLTextAreaElement | null>(null);
    const valueRef = useRef(value);
    valueRef.current = value;

    const onChangeRef = useRef(onChange);
    onChangeRef.current = onChange;
    const onDisplayedValueChangeRef = useRef(onDisplayedValueChange);
    onDisplayedValueChangeRef.current = onDisplayedValueChange;
    const onListeningChangeRef = useRef(onListeningChange);
    onListeningChangeRef.current = onListeningChange;

    const handleFinalTranscript = useCallback(
      (chunk: string) => {
        const next = combineDictationText(valueRef.current, chunk, maxLength);
        valueRef.current = next;
        onChangeRef.current(next);
      },
      [maxLength]
    );

    const noteDictation = useContinuousDictation({
      onFinalTranscript: handleFinalTranscript,
    });

    const displayedValue = combineDictationText(
      value,
      noteDictation.interimTranscript,
      maxLength
    );

    useEffect(() => {
      onDisplayedValueChangeRef.current?.(displayedValue);
    }, [displayedValue]);

    useEffect(() => {
      onListeningChangeRef.current?.(noteDictation.isListening);
    }, [noteDictation.isListening]);

    useEffect(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.style.height = 'auto';
      const minH = isEditorial ? 42 : isCompact ? 96 : 112;
      const maxH = isEditorial ? 260 : isCompact ? 184 : 280;
      const nextHeight = Math.min(maxH, Math.max(minH, el.scrollHeight));
      el.style.height = `${nextHeight}px`;
    }, [displayedValue, isCompact, isEditorial]);

    useImperativeHandle(
      ref,
      () => ({
        flushAndStop: () => {
          const flushed = noteDictation.stop({ flushInterim: false });
          const next = combineDictationText(valueRef.current, flushed, maxLength);
          valueRef.current = next;
          return next;
        },
        stopDiscard: () => {
          noteDictation.stop({ flushInterim: false });
        },
        focus: () => {
          textareaRef.current?.focus();
        },
      }),
      [noteDictation.stop, maxLength]
    );

    const handleClear = () => {
      noteDictation.stop({ flushInterim: false });
      valueRef.current = '';
      onChangeRef.current('');
    };

    const showFooterRow =
      Boolean(footerRight) ||
      Boolean(onRemove && !disabled) ||
      noteDictation.isListening ||
      (isEditorial && !disabled && (noteDictation.isSupported || Boolean(displayedValue)));

    return (
      <div className={`${isCompact || isEditorial ? 'space-y-2.5' : 'space-y-3'}${className ? ` ${className}` : ''}`}>
        {showHeader && (
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-widest text-zinc-400">
              <span>{label}</span>
              {headerBadge}
            </span>
            <span
              data-testid={counterTestId}
              className="text-[10px] font-mono text-zinc-500 tabular-nums"
            >
              {displayedValue.length}/{maxLength}
            </span>
          </div>
        )}
        <div className="relative">
          <textarea
            ref={textareaRef}
            autoFocus={autoFocus}
            disabled={disabled}
            rows={isEditorial ? 1 : isCompact ? 3 : 4}
            maxLength={maxLength}
            data-testid={textareaTestId}
            placeholder={placeholder}
            value={displayedValue}
            onKeyDown={onKeyDown}
            onChange={(e) => {
              if (noteDictation.interimTranscript) {
                noteDictation.clearInterim();
              }
              const next = e.target.value.slice(0, maxLength);
              valueRef.current = next;
              onChangeRef.current(next);
            }}
            className={
              isEditorial
                ? `block w-full bg-transparent focus:bg-zinc-950/50 border-0 border-b-[3px] border-primary rounded-t-lg rounded-b-none px-2 -mx-2 pt-1 pb-2.5 text-white ${textareaSizeClass} leading-relaxed placeholder:text-zinc-500 transition-colors focus:outline-none resize-none overflow-hidden disabled:opacity-50`
                : `block w-full rounded-xl ${SurfaceBorderTokens.recessedInput} text-white ${textareaSizeClass} leading-relaxed placeholder:text-zinc-500 transition-colors disabled:opacity-50 ${
                    isCompact
                      ? 'min-h-[96px] pt-2.5 pb-12 pl-3 pr-10 resize-none'
                      : 'min-h-[112px] pt-3 pb-12 pl-3.5 pr-11 resize-y'
                  }`
            }
          />
          {!isEditorial && displayedValue && !disabled && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.stopPropagation();
                handleClear();
              }}
              className="absolute right-2.5 top-2.5 w-7 h-7 flex items-center justify-center rounded-lg text-zinc-400 hover:text-white transition-colors cursor-pointer"
              title={clearAriaLabel}
              aria-label={clearAriaLabel}
            >
              <span className="material-symbols-outlined !text-[18px]">close</span>
            </button>
          )}
          {!isEditorial && noteDictation.isSupported && !disabled && (
            <div className="absolute right-2.5 bottom-2.5 flex items-center gap-1">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  noteDictation.toggle();
                }}
                className={`w-8 h-8 flex items-center justify-center rounded-xl transition-all cursor-pointer ${
                  noteDictation.isListening
                    ? 'bg-red-500/15 border border-red-500/50 text-red-400 hover:bg-red-500/25'
                    : 'text-zinc-400 hover:text-white hover:bg-zinc-800/80'
                }`}
                title={noteDictation.isListening ? 'Stop voice input' : 'Voice input'}
                aria-label={noteDictation.isListening ? 'Stop dictation' : 'Start dictation'}
              >
                {noteDictation.isListening ? (
                  <span
                    className="material-symbols-outlined !text-[18px]"
                    style={{ fontVariationSettings: "'FILL' 1" }}
                  >
                    stop
                  </span>
                ) : (
                  <span className="material-symbols-outlined !text-[20px]">mic</span>
                )}
              </button>
            </div>
          )}
        </div>
        {middleSlot}
        {showFooterRow && (
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-2">
            <div className="min-h-[32px] flex items-center gap-1">
              {noteDictation.isListening ? (
                <span className="text-[10px] text-red-400 font-mono tracking-wider flex items-center gap-1.5 mr-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                  Listening...
                </span>
              ) : onRemove && !disabled ? (
                <button
                  type="button"
                  data-testid={removeTestId}
                  onClick={(e) => {
                    e.stopPropagation();
                    noteDictation.stop({ flushInterim: false });
                    onRemove();
                  }}
                  className="w-8 h-8 flex items-center justify-center rounded-xl text-zinc-500 hover:text-red-400 hover:bg-zinc-800/80 transition-colors cursor-pointer"
                  title={removeAriaLabel}
                  aria-label={removeAriaLabel}
                >
                  <Trash2 className="w-[16px] h-[16px]" strokeWidth={1.9} />
                </button>
              ) : null}
              {isEditorial && noteDictation.isSupported && !disabled && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    noteDictation.toggle();
                  }}
                  className={`w-8 h-8 flex items-center justify-center rounded-xl transition-all cursor-pointer ${
                    noteDictation.isListening
                      ? 'bg-red-500/15 border border-red-500/50 text-red-400 hover:bg-red-500/25'
                      : 'text-zinc-400 hover:text-white hover:bg-zinc-800/80'
                  }`}
                  title={noteDictation.isListening ? 'Stop voice input' : 'Voice input'}
                  aria-label={noteDictation.isListening ? 'Stop dictation' : 'Start dictation'}
                >
                  {noteDictation.isListening ? (
                    <span
                      className="material-symbols-outlined !text-[18px]"
                      style={{ fontVariationSettings: "'FILL' 1" }}
                    >
                      stop
                    </span>
                  ) : (
                    <span className="material-symbols-outlined !text-[20px]">mic</span>
                  )}
                </button>
              )}
              {isEditorial && displayedValue && !disabled && (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleClear();
                  }}
                  className="w-8 h-8 flex items-center justify-center rounded-xl text-zinc-400 hover:text-white hover:bg-zinc-800/80 transition-colors cursor-pointer"
                  title={clearAriaLabel}
                  aria-label={clearAriaLabel}
                >
                  <span className="material-symbols-outlined !text-[18px]">close</span>
                </button>
              )}
            </div>
            {footerRight && <div className="flex items-center gap-2 ml-auto">{footerRight}</div>}
          </div>
        )}
      </div>
    );
  }
);
PersonalNoteComposer.displayName = 'PersonalNoteComposer';
