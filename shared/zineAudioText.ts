/**
 * Pure, dependency-free Zine editorial audio narration normalization, chunking,
 * and content-hashed Storage key helpers.
 *
 * Synced into `functions/src/shared/zineAudioText.ts` during `functions` build
 * so client and backend compute byte-for-byte identical SHA-256 cache keys.
 */

export const ZINE_AUDIO_VOICE_ID = 'en-US-Chirp3-HD-Charon' as const;
export const ALLOWED_ZINE_AUDIO_VOICES = [ZINE_AUDIO_VOICE_ID] as const;
export const ZINE_AUDIO_STORAGE_PREFIX = 'zine-audio' as const;

export const MIN_ZINE_NARRATION_CHARS = 20;
export const MAX_ZINE_NARRATION_INPUT_BYTES = 12_000;
/** Safe margin under Google Cloud TTS's 5,000-byte synchronous SynthesizeSpeech limit. */
export const TTS_MAX_CHUNK_BYTES = 4_500;

/** Official Google Cloud Text-to-Speech Chirp 3: HD list price ($30.00 / 1M characters). */
export const CHIRP3_HD_USD_PER_MILLION_CHARS = 30.0;
export const CHIRP3_HD_USD_PER_CHAR = CHIRP3_HD_USD_PER_MILLION_CHARS / 1_000_000;

export function countUnicodeCodePoints(text: string): number {
  if (!text) return 0;
  return Array.from(text).length;
}

export function countTtsBilledCharacters(chunks: readonly string[]): number {
  if (!Array.isArray(chunks) || chunks.length === 0) return 0;
  let total = 0;
  for (const chunk of chunks) {
    if (typeof chunk === 'string' && chunk.length > 0) {
      total += countUnicodeCodePoints(chunk);
    }
  }
  return total;
}

export function computeChirp3HdCostUsd(characterCount: number): number {
  const safeChars = Math.max(0, Math.floor(Number(characterCount) || 0));
  return Math.round(safeChars * CHIRP3_HD_USD_PER_CHAR * 1_000_000) / 1_000_000;
}

const utf8Encoder = new TextEncoder();

export function utf8ByteLength(text: string): number {
  if (!text) return 0;
  return utf8Encoder.encode(text).length;
}

export function isAllowedZineVoice(voiceId: string): boolean {
  return (ALLOWED_ZINE_AUDIO_VOICES as readonly string[]).includes(voiceId);
}

/**
 * Strips markdown formatting and converts bullets into spaced sentences so
 * Chirp 3: HD reads curated Zine essays with natural editorial cadence.
 */
export function prepareZineNarrationText(rawMarkdown?: string | null): string {
  if (!rawMarkdown || typeof rawMarkdown !== 'string') return '';

  let text = rawMarkdown.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  // Normalize legacy em-dashes and en-dashes for smooth spoken pacing
  text = text.replace(/\s*\u2014\s*/g, ', ');
  text = text.replace(/\u2013/g, '-');

  // Remove HTML tags if any leaked through
  text = text.replace(/<[^>]+>/g, '');

  // Unwrap markdown links: [Label](https://...) -> Label
  text = text.replace(/\[([^\]]+)\]\((?:https?:\/\/|www\.)[^)]+\)/gi, '$1');

  // Strip bare URLs
  text = text.replace(/https?:\/\/\S+/gi, '');

  // Remove markdown heading markers while preserving heading text as its own paragraph
  text = text.replace(/^[ \t]*#{1,6}[ \t]+(.+)$/gm, (_m, heading: string) => {
    const clean = heading.trim();
    if (!clean) return '';
    return /[.!?]$/.test(clean) ? `\n\n${clean}\n\n` : `\n\n${clean}.\n\n`;
  });

  // Remove blockquote markers
  text = text.replace(/^[ \t]*>[ \t]?/gm, '');

  // Strip emphasis, bold, strikethrough, and inline code delimiters
  text = text.replace(/\*\*([^*]+)\*\*/g, '$1');
  text = text.replace(/__([^_]+)__/g, '$1');
  text = text.replace(/~~([^~]+)~~/g, '$1');
  text = text.replace(/`([^`]+)`/g, '$1');
  text = text.replace(/(?<!\w)\*([^*\n]+)\*(?!\w)/g, '$1');
  text = text.replace(/(?<!\w)_([^_\n]+)_(?!\w)/g, '$1');

  // Strip any stray unpaired markdown tokens
  text = text.replace(/\*\*/g, '').replace(/__/g, '').replace(/`/g, '');

  // Convert bullet and numbered list items into cleanly punctuated standalone sentences
  const rawLines = text.split('\n');
  const outBlocks: string[] = [];
  let currentParagraphLines: string[] = [];

  const flushParagraph = () => {
    if (currentParagraphLines.length === 0) return;
    const joined = currentParagraphLines.join(' ').replace(/[ \t]+/g, ' ').trim();
    if (joined) {
      outBlocks.push(joined);
    }
    currentParagraphLines = [];
  };

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushParagraph();
      continue;
    }

    const bulletMatch = trimmed.match(/^(?:[-*\u2022]|\d+\.)[ \t]+(.+)$/);
    if (bulletMatch) {
      flushParagraph();
      const body = bulletMatch[1].replace(/[ \t]+/g, ' ').trim();
      if (body) {
        const punctuated = /[.!?:;]$/.test(body) ? body : `${body}.`;
        outBlocks.push(punctuated);
      }
      continue;
    }

    currentParagraphLines.push(trimmed);
  }
  flushParagraph();

  return outBlocks
    .join('\n\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/ +([,.;:!?])/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function splitLongUnitByWords(unit: string, maxBytes: number): string[] {
  const words = unit.split(/\s+/).filter(Boolean);
  const chunks: string[] = [];
  let current = '';

  for (const word of words) {
    if (utf8ByteLength(word) > maxBytes) {
      if (current) {
        chunks.push(current);
        current = '';
      }
      // Hard slice single pathological token along UTF-8 codepoints
      let slice = '';
      for (const ch of word) {
        if (utf8ByteLength(slice + ch) > maxBytes) {
          if (slice) chunks.push(slice);
          slice = ch;
        } else {
          slice += ch;
        }
      }
      if (slice) current = slice;
      continue;
    }

    const candidate = current ? `${current} ${word}` : word;
    if (utf8ByteLength(candidate) <= maxBytes) {
      current = candidate;
    } else {
      if (current) chunks.push(current);
      current = word;
    }
  }

  if (current) chunks.push(current);
  return chunks;
}

/**
 * Splits cleaned narration text strictly along paragraph -> sentence -> word
 * boundaries so every chunk stays at or below `maxBytes` UTF-8 bytes.
 */
export function chunkNarrationText(
  cleanedText: string,
  maxBytes: number = TTS_MAX_CHUNK_BYTES
): string[] {
  const trimmed = (cleanedText || '').trim();
  if (!trimmed) return [];
  if (utf8ByteLength(trimmed) <= maxBytes) {
    return [trimmed];
  }

  const paragraphs = trimmed.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const atomicUnits: string[] = [];

  for (const paragraph of paragraphs) {
    if (utf8ByteLength(paragraph) <= maxBytes) {
      atomicUnits.push(paragraph);
      continue;
    }
    const sentences = paragraph.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
    for (const sentence of sentences) {
      if (utf8ByteLength(sentence) <= maxBytes) {
        atomicUnits.push(sentence);
      } else {
        atomicUnits.push(...splitLongUnitByWords(sentence, maxBytes));
      }
    }
  }

  const chunks: string[] = [];
  let current = '';

  for (const unit of atomicUnits) {
    const separator = current ? '\n\n' : '';
    const candidate = `${current}${separator}${unit}`;
    if (utf8ByteLength(candidate) <= maxBytes) {
      current = candidate;
    } else {
      if (current) chunks.push(current);
      current = unit;
    }
  }

  if (current) chunks.push(current);
  return chunks;
}

export function buildZineAudioHashInput(
  cleanedText: string,
  voiceId: string = ZINE_AUDIO_VOICE_ID
): string {
  return `${voiceId}\n${cleanedText}`;
}

export function buildZineAudioStoragePath(
  hash: string,
  voiceId: string = ZINE_AUDIO_VOICE_ID
): string {
  return `${ZINE_AUDIO_STORAGE_PREFIX}/${voiceId}/${hash}.mp3`;
}

/**
 * Computes a lowercase 64-character hex SHA-256 digest using Web Crypto
 * (supported natively in modern browsers and Node 22+).
 */
export async function sha256HexBrowser(input: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto subtle.digest is unavailable in this environment.');
  }
  const bytes = utf8Encoder.encode(input);
  const digest = await subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
