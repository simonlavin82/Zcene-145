import {
  cleanCanonicalLabelDisplayName,
  normalizeCanonicalLabelId,
} from './labelNormalization';
import { stripCountrySlug } from './isoCountries';

/**
 * Pure, dependency-free project-level music ontology engine (v50.1).
 *
 * Strictly zero Node, React, or Firestore imports so Vite and Cloud Functions
 * share the exact same deterministic derivation logic.
 *
 * Column 2 Tabula Rasa Invariant:
 *   This module MUST NEVER be imported by executeCurationPipeline.ts or
 *   generateGraphDataBackend. Tier 1 global assets store only objective entity
 *   facts; all cross-entity intersections are derived ephemerally at project level.
 */

export type OntologyReceiptType =
  | 'shared_member'
  | 'artist_founded_label'
  | 'member_produced_artist'
  | 'shared_producer'
  | 'label_family';

export interface OntologyReceipt {
  id: string;
  type: OntologyReceiptType;
  priority: number;
  entityAId: string;
  entityAName: string;
  entityAType: 'artist' | 'label';
  entityBId: string;
  entityBName: string;
  entityBType: 'artist' | 'label';
  viaSlug: string;
  viaLabel: string;
  isCrossScene: boolean;
  summary: string;
}

export interface MarkerLineageReceipt {
  type: 'shared_member' | 'shared_producer' | 'member_produced_artist' | 'artist_founded_label';
  viaSlug: string;
  viaName: string;
  label: string;
}

export interface MarkerLabelFamilyMatch {
  matched: boolean;
  isFamilyMatch: boolean;
  viaParentName?: string;
  matchedLabelName?: string;
  tooltip?: string;
}

export interface MarkerOntologyMatchResult {
  labelMatch: MarkerLabelFamilyMatch;
  lineageHits: MarkerLineageReceipt[];
}

export interface ComputeProjectOntologyReceiptsParams {
  nodes: any[];
  detailsCache: Map<string, any> | Record<string, any> | [string, any][] | null | undefined;
  scenes?: any[];
  maxReceipts?: number;
  prioritizeCrossScene?: boolean;
}

export interface EvaluateMarkerOntologyMatchParams {
  profile: {
    name?: string;
    favoriteLabel?: string;
    seedArtistId?: string;
    lineageMembers?: Array<{ slug: string; name: string }>;
    lineageProducers?: Array<{ slug: string; name: string }>;
  };
  currentNodeId: string;
  currentNodeName?: string;
  currentDetails: any;
  connectedLabelNames: string[];
  detailsCache?: Map<string, any> | Record<string, any> | [string, any][] | null;
  graphNodes?: any[];
}

const SCENE_NAMESPACE_PREFIX_RE = /^scene-\d+::/i;
const MAX_ERA_SPAN_FOR_PERSON_MATCH = 55;

const PERSON_PLACEHOLDER_STOPWORDS = new Set<string>([
  'self',
  'self-produced',
  'various',
  'various-artists',
  'unknown',
  'none',
  'n-a',
  'anonymous',
  'session-musicians',
  'session-musician',
  'touring-members',
  'touring-member',
  'backing-band',
  'live-band',
  'studio-band',
  'multiple-producers',
  'co-produced',
  'the-band',
  'lead-vocals',
  'vocals',
  'guitar',
  'bass',
  'drums',
  'producer',
  'co-founder',
  'founder',
  'executive',
  'independent',
  'unsigned',
  'diy',
  'uncredited',
  'tbd',
  'misc',
]);

const GENERIC_MULTIWORD_STOPWORDS = new Set<string>([
  'self-produced',
  'various-artists',
  'session-musicians',
  'session-musician',
  'touring-members',
  'touring-member',
  'backing-band',
  'live-band',
  'studio-band',
  'multiple-producers',
  'co-produced',
  'the-band',
  'lead-vocals',
  'backing-vocals',
  'rhythm-guitar',
  'lead-guitar',
  'bass-guitar',
  'drum-machine',
  'co-founder',
  'record-producer',
  'executive-producer',
  'additional-musicians',
  'guest-musicians',
  'studio-musicians',
  'full-band',
  'the-artist',
  'not-available',
  'not-applicable',
  'no-producer',
  'unknown-producer',
  'unknown-artist',
  'unknown-founder',
  'original-lineup',
  'current-lineup',
  'past-members',
  'former-members',
]);

const LABEL_PLACEHOLDER_STOPWORDS = new Set<string>([
  'independent',
  'self-released',
  'self released',
  'none',
  'unknown',
  'n/a',
  'na',
  'unsigned',
  'diy',
  'various',
  'not available',
  'not applicable',
  'private',
  'own label',
  'self',
]);

/**
 * Major conglomerate umbrella parents: direct parent/sub-imprint links are allowed
 * when the parent label itself is on the map, but sibling-label links under these
 * umbrellas are suppressed to prevent noisy false positives across unrelated genres.
 */
export const MAJOR_UMBRELLA_PARENTS = new Set<string>([
  'universal-music-group',
  'universal',
  'sony-music',
  'sony',
  'sony-bmg',
  'warner-music-group',
  'warner-bros',
  'warner-brothers',
  'warner',
  'emi',
  'bmg',
  'polygram',
]);

function stripSceneNamespaceLocal(raw: string): string {
  return String(raw || '').replace(SCENE_NAMESPACE_PREFIX_RE, '').trim();
}

function toAsciiSlug(raw: string): string {
  return String(raw || '')
    .replace(/[ðđ]/g, 'd')
    .replace(/[ÐĐ]/g, 'D')
    .replace(/[ø]/g, 'o')
    .replace(/[Ø]/g, 'O')
    .replace(/[ł]/g, 'l')
    .replace(/[Ł]/g, 'L')
    .replace(/[ß]/g, 'ss')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’‘"`]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function titleCaseFromSlug(slug: string): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map((part) => (part.length === 1 ? part.toUpperCase() : part.charAt(0).toUpperCase() + part.slice(1)))
    .join(' ');
}

function extractRawString(entry: unknown): string {
  if (typeof entry === 'string') return entry;
  if (entry && typeof entry === 'object' && typeof (entry as any).name === 'string') {
    return (entry as any).name;
  }
  return '';
}

/**
 * Strips parenthetical roles/dates, citation markers, and trailing role clauses
 * from a raw member, producer, or founder string.
 */
export function extractPersonDisplayName(raw: string): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/\[\s*\d+(?:\s*,\s*\d+)*\s*\]/g, '')
    .replace(/\[\s*(?:cite|citation)[^\]]*\]/gi, '')
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/\s*[-:]\s*(?:vocals?|lead vocals?|backing vocals?|guitar|lead guitar|rhythm guitar|bass|drums?|percussion|keys?|keyboards?|synths?|synthesizers?|producer|co-producer|engineer|founder|co-founder|executive|owner|manager|a&r|dj|mc|rapper|composer|songwriter|multi-instrumentalist).*$/i, '')
    .replace(/^["'\s,.;:]+|["'\s,.;:]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Deterministically normalizes a person display string to a kebab-case slug.
 * Returns null when empty, too short (< 4 chars), or matching placeholder stopwords.
 */
export function normalizePersonSlug(raw: string): string | null {
  const display = extractPersonDisplayName(raw);
  if (!display) return null;
  const slug = toAsciiSlug(display);
  if (!slug || slug.length < 4) return null;
  if (PERSON_PLACEHOLDER_STOPWORDS.has(slug)) return null;
  if (GENERIC_MULTIWORD_STOPWORDS.has(slug)) return null;
  return slug;
}

/**
 * Strict multi-token anti-homonym guard for cross-entity person intersections.
 * Requires at least 2 hyphen-separated tokens (allows initials like "j-robbins" or "j-dilla"),
 * total length >= 5, last token length >= 2, and exclusion from generic/role stopwords.
 */
export function isCrossEntityMatchablePersonSlug(slug: string): boolean {
  if (!slug || typeof slug !== 'string') return false;
  const clean = slug.trim().toLowerCase();
  if (clean.length < 5) return false;
  if (PERSON_PLACEHOLDER_STOPWORDS.has(clean) || GENERIC_MULTIWORD_STOPWORDS.has(clean)) {
    return false;
  }
  const parts = clean.split('-').filter(Boolean);
  if (parts.length < 2) return false;
  const first = parts[0];
  const last = parts[parts.length - 1];
  if (first.length < 1 || last.length < 2) return false;
  if (parts.every((p) => /^\d+$/.test(p))) return false;
  return true;
}

/**
 * Derives deduplicated normalized person slugs from an array of member/producer/founder entries.
 */
export function derivePersonSlugs(rawList: unknown, excludeSelfName?: string): string[] {
  if (!Array.isArray(rawList)) return [];
  const selfSlug = excludeSelfName ? normalizePersonSlug(excludeSelfName) : null;
  const seen = new Set<string>();
  const out: string[] = [];

  for (const item of rawList) {
    const rawStr = extractRawString(item);
    if (!rawStr) continue;
    const slug = normalizePersonSlug(rawStr);
    if (!slug) continue;
    if (selfSlug && slug === selfSlug) continue;
    if (seen.has(slug)) continue;
    seen.add(slug);
    out.push(slug);
  }
  return out;
}

/**
 * Sanitizes artist producers (capped at 4), removing placeholders, duplicates,
 * and self-band references, returning parallel `producers` and `producerSlugs`.
 */
export function sanitizeProducersList(
  rawList: unknown,
  artistName?: string
): { producers: string[]; producerSlugs: string[] } {
  if (!Array.isArray(rawList)) {
    return { producers: [], producerSlugs: [] };
  }
  const selfSlug = artistName ? normalizePersonSlug(artistName) : null;
  const selfRawSlug = artistName ? toAsciiSlug(artistName) : null;
  const seen = new Set<string>();
  const producers: string[] = [];
  const producerSlugs: string[] = [];

  for (const item of rawList) {
    const display = extractPersonDisplayName(extractRawString(item));
    if (!display) continue;
    const slug = normalizePersonSlug(display);
    if (!slug) continue;
    if ((selfSlug && slug === selfSlug) || (selfRawSlug && slug === selfRawSlug)) continue;
    if (seen.has(slug)) continue;
    seen.add(slug);
    producers.push(display);
    producerSlugs.push(slug);
    if (producers.length >= 4) break;
  }

  return { producers, producerSlugs };
}

/**
 * Sanitizes label ontology fields (`parentLabel`, `parentLabelSlug`, `founders`, `founderSlugs`).
 * Rejects placeholders and self-parenting, capping founders at 3.
 */
export function sanitizeLabelOntology(
  rawParent: unknown,
  rawFounders: unknown,
  labelCanonicalId: string
): {
  parentLabel: string | null;
  parentLabelSlug: string | null;
  founders: string[];
  founderSlugs: string[];
} {
  const selfLabelSlug = normalizeCanonicalLabelId(labelCanonicalId || '');
  let parentLabel: string | null = null;
  let parentLabelSlug: string | null = null;

  if (typeof rawParent === 'string') {
    const trimmed = rawParent
      .replace(/\[\s*\d+(?:\s*,\s*\d+)*\s*\]/g, '')
      .replace(/^["'\s]+|["'\s]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (trimmed && !LABEL_PLACEHOLDER_STOPWORDS.has(trimmed.toLowerCase())) {
      const display = cleanCanonicalLabelDisplayName(trimmed);
      const slug = normalizeCanonicalLabelId(display || trimmed);
      if (
        display &&
        slug &&
        !LABEL_PLACEHOLDER_STOPWORDS.has(slug) &&
        (!selfLabelSlug || slug !== selfLabelSlug)
      ) {
        parentLabel = display;
        parentLabelSlug = slug;
      }
    }
  }

  const founders: string[] = [];
  const founderSlugs: string[] = [];
  const seen = new Set<string>();
  if (Array.isArray(rawFounders)) {
    for (const item of rawFounders) {
      const display = extractPersonDisplayName(extractRawString(item));
      if (!display) continue;
      const slug = normalizePersonSlug(display);
      if (!slug) continue;
      if (selfLabelSlug && slug === selfLabelSlug) continue;
      if (seen.has(slug)) continue;
      seen.add(slug);
      founders.push(display);
      founderSlugs.push(slug);
      if (founders.length >= 3) break;
    }
  }

  return { parentLabel, parentLabelSlug, founders, founderSlugs };
}

function buildLookupMapFromDetailsCache(
  detailsCache: Map<string, any> | Record<string, any> | [string, any][] | null | undefined
): Map<string, any> {
  const lookup = new Map<string, any>();
  if (!detailsCache) return lookup;

  const registerEntry = (rawKey: string, val: any) => {
    if (!val || typeof val !== 'object') return;
    const key = stripSceneNamespaceLocal(String(rawKey || ''));
    if (!key) return;
    if (!lookup.has(key)) lookup.set(key, val);
    const lower = key.toLowerCase();
    if (!lookup.has(lower)) lookup.set(lower, val);
    const slug = toAsciiSlug(key);
    if (slug && !lookup.has(slug)) lookup.set(slug, val);
    const bare = stripCountrySlug(slug);
    if (bare && !lookup.has(bare)) lookup.set(bare, val);
    const lblSlug = normalizeCanonicalLabelId(key);
    if (lblSlug && !lookup.has(`label:${lblSlug}`)) lookup.set(`label:${lblSlug}`, val);
    const artistName = typeof val?.details?.artist === 'string' ? val.details.artist.trim() : '';
    if (artistName) {
      const aSlug = toAsciiSlug(artistName);
      if (aSlug && !lookup.has(aSlug)) lookup.set(aSlug, val);
      const aLblSlug = normalizeCanonicalLabelId(artistName);
      if (aLblSlug && !lookup.has(`label:${aLblSlug}`)) lookup.set(`label:${aLblSlug}`, val);
    }
  };

  if (detailsCache instanceof Map) {
    detailsCache.forEach((v, k) => registerEntry(String(k), v));
  } else if (Array.isArray(detailsCache)) {
    for (const entry of detailsCache) {
      if (Array.isArray(entry) && entry.length >= 2) {
        registerEntry(String(entry[0]), entry[1]);
      }
    }
  } else if (typeof detailsCache === 'object') {
    for (const [k, v] of Object.entries(detailsCache)) {
      registerEntry(k, v);
    }
  }

  return lookup;
}

function resolveEntityDetails(
  lookup: Map<string, any>,
  canonicalId: string,
  displayName: string,
  type: 'artist' | 'label'
): any {
  const cleanId = stripSceneNamespaceLocal(canonicalId);
  const slug = toAsciiSlug(cleanId);
  if (type === 'label') {
    const lblSlug = normalizeCanonicalLabelId(cleanId || displayName);
    const dispLblSlug = normalizeCanonicalLabelId(displayName);
    return (
      lookup.get(`label:${lblSlug}`) ||
      (dispLblSlug ? lookup.get(`label:${dispLblSlug}`) : undefined) ||
      lookup.get(cleanId) ||
      lookup.get(cleanId.toLowerCase()) ||
      lookup.get(slug) ||
      null
    );
  }
  const bare = stripCountrySlug(slug);
  const dispSlug = toAsciiSlug(displayName);
  return (
    lookup.get(cleanId) ||
    lookup.get(cleanId.toLowerCase()) ||
    lookup.get(slug) ||
    (bare ? lookup.get(bare) : undefined) ||
    (dispSlug ? lookup.get(dispSlug) : undefined) ||
    null
  );
}

function parseFoundedYear(details: any): number | null {
  const raw = details?.details?.founded ?? details?.founded;
  if (raw === undefined || raw === null) return null;
  const match = String(raw).match(/\b(1[89]\d{2}|20\d{2})\b/);
  return match ? parseInt(match[0], 10) : null;
}

function passesEraSpanGuard(yearA: number | null, yearB: number | null): boolean {
  if (yearA === null || yearB === null) return true;
  return Math.abs(yearA - yearB) <= MAX_ERA_SPAN_FOR_PERSON_MATCH;
}

function areDistinctEntities(
  a: { canonicalId: string; bareId: string; type: 'artist' | 'label' },
  b: { canonicalId: string; bareId: string; type: 'artist' | 'label' }
): boolean {
  if (a.type !== b.type) return true;
  if (a.canonicalId === b.canonicalId) return false;
  if (a.type === 'label') {
    return normalizeCanonicalLabelId(a.canonicalId) !== normalizeCanonicalLabelId(b.canonicalId);
  }
  if (a.bareId && b.bareId && a.bareId === b.bareId) {
    return false;
  }
  return true;
}

function checkIsCrossScene(scenesA: Set<string>, scenesB: Set<string>): boolean {
  if (scenesA.size === 0 || scenesB.size === 0) return false;
  for (const sA of scenesA) {
    if (scenesB.has(sA)) {
      return false;
    }
  }
  return true;
}

interface IndexedEntity {
  canonicalId: string;
  bareId: string;
  displayName: string;
  type: 'artist' | 'label';
  details: any;
  foundedYear: number | null;
  scenes: Set<string>;
  memberMap: Map<string, string>;
  producerMap: Map<string, string>;
  founderMap: Map<string, string>;
  parentLabel: string | null;
  parentLabelSlug: string | null;
}

function buildPersonSlugToNameMap(
  rawDisplayList: unknown,
  rawSlugList: unknown
): Map<string, string> {
  const map = new Map<string, string>();
  if (Array.isArray(rawDisplayList)) {
    for (const item of rawDisplayList) {
      const display = extractPersonDisplayName(extractRawString(item));
      if (!display) continue;
      const slug = normalizePersonSlug(display);
      if (slug && !map.has(slug)) {
        map.set(slug, display);
      }
    }
  }
  if (Array.isArray(rawSlugList)) {
    for (const item of rawSlugList) {
      if (typeof item !== 'string') continue;
      const slug = item.trim().toLowerCase();
      if (slug && !map.has(slug)) {
        map.set(slug, titleCaseFromSlug(slug));
      }
    }
  }
  return map;
}

function extractNodeSceneId(node: any, fallbackSceneId?: string): string | null {
  if (typeof node?.sceneId === 'string' && node.sceneId.trim()) {
    return node.sceneId.trim().toLowerCase();
  }
  const rawId = String(node?.id || '');
  const match = rawId.match(/^(scene-\d+)::/i);
  if (match) return match[1].toLowerCase();
  return fallbackSceneId ? fallbackSceneId.toLowerCase() : null;
}

/**
 * Computes deterministic, deduplicated, priority-ranked project-level ontology receipts
 * by intersecting `memberSlugs`, `producerSlugs`, `founderSlugs`, and `parentLabelSlug`
 * across hydrated nodes. Zero LLM calls, zero Firestore writes.
 */
export function computeProjectOntologyReceipts(
  params: ComputeProjectOntologyReceiptsParams
): OntologyReceipt[] {
  const {
    nodes = [],
    detailsCache,
    scenes = [],
    maxReceipts,
    prioritizeCrossScene = false,
  } = params;

  const lookup = buildLookupMapFromDetailsCache(detailsCache);
  const entityMap = new Map<string, IndexedEntity>();

  const registerNode = (node: any, fallbackSceneId?: string) => {
    if (!node) return;
    const rawType = String(node.type || '').toLowerCase();
    if (rawType !== 'artist' && rawType !== 'label') return;
    const type: 'artist' | 'label' = rawType === 'label' ? 'label' : 'artist';

    const rawCanon = stripSceneNamespaceLocal(String(node.canonicalId || node.id || ''));
    if (!rawCanon) return;
    const normId = type === 'label' ? normalizeCanonicalLabelId(rawCanon) : toAsciiSlug(rawCanon);
    if (!normId) return;
    const key = `${type}:${normId}`;
    const sceneId = extractNodeSceneId(node, fallbackSceneId);

    const existing = entityMap.get(key);
    if (existing) {
      if (sceneId) existing.scenes.add(sceneId);
      return;
    }

    const rawDisplay =
      (typeof node.label === 'string' && node.label.trim()) ||
      titleCaseFromSlug(stripCountrySlug(normId));
    const details = resolveEntityDetails(lookup, rawCanon, rawDisplay, type);
    const displayName =
      (typeof details?.details?.artist === 'string' && details.details.artist.trim()) ||
      (type === 'label' ? cleanCanonicalLabelDisplayName(rawDisplay) || rawDisplay : rawDisplay);

    const memberMap = type === 'artist'
      ? buildPersonSlugToNameMap(details?.members, details?.memberSlugs)
      : new Map<string, string>();
    const producerMap = type === 'artist'
      ? buildPersonSlugToNameMap(details?.producers, details?.producerSlugs)
      : new Map<string, string>();
    const founderMap = type === 'label'
      ? buildPersonSlugToNameMap(details?.founders, details?.founderSlugs)
      : new Map<string, string>();

    let parentLabel: string | null = null;
    let parentLabelSlug: string | null = null;
    if (type === 'label') {
      const rawParent = details?.details?.parentLabel;
      const rawParentSlug = details?.details?.parentLabelSlug;
      if (typeof rawParent === 'string' && rawParent.trim()) {
        const cleanParent = cleanCanonicalLabelDisplayName(rawParent.trim());
        const pSlug = (typeof rawParentSlug === 'string' && rawParentSlug.trim())
          ? normalizeCanonicalLabelId(rawParentSlug)
          : normalizeCanonicalLabelId(cleanParent);
        if (cleanParent && pSlug && pSlug !== normId && !LABEL_PLACEHOLDER_STOPWORDS.has(pSlug)) {
          parentLabel = cleanParent;
          parentLabelSlug = pSlug;
        }
      }
    }

    const entityScenes = new Set<string>();
    if (sceneId) entityScenes.add(sceneId);

    entityMap.set(key, {
      canonicalId: normId,
      bareId: type === 'artist' ? stripCountrySlug(normId) : normId,
      displayName,
      type,
      details,
      foundedYear: parseFoundedYear(details),
      scenes: entityScenes,
      memberMap,
      producerMap,
      founderMap,
      parentLabel,
      parentLabelSlug,
    });
  };

  for (const n of nodes || []) {
    registerNode(n);
  }
  for (const scene of scenes || []) {
    const sId = scene?.sceneId || scene?.id;
    const sNodes = scene?.graphData?.nodes;
    if (Array.isArray(sNodes)) {
      for (const n of sNodes) {
        registerNode(n, sId);
      }
    }
  }

  const artists = Array.from(entityMap.values())
    .filter((e) => e.type === 'artist')
    .sort((a, b) => a.canonicalId.localeCompare(b.canonicalId));
  const labels = Array.from(entityMap.values())
    .filter((e) => e.type === 'label')
    .sort((a, b) => a.canonicalId.localeCompare(b.canonicalId));

  const receiptMap = new Map<string, OntologyReceipt>();
  const addReceipt = (receipt: OntologyReceipt) => {
    if (!receiptMap.has(receipt.id)) {
      receiptMap.set(receipt.id, receipt);
    }
  };

  // 1. shared_member (priority 1) & 4. shared_producer (priority 4)
  for (let i = 0; i < artists.length; i++) {
    const a = artists[i];
    for (let j = i + 1; j < artists.length; j++) {
      const b = artists[j];
      if (!areDistinctEntities(a, b)) continue;
      if (!passesEraSpanGuard(a.foundedYear, b.foundedYear)) continue;
      const isCrossScene = checkIsCrossScene(a.scenes, b.scenes);

      for (const [slug, label] of a.memberMap.entries()) {
        if (!isCrossEntityMatchablePersonSlug(slug)) continue;
        if (!b.memberMap.has(slug)) continue;
        const id = `shared_member::${a.canonicalId}::${b.canonicalId}::${slug}`;
        addReceipt({
          id,
          type: 'shared_member',
          priority: 1,
          entityAId: a.canonicalId,
          entityAName: a.displayName,
          entityAType: 'artist',
          entityBId: b.canonicalId,
          entityBName: b.displayName,
          entityBType: 'artist',
          viaSlug: slug,
          viaLabel: label,
          isCrossScene,
          summary: `Shared member: ${label} (${a.displayName} and ${b.displayName})`,
        });
      }

      for (const [slug, label] of a.producerMap.entries()) {
        if (!isCrossEntityMatchablePersonSlug(slug)) continue;
        if (!b.producerMap.has(slug)) continue;
        const id = `shared_producer::${a.canonicalId}::${b.canonicalId}::${slug}`;
        addReceipt({
          id,
          type: 'shared_producer',
          priority: 4,
          entityAId: a.canonicalId,
          entityAName: a.displayName,
          entityAType: 'artist',
          entityBId: b.canonicalId,
          entityBName: b.displayName,
          entityBType: 'artist',
          viaSlug: slug,
          viaLabel: label,
          isCrossScene,
          summary: `Shared producer: ${label} (${a.displayName} and ${b.displayName})`,
        });
      }
    }
  }

  // 2. artist_founded_label (priority 2)
  for (const artist of artists) {
    for (const labelEntity of labels) {
      const isCrossScene = checkIsCrossScene(artist.scenes, labelEntity.scenes);
      for (const [slug, personName] of artist.memberMap.entries()) {
        if (!isCrossEntityMatchablePersonSlug(slug)) continue;
        if (!labelEntity.founderMap.has(slug)) continue;
        const id = `artist_founded_label::${artist.canonicalId}::${labelEntity.canonicalId}::${slug}`;
        addReceipt({
          id,
          type: 'artist_founded_label',
          priority: 2,
          entityAId: artist.canonicalId,
          entityAName: artist.displayName,
          entityAType: 'artist',
          entityBId: labelEntity.canonicalId,
          entityBName: labelEntity.displayName,
          entityBType: 'label',
          viaSlug: slug,
          viaLabel: personName,
          isCrossScene,
          summary: `Artist-founded label: ${personName} of ${artist.displayName} founded ${labelEntity.displayName}`,
        });
      }
    }
  }

  // 3. member_produced_artist (priority 3)
  for (const band of artists) {
    for (const produced of artists) {
      if (!areDistinctEntities(band, produced)) continue;
      if (!passesEraSpanGuard(band.foundedYear, produced.foundedYear)) continue;
      const isCrossScene = checkIsCrossScene(band.scenes, produced.scenes);
      for (const [slug, personName] of band.memberMap.entries()) {
        if (!isCrossEntityMatchablePersonSlug(slug)) continue;
        if (!produced.producerMap.has(slug)) continue;
        // Skip if same person is already a shared member of the target band to keep receipts crisp
        if (produced.memberMap.has(slug)) continue;
        const id = `member_produced_artist::${band.canonicalId}::${produced.canonicalId}::${slug}`;
        addReceipt({
          id,
          type: 'member_produced_artist',
          priority: 3,
          entityAId: band.canonicalId,
          entityAName: band.displayName,
          entityAType: 'artist',
          entityBId: produced.canonicalId,
          entityBName: produced.displayName,
          entityBType: 'artist',
          viaSlug: slug,
          viaLabel: personName,
          isCrossScene,
          summary: `Studio production link: ${personName} of ${band.displayName} produced ${produced.displayName}`,
        });
      }
    }
  }

  // 5. label_family (priority 5): direct parent/sub-imprint OR non-conglomerate sibling imprints
  for (let i = 0; i < labels.length; i++) {
    const a = labels[i];
    for (let j = i + 1; j < labels.length; j++) {
      const b = labels[j];
      if (!areDistinctEntities(a, b)) continue;
      const isCrossScene = checkIsCrossScene(a.scenes, b.scenes);

      if (a.parentLabelSlug && a.parentLabelSlug === b.canonicalId) {
        const id = `label_family::parent::${a.canonicalId}::${b.canonicalId}`;
        addReceipt({
          id,
          type: 'label_family',
          priority: 5,
          entityAId: a.canonicalId,
          entityAName: a.displayName,
          entityAType: 'label',
          entityBId: b.canonicalId,
          entityBName: b.displayName,
          entityBType: 'label',
          viaSlug: b.canonicalId,
          viaLabel: b.displayName,
          isCrossScene,
          summary: `Label family: ${a.displayName} is an imprint of ${b.displayName}`,
        });
      } else if (b.parentLabelSlug && b.parentLabelSlug === a.canonicalId) {
        const id = `label_family::parent::${b.canonicalId}::${a.canonicalId}`;
        addReceipt({
          id,
          type: 'label_family',
          priority: 5,
          entityAId: b.canonicalId,
          entityAName: b.displayName,
          entityAType: 'label',
          entityBId: a.canonicalId,
          entityBName: a.displayName,
          entityBType: 'label',
          viaSlug: a.canonicalId,
          viaLabel: a.displayName,
          isCrossScene,
          summary: `Label family: ${b.displayName} is an imprint of ${a.displayName}`,
        });
      } else if (
        a.parentLabelSlug &&
        b.parentLabelSlug &&
        a.parentLabelSlug === b.parentLabelSlug &&
        !MAJOR_UMBRELLA_PARENTS.has(a.parentLabelSlug)
      ) {
        const parentDisplay = a.parentLabel || b.parentLabel || titleCaseFromSlug(a.parentLabelSlug);
        const id = `label_family::sibling::${a.canonicalId}::${b.canonicalId}::${a.parentLabelSlug}`;
        addReceipt({
          id,
          type: 'label_family',
          priority: 5,
          entityAId: a.canonicalId,
          entityAName: a.displayName,
          entityAType: 'label',
          entityBId: b.canonicalId,
          entityBName: b.displayName,
          entityBType: 'label',
          viaSlug: a.parentLabelSlug,
          viaLabel: parentDisplay,
          isCrossScene,
          summary: `Label family: ${a.displayName} and ${b.displayName} operate under ${parentDisplay}`,
        });
      }
    }
  }

  const sorted = Array.from(receiptMap.values()).sort((x, y) => {
    if (prioritizeCrossScene && x.isCrossScene !== y.isCrossScene) {
      return x.isCrossScene ? -1 : 1;
    }
    if (x.priority !== y.priority) return x.priority - y.priority;
    return x.id.localeCompare(y.id);
  });

  return typeof maxReceipts === 'number' && maxReceipts >= 0
    ? sorted.slice(0, maxReceipts)
    : sorted;
}

function matchesEntityId(candidateId: string, targetRaw: string): boolean {
  const cleanTarget = stripSceneNamespaceLocal(targetRaw);
  const tSlug = toAsciiSlug(cleanTarget);
  const tBare = stripCountrySlug(tSlug);
  const tLabel = normalizeCanonicalLabelId(cleanTarget);
  if (!tSlug && !tLabel) return false;
  if (candidateId === tSlug || candidateId === tLabel) return true;
  const cBare = stripCountrySlug(candidateId);
  return Boolean(tBare && cBare && cBare === tBare);
}

/**
 * Returns ontology receipts involving the specified entity.
 */
export function filterReceiptsForEntity(
  receipts: OntologyReceipt[],
  canonicalId: string,
  maxCount?: number
): OntologyReceipt[] {
  if (!Array.isArray(receipts) || !canonicalId) return [];
  const filtered = receipts.filter(
    (r) => matchesEntityId(r.entityAId, canonicalId) || matchesEntityId(r.entityBId, canonicalId)
  );
  return typeof maxCount === 'number' && maxCount >= 0
    ? filtered.slice(0, maxCount)
    : filtered;
}

/**
 * Returns ontology receipts directly connecting two distinct entities.
 */
export function findReceiptsBetweenEntities(
  receipts: OntologyReceipt[],
  canonicalIdA: string,
  canonicalIdB: string
): OntologyReceipt[] {
  if (!Array.isArray(receipts) || !canonicalIdA || !canonicalIdB) return [];
  return receipts.filter(
    (r) =>
      (matchesEntityId(r.entityAId, canonicalIdA) && matchesEntityId(r.entityBId, canonicalIdB)) ||
      (matchesEntityId(r.entityAId, canonicalIdB) && matchesEntityId(r.entityBId, canonicalIdA))
  );
}

/**
 * Formats verified ontology receipts into concise 1-line strings for LLM prompts.
 */
export function formatOntologyReceiptsForPrompt(
  receipts: OntologyReceipt[],
  maxCount: number = 8
): string[] {
  if (!Array.isArray(receipts) || receipts.length === 0) return [];
  return receipts.slice(0, Math.max(0, maxCount)).map((r) => `- ${r.summary}`);
}

/**
 * Evaluates Marker Slot #1 (LABEL) with label-family awareness AND checks verified
 * human lineage hits (`shared_member`, `shared_producer`, `member_produced_artist`,
 * `artist_founded_label`) against a saved Marker.
 */
export function evaluateMarkerOntologyMatch(
  params: EvaluateMarkerOntologyMatchParams
): MarkerOntologyMatchResult {
  const {
    profile,
    currentNodeId,
    currentNodeName,
    currentDetails,
    connectedLabelNames,
    detailsCache,
    graphNodes = [],
  } = params;

  const lookup = buildLookupMapFromDetailsCache(detailsCache);
  const currentCleanId = stripSceneNamespaceLocal(currentNodeId);
  const currentSlug = toAsciiSlug(currentCleanId);
  const currentBare = stripCountrySlug(currentSlug);
  const currentNameSlug = currentNodeName ? toAsciiSlug(currentNodeName) : '';
  const currentFounded = parseFoundedYear(currentDetails);

  // 1. Slot #1 LABEL (direct canonical match OR parent/sub-imprint OR non-Big-3 sibling family)
  const favLabelRaw = (profile?.favoriteLabel || '').trim();
  const labelMatch: MarkerLabelFamilyMatch = { matched: false, isFamilyMatch: false };

  if (favLabelRaw) {
    const favLabelSlug = normalizeCanonicalLabelId(favLabelRaw);
    const favLabelDetails = resolveEntityDetails(lookup, favLabelSlug, favLabelRaw, 'label');
    const favParentSlug = favLabelDetails?.details?.parentLabelSlug
      ? normalizeCanonicalLabelId(favLabelDetails.details.parentLabelSlug)
      : (typeof favLabelDetails?.details?.parentLabel === 'string'
          ? normalizeCanonicalLabelId(favLabelDetails.details.parentLabel)
          : null);
    const favParentDisplay = typeof favLabelDetails?.details?.parentLabel === 'string'
      ? cleanCanonicalLabelDisplayName(favLabelDetails.details.parentLabel) || favLabelDetails.details.parentLabel
      : '';

    const candidateLabels = connectedLabelNames
      .map((name) => name.trim())
      .filter(Boolean);

    // Direct match pass first
    for (const lblName of candidateLabels) {
      const lblSlug = normalizeCanonicalLabelId(lblName);
      const lblLower = lblName.toLowerCase();
      const favLower = favLabelRaw.toLowerCase();
      if (
        (favLabelSlug && lblSlug && lblSlug === favLabelSlug) ||
        lblLower.includes(favLower) ||
        favLower.includes(lblLower)
      ) {
        labelMatch.matched = true;
        labelMatch.isFamilyMatch = false;
        labelMatch.matchedLabelName = lblName;
        labelMatch.tooltip = favLabelRaw;
        break;
      }
    }

    // Label-family pass if no direct match
    if (!labelMatch.matched && favLabelSlug) {
      for (const lblName of candidateLabels) {
        const lblSlug = normalizeCanonicalLabelId(lblName);
        if (!lblSlug) continue;
        const lblDetails = resolveEntityDetails(lookup, lblSlug, lblName, 'label');
        const lblParentSlug = lblDetails?.details?.parentLabelSlug
          ? normalizeCanonicalLabelId(lblDetails.details.parentLabelSlug)
          : (typeof lblDetails?.details?.parentLabel === 'string'
              ? normalizeCanonicalLabelId(lblDetails.details.parentLabel)
              : null);
        const lblParentDisplay = typeof lblDetails?.details?.parentLabel === 'string'
          ? cleanCanonicalLabelDisplayName(lblDetails.details.parentLabel) || lblDetails.details.parentLabel
          : '';

        if (lblParentSlug && lblParentSlug === favLabelSlug) {
          labelMatch.matched = true;
          labelMatch.isFamilyMatch = true;
          labelMatch.matchedLabelName = lblName;
          labelMatch.viaParentName = favLabelRaw;
          labelMatch.tooltip = `${lblName} (via ${favLabelRaw})`;
          break;
        }
        if (favParentSlug && favParentSlug === lblSlug) {
          labelMatch.matched = true;
          labelMatch.isFamilyMatch = true;
          labelMatch.matchedLabelName = lblName;
          labelMatch.viaParentName = lblName;
          labelMatch.tooltip = `${lblName} (parent of ${favLabelRaw})`;
          break;
        }
        if (
          lblParentSlug &&
          favParentSlug &&
          lblParentSlug === favParentSlug &&
          !MAJOR_UMBRELLA_PARENTS.has(lblParentSlug)
        ) {
          const viaName = lblParentDisplay || favParentDisplay || titleCaseFromSlug(lblParentSlug);
          labelMatch.matched = true;
          labelMatch.isFamilyMatch = true;
          labelMatch.matchedLabelName = lblName;
          labelMatch.viaParentName = viaName;
          labelMatch.tooltip = `${lblName} (via ${viaName})`;
          break;
        }
      }
    }
  }

  // 2. Human Lineage Hits (shared_member, shared_producer, member_produced_artist, artist_founded_label)
  const lineageHits: MarkerLineageReceipt[] = [];
  const seenHitKeys = new Set<string>();
  const addHit = (hit: MarkerLineageReceipt) => {
    const key = `${hit.type}::${hit.viaSlug}`;
    if (seenHitKeys.has(key)) return;
    seenHitKeys.add(key);
    lineageHits.push(hit);
  };

  // Prevent self-matching a Marker created from this exact artist
  const seedArtistIdClean = profile?.seedArtistId
    ? stripSceneNamespaceLocal(profile.seedArtistId)
    : '';
  const seedSlug = seedArtistIdClean ? toAsciiSlug(seedArtistIdClean) : '';
  const seedBare = seedSlug ? stripCountrySlug(seedSlug) : '';
  const profileNameSlug = profile?.name ? toAsciiSlug(profile.name) : '';
  const isSelfArtist = Boolean(
    (seedSlug && (seedSlug === currentSlug || (seedBare && currentBare && seedBare === currentBare))) ||
    (!seedSlug && profileNameSlug && (profileNameSlug === currentNameSlug || profileNameSlug === currentBare))
  );

  if (!isSelfArtist && currentDetails) {
    const currentMemberMap = buildPersonSlugToNameMap(currentDetails?.members, currentDetails?.memberSlugs);
    const currentProducerMap = buildPersonSlugToNameMap(currentDetails?.producers, currentDetails?.producerSlugs);

    const markerMemberMap = new Map<string, string>();
    const markerProducerMap = new Map<string, string>();
    let markerFounded: number | null = null;
    let hasExplicitMarkerLineage = false;

    if (Array.isArray(profile?.lineageMembers) && profile.lineageMembers.length > 0) {
      hasExplicitMarkerLineage = true;
      for (const m of profile.lineageMembers) {
        if (m?.slug && isCrossEntityMatchablePersonSlug(m.slug)) {
          markerMemberMap.set(m.slug.toLowerCase(), m.name || titleCaseFromSlug(m.slug));
        }
      }
    }
    if (Array.isArray(profile?.lineageProducers) && profile.lineageProducers.length > 0) {
      hasExplicitMarkerLineage = true;
      for (const p of profile.lineageProducers) {
        if (p?.slug && isCrossEntityMatchablePersonSlug(p.slug)) {
          markerProducerMap.set(p.slug.toLowerCase(), p.name || titleCaseFromSlug(p.slug));
        }
      }
    }

    // Legacy Marker without stamped lineage fields: opportunistically check detailsCache for profile.name / seedArtistId
    if (!hasExplicitMarkerLineage && (seedArtistIdClean || profileNameSlug)) {
      const refDetails = resolveEntityDetails(
        lookup,
        seedArtistIdClean || profileNameSlug,
        profile?.name || '',
        'artist'
      );
      if (refDetails) {
        markerFounded = parseFoundedYear(refDetails);
        const refMembers = buildPersonSlugToNameMap(refDetails?.members, refDetails?.memberSlugs);
        const refProducers = buildPersonSlugToNameMap(refDetails?.producers, refDetails?.producerSlugs);
        refMembers.forEach((name, slug) => {
          if (isCrossEntityMatchablePersonSlug(slug)) markerMemberMap.set(slug, name);
        });
        refProducers.forEach((name, slug) => {
          if (isCrossEntityMatchablePersonSlug(slug)) markerProducerMap.set(slug, name);
        });
      }
    } else if (seedArtistIdClean) {
      const refDetails = resolveEntityDetails(lookup, seedArtistIdClean, profile?.name || '', 'artist');
      if (refDetails) {
        markerFounded = parseFoundedYear(refDetails);
      }
    }

    if (passesEraSpanGuard(currentFounded, markerFounded)) {
      // Shared members
      for (const [slug, name] of currentMemberMap.entries()) {
        if (!isCrossEntityMatchablePersonSlug(slug)) continue;
        if (markerMemberMap.has(slug)) {
          addHit({
            type: 'shared_member',
            viaSlug: slug,
            viaName: name,
            label: `Shared member: ${name}`,
          });
        }
      }

      // Member produced Marker artist or Marker member produced current artist
      for (const [slug, name] of currentProducerMap.entries()) {
        if (!isCrossEntityMatchablePersonSlug(slug)) continue;
        if (markerMemberMap.has(slug) && !currentMemberMap.has(slug)) {
          addHit({
            type: 'member_produced_artist',
            viaSlug: slug,
            viaName: name,
            label: `Produced by ${name}`,
          });
        }
      }
      for (const [slug, name] of currentMemberMap.entries()) {
        if (!isCrossEntityMatchablePersonSlug(slug)) continue;
        if (markerProducerMap.has(slug) && !markerMemberMap.has(slug)) {
          addHit({
            type: 'member_produced_artist',
            viaSlug: slug,
            viaName: name,
            label: `${name} produced ${profile?.name || 'Marker'}`,
          });
        }
      }

      // Shared producers
      for (const [slug, name] of currentProducerMap.entries()) {
        if (!isCrossEntityMatchablePersonSlug(slug)) continue;
        if (markerProducerMap.has(slug)) {
          addHit({
            type: 'shared_producer',
            viaSlug: slug,
            viaName: name,
            label: `Shared producer: ${name}`,
          });
        }
      }
    }

    // Artist-founded Marker favorite label
    if (favLabelRaw) {
      const favLabelSlug = normalizeCanonicalLabelId(favLabelRaw);
      const favLabelDetails = resolveEntityDetails(lookup, favLabelSlug, favLabelRaw, 'label');
      const favFounders = buildPersonSlugToNameMap(favLabelDetails?.founders, favLabelDetails?.founderSlugs);
      for (const [slug, name] of currentMemberMap.entries()) {
        if (!isCrossEntityMatchablePersonSlug(slug)) continue;
        if (favFounders.has(slug)) {
          addHit({
            type: 'artist_founded_label',
            viaSlug: slug,
            viaName: name,
            label: `Founded ${favLabelRaw} (${name})`,
          });
        }
      }
    } else if (connectedLabelNames.length > 0 && markerMemberMap.size > 0) {
      for (const lblName of connectedLabelNames) {
        const lblSlug = normalizeCanonicalLabelId(lblName);
        if (!lblSlug) continue;
        const lblDetails = resolveEntityDetails(lookup, lblSlug, lblName, 'label');
        const lblFounders = buildPersonSlugToNameMap(lblDetails?.founders, lblDetails?.founderSlugs);
        for (const [slug, name] of markerMemberMap.entries()) {
          if (lblFounders.has(slug)) {
            addHit({
              type: 'artist_founded_label',
              viaSlug: slug,
              viaName: name,
              label: `Label founded by ${name}`,
            });
          }
        }
      }
    }
  }

  // Silence unused parameter warning while keeping API explicit for callers
  void graphNodes;

  return {
    labelMatch,
    lineageHits,
  };
}

export interface BoardSharedMemberArtistPeer {
  canonicalId: string;
  displayName: string;
  node: any;
  sceneIds: string[];
}

export interface BoardSharedMembersIndex {
  getSharedPeersForMember: (
    currentArtistId: string,
    rawMemberEntry: string
  ) => BoardSharedMemberArtistPeer[];
}

export interface ComputeBoardSharedMembersIndexParams {
  nodes: any[];
  detailsCache: Map<string, any> | Record<string, any> | [string, any][] | null | undefined;
  scenes?: any[];
  activeSceneId?: string;
}

/**
 * Computes a deterministic, board-level index mapping each normalized band member
 * slug to the distinct on-board artist nodes sharing that musician.
 *
 * Works independently of Markers ($0.00 AI cost, zero Firestore writes), reuses
 * all anti-homonym and 55-year era-span guards, collapses multi-scene identity
 * twins into a single navigable peer (preferring activeSceneId), and excludes self.
 */
export function computeBoardSharedMembersIndex(
  params: ComputeBoardSharedMembersIndexParams
): BoardSharedMembersIndex {
  const { nodes = [], detailsCache, scenes = [], activeSceneId } = params;
  const preferredSceneId = activeSceneId ? activeSceneId.trim().toLowerCase() : null;
  const lookup = buildLookupMapFromDetailsCache(detailsCache);

  interface IndexedBoardArtist {
    canonicalId: string;
    bareId: string;
    displayName: string;
    type: 'artist';
    node: any;
    nodeSceneId: string | null;
    foundedYear: number | null;
    sceneIds: Set<string>;
    memberSlugs: Set<string>;
  }

  const artistMap = new Map<string, IndexedBoardArtist>();

  const registerArtistNode = (node: any, fallbackSceneId?: string, allowPrimaryNode = true) => {
    if (!node) return;
    const rawType = String(node.type || '').toLowerCase();
    if (rawType !== 'artist') return;

    const rawCanon = stripSceneNamespaceLocal(String(node.canonicalId || node.id || ''));
    if (!rawCanon) return;
    const normId = toAsciiSlug(rawCanon);
    if (!normId) return;

    const sceneId = extractNodeSceneId(node, fallbackSceneId);
    const existing = artistMap.get(normId);

    if (existing) {
      if (sceneId) existing.sceneIds.add(sceneId);
      if (
        allowPrimaryNode &&
        preferredSceneId &&
        sceneId === preferredSceneId &&
        existing.nodeSceneId !== preferredSceneId
      ) {
        existing.node = node;
        existing.nodeSceneId = sceneId;
      }
      return;
    }

    const rawDisplay =
      (typeof node.label === 'string' && node.label.trim()) ||
      titleCaseFromSlug(stripCountrySlug(normId));
    const details = resolveEntityDetails(lookup, rawCanon, rawDisplay, 'artist');
    const displayName =
      (typeof details?.details?.artist === 'string' && details.details.artist.trim()) ||
      rawDisplay;
    const memberMap = buildPersonSlugToNameMap(details?.members, details?.memberSlugs);
    const memberSlugs = new Set<string>();
    memberMap.forEach((_name, slug) => {
      if (isCrossEntityMatchablePersonSlug(slug)) {
        memberSlugs.add(slug);
      }
    });

    const sceneIds = new Set<string>();
    if (sceneId) sceneIds.add(sceneId);

    artistMap.set(normId, {
      canonicalId: normId,
      bareId: stripCountrySlug(normId),
      displayName,
      type: 'artist',
      node,
      nodeSceneId: sceneId,
      foundedYear: parseFoundedYear(details),
      sceneIds,
      memberSlugs,
    });
  };

  for (const n of nodes || []) {
    registerArtistNode(n, undefined, true);
  }
  for (const scene of scenes || []) {
    const sId = scene?.sceneId || scene?.id;
    const sNodes = scene?.graphData?.nodes;
    if (Array.isArray(sNodes)) {
      for (const n of sNodes) {
        registerArtistNode(n, sId, false);
      }
    }
  }

  const slugIndex = new Map<string, IndexedBoardArtist[]>();
  artistMap.forEach((artist) => {
    artist.memberSlugs.forEach((slug) => {
      const bucket = slugIndex.get(slug);
      if (bucket) {
        bucket.push(artist);
      } else {
        slugIndex.set(slug, [artist]);
      }
    });
  });

  const getSharedPeersForMember = (
    currentArtistId: string,
    rawMemberEntry: string
  ): BoardSharedMemberArtistPeer[] => {
    if (!currentArtistId || !rawMemberEntry) return [];
    const personSlug = normalizePersonSlug(rawMemberEntry);
    if (!personSlug || !isCrossEntityMatchablePersonSlug(personSlug)) return [];

    const bucket = slugIndex.get(personSlug);
    if (!bucket || bucket.length < 2) return [];

    const cleanCurrent = stripSceneNamespaceLocal(currentArtistId);
    const currentNormId = toAsciiSlug(cleanCurrent);
    if (!currentNormId) return [];
    const currentEntry = artistMap.get(currentNormId);
    const currentComparable = {
      canonicalId: currentEntry?.canonicalId || currentNormId,
      bareId: currentEntry?.bareId || stripCountrySlug(currentNormId),
      type: 'artist' as const,
    };
    const currentDetails = currentEntry
      ? null
      : resolveEntityDetails(lookup, cleanCurrent, '', 'artist');
    const currentFoundedYear = currentEntry?.foundedYear ?? parseFoundedYear(currentDetails);

    const peers: BoardSharedMemberArtistPeer[] = [];
    for (const candidate of bucket) {
      if (!areDistinctEntities(currentComparable, candidate)) continue;
      if (!passesEraSpanGuard(currentFoundedYear, candidate.foundedYear)) continue;
      peers.push({
        canonicalId: candidate.canonicalId,
        displayName: candidate.displayName,
        node: candidate.node,
        sceneIds: Array.from(candidate.sceneIds).sort(),
      });
    }

    peers.sort((a, b) => {
      if (preferredSceneId) {
        const aInActive = a.sceneIds.includes(preferredSceneId);
        const bInActive = b.sceneIds.includes(preferredSceneId);
        if (aInActive !== bInActive) return aInActive ? -1 : 1;
      }
      return a.displayName.localeCompare(b.displayName);
    });

    return peers;
  };

  return { getSharedPeersForMember };
}
