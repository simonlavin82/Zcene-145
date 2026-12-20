import React, { useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Node,
  NodeDetails,
  GraphData,
  ProjectScene,
  CrossSceneLink,
  SonicDna,
} from '../types';
import {
  sanitizeSonicDna,
  computeSoundSimilarity,
  resolveGravityTargetRoots,
  RankedGravityTargetRoot,
} from '../shared/gravity';
import { stripSceneNamespace, normalizeCanonicalEntityId } from '../shared/multiSceneUtils';
import { normalizeArtistId, stripCountrySlug } from '../services/artistCacheService';
import { InfoTooltip } from './ui/InfoTooltip';

export interface SnippetGravityRow {
  rootCanonicalId: string;
  rootName: string;
  lineageDots: 0 | 1 | 2 | 3 | 4 | 5;
  lineageLabel: string;
  lineageStrength: number;
  soundDots: 1 | 2 | 3 | 4 | 5 | null;
  soundLabel: string | null;
  soundSimilarity: number | null;
}

const MAX_INLINE_ROOT_CHIPS = 2;
const MAX_SNIPPET_GRAVITY_ROWS = 2;
const GRAVITY_OVERFLOW_POPOVER_Z_INDEX_PANEL = 70;
const GRAVITY_OVERFLOW_POPOVER_Z_INDEX_ZINE = 1060;

/**
 * Resolves a validated `SonicDna` vector for an artist from `detailsCache`, checking
 * canonical ID, namespaced node IDs, normalized slugs, and bare (country-stripped) slugs.
 */
export function resolveArtistSonicDnaFromCache(
  detailsCache: Map<string, NodeDetails> | undefined | null,
  canonicalIdOrRaw: string,
  extraCandidateIds: readonly string[] = []
): SonicDna | undefined {
  if (!detailsCache || detailsCache.size === 0) return undefined;

  const candidates = new Set<string>();
  const addVariants = (raw?: string | null) => {
    if (!raw || typeof raw !== 'string') return;
    const trimmed = raw.trim();
    if (!trimmed) return;
    candidates.add(trimmed);
    candidates.add(trimmed.toLowerCase());
    const stripped = stripSceneNamespace(trimmed);
    if (stripped) {
      candidates.add(stripped);
      candidates.add(stripped.toLowerCase());
      const norm = normalizeArtistId(stripped);
      if (norm) candidates.add(norm);
      const canon = normalizeCanonicalEntityId(stripped);
      if (canon) candidates.add(canon);
      const bare = stripCountrySlug(norm || stripped.toLowerCase());
      if (bare) candidates.add(bare);
    }
  };

  addVariants(canonicalIdOrRaw);
  for (const id of extraCandidateIds) {
    addVariants(id);
  }

  for (const key of candidates) {
    const entry = detailsCache.get(key);
    if (entry?.sonicDna) {
      const cleaned = sanitizeSonicDna(entry.sonicDna);
      if (cleaned) return cleaned;
    }
  }

  return undefined;
}

/**
 * Computes read-only Map Snippet Gravity rows for a hovered/pinned artist node:
 * - Suppressed completely on non-artists (Labels, Genres, Origins, Founded) and on single-root self-hover.
 * - Draws from all unique project roots (excluding self), capped strictly at 2 rows max:
 *   1. Active/own scene root(s) first, ordered by strongest Lineage then Sound then scene order.
 *   2. Any remaining slot up to 2 filled by cross-scene project root(s), ranked by strongest
 *      Lineage, then Sound similarity, then scene order.
 */
export function computeSnippetGravityRows(params: {
  node: Node;
  isSeedInOwnScene?: boolean;
  graphData: GraphData;
  detailsCache?: Map<string, NodeDetails> | null;
  scenes?: ProjectScene[];
  seedArtists?: string[];
  crossSceneLinks?: CrossSceneLink[];
  activeSceneId?: string;
}): SnippetGravityRow[] {
  const {
    node,
    graphData,
    detailsCache,
    scenes = [],
    seedArtists = [],
    crossSceneLinks,
    activeSceneId,
  } = params;

  if (!node || node.type !== 'artist') {
    return [];
  }

  const rawSceneFromId = typeof node.id === 'string' && node.id.includes('::')
    ? node.id.split('::')[0].toLowerCase()
    : undefined;
  const ownSceneId = (node.sceneId || rawSceneFromId || '').toLowerCase() || undefined;

  const rankedRoots = resolveGravityTargetRoots({
    artistId: node.canonicalId || node.id,
    activeSceneId: ownSceneId || activeSceneId,
    nodes: graphData?.nodes || [],
    links: graphData?.links || [],
    crossSceneLinks,
    scenes,
    seedArtists,
    excludeSelf: true,
  });

  if (rankedRoots.length === 0) return [];

  const artistSonicDna = resolveArtistSonicDnaFromCache(
    detailsCache,
    node.canonicalId || node.id,
    [node.id]
  );

  const enriched: Array<SnippetGravityRow & { primarySceneIndex: number; isActiveSceneRoot: boolean }> = rankedRoots.map(
    (root) => {
      const rootSonicDna = resolveArtistSonicDnaFromCache(
        detailsCache,
        root.canonicalId,
        root.nodeIds
      );
      const sound = computeSoundSimilarity(artistSonicDna, rootSonicDna);
      return {
        rootCanonicalId: root.canonicalId,
        rootName: root.displayName,
        lineageDots: root.lineage.dots,
        lineageLabel: root.lineage.label,
        lineageStrength: root.lineage.strength,
        soundDots: sound ? sound.dots : null,
        soundLabel: sound ? sound.label : null,
        soundSimilarity: sound ? sound.similarity : null,
        primarySceneIndex: root.primarySceneIndex,
        isActiveSceneRoot: root.isActiveSceneRoot,
      };
    }
  );

  enriched.sort((a, b) => {
    if (a.isActiveSceneRoot !== b.isActiveSceneRoot) {
      return a.isActiveSceneRoot ? -1 : 1;
    }
    if (Math.abs(a.lineageStrength - b.lineageStrength) > 1e-9) {
      return b.lineageStrength - a.lineageStrength;
    }
    const simA = a.soundSimilarity ?? -1;
    const simB = b.soundSimilarity ?? -1;
    if (Math.abs(simA - simB) > 1e-9) {
      return simB - simA;
    }
    if (a.primarySceneIndex !== b.primarySceneIndex) {
      return a.primarySceneIndex - b.primarySceneIndex;
    }
    return a.rootName.localeCompare(b.rootName);
  });

  return enriched
    .slice(0, MAX_SNIPPET_GRAVITY_ROWS)
    .map(({ primarySceneIndex: _idx, isActiveSceneRoot: _active, ...row }) => row);
}

// --- Shared 5-Dot Meter Primitive ---

interface GravityDotsProps {
  dots: number;
  tone: 'lineage' | 'sound';
  kind: 'Lineage' | 'Sound';
  label: string;
  size?: 'sm' | 'md';
}

export const GravityDots: React.FC<GravityDotsProps> = ({
  dots,
  tone,
  kind,
  label,
  size = 'md',
}) => {
  const clampedDots = Math.max(0, Math.min(5, Math.round(dots)));
  const dotSizeClass = size === 'sm' ? 'w-1.5 h-1.5' : 'w-[7px] h-[7px]';
  const filledClass =
    tone === 'lineage'
      ? 'bg-white border-white zine-print-gravity-dot zine-print-gravity-dot-lineage'
      : 'bg-white border-white zine-print-gravity-dot zine-print-gravity-dot-sound';
  const emptyClass =
    'bg-transparent border-zinc-600/80 zine-print-gravity-dot zine-print-gravity-dot-empty';

  return (
    <span
      role="img"
      aria-label={`${kind} ${clampedDots} of 5: ${label}`}
      data-dots={clampedDots}
      className="inline-flex items-center gap-[3px] shrink-0 leading-none"
    >
      {[1, 2, 3, 4, 5].map((idx) => (
        <span
          key={idx}
          aria-hidden="true"
          className={`inline-block rounded-full border transition-colors duration-200 ${dotSizeClass} ${
            idx <= clampedDots ? filledClass : emptyClass
          }`}
        />
      ))}
    </span>
  );
};

// --- Read-Only Map Snippet Gravity Strip (Zone 1.5) ---

interface SnippetGravityStripProps {
  rows: SnippetGravityRow[];
}

export const SnippetGravityStrip: React.FC<SnippetGravityStripProps> = ({ rows }) => {
  if (!rows || rows.length === 0) return null;
  const hasAnySound = rows.some((r) => r.soundDots !== null);

  return (
    <div
      data-testid="snippet-gravity-strip"
      className="flex flex-col gap-1 min-w-0"
    >
      {rows.map((row) => (
        <div
          key={row.rootCanonicalId}
          data-testid="snippet-gravity-row"
          className="flex flex-nowrap items-center gap-2 text-[10px] leading-snug min-w-0"
        >
          <span
            title={row.rootName}
            className="min-w-0 flex-1 truncate text-zinc-200 font-medium leading-snug"
          >
            {row.rootName}
          </span>
          <div className="flex items-center justify-end gap-2 shrink-0">
            <span
              className="inline-flex items-center justify-end gap-1 w-[90px] shrink-0 whitespace-nowrap"
              data-testid="snippet-gravity-lineage"
            >
              <span className="text-[8px] font-mono tracking-widest uppercase select-none text-zinc-500 leading-none translate-y-[0.5px]">
                Lineage
              </span>
              <GravityDots
                dots={row.lineageDots}
                tone="lineage"
                kind="Lineage"
                label={row.lineageLabel}
                size="sm"
              />
            </span>
            {row.soundDots !== null ? (
              <span
                className="inline-flex items-center justify-end gap-1 w-[78px] shrink-0 whitespace-nowrap"
                data-testid="snippet-gravity-sound"
              >
                <span className="text-[8px] font-mono tracking-widest uppercase select-none text-zinc-500 leading-none translate-y-[0.5px]">
                  Sound
                </span>
                <GravityDots
                  dots={row.soundDots}
                  tone="sound"
                  kind="Sound"
                  label={row.soundLabel || ''}
                  size="sm"
                />
              </span>
            ) : hasAnySound ? (
              <span className="w-[78px] shrink-0" aria-hidden="true" />
            ) : null}
          </div>
        </div>
      ))}
    </div>
  );
};

// --- Interactive Deep Cuts & Zine Gravity Readout ---

export interface GravityReadoutProps {
  artistNode: Node;
  artistDetails?: NodeDetails | null;
  graphData: GraphData;
  detailsCache?: Map<string, NodeDetails>;
  scenes?: ProjectScene[];
  seedArtists?: string[];
  crossSceneLinks?: CrossSceneLink[];
  activeSceneId?: string;
  selectedRootId?: string | null;
  onSelectRoot?: (rootCanonicalId: string | null) => void;
  showInfoTooltip?: boolean;
  gravityTargetRootsCache?: Map<string, RankedGravityTargetRoot[]>;
  popoverZIndex?: number;
}

const GRAVITY_EXPLAINER_ARIA_LABEL =
  'Lineage: How closely their histories connect on the map (e.g. shared members, tours, or direct influence). Sound: How alike their music actually feels across energy, mood, melody, and instrumentation, even across different genres.';

export interface DisplayedCardGravity {
  activeRoot: RankedGravityTargetRoot;
  lineageDots: 0 | 1 | 2 | 3 | 4 | 5;
  lineageStrength: number;
  soundDots: 1 | 2 | 3 | 4 | 5 | null;
  soundSimilarity: number | null;
}

/**
 * Infers the best default scene ID for an artist card across Deep Cuts and multi-scene Zine.
 */
export function resolveCardEffectiveSceneId(
  artistNode: Node,
  scenes: ProjectScene[] = [],
  activeSceneId?: string
): string | undefined {
  const nodeCanon = normalizeCanonicalEntityId(artistNode.canonicalId || artistNode.id);
  const matchedScenes: string[] = [];

  const directScene =
    artistNode.sceneId ||
    (typeof artistNode.id === 'string' && artistNode.id.includes('::')
      ? artistNode.id.split('::')[0]
      : undefined);
  if (directScene) {
    matchedScenes.push(directScene.toLowerCase());
  }

  for (const s of scenes || []) {
    const sId = (s.sceneId || s.id || '').toLowerCase();
    if (!sId || matchedScenes.includes(sId)) continue;
    const hasArtist = (s.graphData?.nodes || []).some(
      (n) =>
        n.type === 'artist' &&
        normalizeCanonicalEntityId(n.canonicalId || n.id) === nodeCanon
    );
    if (hasArtist) {
      matchedScenes.push(sId);
    }
  }

  const normActive = (activeSceneId || '').toLowerCase();
  if (normActive && matchedScenes.includes(normActive)) {
    return normActive;
  }
  if (matchedScenes.length > 0) {
    return matchedScenes[0];
  }
  return normActive || undefined;
}

/**
 * Single-source-of-truth resolver returning the currently displayed Gravity scores for an
 * artist card (respecting any active root override and sharing `gravityTargetRootsCache`).
 * Returns `null` for non-artist nodes or when `excludeSelf` yields zero roots (e.g. sole root).
 */
export function resolveDisplayedCardGravity(params: {
  artistNode: Node;
  artistDetails?: NodeDetails | null;
  graphData: GraphData;
  detailsCache?: Map<string, NodeDetails>;
  scenes?: ProjectScene[];
  seedArtists?: string[];
  crossSceneLinks?: CrossSceneLink[];
  activeSceneId?: string;
  selectedRootId?: string | null;
  gravityTargetRootsCache?: Map<string, RankedGravityTargetRoot[]>;
}): DisplayedCardGravity | null {
  const {
    artistNode,
    artistDetails,
    graphData,
    detailsCache,
    scenes = [],
    seedArtists = [],
    crossSceneLinks,
    activeSceneId,
    selectedRootId,
    gravityTargetRootsCache,
  } = params;

  if (!artistNode || artistNode.type !== 'artist') return null;

  const effectiveSceneId = resolveCardEffectiveSceneId(artistNode, scenes, activeSceneId);
  const artistKey = String(artistNode.canonicalId || artistNode.id || '').trim().toLowerCase();
  const sceneKey = String(effectiveSceneId || '').trim().toLowerCase();
  const cacheKey = `${artistKey}::${sceneKey}::1`;

  let targetRoots: RankedGravityTargetRoot[];
  const cached = gravityTargetRootsCache?.get(cacheKey);
  if (cached) {
    targetRoots = cached;
  } else {
    targetRoots = resolveGravityTargetRoots({
      artistId: artistNode.canonicalId || artistNode.id,
      activeSceneId: effectiveSceneId,
      nodes: graphData?.nodes || [],
      links: graphData?.links || [],
      crossSceneLinks,
      scenes,
      seedArtists,
      excludeSelf: true,
    });
    if (gravityTargetRootsCache) {
      gravityTargetRootsCache.set(cacheKey, targetRoots);
    }
  }

  if (targetRoots.length === 0) return null;

  const activeRoot =
    (selectedRootId && targetRoots.find((r) => r.canonicalId === selectedRootId)) ||
    targetRoots[0];

  const artistSonicDna =
    sanitizeSonicDna(artistDetails?.sonicDna) ||
    resolveArtistSonicDnaFromCache(
      detailsCache,
      artistNode.canonicalId || artistNode.id,
      [artistNode.id]
    );
  const rootSonicDna = resolveArtistSonicDnaFromCache(
    detailsCache,
    activeRoot.canonicalId,
    activeRoot.nodeIds
  );
  const soundSimilarity = computeSoundSimilarity(artistSonicDna, rootSonicDna);

  return {
    activeRoot,
    lineageDots: activeRoot.lineage.dots,
    lineageStrength: activeRoot.lineage.strength,
    soundDots: soundSimilarity ? soundSimilarity.dots : null,
    soundSimilarity: soundSimilarity ? soundSimilarity.similarity : null,
  };
}

export const GravityReadout = React.memo<GravityReadoutProps>(({
  artistNode,
  artistDetails,
  graphData,
  detailsCache,
  scenes = [],
  seedArtists = [],
  crossSceneLinks,
  activeSceneId,
  selectedRootId,
  onSelectRoot,
  showInfoTooltip = false,
  gravityTargetRootsCache,
  popoverZIndex,
}) => {
  const [localSelectedRootCanonId, setLocalSelectedRootCanonId] = useState<string | null>(null);
  const [promotedRootOrder, setPromotedRootOrder] = useState<string[]>([]);
  const [isOverflowOpen, setIsOverflowOpen] = useState(false);
  const [popoverCoords, setPopoverCoords] = useState<{ top: number; left: number } | null>(null);

  const overflowBtnRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const visibleChipsRef = useRef<RankedGravityTargetRoot[]>([]);
  const defaultRootCanonIdRef = useRef<string | null>(null);

  const isControlled = onSelectRoot !== undefined;
  const effectiveSelectedRootCanonId = isControlled
    ? (selectedRootId ?? null)
    : localSelectedRootCanonId;

  const handleSelectRoot = useCallback(
    (canonicalId: string, options?: { fromOverflow?: boolean }) => {
      const isDefaultRoot = Boolean(
        defaultRootCanonIdRef.current && canonicalId === defaultRootCanonIdRef.current
      );
      const nextOverrideId = isDefaultRoot ? null : canonicalId;
      if (options?.fromOverflow && !isDefaultRoot) {
        setPromotedRootOrder((prev) => {
          const currentSlot1 = visibleChipsRef.current[0]?.canonicalId;
          const next = [canonicalId];
          if (currentSlot1 && currentSlot1 !== canonicalId) {
            next.push(currentSlot1);
          }
          for (const id of prev) {
            if (id !== canonicalId && id !== currentSlot1) {
              next.push(id);
            }
          }
          return next;
        });
      } else if (isDefaultRoot) {
        setPromotedRootOrder([]);
      }
      if (isControlled) {
        onSelectRoot?.(nextOverrideId);
      } else {
        setLocalSelectedRootCanonId(nextOverrideId);
      }
      setIsOverflowOpen(false);
    },
    [isControlled, onSelectRoot]
  );

  // Reset local root selection, promoted chip queue, & popover whenever the card switches to a different artist
  useEffect(() => {
    if (!isControlled) {
      setLocalSelectedRootCanonId(null);
    }
    setPromotedRootOrder([]);
    setIsOverflowOpen(false);
  }, [artistNode.id, artistNode.canonicalId, isControlled]);

  // Clear promoted queue order when controlled selection resets to default (e.g. project switch or default root clicked)
  useEffect(() => {
    if (isControlled && !selectedRootId) {
      setPromotedRootOrder([]);
    }
  }, [isControlled, selectedRootId]);

  // Infer the best default scene ID for this card (handles both Deep Cuts and multi-scene Zine)
  const effectiveSceneId = useMemo(
    () => resolveCardEffectiveSceneId(artistNode, scenes, activeSceneId),
    [artistNode, scenes, activeSceneId]
  );

  const targetRoots: RankedGravityTargetRoot[] = useMemo(() => {
    if (!artistNode || artistNode.type !== 'artist') return [];
    const artistKey = String(artistNode.canonicalId || artistNode.id || '').trim().toLowerCase();
    const sceneKey = String(effectiveSceneId || '').trim().toLowerCase();
    const excludeSelf = true;
    const cacheKey = `${artistKey}::${sceneKey}::${excludeSelf ? '1' : '0'}`;
    if (gravityTargetRootsCache) {
      const cached = gravityTargetRootsCache.get(cacheKey);
      if (cached) return cached;
    }
    const computed = resolveGravityTargetRoots({
      artistId: artistNode.canonicalId || artistNode.id,
      activeSceneId: effectiveSceneId,
      nodes: graphData?.nodes || [],
      links: graphData?.links || [],
      crossSceneLinks,
      scenes,
      seedArtists,
      excludeSelf,
    });
    if (gravityTargetRootsCache) {
      gravityTargetRootsCache.set(cacheKey, computed);
    }
    return computed;
  }, [
    artistNode,
    effectiveSceneId,
    graphData,
    crossSceneLinks,
    scenes,
    seedArtists,
    gravityTargetRootsCache,
  ]);

  const activeRoot = useMemo(() => {
    if (targetRoots.length === 0) return null;
    if (effectiveSelectedRootCanonId) {
      const found = targetRoots.find((r) => r.canonicalId === effectiveSelectedRootCanonId);
      if (found) return found;
    }
    return targetRoots[0];
  }, [targetRoots, effectiveSelectedRootCanonId]);

  defaultRootCanonIdRef.current = targetRoots[0]?.canonicalId ?? null;

  const artistSonicDna = useMemo(() => {
    const direct = sanitizeSonicDna(artistDetails?.sonicDna);
    if (direct) return direct;
    return resolveArtistSonicDnaFromCache(
      detailsCache,
      artistNode.canonicalId || artistNode.id,
      [artistNode.id]
    );
  }, [artistDetails?.sonicDna, detailsCache, artistNode.canonicalId, artistNode.id]);

  const rootSonicDna = useMemo(() => {
    if (!activeRoot) return undefined;
    return resolveArtistSonicDnaFromCache(
      detailsCache,
      activeRoot.canonicalId,
      activeRoot.nodeIds
    );
  }, [activeRoot, detailsCache]);

  const soundSimilarity = useMemo(
    () => computeSoundSimilarity(artistSonicDna, rootSonicDna),
    [artistSonicDna, rootSonicDna]
  );

  // Determine inline chips (capped at 2) + hidden overflow roots only
  const { visibleChips, overflowRoots, overflowCount } = useMemo(() => {
    if (targetRoots.length <= MAX_INLINE_ROOT_CHIPS) {
      return { visibleChips: targetRoots, overflowRoots: [] as RankedGravityTargetRoot[], overflowCount: 0 };
    }

    const rootById = new Map(targetRoots.map((r) => [r.canonicalId, r]));
    const chips: RankedGravityTargetRoot[] = [];
    const pushUnique = (root?: RankedGravityTargetRoot | null) => {
      if (!root) return;
      if (chips.some((c) => c.canonicalId === root.canonicalId)) return;
      if (chips.length < MAX_INLINE_ROOT_CHIPS) {
        chips.push(root);
      }
    };

    const validPromoted = promotedRootOrder
      .map((id) => rootById.get(id))
      .filter((r): r is RankedGravityTargetRoot => Boolean(r));

    // If activeRoot exists and isn't already in the top-2 candidate slots (e.g. sticky Deep Cuts selection across card flips), promote it to slot 1
    const candidateTopTwo = [
      ...validPromoted.slice(0, MAX_INLINE_ROOT_CHIPS),
      ...targetRoots.filter((r) => !validPromoted.slice(0, MAX_INLINE_ROOT_CHIPS).some((p) => p.canonicalId === r.canonicalId)),
    ].slice(0, MAX_INLINE_ROOT_CHIPS);

    if (activeRoot && !candidateTopTwo.some((r) => r.canonicalId === activeRoot.canonicalId)) {
      pushUnique(activeRoot);
    }
    for (const r of validPromoted) {
      pushUnique(r);
    }
    for (const r of targetRoots) {
      pushUnique(r);
    }

    const visibleIds = new Set(chips.map((c) => c.canonicalId));
    const hidden = targetRoots.filter((r) => !visibleIds.has(r.canonicalId));
    return {
      visibleChips: chips,
      overflowRoots: hidden,
      overflowCount: hidden.length,
    };
  }, [targetRoots, activeRoot, promotedRootOrder]);

  visibleChipsRef.current = visibleChips;

  const computePopoverPosition = useCallback(() => {
    const btn = overflowBtnRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const viewportH = typeof window !== 'undefined' ? window.innerHeight : 768;

    const maxNameLen = overflowRoots.reduce(
      (max, r) => Math.max(max, (r.displayName || '').length),
      0
    );
    const maxAllowedWidth = Math.min(240, Math.max(120, viewportW - 24));
    const estimatedWidth = Math.max(
      120,
      Math.min(maxAllowedWidth, Math.ceil(maxNameLen * 7.2 + 36))
    );
    const popoverRect = popoverRef.current?.getBoundingClientRect();
    const measuredWidth = popoverRect ? popoverRect.width : 0;
    const measuredHeight = popoverRect ? popoverRect.height : 0;

    const popoverWidth =
      measuredWidth > 0 ? Math.min(maxAllowedWidth, measuredWidth) : estimatedWidth;
    const popoverHeight =
      measuredHeight > 0
        ? measuredHeight
        : Math.min(260, Math.max(48, overflowRoots.length * 36 + 16));

    let left = rect.right - popoverWidth;
    if (left < 12) left = Math.max(12, rect.left);
    if (left + popoverWidth > viewportW - 12) {
      left = Math.max(12, viewportW - popoverWidth - 12);
    }

    let top = rect.bottom + 6;
    if (top + popoverHeight > viewportH - 12 && rect.top - popoverHeight - 6 >= 12) {
      top = rect.top - popoverHeight - 6;
    }

    setPopoverCoords((prev) => {
      if (prev && Math.abs(prev.top - top) < 0.5 && Math.abs(prev.left - left) < 0.5) {
        return prev;
      }
      return { top, left };
    });
  }, [overflowRoots]);

  const hasPopoverCoords = Boolean(popoverCoords);
  useLayoutEffect(() => {
    if (!isOverflowOpen) {
      if (hasPopoverCoords) {
        setPopoverCoords(null);
      }
      return;
    }
    computePopoverPosition();
  }, [isOverflowOpen, hasPopoverCoords, computePopoverPosition]);

  useEffect(() => {
    if (!isOverflowOpen) return;
    computePopoverPosition();

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as globalThis.Node | null;
      if (
        popoverRef.current?.contains(target) ||
        overflowBtnRef.current?.contains(target)
      ) {
        return;
      }
      setIsOverflowOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOverflowOpen(false);
      }
    };

    const handleScroll = (e: Event) => {
      const target = e.target as globalThis.Node | null;
      if (popoverRef.current && target && popoverRef.current.contains(target)) {
        return;
      }
      setIsOverflowOpen(false);
    };

    const handleResize = () => setIsOverflowOpen(false);

    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
    };
  }, [isOverflowOpen, computePopoverPosition]);

  const resolvedPopoverZIndex =
    popoverZIndex ??
    (overflowBtnRef.current?.closest('[data-zine-overlay="true"]')
      ? GRAVITY_OVERFLOW_POPOVER_Z_INDEX_ZINE
      : GRAVITY_OVERFLOW_POPOVER_Z_INDEX_PANEL);

  // Never render on non-artists, Labels, or the sole root of a single-root Zcene
  if (!artistNode || artistNode.type !== 'artist' || !activeRoot) {
    return null;
  }

  const isMultiRoot = targetRoots.length > 1;

  return (
    <div
      data-testid="gravity-readout"
      className="@container flex flex-col gap-2 w-full -mt-1.5 zine-print-keep"
    >
      {/* Row 1: Quiet Gravity Label + Right-Aligned Static Root (single-root) or Monochrome Utility Pills (multi-root) */}
      <div className={`flex ${isMultiRoot ? 'flex-wrap' : 'flex-nowrap'} items-center justify-between gap-x-2 gap-y-1.5 min-w-0`}>
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-zinc-500 shrink-0">
            Gravity
          </span>
          {showInfoTooltip && (
            <InfoTooltip
              portal
              align="left"
              placement="bottom"
              testId="gravity-info-tooltip"
              iconClassName="!text-[14px] leading-none"
              ariaLabel={GRAVITY_EXPLAINER_ARIA_LABEL}
              content={
                <div className="space-y-1.5 text-left">
                  <p className="m-0">
                    <strong className="font-semibold text-zinc-100">Lineage:</strong> How closely their histories connect on the map (e.g. shared members, tours, or direct influence).
                  </p>
                  <p className="m-0">
                    <strong className="font-semibold text-zinc-100">Sound:</strong> How alike their music actually feels across energy, mood, melody, and instrumentation, even across different genres.
                  </p>
                </div>
              }
            />
          )}
        </div>

        {!isMultiRoot ? (
          <span
            data-testid="gravity-single-root-label"
            title={activeRoot.displayName}
            className="text-[10px] font-medium leading-snug text-white truncate min-w-0 text-right print:text-zinc-700"
          >
            {activeRoot.displayName}
          </span>
        ) : (
          <>
            <span
              data-testid="gravity-print-root-label"
              className="hidden print:inline text-[10px] font-medium text-zinc-600 min-w-0 max-w-full truncate print:whitespace-normal print:break-words"
            >
              {activeRoot.displayName}
            </span>
            <div
              data-testid="gravity-root-chips"
              className="flex flex-wrap items-center gap-1 min-w-0 print:hidden"
            >
              {visibleChips.map((root) => {
                const isSelected = root.canonicalId === activeRoot.canonicalId;
                return (
                  <button
                    key={root.canonicalId}
                    type="button"
                    data-testid={`gravity-root-chip-${root.canonicalId}`}
                    aria-pressed={isSelected}
                    onClick={() => handleSelectRoot(root.canonicalId)}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-medium border transition-colors cursor-pointer max-w-[100px] truncate leading-snug ${
                      isSelected
                        ? 'bg-zinc-800 text-white border-zinc-500 hover:bg-zinc-700/80 hover:border-zinc-400'
                        : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-zinc-200 hover:bg-zinc-800/70 hover:border-zinc-600'
                    }`}
                    title={`Compare Gravity against ${root.displayName}`}
                  >
                    {root.displayName}
                  </button>
                );
              })}

              {overflowCount > 0 && (
                <button
                  ref={overflowBtnRef}
                  type="button"
                  data-testid="gravity-root-overflow-btn"
                  aria-haspopup="listbox"
                  aria-expanded={isOverflowOpen}
                  onClick={() => setIsOverflowOpen((prev) => !prev)}
                  className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md text-[10px] font-medium border transition-colors cursor-pointer leading-tight ${
                    isOverflowOpen
                      ? 'bg-zinc-800 text-white border-zinc-500'
                      : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-zinc-200 hover:bg-zinc-800/70 hover:border-zinc-600'
                  }`}
                  title="Compare against other project roots"
                >
                  <span>+{overflowCount}</span>
                  <span className="material-symbols-outlined !text-[13px] leading-none">
                    expand_more
                  </span>
                </button>
              )}
            </div>
          </>
        )}
      </div>

      {/* Row 2: Container-Responsive 1-to-2 Column Lineage & Sound Meters (aligned dot columns < 350px, split 50/50 >= 350px) */}
      <div
        data-testid="gravity-meters-grid"
        className={`grid grid-cols-1 ${soundSimilarity ? '@[350px]:grid-cols-2' : ''} gap-x-3 gap-y-1.5 w-full min-w-0`}
      >
        <div
          data-testid="gravity-lineage-meter"
          className="flex items-center gap-1.5 min-w-0"
        >
          <span className="text-[8px] font-mono tracking-widest uppercase select-none text-zinc-500 leading-none translate-y-[0.5px] w-[46px] @[350px]:w-auto shrink-0 whitespace-nowrap">
            Lineage
          </span>
          <GravityDots
            dots={activeRoot.lineage.dots}
            tone="lineage"
            kind="Lineage"
            label={activeRoot.lineage.label}
            size="sm"
          />
          <span className="text-[10px] font-medium leading-snug text-zinc-300 whitespace-nowrap truncate">
            {activeRoot.lineage.label}
          </span>
        </div>

        {soundSimilarity && (
          <div
            data-testid="gravity-sound-meter"
            className="flex items-center gap-1.5 min-w-0"
          >
            <span className="text-[8px] font-mono tracking-widest uppercase select-none text-zinc-500 leading-none translate-y-[0.5px] w-[46px] @[350px]:w-auto shrink-0 whitespace-nowrap">
              Sound
            </span>
            <GravityDots
              dots={soundSimilarity.dots}
              tone="sound"
              kind="Sound"
              label={soundSimilarity.label}
              size="sm"
            />
            <span className="text-[10px] font-medium leading-snug text-zinc-300 whitespace-nowrap truncate">
              {soundSimilarity.label}
            </span>
          </div>
        )}
      </div>

      {/* Portaled Overflow Popover for up to 25 Roots (5 scenes x 5 roots; never clips inside overflow-x-clip) */}
      {isOverflowOpen && popoverCoords && typeof document !== 'undefined' && createPortal(
        <div
          ref={popoverRef}
          role="listbox"
          aria-label="Compare Gravity against project roots"
          data-testid="gravity-root-overflow-popover"
          style={{
            position: 'fixed',
            top: `${popoverCoords.top}px`,
            left: `${popoverCoords.left}px`,
            zIndex: resolvedPopoverZIndex,
          }}
          className="w-max min-w-[120px] max-w-[min(240px,calc(100vw-24px))] max-h-[260px] overflow-y-auto rounded-xl border border-zinc-700/80 bg-zinc-950/95 backdrop-blur-md shadow-2xl shadow-black/80 p-1.5 flex flex-col gap-0.5 scrollbar-thin scrollbar-thumb-zinc-800 print:hidden"
        >
          {overflowRoots.map((root) => {
            const isSelected = root.canonicalId === activeRoot.canonicalId;
            return (
              <button
                key={root.canonicalId}
                type="button"
                role="option"
                aria-selected={isSelected}
                data-testid={`gravity-overflow-option-${root.canonicalId}`}
                onClick={() => handleSelectRoot(root.canonicalId, { fromOverflow: true })}
                className={`w-full flex items-center px-2.5 py-1.5 rounded-lg text-left text-xs transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-zinc-800 text-white font-medium'
                    : 'text-zinc-300 hover:bg-zinc-800/60 hover:text-white'
                }`}
              >
                <span title={root.displayName} className="block w-full min-w-0 truncate">{root.displayName}</span>
              </button>
            );
          })}
        </div>,
        document.body
      )}
    </div>
  );
});
