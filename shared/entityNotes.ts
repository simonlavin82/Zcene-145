import { INPUT_LIMITS } from './inputLimits';
import { stripSceneNamespace } from './multiSceneUtils';
import {
  DEFAULT_STICKY_NOTE_COLOR,
  normalizeStickyNoteColor,
  type StickyNoteColorKey,
} from './stickyNoteColors';

export const MAX_ENTITY_NOTES_PER_PROJECT = 200;

export interface EntityNoteRecord {
  text: string;
  color?: StickyNoteColorKey;
}

export type EntityNoteValue = string | EntityNoteRecord;

export type EntityNotesMap = Record<string, EntityNoteValue>;

export interface ResolvedEntityNote {
  text: string;
  color: StickyNoteColorKey;
}

/**
 * Normalizes a raw node or entity identifier into a canonical un-namespaced
 * lowercase key matching `pinnedNodes` and deduplicated Deep Cuts / Zine cards.
 */
export function normalizeEntityNoteKey(rawId: unknown): string {
  if (typeof rawId !== 'string') return '';
  return stripSceneNamespace(rawId).trim().toLowerCase();
}

/**
 * Normalizes a single per-entity sticky note string.
 * Plain text only: strips control chars (preserving newlines), converts tabs to spaces,
 * collapses 3+ consecutive newlines, trims, and clamps to INPUT_LIMITS.ENTITY_NOTE (280).
 * Returns undefined when empty.
 */
export function normalizeEntityNoteText(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\t/g, ' ')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, INPUT_LIMITS.ENTITY_NOTE)
    .trim();
  return cleaned.length > 0 ? cleaned : undefined;
}

/**
 * Resolves either a legacy plain-string note or a structured `{ text, color? }` note record
 * into canonical `{ text, color }`. Returns undefined when empty or invalid.
 */
export function resolveEntityNote(raw: unknown): ResolvedEntityNote | undefined {
  if (typeof raw === 'string') {
    const text = normalizeEntityNoteText(raw);
    return text ? { text, color: DEFAULT_STICKY_NOTE_COLOR } : undefined;
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const text = normalizeEntityNoteText((raw as { text?: unknown }).text);
    if (!text) return undefined;
    const color = normalizeStickyNoteColor((raw as { color?: unknown }).color);
    return { text, color };
  }
  return undefined;
}

/**
 * Serializes a note using Option A backward-compatible format:
 * - Default `yellow` persists as a plain string.
 * - Non-default colors persist as `{ text, color }`.
 */
export function serializeEntityNote(
  rawText: unknown,
  rawColor?: unknown
): EntityNoteValue | undefined {
  const text = normalizeEntityNoteText(rawText);
  if (!text) return undefined;
  const color = normalizeStickyNoteColor(rawColor);
  if (color === DEFAULT_STICKY_NOTE_COLOR) {
    return text;
  }
  return { text, color };
}

/**
 * Normalizes and deterministically key-sorts an `entityNotes` map
 * (`canonicalEntityId -> plain-text string | { text, color }`), dropping invalid/empty
 * entries and capping at MAX_ENTITY_NOTES_PER_PROJECT.
 */
export function normalizeEntityNotes(raw: unknown): EntityNotesMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const deduped = new Map<string, EntityNoteValue>();
  for (const [rawKey, rawVal] of Object.entries(raw as Record<string, unknown>)) {
    const key = normalizeEntityNoteKey(rawKey);
    const resolved = resolveEntityNote(rawVal);
    if (!key || !resolved) continue;
    const serialized = serializeEntityNote(resolved.text, resolved.color);
    if (serialized !== undefined) {
      deduped.set(key, serialized);
    }
  }
  const sortedEntries = Array.from(deduped.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(0, MAX_ENTITY_NOTES_PER_PROJECT);
  const result: EntityNotesMap = {};
  for (const [k, v] of sortedEntries) {
    result[k] = v;
  }
  return result;
}

export const sanitizeEntityNotes = normalizeEntityNotes;

/**
 * Compares two `entityNotes` maps for canonical equality across both text and color.
 */
export function areEntityNotesEqual(
  a?: EntityNotesMap | null,
  b?: EntityNotesMap | null
): boolean {
  const normA = normalizeEntityNotes(a);
  const normB = normalizeEntityNotes(b);
  const keysA = Object.keys(normA);
  const keysB = Object.keys(normB);
  if (keysA.length !== keysB.length) return false;
  for (let i = 0; i < keysA.length; i++) {
    const key = keysA[i];
    if (key !== keysB[i]) return false;
    const resA = resolveEntityNote(normA[key]);
    const resB = resolveEntityNote(normB[key]);
    if (!resA || !resB) return false;
    if (resA.text !== resB.text || resA.color !== resB.color) return false;
  }
  return true;
}

/**
 * Prunes sticky notes whose entities no longer exist in any surviving scene node.
 * Preserves notes (including color) for artists or labels that survive in another scene.
 */
export function pruneEntityNotes(
  notes: EntityNotesMap | null | undefined,
  survivingNodes: ReadonlyArray<{ id?: string; canonicalId?: string; type?: string }> | null | undefined
): EntityNotesMap {
  const normalized = normalizeEntityNotes(notes);
  if (!survivingNodes || survivingNodes.length === 0) return {};
  const keys = Object.keys(normalized);
  if (keys.length === 0) return {};

  const survivingKeys = new Set<string>();
  for (const node of survivingNodes) {
    if (!node) continue;
    if (node.type && node.type !== 'artist' && node.type !== 'label') continue;
    const primaryKey = normalizeEntityNoteKey(node.canonicalId || node.id);
    if (primaryKey) survivingKeys.add(primaryKey);
    const idKey = normalizeEntityNoteKey(node.id);
    if (idKey) survivingKeys.add(idKey);
  }

  const result: EntityNotesMap = {};
  for (const key of keys) {
    if (survivingKeys.has(key)) {
      result[key] = normalized[key];
    }
  }
  return result;
}
