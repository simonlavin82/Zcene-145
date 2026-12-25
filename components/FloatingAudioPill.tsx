import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { audioController, UnifiedGlobalAudioState } from './AudioPreviewPlayer';
import { Spinner } from './Icons';

export interface FloatingAudioPillProps {
  isSmallScreen: boolean;
  isMobileWorkspace: boolean;
  isMobileZineOpen: boolean;
}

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

  if (!state.isVisible) {
    return null;
  }

  const isNarration = state.mode === 'narration';
  const showNextChapter = isNarration && state.chapterCount > 1;
  const progressPct =
    state.duration > 0 ? Math.min(100, Math.max(0, (state.currentTime / state.duration) * 100)) : 0;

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

        {/* Center: Governed typography (text-xs primary, text-[10px] secondary) + 2px #F6E468 progress hairline */}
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
            data-testid="floating-audio-progress-track"
            className="h-[2px] w-full rounded-full bg-zinc-800 overflow-hidden"
          >
            <div
              data-testid="floating-audio-progress-fill"
              className={`h-full bg-primary transition-[width] duration-150 ease-linear ${
                state.isLoading ? 'w-2/5 animate-pulse' : ''
              }`}
              style={state.isLoading ? undefined : { width: `${progressPct}%` }}
            />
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
                ? 'Preparing audio narration'
                : state.isPlaying
                  ? 'Pause audio'
                  : 'Play audio'
            }
            title={
              state.isLoading
                ? 'Preparing audio...'
                : state.isPlaying
                  ? 'Pause'
                  : 'Play'
            }
            className="w-8 h-8 rounded-lg relative before:absolute before:inset-[-4px] before:content-[''] flex items-center justify-center text-zinc-300 hover:text-white hover:bg-zinc-800 active:scale-95 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-wait"
          >
            {state.isLoading ? (
              <Spinner className="w-3.5 h-3.5 text-primary" />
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
