/**
 * Pure client-side Marker prose & metadata annotation matcher (V50.2 Phase 2).
 *
 * Strictly zero React, Node, or Firestore imports. Runs deterministically in the
 * browser at $0.00 AI cost and zero extra Firestore reads/writes.
 */

import { ISO_TO_COUNTRY_NAME, extractCountrySlug } from './isoCountries';
import { cleanCanonicalLabelDisplayName } from './labelNormalization';
import { type MarkerColorKey, resolveMarkerInkToken } from './markerInkTokens';
import { METRO_PROSE_ALIASES, parseCanonicalOrigin } from './originNormalization';

export type MarkerCriterionSlot = 'label' | 'genre' | 'style' | 'origin' | 'era' | 'keyword';

export const MAX_MARKER_KEYWORDS = 12;

export interface MarkerAnnotationLayerRef {
  id: string;
  name: string;
  color: MarkerColorKey;
}

export interface MarkerProfileInput {
  id: string;
  name: string;
  color: string;
  isActive?: boolean;
  favoriteLabel?: string;
  favoriteGenre?: string;
  style?: string;
  favoriteOrigin?: string;
  eraMin: number | null;
  eraMax: number | null;
  keywords?: string;
}

export interface MarkerProseRule {
  markerId: string;
  markerName: string;
  markerColor: MarkerColorKey;
  markerIndex: number;
  slot: MarkerCriterionSlot;
  ruleKey?: string;
  terms: string[];
  eraMin: number | null;
  eraMax: number | null;
}

export interface AnnotatedTextSegment {
  text: string;
  markers: MarkerAnnotationLayerRef[];
}

export const PURE_COUNTRY_ORIGIN_SET: Set<string> = (() => {
  const set = new Set<string>(
    Object.values(ISO_TO_COUNTRY_NAME).map((name) => name.toLowerCase().trim())
  );
  [
    'usa',
    'us',
    'u.s.',
    'u.s.a.',
    'united states of america',
    'uk',
    'u.k.',
    'great britain',
    'britain',
  ].forEach((alias) => set.add(alias));
  return set;
})();

const COUNTRY_PROSE_ALIASES: Record<string, readonly string[]> = {
  gb: ['United Kingdom', 'UK', 'U.K.', 'Britain', 'Great Britain', 'England', 'Scotland', 'Wales'],
  us: ['United States', 'USA', 'US', 'U.S.', 'U.S.A.'],
};

const LABEL_SUFFIX_RE = /\s+(?:records?|recordings?|music|inc\.?|ltd\.?|entertainment)$/i;
const ERA_YEAR_RE = /(?<![\p{L}\p{N}_$])(19(?:6[5-9]|[7-9]\d)|20\d{2})(?![\p{L}\p{N}_])/gu;
const MARKER_ERA_MIN_FLOOR = 1965;

/**
 * Evaluates Origin hits for Markers:
 * 1. Runs the case-insensitive bidirectional substring check first.
 * 2. Strictly only when false AND the Marker value has no comma AND matches a pure
 *    country-only identifier, compares canonical ISO country slugs (preserving city
 *    and constituent-nation specificity such as "New York City, New York" or "Scotland").
 */
export const evaluateOriginMarkerMatch = (
  favOriginRaw?: string | null,
  nodeOriginRaw?: string | null
): boolean => {
  const favOrigin = (favOriginRaw || '').toLowerCase().trim();
  const origin = (nodeOriginRaw || '').toLowerCase().trim();
  if (!favOrigin || !origin) return false;

  if (origin.includes(favOrigin) || favOrigin.includes(origin)) {
    return true;
  }

  if (!favOrigin.includes(',') && PURE_COUNTRY_ORIGIN_SET.has(favOrigin)) {
    const favIso = extractCountrySlug(favOrigin);
    let nodeIso = extractCountrySlug(origin);
    if (nodeIso === 'global') {
      const trailingToken = origin.split(',').pop()?.trim().toLowerCase() || '';
      if (trailingToken === 'us' || trailingToken === 'u.s.' || trailingToken === 'u.s.a.') {
        nodeIso = 'us';
      } else if (trailingToken === 'uk' || trailingToken === 'u.k.') {
        nodeIso = 'gb';
      }
    }
    return favIso !== 'global' && favIso === nodeIso;
  }

  // Additive canonical cityKey parity (e.g. "NYC" / "Brooklyn" -> "New York, United States",
  // "Washington DC" -> "Washington, D.C., United States") while keeping constituent nations
  // ("Scotland" vs "London, England") and distinct cities ("Abingdon" vs "London") strictly false.
  const CONSTITUENT_NATION_SET = new Set(['england', 'scotland', 'wales', 'northern ireland']);
  if (!CONSTITUENT_NATION_SET.has(favOrigin)) {
    const nodeParsed = parseCanonicalOrigin(nodeOriginRaw);
    const favParsed = parseCanonicalOrigin(favOriginRaw, nodeParsed.countryIso);
    if (
      !nodeParsed.isMultiOrigin &&
      !favParsed.isMultiOrigin &&
      nodeParsed.cityKey &&
      favParsed.cityKey &&
      nodeParsed.cityKey === favParsed.cityKey
    ) {
      return true;
    }
  }

  return false;
};

export function escapeMarkerRegex(raw: string): string {
  return raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function dedupeTermsLongestFirst(rawTerms: readonly string[]): string[] {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const term of rawTerms) {
    const trimmed = (term || '').trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(trimmed);
  }
  unique.sort((a, b) => b.length - a.length);
  return unique;
}

/**
 * Parses comma-separated custom Marker keywords into deduplicated, longest-first
 * terms (min 2 chars, capped at MAX_MARKER_KEYWORDS per Marker).
 */
export function parseMarkerKeywords(raw?: string | null): string[] {
  if (!raw || typeof raw !== 'string') return [];
  const rawParts = raw
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.length >= 2);
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const part of rawParts) {
    const key = part.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(part);
    if (unique.length >= MAX_MARKER_KEYWORDS) break;
  }
  unique.sort((a, b) => b.length - a.length);
  return unique;
}

/**
 * Compiles prose matching rules from the caller's active & visible Marker profiles.
 */
export function buildMarkerProseRules(
  profiles: readonly MarkerProfileInput[]
): MarkerProseRule[] {
  const rules: MarkerProseRule[] = [];

  profiles.forEach((profile, markerIndex) => {
    if (!profile || !profile.id) return;
    const token = resolveMarkerInkToken(profile.color);
    const markerName = profile.name || 'Marker';

    // 1. Label
    const rawLabel = (profile.favoriteLabel || '').trim();
    if (rawLabel.length >= 2) {
      const labelCandidates: string[] = [rawLabel];
      const canonicalDisplay = cleanCanonicalLabelDisplayName(rawLabel);
      if (canonicalDisplay && canonicalDisplay.length >= 2) {
        labelCandidates.push(canonicalDisplay);
      }
      const strippedRoot = (canonicalDisplay || rawLabel).replace(LABEL_SUFFIX_RE, '').trim();
      if (strippedRoot.length >= 3) {
        labelCandidates.push(strippedRoot);
      }
      rules.push({
        markerId: profile.id,
        markerName,
        markerColor: token.key,
        markerIndex,
        slot: 'label',
        terms: dedupeTermsLongestFirst(labelCandidates),
        eraMin: null,
        eraMax: null,
      });
    }

    // 2. Genre
    const rawGenre = (profile.favoriteGenre || '').trim();
    if (rawGenre) {
      const genreTerms = dedupeTermsLongestFirst(
        rawGenre
          .split(',')
          .map((t) => t.trim())
          .filter((t) => t.length >= 2)
      );
      if (genreTerms.length > 0) {
        rules.push({
          markerId: profile.id,
          markerName,
          markerColor: token.key,
          markerIndex,
          slot: 'genre',
          terms: genreTerms,
          eraMin: null,
          eraMax: null,
        });
      }
    }

    // 3. Style
    const rawStyle = (profile.style || '').trim();
    if (rawStyle) {
      const styleTerms = dedupeTermsLongestFirst(
        rawStyle
          .split(',')
          .map((t) => t.trim())
          .filter((t) => t.length >= 2)
      );
      if (styleTerms.length > 0) {
        rules.push({
          markerId: profile.id,
          markerName,
          markerColor: token.key,
          markerIndex,
          slot: 'style',
          terms: styleTerms,
          eraMin: null,
          eraMax: null,
        });
      }
    }

    // 4. Origin
    const rawOrigin = (profile.favoriteOrigin || '').trim();
    if (rawOrigin) {
      const originCandidates: string[] = [rawOrigin];
      if (rawOrigin.includes(',')) {
        const commaParts = rawOrigin.split(',').map((p) => p.trim()).filter(Boolean);
        if (commaParts.length >= 3) {
          // Preserve "Washington, D.C." ahead of trailing country while keeping "Washington" fallback
          const cityRegion = `${commaParts[0]}, ${commaParts[1]}`;
          if (cityRegion.length >= 4) {
            originCandidates.push(cityRegion);
          }
        }
        const leadingSegment = commaParts[0] || '';
        if (leadingSegment.length >= 3) {
          originCandidates.push(leadingSegment);
        }
      } else if (PURE_COUNTRY_ORIGIN_SET.has(rawOrigin.toLowerCase())) {
        const iso = extractCountrySlug(rawOrigin);
        if (iso && iso !== 'global') {
          const canonicalCountry = ISO_TO_COUNTRY_NAME[iso];
          if (canonicalCountry) {
            originCandidates.push(canonicalCountry);
          }
          const extraAliases = COUNTRY_PROSE_ALIASES[iso];
          if (extraAliases) {
            originCandidates.push(...extraAliases);
          }
        }
      }
      const parsedOrigin = parseCanonicalOrigin(rawOrigin);
      if (parsedOrigin.cityKey && METRO_PROSE_ALIASES[parsedOrigin.cityKey]) {
        originCandidates.push(...METRO_PROSE_ALIASES[parsedOrigin.cityKey]);
      }
      const originTerms = dedupeTermsLongestFirst(
        originCandidates.filter((t) => t.length >= 2)
      );
      if (originTerms.length > 0) {
        rules.push({
          markerId: profile.id,
          markerName,
          markerColor: token.key,
          markerIndex,
          slot: 'origin',
          terms: originTerms,
          eraMin: null,
          eraMax: null,
        });
      }
    }

    // 5. Era
    if (profile.eraMin !== null || profile.eraMax !== null) {
      rules.push({
        markerId: profile.id,
        markerName,
        markerColor: token.key,
        markerIndex,
        slot: 'era',
        terms: [],
        eraMin: profile.eraMin,
        eraMax: profile.eraMax,
      });
    }

    // 6. Keywords (one rule per distinct term so each gets its own first-occurrence budget)
    const keywordTerms = parseMarkerKeywords(profile.keywords);
    for (const kw of keywordTerms) {
      rules.push({
        markerId: profile.id,
        markerName,
        markerColor: token.key,
        markerIndex,
        slot: 'keyword',
        ruleKey: `${profile.id}::keyword::${kw.toLowerCase()}`,
        terms: [kw],
        eraMin: null,
        eraMax: null,
      });
    }
  });

  return rules;
}

/**
 * Returns only explicit `keyword` rules so MEMBERS text underlines custom
 * keyword hits without accidentally matching genre/style/origin parentheticals.
 */
export function buildMarkerKeywordOnlyRules(
  profiles: readonly MarkerProfileInput[]
): MarkerProseRule[] {
  return buildMarkerProseRules(profiles).filter((rule) => rule.slot === 'keyword');
}

export function createMarkerSectionSeenSet(): Set<string> {
  return new Set<string>();
}

function makeRuleKey(rule: MarkerProseRule): string {
  return rule.ruleKey ?? `${rule.markerId}::${rule.slot}`;
}

interface CandidateMatch {
  start: number;
  end: number;
  rule: MarkerProseRule;
  key: string;
}

function collectCandidateMatches(
  text: string,
  rules: readonly MarkerProseRule[],
  seenKeys: ReadonlySet<string>,
  allowedKeys?: ReadonlySet<string>,
  currentYear: number = new Date().getFullYear()
): CandidateMatch[] {
  const candidates: CandidateMatch[] = [];

  for (const rule of rules) {
    const key = makeRuleKey(rule);
    if (seenKeys.has(key)) continue;
    if (allowedKeys && !allowedKeys.has(key)) continue;

    if (rule.slot === 'era') {
      ERA_YEAR_RE.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = ERA_YEAR_RE.exec(text)) !== null) {
        const year = parseInt(match[1], 10);
        if (year < MARKER_ERA_MIN_FLOOR || year > currentYear) continue;
        if (rule.eraMin !== null && year < rule.eraMin) continue;
        if (rule.eraMax !== null && year > rule.eraMax) continue;
        candidates.push({
          start: match.index,
          end: match.index + match[1].length,
          rule,
          key,
        });
        break;
      }
      continue;
    }

    let matchedRule = false;
    for (const term of rule.terms) {
      if (!term) continue;
      const pattern = `(?<![\\p{L}\\p{N}_])${escapeMarkerRegex(term)}(?![\\p{L}\\p{N}_])`;
      let regex: RegExp;
      try {
        regex = new RegExp(pattern, 'giu');
      } catch {
        continue;
      }
      const match = regex.exec(text);
      if (match && match[0].length > 0) {
        candidates.push({
          start: match.index,
          end: match.index + match[0].length,
          rule,
          key,
        });
        matchedRule = true;
        // Pick the earliest / longest term hit for this (markerId, slot)
        // by continuing only if we want earliest position across alternate terms.
      }
    }
    if (matchedRule) {
      // Keep only the earliest (then longest) match for this rule in this chunk
      // so a single criterion never emits duplicate candidate entries.
      const ruleMatches = candidates.filter((c) => c.key === key);
      if (ruleMatches.length > 1) {
        ruleMatches.sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start));
        const winner = ruleMatches[0];
        for (let i = candidates.length - 1; i >= 0; i -= 1) {
          if (candidates[i].key === key && candidates[i] !== winner) {
            candidates.splice(i, 1);
          }
        }
      }
    }
  }

  candidates.sort(
    (a, b) =>
      a.start - b.start ||
      (b.end - b.start) - (a.end - a.start) ||
      a.rule.markerIndex - b.rule.markerIndex
  );

  return candidates;
}

/**
 * Splits `text` into plain and Marker-annotated segments, mutating `seenKeys`
 * so each `(markerId, criterionSlot)` renders at most once per section.
 * Different markers hitting the same or nested span merge cleanly onto that span
 * (preserving reading order and leaving visible stroke capping to MarkerUnderline).
 */
export function annotateTextWithMarkers(
  text: string,
  rules: readonly MarkerProseRule[],
  seenKeys: Set<string>,
  options?: {
    allowedKeys?: ReadonlySet<string>;
    currentYear?: number;
  }
): AnnotatedTextSegment[] {
  if (!text || rules.length === 0) {
    return text ? [{ text, markers: [] }] : [];
  }

  const currentYear = options?.currentYear ?? new Date().getFullYear();
  const candidates = collectCandidateMatches(
    text,
    rules,
    seenKeys,
    options?.allowedKeys,
    currentYear
  );

  if (candidates.length === 0) {
    return [{ text, markers: [] }];
  }

  const segments: AnnotatedTextSegment[] = [];
  const emittedKeys = new Set<string>();
  let cursor = 0;

  for (let i = 0; i < candidates.length; i += 1) {
    const win = candidates[i];
    if (win.start < cursor) continue;
    if (seenKeys.has(win.key) || emittedKeys.has(win.key)) continue;

    if (win.start > cursor) {
      segments.push({ text: text.slice(cursor, win.start), markers: [] });
    }

    const matchingMarkers: MarkerAnnotationLayerRef[] = [];
    const matchedMarkerIds = new Set<string>();

    const attach = (candidate: CandidateMatch) => {
      seenKeys.add(candidate.key);
      emittedKeys.add(candidate.key);
      if (!matchedMarkerIds.has(candidate.rule.markerId)) {
        matchedMarkerIds.add(candidate.rule.markerId);
        matchingMarkers.push({
          id: candidate.rule.markerId,
          name: candidate.rule.markerName,
          color: candidate.rule.markerColor,
        });
      }
    };

    attach(win);

    // Merge overlapping/nested hits from other markers cleanly into the winning span
    for (let j = i + 1; j < candidates.length; j += 1) {
      const other = candidates[j];
      if (other.start >= win.end) break;
      if (seenKeys.has(other.key) || emittedKeys.has(other.key)) continue;
      if (other.rule.markerId === win.rule.markerId) continue;
      if (other.start >= win.start && other.end <= win.end) {
        attach(other);
      }
    }

    matchingMarkers.sort((a, b) => {
      const idxA = rules.find((r) => r.markerId === a.id)?.markerIndex ?? 0;
      const idxB = rules.find((r) => r.markerId === b.id)?.markerIndex ?? 0;
      return idxA - idxB;
    });

    segments.push({
      text: text.slice(win.start, win.end),
      markers: matchingMarkers,
    });
    cursor = win.end;
  }

  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor), markers: [] });
  }

  return segments;
}

function stripLightMarkdownForMatching(markdown: string): string {
  return String(markdown || '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/(\*\*|__|\*|_)/g, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s+/gm, '');
}

/**
 * Walks editorial blocks in strict reading order (0..N-1) BEFORE 2-column tablet
 * or 3-column desktop distribution, assigning each block the exact set of
 * `(markerId, criterionSlot)` keys whose first section occurrence falls in that block.
 * Keeps React StrictMode double-renders and column rebalancing 100% deterministic.
 */
export function computeSectionBlockMarkerBudgets(
  blocks: readonly string[],
  rules: readonly MarkerProseRule[],
  currentYear: number = new Date().getFullYear()
): Set<string>[] {
  if (!blocks || blocks.length === 0) return [];
  if (!rules || rules.length === 0) return blocks.map(() => new Set<string>());

  const sectionSeen = createMarkerSectionSeenSet();
  return blocks.map((block) => {
    const plain = stripLightMarkdownForMatching(block);
    const before = new Set(sectionSeen);
    annotateTextWithMarkers(plain, rules, sectionSeen, { currentYear });
    const claimed = new Set<string>();
    sectionSeen.forEach((key) => {
      if (!before.has(key)) claimed.add(key);
    });
    return claimed;
  });
}

export interface MetadataTokenSegment {
  text: string;
  markers: MarkerAnnotationLayerRef[];
}

function splitPreservingCommas(raw: string): Array<{ text: string; isSeparator: boolean }> {
  const parts = String(raw || '').split(/(,\s*)/);
  const out: Array<{ text: string; isSeparator: boolean }> = [];
  for (const part of parts) {
    if (!part) continue;
    out.push({ text: part, isSeparator: /^,\s*$/.test(part) });
  }
  return out;
}

/**
 * Splits a comma-separated LABEL list (e.g. "Victory, Roadrunner, Century Media")
 * and evaluates each label token independently so only matched label(s) get looped.
 */
export function matchCommaSeparatedLabelTokens(
  labelText: string,
  evaluateToken: (token: string) => MarkerAnnotationLayerRef[]
): MetadataTokenSegment[] {
  if (!labelText || !labelText.trim()) return [];
  const parts = splitPreservingCommas(labelText);
  return parts.map((part) => {
    if (part.isSeparator) {
      return { text: part.text, markers: [] };
    }
    const trimmed = part.text.trim();
    if (!trimmed) {
      return { text: part.text, markers: [] };
    }
    return {
      text: part.text,
      markers: evaluateToken(trimmed),
    };
  });
}

/**
 * Splits a comma-separated GENRE list (e.g. "Hardcore Punk, Post-Hardcore, Metalcore")
 * and matches each individual genre token against active Markers so only matched
 * genre(s) receive a loop.
 */
export function matchCommaSeparatedGenreTokens(
  genreText: string,
  profiles: readonly MarkerProfileInput[]
): MetadataTokenSegment[] {
  if (!genreText || !genreText.trim()) return [];
  const parts = splitPreservingCommas(genreText);
  return parts.map((part) => {
    if (part.isSeparator) {
      return { text: part.text, markers: [] };
    }
    const tokenLower = part.text.trim().toLowerCase();
    if (!tokenLower) {
      return { text: part.text, markers: [] };
    }
    const matched: MarkerAnnotationLayerRef[] = [];
    for (const profile of profiles) {
      if (!profile || !profile.id) continue;
      const rawFav = (profile.favoriteGenre || '').trim().toLowerCase();
      if (!rawFav) continue;
      const favTokens = rawFav.includes(',')
        ? rawFav.split(',').map((t) => t.trim()).filter(Boolean)
        : [rawFav];
      const isHit = favTokens.some(
        (fav) => tokenLower.includes(fav) || fav.includes(tokenLower)
      );
      if (isHit) {
        const ink = resolveMarkerInkToken(profile.color);
        matched.push({
          id: profile.id,
          name: profile.name || 'Marker',
          color: ink.key,
        });
      }
    }
    return {
      text: part.text,
      markers: matched,
    };
  });
}

/**
 * For "City, Country" Origin strings (e.g. "Thousand Oaks, USA"), if every matching
 * Marker uses a pure country-only `favoriteOrigin`, targets only the trailing country
 * segment so wrapped 2-line origins never draw a tall diagonal oval.
 */
export function splitOriginCountrySegment(
  originText: string,
  markers: readonly MarkerAnnotationLayerRef[],
  profilesById: ReadonlyMap<string, MarkerProfileInput>
): MetadataTokenSegment[] {
  if (!originText || markers.length === 0) {
    return originText ? [{ text: originText, markers: [] }] : [];
  }
  const commaIdx = originText.lastIndexOf(',');
  if (commaIdx === -1) {
    return [{ text: originText, markers: [...markers] }];
  }
  const allCountryOnly = markers.every((m) => {
    const profile = profilesById.get(m.id);
    const fav = (profile?.favoriteOrigin || '').trim().toLowerCase();
    return Boolean(fav) && !fav.includes(',') && PURE_COUNTRY_ORIGIN_SET.has(fav);
  });
  if (!allCountryOnly) {
    return [{ text: originText, markers: [...markers] }];
  }
  const prefix = originText.slice(0, commaIdx + 1);
  const country = originText.slice(commaIdx + 1);
  const leadingSpaceMatch = country.match(/^(\s*)(.*)$/);
  const ws = leadingSpaceMatch ? leadingSpaceMatch[1] : '';
  const countryText = leadingSpaceMatch ? leadingSpaceMatch[2] : country;
  if (!countryText.trim()) {
    return [{ text: originText, markers: [...markers] }];
  }
  return [
    { text: `${prefix}${ws}`, markers: [] },
    { text: countryText, markers: [...markers] },
  ];
}
