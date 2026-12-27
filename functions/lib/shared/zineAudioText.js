"use strict";
/**
 * Pure, dependency-free Zine editorial audio narration normalization, chunking,
 * and content-hashed Storage key helpers.
 *
 * Synced into `functions/src/shared/zineAudioText.ts` during `functions` build
 * so client and backend compute byte-for-byte identical SHA-256 cache keys.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.CHIRP3_HD_USD_PER_CHAR = exports.CHIRP3_HD_USD_PER_MILLION_CHARS = exports.TTS_MAX_CHUNK_BYTES = exports.MAX_ZINE_NARRATION_INPUT_BYTES = exports.MIN_ZINE_NARRATION_CHARS = exports.ZINE_AUDIO_STORAGE_PREFIX = exports.ALLOWED_ZINE_AUDIO_VOICES = exports.ZINE_AUDIO_VOICE_ID = void 0;
exports.countUnicodeCodePoints = countUnicodeCodePoints;
exports.countTtsBilledCharacters = countTtsBilledCharacters;
exports.computeChirp3HdCostUsd = computeChirp3HdCostUsd;
exports.utf8ByteLength = utf8ByteLength;
exports.isAllowedZineVoice = isAllowedZineVoice;
exports.prepareZineNarrationText = prepareZineNarrationText;
exports.chunkNarrationText = chunkNarrationText;
exports.buildZineAudioHashInput = buildZineAudioHashInput;
exports.buildZineAudioStoragePath = buildZineAudioStoragePath;
exports.sha256HexBrowser = sha256HexBrowser;
exports.normalizeMarkdownLineBreaks = normalizeMarkdownLineBreaks;
exports.splitSentencesSafely = splitSentencesSafely;
exports.chunkOversizedProseParagraph = chunkOversizedProseParagraph;
exports.sanitizeZineEditorialMarkdown = sanitizeZineEditorialMarkdown;
exports.extractAllowedZineNarrationTextsFromDoc = extractAllowedZineNarrationTextsFromDoc;
exports.ZINE_AUDIO_VOICE_ID = 'en-US-Chirp3-HD-Charon';
exports.ALLOWED_ZINE_AUDIO_VOICES = [exports.ZINE_AUDIO_VOICE_ID];
exports.ZINE_AUDIO_STORAGE_PREFIX = 'zine-audio';
exports.MIN_ZINE_NARRATION_CHARS = 20;
exports.MAX_ZINE_NARRATION_INPUT_BYTES = 12_000;
/** Safe margin under Google Cloud TTS's 5,000-byte synchronous SynthesizeSpeech limit. */
exports.TTS_MAX_CHUNK_BYTES = 4_500;
/** Official Google Cloud Text-to-Speech Chirp 3: HD list price ($30.00 / 1M characters). */
exports.CHIRP3_HD_USD_PER_MILLION_CHARS = 30.0;
exports.CHIRP3_HD_USD_PER_CHAR = exports.CHIRP3_HD_USD_PER_MILLION_CHARS / 1_000_000;
function countUnicodeCodePoints(text) {
    if (!text)
        return 0;
    return Array.from(text).length;
}
function countTtsBilledCharacters(chunks) {
    if (!Array.isArray(chunks) || chunks.length === 0)
        return 0;
    let total = 0;
    for (const chunk of chunks) {
        if (typeof chunk === 'string' && chunk.length > 0) {
            total += countUnicodeCodePoints(chunk);
        }
    }
    return total;
}
function computeChirp3HdCostUsd(characterCount) {
    const safeChars = Math.max(0, Math.floor(Number(characterCount) || 0));
    return Math.round(safeChars * exports.CHIRP3_HD_USD_PER_CHAR * 1_000_000) / 1_000_000;
}
const utf8Encoder = new TextEncoder();
function utf8ByteLength(text) {
    if (!text)
        return 0;
    return utf8Encoder.encode(text).length;
}
function isAllowedZineVoice(voiceId) {
    return exports.ALLOWED_ZINE_AUDIO_VOICES.includes(voiceId);
}
/**
 * Strips markdown formatting and converts bullets into spaced sentences so
 * Chirp 3: HD reads curated Zine essays with natural editorial cadence.
 */
function prepareZineNarrationText(rawMarkdown) {
    if (!rawMarkdown || typeof rawMarkdown !== 'string')
        return '';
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
    text = text.replace(/^[ \t]*#{1,6}[ \t]+(.+)$/gm, (_m, heading) => {
        const clean = heading.trim();
        if (!clean)
            return '';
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
    const outBlocks = [];
    let currentParagraphLines = [];
    const flushParagraph = () => {
        if (currentParagraphLines.length === 0)
            return;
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
function splitLongUnitByWords(unit, maxBytes) {
    const words = unit.split(/\s+/).filter(Boolean);
    const chunks = [];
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
                    if (slice)
                        chunks.push(slice);
                    slice = ch;
                }
                else {
                    slice += ch;
                }
            }
            if (slice)
                current = slice;
            continue;
        }
        const candidate = current ? `${current} ${word}` : word;
        if (utf8ByteLength(candidate) <= maxBytes) {
            current = candidate;
        }
        else {
            if (current)
                chunks.push(current);
            current = word;
        }
    }
    if (current)
        chunks.push(current);
    return chunks;
}
/**
 * Splits cleaned narration text strictly along paragraph -> sentence -> word
 * boundaries so every chunk stays at or below `maxBytes` UTF-8 bytes.
 */
function chunkNarrationText(cleanedText, maxBytes = exports.TTS_MAX_CHUNK_BYTES) {
    const trimmed = (cleanedText || '').trim();
    if (!trimmed)
        return [];
    if (utf8ByteLength(trimmed) <= maxBytes) {
        return [trimmed];
    }
    const paragraphs = trimmed.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
    const atomicUnits = [];
    for (const paragraph of paragraphs) {
        if (utf8ByteLength(paragraph) <= maxBytes) {
            atomicUnits.push(paragraph);
            continue;
        }
        const sentences = paragraph.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
        for (const sentence of sentences) {
            if (utf8ByteLength(sentence) <= maxBytes) {
                atomicUnits.push(sentence);
            }
            else {
                atomicUnits.push(...splitLongUnitByWords(sentence, maxBytes));
            }
        }
    }
    const chunks = [];
    let current = '';
    for (const unit of atomicUnits) {
        const separator = current ? '\n\n' : '';
        const candidate = `${current}${separator}${unit}`;
        if (utf8ByteLength(candidate) <= maxBytes) {
            current = candidate;
        }
        else {
            if (current)
                chunks.push(current);
            current = unit;
        }
    }
    if (current)
        chunks.push(current);
    return chunks;
}
function buildZineAudioHashInput(cleanedText, voiceId = exports.ZINE_AUDIO_VOICE_ID) {
    return `${voiceId}\n${cleanedText}`;
}
function buildZineAudioStoragePath(hash, voiceId = exports.ZINE_AUDIO_VOICE_ID) {
    return `${exports.ZINE_AUDIO_STORAGE_PREFIX}/${voiceId}/${hash}.mp3`;
}
/**
 * Computes a lowercase 64-character hex SHA-256 digest using Web Crypto
 * (supported natively in modern browsers and Node 22+).
 */
async function sha256HexBrowser(input) {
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
/**
 * Normalizes HTML line breaks (<br>, <br/>, <br />, </br>) and consecutive
 * HTML break sequences into clean markdown paragraph breaks (\n\n).
 */
function normalizeMarkdownLineBreaks(text) {
    if (!text || typeof text !== 'string')
        return '';
    return text
        .replace(/(?:[ \t]*<\/?br\s*\/?>[ \t]*[\r\n]*)+/gi, '\n\n')
        .replace(/\n{3,}/g, '\n\n');
}
const PROTECTED_SENTENCE_ABBREVS = new Set([
    'mr', 'mrs', 'ms', 'dr', 'prof', 'sr', 'jr', 'st', 'mt',
    'bros', 'inc', 'ltd', 'co', 'corp', 'vs', 'etc', 'no', 'vol', 'pt', 'ft', 'feat',
    'jan', 'feb', 'mar', 'apr', 'aug', 'sep', 'sept', 'oct', 'nov', 'dec',
    'al', 'ed', 'eds', 'fig', 'est', 'approx',
]);
function findInlineMarkdownSpans(text) {
    const spans = [];
    const len = text.length;
    let i = 0;
    while (i < len) {
        if (text[i] === '*' && text[i + 1] === '*') {
            if (i + 2 < len && !/\s/.test(text[i + 2])) {
                let j = i + 2;
                let closeIdx = -1;
                while (j < len - 1) {
                    if (text[j] === '*' && text[j + 1] === '*' && !/\s/.test(text[j - 1])) {
                        closeIdx = j + 2;
                        while (closeIdx < len && text[closeIdx] === '*')
                            closeIdx++;
                        break;
                    }
                    j++;
                }
                if (closeIdx !== -1) {
                    spans.push([i, closeIdx]);
                    i = closeIdx;
                    continue;
                }
            }
            i += 2;
            continue;
        }
        if (text[i] === '*' && text[i + 1] !== '*') {
            if (i + 1 < len && !/\s/.test(text[i + 1])) {
                let j = i + 1;
                let closeIdx = -1;
                while (j < len) {
                    if (text[j] === '*' && text[j + 1] !== '*' && text[j - 1] !== '*' && !/\s/.test(text[j - 1])) {
                        closeIdx = j + 1;
                        break;
                    }
                    j++;
                }
                if (closeIdx !== -1) {
                    spans.push([i, closeIdx]);
                    i = closeIdx;
                    continue;
                }
            }
        }
        i++;
    }
    return spans;
}
/**
 * Abbreviation-safe & Markdown-span-safe sentence splitter shared between
 * the Zine reader and backend TTS verification so chapter hashes match exactly.
 */
function splitSentencesSafely(text) {
    const trimmed = (text || '').trim();
    if (!trimmed)
        return [];
    const inlineSpans = findInlineMarkdownSpans(trimmed);
    const sentences = [];
    let start = 0;
    for (let i = 0; i < trimmed.length; i++) {
        const ch = trimmed[i];
        if (ch !== '.' && ch !== '!' && ch !== '?')
            continue;
        if (ch === '.' && (trimmed[i + 1] === '.' || (i > 0 && trimmed[i - 1] === '.')))
            continue;
        if (ch === '.' && i > 0 && /\d/.test(trimmed[i - 1]) && /\d/.test(trimmed[i + 1] || ''))
            continue;
        let end = i + 1;
        while (end < trimmed.length && /["'”’)\]*_]/.test(trimmed[end])) {
            end++;
        }
        if (inlineSpans.some(([spanStart, spanEnd]) => i >= spanStart && end < spanEnd)) {
            continue;
        }
        if (end >= trimmed.length)
            break;
        if (!/[ \t]/.test(trimmed[end]))
            continue;
        let nextStart = end;
        while (nextStart < trimmed.length && /[ \t]/.test(trimmed[nextStart])) {
            nextStart++;
        }
        if (nextStart >= trimmed.length)
            break;
        const nextCharSlice = trimmed.slice(nextStart, nextStart + 4);
        if (!/^(?:[*_"'“‘(\[]*[A-Z0-9])/.test(nextCharSlice))
            continue;
        if (ch === '.') {
            const beforeDot = trimmed.slice(start, i + 1).replace(/[*_"'“‘(\[]+/g, '');
            if (/(?:^|[\s(\-\u2014/])(?:[A-Za-z]\.){2,}$/.test(beforeDot))
                continue;
            if (/(?:^|[\s(\-\u2014/])[A-Z]\.$/.test(beforeDot))
                continue;
            const wordMatch = beforeDot.match(/([A-Za-z]+)\.$/);
            if (wordMatch && PROTECTED_SENTENCE_ABBREVS.has(wordMatch[1].toLowerCase()))
                continue;
        }
        const chunk = trimmed.slice(start, end).trim();
        if (chunk)
            sentences.push(chunk);
        start = nextStart;
        i = nextStart - 1;
    }
    const tail = trimmed.slice(start).trim();
    if (tail)
        sentences.push(tail);
    return sentences;
}
/**
 * Threshold-gated wall-of-text chunker (> 480 chars AND >= 5 sentences).
 */
function chunkOversizedProseParagraph(paragraph) {
    const trimmed = (paragraph || '').trim();
    if (!trimmed || trimmed.length <= 480)
        return trimmed;
    if (/^(?:#{1,6}\s|[-*•]\s|\d+\.\s|>)/.test(trimmed))
        return trimmed;
    const sentences = splitSentencesSafely(trimmed);
    if (sentences.length < 5)
        return trimmed;
    const chunkCount = Math.ceil(sentences.length / 3);
    const baseSize = Math.floor(sentences.length / chunkCount);
    const remainder = sentences.length % chunkCount;
    const chunks = [];
    let cursor = 0;
    for (let idx = 0; idx < chunkCount; idx++) {
        const size = baseSize + (idx < remainder ? 1 : 0);
        chunks.push(sentences.slice(cursor, cursor + size).join(' '));
        cursor += size;
    }
    return chunks.join('\n\n');
}
/**
 * Full read-time Zine editorial markdown sanitizer & flattened-essay recovery.
 * Shared 1:1 between DetailsPanel.tsx and synthesizeZineAudio.ts so server-side
 * chapter verification matches frontend narration payloads byte-for-byte.
 */
function sanitizeZineEditorialMarkdown(rawText, nodeCount) {
    if (!rawText)
        return '';
    let sanitized = normalizeMarkdownLineBreaks(rawText).replace(/\r\n/g, '\n');
    sanitized = sanitized.replace(/^[ \t]*([•\-\*])[ \t]+/gm, '- ');
    sanitized = sanitized.replace(/(^|\n)([ \t]*-[ \t]*)[\n]+[ \t]*/g, '$1$2');
    const rawLines = sanitized.split('\n').filter((line) => {
        const isFallback = (!rawText && (nodeCount === 1 || nodeCount === 2));
        if (isFallback && line.trim().startsWith('['))
            return false;
        return true;
    });
    const isBulletLine = (l) => /^[ \t]*- /.test(l);
    const structuredLines = [];
    for (let i = 0; i < rawLines.length; i++) {
        const line = rawLines[i];
        const trimmed = line.trim();
        const prev = structuredLines.length > 0 ? structuredLines[structuredLines.length - 1] : '';
        const prevTrimmed = prev.trim();
        if (!trimmed) {
            if (prevTrimmed !== '')
                structuredLines.push('');
            continue;
        }
        if (isBulletLine(line)) {
            if (prevTrimmed !== '' && !isBulletLine(prev)) {
                structuredLines.push('');
            }
            const bulletBody = line.replace(/^[ \t]*- /, '').trim();
            if (bulletBody.length > 280) {
                const sentences = splitSentencesSafely(bulletBody);
                if (sentences.length >= 3) {
                    const keepCount = sentences[0].length >= 90 || sentences[0].length + sentences[1].length > 240
                        ? 1
                        : 2;
                    const keptBullet = `- ${sentences.slice(0, keepCount).join(' ')}`;
                    const poppedProse = chunkOversizedProseParagraph(sentences.slice(keepCount).join(' '));
                    structuredLines.push(keptBullet);
                    if (poppedProse) {
                        structuredLines.push('');
                        structuredLines.push(poppedProse);
                    }
                    continue;
                }
            }
            structuredLines.push(`- ${bulletBody}`);
        }
        else {
            if (prevTrimmed !== '' && isBulletLine(prev)) {
                structuredLines.push('');
            }
            structuredLines.push(chunkOversizedProseParagraph(trimmed));
        }
    }
    return structuredLines
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .replace(/(\*\*[^*\n]*[^.*\s]\.\*\*)\.(?!\.)/g, '$1')
        .trim();
}
function parseMaybeJsonObject(raw) {
    if (!raw)
        return null;
    if (typeof raw === 'string') {
        try {
            return JSON.parse(raw);
        }
        catch {
            return null;
        }
    }
    return typeof raw === 'object' ? raw : null;
}
/**
 * Extracts the exact set of normalized narration chapter strings permitted for
 * cold Chirp 3: HD synthesis from a Firestore project or sharedZcenes document.
 * Matches DetailsPanel.tsx's buildZineAudioChapters + sanitizeZineEditorialMarkdown pipeline.
 */
function extractAllowedZineNarrationTextsFromDoc(docData) {
    const allowed = new Set();
    if (!docData || typeof docData !== 'object')
        return allowed;
    const addCandidate = (rawText, nodeCount) => {
        if (typeof rawText !== 'string' || rawText.trim().length < exports.MIN_ZINE_NARRATION_CHARS)
            return;
        const sanitizedMd = sanitizeZineEditorialMarkdown(rawText, nodeCount);
        if (sanitizedMd.trim().length >= exports.MIN_ZINE_NARRATION_CHARS) {
            const preparedSanitized = prepareZineNarrationText(sanitizedMd);
            if (preparedSanitized.length >= exports.MIN_ZINE_NARRATION_CHARS) {
                allowed.add(preparedSanitized);
            }
        }
        const preparedRaw = prepareZineNarrationText(rawText);
        if (preparedRaw.length >= exports.MIN_ZINE_NARRATION_CHARS) {
            allowed.add(preparedRaw);
        }
    };
    const parsedGraph = parseMaybeJsonObject(docData.graphData);
    const rootGraphNodeCount = Array.isArray(parsedGraph?.nodes) ? parsedGraph.nodes.length : undefined;
    addCandidate(docData.overarchingRationale);
    addCandidate(docData.synthesisRationale, rootGraphNodeCount);
    if (parsedGraph && typeof parsedGraph === 'object') {
        addCandidate(parsedGraph.synthesisRationale, rootGraphNodeCount);
    }
    const parsedScenes = parseMaybeJsonObject(docData.scenes);
    if (Array.isArray(parsedScenes)) {
        for (const scene of parsedScenes) {
            if (!scene || typeof scene !== 'object')
                continue;
            const sceneGraph = parseMaybeJsonObject(scene.graphData);
            const sceneNodeCount = Array.isArray(sceneGraph?.nodes) ? sceneGraph.nodes.length : undefined;
            addCandidate(scene.synthesisRationale, sceneNodeCount);
            if (sceneGraph && typeof sceneGraph === 'object') {
                addCandidate(sceneGraph.synthesisRationale, sceneNodeCount);
            }
        }
    }
    return allowed;
}
//# sourceMappingURL=zineAudioText.js.map