/**
 * Client-side Zine editorial audio narration resolver.
 *
 * Probes Firebase Storage directly by deterministic content hash first ($0.00
 * Cloud Function compute on cache hits, direct streaming for /z/:id guests).
 * Falls back to `synthesizeZineAudio` callable strictly for signed-in users on
 * a cache miss.
 */
import { httpsCallable } from 'firebase/functions';
import { getDownloadURL, ref } from 'firebase/storage';
import { functions, storage } from './firebase';
import {
  ZINE_AUDIO_VOICE_ID,
  MIN_ZINE_NARRATION_CHARS,
  prepareZineNarrationText,
  buildZineAudioHashInput,
  buildZineAudioStoragePath,
  sha256HexBrowser,
} from '../shared/zineAudioText';

export interface ZineAudioChapter {
  id: string;
  sectionKey: string;
  label: string;
  rawMarkdown: string;
}

export type ResolveZineChapterAudioResult =
  | { status: 'ready'; audioUrl: string; hash: string; voiceId: string; cached: boolean }
  | { status: 'guest_uncached'; hash: string; voiceId: string };

export interface ResolveZineChapterAudioParams {
  rawMarkdown: string;
  isAuthenticated: boolean;
  voiceId?: string;
  probeOnly?: boolean;
  projectId?: string | null;
  shareId?: string | null;
}

const sessionUrlCache = new Map<string, string>();
const inFlightResolutions = new Map<string, Promise<ResolveZineChapterAudioResult>>();

export function clearZineAudioSessionCacheForTests(): void {
  sessionUrlCache.clear();
  inFlightResolutions.clear();
}

export async function computeChapterAudioKey(
  rawMarkdown: string,
  voiceId: string = ZINE_AUDIO_VOICE_ID
): Promise<{
  cleanedText: string;
  hash: string;
  storagePath: string;
  voiceId: string;
}> {
  const cleanedText = prepareZineNarrationText(rawMarkdown);
  const hash = await sha256HexBrowser(buildZineAudioHashInput(cleanedText, voiceId));
  const storagePath = buildZineAudioStoragePath(hash, voiceId);
  return { cleanedText, hash, storagePath, voiceId };
}

function isObjectNotFoundError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = String((err as any).code || '');
  const status = Number((err as any).status_ || (err as any).status || 0);
  const message = String((err as any).message || '');
  return (
    code === 'storage/object-not-found' ||
    code === 'object-not-found' ||
    status === 404 ||
    message.includes('storage/object-not-found')
  );
}

export async function resolveZineChapterAudio({
  rawMarkdown,
  isAuthenticated,
  voiceId = ZINE_AUDIO_VOICE_ID,
  probeOnly = false,
  projectId = null,
  shareId = null,
}: ResolveZineChapterAudioParams): Promise<ResolveZineChapterAudioResult> {
  const { cleanedText, hash, storagePath } = await computeChapterAudioKey(rawMarkdown, voiceId);

  if (cleanedText.length < MIN_ZINE_NARRATION_CHARS) {
    throw new Error('Chapter text is too short to narrate.');
  }

  const cachedUrl = sessionUrlCache.get(storagePath);
  if (cachedUrl) {
    return { status: 'ready', audioUrl: cachedUrl, hash, voiceId, cached: true };
  }

  const flightKey = `${storagePath}::${probeOnly ? 'probe' : isAuthenticated ? 'auth' : 'guest'}`;
  const existingFlight = inFlightResolutions.get(flightKey);
  if (existingFlight) {
    return existingFlight;
  }

  const task = (async (): Promise<ResolveZineChapterAudioResult> => {
    let storageProbeError: unknown = null;

    if (storage) {
      try {
        const storageRef = ref(storage, storagePath);
        const audioUrl = await getDownloadURL(storageRef);
        if (audioUrl) {
          sessionUrlCache.set(storagePath, audioUrl);
          return { status: 'ready', audioUrl, hash, voiceId, cached: true };
        }
      } catch (err) {
        storageProbeError = err;
        if (!isObjectNotFoundError(err) && (probeOnly || !isAuthenticated)) {
          throw err;
        }
      }
    }

    if (probeOnly || !isAuthenticated) {
      return { status: 'guest_uncached', hash, voiceId };
    }

    // Authenticated cache miss (or transient Storage probe failure): invoke Cloud Function
    try {
      const synthesize = httpsCallable<
        { text: string; voiceId: string; projectId?: string; shareId?: string },
        { audioUrl: string; hash: string; voiceId: string; cached: boolean; byteLength: number }
      >(functions, 'synthesizeZineAudio', { timeout: 60000 });
      const res = await synthesize({
        text: cleanedText,
        voiceId,
        ...(projectId ? { projectId } : {}),
        ...(shareId ? { shareId } : {}),
      });
      const data = res?.data;
      if (!data?.audioUrl) {
        throw new Error('Audio narration response did not include a playback URL.');
      }
      sessionUrlCache.set(storagePath, data.audioUrl);
      return {
        status: 'ready',
        audioUrl: data.audioUrl,
        hash: data.hash || hash,
        voiceId: data.voiceId || voiceId,
        cached: Boolean(data.cached),
      };
    } catch (fnErr) {
      if (storageProbeError && !isObjectNotFoundError(storageProbeError)) {
        console.warn('[zineAudioService] Storage probe warning before callable error:', storageProbeError);
      }
      throw fnErr;
    }
  })().finally(() => {
    inFlightResolutions.delete(flightKey);
  });

  inFlightResolutions.set(flightKey, task);
  return task;
}
