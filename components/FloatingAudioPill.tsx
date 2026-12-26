import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { audioController, UnifiedGlobalAudioState } from './AudioPreviewPlayer';
import { Spinner } from './Icons';

export interface FloatingAudioPillProps {
  isSmallScreen: boolean;
  isMobileWorkspace: boolean;
  isMobileZineOpen: boolean;
}

const formatSecondsCompact = (seconds: number): string => {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
};

/**
 * Unified Floating Audio Pill bound to the singleton GlobalAudioController.
 * Invisible at rest. Appears whenever a 30s iTunes preview or Zine narration
 * chapter is loading, playing, or paused, and persists across routes.
 *
 * Concentric geometry: rounded-2xl (16px) outer shell with p-2 (8px) padding
 * wrapping rounded-lg (8px) inner artwork and controls (16px = 8px + 8px).
 */
export const FloatingAudioPill: React.FC<FloatingAudioPillProps> = ({
  isSmallScreen,
  isMobileWorkspace,
  isMobileZineOpen,
}) => {
  const [state, setState] = useState<UnifiedGlobalAudioState>(() => audioController.getUnifiedState());
  const [scrubRatio, setScrubRatio] = useState<number | null>(null);
  const isDraggingRef = useRef(false);
  const sliderRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return audioController.subscribeUnified(setState);
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const offset = state.isVisible && isMobileWorkspace ? '64px' : '0px';
    document.documentElement.style.setProperty('--zcene-audio-pill-offset', offset);
    return () => {
      document.documentElement.style.setProperty('--zcene-audio-pill-offset', '0px');
    };
  }, [state.isVisible, isMobileWorkspace]);

  // Cancel any in-progress drag if audio stops or starts loading
  useEffect(() => {
    if (!state.isVisible || state.isLoading) {
      isDraggingRef.current = false;
      setScrubRatio(null);
    }
  }, [state.isVisible, state.isLoading]);

  if (!state.isVisible) {
    return null;
  }

  const isNarration = state.mode === 'narration';
  const showNextChapter = isNarration && state.chapterCount > 1;
  const showNextPreview = !isNarration && state.hasNextPreviewArtist;
  const canSeek = !state.isLoading && Number.isFinite(state.duration) && state.duration > 0;

  const progressPct =
    !state.isLoading && state.duration > 0
      ? Math.min(100, Math.max(0, (state.currentTime / state.duration) * 100))
      : 0;
  const displayedPct = state.isLoading
    ? 0
    : scrubRatio !== null
      ? Math.min(100, Math.max(0, scrubRatio * 100))
      : progressPct;
  const displayedTime = state.isLoading
    ? 0
    : scrubRatio !== null && canSeek
      ? scrubRatio * state.duration
      : state.currentTime;

  const computeRatioFromClientX = (clientX: number): number => {
    const rect = sliderRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) {
      return scrubRatio ?? 0;
    }
    return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!canSeek) return;
    e.preventDefault();
    isDraggingRef.current = true;
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {}
    setScrubRatio(computeRatioFromClientX(e.clientX));
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current || !canSeek) return;
    setScrubRatio(computeRatioFromClientX(e.clientX));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return;
    isDraggingRef.current = false;
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture?.(e.pointerId);
      }
    } catch {}
    const rect = sliderRef.current?.getBoundingClientRect();
    const finalRatio =
      rect && rect.width > 0
        ? Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width))
        : (scrubRatio ?? 0);
    setScrubRatio(null);
    if (canSeek) {
      audioController.seek(finalRatio * state.duration);
    }
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return;
    isDraggingRef.current = false;
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture?.(e.pointerId);
      }
    } catch {}
    setScrubRatio(null);
  };

  const handleSeekKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!canSeek) return;
    const step = isNarration ? 5 : 2;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      audioController.seek(state.currentTime + step);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      audioController.seek(state.currentTime - step);
    } else if (e.key === 'Home') {
      e.preventDefault();
      audioController.seek(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      audioController.seek(state.duration);
    }
  };

  const mobileBottomClass = isMobileZineOpen
    ? 'bottom-[calc(5.25rem+env(safe-area-inset-bottom))]'
    : isMobileWorkspace
      ? 'bottom-[calc(4.5rem+env(safe-area-inset-bottom))]'
      : 'bottom-[calc(1rem+env(safe-area-inset-bottom))]';

  const positionClass = isSmallScreen
    ? `fixed left-1/2 -translate-x-1/2 w-[calc(100%-2rem)] max-w-sm ${mobileBottomClass}`
    : 'fixed md:bottom-6 md:left-1/2 md:-translate-x-1/2 md:w-fit md:min-w-[280px] md:max-w-[380px] bottom-[calc(1rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 w-[calc(100%-2rem)] max-w-sm';

  const pillNode = (
    <div
      data-testid="floating-audio-pill"
      data-audio-mode={state.mode}
      role="region"
      aria-label={isNarration ? 'Zine audio narration player' : 'Audio preview player'}
      className={`${positionClass} z-[1060] print:hidden pointer-events-auto transition-[bottom,opacity,transform] duration-200`}
    >
      <div className="rounded-2xl p-2 bg-zinc-950/95 backdrop-blur-md border border-zinc-700/90 shadow-[0_12px_32px_rgba(0,0,0,0.75),0_2px_10px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.06)] flex items-center gap-2.5 overflow-hidden">
        {/* Left Visual: 32x32 album sleeve (preview) or Brand Yellow audio badge (narration) */}
        {isNarration ? (
          <div
            data-testid="floating-audio-narration-icon"
            className="w-8 h-8 rounded-lg shrink-0 bg-primary/15 border border-primary/40 text-primary flex items-center justify-center"
          >
            <span className="material-symbols-outlined !text-[18px] leading-none">
              {state.isPlaying ? 'graphic_eq' : 'headphones'}
            </span>
          </div>
        ) : state.artworkUrl ? (
          <div className="relative w-8 h-8 rounded-lg shrink-0 overflow-hidden bg-zinc-900">
            <img
              data-testid="floating-audio-artwork"
              src={state.artworkUrl}
              alt={state.primaryLabel}
              className="w-full h-full object-cover block scale-[1.05]"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-inset ring-white/12"
            />
          </div>
        ) : (
          <div className="w-8 h-8 rounded-lg shrink-0 bg-zinc-900 border border-zinc-700/80 text-zinc-400 flex items-center justify-center">
            <span className="material-symbols-outlined !text-[18px] leading-none">music_note</span>
          </div>
        )}

        {/* Center: Governed typography (text-xs primary, text-[10px] secondary) + interactive 2px #F6E468 progress hairline */}
        <div className="flex-1 min-w-0 flex flex-col justify-center gap-1">
          <div className="flex flex-col min-w-0 leading-tight">
            <span
              data-testid="floating-audio-primary-label"
              className="text-xs font-medium text-white truncate leading-tight"
            >
              {state.primaryLabel}
            </span>
            <span
              data-testid="floating-audio-secondary-label"
              className="text-[10px] text-zinc-400 truncate leading-tight mt-0.5"
            >
              {state.secondaryLabel}
            </span>
          </div>
          <div
            ref={sliderRef}
            data-testid="floating-audio-progress-slider"
            role="slider"
            tabIndex={canSeek ? 0 : -1}
            aria-label="Seek audio position"
            aria-valuemin={0}
            aria-valuemax={Math.max(0, Math.round(state.duration))}
            aria-valuenow={Math.max(0, Math.round(displayedTime))}
            aria-valuetext={`${formatSecondsCompact(displayedTime)} of ${formatSecondsCompact(state.duration)}`}
            aria-disabled={!canSeek ? true : undefined}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerCancel}
            onKeyDown={handleSeekKeyDown}
            className={`group/seek relative w-full h-[2px] flex items-center rounded-full touch-none select-none focus:outline-none focus-visible:ring-1 focus-visible:ring-primary/70 ${
              canSeek ? "cursor-pointer before:absolute before:inset-x-0 before:-inset-y-2.5 before:content-['']" : 'cursor-default'
            }`}
          >
            <div
              data-testid="floating-audio-progress-track"
              className={`w-full rounded-full bg-zinc-800 overflow-hidden transition-[height] duration-150 ${
                scrubRatio !== null
                  ? 'h-[3px]'
                  : canSeek
                    ? 'h-[2px] group-hover/seek:h-[3px]'
                    : 'h-[2px]'
              }`}
            >
              <div
                data-testid="floating-audio-progress-fill"
                className={`h-full bg-primary ${
                  state.isLoading || scrubRatio !== null
                    ? ''
                    : 'transition-[width] duration-150 ease-linear'
                }`}
                style={{ width: `${displayedPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* Right Controls: w-8 h-8 rounded-lg with invisible 40px touch halos */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            data-testid="floating-audio-play-pause"
            disabled={state.isLoading}
            onClick={() => audioController.togglePlayPause()}
            aria-label={
              state.isLoading
                ? (isNarration ? 'Preparing audio narration' : 'Finding next preview')
                : state.isPlaying
                  ? 'Pause audio'
                  : 'Play audio'
            }
            title={
              state.isLoading
                ? (isNarration ? 'Preparing audio...' : 'Finding next preview...')
                : state.isPlaying
                  ? 'Pause'
                  : 'Play'
            }
            className="w-8 h-8 rounded-lg relative before:absolute before:inset-[-4px] before:content-[''] flex items-center justify-center text-zinc-300 hover:text-white hover:bg-zinc-800 active:scale-95 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-wait"
          >
            {state.isLoading ? (
              <Spinner size="sm" tone="primary" />
            ) : (
              <span className="material-symbols-outlined !text-[18px] leading-none">
                {state.isPlaying ? 'pause' : 'play_arrow'}
              </span>
            )}
          </button>

          {showNextChapter && (
            <button
              type="button"
              data-testid="floating-audio-next-chapter"
              disabled={!state.hasNextChapter || state.isLoading}
              onClick={() => audioController.nextChapter()}
              aria-label="Next chapter"
              title={state.hasNextChapter ? 'Next chapter' : 'Final chapter'}
              className="w-8 h-8 rounded-lg relative before:absolute before:inset-[-4px] before:content-[''] flex items-center justify-center text-zinc-300 hover:text-white hover:bg-zinc-800 active:scale-95 transition-colors cursor-pointer disabled:opacity-30 disabled:pointer-events-none"
            >
              <span className="material-symbols-outlined !text-[18px] leading-none">skip_next</span>
            </button>
          )}

          {showNextPreview && (
            <button
              type="button"
              data-testid="floating-audio-next-artist"
              disabled={state.isLoading}
              onClick={() => audioController.nextPreviewArtist()}
              aria-label="Next artist preview"
              title="Next artist preview"
              className="w-8 h-8 rounded-lg relative before:absolute before:inset-[-4px] before:content-[''] flex items-center justify-center text-zinc-300 hover:text-white hover:bg-zinc-800 active:scale-95 transition-colors cursor-pointer disabled:opacity-30 disabled:pointer-events-none"
            >
              <span className="material-symbols-outlined !text-[18px] leading-none">skip_next</span>
            </button>
          )}

          <button
            type="button"
            data-testid="floating-audio-dismiss"
            onClick={() => audioController.dismiss()}
            aria-label="Stop and close audio player"
            title="Stop and close"
            className="w-8 h-8 rounded-lg relative before:absolute before:inset-[-4px] before:content-[''] flex items-center justify-center text-zinc-400 hover:text-white hover:bg-zinc-800 active:scale-95 transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined !text-[18px] leading-none">close</span>
          </button>
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(pillNode, document.body);
  }
  return pillNode;
};
