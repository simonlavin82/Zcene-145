export const READY_CHIME_STORAGE_KEY = 'zcene_ready_chime_enabled';
export const READY_CHIME_CHANGE_EVENT = 'zcene-ready-chime-change';
export const READY_DOCUMENT_TITLE = '● Your Zcene is ready - Zcene';

export const DEFAULT_FAVICON_HREF =
  "data:image/svg+xml,<svg viewBox='0 0 182 182' xmlns='http://www.w3.org/2000/svg'><circle cx='91' cy='90' r='90' fill='%23F6E468'/><path d='M146 59.3765V72.3534H101.054V122.098H146V135.075H100.758C96.593 135.075 93.0024 133.634 89.9862 130.75C87.1137 127.722 85.6775 124.117 85.6775 119.936V74.5163C85.6775 70.3348 87.1137 66.8022 89.9862 63.9184C93.0024 60.8904 96.593 59.3765 100.758 59.3765H146Z' fill='%23111113'/><path d='M101.054 119.699H36V104.323L83.3118 58.1935V56.977H36V44H101.054V59.3763L53.3477 105.505V106.722H101.054V119.699Z' fill='%23111113'/></svg>";

export const READY_FAVICON_HREF =
  "data:image/svg+xml,<svg viewBox='0 0 182 182' xmlns='http://www.w3.org/2000/svg'><circle cx='91' cy='90' r='90' fill='%23F6E468'/><path d='M146 59.3765V72.3534H101.054V122.098H146V135.075H100.758C96.593 135.075 93.0024 133.634 89.9862 130.75C87.1137 127.722 85.6775 124.117 85.6775 119.936V74.5163C85.6775 70.3348 87.1137 66.8022 89.9862 63.9184C93.0024 60.8904 96.593 59.3765 100.758 59.3765H146Z' fill='%23111113'/><path d='M101.054 119.699H36V104.323L83.3118 58.1935V56.977H36V44H101.054V59.3763L53.3477 105.505V106.722H101.054V119.699Z' fill='%23111113'/><circle cx='148' cy='34' r='28' fill='%2310b981' stroke='%23111113' stroke-width='10'/></svg>";

let sharedAudioCtx: AudioContext | null = null;
let originalFaviconHref: string | null = null;
let readyFaviconActive = false;
let cachedReadyChimeWavUri: string | null = null;
let stateChangeWiredContexts = new WeakSet<AudioContext>();
let activeGestureDisposers = new Set<() => void>();
let activeFallbackTimers = new Set<ReturnType<typeof setTimeout>>();

function getAudioContextConstructor(): (new () => AudioContext) | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    AudioContext?: new () => AudioContext;
    webkitAudioContext?: new () => AudioContext;
  };
  return win.AudioContext || win.webkitAudioContext || null;
}

function getOrCreateAudioContext(): AudioContext | null {
  if (sharedAudioCtx && sharedAudioCtx.state !== 'closed') {
    return sharedAudioCtx;
  }
  sharedAudioCtx = null;
  const Ctor = getAudioContextConstructor();
  if (!Ctor) return null;
  sharedAudioCtx = new Ctor();
  return sharedAudioCtx;
}

/**
 * Reads the persisted ready chime preference (default ON unless explicitly set to 'false').
 */
export function getReadyChimeEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(READY_CHIME_STORAGE_KEY) !== 'false';
  } catch {
    return true;
  }
}

/**
 * Persists the ready chime preference and notifies mounted subscribers in the active tab.
 */
export function setReadyChimeEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(READY_CHIME_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage quota or private-mode errors
  }
  try {
    window.dispatchEvent(
      new CustomEvent(READY_CHIME_CHANGE_EVENT, { detail: { enabled } })
    );
  } catch {
    // Ignore event dispatch errors
  }
}

/**
 * Subscribes to ready chime preference updates across components and browser tabs.
 */
export function subscribeReadyChimePreference(
  listener: (enabled: boolean) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handleCustom = (event: Event) => {
    const custom = event as CustomEvent<{ enabled?: boolean }>;
    if (typeof custom.detail?.enabled === 'boolean') {
      listener(custom.detail.enabled);
    } else {
      listener(getReadyChimeEnabled());
    }
  };
  const handleStorage = (event: StorageEvent) => {
    if (event.key === READY_CHIME_STORAGE_KEY) {
      listener(getReadyChimeEnabled());
    }
  };
  window.addEventListener(READY_CHIME_CHANGE_EVENT, handleCustom);
  window.addEventListener('storage', handleStorage);
  return () => {
    window.removeEventListener(READY_CHIME_CHANGE_EVENT, handleCustom);
    window.removeEventListener('storage', handleStorage);
  };
}

/**
 * Unlocks Web Audio synchronously inside a user gesture so a chime can play minutes later.
 */
export function unlockAudioContext(): boolean {
  try {
    const ctx = getOrCreateAudioContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      ctx.resume().catch(() => {});
    }
    if (typeof ctx.createBuffer === 'function' && typeof ctx.createBufferSource === 'function') {
      const buffer = ctx.createBuffer(1, 1, 22050);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start(0);
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Installs passive window gesture listeners to unlock Web Audio on the first pointer or key interaction
 * (covering page reloads and navigation while a background curation is running), and re-arms if suspended.
 */
export function installAudioContextGestureUnlocker(): () => void {
  if (typeof window === 'undefined') return () => {};

  let isDisposed = false;
  let listenersAttached = false;

  const detachGestureListeners = () => {
    if (!listenersAttached) return;
    window.removeEventListener('pointerdown', handleUserGesture);
    window.removeEventListener('keydown', handleUserGesture);
    listenersAttached = false;
  };

  const attachGestureListeners = () => {
    if (isDisposed || listenersAttached) return;
    window.addEventListener('pointerdown', handleUserGesture, { passive: true });
    window.addEventListener('keydown', handleUserGesture, { passive: true });
    listenersAttached = true;
  };

  const syncContextStateListener = (ctx: AudioContext | null) => {
    if (!ctx || isDisposed) return;
    if (!stateChangeWiredContexts.has(ctx) && typeof ctx.addEventListener === 'function') {
      stateChangeWiredContexts.add(ctx);
      ctx.addEventListener('statechange', () => {
        if (isDisposed) return;
        if (ctx.state === 'running') {
          detachGestureListeners();
        } else {
          attachGestureListeners();
        }
      });
    }
  };

  function handleUserGesture() {
    if (isDisposed) return;
    if (!sharedAudioCtx || sharedAudioCtx.state !== 'running') {
      unlockAudioContext();
    }
    syncContextStateListener(sharedAudioCtx);
    if (sharedAudioCtx?.state === 'running') {
      detachGestureListeners();
    }
  }

  if (!sharedAudioCtx || sharedAudioCtx.state !== 'running') {
    attachGestureListeners();
  }
  syncContextStateListener(sharedAudioCtx);

  const dispose = () => {
    isDisposed = true;
    detachGestureListeners();
    activeGestureDisposers.delete(dispose);
  };
  activeGestureDisposers.add(dispose);
  return dispose;
}

function getReadyChimeWavDataUri(): string {
  if (cachedReadyChimeWavUri) return cachedReadyChimeWavUri;

  const sampleRate = 22050;
  const totalDurationSec = 0.78;
  const numSamples = Math.floor(sampleRate * totalDurationSec);
  const dataByteLength = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(36, 'data');
  view.setUint32(40, dataByteLength, true);

  const notes = [
    { freq: 523.25, offset: 0.02 },
    { freq: 659.25, offset: 0.18 },
  ];
  const peakAmplitude = 0.22;
  const noteDuration = 0.55;

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    let sample = 0;
    for (const note of notes) {
      const localT = t - note.offset;
      if (localT >= 0 && localT <= noteDuration) {
        const envelope =
          localT < 0.02
            ? localT / 0.02
            : Math.pow(0.0001 / peakAmplitude, (localT - 0.02) / noteDuration);
        const gain = peakAmplitude * Math.max(0, Math.min(1, envelope));
        sample += Math.sin(2 * Math.PI * note.freq * localT) * gain;
      }
    }
    const clamped = Math.max(-1, Math.min(1, sample));
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
  }

  const bytes = new Uint8Array(buffer);
  let base64 = '';
  if (typeof btoa === 'function') {
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    base64 = btoa(binary);
  } else if (typeof Buffer !== 'undefined') {
    base64 = Buffer.from(bytes).toString('base64');
  }

  cachedReadyChimeWavUri = `data:audio/wav;base64,${base64}`;
  return cachedReadyChimeWavUri;
}

function playReadyChimeHtmlAudioFallback(): boolean {
  try {
    if (typeof Audio === 'undefined') return false;
    const audio = new Audio(getReadyChimeWavDataUri());
    audio.volume = 1.0;
    const playResult = audio.play();
    if (playResult && typeof playResult.catch === 'function') {
      playResult.catch(() => {});
    }
    return true;
  } catch {
    return false;
  }
}

function scheduleTwoNoteChime(ctx: AudioContext): boolean {
  try {
    const baseTime = (typeof ctx.currentTime === 'number' ? ctx.currentTime : 0) + 0.05;
    const notes = [
      { freq: 523.25, offset: 0 },
      { freq: 659.25, offset: 0.16 },
    ];

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const startTime = baseTime + note.offset;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.freq, startTime);

      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.linearRampToValueAtTime(0.22, startTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.57);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startTime);
      osc.stop(startTime + 0.59);
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Plays a gentle two-note ascending sine chime when enabled, awaiting suspended AudioContext resume
 * with an anti-ghost-chime timeout and HTMLAudioElement PCM WAV fallback.
 */
export function playReadyChime(options?: { force?: boolean; resumeTimeoutMs?: number }): boolean {
  if (!options?.force && !getReadyChimeEnabled()) {
    return false;
  }
  try {
    const ctx = getOrCreateAudioContext();
    if (!ctx) {
      return playReadyChimeHtmlAudioFallback();
    }

    if (ctx.state === 'running') {
      return scheduleTwoNoteChime(ctx);
    }

    if (typeof ctx.resume !== 'function') {
      return playReadyChimeHtmlAudioFallback();
    }

    let settled = false;
    const timeoutMs = options?.resumeTimeoutMs ?? 250;
    const timer = setTimeout(() => {
      activeFallbackTimers.delete(timer);
      if (settled) return;
      settled = true;
      playReadyChimeHtmlAudioFallback();
    }, timeoutMs);
    activeFallbackTimers.add(timer);

    Promise.resolve(ctx.resume())
      .then(() => {
        clearTimeout(timer);
        activeFallbackTimers.delete(timer);
        if (settled) return;
        settled = true;
        if (ctx.state === 'running') {
          scheduleTwoNoteChime(ctx);
        } else {
          playReadyChimeHtmlAudioFallback();
        }
      })
      .catch(() => {
        clearTimeout(timer);
        activeFallbackTimers.delete(timer);
        if (settled) return;
        settled = true;
        playReadyChimeHtmlAudioFallback();
      });

    return true;
  } catch {
    return playReadyChimeHtmlAudioFallback();
  }
}

/**
 * Swaps the inline SVG favicon to an emerald-badged variant when curation completes in background.
 */
export function setReadyFavicon(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    let link = document.querySelector('link[rel="icon"]') as HTMLLinkElement | null;
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      link.type = 'image/svg+xml';
      link.href = DEFAULT_FAVICON_HREF;
      document.head.appendChild(link);
    }
    if (originalFaviconHref === null) {
      originalFaviconHref = link.getAttribute('href') || DEFAULT_FAVICON_HREF;
    }
    link.setAttribute('href', READY_FAVICON_HREF);
    readyFaviconActive = true;
    return true;
  } catch {
    return false;
  }
}

/**
 * Restores the original inline SVG favicon when the user returns to the tab.
 */
export function restoreDefaultFavicon(): void {
  if (typeof document === 'undefined') return;
  try {
    const link = document.querySelector('link[rel="icon"]') as HTMLLinkElement | null;
    if (link) {
      link.setAttribute('href', originalFaviconHref || DEFAULT_FAVICON_HREF);
    }
    readyFaviconActive = false;
  } catch {
    readyFaviconActive = false;
  }
}

export function isReadyFaviconActive(): boolean {
  return readyFaviconActive;
}

/**
 * Resolves the active browser tab title, surfacing an unread ready indicator when applicable.
 */
export function resolveNotificationDocumentTitle(
  baseTitle: string,
  hasUnreadReadyAlert: boolean
): string {
  return hasUnreadReadyAlert ? READY_DOCUMENT_TITLE : baseTitle;
}

/**
 * Formats the cross-view toast copy cleanly without em-dashes.
 */
export function formatReadyToastMessage(projectTitle?: string | null): string {
  const trimmed = typeof projectTitle === 'string' ? projectTitle.trim() : '';
  if (trimmed && trimmed !== 'Untitled Zcene') {
    return `Your Zcene is ready: ${trimmed}`;
  }
  return 'Your Zcene is ready';
}

/**
 * Guards against notifying on partial failures or synchronous 3-second single-scene Direct Hits.
 */
export function shouldTriggerReadyNotification(params: {
  isBackgroundJob: boolean;
  hasPartialError?: boolean;
  expectedSpeed?: string | null;
}): boolean {
  if (params.hasPartialError) return false;
  if (!params.isBackgroundJob && params.expectedSpeed === 'instant') return false;
  return true;
}

/**
 * Test-only reset helper for module-scoped Web Audio and favicon state.
 */
export function __resetCurationNotifierForTests(): void {
  for (const timer of activeFallbackTimers) {
    clearTimeout(timer);
  }
  activeFallbackTimers.clear();
  for (const dispose of Array.from(activeGestureDisposers)) {
    dispose();
  }
  activeGestureDisposers.clear();
  stateChangeWiredContexts = new WeakSet<AudioContext>();
  sharedAudioCtx = null;
  originalFaviconHref = null;
  readyFaviconActive = false;
  cachedReadyChimeWavUri = null;
}
