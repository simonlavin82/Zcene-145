/**
 * Architecture V40: Instant 30-Second iTunes Audio Preview Player Component
 * Zero-token, on-demand client streaming overlaid on artist artwork in Deep Cuts and Magazine View.
 */
import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
  resolveArtistAudioPreview,
  resolveAlbumAudioPreview,
  getCachedArtistAudioPreview,
  getCachedAlbumAudioPreview,
  isAlbumPreviewConfirmedUnavailable,
  isHeroPreviewConfirmedUnavailable,
  subscribePreviewCacheUpdates,
  AudioPreviewResult,
} from '../services/itunesPreviewService';
import { resolveZineChapterAudio } from '../services/zineAudioService';
import {
  clearMediaSession,
  syncMediaSessionActionHandlers,
  updateMediaSessionMetadata,
  updateMediaSessionPlaybackState,
  updateMediaSessionPositionState,
} from '../services/mediaSessionService';
import { extractTrailingCountryIso } from '../shared/isoCountries';
import { stripSceneNamespace } from '../shared/multiSceneUtils';

export function normalizeHeroAudioTrackId(nodeId: string): string {
  return stripSceneNamespace(String(nodeId || '')).trim().toLowerCase();
}

export function isMatchingHeroTrackId(activeTrackId: string | null, nodeId: string): boolean {
  if (!activeTrackId || activeTrackId.includes('::album::')) return false;
  if (activeTrackId === nodeId) return true;
  const activeCanon = normalizeHeroAudioTrackId(activeTrackId);
  const nodeCanon = normalizeHeroAudioTrackId(nodeId);
  return Boolean(activeCanon) && activeCanon === nodeCanon;
}

export function extractCanonicalArtistFromTrackId(trackId: string | null): string {
  if (!trackId) return '';
  const base = trackId.includes('::album::') ? trackId.split('::album::')[0] : trackId;
  return normalizeHeroAudioTrackId(base);
}

export interface AlbumPlaybackMatchParams {
  trackId: string;
  nodeId: string;
  itunesCollectionId?: number | null;
  localPreviewUrl?: string | null;
}

export function isMatchingAlbumPlayback(
  state: GlobalAudioPlaybackState,
  params: AlbumPlaybackMatchParams
): boolean {
  if (!state.trackId) return false;
  if (state.trackId === params.trackId) return true;
  const stateArtist = extractCanonicalArtistFromTrackId(state.trackId);
  const targetArtist = normalizeHeroAudioTrackId(params.nodeId);
  if (!stateArtist || !targetArtist || stateArtist !== targetArtist) return false;

  const stateColId = Number(state.collectionId);
  const targetColId = Number(params.itunesCollectionId);
  if (stateColId > 0 && !isNaN(stateColId) && targetColId > 0 && !isNaN(targetColId)) {
    return stateColId === targetColId;
  }
  if (state.previewUrl && params.localPreviewUrl) {
    return state.previewUrl === params.localPreviewUrl;
  }
  return false;
}

export interface HeroPlaybackMatchParams {
  nodeId: string;
  heroCollectionId?: number | null;
  localPreviewUrl?: string | null;
  localPreviewCollectionId?: number | null;
}

export function isMatchingHeroPlayback(
  state: GlobalAudioPlaybackState,
  params: HeroPlaybackMatchParams
): boolean {
  if (!state.trackId) return false;
  if (isMatchingHeroTrackId(state.trackId, params.nodeId)) return true;
  if (!state.trackId.includes('::album::')) return false;

  const stateArtist = extractCanonicalArtistFromTrackId(state.trackId);
  const targetArtist = normalizeHeroAudioTrackId(params.nodeId);
  if (!stateArtist || !targetArtist || stateArtist !== targetArtist) return false;

  const stateColId = Number(state.collectionId);
  const heroColId = Number(params.heroCollectionId);
  const localColId = Number(params.localPreviewCollectionId);
  if (heroColId > 0 && !isNaN(heroColId) && stateColId > 0 && !isNaN(stateColId)) {
    return stateColId === heroColId;
  }
  if (localColId > 0 && !isNaN(localColId) && stateColId > 0 && !isNaN(stateColId)) {
    return stateColId === localColId;
  }
  if (params.localPreviewUrl && state.previewUrl) {
    return state.previewUrl === params.localPreviewUrl;
  }
  return false;
}

export interface PreviewLoadingTarget {
  trackId: string;
  nodeId: string;
  canonicalArtistId: string;
  collectionId: number | null;
}

export function isMatchingHeroLoading(
  state: GlobalAudioPlaybackState,
  params: HeroPlaybackMatchParams
): boolean {
  const lp = state.loadingPreview;
  if (!lp) return false;
  if (isMatchingHeroTrackId(lp.trackId, params.nodeId)) return true;
  if (!lp.trackId.includes('::album::')) return false;

  const targetArtist = normalizeHeroAudioTrackId(params.nodeId);
  if (!lp.canonicalArtistId || !targetArtist || lp.canonicalArtistId !== targetArtist) return false;

  const lpColId = Number(lp.collectionId);
  const heroColId = Number(params.heroCollectionId);
  const localColId = Number(params.localPreviewCollectionId);
  if (heroColId > 0 && !isNaN(heroColId) && lpColId > 0 && !isNaN(lpColId)) {
    return lpColId === heroColId;
  }
  if (localColId > 0 && !isNaN(localColId) && lpColId > 0 && !isNaN(lpColId)) {
    return lpColId === localColId;
  }
  return false;
}

export function isMatchingAlbumLoading(
  state: GlobalAudioPlaybackState,
  params: AlbumPlaybackMatchParams
): boolean {
  const lp = state.loadingPreview;
  if (!lp) return false;
  if (lp.trackId === params.trackId) return true;
  const targetArtist = normalizeHeroAudioTrackId(params.nodeId);
  if (!lp.canonicalArtistId || !targetArtist || lp.canonicalArtistId !== targetArtist) return false;

  const lpColId = Number(lp.collectionId);
  const targetColId = Number(params.itunesCollectionId);
  if (lpColId > 0 && !isNaN(lpColId) && targetColId > 0 && !isNaN(targetColId)) {
    return lpColId === targetColId;
  }
  return false;
}

export interface GlobalAudioPlaybackState {
  trackId: string | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  previewUrl: string | null;
  trackName: string | null;
  collectionId: number | null;
  loadingPreview: PreviewLoadingTarget | null;
}

export interface AudioTrackMeta {
  artistName?: string;
  artworkUrl?: string | null;
  collectionId?: number | null;
  albumName?: string | null;
}

export type UnifiedAudioMode = 'idle' | 'preview' | 'narration';

export interface ZineNarrationChapterItem {
  id: string;
  sectionKey: string;
  chapterLabel: string;
  rawMarkdown: string;
  artworkUrl?: string | null;
}

export interface PausedNarrationBookmark {
  projectId: string;
  firestoreProjectId?: string | null;
  shareId?: string | null;
  zceneTitle: string;
  queue: ZineNarrationChapterItem[];
  chapterIndex: number;
  currentTime: number;
  isAuthenticated: boolean;
}

export const MAX_PREVIEW_SKIP_LOOKAHEAD = 3;

export interface PreviewDeckArtistCandidate {
  node: any;
  nodeId: string;
  canonicalTrackId: string;
  artistName: string;
  artworkUrl: string | null;
  previewUrl?: string | null;
  previewTrackName?: string | null;
  previewCollectionId?: number | null;
  itunesArtistId?: number | null;
  heroCollectionId?: number | null;
  heroAlbumName?: string | null;
  isPreRecordingClassical?: boolean;
}

export interface PreviewDeckContext {
  projectId: string;
  artists: PreviewDeckArtistCandidate[];
  onStepToArtist: (node: any) => void;
  onPreviewResolved?: (
    nodeId: string,
    resolved: {
      previewUrl: string;
      previewTrackName: string;
      itunesArtistId?: number;
      previewCollectionId?: number | null;
    }
  ) => void;
  onNoPlayableNext?: () => void;
}

export interface UnifiedGlobalAudioState {
  mode: UnifiedAudioMode;
  isVisible: boolean;
  isPlaying: boolean;
  isLoading: boolean;
  needsGestureRetry: boolean;
  trackId: string | null;
  primaryLabel: string;
  secondaryLabel: string;
  artworkUrl: string | null;
  currentTime: number;
  duration: number;
  projectId: string | null;
  chapterIndex: number;
  chapterCount: number;
  activeChapterId: string | null;
  hasNextChapter: boolean;
  hasNextPreviewArtist: boolean;
  pausedNarrationBookmark: PausedNarrationBookmark | null;
}

export interface PlayNarrationQueueParams {
  projectId: string;
  firestoreProjectId?: string | null;
  shareId?: string | null;
  zceneTitle: string;
  chapters: ZineNarrationChapterItem[];
  startIndex?: number;
  initialTime?: number;
  isAuthenticated: boolean;
  onGuestUncached?: (chapter: ZineNarrationChapterItem) => void;
  onError?: (err: unknown) => void;
}

// ─── SINGLETON GLOBAL AUDIO MANAGER ──────────────────────────────────────────
// Guarantees only ONE audio source (30s preview OR Zine narration) plays at any time across the entire application.
class GlobalAudioController {
  private static instance: GlobalAudioController;
  private audio: HTMLAudioElement | null = null;
  private mode: UnifiedAudioMode = 'idle';
  private currentTrackId: string | null = null;
  private currentPreviewUrl: string | null = null;
  private currentTrackName: string | null = null;
  private currentArtistName: string | null = null;
  private currentArtworkUrl: string | null = null;
  private currentAlbumName: string | null = null;
  private currentCollectionId: number | null = null;
  private previewIsLoading: boolean = false;
  private previewNeedsGestureRetry: boolean = false;
  private previewDeckContext: PreviewDeckContext | null = null;
  private previewSkipRequestId: number = 0;
  private previewSkipAbortController: AbortController | null = null;
  private loadingPreview: (PreviewLoadingTarget & { token: number }) | null = null;
  private loadingPreviewSeq: number = 0;

  // Narration state
  private narrationProjectId: string | null = null;
  private narrationFirestoreProjectId: string | null = null;
  private narrationShareId: string | null = null;
  private narrationZceneTitle: string = '';
  private narrationQueue: ZineNarrationChapterItem[] = [];
  private narrationChapterIndex: number = 0;
  private narrationIsAuthenticated: boolean = false;
  private narrationIsLoading: boolean = false;
  private narrationNeedsGestureRetry: boolean = false;
  private narrationCurrentUrl: string | null = null;
  private narrationOnGuestUncached?: (chapter: ZineNarrationChapterItem) => void;
  private narrationOnError?: (err: unknown) => void;
  private narrationRequestId: number = 0;
  private narrationWarmedChapterKeys = new Set<string>();
  private pausedNarrationBookmark: PausedNarrationBookmark | null = null;

  private listenerAbortController: AbortController | null = null;
  private listeners = new Set<(trackId: string | null, isPlaying: boolean, currentTime: number, duration: number) => void>();
  private unifiedListeners = new Set<(state: UnifiedGlobalAudioState) => void>();

  private constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('zcene:stop-audio', () => this.stop());
      window.addEventListener('pagehide', () => this.stop());
      window.addEventListener('beforeprint', () => this.stop());
    }
  }

  public static getInstance(): GlobalAudioController {
    if (!GlobalAudioController.instance) {
      GlobalAudioController.instance = new GlobalAudioController();
    }
    return GlobalAudioController.instance;
  }

  public subscribe(listener: (trackId: string | null, isPlaying: boolean, currentTime: number, duration: number) => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public subscribeUnified(listener: (state: UnifiedGlobalAudioState) => void) {
    this.unifiedListeners.add(listener);
    listener(this.getUnifiedState());
    return () => {
      this.unifiedListeners.delete(listener);
    };
  }

  private getEffectiveDuration(): number {
    if (this.audio && !isNaN(this.audio.duration) && this.audio.duration > 0) {
      return this.audio.duration;
    }
    return this.mode === 'narration' ? 0 : 30;
  }

  private notify() {
    const isPreview = this.mode === 'preview';
    const isPlaying = !!this.audio && !this.audio.paused && !this.audio.ended;
    const time = this.audio ? this.audio.currentTime : 0;
    const dur = this.getEffectiveDuration();

    const previewTrackId = isPreview ? this.currentTrackId : null;
    const previewPlaying = isPreview ? isPlaying : false;
    const previewTime = isPreview ? time : 0;
    const previewDur = isPreview ? (dur > 0 ? dur : 30) : 30;
    this.listeners.forEach(fn => fn(previewTrackId, previewPlaying, previewTime, previewDur));

    const unified = this.getUnifiedState();
    this.unifiedListeners.forEach(fn => fn(unified));
  }

  public getCurrentTrackId(): string | null {
    return this.mode === 'preview' ? this.currentTrackId : null;
  }

  public beginPreviewLoading(target: PreviewLoadingTarget): number {
    const token = ++this.loadingPreviewSeq;
    this.loadingPreview = { ...target, token };
    this.notify();
    return token;
  }

  public endPreviewLoading(token: number): void {
    if (this.loadingPreview?.token === token) {
      this.loadingPreview = null;
      this.notify();
    }
  }

  public getPlaybackState(): GlobalAudioPlaybackState {
    const lp: PreviewLoadingTarget | null = this.loadingPreview
      ? {
          trackId: this.loadingPreview.trackId,
          nodeId: this.loadingPreview.nodeId,
          canonicalArtistId: this.loadingPreview.canonicalArtistId,
          collectionId: this.loadingPreview.collectionId,
        }
      : null;
    if (this.mode !== 'preview') {
      return {
        trackId: null,
        isPlaying: false,
        currentTime: 0,
        duration: 30,
        previewUrl: null,
        trackName: null,
        collectionId: null,
        loadingPreview: lp,
      };
    }
    const isPlaying = !!this.audio && !this.audio.paused && !this.audio.ended;
    const currentTime = this.audio ? this.audio.currentTime : 0;
    const duration = this.audio && !isNaN(this.audio.duration) && this.audio.duration > 0 ? this.audio.duration : 30;
    return {
      trackId: this.currentTrackId,
      isPlaying,
      currentTime,
      duration,
      previewUrl: this.currentPreviewUrl,
      trackName: this.currentTrackName,
      collectionId: this.currentCollectionId,
      loadingPreview: lp,
    };
  }

  private getHasNextPreviewArtist(): boolean {
    if (this.mode !== 'preview' || !this.currentTrackId) return false;
    if (this.currentTrackId.includes('::album::')) return false;
    const deck = this.previewDeckContext;
    if (!deck || !Array.isArray(deck.artists) || deck.artists.length < 2) return false;
    const activeCanon = normalizeHeroAudioTrackId(this.currentTrackId);
    const idx = deck.artists.findIndex(
      (a) => a.canonicalTrackId === activeCanon || a.nodeId === this.currentTrackId
    );
    return idx >= 0 && idx < deck.artists.length - 1;
  }

  public getUnifiedState(): UnifiedGlobalAudioState {
    const isPlaying = !!this.audio && !this.audio.paused && !this.audio.ended;
    const currentTime = this.audio ? this.audio.currentTime : 0;
    const duration = this.getEffectiveDuration();
    const isVisible = this.mode === 'preview'
      ? Boolean(this.currentTrackId && (this.currentPreviewUrl || this.previewIsLoading))
      : this.mode === 'narration'
        ? Boolean(this.narrationQueue.length > 0 && (this.narrationIsLoading || this.narrationCurrentUrl || this.audio))
        : false;

    const activeChapter =
      this.mode === 'narration' && this.narrationQueue[this.narrationChapterIndex]
        ? this.narrationQueue[this.narrationChapterIndex]
        : null;

    const primaryLabel =
      this.mode === 'preview'
        ? (this.currentTrackName || 'Preview')
        : this.mode === 'narration'
          ? (activeChapter?.chapterLabel || 'Zine Narration')
          : '';

    const secondaryLabel =
      this.mode === 'preview'
        ? (this.previewIsLoading
            ? 'Finding next preview...'
            : this.previewNeedsGestureRetry
              ? 'Tap play to listen'
              : (this.currentArtistName || '30s Preview'))
        : this.mode === 'narration'
          ? (this.narrationIsLoading
              ? 'Preparing audio...'
              : this.narrationNeedsGestureRetry
                ? 'Tap play to listen'
                : (this.narrationZceneTitle || 'Zine Narration'))
          : '';

    return {
      mode: this.mode,
      isVisible,
      isPlaying,
      isLoading:
        this.mode === 'narration'
          ? this.narrationIsLoading
          : this.mode === 'preview'
            ? this.previewIsLoading
            : false,
      needsGestureRetry:
        this.mode === 'narration'
          ? this.narrationNeedsGestureRetry
          : this.mode === 'preview'
            ? this.previewNeedsGestureRetry
            : false,
      trackId: this.mode === 'preview' ? this.currentTrackId : null,
      primaryLabel,
      secondaryLabel,
      artworkUrl: this.mode === 'preview' ? this.currentArtworkUrl : null,
      currentTime,
      duration,
      projectId: this.mode === 'narration' ? this.narrationProjectId : null,
      chapterIndex: this.mode === 'narration' ? this.narrationChapterIndex : 0,
      chapterCount: this.mode === 'narration' ? this.narrationQueue.length : 0,
      activeChapterId: activeChapter?.id ?? null,
      hasNextChapter:
        this.mode === 'narration' && this.narrationChapterIndex < this.narrationQueue.length - 1,
      hasNextPreviewArtist: this.getHasNextPreviewArtist(),
      pausedNarrationBookmark: this.pausedNarrationBookmark,
    };
  }

  public isTrackPlaying(trackId: string): boolean {
    if (this.mode !== 'preview' || !this.audio || this.audio.paused || this.audio.ended) return false;
    if (this.currentTrackId === trackId) return true;
    if (!trackId.includes('::album::')) {
      return isMatchingHeroTrackId(this.currentTrackId, trackId);
    }
    return false;
  }

  private teardownAudioElement() {
    if (this.listenerAbortController) {
      try {
        this.listenerAbortController.abort();
      } catch {}
      this.listenerAbortController = null;
    }

    const prevAudio = this.audio;
    this.audio = null;

    if (prevAudio) {
      try {
        prevAudio.pause();
        prevAudio.currentTime = 0;
        prevAudio.removeAttribute('src');
        if (typeof prevAudio.load === 'function' && typeof navigator !== 'undefined' && !navigator.userAgent?.includes('jsdom')) {
          prevAudio.load();
        }
      } catch {}
    }
  }

  private cancelPendingPreviewSkip() {
    this.previewSkipRequestId++;
    if (this.previewSkipAbortController) {
      try {
        this.previewSkipAbortController.abort();
      } catch {}
      this.previewSkipAbortController = null;
    }
    this.previewIsLoading = false;
  }

  private clearPreviewFields() {
    this.currentTrackId = null;
    this.currentPreviewUrl = null;
    this.currentTrackName = null;
    this.currentArtistName = null;
    this.currentArtworkUrl = null;
    this.currentAlbumName = null;
    this.currentCollectionId = null;
    this.previewIsLoading = false;
    this.previewNeedsGestureRetry = false;
  }

  private syncMediaSessionMetadataAndHandlers() {
    if (this.mode === 'idle') {
      clearMediaSession();
      return;
    }

    const isPlaying = !!this.audio && !this.audio.paused && !this.audio.ended;

    if (this.mode === 'narration') {
      const chapter = this.narrationQueue[this.narrationChapterIndex] || null;
      const hasNext = this.narrationChapterIndex < this.narrationQueue.length - 1;
      updateMediaSessionMetadata({
        title: chapter?.chapterLabel || 'Zine Narration',
        artist: this.narrationZceneTitle || 'Zcene',
        album: 'Zcene',
        artworkUrl: chapter?.artworkUrl ?? null,
      });
      updateMediaSessionPlaybackState(isPlaying ? 'playing' : 'paused');
      syncMediaSessionActionHandlers({
        mode: 'narration',
        hasNext,
        onPlay: () => this.resume(),
        onPause: () => this.pause(),
        onStop: () => this.stop(),
        onSeekTo: (t) => this.seek(t),
        onSeekBy: (delta) => {
          if (this.audio) {
            this.seek((this.audio.currentTime || 0) + delta);
          }
        },
        onNextTrack: () => {
          if (this.mode === 'narration') {
            void this.nextChapter();
          }
        },
        onPreviousTrack: () => {
          if (this.mode === 'narration') {
            void this.previousChapter();
          }
        },
      });
      return;
    }

    const hasNext = this.getHasNextPreviewArtist();
    updateMediaSessionMetadata({
      title: this.currentTrackName || '30s Preview',
      artist: this.currentArtistName || 'Zcene',
      album: this.currentAlbumName || 'Zcene',
      artworkUrl: this.currentArtworkUrl,
    });
    updateMediaSessionPlaybackState(isPlaying ? 'playing' : 'paused');
    syncMediaSessionActionHandlers({
      mode: 'preview',
      hasNext,
      onPlay: () => this.resume(),
      onPause: () => this.pause(),
      onStop: () => this.stop(),
      onSeekTo: (t) => this.seek(t),
      onNextTrack: () => {
        if (this.mode === 'preview') {
          void this.nextPreviewArtist();
        }
      },
    });
  }

  private syncMediaSessionPosition() {
    if (this.mode === 'idle' || !this.audio) return;
    const isLoading = this.mode === 'narration' ? this.narrationIsLoading : this.previewIsLoading;
    updateMediaSessionPositionState({
      duration: this.audio.duration,
      position: this.audio.currentTime,
      playbackRate: this.audio.playbackRate,
      isLoading,
    });
  }

  public setPreviewDeckContext(context: PreviewDeckContext | null): void {
    const prevHasNext = this.getHasNextPreviewArtist();
    this.previewDeckContext = context;
    const nextHasNext = this.getHasNextPreviewArtist();
    if (prevHasNext !== nextHasNext) {
      if (this.mode === 'preview') {
        this.syncMediaSessionMetadataAndHandlers();
      }
      if (this.unifiedListeners.size > 0) {
        const unified = this.getUnifiedState();
        this.unifiedListeners.forEach((fn) => fn(unified));
      }
    }
  }

  public seek(targetSeconds: number): void {
    if (this.mode === 'idle' || !this.audio) return;
    if (this.mode === 'narration' && this.narrationIsLoading) return;
    if (this.mode === 'preview' && this.previewIsLoading) return;
    const duration = this.audio.duration;
    if (!Number.isFinite(duration) || duration <= 0) return;

    const maxSeek = duration > 0.2 ? duration - 0.1 : 0;
    const clamped = Math.max(0, Math.min(maxSeek, targetSeconds));
    try {
      this.audio.currentTime = clamped;
    } catch {
      return;
    }
    this.syncMediaSessionPosition();
    this.notify();
  }

  private clearNarrationFields() {
    this.narrationProjectId = null;
    this.narrationFirestoreProjectId = null;
    this.narrationShareId = null;
    this.narrationZceneTitle = '';
    this.narrationQueue = [];
    this.narrationChapterIndex = 0;
    this.narrationIsLoading = false;
    this.narrationNeedsGestureRetry = false;
    this.narrationCurrentUrl = null;
    this.narrationOnGuestUncached = undefined;
    this.narrationOnError = undefined;
    this.narrationWarmedChapterKeys.clear();
  }

  private snapshotNarrationBookmarkIfActive() {
    if (
      this.mode === 'narration' &&
      this.narrationProjectId &&
      this.narrationQueue.length > 0 &&
      this.narrationQueue[this.narrationChapterIndex]
    ) {
      this.pausedNarrationBookmark = {
        projectId: this.narrationProjectId,
        firestoreProjectId: this.narrationFirestoreProjectId,
        shareId: this.narrationShareId,
        zceneTitle: this.narrationZceneTitle,
        queue: this.narrationQueue,
        chapterIndex: this.narrationChapterIndex,
        currentTime: this.audio ? Math.max(0, this.audio.currentTime || 0) : 0,
        isAuthenticated: this.narrationIsAuthenticated,
      };
    }
  }

  public play(
    trackId: string,
    previewUrl: string,
    onError?: (err: any) => void,
    trackName?: string,
    meta?: AudioTrackMeta
  ) {
    const isSameTrack =
      this.mode === 'preview' &&
      (this.currentTrackId === trackId ||
        (!trackId.includes('::album::') && isMatchingHeroTrackId(this.currentTrackId, trackId)));
    if (isSameTrack && this.audio) {
      if (meta?.artistName !== undefined) this.currentArtistName = meta.artistName || null;
      if (meta?.artworkUrl !== undefined) this.currentArtworkUrl = meta.artworkUrl || null;
      if (meta?.albumName !== undefined) this.currentAlbumName = meta.albumName || null;
      if (meta?.collectionId !== undefined) {
        const numericCol = Number(meta.collectionId);
        this.currentCollectionId = numericCol > 0 && !isNaN(numericCol) ? numericCol : null;
      }
      this.syncMediaSessionMetadataAndHandlers();
      if (this.audio.ended || (this.audio.duration > 0 && this.audio.currentTime >= this.audio.duration - 0.2)) {
        this.audio.currentTime = 0;
      }
      if (this.audio.paused) {
        this.audio.play().catch(err => {
          if (err.name === 'AbortError') return;
          console.warn('[GlobalAudioController] Resume failed:', err);
          this.notify();
        });
      }
      return;
    }

    // Strict mutual exclusion: starting a 30s preview pauses active narration and preserves a resume bookmark
    this.cancelPendingPreviewSkip();
    this.loadingPreview = null;
    this.previewNeedsGestureRetry = false;
    if (this.mode === 'narration') {
      this.narrationRequestId++;
      this.snapshotNarrationBookmarkIfActive();
      this.teardownAudioElement();
      this.clearNarrationFields();
    } else {
      this.teardownAudioElement();
    }

    try {
      this.mode = 'preview';
      this.currentTrackId = trackId;
      this.currentPreviewUrl = previewUrl;
      this.currentTrackName = trackName ?? null;
      this.currentArtistName = meta?.artistName ?? null;
      this.currentArtworkUrl = meta?.artworkUrl ?? null;
      this.currentAlbumName = meta?.albumName ?? null;
      const numericColId = Number(meta?.collectionId);
      this.currentCollectionId = numericColId > 0 && !isNaN(numericColId) ? numericColId : null;
      const audio = new Audio(previewUrl);
      this.audio = audio;
      audio.volume = 0.85;

      const ac = new AbortController();
      this.listenerAbortController = ac;
      const signal = ac.signal;

      audio.addEventListener('play', () => {
        if (this.audio !== audio) return;
        this.previewNeedsGestureRetry = false;
        updateMediaSessionPlaybackState('playing');
        this.syncMediaSessionPosition();
        this.notify();
      }, { signal });

      audio.addEventListener('pause', () => {
        if (this.audio !== audio) return;
        updateMediaSessionPlaybackState('paused');
        this.syncMediaSessionPosition();
        this.notify();
      }, { signal });

      audio.addEventListener('timeupdate', () => {
        if (this.audio !== audio) return;
        this.notify();
      }, { signal });

      audio.addEventListener('loadedmetadata', () => {
        if (this.audio !== audio) return;
        this.syncMediaSessionPosition();
        this.notify();
      }, { signal });

      audio.addEventListener('ratechange', () => {
        if (this.audio !== audio) return;
        this.syncMediaSessionPosition();
      }, { signal });

      audio.addEventListener('ended', () => {
        if (this.audio !== audio) return;
        this.stopPreviewOnly();
      }, { signal });

      audio.addEventListener('error', (e) => {
        if (this.audio !== audio) return;
        if (!audio.src || audio.src === '' || audio.src === window.location.href || !this.currentTrackId) return;
        if (onError) {
          onError(e);
        } else {
          console.warn('[GlobalAudioController] Audio playback error:', e);
        }
        this.stopPreviewOnly();
      }, { signal });

      this.syncMediaSessionMetadataAndHandlers();
      this.notify();

      audio.play().catch(err => {
        if (this.audio !== audio) return;
        if (err.name === 'AbortError') return;
        if (err.name === 'NotAllowedError') {
          // Keep the pill open with one-tap retry when async lookup expires the gesture token
          this.previewNeedsGestureRetry = true;
          if (onError) {
            onError(err);
          }
          this.notify();
          return;
        }
        if (onError) {
          onError(err);
        } else {
          console.warn('[GlobalAudioController] Play stream error:', err);
        }
        this.stopPreviewOnly();
      });
    } catch (e) {
      console.warn('[GlobalAudioController] Initialization failed:', e);
      this.stopPreviewOnly();
    }
  }

  private stopPreviewOnly() {
    this.cancelPendingPreviewSkip();
    this.loadingPreview = null;
    this.teardownAudioElement();
    this.clearPreviewFields();
    this.mode = 'idle';
    clearMediaSession();
    this.notify();
  }

  /**
   * Manually steps to the next playable hero artist preview in the active visible deck.
   * Strictly never called on `ended` (30s previews do not auto-advance).
   */
  public async nextPreviewArtist(): Promise<void> {
    if (this.mode !== 'preview' || !this.currentTrackId) return;
    if (this.currentTrackId.includes('::album::')) return;
    if (this.previewIsLoading) return;

    const deck = this.previewDeckContext;
    if (!deck || !Array.isArray(deck.artists) || deck.artists.length < 2) return;

    const activeCanon = normalizeHeroAudioTrackId(this.currentTrackId);
    const currentIdx = deck.artists.findIndex(
      (a) => a.canonicalTrackId === activeCanon || a.nodeId === this.currentTrackId
    );
    if (currentIdx < 0 || currentIdx >= deck.artists.length - 1) return;

    this.cancelPendingPreviewSkip();
    const requestId = this.previewSkipRequestId;
    const ac = new AbortController();
    this.previewSkipAbortController = ac;

    const firstUpcoming = deck.artists[currentIdx + 1];
    this.teardownAudioElement();
    this.previewIsLoading = true;
    this.previewNeedsGestureRetry = false;
    this.currentPreviewUrl = null;
    this.currentTrackName = firstUpcoming.artistName;
    this.currentArtistName = firstUpcoming.artistName;
    this.currentArtworkUrl = firstUpcoming.artworkUrl;
    this.currentAlbumName = firstUpcoming.heroAlbumName ?? null;
    this.syncMediaSessionMetadataAndHandlers();
    this.notify();

    let networkProbesUsed = 0;

    try {
      for (let i = currentIdx + 1; i < deck.artists.length; i++) {
        if (requestId !== this.previewSkipRequestId || this.mode !== 'preview' || ac.signal.aborted) {
          return;
        }
        const candidate = deck.artists[i];
        const numericCollectionId = Number(candidate.heroCollectionId);
        const numericArtistId = Number(candidate.itunesArtistId);
        const hasValidCachedPreview = canUseInitialPreview(
          candidate.previewUrl,
          candidate.previewCollectionId,
          candidate.heroCollectionId
        );

        let resolved: AudioPreviewResult | null = null;
        let matchedRequestedAlbum = false;
        if (hasValidCachedPreview && candidate.previewUrl) {
          const cachedCol = Number(candidate.previewCollectionId);
          resolved = {
            previewUrl: candidate.previewUrl,
            previewTrackName: candidate.previewTrackName || candidate.artistName,
            itunesArtistId: numericArtistId > 0 ? numericArtistId : 0,
            itunesCollectionId:
              cachedCol > 0 && !isNaN(cachedCol)
                ? cachedCol
                : (numericCollectionId > 0 && !isNaN(numericCollectionId) ? numericCollectionId : undefined),
          };
          matchedRequestedAlbum = cachedCol > 0 && cachedCol === numericCollectionId;
        } else if (numericCollectionId > 0 || numericArtistId > 0) {
          if (networkProbesUsed >= MAX_PREVIEW_SKIP_LOOKAHEAD) {
            break;
          }
          networkProbesUsed++;
          const countryIso = extractTrailingCountryIso(candidate.nodeId);

          if (numericCollectionId > 0 && !isNaN(numericCollectionId)) {
            resolved = await resolveAlbumAudioPreview({
              nodeId: candidate.nodeId,
              artistName: candidate.artistName,
              albumName: candidate.heroAlbumName || '',
              itunesArtistId: numericArtistId > 0 ? numericArtistId : undefined,
              itunesCollectionId: numericCollectionId,
              signal: ac.signal,
              countryIso,
            });
            if (resolved?.previewUrl) {
              matchedRequestedAlbum = true;
            }
          }

          if (!resolved?.previewUrl && !ac.signal.aborted && numericArtistId > 0 && !isNaN(numericArtistId)) {
            resolved = await resolveArtistAudioPreview(numericArtistId, ac.signal, countryIso);
          }

          if (requestId !== this.previewSkipRequestId || this.mode !== 'preview' || ac.signal.aborted) {
            return;
          }

          if (resolved?.previewUrl) {
            const actualResCol = Number(resolved.itunesCollectionId);
            const streamCollectionId =
              actualResCol > 0 && !isNaN(actualResCol)
                ? actualResCol
                : (matchedRequestedAlbum && numericCollectionId > 0 && !isNaN(numericCollectionId)
                    ? numericCollectionId
                    : undefined);
            const cachePreviewCollectionId =
              numericCollectionId > 0 && !isNaN(numericCollectionId)
                ? numericCollectionId
                : streamCollectionId;
            resolved = {
              ...resolved,
              ...(streamCollectionId ? { itunesCollectionId: streamCollectionId } : {}),
            };
            deck.onPreviewResolved?.(candidate.nodeId, {
              previewUrl: resolved.previewUrl,
              previewTrackName: resolved.previewTrackName,
              itunesArtistId: resolved.itunesArtistId,
              previewCollectionId: cachePreviewCollectionId,
            });
          }
        } else {
          // Unanchored artist with no cached preview: skip immediately with 0 network calls
          continue;
        }

        if (resolved?.previewUrl) {
          if (requestId !== this.previewSkipRequestId || this.mode !== 'preview' || ac.signal.aborted) {
            return;
          }
          this.previewIsLoading = false;
          this.previewSkipAbortController = null;
          deck.onStepToArtist(candidate.node);
          this.play(
            candidate.nodeId,
            resolved.previewUrl,
            (mediaErr) => {
              if (mediaErr?.name === 'NotAllowedError') {
                this.previewNeedsGestureRetry = true;
                this.notify();
              }
            },
            resolved.previewTrackName,
            {
              artistName: candidate.artistName,
              artworkUrl: candidate.artworkUrl,
              albumName: candidate.heroAlbumName ?? null,
              collectionId: resolved.itunesCollectionId ?? null,
            }
          );
          return;
        }
      }

      if (requestId === this.previewSkipRequestId && this.mode === 'preview' && !ac.signal.aborted) {
        this.previewIsLoading = false;
        this.previewSkipAbortController = null;
        this.stopPreviewOnly();
        deck.onNoPlayableNext?.();
      }
    } catch {
      if (requestId === this.previewSkipRequestId && this.mode === 'preview' && !ac.signal.aborted) {
        this.previewIsLoading = false;
        this.previewSkipAbortController = null;
        this.stopPreviewOnly();
        deck.onNoPlayableNext?.();
      }
    }
  }

  private maybeWarmNextChapter(audio: HTMLAudioElement) {
    if (this.mode !== 'narration') return;
    const nextIdx = this.narrationChapterIndex + 1;
    if (nextIdx >= this.narrationQueue.length) return;
    if (!audio.duration || isNaN(audio.duration) || audio.duration <= 0) return;
    if (audio.currentTime / audio.duration < 0.75) return;

    const nextChapter = this.narrationQueue[nextIdx];
    const warmKey = `${this.narrationProjectId || ''}::${nextChapter.id}`;
    if (this.narrationWarmedChapterKeys.has(warmKey)) return;
    this.narrationWarmedChapterKeys.add(warmKey);

    resolveZineChapterAudio({
      rawMarkdown: nextChapter.rawMarkdown,
      isAuthenticated: this.narrationIsAuthenticated,
      probeOnly: true,
      projectId: this.narrationFirestoreProjectId,
      shareId: this.narrationShareId,
    }).catch(() => {
      // Best-effort silent cache warm only
    });
  }

  private async loadAndPlayNarrationChapter(
    index: number,
    initialTime: number,
    requestId: number
  ): Promise<void> {
    const chapter = this.narrationQueue[index];
    if (!chapter) {
      this.stop();
      return;
    }

    this.teardownAudioElement();
    this.narrationChapterIndex = index;
    this.narrationIsLoading = true;
    this.narrationNeedsGestureRetry = false;
    this.narrationCurrentUrl = null;
    this.syncMediaSessionMetadataAndHandlers();
    this.notify();

    try {
      const result = await resolveZineChapterAudio({
        rawMarkdown: chapter.rawMarkdown,
        isAuthenticated: this.narrationIsAuthenticated,
        projectId: this.narrationFirestoreProjectId,
        shareId: this.narrationShareId,
      });

      if (requestId !== this.narrationRequestId || this.mode !== 'narration') {
        return;
      }

      if (result.status === 'guest_uncached') {
        const guestCb = this.narrationOnGuestUncached;
        this.stop();
        guestCb?.(chapter);
        return;
      }

      this.narrationIsLoading = false;
      this.narrationCurrentUrl = result.audioUrl;

      const audio = new Audio(result.audioUrl);
      this.audio = audio;
      audio.volume = 0.9;
      if (initialTime > 0) {
        try {
          audio.currentTime = initialTime;
        } catch {}
      }

      const ac = new AbortController();
      this.listenerAbortController = ac;
      const signal = ac.signal;

      audio.addEventListener('play', () => {
        if (this.audio !== audio) return;
        this.narrationNeedsGestureRetry = false;
        updateMediaSessionPlaybackState('playing');
        this.syncMediaSessionPosition();
        this.notify();
      }, { signal });

      audio.addEventListener('pause', () => {
        if (this.audio !== audio) return;
        updateMediaSessionPlaybackState('paused');
        this.syncMediaSessionPosition();
        this.notify();
      }, { signal });

      audio.addEventListener('loadedmetadata', () => {
        if (this.audio !== audio) return;
        if (initialTime > 0 && audio.currentTime < 0.1 && audio.duration > initialTime) {
          try {
            audio.currentTime = initialTime;
          } catch {}
        }
        this.syncMediaSessionPosition();
        this.notify();
      }, { signal });

      audio.addEventListener('ratechange', () => {
        if (this.audio !== audio) return;
        this.syncMediaSessionPosition();
      }, { signal });

      audio.addEventListener('timeupdate', () => {
        if (this.audio !== audio) return;
        this.maybeWarmNextChapter(audio);
        this.notify();
      }, { signal });

      audio.addEventListener('ended', () => {
        if (this.audio !== audio) return;
        if (this.narrationChapterIndex + 1 < this.narrationQueue.length) {
          const nextReqId = ++this.narrationRequestId;
          this.loadAndPlayNarrationChapter(this.narrationChapterIndex + 1, 0, nextReqId);
        } else {
          this.stop();
        }
      }, { signal });

      audio.addEventListener('error', (e) => {
        if (this.audio !== audio) return;
        if (!audio.src || audio.src === '' || audio.src === window.location.href) return;
        const errCb = this.narrationOnError;
        this.stop();
        errCb?.(e);
      }, { signal });

      this.syncMediaSessionMetadataAndHandlers();
      this.syncMediaSessionPosition();
      this.notify();

      audio.play().catch((err) => {
        if (this.audio !== audio || requestId !== this.narrationRequestId) return;
        if (err?.name === 'AbortError') return;
        if (err?.name === 'NotAllowedError') {
          // iOS Safari async gesture expiry after cold synthesis: keep pill open for one-tap resume
          this.narrationNeedsGestureRetry = true;
          this.notify();
          return;
        }
        const errCb = this.narrationOnError;
        this.stop();
        errCb?.(err);
      });
    } catch (err) {
      if (requestId !== this.narrationRequestId || this.mode !== 'narration') {
        return;
      }
      const errCb = this.narrationOnError;
      this.stop();
      errCb?.(err);
    }
  }

  public async playNarrationQueue({
    projectId,
    firestoreProjectId = null,
    shareId = null,
    zceneTitle,
    chapters,
    startIndex = 0,
    initialTime = 0,
    isAuthenticated,
    onGuestUncached,
    onError,
  }: PlayNarrationQueueParams): Promise<void> {
    if (!Array.isArray(chapters) || chapters.length === 0) return;

    const clampedIndex = Math.max(0, Math.min(chapters.length - 1, startIndex));
    const targetChapter = chapters[clampedIndex];

    // If same chapter is already active in narration mode, resume instead of restarting
    if (
      this.mode === 'narration' &&
      this.narrationProjectId === projectId &&
      this.narrationQueue[this.narrationChapterIndex]?.id === targetChapter.id &&
      this.audio &&
      !this.narrationIsLoading
    ) {
      if (this.audio.paused) {
        this.narrationNeedsGestureRetry = false;
        this.audio.play().catch((err) => {
          if (err?.name === 'AbortError') return;
          if (err?.name === 'NotAllowedError') {
            this.narrationNeedsGestureRetry = true;
          }
          this.notify();
        });
      }
      return;
    }

    // Strict mutual exclusion: starting narration stops any active 30s preview
    this.cancelPendingPreviewSkip();
    this.teardownAudioElement();
    this.clearPreviewFields();
    this.pausedNarrationBookmark = null;
    this.narrationWarmedChapterKeys.clear();

    this.mode = 'narration';
    this.narrationProjectId = projectId;
    this.narrationFirestoreProjectId = firestoreProjectId;
    this.narrationShareId = shareId;
    this.narrationZceneTitle = zceneTitle;
    this.narrationQueue = chapters;
    this.narrationChapterIndex = clampedIndex;
    this.narrationIsAuthenticated = isAuthenticated;
    this.narrationOnGuestUncached = onGuestUncached;
    this.narrationOnError = onError;

    const requestId = ++this.narrationRequestId;
    await this.loadAndPlayNarrationChapter(clampedIndex, initialTime, requestId);
  }

  public async resumePausedNarration(): Promise<boolean> {
    const bookmark = this.pausedNarrationBookmark;
    if (!bookmark || bookmark.queue.length === 0) return false;
    this.pausedNarrationBookmark = null;
    await this.playNarrationQueue({
      projectId: bookmark.projectId,
      firestoreProjectId: bookmark.firestoreProjectId ?? null,
      shareId: bookmark.shareId ?? null,
      zceneTitle: bookmark.zceneTitle,
      chapters: bookmark.queue,
      startIndex: bookmark.chapterIndex,
      initialTime: bookmark.currentTime,
      isAuthenticated: bookmark.isAuthenticated,
      onGuestUncached: this.narrationOnGuestUncached,
      onError: this.narrationOnError,
    });
    return true;
  }

  public async nextChapter(): Promise<void> {
    if (this.mode !== 'narration') return;
    if (this.narrationChapterIndex + 1 >= this.narrationQueue.length) return;
    const requestId = ++this.narrationRequestId;
    await this.loadAndPlayNarrationChapter(this.narrationChapterIndex + 1, 0, requestId);
  }

  public async previousChapter(): Promise<void> {
    if (this.mode !== 'narration') return;
    if (this.audio && Number.isFinite(this.audio.currentTime) && this.audio.currentTime > 3) {
      this.seek(0);
      return;
    }
    if (this.narrationChapterIndex > 0) {
      const requestId = ++this.narrationRequestId;
      await this.loadAndPlayNarrationChapter(this.narrationChapterIndex - 1, 0, requestId);
      return;
    }
    if (this.audio) {
      this.seek(0);
    }
  }

  public resume(): void {
    if (this.mode === 'idle') return;
    if (this.mode === 'narration' && this.narrationIsLoading) return;
    if (this.mode === 'preview' && this.previewIsLoading) return;
    if (!this.audio) return;
    if (!this.audio.paused && !this.audio.ended) return;

    if (this.audio.ended || (this.audio.duration > 0 && this.audio.currentTime >= this.audio.duration - 0.2)) {
      this.audio.currentTime = 0;
    }
    this.narrationNeedsGestureRetry = false;
    this.previewNeedsGestureRetry = false;
    this.audio.play().catch((err) => {
      if (err?.name === 'AbortError') return;
      if (this.mode === 'narration' && err?.name === 'NotAllowedError') {
        this.narrationNeedsGestureRetry = true;
      } else if (this.mode === 'preview' && err?.name === 'NotAllowedError') {
        this.previewNeedsGestureRetry = true;
      }
      this.notify();
    });
  }

  public togglePlayPause(): void {
    if (this.mode === 'idle') return;
    if (this.mode === 'narration' && this.narrationIsLoading) return;
    if (this.mode === 'preview' && this.previewIsLoading) return;
    if (!this.audio) return;

    if (!this.audio.paused && !this.audio.ended) {
      this.audio.pause();
      return;
    }

    if (this.audio.ended || (this.audio.duration > 0 && this.audio.currentTime >= this.audio.duration - 0.2)) {
      this.audio.currentTime = 0;
    }
    this.narrationNeedsGestureRetry = false;
    this.previewNeedsGestureRetry = false;
    this.audio.play().catch((err) => {
      if (err?.name === 'AbortError') return;
      if (this.mode === 'narration' && err?.name === 'NotAllowedError') {
        this.narrationNeedsGestureRetry = true;
      } else if (this.mode === 'preview' && err?.name === 'NotAllowedError') {
        this.previewNeedsGestureRetry = true;
      }
      this.notify();
    });
  }

  public pause() {
    if (this.audio && !this.audio.paused) {
      this.audio.pause();
    }
  }

  public dismiss() {
    this.stop();
  }

  public stop() {
    this.narrationRequestId++;
    this.cancelPendingPreviewSkip();
    this.teardownAudioElement();

    const hadState =
      this.mode !== 'idle' ||
      Boolean(this.currentTrackId) ||
      Boolean(this.loadingPreview) ||
      this.narrationQueue.length > 0 ||
      Boolean(this.pausedNarrationBookmark);

    this.mode = 'idle';
    this.loadingPreview = null;
    this.clearPreviewFields();
    this.clearNarrationFields();
    this.pausedNarrationBookmark = null;
    clearMediaSession();

    if (hadState) {
      this.notify();
    }
  }
}

export const audioController = GlobalAudioController.getInstance();

export const stopGlobalAudio = () => {
  audioController.stop();
};

export interface AudioPreviewPlayerProps {
  nodeId: string;
  artistName?: string;
  artworkUrl?: string | null;
  previewUrl?: string | null;
  previewTrackName?: string | null;
  previewCollectionId?: number | null;
  itunesArtistId?: number | null;
  heroCollectionId?: number | null;
  heroAlbumName?: string | null;
  variant?: 'hero' | 'snippet';
  interactive?: boolean;
  onPreviewResolved?: (resolved: {
    previewUrl: string;
    previewTrackName: string;
    itunesArtistId?: number;
    previewCollectionId?: number | null;
  }) => void;
  className?: string;
}

const canUseInitialPreview = (
  url: string | null | undefined,
  cachedCollectionId: number | null | undefined,
  targetHeroCollectionId: number | null | undefined
): boolean => {
  if (!url) return false;
  const numericTarget = Number(targetHeroCollectionId);
  if (numericTarget > 0 && !isNaN(numericTarget)) {
    return Number(cachedCollectionId) === numericTarget;
  }
  return true;
};

const readCachedHeroPreview = (params: {
  nodeId: string;
  artistName?: string;
  heroCollectionId?: number | null;
  heroAlbumName?: string | null;
  itunesArtistId?: number | null;
  countryIso?: string | null;
}): AudioPreviewResult | null => {
  const numericCol = Number(params.heroCollectionId);
  const hasCol = numericCol > 0 && !isNaN(numericCol);
  const numericArtist = Number(params.itunesArtistId);
  const hasArtist = numericArtist > 0 && !isNaN(numericArtist);

  if (hasCol) {
    const cachedAlb = getCachedAlbumAudioPreview({
      nodeId: params.nodeId,
      artistName: params.artistName || '',
      albumName: params.heroAlbumName || '',
      itunesCollectionId: numericCol,
      countryIso: params.countryIso,
    });
    if (cachedAlb?.previewUrl) {
      const resCol = Number(cachedAlb.itunesCollectionId);
      return {
        ...cachedAlb,
        itunesCollectionId: resCol > 0 && !isNaN(resCol) ? resCol : numericCol,
      };
    }
    if (cachedAlb === undefined) {
      return null;
    }
  }

  if (hasArtist) {
    const cachedArt = getCachedArtistAudioPreview(numericArtist);
    if (cachedArt?.previewUrl) {
      return cachedArt;
    }
  }

  return null;
};

export const AudioPreviewPlayer = React.memo<AudioPreviewPlayerProps>(({
  nodeId,
  artistName,
  artworkUrl,
  previewUrl: initialPreviewUrl,
  previewTrackName: initialTrackName,
  previewCollectionId: initialPreviewCollectionId,
  itunesArtistId,
  heroCollectionId,
  heroAlbumName,
  variant = 'hero',
  interactive = true,
  onPreviewResolved,
  className = '',
}) => {
  const countryIso = extractTrailingCountryIso(nodeId);
  const isSnippetVariant = variant === 'snippet';
  const initialPreviewMatchesHero = canUseInitialPreview(
    initialPreviewUrl,
    initialPreviewCollectionId,
    heroCollectionId
  );

  const resolveInitialPreview = (): AudioPreviewResult | null => {
    if (initialPreviewMatchesHero && initialPreviewUrl) {
      const colId = Number(initialPreviewCollectionId);
      return {
        previewUrl: initialPreviewUrl,
        previewTrackName: initialTrackName || 'Preview',
        itunesArtistId: Number(itunesArtistId) || 0,
        ...(colId > 0 && !isNaN(colId) ? { itunesCollectionId: colId } : {}),
      };
    }
    const activeState = audioController.getPlaybackState();
    const matchesActive = isMatchingHeroPlayback(activeState, {
      nodeId,
      heroCollectionId,
    });
    if (matchesActive && activeState.previewUrl) {
      return {
        previewUrl: activeState.previewUrl,
        previewTrackName: activeState.trackName || initialTrackName || 'Preview',
        itunesArtistId: Number(itunesArtistId) || 0,
        ...(activeState.collectionId && activeState.collectionId > 0
          ? { itunesCollectionId: activeState.collectionId }
          : {}),
      };
    }
    return readCachedHeroPreview({
      nodeId,
      artistName,
      heroCollectionId,
      heroAlbumName,
      itunesArtistId,
      countryIso,
    });
  };

  const [preview, setPreview] = useState<AudioPreviewResult | null>(resolveInitialPreview);
  const [isLocalLoading, setIsLocalLoading] = useState(false);
  const [isSharedLoading, setIsSharedLoading] = useState<boolean>(() => {
    const activeState = audioController.getPlaybackState();
    return isMatchingHeroLoading(activeState, {
      nodeId,
      heroCollectionId,
      localPreviewCollectionId: initialPreviewMatchesHero ? initialPreviewCollectionId : null,
    });
  });
  const [isUnavailable, setIsUnavailable] = useState<boolean>(() =>
    isHeroPreviewConfirmedUnavailable({
      nodeId,
      artistName,
      heroCollectionId,
      heroAlbumName,
      itunesArtistId,
      countryIso,
    })
  );
  const [isSyncedToActive, setIsSyncedToActive] = useState<boolean>(() => {
    const activeState = audioController.getPlaybackState();
    return isMatchingHeroPlayback(activeState, {
      nodeId,
      heroCollectionId,
      localPreviewUrl: initialPreviewMatchesHero ? initialPreviewUrl : null,
      localPreviewCollectionId: initialPreviewMatchesHero ? initialPreviewCollectionId : null,
    });
  });
  const [activeTrackName, setActiveTrackName] = useState<string | null>(() => {
    const activeState = audioController.getPlaybackState();
    return isMatchingHeroPlayback(activeState, {
      nodeId,
      heroCollectionId,
      localPreviewUrl: initialPreviewMatchesHero ? initialPreviewUrl : null,
      localPreviewCollectionId: initialPreviewMatchesHero ? initialPreviewCollectionId : null,
    })
      ? activeState.trackName
      : null;
  });
  const [isPlaying, setIsPlaying] = useState(() => {
    const activeState = audioController.getPlaybackState();
    return isMatchingHeroPlayback(activeState, {
      nodeId,
      heroCollectionId,
      localPreviewUrl: initialPreviewMatchesHero ? initialPreviewUrl : null,
      localPreviewCollectionId: initialPreviewMatchesHero ? initialPreviewCollectionId : null,
    })
      ? activeState.isPlaying
      : false;
  });
  const [currentTime, setCurrentTime] = useState(() => {
    const activeState = audioController.getPlaybackState();
    return isMatchingHeroPlayback(activeState, {
      nodeId,
      heroCollectionId,
      localPreviewUrl: initialPreviewMatchesHero ? initialPreviewUrl : null,
      localPreviewCollectionId: initialPreviewMatchesHero ? initialPreviewCollectionId : null,
    })
      ? activeState.currentTime
      : 0;
  });
  const [duration, setDuration] = useState(() => {
    const activeState = audioController.getPlaybackState();
    return isMatchingHeroPlayback(activeState, {
      nodeId,
      heroCollectionId,
      localPreviewUrl: initialPreviewMatchesHero ? initialPreviewUrl : null,
      localPreviewCollectionId: initialPreviewMatchesHero ? initialPreviewCollectionId : null,
    }) && activeState.duration > 0
      ? activeState.duration
      : 30;
  });
  const [needsGestureRetry, setNeedsGestureRetry] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);
  const onPreviewResolvedRef = useRef(onPreviewResolved);
  const hasForceRefreshedRef = useRef(false);
  const prevHeroCollectionIdRef = useRef(heroCollectionId);
  const loadingTokenRef = useRef<number | null>(null);

  useEffect(() => {
    onPreviewResolvedRef.current = onPreviewResolved;
  }, [onPreviewResolved]);

  // Abort in-flight lookup and release loading token on unmount (audio playback persists site-wide)
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      if (loadingTokenRef.current !== null) {
        audioController.endPreviewLoading(loadingTokenRef.current);
        loadingTokenRef.current = null;
      }
    };
  }, [nodeId, heroCollectionId]);

  // Sync state if props update from cache or when nodeId / heroCollectionId changes (strictly zero network fetches)
  useEffect(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    if (loadingTokenRef.current !== null) {
      audioController.endPreviewLoading(loadingTokenRef.current);
      loadingTokenRef.current = null;
    }

    const activeState = audioController.getPlaybackState();
    const matchesActiveHero = isMatchingHeroTrackId(activeState.trackId, nodeId);
    const didHeroCollectionChange =
      prevHeroCollectionIdRef.current !== heroCollectionId;
    prevHeroCollectionIdRef.current = heroCollectionId;

    if (didHeroCollectionChange && matchesActiveHero) {
      audioController.stop();
    }

    const canUseInit = canUseInitialPreview(initialPreviewUrl, initialPreviewCollectionId, heroCollectionId);
    const nextState = didHeroCollectionChange && matchesActiveHero
      ? audioController.getPlaybackState()
      : activeState;
    const matchesActivePlayback = isMatchingHeroPlayback(nextState, {
      nodeId,
      heroCollectionId,
      localPreviewUrl: canUseInit ? initialPreviewUrl : null,
      localPreviewCollectionId: canUseInit ? initialPreviewCollectionId : null,
    });

    let nextPreview: AudioPreviewResult | null = null;
    if (canUseInit && initialPreviewUrl) {
      const colId = Number(initialPreviewCollectionId);
      nextPreview = {
        previewUrl: initialPreviewUrl,
        previewTrackName: initialTrackName || 'Preview',
        itunesArtistId: Number(itunesArtistId) || 0,
        ...(colId > 0 && !isNaN(colId) ? { itunesCollectionId: colId } : {}),
      };
    } else if (matchesActivePlayback && nextState.previewUrl) {
      nextPreview = {
        previewUrl: nextState.previewUrl,
        previewTrackName: nextState.trackName || initialTrackName || 'Preview',
        itunesArtistId: Number(itunesArtistId) || 0,
        ...(nextState.collectionId && nextState.collectionId > 0
          ? { itunesCollectionId: nextState.collectionId }
          : {}),
      };
    } else {
      nextPreview = readCachedHeroPreview({
        nodeId,
        artistName,
        heroCollectionId,
        heroAlbumName,
        itunesArtistId,
        countryIso,
      });
    }

    setPreview(nextPreview);
    setIsUnavailable(
      !nextPreview?.previewUrl &&
      !matchesActivePlayback &&
      isHeroPreviewConfirmedUnavailable({
        nodeId,
        artistName,
        heroCollectionId,
        heroAlbumName,
        itunesArtistId,
        countryIso,
      })
    );
    setIsSyncedToActive(matchesActivePlayback);
    setActiveTrackName(matchesActivePlayback ? nextState.trackName : null);
    setIsPlaying(matchesActivePlayback ? nextState.isPlaying : false);
    setCurrentTime(matchesActivePlayback ? nextState.currentTime : 0);
    if (matchesActivePlayback && nextState.duration > 0) setDuration(nextState.duration);
    setIsLocalLoading(false);
    setIsSharedLoading(
      isMatchingHeroLoading(nextState, {
        nodeId,
        heroCollectionId,
        localPreviewCollectionId: canUseInit ? initialPreviewCollectionId : nextPreview?.itunesCollectionId ?? null,
      })
    );
    setNeedsGestureRetry(false);
    hasForceRefreshedRef.current = false;
  }, [nodeId, artistName, heroAlbumName, initialPreviewUrl, initialTrackName, initialPreviewCollectionId, itunesArtistId, heroCollectionId, countryIso]);

  const resolveHeroPreview = useCallback(async (signal?: AbortSignal, forceRefresh: boolean = false): Promise<AudioPreviewResult | null> => {
    const numericCollectionId = Number(heroCollectionId);
    const numericArtistId = Number(itunesArtistId);

    if (numericCollectionId > 0 && !isNaN(numericCollectionId)) {
      const albumRes = await resolveAlbumAudioPreview({
        nodeId,
        artistName: artistName || '',
        albumName: heroAlbumName || '',
        itunesArtistId: numericArtistId > 0 ? numericArtistId : undefined,
        itunesCollectionId: numericCollectionId,
        signal,
        countryIso,
        forceRefresh,
      });
      if (albumRes?.previewUrl) {
        const resCol = Number(albumRes.itunesCollectionId);
        return {
          ...albumRes,
          itunesCollectionId: resCol > 0 && !isNaN(resCol) ? resCol : numericCollectionId,
        };
      }
      if (signal?.aborted) {
        return null;
      }
    }

    if (numericArtistId > 0 && !isNaN(numericArtistId)) {
      // Fallback artist track: preserve ONLY its genuine track.collectionId (never overwrite with requested heroCollectionId)
      return resolveArtistAudioPreview(numericArtistId, signal, countryIso, forceRefresh);
    }

    return null;
  }, [nodeId, artistName, heroAlbumName, heroCollectionId, itunesArtistId, countryIso]);

  const playTrack = useCallback((trackPreviewUrl: string, trackPreviewName?: string, trackCollectionId?: number | null) => {
    const numericTrackCol = Number(trackCollectionId);
    const effectiveColId = numericTrackCol > 0 && !isNaN(numericTrackCol) ? numericTrackCol : null;
    setNeedsGestureRetry(false);
    audioController.play(nodeId, trackPreviewUrl, (mediaErr) => {
      if (mediaErr?.name === 'NotAllowedError') {
        setNeedsGestureRetry(true);
        return;
      }
      const numericId = Number(itunesArtistId);
      const numericCollectionId = Number(heroCollectionId);
      if ((numericId > 0 || numericCollectionId > 0) && !hasForceRefreshedRef.current) {
        hasForceRefreshedRef.current = true;
        console.log(`[AudioPreviewPlayer] Playback error for ${nodeId} (iTunes ID: ${numericId}). Auto self-healing with fresh iTunes preview...`);
        setIsLocalLoading(true);
        const token = audioController.beginPreviewLoading({
          trackId: nodeId,
          nodeId,
          canonicalArtistId: normalizeHeroAudioTrackId(nodeId),
          collectionId: numericCollectionId > 0 && !isNaN(numericCollectionId) ? numericCollectionId : null,
        });
        loadingTokenRef.current = token;
        resolveHeroPreview(undefined, true)
          .then(freshRes => {
            audioController.endPreviewLoading(token);
            if (loadingTokenRef.current === token) loadingTokenRef.current = null;
            setIsLocalLoading(false);
            if (freshRes?.previewUrl) {
              setPreview(freshRes);
              setIsUnavailable(false);
              const freshCol = Number(freshRes.itunesCollectionId);
              const streamCollectionId =
                freshCol > 0 && !isNaN(freshCol) ? freshCol : undefined;
              const cachePreviewCollectionId =
                numericCollectionId > 0 && !isNaN(numericCollectionId)
                  ? numericCollectionId
                  : streamCollectionId;
              onPreviewResolvedRef.current?.({
                previewUrl: freshRes.previewUrl,
                previewTrackName: freshRes.previewTrackName,
                itunesArtistId: freshRes.itunesArtistId,
                previewCollectionId: cachePreviewCollectionId,
              });
              audioController.play(
                nodeId,
                freshRes.previewUrl,
                (retryErr) => {
                  if (retryErr?.name === 'NotAllowedError') {
                    setNeedsGestureRetry(true);
                  }
                },
                freshRes.previewTrackName,
                { artistName, artworkUrl, albumName: heroAlbumName ?? null, collectionId: streamCollectionId ?? null }
              );
            } else {
              if (
                isHeroPreviewConfirmedUnavailable({
                  nodeId,
                  artistName,
                  heroCollectionId,
                  heroAlbumName,
                  itunesArtistId,
                  countryIso,
                })
              ) {
                setIsUnavailable(true);
              }
              console.warn(`[AudioPreviewPlayer] Self-healing failed for ${nodeId}: No preview found.`);
            }
          })
          .catch(err => {
            audioController.endPreviewLoading(token);
            if (loadingTokenRef.current === token) loadingTokenRef.current = null;
            setIsLocalLoading(false);
            console.warn(`[AudioPreviewPlayer] Self-healing lookup failed for ${nodeId}:`, err);
          });
      } else {
        console.warn('[GlobalAudioController] Audio playback error:', mediaErr);
      }
    }, trackPreviewName, { artistName, artworkUrl, albumName: heroAlbumName ?? null, collectionId: effectiveColId });
  }, [nodeId, artistName, artworkUrl, itunesArtistId, heroCollectionId, heroAlbumName, countryIso, resolveHeroPreview]);

  // Subscribe to global playback & loading updates (4-way sync across Map Snippet, Hero, Selected Works & Floating Pill)
  useEffect(() => {
    const syncFromController = () => {
      const state = audioController.getPlaybackState();
      const matchedLoading = isMatchingHeroLoading(state, {
        nodeId,
        heroCollectionId,
        localPreviewCollectionId: preview?.itunesCollectionId ?? initialPreviewCollectionId ?? null,
      });
      setIsSharedLoading(matchedLoading);

      const matched = isMatchingHeroPlayback(state, {
        nodeId,
        heroCollectionId,
        localPreviewUrl: preview?.previewUrl ?? null,
        localPreviewCollectionId: preview?.itunesCollectionId ?? initialPreviewCollectionId ?? null,
      });
      if (matched) {
        setIsSyncedToActive(true);
        setIsPlaying(state.isPlaying);
        setCurrentTime(state.currentTime);
        setActiveTrackName(state.trackName);
        if (state.duration > 0) setDuration(state.duration);
        if (state.previewUrl) {
          setIsUnavailable(false);
          setPreview(prev => prev ?? {
            previewUrl: state.previewUrl!,
            previewTrackName: state.trackName || initialTrackName || 'Preview',
            itunesArtistId: Number(itunesArtistId) || 0,
            ...(state.collectionId && state.collectionId > 0
              ? { itunesCollectionId: state.collectionId }
              : {}),
          });
        }
      } else {
        setIsSyncedToActive(false);
        setIsPlaying(false);
        setCurrentTime(0);
        setActiveTrackName(null);
      }
    };

    syncFromController();
    const unsubscribe = audioController.subscribe(syncFromController);

    return unsubscribe;
  }, [nodeId, heroCollectionId, preview?.previewUrl, preview?.itunesCollectionId, initialPreviewCollectionId, initialTrackName, itunesArtistId]);

  // Subscribe to reactive session preview cache updates (syncs confirmed unavailable & resolved hits across mounted siblings)
  useEffect(() => {
    const syncFromCache = () => {
      const cachedHit = readCachedHeroPreview({
        nodeId,
        artistName,
        heroCollectionId,
        heroAlbumName,
        itunesArtistId,
        countryIso,
      });
      if (cachedHit?.previewUrl) {
        setPreview((prev) => prev?.previewUrl ? prev : cachedHit);
        setIsUnavailable(false);
        return;
      }
      const unavailable = isHeroPreviewConfirmedUnavailable({
        nodeId,
        artistName,
        heroCollectionId,
        heroAlbumName,
        itunesArtistId,
        countryIso,
      });
      if (unavailable) {
        setIsUnavailable(true);
      }
    };

    return subscribePreviewCacheUpdates(syncFromCache);
  }, [nodeId, artistName, heroCollectionId, heroAlbumName, itunesArtistId, countryIso]);

  const isLoading = isLocalLoading || isSharedLoading;

  const handleTogglePlay = useCallback(async (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!interactive || isUnavailable || isLoading) return;

    if (isPlaying) {
      audioController.pause();
      return;
    }

    if (isSyncedToActive && audioController.getPlaybackState().previewUrl) {
      audioController.togglePlayPause();
      return;
    }

    if (preview?.previewUrl) {
      playTrack(preview.previewUrl, preview.previewTrackName, preview.itunesCollectionId ?? null);
      return;
    }

    const numericId = Number(itunesArtistId);
    const numericCollectionId = Number(heroCollectionId);
    if ((!numericId || numericId <= 0) && (!numericCollectionId || numericCollectionId <= 0)) {
      return;
    }

    abortControllerRef.current?.abort();
    const ac = new AbortController();
    abortControllerRef.current = ac;
    setIsLocalLoading(true);
    setNeedsGestureRetry(false);
    const token = audioController.beginPreviewLoading({
      trackId: nodeId,
      nodeId,
      canonicalArtistId: normalizeHeroAudioTrackId(nodeId),
      collectionId: numericCollectionId > 0 && !isNaN(numericCollectionId) ? numericCollectionId : null,
    });
    loadingTokenRef.current = token;

    try {
      const res = await resolveHeroPreview(ac.signal, false);
      if (ac.signal.aborted) return;
      if (res?.previewUrl) {
        setPreview(res);
        setIsUnavailable(false);
        const resCol = Number(res.itunesCollectionId);
        const streamCollectionId =
          resCol > 0 && !isNaN(resCol) ? resCol : undefined;
        const cachePreviewCollectionId =
          numericCollectionId > 0 && !isNaN(numericCollectionId)
            ? numericCollectionId
            : streamCollectionId;
        onPreviewResolvedRef.current?.({
          previewUrl: res.previewUrl,
          previewTrackName: res.previewTrackName,
          itunesArtistId: res.itunesArtistId,
          previewCollectionId: cachePreviewCollectionId,
        });
        playTrack(res.previewUrl, res.previewTrackName, streamCollectionId ?? null);
      } else if (
        isHeroPreviewConfirmedUnavailable({
          nodeId,
          artistName,
          heroCollectionId,
          heroAlbumName,
          itunesArtistId,
          countryIso,
        })
      ) {
        setIsUnavailable(true);
      }
    } catch {
      // Transient lookup errors remain retryable on next tap
    } finally {
      audioController.endPreviewLoading(token);
      if (loadingTokenRef.current === token) loadingTokenRef.current = null;
      if (!ac.signal.aborted) {
        setIsLocalLoading(false);
      }
    }
  }, [
    interactive,
    isUnavailable,
    isLoading,
    isPlaying,
    isSyncedToActive,
    preview?.previewUrl,
    preview?.previewTrackName,
    preview?.itunesCollectionId,
    playTrack,
    itunesArtistId,
    heroCollectionId,
    nodeId,
    artistName,
    heroAlbumName,
    countryIso,
    resolveHeroPreview,
  ]);

  const numericHeroCol = Number(heroCollectionId);
  const numericArtistId = Number(itunesArtistId);
  const hasAudioAnchor = Boolean(
    preview?.previewUrl ||
    isSyncedToActive ||
    (numericHeroCol > 0 && !isNaN(numericHeroCol)) ||
    (numericArtistId > 0 && !isNaN(numericArtistId))
  );

  // Silent fallback: unanchored artists (no previewUrl, no heroCollectionId, no itunesArtistId) render completely empty
  if (!hasAudioAnchor) {
    return null;
  }

  const stopBubble = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  if (isSnippetVariant) {
    const snippetProgress = duration > 0 ? Math.min(currentTime / duration, 1) : 0;
    const snippetRadius = 13.5;
    const snippetCircumference = 2 * Math.PI * snippetRadius;
    const snippetDashoffset = snippetCircumference - snippetProgress * snippetCircumference;
    const snippetRemaining = Math.max(1, Math.ceil(duration - currentTime));
    const showSnippetRing = !isUnavailable && !isLoading && (isPlaying || currentTime > 0);
    const snippetLabel = preview?.previewTrackName || heroAlbumName || artistName || 'Preview';
    const snippetAriaLabel = isUnavailable
      ? 'No audio preview available'
      : isLoading
        ? `Loading audio preview for ${snippetLabel}`
        : isPlaying
          ? 'Pause Preview'
          : `Play 30s Audio Preview: ${snippetLabel}`;
    const snippetTitle = isUnavailable
      ? 'No preview available'
      : isLoading
        ? 'Loading preview...'
        : isPlaying
          ? `Pause: ${activeTrackName || snippetLabel}`
          : needsGestureRetry
            ? 'Tap again to play preview'
            : `Play 30s Audio Preview: ${snippetLabel}`;

    if (isUnavailable) {
      return (
        <button
          type="button"
          disabled
          data-testid="snippet-audio-preview-btn"
          data-unavailable="true"
          aria-label={snippetAriaLabel}
          title={snippetTitle}
          onClick={interactive ? stopBubble : undefined}
          onPointerDown={interactive ? stopBubble : undefined}
          onMouseDown={interactive ? stopBubble : undefined}
          onTouchStart={interactive ? stopBubble : undefined}
          className={`absolute inset-0 z-30 w-full h-full flex items-center justify-center rounded-[inherit] bg-zinc-950/65 text-zinc-400 cursor-not-allowed select-none print:hidden ${interactive ? '' : 'pointer-events-none'} ${className}`}
        >
          <svg className="w-3.5 h-3.5 shrink-0 stroke-current fill-none" viewBox="0 0 16 16" strokeWidth="1.6" aria-hidden="true">
            <circle cx="8" cy="8" r="6" />
            <line x1="4" y1="12" x2="12" y2="4" />
          </svg>
        </button>
      );
    }

    return (
      <button
        type="button"
        data-testid="snippet-audio-preview-btn"
        aria-label={snippetAriaLabel}
        aria-pressed={isPlaying}
        title={snippetTitle}
        tabIndex={interactive ? 0 : -1}
        onClick={interactive ? handleTogglePlay : undefined}
        onPointerDown={interactive ? stopBubble : undefined}
        onMouseDown={interactive ? stopBubble : undefined}
        onTouchStart={interactive ? stopBubble : undefined}
        onKeyDown={interactive ? (e) => {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            handleTogglePlay();
          }
        } : undefined}
        className={`group/snippet-play absolute inset-0 z-30 w-full h-full flex items-center justify-center rounded-[inherit] transition-colors duration-150 focus:outline-none focus-visible:ring-1 focus-visible:ring-primary/60 focus-visible:ring-inset print:hidden ${
          interactive ? 'cursor-pointer' : 'pointer-events-none'
        } ${
          isPlaying || currentTime > 0
            ? 'bg-black/55'
            : 'bg-black/25 hover:bg-black/45'
        } ${
          isLoading
            ? 'text-primary animate-pulse cursor-wait'
            : isPlaying
              ? 'text-primary'
              : 'text-white/90 hover:text-primary'
        } ${className}`}
      >
        <svg className="w-7 h-7 pointer-events-none" viewBox="0 0 32 32" aria-hidden="true">
          <circle
            cx="16"
            cy="16"
            r={snippetRadius}
            className={`transition-colors duration-150 ${
              isLoading
                ? 'fill-zinc-800/80 stroke-primary/40'
                : isPlaying
                  ? 'fill-black/75 stroke-primary/35'
                  : currentTime > 0
                    ? 'fill-black/60 stroke-primary/25'
                    : 'fill-black/55 stroke-white/20 group-hover/snippet-play:fill-black/75 group-hover/snippet-play:stroke-primary/60'
            }`}
            strokeWidth="1.25"
          />
          {showSnippetRing && (
            <>
              <circle
                cx="16"
                cy="16"
                r={snippetRadius}
                className="stroke-white/10 fill-none"
                strokeWidth="2.25"
              />
              <circle
                cx="16"
                cy="16"
                r={snippetRadius}
                data-testid="snippet-audio-preview-ring"
                className="stroke-primary fill-none transition-[stroke-dashoffset] duration-150 ease-linear"
                strokeWidth="2.25"
                strokeDasharray={snippetCircumference}
                strokeDashoffset={snippetDashoffset}
                strokeLinecap="round"
                transform="rotate(-90 16 16)"
              />
            </>
          )}
        </svg>
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          {isLoading ? (
            <span className="w-2.5 h-2.5 rounded-full border-2 border-primary/40 border-t-primary animate-spin" />
          ) : isPlaying ? (
            <>
              <span
                data-testid="snippet-audio-preview-countdown"
                className="font-mono text-[9px] font-bold tabular-nums text-primary tracking-tight leading-none select-none group-hover/snippet-play:hidden"
              >
                {snippetRemaining}
              </span>
              <svg
                data-testid="snippet-audio-preview-pause-icon"
                className="hidden group-hover/snippet-play:block w-2.5 h-2.5 fill-current"
                viewBox="0 0 16 16"
                aria-hidden="true"
              >
                <rect x="3" y="2.5" width="3.5" height="11" rx="0.8" />
                <rect x="9.5" y="2.5" width="3.5" height="11" rx="0.8" />
              </svg>
            </>
          ) : (
            <svg className="w-2.5 h-2.5 fill-current translate-x-[0.5px]" viewBox="0 0 16 16" aria-hidden="true">
              <polygon points="4,2.5 13.5,8 4,13.5" />
            </svg>
          )}
        </div>
      </button>
    );
  }

  // Hero variant: confirmed unavailable swaps to dimmed slash circle (no "No preview" text label)
  if (isUnavailable) {
    return (
      <div
        data-testid="audio-preview-unavailable"
        aria-label="No audio preview available"
        title="No preview available"
        className={`absolute inset-0 flex items-center justify-center cursor-not-allowed select-none z-30 print:hidden ${className}`}
      >
        <div className="w-12 h-12 rounded-full bg-zinc-950/65 border border-white/10 text-zinc-400 flex items-center justify-center backdrop-blur-sm shadow-md">
          <svg className="w-5 h-5 shrink-0 stroke-current fill-none" viewBox="0 0 16 16" strokeWidth="1.6" aria-hidden="true">
            <circle cx="8" cy="8" r="6" />
            <line x1="4" y1="12" x2="12" y2="4" />
          </svg>
        </div>
      </div>
    );
  }

  // Hero variant: synchronized loading pulse when either Hero, Map Snippet, or matching Selected Works is resolving
  if (isLoading) {
    return (
      <div
        data-testid="audio-preview-loading"
        className={`absolute inset-0 flex items-center justify-center cursor-wait select-none z-30 print:hidden ${className}`}
        role="button"
        aria-label="Loading audio preview..."
        title="Loading audio preview..."
        onClick={stopBubble}
      >
        <div className="w-12 h-12 rounded-full bg-black/45 border border-white/20 flex items-center justify-center animate-pulse backdrop-blur-sm shadow-md transition-transform duration-200 hover:scale-105 group-hover/artwork:scale-105 active:scale-95">
          <div className="w-4 h-4 rounded-full bg-white/30" />
        </div>
      </div>
    );
  }

  // Calculate circular progress (0 to 1) for 48px (12rem) watermark button
  const progress = duration > 0 ? Math.min(currentTime / duration, 1) : 0;
  const radius = 23;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - progress * circumference;
  const idleTrackLabel = preview?.previewTrackName || heroAlbumName || artistName || 'Preview';

  return (
    <div 
      data-testid="audio-preview-button"
      className={`absolute inset-0 z-30 select-none cursor-pointer flex items-center justify-center print:hidden ${className}`}
      onClick={handleTogglePlay}
      tabIndex={0}
      role="button"
      aria-label={isPlaying ? "Pause Preview" : `Play 30s Audio Preview: ${idleTrackLabel}`}
      title={
        isPlaying
          ? "Pause Preview"
          : needsGestureRetry
            ? "Tap again to play preview"
            : `Play 30s Audio Preview: ${idleTrackLabel}`
      }
      onKeyDown={(e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          handleTogglePlay(e as any);
        }
      }}
    >
      {/* Concentric "One-SVG" Watermark Disk */}
      <div className="relative w-12 h-12 flex items-center justify-center transition-transform duration-200 hover:scale-105 group-hover/artwork:scale-105 active:scale-95">
        <svg className="w-12 h-12 pointer-events-none" viewBox="0 0 52 52">
          {/* Layer 1: Background Glass Disk (Locked to exact cx/cy) */}
          <circle
            cx="26"
            cy="26"
            r={radius}
            className={`transition-colors duration-200 ${
              isPlaying 
                ? 'fill-black/75 stroke-primary/40' 
                : currentTime > 0
                  ? 'fill-black/60 stroke-primary/30'
                  : 'fill-black/20 hover:fill-black/35 stroke-white/10'
            }`}
            strokeWidth="1.5"
          />

          {/* Layer 2: Subtle Track Ring */}
          <circle
            cx="26"
            cy="26"
            r={radius}
            className="stroke-white/5 fill-none"
            strokeWidth="2.5"
          />

          {/* Layer 3: Active Yellow Progress Ring (Rotated in SVG coordinate space) */}
          {(isPlaying || currentTime > 0) && (
            <circle
              cx="26"
              cy="26"
              r={radius}
              className="stroke-primary fill-none transition-[stroke-dashoffset] duration-150 ease-linear"
              strokeWidth="3"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              strokeLinecap="round"
              transform="rotate(-90 26 26)"
            />
          )}
        </svg>

        {/* Center Action Element: Raw Countdown when Playing; Optically Centered Play Icon when Idle/Paused */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          {isPlaying ? (
            <span className="font-mono text-xs font-bold text-primary tracking-tight select-none">
              {Math.max(1, Math.ceil(duration - currentTime))}
            </span>
          ) : (
            <svg className="w-4 h-4 fill-white/85 select-none translate-x-[0.5px]" viewBox="0 0 20 20">
              <polygon points="7,4 17,10 7,16" />
            </svg>
          )}
        </div>
      </div>

      {/* Restored Bottom Gradient HUD: Track Name ONLY (Visible strictly when playing) */}
      <div className={`absolute bottom-0 inset-x-0 h-11 bg-gradient-to-t from-black/85 via-black/40 to-transparent flex items-end justify-center px-3 pb-2 pointer-events-none transition-opacity duration-300 ${
        isPlaying ? 'opacity-100' : 'opacity-0'
      }`}>
        <span className="text-xs font-medium text-white/90 truncate max-w-[150px] drop-shadow-md text-center">
          {activeTrackName || preview?.previewTrackName || ''}
        </span>
      </div>
    </div>
  );
});

export interface AlbumAudioPreviewButtonProps {
  nodeId: string;
  albumIndex: number;
  artistName: string;
  albumName: string;
  artworkUrl?: string | null;
  itunesArtistId?: number | null;
  itunesCollectionId?: number | null;
  variant?: 'circle' | 'sleeve';
  className?: string;
  onUnavailableChange?: (unavailable: boolean) => void;
}

/**
 * Architecture V45.17: Compact, strictly on-click JIT 30-second audio preview button
 * for Selected Works album rows. Coordinates single active playback through the
 * singleton GlobalAudioController using namespaced track IDs (`${nodeId}::album::${albumIndex}`).
 */
export const AlbumAudioPreviewButton = React.memo<AlbumAudioPreviewButtonProps>(({
  nodeId,
  albumIndex,
  artistName,
  albumName,
  artworkUrl,
  itunesArtistId,
  itunesCollectionId,
  variant = 'circle',
  className = '',
  onUnavailableChange,
}) => {
  const trackId = `${nodeId}::album::${albumIndex}`;
  const countryIso = extractTrailingCountryIso(nodeId);

  const [preview, setPreview] = useState<AudioPreviewResult | null>(() => {
    const activeState = audioController.getPlaybackState();
    const matched = isMatchingAlbumPlayback(activeState, {
      trackId,
      nodeId,
      itunesCollectionId,
    });
    if (matched && activeState.previewUrl) {
      return {
        previewUrl: activeState.previewUrl,
        previewTrackName: activeState.trackName || albumName,
        itunesArtistId: Number(itunesArtistId) || 0,
        ...(activeState.collectionId && activeState.collectionId > 0
          ? { itunesCollectionId: activeState.collectionId }
          : {}),
      };
    }
    return null;
  });
  const [isLocalLoading, setIsLocalLoading] = useState(false);
  const [isSharedLoading, setIsSharedLoading] = useState<boolean>(() => {
    const activeState = audioController.getPlaybackState();
    return isMatchingAlbumLoading(activeState, {
      trackId,
      nodeId,
      itunesCollectionId,
    });
  });
  const [isSyncedToActive, setIsSyncedToActive] = useState<boolean>(() => {
    const activeState = audioController.getPlaybackState();
    return isMatchingAlbumPlayback(activeState, {
      trackId,
      nodeId,
      itunesCollectionId,
    });
  });
  const [isPlaying, setIsPlaying] = useState<boolean>(() => {
    const activeState = audioController.getPlaybackState();
    return isMatchingAlbumPlayback(activeState, {
      trackId,
      nodeId,
      itunesCollectionId,
    })
      ? activeState.isPlaying
      : false;
  });
  const [currentTime, setCurrentTime] = useState<number>(() => {
    const activeState = audioController.getPlaybackState();
    return isMatchingAlbumPlayback(activeState, {
      trackId,
      nodeId,
      itunesCollectionId,
    })
      ? activeState.currentTime
      : 0;
  });
  const [duration, setDuration] = useState<number>(() => {
    const activeState = audioController.getPlaybackState();
    return isMatchingAlbumPlayback(activeState, {
      trackId,
      nodeId,
      itunesCollectionId,
    }) && activeState.duration > 0
      ? activeState.duration
      : 30;
  });
  const [isUnavailable, setIsUnavailable] = useState<boolean>(() =>
    isAlbumPreviewConfirmedUnavailable({
      nodeId,
      artistName,
      albumName,
      itunesCollectionId,
      countryIso,
    })
  );
  const [needsGestureRetry, setNeedsGestureRetry] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);
  const hasForceRefreshedRef = useRef(false);
  const loadingTokenRef = useRef<number | null>(null);
  const onUnavailableChangeRef = useRef(onUnavailableChange);

  useEffect(() => {
    onUnavailableChangeRef.current = onUnavailableChange;
  }, [onUnavailableChange]);

  // Reset local state when artist/album identity changes (preserve live state if matching Hero or exact album track is active)
  useEffect(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    if (loadingTokenRef.current !== null) {
      audioController.endPreviewLoading(loadingTokenRef.current);
      loadingTokenRef.current = null;
    }
    const activeState = audioController.getPlaybackState();
    const isMatchedActive = isMatchingAlbumPlayback(activeState, {
      trackId,
      nodeId,
      itunesCollectionId,
    });

    if (isMatchedActive && activeState.previewUrl) {
      setPreview({
        previewUrl: activeState.previewUrl,
        previewTrackName: activeState.trackName || albumName,
        itunesArtistId: Number(itunesArtistId) || 0,
        ...(activeState.collectionId && activeState.collectionId > 0
          ? { itunesCollectionId: activeState.collectionId }
          : {}),
      });
      setIsSyncedToActive(true);
      setIsPlaying(activeState.isPlaying);
      setCurrentTime(activeState.currentTime);
      setDuration(activeState.duration > 0 ? activeState.duration : 30);
    } else {
      const cached = getCachedAlbumAudioPreview({
        nodeId,
        artistName,
        albumName,
        itunesCollectionId,
        countryIso,
      });
      setPreview(cached?.previewUrl ? cached : null);
      setIsSyncedToActive(false);
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(30);
    }
    setIsLocalLoading(false);
    setIsSharedLoading(
      isMatchingAlbumLoading(activeState, {
        trackId,
        nodeId,
        itunesCollectionId,
      })
    );
    setNeedsGestureRetry(false);
    hasForceRefreshedRef.current = false;
    setIsUnavailable(
      isAlbumPreviewConfirmedUnavailable({
        nodeId,
        artistName,
        albumName,
        itunesCollectionId,
        countryIso,
      })
    );
  }, [trackId, nodeId, albumIndex, artistName, albumName, itunesArtistId, itunesCollectionId, countryIso]);

  // Subscribe to global singleton playback & loading state (4-way sync with Map Snippet, Hero & Floating Pill)
  useEffect(() => {
    const syncFromController = () => {
      const state = audioController.getPlaybackState();
      setIsSharedLoading(
        isMatchingAlbumLoading(state, {
          trackId,
          nodeId,
          itunesCollectionId,
        })
      );
      const matched = isMatchingAlbumPlayback(state, {
        trackId,
        nodeId,
        itunesCollectionId,
        localPreviewUrl: preview?.previewUrl ?? null,
      });
      if (matched) {
        setIsSyncedToActive(true);
        setIsPlaying(state.isPlaying);
        setCurrentTime(state.currentTime);
        if (state.duration > 0) setDuration(state.duration);
        if (state.previewUrl) {
          setIsUnavailable(false);
          setPreview(prev => prev ?? {
            previewUrl: state.previewUrl!,
            previewTrackName: state.trackName || albumName,
            itunesArtistId: Number(itunesArtistId) || 0,
            ...(state.collectionId && state.collectionId > 0
              ? { itunesCollectionId: state.collectionId }
              : {}),
          });
        }
      } else {
        setIsSyncedToActive(false);
        setIsPlaying(false);
        setCurrentTime(0);
      }
    };
    syncFromController();
    const unsubscribe = audioController.subscribe(syncFromController);
    return unsubscribe;
  }, [trackId, nodeId, itunesCollectionId, preview?.previewUrl, albumName, itunesArtistId]);

  // Subscribe to reactive session preview cache updates (syncs confirmed unavailable & resolved hits from Map Snippet / Hero)
  useEffect(() => {
    return subscribePreviewCacheUpdates(() => {
      const cached = getCachedAlbumAudioPreview({
        nodeId,
        artistName,
        albumName,
        itunesCollectionId,
        countryIso,
      });
      if (cached?.previewUrl) {
        setPreview((prev) => prev?.previewUrl ? prev : cached);
        setIsUnavailable(false);
        return;
      }
      if (
        isAlbumPreviewConfirmedUnavailable({
          nodeId,
          artistName,
          albumName,
          itunesCollectionId,
          countryIso,
        })
      ) {
        setIsUnavailable(true);
        onUnavailableChangeRef.current?.(true);
      }
    });
  }, [nodeId, artistName, albumName, itunesCollectionId, countryIso]);

  // Abort in-flight lookup and release loading token on unmount (audio playback persists site-wide)
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      if (loadingTokenRef.current !== null) {
        audioController.endPreviewLoading(loadingTokenRef.current);
        loadingTokenRef.current = null;
      }
    };
  }, [trackId]);

  const isLoading = isLocalLoading || isSharedLoading;

  const playAlbumPreviewUrl = useCallback(
    (previewUrl: string, trackPreviewName?: string, resolvedCollectionId?: number | null) => {
      const numericCol = Number(resolvedCollectionId ?? itunesCollectionId);
      const effectiveColId = numericCol > 0 && !isNaN(numericCol) ? numericCol : null;
      setNeedsGestureRetry(false);
      audioController.play(trackId, previewUrl, (mediaErr) => {
        if (mediaErr?.name === 'NotAllowedError') {
          // iOS Safari async gesture expiry: keep resolved preview cached so the next tap plays synchronously
          setNeedsGestureRetry(true);
          return;
        }
        if (!hasForceRefreshedRef.current) {
          hasForceRefreshedRef.current = true;
          setIsLocalLoading(true);
          const token = audioController.beginPreviewLoading({
            trackId,
            nodeId,
            canonicalArtistId: normalizeHeroAudioTrackId(nodeId),
            collectionId: effectiveColId,
          });
          loadingTokenRef.current = token;
          resolveAlbumAudioPreview({
            nodeId,
            artistName,
            albumName,
            itunesArtistId,
            itunesCollectionId,
            countryIso,
            forceRefresh: true,
          })
            .then((fresh) => {
              audioController.endPreviewLoading(token);
              if (loadingTokenRef.current === token) loadingTokenRef.current = null;
              setIsLocalLoading(false);
              if (fresh?.previewUrl) {
                setPreview(fresh);
                setIsUnavailable(false);
                const freshCol = Number(fresh.itunesCollectionId ?? itunesCollectionId);
                audioController.play(trackId, fresh.previewUrl, (retryErr) => {
                  if (retryErr?.name === 'NotAllowedError') {
                    setNeedsGestureRetry(true);
                  }
                }, fresh.previewTrackName || albumName, {
                  artistName,
                  artworkUrl,
                  albumName: albumName ?? null,
                  collectionId: freshCol > 0 && !isNaN(freshCol) ? freshCol : null,
                });
              } else if (
                isAlbumPreviewConfirmedUnavailable({
                  nodeId,
                  artistName,
                  albumName,
                  itunesCollectionId,
                  countryIso,
                })
              ) {
                setIsUnavailable(true);
                onUnavailableChange?.(true);
              }
            })
            .catch(() => {
              audioController.endPreviewLoading(token);
              if (loadingTokenRef.current === token) loadingTokenRef.current = null;
              setIsLocalLoading(false);
            });
        }
      }, trackPreviewName || albumName, { artistName, artworkUrl, albumName: albumName ?? null, collectionId: effectiveColId });
    },
    [trackId, nodeId, artistName, albumName, artworkUrl, itunesArtistId, itunesCollectionId, countryIso, onUnavailableChange]
  );

  const handleTogglePlay = useCallback(
    async (e: React.MouseEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      if (isUnavailable || isLoading) return;

      if (isPlaying) {
        audioController.pause();
        return;
      }

      if (isSyncedToActive && audioController.getPlaybackState().previewUrl) {
        audioController.togglePlayPause();
        return;
      }

      if (preview?.previewUrl) {
        playAlbumPreviewUrl(preview.previewUrl, preview.previewTrackName, preview.itunesCollectionId ?? null);
        return;
      }

      abortControllerRef.current?.abort();
      const ac = new AbortController();
      abortControllerRef.current = ac;
      setIsLocalLoading(true);
      setNeedsGestureRetry(false);
      const numericCol = Number(itunesCollectionId);
      const token = audioController.beginPreviewLoading({
        trackId,
        nodeId,
        canonicalArtistId: normalizeHeroAudioTrackId(nodeId),
        collectionId: numericCol > 0 && !isNaN(numericCol) ? numericCol : null,
      });
      loadingTokenRef.current = token;

      try {
        const resolved = await resolveAlbumAudioPreview({
          nodeId,
          artistName,
          albumName,
          itunesArtistId,
          itunesCollectionId,
          signal: ac.signal,
          countryIso,
        });

        if (ac.signal.aborted) return;

        if (resolved?.previewUrl) {
          setPreview(resolved);
          setIsUnavailable(false);
          playAlbumPreviewUrl(resolved.previewUrl, resolved.previewTrackName, resolved.itunesCollectionId ?? null);
        } else if (
          isAlbumPreviewConfirmedUnavailable({
            nodeId,
            artistName,
            albumName,
            itunesCollectionId,
            countryIso,
          })
        ) {
          setIsUnavailable(true);
          onUnavailableChange?.(true);
        }
      } catch {
        // Transient lookup errors remain retryable
      } finally {
        audioController.endPreviewLoading(token);
        if (loadingTokenRef.current === token) loadingTokenRef.current = null;
        if (!ac.signal.aborted) {
          setIsLocalLoading(false);
        }
      }
    },
    [
      isUnavailable,
      isLoading,
      isPlaying,
      isSyncedToActive,
      preview?.previewUrl,
      preview?.previewTrackName,
      preview?.itunesCollectionId,
      playAlbumPreviewUrl,
      trackId,
      nodeId,
      artistName,
      albumName,
      itunesArtistId,
      itunesCollectionId,
      countryIso,
      onUnavailableChange,
    ]
  );

  const ariaLabel = isUnavailable
    ? `No audio preview available for ${albumName}`
    : isLoading
      ? `Loading audio preview for ${albumName}`
      : isPlaying
        ? `Pause preview for ${albumName}`
        : `Play 30s preview for ${albumName}`;

  const titleText = isUnavailable
    ? 'No preview available'
    : isLoading
      ? 'Loading preview...'
      : isPlaying
        ? `Pause: ${preview?.previewTrackName || albumName}`
        : needsGestureRetry
          ? 'Tap again to play preview'
          : preview?.previewTrackName
            ? `Play preview: ${preview.previewTrackName}`
            : `Play 30s preview for ${albumName}`;

  const progress = duration > 0 ? Math.min(currentTime / duration, 1) : 0;
  const ringRadius = 13.5;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const strokeDashoffset = ringCircumference - progress * ringCircumference;
  const remainingSeconds = Math.max(1, Math.ceil(duration - currentTime));
  const showProgressRing = !isUnavailable && !isLoading && (isPlaying || currentTime > 0);

  const isSleeveVariant = variant === 'sleeve';

  if (isUnavailable) {
    if (isSleeveVariant) {
      return (
        <button
          type="button"
          disabled
          aria-label={ariaLabel}
          title={titleText}
          data-testid={`album-preview-btn-${albumIndex}`}
          className={`absolute inset-0 z-30 w-full h-full flex items-center justify-center rounded-[inherit] bg-zinc-950/65 text-zinc-400 cursor-not-allowed select-none print:hidden ${className}`}
        >
          <svg className="w-3.5 h-3.5 shrink-0 stroke-current fill-none" viewBox="0 0 16 16" strokeWidth="1.6" aria-hidden="true">
            <circle cx="8" cy="8" r="6" />
            <line x1="4" y1="12" x2="12" y2="4" />
          </svg>
        </button>
      );
    }
    return (
      <button
        type="button"
        disabled
        aria-label={ariaLabel}
        title={titleText}
        data-testid={`album-preview-btn-${albumIndex}`}
        className={`w-7 h-7 rounded-full inline-flex items-center justify-center shrink-0 bg-zinc-900/70 border border-zinc-800/80 text-zinc-500 cursor-not-allowed select-none print:hidden ${className}`}
      >
        <svg className="w-3.5 h-3.5 shrink-0 stroke-current fill-none" viewBox="0 0 16 16" strokeWidth="1.6" aria-hidden="true">
          <circle cx="8" cy="8" r="6" />
          <line x1="4" y1="12" x2="12" y2="4" />
        </svg>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleTogglePlay}
      disabled={false}
      aria-label={ariaLabel}
      aria-pressed={isPlaying}
      title={titleText}
      data-testid={`album-preview-btn-${albumIndex}`}
      className={
        isSleeveVariant
          ? `group/album-play absolute inset-0 z-30 w-full h-full flex items-center justify-center rounded-[inherit] transition-colors duration-150 focus:outline-none focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary/60 focus-visible:ring-inset print:hidden before:absolute before:inset-[-4px] before:content-[''] ${
              isPlaying || currentTime > 0
                ? 'bg-black/55'
                : 'bg-black/25 group-hover/album:bg-black/45'
            } ${
              isLoading
                ? 'text-primary animate-pulse cursor-wait'
                : isPlaying
                  ? 'text-primary cursor-pointer'
                  : 'text-white/90 hover:text-primary cursor-pointer'
            } ${className}`
          : `group/album-play relative w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 transition-transform duration-150 focus:outline-none focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary/50 focus-visible:ring-inset print:hidden ${
              isLoading
                ? 'text-primary animate-pulse cursor-wait'
                : isPlaying
                  ? 'text-primary cursor-pointer hover:scale-105 active:scale-95'
                  : 'text-zinc-400 hover:text-primary cursor-pointer hover:scale-105 active:scale-95'
            } ${className}`
      }
    >
      {/* Concentric SVG Disk + Yellow Countdown Progress Ring (Parity with Hero AudioPreviewPlayer) */}
      <svg className="w-7 h-7 pointer-events-none" viewBox="0 0 32 32" aria-hidden="true">
        <circle
          cx="16"
          cy="16"
          r={ringRadius}
          className={`transition-colors duration-150 ${
            isLoading
              ? 'fill-zinc-800/80 stroke-primary/40'
              : isPlaying
                ? 'fill-black/75 stroke-primary/35'
                : currentTime > 0
                  ? 'fill-black/60 stroke-primary/25'
                  : isSleeveVariant
                    ? 'fill-black/55 stroke-white/20 group-hover/album-play:fill-black/75 group-hover/album-play:stroke-primary/60'
                    : 'fill-zinc-900/80 stroke-zinc-700/60 group-hover/album-play:fill-zinc-800 group-hover/album-play:stroke-primary/50'
          }`}
          strokeWidth="1.25"
        />
        {showProgressRing && (
          <>
            <circle
              cx="16"
              cy="16"
              r={ringRadius}
              className="stroke-white/10 fill-none"
              strokeWidth="2.25"
            />
            <circle
              cx="16"
              cy="16"
              r={ringRadius}
              data-testid={`album-preview-ring-${albumIndex}`}
              className="stroke-primary fill-none transition-[stroke-dashoffset] duration-150 ease-linear"
              strokeWidth="2.25"
              strokeDasharray={ringCircumference}
              strokeDashoffset={strokeDashoffset}
              strokeLinecap="round"
              transform="rotate(-90 16 16)"
            />
          </>
        )}
      </svg>

      {/* Center Action: Spinner (loading) | Countdown w/ Hover Pause Swap (playing) | Play Triangle (idle/paused) */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        {isLoading ? (
          <span className="w-2.5 h-2.5 rounded-full border-2 border-primary/40 border-t-primary animate-spin" />
        ) : isPlaying ? (
          <>
            <span
              data-testid={`album-preview-countdown-${albumIndex}`}
              className="font-mono text-[9px] font-bold tabular-nums text-primary tracking-tight leading-none select-none group-hover/album-play:hidden"
            >
              {remainingSeconds}
            </span>
            <svg
              data-testid={`album-preview-pause-icon-${albumIndex}`}
              className="hidden group-hover/album-play:block w-2.5 h-2.5 fill-current"
              viewBox="0 0 16 16"
              aria-hidden="true"
            >
              <rect x="3" y="2.5" width="3.5" height="11" rx="0.8" />
              <rect x="9.5" y="2.5" width="3.5" height="11" rx="0.8" />
            </svg>
          </>
        ) : (
          <svg className="w-2.5 h-2.5 fill-current translate-x-[0.5px]" viewBox="0 0 16 16" aria-hidden="true">
            <polygon points="4,2.5 13.5,8 4,13.5" />
          </svg>
        )}
      </div>
    </button>
  );
});


