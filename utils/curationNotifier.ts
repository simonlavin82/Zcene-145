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

function getAudioContextConstructor(): (new () => AudioContext) | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    AudioContext?: new () => AudioContext;
    webkitAudioContext?: new () => AudioContext;
  };
  return win.AudioContext || win.webkitAudioContext || null;
}

function getOrCreateAudioContext(): AudioContext | null {
  if (sharedAudioCtx) return sharedAudioCtx;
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
 * Plays a gentle, low-volume two-note ascending sine chime when enabled.
 */
export function playReadyChime(options?: { force?: boolean }): boolean {
  if (!options?.force && !getReadyChimeEnabled()) {
    return false;
  }
  try {
    const ctx = getOrCreateAudioContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      ctx.resume().catch(() => {});
    }

    const baseTime = typeof ctx.currentTime === 'number' ? ctx.currentTime : 0;
    const notes = [
      { freq: 523.25, offset: 0 },
      { freq: 659.25, offset: 0.14 },
    ];

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const startTime = baseTime + note.offset;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.freq, startTime);

      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.linearRampToValueAtTime(0.08, startTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.42);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startTime);
      osc.stop(startTime + 0.44);
    }
    return true;
  } catch {
    return false;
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
  sharedAudioCtx = null;
  originalFaviconHref = null;
  readyFaviconActive = false;
}
