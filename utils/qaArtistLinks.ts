import { Node, NodeDetails } from '../types';
import {
  stripSceneNamespace,
  normalizeCanonicalEntityId,
} from '../shared/multiSceneUtils';
import {
  normalizeArtistId,
  cleanArtistDisplayName,
  isNodeInSeedList,
} from '../services/artistCacheService';

export interface QaArtistLinkEntry {
  displayName: string;
  foldedName: string;
  node: Node;
  canonicalKey: string;
}

export type QaMessageToken =
  | { type: 'text'; text: string }
  | { type: 'artist'; text: string; node: Node };

export interface BuildQaArtistLinkIndexParams {
  artistGraphNodes: Node[];
  currentNode: Node;
  activeSceneId?: string;
  detailsCache?: Map<string, NodeDetails>;
  dimmedSceneIds?: string[];
  dimmedDuplicateNodeIds?: Set<string>;
  activeFilters?: Record<string, boolean>;
  seedArtists?: string[];
}

const ALPHA_NUM_REGEX = /[\p{L}\p{N}]/u;
const COMBINING_MARK_REGEX = /[\u0300-\u036f]/g;

/**
 * Removes combining diacritic marks while preserving exact uppercase/lowercase casing
 * so "Sigur Ros" matches "Sigur Rós" while lowercase prose words ("blur", "pulp", "muse")
 * never falsely match capitalized band names.
 */
export function foldDiacriticsPreservingCase(value: string): string {
  return (value || '').normalize('NFD').replace(COMBINING_MARK_REGEX, '');
}

const resolveNodeSceneKey = (node: Node | null | undefined): string | undefined => {
  if (!node) return undefined;
  if (typeof node.sceneId === 'string' && node.sceneId.trim()) {
    return node.sceneId.trim().toLowerCase();
  }
  const match = String(node.id || '').match(/^(scene-\d+)::/i);
  return match ? match[1].toLowerCase() : undefined;
};

const isOwnSceneRootNode = (node: Node, seedArtists: string[] = []): boolean => {
  if (typeof node.isSceneSeed === 'boolean') return node.isSceneSeed;
  if (typeof node.isSeed === 'boolean') return node.isSeed;
  const raw = stripSceneNamespace(node.canonicalId || node.id || node.label || '');
  return seedArtists.length > 0 ? isNodeInSeedList(raw, seedArtists) : false;
};

const resolveNodeDetails = (
  node: Node,
  detailsCache?: Map<string, NodeDetails>
): NodeDetails | undefined => {
  if (!detailsCache || detailsCache.size === 0) return undefined;
  const rawCanon = stripSceneNamespace(node.canonicalId || node.id || '');
  const candidates = [
    node.id,
    String(node.id || '').toLowerCase(),
    rawCanon,
    rawCanon.toLowerCase(),
    normalizeArtistId(rawCanon),
  ].filter(Boolean) as string[];
  for (const key of candidates) {
    const found = detailsCache.get(key);
    if (found) return found;
  }
  return undefined;
};

/**
 * Builds a longest-match-first index of on-board artist targets for Q&A auto-linking.
 * Excludes the currently open artist, deduplicates multi-scene copies by preferring
 * non-dimmed/non-filtered primary nodes (own-scene Root -> current scene -> earliest scene),
 * and preserves a Deep Cuts-first fallback if an artist's only scene is dimmed or filtered out.
 */
export function buildQaArtistLinkIndex({
  artistGraphNodes,
  currentNode,
  activeSceneId,
  detailsCache,
  dimmedSceneIds = [],
  dimmedDuplicateNodeIds,
  activeFilters,
  seedArtists = [],
}: BuildQaArtistLinkIndexParams): QaArtistLinkEntry[] {
  if (!Array.isArray(artistGraphNodes) || artistGraphNodes.length === 0 || !currentNode) {
    return [];
  }

  const currentDetails = resolveNodeDetails(currentNode, detailsCache);
  const currentRawCanon = stripSceneNamespace(currentNode.canonicalId || currentNode.id || '');
  const currentCanonKey = normalizeCanonicalEntityId(currentRawCanon);
  const currentNormId = normalizeArtistId(currentRawCanon);
  const currentLabelNorm = normalizeArtistId(cleanArtistDisplayName(currentNode.label || ''));
  const currentDetailsNameNorm = normalizeArtistId(
    cleanArtistDisplayName(currentDetails?.details?.artist || '')
  );

  const isSelfNode = (candidate: Node): boolean => {
    const rawCanon = stripSceneNamespace(candidate.canonicalId || candidate.id || '');
    const candCanonKey = normalizeCanonicalEntityId(rawCanon);
    const candNormId = normalizeArtistId(rawCanon);
    const candLabelNorm = normalizeArtistId(cleanArtistDisplayName(candidate.label || ''));
    if (currentCanonKey && candCanonKey && candCanonKey === currentCanonKey) return true;
    if (currentNormId && candNormId && candNormId === currentNormId) return true;
    if (currentLabelNorm && candLabelNorm && candLabelNorm === currentLabelNorm) return true;
    if (currentDetailsNameNorm && candLabelNorm && candLabelNorm === currentDetailsNameNorm) return true;
    return false;
  };

  const dimmedSceneSet = new Set(
    dimmedSceneIds.map((s) => String(s || '').trim().toLowerCase()).filter(Boolean)
  );
  const dimmedDupSet = new Set(
    Array.from(dimmedDuplicateNodeIds || [])
      .map((id) => String(id || '').trim().toLowerCase())
      .filter(Boolean)
  );

  const groups = new Map<string, Node[]>();
  for (const candidate of artistGraphNodes) {
    if (!candidate || candidate.type !== 'artist') continue;
    if (isSelfNode(candidate)) continue;
    const rawCanon = stripSceneNamespace(candidate.canonicalId || candidate.id || '');
    const key =
      normalizeCanonicalEntityId(rawCanon) ||
      normalizeArtistId(candidate.label || candidate.id || '');
    if (!key) continue;
    const list = groups.get(key);
    if (list) {
      list.push(candidate);
    } else {
      groups.set(key, [candidate]);
    }
  }

  const preferredSceneKey =
    resolveNodeSceneKey(currentNode) ||
    (typeof activeSceneId === 'string' && activeSceneId.trim()
      ? activeSceneId.trim().toLowerCase()
      : undefined);

  const entries: QaArtistLinkEntry[] = [];
  const seenFoldedNames = new Set<string>();

  groups.forEach((copies, canonicalKey) => {
    const visibleCopies = copies.filter((copy) => {
      const sceneKey = resolveNodeSceneKey(copy);
      if (sceneKey && dimmedSceneSet.has(sceneKey)) return false;
      const copyIdLower = String(copy.id || '').trim().toLowerCase();
      if (copyIdLower && dimmedDupSet.has(copyIdLower)) return false;
      if (activeFilters) {
        const ownRoot = isOwnSceneRootNode(copy, seedArtists);
        if (ownRoot ? activeFilters.seed === false : activeFilters.recommended === false) {
          return false;
        }
      }
      return true;
    });

    // Deep Cuts-first fallback: if every copy is dimmed or filtered out on the canvas,
    // keep the canonical primary node clickable so the user can still jump to its Deep Cut.
    const pool = visibleCopies.length > 0 ? visibleCopies : copies;

    const sorted = [...pool].sort((a, b) => {
      const aDimDup = dimmedDupSet.has(String(a.id || '').trim().toLowerCase()) ? 1 : 0;
      const bDimDup = dimmedDupSet.has(String(b.id || '').trim().toLowerCase()) ? 1 : 0;
      if (aDimDup !== bDimDup) return aDimDup - bDimDup;
      const aRoot = isOwnSceneRootNode(a, seedArtists) ? 0 : 1;
      const bRoot = isOwnSceneRootNode(b, seedArtists) ? 0 : 1;
      if (aRoot !== bRoot) return aRoot - bRoot;
      if (preferredSceneKey) {
        const aPref = resolveNodeSceneKey(a) === preferredSceneKey ? 0 : 1;
        const bPref = resolveNodeSceneKey(b) === preferredSceneKey ? 0 : 1;
        if (aPref !== bPref) return aPref - bPref;
      }
      return (a.sceneIndex ?? 999) - (b.sceneIndex ?? 999);
    });

    const bestNode = sorted[0];
    if (!bestNode) return;

    const details = resolveNodeDetails(bestNode, detailsCache);
    const candidateNames = [
      details?.details?.artist ? cleanArtistDisplayName(details.details.artist) : '',
      bestNode.label ? cleanArtistDisplayName(bestNode.label) : '',
    ].filter((name) => name.trim().length >= 2);

    for (const rawName of candidateNames) {
      const displayName = rawName.trim();
      const foldedName = foldDiacriticsPreservingCase(displayName);
      if (foldedName.length < 2 || seenFoldedNames.has(foldedName)) continue;
      seenFoldedNames.add(foldedName);
      entries.push({
        displayName,
        foldedName,
        node: bestNode,
        canonicalKey,
      });
    }
  });

  entries.sort((a, b) => b.foldedName.length - a.foldedName.length);
  return entries;
}

const isPossessiveSuffixAt = (foldedText: string, index: number): boolean => {
  const quote = foldedText[index];
  if (quote !== "'" && quote !== '’') return false;
  const afterQuote = foldedText[index + 1];
  if (afterQuote !== 's' && afterQuote !== 'S') return false;
  const afterPossessive = foldedText[index + 2];
  return afterPossessive === undefined || !ALPHA_NUM_REGEX.test(afterPossessive);
};

/**
 * Tokenizes plain-text Q&A assistant replies into plain text and clickable on-board artist segments.
 * Preserves original text diacritics verbatim while enforcing strict case-sensitive matching,
 * longest-match-first precedence, Unicode/punctuation-safe boundaries, possessive support,
 * and first-mention-only linking per canonical artist per message.
 */
export function tokenizeQaMessageWithArtistLinks(
  text: string,
  entries: QaArtistLinkEntry[]
): QaMessageToken[] {
  if (!text) return [];
  if (!entries || entries.length === 0) return [{ type: 'text', text }];

  const foldedChars: string[] = [];
  const foldedStartMap: number[] = [];
  const foldedEndMap: number[] = [];

  let origOffset = 0;
  for (const cp of text) {
    const nextOffset = origOffset + cp.length;
    const foldedCp = cp.normalize('NFD').replace(COMBINING_MARK_REGEX, '');
    if (foldedCp.length === 0) {
      if (foldedEndMap.length > 0) {
        foldedEndMap[foldedEndMap.length - 1] = nextOffset;
      }
    } else {
      for (const ch of foldedCp) {
        foldedChars.push(ch);
        foldedStartMap.push(origOffset);
        foldedEndMap.push(nextOffset);
      }
    }
    origOffset = nextOffset;
  }

  const foldedText = foldedChars.join('');
  const tokens: QaMessageToken[] = [];
  const linkedCanonicalKeys = new Set<string>();
  let cursorOrig = 0;
  let i = 0;

  while (i < foldedText.length) {
    const prevFoldedChar = i > 0 ? foldedText[i - 1] : undefined;
    const hasValidLeftBoundary =
      prevFoldedChar === undefined || !ALPHA_NUM_REGEX.test(prevFoldedChar);

    if (hasValidLeftBoundary) {
      let matchedEntry: QaArtistLinkEntry | null = null;
      for (const entry of entries) {
        const len = entry.foldedName.length;
        if (i + len > foldedText.length) continue;
        if (!foldedText.startsWith(entry.foldedName, i)) continue;
        const nextFoldedChar = foldedText[i + len];
        const hasValidRightBoundary =
          nextFoldedChar === undefined ||
          !ALPHA_NUM_REGEX.test(nextFoldedChar) ||
          isPossessiveSuffixAt(foldedText, i + len);
        if (hasValidRightBoundary) {
          matchedEntry = entry;
          break;
        }
      }

      if (matchedEntry) {
        const matchLen = matchedEntry.foldedName.length;
        if (linkedCanonicalKeys.has(matchedEntry.canonicalKey)) {
          // Consume the full longest-match span as plain text so repeats never fall through to shorter substrings
          i += matchLen;
          continue;
        }
        linkedCanonicalKeys.add(matchedEntry.canonicalKey);
        const matchStartOrig = foldedStartMap[i];
        const matchEndOrig = foldedEndMap[i + matchLen - 1];
        if (matchStartOrig > cursorOrig) {
          tokens.push({ type: 'text', text: text.slice(cursorOrig, matchStartOrig) });
        }
        tokens.push({
          type: 'artist',
          text: text.slice(matchStartOrig, matchEndOrig),
          node: matchedEntry.node,
        });
        cursorOrig = matchEndOrig;
        i += matchLen;
        continue;
      }
    }

    i += 1;
  }

  if (cursorOrig < text.length) {
    tokens.push({ type: 'text', text: text.slice(cursorOrig) });
  }

  // Coalesce adjacent plain-text tokens
  const merged: QaMessageToken[] = [];
  for (const tok of tokens) {
    const prev = merged[merged.length - 1];
    if (tok.type === 'text' && prev?.type === 'text') {
      prev.text += tok.text;
    } else {
      merged.push(tok);
    }
  }
  return merged;
}
