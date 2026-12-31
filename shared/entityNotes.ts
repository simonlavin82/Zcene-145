import { INPUT_LIMITS } from './inputLimits';
import { stripSceneNamespace } from './multiSceneUtils';

export const MAX_ENTITY_NOTES_PER_PROJECT = 200;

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
 * Normalizes and deterministically key-sorts an `entityNotes` map
 * (`canonicalEntityId -> plain-text sticky note`), dropping invalid/empty entries
 * and capping at MAX_ENTITY_NOTES_PER_PROJECT.
 */
export function normalizeEntityNotes(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const deduped = new Map<string, string>();
  for (const [rawKey, rawVal] of Object.entries(raw as Record<string, unknown>)) {
    const key = normalizeEntityNoteKey(rawKey);
    const val = normalizeEntityNoteText(rawVal);
    if (!key || !val) continue;
    deduped.set(key, val);
  }
  const sortedEntries = Array.from(deduped.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(0, MAX_ENTITY_NOTES_PER_PROJECT);
  const result: Record<string, string> = {};
  for (const [k, v] of sortedEntries) {
    result[k] = v;
  }
  return result;
}

/**
 * Compares two `entityNotes` maps for canonical equality.
 */
export function areEntityNotesEqual(
  a?: Record<string, string> | null,
  b?: Record<string, string> | null
): boolean {
  const normA = normalizeEntityNotes(a);
  const normB = normalizeEntityNotes(b);
  const keysA = Object.keys(normA);
  const keysB = Object.keys(normB);
  if (keysA.length !== keysB.length) return false;
  for (let i = 0; i < keysA.length; i++) {
    const key = keysA[i];
    if (key !== keysB[i] || normA[key] !== normB[key]) return false;
  }
  return true;
}

/**
 * Prunes sticky notes whose entities no longer exist in any surviving scene node.
 * Preserves notes for artists or labels that survive in another scene.
 */
export function pruneEntityNotes(
  notes: Record<string, string> | null | undefined,
  survivingNodes: ReadonlyArray<{ id?: string; canonicalId?: string; type?: string }> | null | undefined
): Record<string, string> {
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

  const result: Record<string, string> = {};
  for (const key of keys) {
    if (survivingKeys.has(key)) {
      result[key] = normalized[key];
    }
  }
  return result;
}
