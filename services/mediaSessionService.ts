/**
 * Guarded Web Media Session API integration for OS lock-screen controls,
 * Bluetooth headsets, and Control Center metadata across Android, iOS, and desktop.
 */
import { isDisallowedArtistImageHost } from './cacheQualification';

export const MEDIA_SESSION_FALLBACK_ARTWORK_PATH = '/zcene-media-artwork-1024.png' as const;
export const DEFAULT_MEDIA_SESSION_SEEK_OFFSET_SECONDS = 15;

export const MEDIA_SESSION_ACTIONS: readonly MediaSessionAction[] = [
  'play',
  'pause',
  'stop',
  'previoustrack',
  'nexttrack',
  'seekto',
  'seekbackward',
  'seekforward',
];

export interface MediaSessionMetadataParams {
  title: string;
  artist: string;
  album?: string | null;
  artworkUrl?: string | null;
}

export interface MediaSessionPositionStateParams {
  duration: number;
  position: number;
  playbackRate?: number;
  isLoading?: boolean;
}

export interface MediaSessionActionHandlersParams {
  mode: 'preview' | 'narration';
  hasNext: boolean;
  onPlay: () => void;
  onPause: () => void;
  onStop: () => void;
  onSeekTo: (seekTime: number) => void;
  onSeekBy?: (deltaSeconds: number) => void;
  onNextTrack?: () => void;
  onPreviousTrack?: () => void;
}

export function getMediaSession(): MediaSession | null {
  if (typeof navigator === 'undefined') return null;
  if (!('mediaSession' in navigator) || !navigator.mediaSession) return null;
  return navigator.mediaSession;
}

export function resolveAbsoluteMediaArtworkUrl(
  relativePath: string = MEDIA_SESSION_FALLBACK_ARTWORK_PATH
): string {
  if (
    typeof window !== 'undefined' &&
    window.location?.origin &&
    /^https?:\/\//i.test(window.location.origin)
  ) {
    try {
      return new URL(relativePath, window.location.origin).href;
    } catch {
      return relativePath;
    }
  }
  return relativePath;
}

export function upgradeMediaSessionArtworkUrl(rawUrl?: string | null): MediaImage | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed === 'not-found') return null;
  if (!trimmed.startsWith('https://')) return null;
  if (isDisallowedArtistImageHost(trimmed)) return null;

  try {
    const parsed = new URL(trimmed);
    const hostname = parsed.hostname.toLowerCase();
    if (hostname.endsWith('mzstatic.com') && /\d+x\d+bb/i.test(trimmed)) {
      const upgraded = trimmed.replace(/\d+x\d+bb/i, '600x600bb');
      return {
        src: upgraded,
        sizes: '600x600',
        type: 'image/jpeg',
      };
    }
    return { src: trimmed };
  } catch {
    return null;
  }
}

/**
 * Returns a single-entry MediaImage array so Chromium does not prefer the
 * declared 1024x1024 fallback over a valid external cover image before fetching.
 */
export function buildMediaSessionArtwork(artworkUrl?: string | null): MediaImage[] {
  const verified = upgradeMediaSessionArtworkUrl(artworkUrl);
  if (verified) {
    return [verified];
  }
  return [
    {
      src: resolveAbsoluteMediaArtworkUrl(MEDIA_SESSION_FALLBACK_ARTWORK_PATH),
      sizes: '1024x1024',
      type: 'image/png',
    },
  ];
}

export function updateMediaSessionMetadata(params: MediaSessionMetadataParams): void {
  const ms = getMediaSession();
  if (!ms || typeof MediaMetadata !== 'function') return;

  try {
    ms.metadata = new MediaMetadata({
      title: params.title,
      artist: params.artist,
      album: params.album || 'Zcene',
      artwork: buildMediaSessionArtwork(params.artworkUrl),
    });
  } catch {
    // Ignore unsupported environments or transient MediaMetadata errors
  }
}

export function updateMediaSessionPlaybackState(state: MediaSessionPlaybackState): void {
  const ms = getMediaSession();
  if (!ms) return;

  try {
    ms.playbackState = state;
  } catch {
    // Ignore unsupported environments
  }
}

export function updateMediaSessionPositionState(params: MediaSessionPositionStateParams): void {
  const ms = getMediaSession();
  if (!ms || typeof ms.setPositionState !== 'function' || params.isLoading) return;
  if (!Number.isFinite(params.duration) || params.duration <= 0) return;

  const safePosition = Math.min(
    params.duration,
    Math.max(0, Number.isFinite(params.position) ? params.position : 0)
  );
  const safeRate =
    typeof params.playbackRate === 'number' &&
    Number.isFinite(params.playbackRate) &&
    params.playbackRate > 0
      ? params.playbackRate
      : 1;

  try {
    ms.setPositionState({
      duration: params.duration,
      playbackRate: safeRate,
      position: safePosition,
    });
  } catch {
    // Older Safari/WebKit may throw on transient position state updates
  }
}

export function syncMediaSessionActionHandlers(params: MediaSessionActionHandlersParams): void {
  const ms = getMediaSession();
  if (!ms || typeof ms.setActionHandler !== 'function') return;

  const safeSet = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
    try {
      ms.setActionHandler(action, handler);
    } catch {
      // Ignore action types unsupported by the current browser
    }
  };

  safeSet('play', () => params.onPlay());
  safeSet('pause', () => params.onPause());
  safeSet('stop', () => params.onStop());
  safeSet('seekto', (details) => {
    if (typeof details?.seekTime === 'number' && Number.isFinite(details.seekTime)) {
      params.onSeekTo(details.seekTime);
    }
  });
  safeSet(
    'nexttrack',
    params.hasNext && params.onNextTrack ? () => params.onNextTrack!() : null
  );

  if (params.mode === 'narration') {
    safeSet('seekbackward', (details) => {
      const offset =
        typeof details?.seekOffset === 'number' &&
        Number.isFinite(details.seekOffset) &&
        details.seekOffset > 0
          ? details.seekOffset
          : DEFAULT_MEDIA_SESSION_SEEK_OFFSET_SECONDS;
      params.onSeekBy?.(-offset);
    });
    safeSet('seekforward', (details) => {
      const offset =
        typeof details?.seekOffset === 'number' &&
        Number.isFinite(details.seekOffset) &&
        details.seekOffset > 0
          ? details.seekOffset
          : DEFAULT_MEDIA_SESSION_SEEK_OFFSET_SECONDS;
      params.onSeekBy?.(offset);
    });
    safeSet(
      'previoustrack',
      params.onPreviousTrack ? () => params.onPreviousTrack!() : null
    );
  } else {
    safeSet('seekbackward', null);
    safeSet('seekforward', null);
    safeSet('previoustrack', null);
  }
}

export function clearMediaSession(): void {
  const ms = getMediaSession();
  if (!ms) return;

  try {
    ms.playbackState = 'none';
    ms.metadata = null;
  } catch {
    // Ignore unsupported environments
  }

  if (typeof ms.setPositionState === 'function') {
    try {
      ms.setPositionState();
    } catch {
      // Ignore browsers that reject empty setPositionState reset
    }
  }

  if (typeof ms.setActionHandler === 'function') {
    for (const action of MEDIA_SESSION_ACTIONS) {
      try {
        ms.setActionHandler(action, null);
      } catch {
        // Ignore action types unsupported by the current browser
      }
    }
  }
}
